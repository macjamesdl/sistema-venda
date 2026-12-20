import { Client, ClientPaymentStatus, Order } from '../types';
import { formatCurrency } from './formatters';
import { resolveOrderClientDebt } from './clientDebts';

export const SHARED_RECEIPT_CACHE_NAME = 'mcv-shared-receipts-v1';
export const SHARED_RECEIPT_CACHE_KEY = '/_shared_receipt_file';

export interface PendingSharedReceipt {
  file: File | null;
  text: string;
  title: string;
  receivedAt: string;
}

export interface OrderPaymentSettlementResult {
  orderTotal: number;
  priorPaid: number;
  paidNow: number;
  newTotalPaid: number;
  remainingDebt: number;
  overpaymentAmount: number;
  nextStatus: ClientPaymentStatus;
  isPaidInFull: boolean;
}

export interface RankedOrderCandidate {
  order: Order;
  score: number;
  debtAmount: number;
  orderTotal: number;
  alreadyPaid: number;
  matchReasons: string[];
}

function normalizeForMatch(value?: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function roundMoney(value: number): number {
  return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

/**
 * Normalizes a Brazilian phone/WhatsApp number to digits including DDI 55.
 * Returns empty string if no valid phone digits are present.
 */
export function normalizeBrazilWhatsAppPhone(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12 && digits.length <= 13) {
    return digits;
  }
  const withoutLeadingZero = digits.replace(/^0+/, '');
  if (!withoutLeadingZero) return '';
  if (withoutLeadingZero.startsWith('55') && withoutLeadingZero.length >= 12) {
    return withoutLeadingZero;
  }
  return `55${withoutLeadingZero}`;
}

/**
 * Builds an official wa.me URL for opening a WhatsApp conversation with prefilled text.
 */
export function buildWhatsAppChatUrl(phone: string | undefined, message: string): string {
  const normalizedPhone = normalizeBrazilWhatsAppPhone(phone);
  const encodedText = encodeURIComponent(message);
  if (normalizedPhone) {
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}

/**
 * Opens a WhatsApp URL using an anchor click (safer than window.open inside PWAs/iframes).
 */
export function openWhatsAppUrl(url: string): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Computes automatic order settlement when a new client payment receipt arrives.
 * Properly accumulates any prior partial payments (`supplierReceivedAmount`).
 */
export function computeOrderPaymentSettlement(
  order: Order,
  paidNowRaw: number
): OrderPaymentSettlementResult {
  const debtInfo = resolveOrderClientDebt(order);
  const orderTotal = roundMoney(debtInfo.totalAmount);
  const priorPaid = roundMoney(debtInfo.paidAmount);
  const paidNow = Math.max(0, roundMoney(Number(paidNowRaw) || 0));
  const newTotalPaid = roundMoney(priorPaid + paidNow);
  const remainingDebt = Math.max(0, roundMoney(orderTotal - newTotalPaid));
  const overpaymentAmount = Math.max(0, roundMoney(newTotalPaid - orderTotal));
  const isPaidInFull = orderTotal > 0 ? newTotalPaid >= orderTotal - 0.01 : paidNow > 0;

  let nextStatus: ClientPaymentStatus;
  if (paidNow <= 0 && priorPaid <= 0) {
    nextStatus = order.clientPaymentStatus || 'aguardando_pagamento';
  } else if (isPaidInFull) {
    nextStatus = 'pago_ao_fornecedor';
  } else {
    nextStatus = 'pagamento_parcial';
  }

  return {
    orderTotal,
    priorPaid,
    paidNow,
    newTotalPaid,
    remainingDebt,
    overpaymentAmount,
    nextStatus,
    isPaidInFull,
  };
}

/**
 * Ranks active orders to suggest which open order best matches an incoming WhatsApp payment receipt.
 */
export function rankCandidateOrdersForReceipt(
  orders: Order[],
  hintText: string,
  amount?: number,
  clientIdFilter?: string
): RankedOrderCandidate[] {
  const normHint = normalizeForMatch(hintText);
  const hintTokens = normHint
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
  const numberTokens = (hintText.match(/\d{3,6}/g) || []).map((n) => n.replace(/^0+/, ''));
  const targetAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : 0;

  const activeOrders = orders.filter(
    (o) =>
      o.status !== 'cancelled' &&
      o.orderStatus !== 'cancelado' &&
      (!clientIdFilter || o.clientId === clientIdFilter || o.customerId === clientIdFilter)
  );

  const candidates: RankedOrderCandidate[] = activeOrders.map((order) => {
    const debt = resolveOrderClientDebt(order);
    let score = 0;
    const matchReasons: string[] = [];

    // Open orders (unpaid / partial) should always rank ahead of already settled orders
    if (debt.isInDebt) {
      score += 40;
    } else {
      score -= 100;
    }

    const cleanOrderNum = (order.orderNumber || '').replace(/[^\d]/g, '').replace(/^0+/, '');
    if (cleanOrderNum && numberTokens.includes(cleanOrderNum)) {
      score += 500;
      matchReasons.push(`Nº do pedido #${order.orderNumber}`);
    }

    const clientFields = normalizeForMatch(
      `${order.clientShortName || ''} ${order.clientName || ''} ${order.customerName || ''}`
    );
    if (clientFields && hintTokens.length > 0) {
      let matchedTokens = 0;
      for (const token of hintTokens) {
        if (clientFields.includes(token)) {
          matchedTokens += 1;
        }
      }
      if (matchedTokens > 0) {
        score += matchedTokens * 70;
        matchReasons.push('Nome do cliente');
      }
    }

    if (targetAmount > 0 && debt.isInDebt) {
      const diffDebt = Math.abs(debt.debtAmount - targetAmount);
      const diffTotal = Math.abs(debt.totalAmount - targetAmount);
      if (diffDebt <= 0.05) {
        score += 300;
        matchReasons.push('Valor exato do saldo em aberto');
      } else if (diffTotal <= 0.05) {
        score += 240;
        matchReasons.push('Valor exato do pedido');
      } else if (debt.debtAmount > 0 && targetAmount < debt.debtAmount) {
        // Plausible partial payment
        score += 45;
      } else if (diffDebt <= 5) {
        score += 90;
        matchReasons.push('Valor muito próximo');
      }
    }

    return {
      order,
      score,
      debtAmount: debt.debtAmount,
      orderTotal: debt.totalAmount,
      alreadyPaid: debt.paidAmount,
      matchReasons,
    };
  });

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const dateA = a.order.orderDate || a.order.createdAt || '';
    const dateB = b.order.orderDate || b.order.createdAt || '';
    return dateB.localeCompare(dateA);
  });

  return candidates;
}

function formatDateBr(raw?: string): string {
  const clean = (raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-');
    return `${d}/${m}/${y}`;
  }
  if (clean) {
    const parsed = new Date(clean);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('pt-BR');
    }
  }
  return new Date().toLocaleDateString('pt-BR');
}

/**
 * Generates a clear, client-friendly WhatsApp message summarizing the finalized order,
 * exact amount to pay, payment terms, and indicating that the PDF note is attached/sent.
 */
export function buildClientOrderWhatsAppMessage(
  order: Order,
  customer?: Client,
  options?: {
    operationalTotal?: number;
    includeItemsList?: boolean;
    pixKey?: string;
    pixBeneficiary?: string;
  }
): string {
  const clientName =
    order.clientShortName ||
    customer?.shortName ||
    (order.clientName || customer?.name || 'Cliente').split(' ')[0];

  const operationalTotal = roundMoney(
    options?.operationalTotal !== undefined
      ? options.operationalTotal
      : Number(order.operationalCost || 0)
  );
  const productsTotal = roundMoney(Number(order.totalAmount) || 0);
  const grandTotal = roundMoney(productsTotal + operationalTotal);

  const totalPieces =
    order.totalPieces ||
    (order.items || []).reduce((sum, it) => sum + (Number(it.totalPieces) || 0), 0);

  const lines: string[] = [
    `Olá, *${clientName}*! Tudo bem?`,
    `Segue a nota em PDF do seu *Pedido #${order.orderNumber}* (${formatDateBr(order.orderDate || order.createdAt)}):`,
    '',
    `📦 *Resumo:* ${order.items?.length || order.itemsCount || 0} ${(order.items?.length || order.itemsCount || 0) === 1 ? 'item' : 'itens'} (${totalPieces.toLocaleString('pt-BR')} peças)`,
  ];

  if (options?.includeItemsList && order.items && order.items.length > 0 && order.items.length <= 8) {
    order.items.forEach((it) => {
      const unitShort = it.unit === 'dezena' ? 'dez' : it.unit === 'unidade' ? 'un' : 'dz';
      lines.push(`  • ${it.code} - ${it.name}: ${it.quantity} ${unitShort} (${formatCurrency(it.subtotal)})`);
    });
  }

  if (operationalTotal > 0) {
    lines.push(`🛍️ *Produtos:* ${formatCurrency(productsTotal)}`);
    lines.push(`🚚 *Taxa / Entrega:* ${formatCurrency(operationalTotal)}`);
  }

  lines.push(`💰 *Total a Pagar:* *${formatCurrency(grandTotal)}*`);

  const paymentParts = [order.paymentMethod, order.paymentTerms].filter(Boolean);
  if (paymentParts.length > 0) {
    lines.push(`💳 *Pagamento:* ${paymentParts.join(' · ')}`);
  }

  if (order.paymentDueDate) {
    lines.push(`📅 *Vencimento:* ${formatDateBr(order.paymentDueDate)}`);
  }

  const cleanPixKey = (options?.pixKey || '').trim();
  if (cleanPixKey) {
    const cleanBeneficiary = (options?.pixBeneficiary || '').trim();
    lines.push(
      `🔑 *Chave PIX:* ${cleanPixKey}${cleanBeneficiary ? ` (${cleanBeneficiary})` : ''}`
    );
  }

  if (order.deliveryAddress) {
    lines.push(`📍 *Entrega:* ${order.deliveryAddress}`);
  }

  lines.push('');
  lines.push('📄 A nota completa com todos os itens está no PDF anexo.');
  lines.push('Qualquer dúvida ou assim que fizer o pagamento, pode me enviar o comprovante por aqui! Obrigado pela preferência.');

  return lines.join('\n');
}

/**
 * Generates a polite WhatsApp confirmation message sent back to the client
 * after a shared payment receipt settles their order (partially or in full).
 */
export function buildClientPaymentReceiptReplyMessage(params: {
  order: Order;
  paidNow: number;
  totalPaid: number;
  remainingDebt: number;
  isPaidInFull: boolean;
  paymentDate?: string;
}): string {
  const { order, paidNow, totalPaid, remainingDebt, isPaidInFull, paymentDate } = params;
  const clientName =
    order.clientShortName || (order.clientName || order.customerName || 'Cliente').split(' ')[0];

  const lines: string[] = [
    `Olá, *${clientName}*!`,
    `Confirmamos o recebimento do seu comprovante referente ao *Pedido #${order.orderNumber}*:`,
    '',
    `✅ *Valor recebido agora:* ${formatCurrency(paidNow)}`,
  ];

  if (paymentDate) {
    lines.push(`📅 *Data:* ${formatDateBr(paymentDate)}`);
  }

  if (isPaidInFull) {
    lines.push(`🎉 *Situação do pedido:* *QUITADO INTEGRALMENTE* (${formatCurrency(totalPaid)})`);
  } else {
    lines.push(`📊 *Total já pago:* ${formatCurrency(totalPaid)}`);
    lines.push(`⏳ *Saldo restante em aberto:* *${formatCurrency(remainingDebt)}*`);
  }

  lines.push('');
  lines.push('Muito obrigado! Qualquer dúvida estou à disposição.');

  return lines.join('\n');
}

/**
 * Reads a payment receipt shared from WhatsApp (via PWA Web Share Target Service Worker)
 * stored inside Cache Storage.
 */
export async function readPendingSharedReceipt(): Promise<PendingSharedReceipt | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(SHARED_RECEIPT_CACHE_NAME);
    const response = await cache.match(SHARED_RECEIPT_CACHE_KEY);
    if (!response) return null;

    const rawFileName = decodeURIComponent(
      response.headers.get('X-Share-File-Name') || 'comprovante-whatsapp.jpg'
    );
    const text = decodeURIComponent(response.headers.get('X-Share-Text') || '');
    const title = decodeURIComponent(response.headers.get('X-Share-Title') || '');
    const receivedAt = response.headers.get('X-Share-Received-At') || new Date().toISOString();
    const hasFile = response.headers.get('X-Share-Has-File') !== '0';
    const contentType = response.headers.get('Content-Type') || 'application/octet-stream';

    let file: File | null = null;
    if (hasFile) {
      const blob = await response.blob();
      if (blob.size > 0) {
        file = new File([blob], rawFileName, {
          type: blob.type || contentType,
          lastModified: Date.now(),
        });
      }
    }

    return {
      file,
      text,
      title,
      receivedAt,
    };
  } catch (err) {
    console.warn('[whatsappBridge] Erro ao ler comprovante compartilhado:', err);
    return null;
  }
}

export async function clearPendingSharedReceipt(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(SHARED_RECEIPT_CACHE_NAME);
    await cache.delete(SHARED_RECEIPT_CACHE_KEY);
  } catch {
    // ignore cleanup errors
  }
}
