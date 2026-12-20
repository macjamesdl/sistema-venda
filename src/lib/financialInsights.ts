import { FinancialEntry, FinancialMovement, Order, Product } from '../types';
import { formatDateToISOLocal, parseDateSafely } from './dateFilters';
import { calculateOrderReceivable } from './orderCalculations';
import { OrderClientDebtBreakdown, resolveOrderClientDebt } from './clientDebts';

export type AccountingRegime = 'caixa' | 'competencia';

export interface PercentageDelta {
  percent: number | null;
  direction: 'up' | 'down' | 'flat';
  previousValue: number;
}

export type DueDateBucketKey =
  | 'overdue'
  | 'today'
  | 'next_7_days'
  | 'upcoming_or_unscheduled';

export interface DueDateReceivableItem {
  order: Order;
  debt: OrderClientDebtBreakdown;
  dueDateISO: string | null;
  daysDelta: number | null; // negative = days overdue, 0 = today, positive = days until due
  bucket: DueDateBucketKey;
}

export interface DueDateBucketSummary {
  key: DueDateBucketKey;
  label: string;
  count: number;
  totalDebt: number;
  items: DueDateReceivableItem[];
}

export interface ReceivablesByDueDateReport {
  buckets: DueDateBucketSummary[];
  totalOpenCount: number;
  totalOpenDebt: number;
  overdueCount: number;
  overdueTotal: number;
  dueTodayCount: number;
  dueTodayTotal: number;
  next7DaysCount: number;
  next7DaysTotal: number;
}

export interface DreMonthColumn {
  key: string; // YYYY-MM
  label: string; // Abr/26
  ordersCount: number;
  grossSales: number;
  supplierCost: number;
  grossMargin: number;
  marginPercent: number;
  receivedCommissions: number;
  effectiveRevenue: number;
  cashTimingGap: number; // receivedCommissions - grossMargin
  expensesByCategory: Record<string, number>;
  totalExpenses: number;
  netResult: number;
  netPercentOfSales: number;
}

export interface ManagerialDreReport {
  regime: AccountingRegime;
  months: DreMonthColumn[];
  expenseCategories: string[];
  totals: DreMonthColumn;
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

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Number(value.toFixed(2));
}

function isActiveOrder(order: Order): boolean {
  return order.status !== 'cancelled' && order.orderStatus !== 'cancelado';
}

function formatMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthShort(date: Date): string {
  return `${SHORT_MONTHS_PT[date.getMonth()]}/${String(date.getFullYear()).slice(-2)}`;
}

/**
 * Computes the exact previous comparison date range for a bounded period.
 * - Full calendar month -> exact previous calendar month
 * - Arbitrary N-day span -> preceding N-day span ending the day before startDate
 */
export function computePreviousDateRange(
  startDate: Date | null,
  endDate: Date | null
): { startDate: Date; endDate: Date } | null {
  if (!startDate || !endDate) return null;

  const s = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 0, 0, 0, 0);
  const e = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate(), 23, 59, 59, 999);
  if (e.getTime() < s.getTime()) return null;

  const lastDayOfStartMonth = new Date(s.getFullYear(), s.getMonth() + 1, 0).getDate();
  const isFullCalendarMonth =
    s.getDate() === 1 &&
    s.getFullYear() === e.getFullYear() &&
    s.getMonth() === e.getMonth() &&
    e.getDate() === lastDayOfStartMonth;

  if (isFullCalendarMonth) {
    const prevStart = new Date(s.getFullYear(), s.getMonth() - 1, 1, 0, 0, 0, 0);
    const prevEnd = new Date(s.getFullYear(), s.getMonth(), 0, 23, 59, 59, 999);
    return { startDate: prevStart, endDate: prevEnd };
  }

  const msPerDay = 24 * 60 * 60 * 1000;
  const startDayNum = Math.floor(Date.UTC(s.getFullYear(), s.getMonth(), s.getDate()) / msPerDay);
  const endDayNum = Math.floor(Date.UTC(e.getFullYear(), e.getMonth(), e.getDate()) / msPerDay);
  const spanDays = Math.max(1, endDayNum - startDayNum + 1);

  const prevEnd = new Date(s.getFullYear(), s.getMonth(), s.getDate() - 1, 23, 59, 59, 999);
  const prevStart = new Date(
    s.getFullYear(),
    s.getMonth(),
    s.getDate() - spanDays,
    0,
    0,
    0,
    0
  );

  return { startDate: prevStart, endDate: prevEnd };
}

/**
 * Computes percentage variation vs. previous period without misleading infinity/zero division.
 */
export function computePercentageDelta(
  currentValue: number,
  previousValue: number
): PercentageDelta {
  const curr = round2(currentValue);
  const prev = round2(previousValue);

  if (Math.abs(prev) < 0.01) {
    return {
      percent: null,
      direction: curr > 0 ? 'up' : curr < 0 ? 'down' : 'flat',
      previousValue: prev,
    };
  }

  const rawPct = ((curr - prev) / Math.abs(prev)) * 100;
  const percent = Number(rawPct.toFixed(1));
  const direction = percent > 0.05 ? 'up' : percent < -0.05 ? 'down' : 'flat';

  return { percent, direction, previousValue: prev };
}

/**
 * Groups unpaid active client orders into actionable maturity buckets:
 * Overdue, Due Today, Next 7 Days, and Upcoming / Unscheduled.
 */
export function buildReceivablesByDueDate(
  orders: Order[],
  referenceDate: Date = new Date()
): ReceivablesByDueDateReport {
  const todayLocal = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );
  const msPerDay = 24 * 60 * 60 * 1000;
  const todayDayNum = Math.floor(
    Date.UTC(todayLocal.getFullYear(), todayLocal.getMonth(), todayLocal.getDate()) / msPerDay
  );

  const bucketsMap: Record<DueDateBucketKey, DueDateBucketSummary> = {
    overdue: { key: 'overdue', label: 'Em Atraso', count: 0, totalDebt: 0, items: [] },
    today: { key: 'today', label: 'Vence Hoje', count: 0, totalDebt: 0, items: [] },
    next_7_days: { key: 'next_7_days', label: 'Próximos 7 dias', count: 0, totalDebt: 0, items: [] },
    upcoming_or_unscheduled: {
      key: 'upcoming_or_unscheduled',
      label: 'A vencer / Sem vencimento',
      count: 0,
      totalDebt: 0,
      items: [],
    },
  };

  for (const order of orders) {
    if (!isActiveOrder(order)) continue;
    const debt = resolveOrderClientDebt(order);
    if (!debt.isInDebt || debt.debtAmount <= 0.01) continue;

    const parsedDue = order.paymentDueDate ? parseDateSafely(order.paymentDueDate) : null;
    const dueDateISO = parsedDue ? formatDateToISOLocal(parsedDue) : null;

    let daysDelta: number | null = null;
    if (parsedDue) {
      const dueDayNum = Math.floor(
        Date.UTC(parsedDue.getFullYear(), parsedDue.getMonth(), parsedDue.getDate()) / msPerDay
      );
      daysDelta = dueDayNum - todayDayNum;
    }

    let bucket: DueDateBucketKey;
    if (order.clientPaymentStatus === 'em_atraso' || (daysDelta !== null && daysDelta < 0)) {
      bucket = 'overdue';
    } else if (daysDelta === 0) {
      bucket = 'today';
    } else if (daysDelta !== null && daysDelta > 0 && daysDelta <= 7) {
      bucket = 'next_7_days';
    } else {
      bucket = 'upcoming_or_unscheduled';
    }

    const item: DueDateReceivableItem = {
      order,
      debt,
      dueDateISO,
      daysDelta,
      bucket,
    };

    bucketsMap[bucket].items.push(item);
    bucketsMap[bucket].count += 1;
    bucketsMap[bucket].totalDebt = round2(bucketsMap[bucket].totalDebt + debt.debtAmount);
  }

  // Sort items within each bucket: most urgent / largest debt first
  for (const key of Object.keys(bucketsMap) as DueDateBucketKey[]) {
    bucketsMap[key].items.sort((a, b) => {
      if (a.daysDelta !== null && b.daysDelta !== null && a.daysDelta !== b.daysDelta) {
        return a.daysDelta - b.daysDelta;
      }
      if (a.daysDelta !== null && b.daysDelta === null) return -1;
      if (a.daysDelta === null && b.daysDelta !== null) return 1;
      return b.debt.debtAmount - a.debt.debtAmount;
    });
  }

  const orderedBuckets: DueDateBucketSummary[] = [
    bucketsMap.overdue,
    bucketsMap.today,
    bucketsMap.next_7_days,
    bucketsMap.upcoming_or_unscheduled,
  ];

  const totalOpenCount = orderedBuckets.reduce((acc, b) => acc + b.count, 0);
  const totalOpenDebt = round2(orderedBuckets.reduce((acc, b) => acc + b.totalDebt, 0));

  return {
    buckets: orderedBuckets,
    totalOpenCount,
    totalOpenDebt,
    overdueCount: bucketsMap.overdue.count,
    overdueTotal: bucketsMap.overdue.totalDebt,
    dueTodayCount: bucketsMap.today.count,
    dueTodayTotal: bucketsMap.today.totalDebt,
    next7DaysCount: bucketsMap.next_7_days.count,
    next7DaysTotal: bucketsMap.next_7_days.totalDebt,
  };
}

/**
 * Builds a monthly collapsible Managerial DRE (Income Statement) comparing
 * Gross Sales -> Supplier Cost (CMV) -> Gross Margin -> Cash/Accrual Revenue ->
 * Field Expenses (by Category) -> Net Operating Result side by side.
 */
export function buildManagerialDre(params: {
  orders: Order[];
  products: Product[];
  movements: FinancialMovement[];
  financialEntries?: FinancialEntry[];
  regime: AccountingRegime;
  maxMonths?: number;
}): ManagerialDreReport {
  const {
    orders,
    products,
    movements,
    financialEntries = [],
    regime,
    maxMonths = 6,
  } = params;

  const monthMap = new Map<string, DreMonthColumn>();
  const allCategories = new Set<string>();

  const upsertMonth = (date: Date): DreMonthColumn => {
    const key = formatMonthKey(date);
    const existing = monthMap.get(key);
    if (existing) return existing;
    const created: DreMonthColumn = {
      key,
      label: formatMonthShort(date),
      ordersCount: 0,
      grossSales: 0,
      supplierCost: 0,
      grossMargin: 0,
      marginPercent: 0,
      receivedCommissions: 0,
      effectiveRevenue: 0,
      cashTimingGap: 0,
      expensesByCategory: {},
      totalExpenses: 0,
      netResult: 0,
      netPercentOfSales: 0,
    };
    monthMap.set(key, created);
    return created;
  };

  for (const order of orders) {
    if (!isActiveOrder(order)) continue;
    const parsed = parseDateSafely(order.orderDate || order.createdAt);
    if (!parsed) continue;
    const col = upsertMonth(parsed);
    const receivable = calculateOrderReceivable(order, products);
    const salesAmount = Math.max(0, Number(order.totalAmount) || 0);
    const costAmount = Math.max(0, Number(receivable.costAmount) || 0);
    const marginAmount = Number(receivable.receivableExpected) || 0;

    col.ordersCount += 1;
    col.grossSales = round2(col.grossSales + salesAmount);
    col.supplierCost = round2(col.supplierCost + costAmount);
    col.grossMargin = round2(col.grossMargin + marginAmount);
  }

  for (const mov of movements) {
    if (mov.type !== 'recebimento_comissao' && mov.type !== 'despesa_operacional') continue;
    const parsed = parseDateSafely(mov.date || mov.createdAt);
    if (!parsed) continue;
    const amount = Math.max(0, Number(mov.amount) || 0);
    if (amount <= 0) continue;

    const col = upsertMonth(parsed);
    if (mov.type === 'recebimento_comissao') {
      col.receivedCommissions = round2(col.receivedCommissions + amount);
    } else {
      const cat = (mov.category || 'Outras Despesas').trim() || 'Outras Despesas';
      allCategories.add(cat);
      col.expensesByCategory[cat] = round2((col.expensesByCategory[cat] || 0) + amount);
      col.totalExpenses = round2(col.totalExpenses + amount);
    }
  }

  for (const entry of financialEntries) {
    if (entry.type !== 'expense') continue;
    const parsed = parseDateSafely(entry.paymentDate || entry.dueDate || entry.createdAt);
    if (!parsed) continue;
    const amount = Math.max(0, Number(entry.amount) || 0);
    if (amount <= 0) continue;

    const col = upsertMonth(parsed);
    const cat = (entry.category || 'Outras Despesas').trim() || 'Outras Despesas';
    allCategories.add(cat);
    col.expensesByCategory[cat] = round2((col.expensesByCategory[cat] || 0) + amount);
    col.totalExpenses = round2(col.totalExpenses + amount);
  }

  const finalizeColumn = (col: DreMonthColumn): DreMonthColumn => {
    const effectiveRevenue =
      regime === 'caixa' ? col.receivedCommissions : col.grossMargin;
    const netResult = round2(effectiveRevenue - col.totalExpenses);
    return {
      ...col,
      marginPercent:
        col.grossSales > 0 ? Number(((col.grossMargin / col.grossSales) * 100).toFixed(1)) : 0,
      effectiveRevenue: round2(effectiveRevenue),
      cashTimingGap: round2(col.receivedCommissions - col.grossMargin),
      netResult,
      netPercentOfSales:
        col.grossSales > 0 ? Number(((netResult / col.grossSales) * 100).toFixed(1)) : 0,
    };
  };

  const months = Array.from(monthMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-maxMonths)
    .map(finalizeColumn);

  const totalsRaw: DreMonthColumn = {
    key: 'total',
    label: 'Total',
    ordersCount: 0,
    grossSales: 0,
    supplierCost: 0,
    grossMargin: 0,
    marginPercent: 0,
    receivedCommissions: 0,
    effectiveRevenue: 0,
    cashTimingGap: 0,
    expensesByCategory: {},
    totalExpenses: 0,
    netResult: 0,
    netPercentOfSales: 0,
  };

  for (const m of months) {
    totalsRaw.ordersCount += m.ordersCount;
    totalsRaw.grossSales = round2(totalsRaw.grossSales + m.grossSales);
    totalsRaw.supplierCost = round2(totalsRaw.supplierCost + m.supplierCost);
    totalsRaw.grossMargin = round2(totalsRaw.grossMargin + m.grossMargin);
    totalsRaw.receivedCommissions = round2(totalsRaw.receivedCommissions + m.receivedCommissions);
    totalsRaw.totalExpenses = round2(totalsRaw.totalExpenses + m.totalExpenses);
    for (const [cat, val] of Object.entries(m.expensesByCategory)) {
      totalsRaw.expensesByCategory[cat] = round2((totalsRaw.expensesByCategory[cat] || 0) + val);
    }
  }

  const totals = finalizeColumn(totalsRaw);

  const expenseCategories = Array.from(allCategories).sort(
    (a, b) => (totals.expensesByCategory[b] || 0) - (totals.expensesByCategory[a] || 0)
  );

  return {
    regime,
    months,
    expenseCategories,
    totals,
  };
}

/**
 * Generates a semicolon-delimited UTF-8 CSV (Excel PT-BR friendly) from a Managerial DRE report.
 */
export function buildDreCsvContent(dre: ManagerialDreReport): string {
  const cols = [...dre.months, dre.totals];
  const header = ['Linha DRE', ...cols.map((c) => c.label)].join(';');
  const fmt = (n: number) => n.toFixed(2).replace('.', ',');

  const rows: string[] = [
    ['(+) Receita Bruta de Vendas', ...cols.map((c) => fmt(c.grossSales))].join(';'),
    ['(-) Custo dos Produtos (Fornecedor)', ...cols.map((c) => fmt(-c.supplierCost))].join(';'),
    ['(=) Margem Bruta (Venda - Custo)', ...cols.map((c) => fmt(c.grossMargin))].join(';'),
    [
      '(=) Margem Bruta (%)',
      ...cols.map((c) => `${c.marginPercent.toFixed(1).replace('.', ',')}%`),
    ].join(';'),
  ];

  if (dre.regime === 'caixa') {
    rows.push(
      ['(+/-) Ajuste Regime de Caixa (Recebido - Gerado)', ...cols.map((c) => fmt(c.cashTimingGap))].join(';')
    );
    rows.push(
      ['(=) Comissoes Efetivamente Recebidas', ...cols.map((c) => fmt(c.receivedCommissions))].join(';')
    );
  }

  rows.push(['(-) Despesas Operacionais de Campo', ...cols.map((c) => fmt(-c.totalExpenses))].join(';'));

  for (const cat of dre.expenseCategories) {
    rows.push(
      [`   - ${cat}`, ...cols.map((c) => fmt(-(c.expensesByCategory[cat] || 0)))].join(';')
    );
  }

  rows.push(['(=) Resultado Liquido Operacional', ...cols.map((c) => fmt(c.netResult))].join(';'));
  rows.push(
    [
      '(=) Resultado / Vendas (%)',
      ...cols.map((c) => `${c.netPercentOfSales.toFixed(1).replace('.', ',')}%`),
    ].join(';')
  );

  return `\uFEFF${header}\n${rows.join('\n')}`;
}
