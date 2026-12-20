import { Order, Product, FinancialMovement, FinancialEntry, Client } from '../types';
import {
  DateRangeFilter,
  MonthlyClosingData,
  SupplierReconciliationItem,
  SalesGrouping,
  SalesGroupedItem,
  ClientRankingSort,
  ClientRankingItem,
  ProductRankingSort,
  ProductRankingItem,
} from '../types/reports';
import {
  getMonthNameBR,
  isWithinDateRange,
  parseDateSafely,
  formatDateBR,
  computeEquivalentPreviousPeriod,
} from './dateFilters';
import {
  calculateOrderReceivable,
  calculateFourPartCashSplit,
  findCatalogProductByIdentity,
} from './orderCalculations';

function normalizeDateKey(val?: string | null | Date): string {
  const d = parseDateSafely(val);
  if (!d) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Deduplica movimentações por ID preservando a ordem.
 */
function uniqueMovementsById(movements: FinancialMovement[]): FinancialMovement[] {
  const seen = new Set<string>();
  const result: FinancialMovement[] = [];
  for (const m of movements) {
    if (m.id) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
    }
    result.push(m);
  }
  return result;
}

/**
 * Consolida despesas de `financialMovements` (despesa_operacional) e `financialEntries` (expense)
 * dentro de [start, end], evitando duplicação 1-para-1 quando `addExpense` cria ambos os registros.
 */
export interface ConsolidatedExpenseItem {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  paymentMethod?: string;
  responsiblePerson?: string;
  notes?: string;
}

export function getConsolidatedExpensesInRange(
  financialMovements: FinancialMovement[],
  financialEntries: FinancialEntry[],
  start: Date,
  end: Date
): ConsolidatedExpenseItem[] {
  const movements = uniqueMovementsById(financialMovements)
    .filter((m) => m.type === 'despesa_operacional')
    .filter((m) => isWithinDateRange(m.date, start, end));

  const seenEntryIds = new Set<string>();
  const entries = financialEntries
    .filter((e) => {
      if (e.type !== 'expense') return false;
      if (e.id) {
        if (seenEntryIds.has(e.id)) return false;
        seenEntryIds.add(e.id);
      }
      return isWithinDateRange(e.paymentDate || e.dueDate, start, end);
    });

  const list: ConsolidatedExpenseItem[] = movements.map((m) => ({
    id: m.id,
    date: m.date,
    category: m.category || 'Outras despesas',
    description: m.description,
    amount: Number(m.amount) || 0,
    paymentMethod: m.paymentMethod,
    responsiblePerson: m.responsiblePerson,
    notes: m.notes,
  }));

  // Consumir correspondências 1-para-1 para não somar em dobro lançamentos gêmeos de addExpense
  const consumedMovementIndices = new Set<number>();

  for (const e of entries) {
    const eDateKey = normalizeDateKey(e.paymentDate || e.dueDate);
    const eAmount = Number(e.amount) || 0;
    const eDesc = (e.description || '').trim();
    const eCat = (e.category || 'Outras despesas').trim();

    let matchedIdx = -1;
    for (let i = 0; i < movements.length; i++) {
      if (consumedMovementIndices.has(i)) continue;
      const m = movements[i];
      if (m.id && e.id && m.id === e.id) {
        matchedIdx = i;
        break;
      }
      const mDateKey = normalizeDateKey(m.date);
      const mAmount = Number(m.amount) || 0;
      const mDesc = (m.description || '').trim();
      const mCat = (m.category || 'Outras despesas').trim();
      if (
        mDateKey === eDateKey &&
        Math.abs(mAmount - eAmount) < 0.01 &&
        mDesc === eDesc &&
        mCat === eCat
      ) {
        matchedIdx = i;
        break;
      }
    }

    if (matchedIdx >= 0) {
      consumedMovementIndices.add(matchedIdx);
      continue;
    }

    list.push({
      id: e.id,
      date: e.paymentDate || e.dueDate,
      category: e.category || 'Outras despesas',
      description: e.description,
      amount: eAmount,
      paymentMethod: 'Lançamento',
      responsiblePerson: undefined,
      notes: e.notes,
    });
  }

  return list;
}

/**
 * Retorna exclusivamente os recebimentos efetivos de comissão (type === 'recebimento_comissao')
 * cuja data `date` pertença ao intervalo [start, end].
 * Nunca utiliza `order.commissionReceived` nem substitui `m.date` por `order.orderDate`.
 */
export function getCommissionReceiptsInRange(
  financialMovements: FinancialMovement[],
  start: Date,
  end: Date
): FinancialMovement[] {
  return uniqueMovementsById(financialMovements)
    .filter((m) => m.type === 'recebimento_comissao')
    .filter((m) => Boolean(m.date) && isWithinDateRange(m.date, start, end))
    .filter((m) => (Number(m.amount) || 0) > 0)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
}

export interface MonthlyClosingBuildResult {
  closingData: MonthlyClosingData;
  monthOrders: Order[];
  monthReceipts: FinancialMovement[];
  monthExpenses: ConsolidatedExpenseItem[];
}

/**
 * Construtor único do Fechamento Mensal Consolidado (usado pela aba MonthlyClosingTab e pelo botão global em ReportsView).
 */
export function buildMonthlyClosingData(params: {
  orders: Order[];
  products?: Product[];
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  month: number;
  year: number;
}): MonthlyClosingBuildResult {
  const { orders, products, financialMovements, financialEntries, month, year } = params;

  const startOfMonth = new Date(year, month - 1, 1, 0, 0, 0, 0);
  const endOfMonth = new Date(year, month, 0, 23, 59, 59, 999);

  const prevMonthNum = month === 1 ? 12 : month - 1;
  const prevMonthYear = month === 1 ? year - 1 : year;
  const startOfPrevMonth = new Date(prevMonthYear, prevMonthNum - 1, 1, 0, 0, 0, 0);
  const endOfPrevMonth = new Date(prevMonthYear, prevMonthNum, 0, 23, 59, 59, 999);
  const prevMonthName = `${getMonthNameBR(prevMonthNum)}/${prevMonthYear}`;

  // SEÇÃO A — MOVIMENTAÇÃO COMERCIAL DO MÊS (pela data do pedido)
  const monthOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;
    const oDate = o.orderDate || o.createdAt;
    return isWithinDateRange(oDate, startOfMonth, endOfMonth);
  });

  const commercialOrdersCount = monthOrders.length;
  const commercialTotalVolume = Number(
    monthOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0).toFixed(2)
  );

  const uniqueClients = new Set<string>();
  const uniqueProducts = new Set<string>();
  let totalDozens = 0;
  let totalPieces = 0;

  monthOrders.forEach((o) => {
    const cId = o.clientId || o.customerId || o.clientShortName;
    if (cId) uniqueClients.add(cId);

    const dz =
      typeof o.totalDozens === 'number'
        ? o.totalDozens
        : o.itemsCount || o.items?.reduce((s, it) => s + (it.quantity || 0), 0) || 0;
    const pc =
      typeof o.totalPieces === 'number'
        ? o.totalPieces
        : o.items?.reduce((s, it) => s + (it.totalPieces || (it.quantity || 0) * 12), 0) || dz * 12;

    totalDozens += dz;
    totalPieces += pc;

    (o.items || []).forEach((it) => {
      const code = it.code || it.productId;
      if (code) uniqueProducts.add(code);
    });
  });

  const avgTicket = commercialOrdersCount > 0 ? commercialTotalVolume / commercialOrdersCount : 0;

  // SEÇÃO B — MOVIMENTAÇÃO FINANCEIRA DA REPRESENTAÇÃO
  // 1. Comissões previstas dos pedidos emitidos no mês (indicador separado)
  const commissionExpected = Number(
    monthOrders
      .reduce((sum, o) => sum + calculateOrderReceivable(o, products).receivableExpected, 0)
      .toFixed(2)
  );

  // 2. Comissões efetivamente recebidas NO MÊS (exclusivamente por `recebimento_comissao` com `m.date` no mês)
  const monthReceipts = getCommissionReceiptsInRange(financialMovements, startOfMonth, endOfMonth);
  const commissionReceived = Number(
    monthReceipts.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)
  );

  // 3. Saldo pendente dos pedidos emitidos no mês (indicador separado)
  const commissionPending = Number(
    monthOrders
      .reduce((sum, o) => sum + calculateOrderReceivable(o, products).receivablePending, 0)
      .toFixed(2)
  );

  // 4. Despesas operacionais no mês (consolidadas sem duplicidade)
  const monthExpenses = getConsolidatedExpensesInRange(
    financialMovements,
    financialEntries,
    startOfMonth,
    endOfMonth
  );
  const operatingExpenses = Number(
    monthExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0).toFixed(2)
  );

  // 5. Resultado Líquido = Comissões efetivamente recebidas - Despesas operacionais
  const netResult = Number((commissionReceived - operatingExpenses).toFixed(2));
  const commissionReceivedRate =
    commissionExpected > 0 ? (commissionReceived / commissionExpected) * 100 : 0;

  // SEÇÃO C — PENDÊNCIAS COMERCIAIS & FINANCEIRAS
  const ordersToVerify = monthOrders.filter(
    (o) => !o.financialStatus || o.financialStatus === 'a_conferir' || o.clientPaymentStatus === 'a_conferir'
  );
  const ordersToVerifyCount = ordersToVerify.length;
  const ordersToVerifyVolume = Number(
    ordersToVerify.reduce((sum, o) => sum + (o.totalAmount || 0), 0).toFixed(2)
  );

  const awaitingClientPayment = monthOrders.filter(
    (o) => o.clientPaymentStatus === 'aguardando_pagamento' || o.clientPaymentStatus === 'pagamento_parcial'
  );
  const awaitingClientPaymentCount = awaitingClientPayment.length;
  const awaitingClientPaymentVolume = Number(
    awaitingClientPayment
      .reduce((sum, o) => sum + (o.totalAmount - (o.supplierReceivedAmount || 0)), 0)
      .toFixed(2)
  );

  const awaitingCommission = monthOrders.filter(
    (o) => calculateOrderReceivable(o, products).receivablePending > 0
  );
  const awaitingCommissionCount = awaitingCommission.length;
  const awaitingCommissionAmount = Number(
    awaitingCommission
      .reduce((sum, o) => sum + calculateOrderReceivable(o, products).receivablePending, 0)
      .toFixed(2)
  );

  const divergenceOrders = monthOrders.filter((o) => o.reconciliationStatus === 'divergencia');
  const divergenceOrdersCount = divergenceOrders.length;
  const divergenceOrdersVolume = Number(
    divergenceOrders
      .reduce((sum, o) => sum + Math.abs((o.invoicedAmount || o.totalAmount) - o.totalAmount), 0)
      .toFixed(2)
  );

  // SEÇÃO D — ANÁLISE COMPARATIVA COM O MÊS ANTERIOR
  const prevMonthOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;
    const oDate = o.orderDate || o.createdAt;
    return isWithinDateRange(oDate, startOfPrevMonth, endOfPrevMonth);
  });

  const prevSalesVolume = Number(
    prevMonthOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0).toFixed(2)
  );
  const salesVolumeDelta = Number((commercialTotalVolume - prevSalesVolume).toFixed(2));
  const salesVolumeDeltaPercent =
    prevSalesVolume > 0 ? (salesVolumeDelta / prevSalesVolume) * 100 : 0;

  const prevReceipts = getCommissionReceiptsInRange(
    financialMovements,
    startOfPrevMonth,
    endOfPrevMonth
  );
  const prevCommissionReceived = Number(
    prevReceipts.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)
  );
  const commissionReceivedDelta = Number(
    (commissionReceived - prevCommissionReceived).toFixed(2)
  );
  const commissionReceivedDeltaPercent =
    prevCommissionReceived > 0 ? (commissionReceivedDelta / prevCommissionReceived) * 100 : 0;

  const prevExpenseItems = getConsolidatedExpensesInRange(
    financialMovements,
    financialEntries,
    startOfPrevMonth,
    endOfPrevMonth
  );
  const prevExpenses = Number(
    prevExpenseItems.reduce((sum, e) => sum + (Number(e.amount) || 0), 0).toFixed(2)
  );
  const expensesDelta = Number((operatingExpenses - prevExpenses).toFixed(2));
  const expensesDeltaPercent = prevExpenses > 0 ? (expensesDelta / prevExpenses) * 100 : 0;

  const prevNetResult = Number((prevCommissionReceived - prevExpenses).toFixed(2));
  const netResultDelta = Number((netResult - prevNetResult).toFixed(2));
  const netResultDeltaPercent =
    prevNetResult !== 0 ? (netResultDelta / Math.abs(prevNetResult)) * 100 : 0;

  const closingData: MonthlyClosingData = {
    month,
    year,
    monthName: getMonthNameBR(month),
    commercial: {
      ordersCount: commercialOrdersCount,
      totalVolume: commercialTotalVolume,
      clientsCount: uniqueClients.size,
      productsCount: uniqueProducts.size,
      totalDozens,
      totalPieces,
      avgTicket,
    },
    financial: {
      commissionExpected,
      commissionReceived,
      commissionPending,
      operatingExpenses,
      netResult,
      commissionReceivedRate,
    },
    pendencies: {
      ordersToVerifyCount,
      ordersToVerifyVolume,
      awaitingClientPaymentCount,
      awaitingClientPaymentVolume,
      awaitingCommissionCount,
      awaitingCommissionAmount,
      divergenceOrdersCount,
      divergenceOrdersVolume,
    },
    comparison: {
      prevMonthName,
      prevSalesVolume,
      salesVolumeDelta,
      salesVolumeDeltaPercent,
      prevCommissionReceived,
      commissionReceivedDelta,
      commissionReceivedDeltaPercent,
      prevExpenses,
      expensesDelta,
      expensesDeltaPercent,
      prevNetResult,
      netResultDelta,
      netResultDeltaPercent,
    },
    cashSplit: calculateFourPartCashSplit(netResult),
  };

  return {
    closingData,
    monthOrders,
    monthReceipts,
    monthExpenses,
  };
}

/**
 * Construtor único da Prestação de Contas com Fornecedor.
 */
export function buildSupplierReconciliationData(params: {
  orders: Order[];
  products?: Product[];
  filter: DateRangeFilter;
  selectedSupplier: string;
  reconStatusFilter: string;
}) {
  const { orders, products, filter, selectedSupplier, reconStatusFilter } = params;

  const periodOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;

    const oDate = o.sentToSupplierAt || o.orderDate || o.createdAt;
    if (!isWithinDateRange(oDate, filter.startDate, filter.endDate)) return false;

    const suppName = o.supplierName || 'Importador';
    if (selectedSupplier !== 'all' && suppName !== selectedSupplier) return false;

    if (reconStatusFilter !== 'all') {
      const rec = o.reconciliationStatus || 'pendente';
      if (rec !== reconStatusFilter) return false;
    }

    return true;
  });

  const items: SupplierReconciliationItem[] = periodOrders.map((o) => {
    const calc = calculateOrderReceivable(o, products);
    const orig = o.totalAmount || 0;
    const invoiced = o.invoicedAmount ?? orig;
    const clientPaid = o.supplierReceivedAmount || 0;

    return {
      orderId: o.id,
      orderNumber: o.orderNumber,
      orderDate: o.orderDate || o.createdAt?.slice(0, 10) || '',
      clientId: o.clientId,
      clientShortName: o.clientShortName || o.clientName || 'Cliente',
      clientCity: o.clientCity || 'Caruaru - PE',
      supplierName: o.supplierName || 'Importador',
      originalAmount: orig,
      invoicedAmount: invoiced,
      clientPaidAmount: clientPaid,
      clientPaymentStatus: o.clientPaymentStatus || 'a_conferir',
      divergenceReason: o.invoicedDivergenceReason,
      commissionType: calc.hasCostConfigured ? calc.calculationType : undefined,
      commissionRate: o.commissionRate,
      commissionFixedValue: o.commissionFixedValue,
      commissionExpected: calc.receivableExpected,
      commissionReceived: calc.receivedAmount,
      commissionPending: calc.receivablePending,
      commissionStatus: calc.hasCostConfigured
        ? o.commissionStatus && o.commissionStatus !== 'nao_configurada'
          ? o.commissionStatus
          : calc.receivablePending <= 0 && calc.receivedAmount > 0
          ? 'recebida'
          : calc.receivedAmount > 0
          ? 'parcialmente_recebida'
          : 'a_receber'
        : 'nao_configurada',
      reconciliationStatus: o.reconciliationStatus || 'pendente',
    };
  });

  const totalOriginal = items.reduce((s, i) => s + i.originalAmount, 0);
  const totalInvoiced = items.reduce((s, i) => s + (i.invoicedAmount || i.originalAmount), 0);
  const totalClientPaid = items.reduce((s, i) => s + (i.clientPaidAmount || 0), 0);
  const totalCommissionExpected = items.reduce((s, i) => s + i.commissionExpected, 0);
  const totalCommissionReceived = items.reduce((s, i) => s + i.commissionReceived, 0);
  const totalCommissionPending = items.reduce((s, i) => s + i.commissionPending, 0);
  const divergenceCount = items.filter((i) => i.reconciliationStatus === 'divergencia').length;

  return {
    items,
    totals: {
      totalOriginal,
      totalInvoiced,
      totalClientPaid,
      totalCommissionExpected,
      totalCommissionReceived,
      totalCommissionPending,
      divergenceCount,
    },
  };
}

/**
 * Construtor único do Relatório de Vendas.
 */
export function buildSalesReportData(
  orders: Order[],
  filter: DateRangeFilter,
  grouping: SalesGrouping
) {
  const currentOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;
    const orderDate = o.orderDate || o.createdAt;
    return isWithinDateRange(orderDate, filter.startDate, filter.endDate);
  });

  const { prevStart, prevEnd, label: prevLabel } = computeEquivalentPreviousPeriod(filter);
  const prevOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;
    const orderDate = o.orderDate || o.createdAt;
    return isWithinDateRange(orderDate, prevStart, prevEnd);
  });

  const totalOrders = currentOrders.length;
  const totalVolume = currentOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const totalDozens = currentOrders.reduce((sum, o) => {
    if (typeof o.totalDozens === 'number') return sum + o.totalDozens;
    const itemsDz =
      o.items?.reduce((iSum, it) => {
        if (it.unit === 'unidade' || it.unit === 'dezena') return iSum;
        return iSum + (it.quantity || 0);
      }, 0) || 0;
    return sum + (o.itemsCount || itemsDz);
  }, 0);
  const totalPieces = currentOrders.reduce((sum, o) => {
    if (typeof o.totalPieces === 'number') return sum + o.totalPieces;
    const itemsPieces =
      o.items?.reduce((iSum, it) => {
        if (typeof it.totalPieces === 'number') return iSum + it.totalPieces;
        const pack = it.packQuantity || (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : 12);
        return iSum + (it.quantity || 0) * pack;
      }, 0) || 0;
    return sum + (itemsPieces || totalDozens * 12);
  }, 0);
  const avgTicket = totalOrders > 0 ? totalVolume / totalOrders : 0;
  const totalItemsCount = currentOrders.reduce((sum, o) => sum + (o.items?.length || 1), 0);
  const avgItemsPerOrder = totalOrders > 0 ? totalItemsCount / totalOrders : 0;

  const prevVolume = prevOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const prevOrdersCount = prevOrders.length;
  const volumeDelta = totalVolume - prevVolume;
  const volumeDeltaPercent = prevVolume > 0 ? ((totalVolume - prevVolume) / prevVolume) * 100 : 0;
  const ordersDelta = totalOrders - prevOrdersCount;

  const groupMap: Record<
    string,
    {
      label: string;
      subLabel?: string;
      ordersCount: number;
      totalVolume: number;
      totalDozens: number;
      totalPieces: number;
    }
  > = {};

  currentOrders.forEach((o) => {
    let key = '';
    let label = '';
    let subLabel: string | undefined = undefined;

    const oDate = o.orderDate || o.createdAt?.slice(0, 10) || 'Sem data';

    switch (grouping) {
      case 'day':
        key = oDate;
        label = formatDateBR(oDate);
        break;
      case 'week': {
        const d = parseDateSafely(oDate) || new Date(oDate);
        const dayOfWeek = d.getDay();
        const startOfWeek = new Date(d);
        startOfWeek.setDate(d.getDate() - dayOfWeek);
        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);
        key = normalizeDateKey(startOfWeek);
        label = `Semana de ${formatDateBR(startOfWeek)} a ${formatDateBR(endOfWeek)}`;
        break;
      }
      case 'month': {
        const d = parseDateSafely(oDate) || new Date(oDate);
        const y = d.getFullYear();
        const m = d.getMonth() + 1;
        key = `${y}-${String(m).padStart(2, '0')}`;
        const mLabel = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
        label = mLabel.charAt(0).toUpperCase() + mLabel.slice(1);
        break;
      }
      case 'client':
        key = o.clientId || o.clientShortName || 'cliente_desconhecido';
        label = o.clientShortName || o.clientName || 'Cliente';
        subLabel = o.clientName ? `${o.clientName} · ${o.clientCity || ''}` : o.clientCity;
        break;
      case 'city':
        key = (o.clientCity || 'Cidade não informada').trim().toLowerCase();
        label = o.clientCity || 'Cidade não informada';
        break;
      case 'supplier':
        key = o.supplierId || o.supplierName || 'Importador';
        label = o.supplierName || 'Importador';
        subLabel = o.commercialContact ? `Contato: ${o.commercialContact}` : undefined;
        break;
    }

    if (!groupMap[key]) {
      groupMap[key] = {
        label,
        subLabel,
        ordersCount: 0,
        totalVolume: 0,
        totalDozens: 0,
        totalPieces: 0,
      };
    }

    groupMap[key].ordersCount += 1;
    groupMap[key].totalVolume += o.totalAmount || 0;

    const dz =
      typeof o.totalDozens === 'number'
        ? o.totalDozens
        : o.itemsCount || o.items?.reduce((s, it) => s + (it.unit === 'unidade' || it.unit === 'dezena' ? 0 : (it.quantity || 0)), 0) || 0;
    const pc =
      typeof o.totalPieces === 'number'
        ? o.totalPieces
        : o.items?.reduce((s, it) => {
            const pack = it.packQuantity || (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : 12);
            return s + (it.totalPieces || (it.quantity || 0) * pack);
          }, 0) || dz * 12;

    groupMap[key].totalDozens += dz;
    groupMap[key].totalPieces += pc;
  });

  const groupedItems: SalesGroupedItem[] = Object.entries(groupMap)
    .map(([key, item]) => ({
      key,
      label: item.label,
      subLabel: item.subLabel,
      ordersCount: item.ordersCount,
      totalVolume: item.totalVolume,
      totalDozens: item.totalDozens,
      totalPieces: item.totalPieces,
      avgTicket: item.ordersCount > 0 ? item.totalVolume / item.ordersCount : 0,
      sharePercent: totalVolume > 0 ? (item.totalVolume / totalVolume) * 100 : 0,
    }))
    .sort((a, b) => b.totalVolume - a.totalVolume);

  return {
    totalOrders,
    totalVolume,
    totalDozens,
    totalPieces,
    avgTicket,
    avgItemsPerOrder,
    prevLabel,
    volumeDelta,
    volumeDeltaPercent,
    ordersDelta,
    groupedItems,
  };
}

/**
 * Construtor único do Ranking de Clientes.
 */
export function buildClientRankingData(
  orders: Order[],
  customers: Client[],
  filter: DateRangeFilter,
  sortField: ClientRankingSort,
  inactivityThresholdDays: number
) {
  const periodOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;
    const oDate = o.orderDate || o.createdAt;
    return isWithinDateRange(oDate, filter.startDate, filter.endDate);
  });

  const clientMap: Record<
    string,
    {
      shortName: string;
      name: string;
      city: string;
      referencePoint?: string;
      ordersCount: number;
      totalVolume: number;
      totalDozens: number;
      totalPieces: number;
      lastPurchaseDate?: string;
    }
  > = {};

  customers.forEach((c) => {
    clientMap[c.id] = {
      shortName: c.shortName || c.name,
      name: c.name,
      city: `${c.city || 'PE'}${c.state ? ` - ${c.state}` : ''}`,
      referencePoint: c.referencePoint || c.deliveryLocation,
      ordersCount: 0,
      totalVolume: 0,
      totalDozens: 0,
      totalPieces: 0,
      lastPurchaseDate: undefined,
    };
  });

  const lastPurchaseOverall: Record<string, string> = {};
  orders.forEach((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return;
    const key = o.clientId || o.customerId || o.clientShortName || 'cliente_padrao';
    const oDate = o.orderDate || o.createdAt?.slice(0, 10);
    if (oDate && (!lastPurchaseOverall[key] || oDate > lastPurchaseOverall[key])) {
      lastPurchaseOverall[key] = oDate;
    }
  });

  periodOrders.forEach((o) => {
    const key = o.clientId || o.customerId || o.clientShortName || 'cliente_padrao';
    if (!clientMap[key]) {
      clientMap[key] = {
        shortName: o.clientShortName || o.clientName || 'Cliente',
        name: o.clientName || o.customerName || 'Cliente sem razão social',
        city: o.clientCity || 'Caruaru - PE',
        referencePoint: o.referencePoint,
        ordersCount: 0,
        totalVolume: 0,
        totalDozens: 0,
        totalPieces: 0,
      };
    }

    clientMap[key].ordersCount += 1;
    clientMap[key].totalVolume += o.totalAmount || 0;

    const dz =
      typeof o.totalDozens === 'number'
        ? o.totalDozens
        : o.itemsCount || o.items?.reduce((s, it) => s + (it.unit === 'unidade' || it.unit === 'dezena' ? 0 : (it.quantity || 0)), 0) || 0;
    const pc =
      typeof o.totalPieces === 'number'
        ? o.totalPieces
        : o.items?.reduce((s, it) => {
            const pack = it.packQuantity || (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : 12);
            return s + (it.totalPieces || (it.quantity || 0) * pack);
          }, 0) || dz * 12;

    clientMap[key].totalDozens += dz;
    clientMap[key].totalPieces += pc;

    const oDate = o.orderDate || o.createdAt?.slice(0, 10);
    if (oDate && (!clientMap[key].lastPurchaseDate || oDate > clientMap[key].lastPurchaseDate!)) {
      clientMap[key].lastPurchaseDate = oDate;
    }
  });

  const now = new Date();
  const items: ClientRankingItem[] = Object.entries(clientMap).map(([id, c]) => {
    const lastDateStr = c.lastPurchaseDate || lastPurchaseOverall[id];
    let daysSince: number | undefined = undefined;
    if (lastDateStr) {
      const pDate = parseDateSafely(lastDateStr);
      if (pDate) {
        const diffMs = now.getTime() - pDate.getTime();
        daysSince = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
      }
    }

    let classification: 'recorrente' | 'ativo' | 'sem_compras_recentes' | 'novo';
    let reason = '';

    if (!lastDateStr || daysSince === undefined) {
      classification = 'novo';
      reason = 'Cliente cadastrado sem pedidos registrados até o momento.';
    } else if (daysSince > inactivityThresholdDays) {
      classification = 'sem_compras_recentes';
      reason = `Último pedido há ${daysSince} dias (limite configurado: ${inactivityThresholdDays} dias).`;
    } else if (c.ordersCount >= 2) {
      classification = 'recorrente';
      reason = `${c.ordersCount} pedidos no período e compra recente há ${daysSince} dia(s).`;
    } else {
      classification = 'ativo';
      reason = `Compra recente registrada há ${daysSince} dia(s).`;
    }

    return {
      id,
      shortName: c.shortName,
      name: c.name,
      city: c.city,
      referencePoint: c.referencePoint,
      ordersCount: c.ordersCount,
      totalVolume: c.totalVolume,
      totalDozens: c.totalDozens,
      totalPieces: c.totalPieces,
      avgTicket: c.ordersCount > 0 ? c.totalVolume / c.ordersCount : 0,
      lastPurchaseDate: lastDateStr,
      daysSinceLastPurchase: daysSince,
      classification,
      classificationReason: reason,
    };
  });

  const sortedItems = [...items].sort((a, b) => {
    switch (sortField) {
      case 'volume':
        return b.totalVolume - a.totalVolume;
      case 'orders':
        return b.ordersCount - a.ordersCount;
      case 'ticket':
        return b.avgTicket - a.avgTicket;
      case 'recent':
        return (a.daysSinceLastPurchase ?? 9999) - (b.daysSinceLastPurchase ?? 9999);
      default:
        return 0;
    }
  });

  return {
    sortedItems,
    clientsWithOrders: items.filter((c) => c.ordersCount > 0),
    totalVolumePurchased: items.reduce((sum, c) => sum + c.totalVolume, 0),
  };
}

/**
 * Construtor único do Ranking de Produtos.
 */
export function buildProductRankingData(
  orders: Order[],
  products: Product[],
  filter: DateRangeFilter,
  sortField: ProductRankingSort
) {
  const periodOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;
    const oDate = o.orderDate || o.createdAt;
    return isWithinDateRange(oDate, filter.startDate, filter.endDate);
  });

  const productMap: Record<
    string,
    {
      code: string;
      name: string;
      category: string;
      supplierName: string;
      ordersCount: number;
      totalDozens: number;
      totalPieces: number;
      totalVolume: number;
    }
  > = {};

  products.forEach((p) => {
    const key = (p.code || p.id).toUpperCase();
    productMap[key] = {
      code: p.code,
      name: p.name,
      category: p.category || 'Geral',
      supplierName: p.supplierName || 'Importador',
      ordersCount: 0,
      totalDozens: 0,
      totalPieces: 0,
      totalVolume: 0,
    };
  });

  periodOrders.forEach((order) => {
    const seenCodesInThisOrder = new Set<string>();

    (order.items || []).forEach((item) => {
      const matchedCatalog = findCatalogProductByIdentity(item, products);
      const codeKey = (
        matchedCatalog?.code ||
        matchedCatalog?.id ||
        item.code ||
        item.productId ||
        'SEM_CODIGO'
      ).toUpperCase();

      if (!productMap[codeKey]) {
        productMap[codeKey] = {
          code: matchedCatalog?.code || item.code || codeKey,
          name: matchedCatalog?.name || item.name || 'Produto sem descrição',
          category: matchedCatalog?.category || 'Moda & Têxtil',
          supplierName: matchedCatalog?.supplierName || order.supplierName || 'Importador',
          ordersCount: 0,
          totalDozens: 0,
          totalPieces: 0,
          totalVolume: 0,
        };
      }

      if (!seenCodesInThisOrder.has(codeKey)) {
        seenCodesInThisOrder.add(codeKey);
        productMap[codeKey].ordersCount += 1;
      }

      const qtyDozens = item.unit === 'dezena' || item.unit === 'unidade' ? 0 : (item.quantity || 0);
      const pack = item.packQuantity || (item.unit === 'dezena' ? 10 : item.unit === 'unidade' ? 1 : 12);
      const qtyPieces =
        typeof item.totalPieces === 'number' && item.totalPieces > 0
          ? item.totalPieces
          : (item.quantity || 0) * pack;

      productMap[codeKey].totalDozens += qtyDozens;
      productMap[codeKey].totalPieces += qtyPieces;
      productMap[codeKey].totalVolume += item.subtotal || 0;
    });
  });

  const items: ProductRankingItem[] = Object.entries(productMap).map(([id, p]) => ({
    id,
    code: p.code,
    name: p.name,
    category: p.category,
    supplierName: p.supplierName,
    ordersCount: p.ordersCount,
    totalDozens: p.totalDozens,
    totalPieces: p.totalPieces,
    totalVolume: p.totalVolume,
  }));

  const sortedItems = [...items].sort((a, b) =>
    sortField === 'volume' ? b.totalVolume - a.totalVolume : b.totalPieces - a.totalPieces
  );

  return {
    sortedItems,
    totalCatalogDozens: items.reduce((s, p) => s + p.totalDozens, 0),
    totalCatalogPieces: items.reduce((s, p) => s + p.totalPieces, 0),
    totalCatalogVolume: items.reduce((s, p) => s + p.totalVolume, 0),
  };
}

/**
 * Construtor único do Relatório de Comissões.
 */
export function buildCommissionsReportData(params: {
  orders: Order[];
  products?: Product[];
  financialMovements: FinancialMovement[];
  filter: DateRangeFilter;
  selectedSupplier: string;
  selectedClient: string;
  commissionStatusFilter: string;
  searchQuery: string;
}) {
  const {
    orders,
    products,
    financialMovements,
    filter,
    selectedSupplier,
    selectedClient,
    commissionStatusFilter,
    searchQuery,
  } = params;

  const filteredOrders = orders.filter((o) => {
    if (o.status === 'cancelled' || o.orderStatus === 'cancelado') return false;

    const oDate = o.orderDate || o.createdAt;
    if (!isWithinDateRange(oDate, filter.startDate, filter.endDate)) return false;

    if (selectedSupplier !== 'all') {
      const sName = o.supplierName || 'Importador';
      if (sName !== selectedSupplier && o.supplierId !== selectedSupplier) return false;
    }

    if (selectedClient !== 'all') {
      const cId = o.clientId || o.customerId || o.clientShortName;
      if (cId !== selectedClient && o.clientShortName !== selectedClient) return false;
    }

    if (commissionStatusFilter !== 'all') {
      const calc = calculateOrderReceivable(o, products);
      const effectiveStatus = !calc.hasCostConfigured
        ? 'nao_configurada'
        : o.commissionStatus && o.commissionStatus !== 'nao_configurada'
        ? o.commissionStatus
        : calc.receivablePending <= 0 && calc.receivedAmount > 0
        ? 'recebida'
        : calc.receivedAmount > 0
        ? 'parcialmente_recebida'
        : 'a_receber';
      if (effectiveStatus !== commissionStatusFilter) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchNum = o.orderNumber.includes(q);
      const matchClient = (o.clientShortName || o.clientName || '').toLowerCase().includes(q);
      if (!matchNum && !matchClient) return false;
    }

    return true;
  });

  const commissionReceipts = uniqueMovementsById(financialMovements).filter((m) => {
    if (m.type !== 'recebimento_comissao') return false;
    if (!isWithinDateRange(m.date, filter.startDate, filter.endDate)) return false;

    if (selectedSupplier !== 'all') {
      if (m.supplierName !== selectedSupplier && m.supplierId !== selectedSupplier) return false;
    }
    if (selectedClient !== 'all') {
      if (m.clientName !== selectedClient && m.clientId !== selectedClient) return false;
    }

    return true;
  });

  let expectedTotal = 0;
  let receivedTotal = 0;
  let pendingTotal = 0;
  let overdueTotal = 0;
  let partiallyReceivedCount = 0;
  let cancelledCommissionCount = 0;
  let configuredCount = 0;
  let unconfiguredCount = 0;

  const todayStr = new Date().toISOString().slice(0, 10);

  const mappedOrders = filteredOrders.map((o) => {
    const calc = calculateOrderReceivable(o, products);
    const received = calc.receivedAmount;
    receivedTotal += received;

    if (calc.hasCostConfigured) {
      configuredCount += 1;
      expectedTotal += calc.receivableExpected;
      pendingTotal += calc.receivablePending;

      if (o.commissionStatus === 'parcialmente_recebida' || (received > 0 && calc.receivablePending > 0)) {
        partiallyReceivedCount += 1;
      }
      if (o.commissionStatus === 'cancelada') {
        cancelledCommissionCount += 1;
      }
      if (calc.receivablePending > 0 && o.commissionDueDate && o.commissionDueDate < todayStr) {
        overdueTotal += calc.receivablePending;
      }
    } else {
      unconfiguredCount += 1;
    }

    const effectiveStatus = !calc.hasCostConfigured
      ? 'nao_configurada'
      : o.commissionStatus && o.commissionStatus !== 'nao_configurada'
      ? o.commissionStatus
      : calc.receivablePending <= 0 && received > 0
      ? 'recebida'
      : received > 0
      ? 'parcialmente_recebida'
      : 'a_receber';

    return {
      order: o,
      calc,
      effectiveStatus,
      exportRow: {
        ...o,
        commissionType: calc.hasCostConfigured ? calc.calculationType : undefined,
        commissionExpected: calc.receivableExpected,
        commissionReceived: received,
        commissionPending: calc.receivablePending,
        commissionStatus: effectiveStatus,
      },
    };
  });

  const totalReceivedFromReceipts = commissionReceipts.reduce((sum, r) => sum + r.amount, 0);
  const effectiveRevenueReceived = Math.max(receivedTotal, totalReceivedFromReceipts);

  return {
    filteredOrders,
    mappedOrders,
    commissionReceipts,
    expectedTotal,
    receivedTotal,
    pendingTotal,
    overdueTotal,
    partiallyReceivedCount,
    cancelledCommissionCount,
    configuredCount,
    unconfiguredCount,
    totalReceivedFromReceipts,
    effectiveRevenueReceived,
  };
}

/**
 * Construtor único do Relatório de Despesas.
 */
export function buildExpensesReportData(params: {
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  filter: DateRangeFilter;
  selectedCategory: string;
}) {
  const { financialMovements, financialEntries, filter, selectedCategory } = params;

  const allExpenses = getConsolidatedExpensesInRange(
    financialMovements,
    financialEntries,
    filter.startDate,
    filter.endDate
  );

  const categoryTotals: Record<string, number> = {
    'Combustível': 0,
    'Frete / Envio': 0,
    'Motoboy / Entrega': 0,
    'Embalagem / Operacional': 0,
    'Alimentação': 0,
    'Hospedagem': 0,
    'Pedágio': 0,
    'Transporte': 0,
    'Outras despesas': 0,
  };

  allExpenses.forEach((e) => {
    const cat = e.category in categoryTotals ? e.category : 'Outras despesas';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + e.amount;
  });

  const totalExpenses = allExpenses.reduce((sum, e) => sum + e.amount, 0);

  const filteredList = allExpenses
    .filter((e) => selectedCategory === 'all' || e.category === selectedCategory)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  return {
    allExpenses,
    categoryTotals,
    totalExpenses,
    filteredList,
  };
}

/**
 * Construtor único do Resultado Financeiro Real.
 */
export function buildFinancialResultData(params: {
  orders: Order[];
  products?: Product[];
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  filter: DateRangeFilter;
}) {
  const { orders, products, financialMovements, financialEntries, filter } = params;

  const currentReceipts = getCommissionReceiptsInRange(
    financialMovements,
    filter.startDate,
    filter.endDate
  );
  const realRevenue = currentReceipts.reduce((sum, r) => sum + r.amount, 0);

  const currentExpenses = getConsolidatedExpensesInRange(
    financialMovements,
    financialEntries,
    filter.startDate,
    filter.endDate
  );
  const totalExpenses = currentExpenses.reduce((sum, e) => sum + e.amount, 0);

  const netResult = realRevenue - totalExpenses;

  const { prevStart, prevEnd, label: prevLabel } = computeEquivalentPreviousPeriod(filter);

  const prevReceipts = getCommissionReceiptsInRange(
    financialMovements,
    prevStart,
    prevEnd
  ).reduce((sum, r) => sum + r.amount, 0);

  const prevExpenses = getConsolidatedExpensesInRange(
    financialMovements,
    financialEntries,
    prevStart,
    prevEnd
  ).reduce((sum, e) => sum + e.amount, 0);

  const prevNetResult = prevReceipts - prevExpenses;

  const revenueDelta = realRevenue - prevReceipts;
  const revenueDeltaPercent = prevReceipts > 0 ? (revenueDelta / prevReceipts) * 100 : 0;

  const expensesDelta = totalExpenses - prevExpenses;
  const expensesDeltaPercent = prevExpenses > 0 ? (expensesDelta / prevExpenses) * 100 : 0;

  const netDelta = netResult - prevNetResult;
  const netDeltaPercent = prevNetResult !== 0 ? (netDelta / Math.abs(prevNetResult)) * 100 : 0;

  const periodOrders = orders
    .filter((o) => o.status !== 'cancelled' && o.orderStatus !== 'cancelado')
    .filter((o) => isWithinDateRange(o.orderDate || o.createdAt, filter.startDate, filter.endDate));

  const totalVolumeSuppliers = periodOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const totalCommissionExpected = periodOrders.reduce(
    (sum, o) => sum + calculateOrderReceivable(o, products).receivableExpected,
    0
  );
  const totalCommissionPending = periodOrders.reduce(
    (sum, o) => sum + calculateOrderReceivable(o, products).receivablePending,
    0
  );

  return {
    realRevenue,
    totalExpenses,
    netResult,
    prevLabel,
    prevReceipts,
    prevExpenses,
    prevNetResult,
    revenueDelta,
    revenueDeltaPercent,
    expensesDelta,
    expensesDeltaPercent,
    netDelta,
    netDeltaPercent,
    totalVolumeSuppliers,
    totalCommissionExpected,
    totalCommissionPending,
  };
}
