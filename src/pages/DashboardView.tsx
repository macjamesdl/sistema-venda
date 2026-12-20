import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  TrendingUp,
  ClipboardList,
  Clock,
  CircleDollarSign,
  Users,
  Package,
  PlusCircle,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  RotateCcw,
  Sparkles,
  Trash2,
  Eye,
  X,
  MessageCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { useSales } from '../context/SalesContext';
import { NavigationTab, Order } from '../types';
import { DateRangePreset } from '../types/reports';
import { formatCurrency } from '../lib/formatters';
import {
  computeDateRange,
  formatDateBR,
  formatDateToISOLocal,
  parseDateSafely,
} from '../lib/dateFilters';
import { calculateDashboardPeriodSummary } from '../lib/orderCalculations';
import { buildClientDebtsReport } from '../lib/clientDebts';
import {
  buildClientPaymentStatusBreakdown,
  buildSalesTimelineSeries,
} from '../lib/analyticsCharts';
import {
  buildReceivablesByDueDate,
  computePercentageDelta,
  computePreviousDateRange,
  PercentageDelta,
} from '../lib/financialInsights';
import {
  bentoContainerVariants,
  bentoItemVariants,
  PILL_SPRING,
} from '../lib/motion';
import {
  DonutBreakdownChart,
  SalesEvolutionChart,
} from '../components/charts/AnalyticsCharts';
import { ReceiptChatAssistant } from '../components/financial/ReceiptChatAssistant';
import { ExpenseModal, ExpenseInitialData } from '../components/financial/ExpenseModal';
import {
  CommissionModal,
  CommissionReceiptInitialData,
} from '../components/financial/CommissionModal';
import {
  ClientPaymentModal,
  ClientPaymentInitialData,
} from '../components/financial/ClientPaymentModal';

interface DashboardViewProps {
  onNavigate: (tab: NavigationTab) => void;
  onOpenClientDebts?: () => void;
  onOpenWhatsAppReceipt?: () => void;
  onOpenNewOrder: () => void;
  onOpenCustomerModal: () => void;
  onOpenProductModal: () => void;
  onSelectOrder: (order: Order) => void;
}

const applyDateMaskBR = (raw: string): string => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

const brDateToISO = (brVal: string): string => {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(brVal.trim())) return '';
  const parsed = parseDateSafely(brVal.trim());
  if (!parsed) return '';
  return formatDateToISOLocal(parsed);
};

const isoDateToBR = (isoVal: string): string => {
  if (!isoVal) return '';
  const parsed = parseDateSafely(isoVal);
  if (!parsed) return '';
  return parsed.toLocaleDateString('pt-BR');
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onOpenClientDebts,
  onOpenWhatsAppReceipt,
  onOpenNewOrder,
  onOpenCustomerModal,
  onOpenProductModal,
  onSelectOrder,
}) => {
  const {
    orders,
    customers,
    products,
    financialEntries,
    financialMovements,
    deleteOrder,
  } = useSales();

  const [deleteTargetOrder, setDeleteTargetOrder] = useState<Order | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [isUnconfiguredCostsModalOpen, setIsUnconfiguredCostsModalOpen] = useState(false);
  const [isReceiptAssistantOpen, setIsReceiptAssistantOpen] = useState(false);
  const [showCustomDates, setShowCustomDates] = useState(false);

  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [startInputBR, setStartInputBR] = useState<string>('');
  const [endInputBR, setEndInputBR] = useState<string>('');
  const [startISO, setStartISO] = useState<string>('');
  const [endISO, setEndISO] = useState<string>('');

  // Modals pre-filled by the on-demand Receipt AI Assistant
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseInitialData, setExpenseInitialData] = useState<ExpenseInitialData | null>(null);

  const [selectedOrderForCommission, setSelectedOrderForCommission] = useState<Order | null>(null);
  const [commissionReceiptInitialData, setCommissionReceiptInitialData] =
    useState<CommissionReceiptInitialData | null>(null);
  const [isCommissionModalOpen, setIsCommissionModalOpen] = useState(false);

  const [selectedOrderForPayment, setSelectedOrderForPayment] = useState<Order | null>(null);
  const [clientPaymentInitialData, setClientPaymentInitialData] =
    useState<ClientPaymentInitialData | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const handleSelectPreset = (nextPreset: DateRangePreset) => {
    setPreset(nextPreset);
    if (nextPreset === 'all') {
      setStartISO('');
      setEndISO('');
      setStartInputBR('');
      setEndInputBR('');
      setShowCustomDates(false);
      return;
    }
    const range = computeDateRange(nextPreset);
    const sISO = formatDateToISOLocal(range.startDate);
    const eISO = formatDateToISOLocal(range.endDate);
    setStartISO(sISO);
    setEndISO(eISO);
    setStartInputBR(isoDateToBR(sISO));
    setEndInputBR(isoDateToBR(eISO));
  };

  const handleStartTextChange = (val: string) => {
    const masked = applyDateMaskBR(val);
    setStartInputBR(masked);
    if (masked === '') {
      setStartISO('');
      setPreset(!endISO ? 'all' : 'custom');
      return;
    }
    const iso = brDateToISO(masked);
    if (iso) {
      setStartISO(iso);
      setPreset('custom');
    }
  };

  const handleEndTextChange = (val: string) => {
    const masked = applyDateMaskBR(val);
    setEndInputBR(masked);
    if (masked === '') {
      setEndISO('');
      setPreset(!startISO ? 'all' : 'custom');
      return;
    }
    const iso = brDateToISO(masked);
    if (iso) {
      setEndISO(iso);
      setPreset('custom');
    }
  };

  const handleStartNativeChange = (isoVal: string) => {
    setStartISO(isoVal);
    setStartInputBR(isoDateToBR(isoVal));
    setPreset(!isoVal && !endISO ? 'all' : 'custom');
  };

  const handleEndNativeChange = (isoVal: string) => {
    setEndISO(isoVal);
    setEndInputBR(isoDateToBR(isoVal));
    setPreset(!isoVal && !startISO ? 'all' : 'custom');
  };

  const activeRange = useMemo(() => {
    if (preset === 'all' && !startISO && !endISO) {
      return {
        label: 'Todo o período',
        startDate: null as Date | null,
        endDate: null as Date | null,
      };
    }
    if (preset === 'custom') {
      const sDate = startISO ? parseDateSafely(startISO) : null;
      const eDate = endISO ? parseDateSafely(endISO) : null;
      let label = 'Todo o período';
      if (sDate && eDate) {
        label = `${formatDateBR(sDate)} a ${formatDateBR(eDate)}`;
      } else if (sDate) {
        label = `A partir de ${formatDateBR(sDate)}`;
      } else if (eDate) {
        label = `Até ${formatDateBR(eDate)}`;
      }
      return { label, startDate: sDate, endDate: eDate };
    }
    const computed = computeDateRange(preset, startISO, endISO);
    return {
      label: computed.label,
      startDate: computed.startDate,
      endDate: computed.endDate,
    };
  }, [preset, startISO, endISO]);

  const summary = useMemo(
    () =>
      calculateDashboardPeriodSummary(
        orders,
        products,
        financialMovements,
        financialEntries,
        {
          startDate: activeRange.startDate,
          endDate: activeRange.endDate,
        }
      ),
    [orders, products, financialMovements, financialEntries, activeRange]
  );

  const previousPeriodSummary = useMemo(() => {
    const prevRange = computePreviousDateRange(activeRange.startDate, activeRange.endDate);
    if (!prevRange) return null;
    return calculateDashboardPeriodSummary(
      orders,
      products,
      financialMovements,
      financialEntries,
      prevRange
    );
  }, [orders, products, financialMovements, financialEntries, activeRange]);

  const deltas = useMemo(() => {
    if (!previousPeriodSummary) {
      return null;
    }
    return {
      sales: computePercentageDelta(
        summary.activeSalesTotal,
        previousPeriodSummary.activeSalesTotal
      ),
      margin: computePercentageDelta(
        summary.generatedMarginTotal,
        previousPeriodSummary.generatedMarginTotal
      ),
      net: computePercentageDelta(
        summary.netRevenueInPeriod,
        previousPeriodSummary.netRevenueInPeriod
      ),
    };
  }, [summary, previousPeriodSummary]);

  const averageTicket = useMemo(
    () =>
      summary.activeOrdersCount > 0
        ? Number((summary.activeSalesTotal / summary.activeOrdersCount).toFixed(2))
        : 0,
    [summary.activeOrdersCount, summary.activeSalesTotal]
  );

  const clientDebtsSummary = useMemo(
    () => buildClientDebtsReport(summary.activeOrders, customers),
    [summary.activeOrders, customers]
  );

  const dueDateAlerts = useMemo(
    () => buildReceivablesByDueDate(orders),
    [orders]
  );

  const salesTimelineSeries = useMemo(
    () => buildSalesTimelineSeries(summary.activeOrders, products, 10),
    [summary.activeOrders, products]
  );

  const paymentStatusBreakdown = useMemo(
    () => buildClientPaymentStatusBreakdown(summary.activeOrders),
    [summary.activeOrders]
  );

  const renderDeltaBadge = (delta: PercentageDelta | undefined, onAnchor = false) => {
    if (!delta || delta.percent === null) return null;
    const isUp = delta.direction === 'up';
    const isDown = delta.direction === 'down';
    const sign = delta.percent > 0 ? '+' : '';
    const pillClass = onAnchor
      ? isUp
        ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/25'
        : isDown
        ? 'bg-rose-400/15 text-rose-300 border border-rose-400/25'
        : 'bg-white/10 text-slate-300 border border-white/15'
      : isUp
      ? 'bg-emerald-500/12 text-emerald-500 border border-emerald-500/20'
      : isDown
      ? 'bg-rose-500/12 text-rose-500 border border-rose-500/20'
      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]';

    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold num-tabular shrink-0 ${pillClass}`}
      >
        {sign}
        {delta.percent.toFixed(1).replace('.', ',')}%
      </span>
    );
  };

  const isFiltered = preset !== 'all' || Boolean(startISO) || Boolean(endISO);

  const quickShortcuts: { id: DateRangePreset; label: string }[] = [
    { id: 'today', label: 'Hoje' },
    { id: 'last_7_days', label: '7 dias' },
    { id: 'current_month', label: 'Mês atual' },
    { id: 'previous_month', label: 'Mês anterior' },
    { id: 'all', label: 'Todo o período' },
  ];

  const getOrderStatusMeta = (order: Order) => {
    if (order.orderStatus === 'cancelado' || order.status === 'cancelled') {
      return {
        label: 'Cancelado',
        badge: 'bg-rose-500/12 text-rose-400 border border-rose-500/20',
      };
    }
    if (order.orderStatus === 'entregue' || order.status === 'delivered') {
      return {
        label: 'Entregue',
        badge: 'bg-cyan-500/12 text-cyan-500 dark:text-cyan-300 border border-cyan-500/20',
      };
    }
    if (order.orderStatus === 'enviado_ao_fornecedor' || order.status === 'sent_to_supplier') {
      return {
        label: 'No Fornecedor',
        badge: 'bg-blue-500/12 text-blue-500 dark:text-blue-300 border border-blue-500/20',
      };
    }
    return {
      label: 'Registrado',
      badge: 'bg-amber-500/12 text-amber-500 dark:text-amber-300 border border-amber-500/20',
    };
  };

  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4 sm:space-y-5 max-w-7xl mx-auto pb-12"
    >
      {/* Period Filter Bar — Sliding Pill Selector */}
      <motion.div
        variants={bentoItemVariants}
        className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3 sm:px-4 sm:py-3 space-y-3 transition-colors duration-300"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] w-fit max-w-full">
            {quickShortcuts.map((btn) => {
              const isActive = preset === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  data-plain="true"
                  onClick={() => handleSelectPreset(btn.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-cyan-400'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="dashboardPeriodPill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-cyan-500/15 border border-cyan-400/30 pointer-events-none"
                    />
                  )}
                  <span className="relative z-10">{btn.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)] md:hidden">
              {activeRange.label}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-plain="true"
                onClick={() => setShowCustomDates((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  showCustomDates || preset === 'custom'
                    ? 'bg-cyan-500/15 border-cyan-400/30 text-cyan-400'
                    : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{preset === 'custom' ? activeRange.label : 'Datas'}</span>
              </button>
              {isFiltered && (
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => handleSelectPreset('all')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold transition-colors cursor-pointer"
                  title="Limpar filtro de período"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Limpar</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {(showCustomDates || preset === 'custom') && (
          <div className="grid grid-cols-2 sm:flex items-center gap-2 pt-2.5 border-t border-[var(--border-hairline)]">
            <div className="editable-box min-w-0 flex items-center gap-1.5 rounded-full px-3 py-1.5">
              <label
                htmlFor="dash-date-start"
                className="text-[11px] font-bold text-[var(--text-secondary)] shrink-0"
              >
                De:
              </label>
              <input
                id="dash-date-start"
                type="text"
                data-editable-plain="true"
                inputMode="numeric"
                placeholder="DD/MM/AAAA"
                maxLength={10}
                value={startInputBR}
                onChange={(e) => handleStartTextChange(e.target.value)}
                className="w-full min-w-0 sm:w-24 bg-transparent text-xs font-mono font-bold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] num-tabular"
              />
              <div className="relative w-4 h-4 flex items-center justify-center text-[var(--text-secondary)] hover:text-cyan-400 shrink-0">
                <Calendar className="w-3.5 h-3.5 pointer-events-none" />
                <input
                  type="date"
                  aria-label="Selecionar data inicial"
                  value={startISO}
                  onChange={(e) => handleStartNativeChange(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </div>
            </div>

            <div className="editable-box min-w-0 flex items-center gap-1.5 rounded-full px-3 py-1.5">
              <label
                htmlFor="dash-date-end"
                className="text-[11px] font-bold text-[var(--text-secondary)] shrink-0"
              >
                Até:
              </label>
              <input
                id="dash-date-end"
                type="text"
                data-editable-plain="true"
                inputMode="numeric"
                placeholder="DD/MM/AAAA"
                maxLength={10}
                value={endInputBR}
                onChange={(e) => handleEndTextChange(e.target.value)}
                className="w-full min-w-0 sm:w-24 bg-transparent text-xs font-mono font-bold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] num-tabular"
              />
              <div className="relative w-4 h-4 flex items-center justify-center text-[var(--text-secondary)] hover:text-cyan-400 shrink-0">
                <Calendar className="w-3.5 h-3.5 pointer-events-none" />
                <input
                  type="date"
                  aria-label="Selecionar data final"
                  value={endISO}
                  onChange={(e) => handleEndNativeChange(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </div>
            </div>
          </div>
        )}
      </motion.div>

      {/* Compact Margin Protection Alert (only shown when items lack cost) */}
      {summary.itemsWithoutCostCount > 0 && (
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-amber-400/30 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <p className="text-[var(--text-primary)] font-medium leading-snug num-tabular">
              <strong>
                {summary.itemsWithoutCostCount}{' '}
                {summary.itemsWithoutCostCount === 1 ? 'item' : 'itens'}
              </strong>{' '}
              ({summary.ordersWithoutCostCount}{' '}
              {summary.ordersWithoutCostCount === 1 ? 'pedido' : 'pedidos'}) sem custo cadastrado — margem mantida em R$ 0,00 até atualização.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-plain="true"
              onClick={() => setIsUnconfiguredCostsModalOpen(true)}
              className="px-3.5 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-bold rounded-full transition-colors cursor-pointer text-xs inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Ver lista</span>
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={() => onNavigate('products')}
              className="px-3.5 py-1.5 bg-amber-500/18 hover:bg-amber-500/28 text-amber-400 border border-amber-400/30 font-bold rounded-full transition-colors cursor-pointer text-xs inline-flex items-center gap-1"
            >
              <span>Custos</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>
      )}

      {/* Due-Today / Overdue Cash Attention Strip (only shown when urgent) */}
      {(dueDateAlerts.overdueCount > 0 || dueDateAlerts.dueTodayCount > 0) && (
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-secondary)] num-tabular">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/12 text-rose-400 border border-rose-500/20 font-bold text-[11px]">
              Atenção em recebimentos
            </span>
            {dueDateAlerts.overdueCount > 0 && (
              <span>
                <strong className="text-[var(--text-primary)]">{dueDateAlerts.overdueCount}</strong>{' '}
                em atraso (
                <strong className="text-[var(--text-primary)]">
                  {formatCurrency(dueDateAlerts.overdueTotal)}
                </strong>
                )
              </span>
            )}
            {dueDateAlerts.dueTodayCount > 0 && (
              <span>
                <strong className="text-[var(--text-primary)]">
                  {dueDateAlerts.dueTodayCount}
                </strong>{' '}
                vencendo hoje (
                <strong className="text-[var(--text-primary)]">
                  {formatCurrency(dueDateAlerts.dueTodayTotal)}
                </strong>
                )
              </span>
            )}
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={() => (onOpenClientDebts ? onOpenClientDebts() : onNavigate('financial'))}
            className="text-xs font-bold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0 self-start sm:self-center"
          >
            <span>Cobrar / Dar baixa</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </motion.div>
      )}

      {/* Asymmetric Bento Row 1: Hero Anchor Card (4 cols) + 3 Clean KPI Cards (8 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* CARD ÂNCORA: RESULTADO LÍQUIDO — Always Deep Navy across all 3 themes */}
        <motion.div
          variants={bentoItemVariants}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2 }}
          style={{ background: 'var(--bg-anchor)' }}
          className="lg:col-span-4 relative overflow-hidden rounded-[22px] p-5 border border-cyan-400/20 text-white flex flex-col justify-between min-w-0"
        >
          {/* Subtle ambient cyan radial highlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-16 w-44 h-44 rounded-full bg-cyan-400/15 blur-3xl"
          />

          <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300/90">
              Resultado Líquido
            </span>
            {deltas ? (
              renderDeltaBadge(deltas.net, true)
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-400/15 text-cyan-300 border border-cyan-400/25">
                <CheckCircle2 className="w-3 h-3" />
                Caixa
              </span>
            )}
          </div>

          <div className="relative z-10 text-2xl sm:text-3xl font-extrabold text-white num-tabular tracking-tight truncate">
            {formatCurrency(summary.netRevenueInPeriod)}
          </div>

          <div className="relative z-10 mt-4 pt-3 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] text-slate-300 font-medium num-tabular">
            <span className="truncate">
              Rec <strong className="text-cyan-300">{formatCurrency(summary.commissionReceivedInPeriod)}</strong>
            </span>
            <span className="text-white/25">·</span>
            <span className="truncate">
              Desp <strong className="text-white">{formatCurrency(summary.expensesInPeriod)}</strong>
            </span>
          </div>
        </motion.div>

        {/* 3 Secondary Bento KPIs */}
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* 1. VENDAS NO PERÍODO */}
          <motion.div
            variants={bentoItemVariants}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.2 }}
            className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 flex flex-col justify-between min-w-0 transition-colors duration-300"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Vendas no Período
              </span>
              {deltas ? (
                renderDeltaBadge(deltas.sales)
              ) : (
                <TrendingUp className="w-4 h-4 text-cyan-400 shrink-0" />
              )}
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] num-tabular tracking-tight truncate">
              {formatCurrency(summary.activeSalesTotal)}
            </div>
            <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] font-medium num-tabular truncate">
              Ticket {formatCurrency(averageTicket)} · {summary.activeOrdersCount}{' '}
              {summary.activeOrdersCount === 1 ? 'pedido' : 'pedidos'} ·{' '}
              {summary.activePieces.toLocaleString('pt-BR')} pçs
            </div>
          </motion.div>

          {/* 2. A RECEBER (MARGEM) */}
          <motion.button
            type="button"
            data-plain="true"
            variants={bentoItemVariants}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.2 }}
            onClick={() => onNavigate('financial')}
            className="text-left rounded-[22px] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] p-5 transition-colors flex flex-col justify-between min-w-0 cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                A Receber (Margem)
              </span>
              {deltas ? (
                renderDeltaBadge(deltas.margin)
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/12 text-amber-500 border border-amber-500/20">
                  <Clock className="w-3 h-3" />
                  Previsto
                </span>
              )}
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] num-tabular tracking-tight truncate">
              {formatCurrency(summary.valorAReceber)}
            </div>
            <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-1 text-[11px] text-[var(--text-secondary)] font-medium num-tabular">
              <span className="truncate">
                Gerado {formatCurrency(summary.generatedMarginTotal)}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors shrink-0" />
            </div>
          </motion.button>

          {/* 3. A RECEBER CLIENTES */}
          <motion.button
            type="button"
            data-plain="true"
            variants={bentoItemVariants}
            whileHover={{ y: -2 }}
            transition={{ duration: 0.2 }}
            onClick={() => (onOpenClientDebts ? onOpenClientDebts() : onNavigate('financial'))}
            className="text-left rounded-[22px] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] p-5 transition-colors flex flex-col justify-between min-w-0 cursor-pointer group"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                A Receber Clientes
              </span>
              {clientDebtsSummary.totalDebt > 0 ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/12 text-rose-400 border border-rose-500/20 num-tabular shrink-0">
                  {clientDebtsSummary.totalClients} em aberto
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/12 text-cyan-400 border border-cyan-500/20 shrink-0">
                  Quitado
                </span>
              )}
            </div>
            <div className="text-xl sm:text-2xl font-extrabold text-[var(--text-primary)] num-tabular tracking-tight truncate">
              {formatCurrency(clientDebtsSummary.totalDebt)}
            </div>
            <div className="mt-4 pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-1 text-[11px] text-[var(--text-secondary)] font-medium num-tabular">
              <span className="truncate">
                {clientDebtsSummary.totalClients === 0
                  ? 'Tudo quitado no período'
                  : `${clientDebtsSummary.totalClients} ${
                      clientDebtsSummary.totalClients === 1
                        ? 'cliente com saldo'
                        : 'clientes com saldo'
                    }`}
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors shrink-0" />
            </div>
          </motion.button>
        </div>
      </div>

      {/* Asymmetric Bento Row 2: Sales Evolution (8 cols) + Payment Breakdown Donut (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <motion.div
          variants={bentoItemVariants}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2 }}
          className="lg:col-span-8"
        >
          <SalesEvolutionChart
            series={salesTimelineSeries}
            periodLabel={activeRange.label}
          />
        </motion.div>
        <motion.div
          variants={bentoItemVariants}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2 }}
          className="lg:col-span-4"
        >
          <DonutBreakdownChart
            title="Situação dos Recebimentos"
            subtitle="Distribuição dos pedidos ativos"
            data={paymentStatusBreakdown}
            countUnitSingular="pedido"
            countUnitPlural="pedidos"
            emptyMessage="Nenhum pedido ativo neste período."
          />
        </motion.div>
      </div>

      {/* Asymmetric Bento Row 3: Recent Orders (8 cols) + Quick Actions (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 8 Cols: Pedidos Recentes */}
        <motion.div
          variants={bentoItemVariants}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2 }}
          className="lg:col-span-8 rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 transition-colors duration-300"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)] mb-2">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight">
              Últimos Pedidos {isFiltered ? 'no Período' : ''}
            </h3>
            <button
              type="button"
              data-plain="true"
              onClick={() => onNavigate('orders')}
              className="text-xs font-bold text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
            >
              <span>Ver todos</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {summary.recentOrders.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <ClipboardList className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
              <div className="text-sm font-semibold text-[var(--text-primary)]">
                {isFiltered
                  ? 'Nenhum pedido encontrado no período'
                  : 'Nenhum pedido registrado'}
              </div>
              <div className="pt-1">
                {isFiltered ? (
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleSelectPreset('all')}
                    className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-xs font-bold cursor-pointer"
                  >
                    Ver Todo o Período
                  </button>
                ) : (
                  <button
                    type="button"
                    data-plain="true"
                    onClick={onOpenNewOrder}
                    className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-full text-xs font-bold cursor-pointer"
                  >
                    Emitir Primeiro Pedido
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {summary.recentOrders.map((order) => {
                const statusMeta = getOrderStatusMeta(order);
                const isCancelled =
                  order.orderStatus === 'cancelado' || order.status === 'cancelled';

                return (
                  <div
                    key={order.id}
                    onClick={() => onSelectOrder(order)}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 hover:bg-[var(--bg-card-hover)] px-2.5 -mx-2.5 rounded-2xl transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold text-xs text-[var(--text-secondary)] num-tabular shrink-0">
                          #{order.orderNumber}
                        </span>
                        <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {order.clientShortName || order.clientName || order.customerName}
                        </span>
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-1.5 mt-0.5 num-tabular">
                        <span className="truncate max-w-[150px] sm:max-w-none">
                          {order.clientCity || order.customerCity || 'Caruaru - PE'}
                        </span>
                        <span>·</span>
                        <span>{order.itemsCount} itens</span>
                        <span>·</span>
                        <span>{formatDateBR(order.orderDate || order.createdAt)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusMeta.badge}`}
                      >
                        {statusMeta.label}
                      </span>

                      <div className="text-right num-tabular min-w-[84px]">
                        <div className="text-sm font-bold text-[var(--text-primary)]">
                          {formatCurrency(order.totalAmount)}
                        </div>
                      </div>

                      {isCancelled && (
                        <button
                          type="button"
                          data-plain="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDeleteTargetOrder(order);
                          }}
                          title="Excluir pedido cancelado"
                          aria-label={`Excluir pedido #${order.orderNumber}`}
                          className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-rose-400 hover:bg-rose-500/12 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </motion.div>

        {/* Right 4 Cols: Streamlined Quick Actions (Only 1 Primary CTA + Neutral Hairline Secondary Buttons) */}
        <motion.div
          variants={bentoItemVariants}
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2 }}
          className="lg:col-span-4 rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 h-fit transition-colors duration-300"
        >
          <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight mb-3.5">
            Ações Rápidas
          </h3>

          <div className="space-y-2">
            {/* Sole Primary CTA */}
            <button
              type="button"
              data-plain="true"
              onClick={onOpenNewOrder}
              className="w-full flex items-center justify-between px-4 py-3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs transition-all cursor-pointer shadow-[0_8px_20px_-6px_rgba(6,182,212,0.45)]"
            >
              <span className="inline-flex items-center gap-2.5">
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span>Emitir Novo Pedido</span>
              </span>
              <ArrowUpRight className="w-4 h-4 opacity-90" />
            </button>

            {/* Standardized Neutral Secondary Actions with Hairline Border */}
            {onOpenWhatsAppReceipt && (
              <button
                type="button"
                data-plain="true"
                onClick={onOpenWhatsAppReceipt}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs transition-colors cursor-pointer group"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageCircle className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors shrink-0" />
                  <span>Baixa Comprovante (WhatsApp)</span>
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors" />
              </button>
            )}

            <button
              type="button"
              data-plain="true"
              onClick={() => setIsReceiptAssistantOpen(true)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs transition-colors cursor-pointer group"
            >
              <span className="inline-flex items-center gap-2.5">
                <Sparkles className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors shrink-0" />
                <span>Ler Comprovante com IA</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors" />
            </button>

            <button
              type="button"
              data-plain="true"
              onClick={() => {
                setExpenseInitialData(null);
                setIsExpenseModalOpen(true);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs transition-colors cursor-pointer group"
            >
              <span className="inline-flex items-center gap-2.5">
                <CircleDollarSign className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors shrink-0" />
                <span>Lançar Despesa de Rota</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors" />
            </button>

            <button
              type="button"
              data-plain="true"
              onClick={onOpenCustomerModal}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs transition-colors cursor-pointer group"
            >
              <span className="inline-flex items-center gap-2.5">
                <Users className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors shrink-0" />
                <span>Cadastrar Cliente</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors" />
            </button>

            <button
              type="button"
              data-plain="true"
              onClick={onOpenProductModal}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs transition-colors cursor-pointer group"
            >
              <span className="inline-flex items-center gap-2.5">
                <Package className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-cyan-400 transition-colors shrink-0" />
                <span>Cadastrar Produto</span>
              </span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-cyan-400 transition-colors" />
            </button>
          </div>
        </motion.div>
      </div>

      {/* On-Demand Receipt AI Modal */}
      <ReceiptChatAssistant
        variant="modal"
        isOpen={isReceiptAssistantOpen}
        onClose={() => setIsReceiptAssistantOpen(false)}
        orders={orders}
        onFillExpenseForm={(data) => {
          setIsReceiptAssistantOpen(false);
          setExpenseInitialData(data);
          setIsExpenseModalOpen(true);
        }}
        onFillCommissionReceiveForm={(order, data) => {
          setIsReceiptAssistantOpen(false);
          setSelectedOrderForCommission(order);
          setCommissionReceiptInitialData(data);
          setIsCommissionModalOpen(true);
        }}
        onFillClientPaymentForm={(order, data) => {
          setIsReceiptAssistantOpen(false);
          setSelectedOrderForPayment(order);
          setClientPaymentInitialData(data);
          setIsPaymentModalOpen(true);
        }}
      />

      {/* Financial Quick Modals */}
      <ExpenseModal
        isOpen={isExpenseModalOpen}
        initialData={expenseInitialData}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setExpenseInitialData(null);
        }}
      />

      <CommissionModal
        order={selectedOrderForCommission}
        isOpen={isCommissionModalOpen}
        initialMode="receive"
        initialReceiptData={commissionReceiptInitialData}
        onClose={() => {
          setIsCommissionModalOpen(false);
          setSelectedOrderForCommission(null);
          setCommissionReceiptInitialData(null);
        }}
      />

      <ClientPaymentModal
        order={selectedOrderForPayment}
        isOpen={isPaymentModalOpen}
        initialPaymentData={clientPaymentInitialData}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSelectedOrderForPayment(null);
          setClientPaymentInitialData(null);
        }}
      />

      {/* Delete Cancelled Order Modal */}
      {deleteTargetOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[24px] p-5 sm:p-6 max-w-md w-full border border-[var(--border-hairline)] space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="p-3 bg-rose-500/15 border border-rose-400/25 rounded-2xl shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-[var(--text-primary)] text-base num-tabular">
                  Excluir Pedido #{deleteTargetOrder.orderNumber}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  Cliente: {deleteTargetOrder.clientShortName || deleteTargetOrder.clientName}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Deseja excluir este pedido cancelado permanentemente do histórico da ferramenta? Esta ação remove o registro e não poderá ser desfeita.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                data-plain="true"
                disabled={isDeletingOrder}
                onClick={() => setDeleteTargetOrder(null)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold text-xs rounded-full cursor-pointer disabled:opacity-50"
              >
                Voltar
              </button>
              <button
                type="button"
                data-plain="true"
                disabled={isDeletingOrder}
                onClick={async () => {
                  setIsDeletingOrder(true);
                  try {
                    await deleteOrder(deleteTargetOrder.id);
                    setDeleteTargetOrder(null);
                  } finally {
                    setIsDeletingOrder(false);
                  }
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-full flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingOrder ? 'Excluindo...' : 'Excluir do Histórico'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unconfigured Costs Modal */}
      {isUnconfiguredCostsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in"
          onClick={() => setIsUnconfiguredCostsModalOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[24px] p-4 sm:p-6 max-w-3xl w-full max-h-[85vh] flex flex-col border border-[var(--border-hairline)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--border-hairline)]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2.5 bg-amber-500/15 border border-amber-400/25 text-amber-400 rounded-2xl shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-extrabold text-[var(--text-primary)] text-base num-tabular">
                    Itens sem Preço de Custo ({summary.itemsWithoutCostCount} itens em{' '}
                    {summary.ordersWithoutCostCount}{' '}
                    {summary.ordersWithoutCostCount === 1 ? 'pedido' : 'pedidos'})
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    Itens avulsos lançados direto no pedido não aparecem no catálogo — clique em{' '}
                    <strong className="text-[var(--text-primary)]">Abrir Pedido</strong> para informar o custo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsUnconfiguredCostsModalOpen(false)}
                aria-label="Fechar lista"
                className="p-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto py-3 divide-y divide-[var(--border-hairline)] flex-1">
              {summary.unconfiguredCostItems.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-secondary)]">
                  Todos os itens do período já possuem custo cadastrado.
                </div>
              ) : (
                summary.unconfiguredCostItems.map((item, idx) => (
                  <div
                    key={`${item.orderId}-${item.code}-${idx}`}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-2.5 hover:bg-[var(--bg-card-hover)] rounded-2xl transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-hairline)] num-tabular">
                          {item.code}
                        </span>
                        <span className="font-bold text-xs sm:text-sm text-[var(--text-primary)] break-words">
                          {item.name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--text-secondary)] num-tabular">
                        <span className="font-bold text-[var(--text-primary)]">
                          Pedido #{item.orderNumber}
                        </span>
                        <span>·</span>
                        <span className="truncate max-w-[200px]">{item.clientName}</span>
                        {item.orderDate && (
                          <>
                            <span>·</span>
                            <span>{formatDateBR(item.orderDate)}</span>
                          </>
                        )}
                        <span>·</span>
                        <span
                          className={`font-semibold ${
                            item.inCatalog ? 'text-amber-400' : 'text-cyan-400'
                          }`}
                        >
                          {item.inCatalog ? 'No catálogo (sem custo)' : 'Avulso no pedido'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.inCatalog && (
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => {
                            setIsUnconfiguredCostsModalOpen(false);
                            onNavigate('products');
                          }}
                          className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-cyan-400 border border-[var(--border-hairline)] font-bold text-[11px] rounded-full cursor-pointer"
                        >
                          Ir ao Catálogo
                        </button>
                      )}
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => {
                          setIsUnconfiguredCostsModalOpen(false);
                          onSelectOrder(item.order);
                        }}
                        className="px-3 py-1.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-[11px] rounded-full cursor-pointer inline-flex items-center gap-1"
                      >
                        <span>Abrir Pedido</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-end gap-2">
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsUnconfiguredCostsModalOpen(false)}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold text-xs rounded-full cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};
