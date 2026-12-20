import { FinancialEntry, FinancialMovement, Order, Product } from '../types';
import { parseDateSafely } from './dateFilters';
import { calculateOrderReceivable } from './orderCalculations';
import { resolveOrderClientDebt } from './clientDebts';

export interface SalesTimelinePoint {
  key: string;
  label: string;
  fullLabel: string;
  sales: number;
  margin: number;
  ordersCount: number;
}

export interface SalesTimelineSeries {
  granularity: 'day' | 'month';
  points: SalesTimelinePoint[];
  totalSales: number;
  totalMargin: number;
  totalOrders: number;
  maxValue: number;
}

export interface DonutSegment {
  key: string;
  label: string;
  amount: number;
  count: number;
  percentage: number;
  color: string;
}

export interface DonutBreakdownData {
  totalAmount: number;
  totalCount: number;
  segments: DonutSegment[];
}

export interface CashflowPoint {
  key: string;
  label: string;
  fullLabel: string;
  received: number;
  expenses: number;
  net: number;
}

export interface CashflowSeries {
  points: CashflowPoint[];
  totalReceived: number;
  totalExpenses: number;
  totalNet: number;
  maxValue: number;
}

const SHORT_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

const EXPENSE_PALETTE = [
  '#e11d48', // rose-600
  '#ea580c', // orange-600
  '#d97706', // amber-600
  '#4f46e5', // indigo-600
  '#0d9488', // teal-600
  '#64748b', // slate-500
];

function isActiveOrder(order: Order): boolean {
  return order.status !== 'cancelled' && order.orderStatus !== 'cancelado';
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(2));
}

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayShortLabel(date: Date): string {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${d}/${m}`;
}

function formatMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthShortLabel(date: Date): string {
  const shortYear = String(date.getFullYear()).slice(-2);
  return `${SHORT_MONTHS_PT[date.getMonth()]}/${shortYear}`;
}

function formatMonthFullLabel(date: Date): string {
  return `${SHORT_MONTHS_PT[date.getMonth()]} ${date.getFullYear()}`;
}

/**
 * Aggregates active orders into a clean chronological series of Sales and Margin (Venda - Custo).
 * Automatically picks daily granularity when the span is compact (<= 35 days and <= 14 active days),
 * otherwise groups cleanly by month (up to `maxPoints` most recent buckets).
 */
export function buildSalesTimelineSeries(
  orders: Order[],
  products: Product[],
  maxPoints = 10
): SalesTimelineSeries {
  const validEntries: Array<{ order: Order; date: Date }> = [];

  for (const order of orders) {
    if (!isActiveOrder(order)) continue;
    const parsed = parseDateSafely(order.orderDate || order.createdAt);
    if (!parsed) continue;
    validEntries.push({ order, date: parsed });
  }

  if (validEntries.length === 0) {
    return {
      granularity: 'month',
      points: [],
      totalSales: 0,
      totalMargin: 0,
      totalOrders: 0,
      maxValue: 0,
    };
  }

  let minTs = validEntries[0].date.getTime();
  let maxTs = minTs;
  const uniqueDays = new Set<string>();

  for (const entry of validEntries) {
    const ts = entry.date.getTime();
    if (ts < minTs) minTs = ts;
    if (ts > maxTs) maxTs = ts;
    uniqueDays.add(formatDayKey(entry.date));
  }

  const spanDays = Math.ceil((maxTs - minTs) / (1000 * 60 * 60 * 24));
  const useDaily = spanDays <= 35 && uniqueDays.size <= 14;
  const granularity: 'day' | 'month' = useDaily ? 'day' : 'month';

  const bucketMap = new Map<string, SalesTimelinePoint>();

  for (const { order, date } of validEntries) {
    const key = useDaily ? formatDayKey(date) : formatMonthKey(date);
    const label = useDaily ? formatDayShortLabel(date) : formatMonthShortLabel(date);
    const fullLabel = useDaily
      ? date.toLocaleDateString('pt-BR')
      : formatMonthFullLabel(date);

    const salesAmount = Number(order.totalAmount) || 0;
    const receivable = calculateOrderReceivable(order, products);
    const marginAmount = Number(receivable.receivableExpected) || 0;

    const existing = bucketMap.get(key);
    if (existing) {
      existing.sales = round2(existing.sales + salesAmount);
      existing.margin = round2(existing.margin + marginAmount);
      existing.ordersCount += 1;
    } else {
      bucketMap.set(key, {
        key,
        label,
        fullLabel,
        sales: round2(salesAmount),
        margin: round2(marginAmount),
        ordersCount: 1,
      });
    }
  }

  const sortedPoints = Array.from(bucketMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-maxPoints);

  let totalSales = 0;
  let totalMargin = 0;
  let totalOrders = 0;
  let maxValue = 0;

  for (const pt of sortedPoints) {
    totalSales = round2(totalSales + pt.sales);
    totalMargin = round2(totalMargin + pt.margin);
    totalOrders += pt.ordersCount;
    maxValue = Math.max(maxValue, pt.sales, pt.margin);
  }

  return {
    granularity,
    points: sortedPoints,
    totalSales,
    totalMargin,
    totalOrders,
    maxValue,
  };
}

/**
 * Breaks down active orders by client payment status for a crisp donut visualization.
 */
export function buildClientPaymentStatusBreakdown(orders: Order[]): DonutBreakdownData {
  const buckets: Record<
    'pago' | 'parcial' | 'aguardando' | 'atraso',
    { label: string; amount: number; count: number; color: string }
  > = {
    pago: { label: 'Pago', amount: 0, count: 0, color: '#059669' },
    parcial: { label: 'Parcial', amount: 0, count: 0, color: '#0284c7' },
    aguardando: { label: 'Aguardando / A conferir', amount: 0, count: 0, color: '#d97706' },
    atraso: { label: 'Em atraso', amount: 0, count: 0, color: '#e11d48' },
  };

  let totalAmount = 0;
  let totalCount = 0;

  for (const order of orders) {
    if (!isActiveOrder(order)) continue;
    const amount = Math.max(0, Number(order.totalAmount) || 0);
    const debtInfo = resolveOrderClientDebt(order);
    const status = order.clientPaymentStatus || 'a_conferir';

    let targetKey: 'pago' | 'parcial' | 'aguardando' | 'atraso';
    if (status === 'pago_ao_fornecedor' || (debtInfo.paidAmount > 0 && debtInfo.debtAmount <= 0.01)) {
      targetKey = 'pago';
    } else if (status === 'em_atraso') {
      targetKey = 'atraso';
    } else if (status === 'pagamento_parcial' || debtInfo.paidAmount > 0) {
      targetKey = 'parcial';
    } else {
      targetKey = 'aguardando';
    }

    buckets[targetKey].amount = round2(buckets[targetKey].amount + amount);
    buckets[targetKey].count += 1;
    totalAmount = round2(totalAmount + amount);
    totalCount += 1;
  }

  const segments: DonutSegment[] = (['pago', 'parcial', 'aguardando', 'atraso'] as const)
    .map((key) => {
      const b = buckets[key];
      return {
        key,
        label: b.label,
        amount: b.amount,
        count: b.count,
        percentage: totalAmount > 0 ? round2((b.amount / totalAmount) * 100) : 0,
        color: b.color,
      };
    })
    .filter((s) => s.count > 0);

  return {
    totalAmount,
    totalCount,
    segments,
  };
}

/**
 * Monthly comparison of Received Commissions vs. Field Expenses and Net Cashflow.
 */
export function buildFinancialCashflowSeries(
  movements: FinancialMovement[],
  financialEntries: FinancialEntry[] = [],
  maxMonths = 8
): CashflowSeries {
  const bucketMap = new Map<string, CashflowPoint>();

  const upsertBucket = (date: Date): CashflowPoint => {
    const key = formatMonthKey(date);
    const existing = bucketMap.get(key);
    if (existing) return existing;
    const created: CashflowPoint = {
      key,
      label: formatMonthShortLabel(date),
      fullLabel: formatMonthFullLabel(date),
      received: 0,
      expenses: 0,
      net: 0,
    };
    bucketMap.set(key, created);
    return created;
  };

  for (const mov of movements) {
    if (mov.type !== 'recebimento_comissao' && mov.type !== 'despesa_operacional') continue;
    const parsed = parseDateSafely(mov.date || mov.createdAt);
    if (!parsed) continue;
    const amount = Math.max(0, Number(mov.amount) || 0);
    if (amount <= 0) continue;

    const bucket = upsertBucket(parsed);
    if (mov.type === 'recebimento_comissao') {
      bucket.received = round2(bucket.received + amount);
    } else {
      bucket.expenses = round2(bucket.expenses + amount);
    }
    bucket.net = round2(bucket.received - bucket.expenses);
  }

  for (const entry of financialEntries) {
    if (entry.type !== 'expense') continue;
    const parsed = parseDateSafely(entry.paymentDate || entry.dueDate || entry.createdAt);
    if (!parsed) continue;
    const amount = Math.max(0, Number(entry.amount) || 0);
    if (amount <= 0) continue;

    const bucket = upsertBucket(parsed);
    bucket.expenses = round2(bucket.expenses + amount);
    bucket.net = round2(bucket.received - bucket.expenses);
  }

  const points = Array.from(bucketMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-maxMonths);

  let totalReceived = 0;
  let totalExpenses = 0;
  let maxValue = 0;

  for (const pt of points) {
    totalReceived = round2(totalReceived + pt.received);
    totalExpenses = round2(totalExpenses + pt.expenses);
    maxValue = Math.max(maxValue, pt.received, pt.expenses);
  }

  return {
    points,
    totalReceived,
    totalExpenses,
    totalNet: round2(totalReceived - totalExpenses),
    maxValue,
  };
}

/**
 * Aggregates field expenses by category (top 5 + "Outras") for donut chart display.
 */
export function buildExpenseCategoryBreakdown(
  movements: FinancialMovement[],
  financialEntries: FinancialEntry[] = []
): DonutBreakdownData {
  const catMap = new Map<string, { amount: number; count: number }>();

  const addExpense = (rawCategory: string | undefined, rawAmount: number) => {
    const amount = Math.max(0, Number(rawAmount) || 0);
    if (amount <= 0) return;
    const category = (rawCategory || 'Outras Despesas').trim() || 'Outras Despesas';
    const current = catMap.get(category);
    if (current) {
      current.amount = round2(current.amount + amount);
      current.count += 1;
    } else {
      catMap.set(category, { amount: round2(amount), count: 1 });
    }
  };

  for (const mov of movements) {
    if (mov.type !== 'despesa_operacional') continue;
    addExpense(mov.category, mov.amount);
  }

  for (const entry of financialEntries) {
    if (entry.type !== 'expense') continue;
    addExpense(entry.category, entry.amount);
  }

  const sorted = Array.from(catMap.entries()).sort((a, b) => b[1].amount - a[1].amount);
  const totalAmount = round2(sorted.reduce((sum, [, v]) => sum + v.amount, 0));
  const totalCount = sorted.reduce((sum, [, v]) => sum + v.count, 0);

  if (sorted.length === 0 || totalAmount <= 0) {
    return { totalAmount: 0, totalCount: 0, segments: [] };
  }

  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5);

  const combined: Array<[string, { amount: number; count: number }]> = [...top];
  if (rest.length > 0) {
    const restAmount = round2(rest.reduce((sum, [, v]) => sum + v.amount, 0));
    const restCount = rest.reduce((sum, [, v]) => sum + v.count, 0);
    combined.push(['Outras categorias', { amount: restAmount, count: restCount }]);
  }

  const segments: DonutSegment[] = combined.map(([label, stats], idx) => ({
    key: `${label.toLowerCase().replace(/\s+/g, '_')}_${idx}`,
    label,
    amount: stats.amount,
    count: stats.count,
    percentage: round2((stats.amount / totalAmount) * 100),
    color: EXPENSE_PALETTE[idx % EXPENSE_PALETTE.length],
  }));

  return {
    totalAmount,
    totalCount,
    segments,
  };
}
