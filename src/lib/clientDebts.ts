import { Client, ClientPaymentStatus, Order } from '../types';

export type ClientDebtSubFilter =
  | 'all_open'
  | 'em_atraso'
  | 'pagamento_parcial'
  | 'aguardando_pagamento'
  | 'a_conferir';

export interface OrderClientDebtBreakdown {
  order: Order;
  status: ClientPaymentStatus;
  totalAmount: number;
  paidAmount: number;
  debtAmount: number;
  isInDebt: boolean;
}

export interface ClientDebtSummary {
  clientKey: string;
  clientId?: string;
  clientShortName: string;
  clientName: string;
  clientCity: string;
  clientPhone?: string;
  openOrdersCount: number;
  totalBilledOpen: number;
  totalPaidOpen: number;
  totalDebt: number;
  overdueCount: number;
  partialCount: number;
  waitingCount: number;
  toVerifyCount: number;
  hasOverdue: boolean;
  oldestOrderDate: string | null;
  latestOrderDate: string | null;
  orders: OrderClientDebtBreakdown[];
}

export interface ClientDebtsReport {
  clients: ClientDebtSummary[];
  totalClients: number;
  totalOpenOrders: number;
  totalBilledOpen: number;
  totalPaidOpen: number;
  totalDebt: number;
  countsByStatus: {
    all_open: number;
    em_atraso: number;
    pagamento_parcial: number;
    aguardando_pagamento: number;
    a_conferir: number;
  };
}

function normalizeIdentityText(value?: string): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function roundMoney(val: number): number {
  return Number((Number(val) || 0).toFixed(2));
}

function extractOrderDateIso(order: Order): string | null {
  const raw = (order.orderDate || order.createdAt || '').trim();
  if (!raw) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const parsed = new Date(raw);
  if (isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

/**
 * Calcula o saldo em débito de um pedido específico do ponto de vista do cliente junto ao fornecedor.
 * - Pedidos cancelados ou integralmente pagos ('pago_ao_fornecedor' / financialStatus 'pago') possuem débito R$ 0,00.
 * - Pedidos em 'pagamento_parcial' abatem o valor já recebido pelo fornecedor (supplierReceivedAmount).
 * - Pedidos em 'em_atraso', 'aguardando_pagamento' ou 'a_conferir' são considerados em débito integral,
 *   respeitando eventual valor parcial (< totalAmount) se registrado.
 */
export function resolveOrderClientDebt(order: Order): OrderClientDebtBreakdown {
  const status: ClientPaymentStatus = order.clientPaymentStatus || 'a_conferir';
  const totalAmount = Math.max(0, roundMoney(Number(order.totalAmount || 0)));
  const isCancelled = order.status === 'cancelled' || order.orderStatus === 'cancelado';

  if (isCancelled || totalAmount <= 0) {
    return {
      order,
      status,
      totalAmount,
      paidAmount: 0,
      debtAmount: 0,
      isInDebt: false,
    };
  }

  if (status === 'pago_ao_fornecedor' || order.financialStatus === 'pago') {
    return {
      order,
      status: 'pago_ao_fornecedor',
      totalAmount,
      paidAmount: totalAmount,
      debtAmount: 0,
      isInDebt: false,
    };
  }

  const rawReceived = Math.max(0, roundMoney(Number(order.supplierReceivedAmount || 0)));

  if (status === 'pagamento_parcial') {
    const paidAmount = Math.min(totalAmount, rawReceived);
    const debtAmount = Math.max(0, roundMoney(totalAmount - paidAmount));
    return {
      order,
      status,
      totalAmount,
      paidAmount,
      debtAmount,
      isInDebt: debtAmount > 0.009,
    };
  }

  // Para 'em_atraso', 'aguardando_pagamento' e 'a_conferir':
  // Só abate valor recebido se for estritamente parcial (> 0 e < totalAmount),
  // evitando que um valor padrão pré-preenchido igual ao total mascare um pedido em aberto.
  const paidAmount = rawReceived > 0 && rawReceived < totalAmount ? rawReceived : 0;
  const debtAmount = Math.max(0, roundMoney(totalAmount - paidAmount));

  return {
    order,
    status,
    totalAmount,
    paidAmount,
    debtAmount,
    isInDebt: debtAmount > 0.009,
  };
}

function buildCustomerLookup(customers: Client[]) {
  const byId = new Map<string, Client>();
  const byNormName = new Map<string, Client>();

  for (const c of customers) {
    if (c.id) byId.set(c.id, c);
    const shortNorm = normalizeIdentityText(c.shortName);
    const fullNorm = normalizeIdentityText(c.name);
    if (shortNorm && !byNormName.has(shortNorm)) byNormName.set(shortNorm, c);
    if (fullNorm && !byNormName.has(fullNorm)) byNormName.set(fullNorm, c);
  }

  return { byId, byNormName };
}

function resolveCanonicalClient(
  order: Order,
  lookup: ReturnType<typeof buildCustomerLookup>
): {
  key: string;
  clientId?: string;
  shortName: string;
  fullName: string;
  city: string;
  phone?: string;
} {
  const directId = (order.clientId || order.customerId || '').trim();
  const matchedById = directId ? lookup.byId.get(directId) : undefined;
  const shortCandidate = (order.clientShortName || '').trim();
  const fullCandidate = (order.clientName || order.customerName || '').trim();

  const matchedCustomer =
    matchedById ||
    (shortCandidate ? lookup.byNormName.get(normalizeIdentityText(shortCandidate)) : undefined) ||
    (fullCandidate ? lookup.byNormName.get(normalizeIdentityText(fullCandidate)) : undefined);

  if (matchedCustomer) {
    return {
      key: `customer:${matchedCustomer.id}`,
      clientId: matchedCustomer.id,
      shortName: (matchedCustomer.shortName || matchedCustomer.name || shortCandidate || fullCandidate || 'Cliente').trim(),
      fullName: (matchedCustomer.name || matchedCustomer.shortName || fullCandidate || shortCandidate || 'Cliente').trim(),
      city: (matchedCustomer.city || order.clientCity || '').trim() || 'Praça não informada',
      phone: (matchedCustomer.whatsapp || matchedCustomer.phone || order.clientPhone || '').trim() || undefined,
    };
  }

  const displayShort = shortCandidate || fullCandidate || 'Cliente não identificado';
  const displayFull = fullCandidate || shortCandidate || 'Cliente não identificado';
  const normKey = normalizeIdentityText(displayShort) || normalizeIdentityText(displayFull) || 'cliente_desconhecido';

  return {
    key: directId ? `id:${directId}` : `name:${normKey}`,
    clientId: directId || undefined,
    shortName: displayShort,
    fullName: displayFull,
    city: (order.clientCity || '').trim() || 'Praça não informada',
    phone: (order.clientPhone || '').trim() || undefined,
  };
}

/**
 * Agrupa todos os pedidos em débito consolidados POR CLIENTE (1 linha por cliente),
 * calculando total em aberto, total já pago parcialmente e quantidade de pedidos por situação.
 */
export function buildClientDebtsReport(
  orders: Order[],
  customers: Client[] = [],
  options?: {
    searchTerm?: string;
    subFilter?: ClientDebtSubFilter;
  }
): ClientDebtsReport {
  const subFilter: ClientDebtSubFilter = options?.subFilter || 'all_open';
  const search = (options?.searchTerm || '').trim().toLowerCase();
  const lookup = buildCustomerLookup(customers);

  // Primeiro contabiliza quantos clientes únicos possuem pedidos em cada sub-status (para badges dos filtros)
  const clientSetsByStatus: Record<ClientDebtSubFilter, Set<string>> = {
    all_open: new Set<string>(),
    em_atraso: new Set<string>(),
    pagamento_parcial: new Set<string>(),
    aguardando_pagamento: new Set<string>(),
    a_conferir: new Set<string>(),
  };

  const grouped = new Map<string, ClientDebtSummary>();

  for (const order of orders) {
    const breakdown = resolveOrderClientDebt(order);
    if (!breakdown.isInDebt) continue;

    const canonical = resolveCanonicalClient(order, lookup);
    clientSetsByStatus.all_open.add(canonical.key);
    if (breakdown.status === 'em_atraso') clientSetsByStatus.em_atraso.add(canonical.key);
    if (breakdown.status === 'pagamento_parcial') clientSetsByStatus.pagamento_parcial.add(canonical.key);
    if (breakdown.status === 'aguardando_pagamento') clientSetsByStatus.aguardando_pagamento.add(canonical.key);
    if (breakdown.status === 'a_conferir') clientSetsByStatus.a_conferir.add(canonical.key);

    if (subFilter !== 'all_open' && breakdown.status !== subFilter) {
      continue;
    }

    const orderDateIso = extractOrderDateIso(order);
    let entry = grouped.get(canonical.key);
    if (!entry) {
      entry = {
        clientKey: canonical.key,
        clientId: canonical.clientId,
        clientShortName: canonical.shortName,
        clientName: canonical.fullName,
        clientCity: canonical.city,
        clientPhone: canonical.phone,
        openOrdersCount: 0,
        totalBilledOpen: 0,
        totalPaidOpen: 0,
        totalDebt: 0,
        overdueCount: 0,
        partialCount: 0,
        waitingCount: 0,
        toVerifyCount: 0,
        hasOverdue: false,
        oldestOrderDate: orderDateIso,
        latestOrderDate: orderDateIso,
        orders: [],
      };
      grouped.set(canonical.key, entry);
    }

    entry.openOrdersCount += 1;
    entry.totalBilledOpen = roundMoney(entry.totalBilledOpen + breakdown.totalAmount);
    entry.totalPaidOpen = roundMoney(entry.totalPaidOpen + breakdown.paidAmount);
    entry.totalDebt = roundMoney(entry.totalDebt + breakdown.debtAmount);

    if (breakdown.status === 'em_atraso') {
      entry.overdueCount += 1;
      entry.hasOverdue = true;
    } else if (breakdown.status === 'pagamento_parcial') {
      entry.partialCount += 1;
    } else if (breakdown.status === 'aguardando_pagamento') {
      entry.waitingCount += 1;
    } else {
      entry.toVerifyCount += 1;
    }

    if (orderDateIso) {
      if (!entry.oldestOrderDate || orderDateIso < entry.oldestOrderDate) {
        entry.oldestOrderDate = orderDateIso;
      }
      if (!entry.latestOrderDate || orderDateIso > entry.latestOrderDate) {
        entry.latestOrderDate = orderDateIso;
      }
    }

    if (!entry.clientPhone && order.clientPhone) {
      entry.clientPhone = order.clientPhone;
    }

    entry.orders.push(breakdown);
  }

  let clients = Array.from(grouped.values()).map((client) => ({
    ...client,
    orders: [...client.orders].sort((a, b) => {
      const da = extractOrderDateIso(a.order) || '';
      const db = extractOrderDateIso(b.order) || '';
      if (db !== da) return db.localeCompare(da);
      return parseInt(b.order.orderNumber || '0', 10) - parseInt(a.order.orderNumber || '0', 10);
    }),
  }));

  if (search) {
    clients = clients.filter((c) => {
      if (c.clientShortName.toLowerCase().includes(search)) return true;
      if (c.clientName.toLowerCase().includes(search)) return true;
      if (c.clientCity.toLowerCase().includes(search)) return true;
      if ((c.clientPhone || '').toLowerCase().includes(search)) return true;
      return c.orders.some((item) => (item.order.orderNumber || '').toLowerCase().includes(search));
    });
  }

  clients.sort((a, b) => {
    if (b.totalDebt !== a.totalDebt) return b.totalDebt - a.totalDebt;
    if (b.overdueCount !== a.overdueCount) return b.overdueCount - a.overdueCount;
    return a.clientShortName.localeCompare(b.clientShortName, 'pt-BR');
  });

  const totalOpenOrders = clients.reduce((sum, c) => sum + c.openOrdersCount, 0);
  const totalBilledOpen = roundMoney(clients.reduce((sum, c) => sum + c.totalBilledOpen, 0));
  const totalPaidOpen = roundMoney(clients.reduce((sum, c) => sum + c.totalPaidOpen, 0));
  const totalDebt = roundMoney(clients.reduce((sum, c) => sum + c.totalDebt, 0));

  return {
    clients,
    totalClients: clients.length,
    totalOpenOrders,
    totalBilledOpen,
    totalPaidOpen,
    totalDebt,
    countsByStatus: {
      all_open: clientSetsByStatus.all_open.size,
      em_atraso: clientSetsByStatus.em_atraso.size,
      pagamento_parcial: clientSetsByStatus.pagamento_parcial.size,
      aguardando_pagamento: clientSetsByStatus.aguardando_pagamento.size,
      a_conferir: clientSetsByStatus.a_conferir.size,
    },
  };
}
