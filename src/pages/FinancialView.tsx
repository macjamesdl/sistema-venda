import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CircleDollarSign,
  PlusCircle,
  TrendingUp,
  TrendingDown,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
  Building2,
  Calendar,
  Filter,
  DollarSign,
  Percent,
  Search,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Receipt,
  Fuel,
  Trash2,
  Eye,
  Info,
  Sparkles,
  RefreshCw,
  Users,
  Copy,
  Check,
  Phone,
  FileDown,
  X,
  Pencil,
  MessageCircle,
  CreditCard,
  BarChart3,
  CalendarClock,
  FileSpreadsheet,
  History,
} from 'lucide-react';
import { useSales } from '../context/SalesContext';
import { useAuth } from '../context/AuthContext';
import {
  Order,
  ClientPaymentStatus,
  CommissionStatus,
  ReconciliationStatus,
  FinancialMovement,
  FinancialMovementType,
} from '../types';
import { DateRangePreset } from '../types/reports';
import { formatCurrency } from '../lib/formatters';
import { calculateOrderReceivable } from '../lib/orderCalculations';
import {
  buildClientDebtsReport,
  ClientDebtSubFilter,
  resolveOrderClientDebt,
} from '../lib/clientDebts';
import { generateClientDebtsPdf } from '../lib/clientDebtsPdf';
import { computeDateRange, formatDateToISOLocal, isWithinDateRange } from '../lib/dateFilters';
import {
  buildClientPaymentStatusBreakdown,
  buildExpenseCategoryBreakdown,
  buildFinancialCashflowSeries,
} from '../lib/analyticsCharts';
import {
  AccountingRegime,
  buildManagerialDre,
  buildReceivablesByDueDate,
} from '../lib/financialInsights';
import {
  appendFinancialAuditEntry,
  FinancialAuditEntry,
  loadFinancialAuditLog,
} from '../lib/financialAudit';
import {
  DonutBreakdownChart,
  FinancialCashflowChart,
} from '../components/charts/AnalyticsCharts';
import { DreManagerialTable } from '../components/financial/DreManagerialTable';
import { ReceivablesDueDateView } from '../components/financial/ReceivablesDueDateView';
import { ClientPaymentModal, ClientPaymentInitialData } from '../components/financial/ClientPaymentModal';
import { CommissionModal, CommissionReceiptInitialData } from '../components/financial/CommissionModal';
import { ReconciliationModal } from '../components/financial/ReconciliationModal';
import { ExpenseModal, ExpenseInitialData } from '../components/financial/ExpenseModal';
import { ReceiptChatAssistant } from '../components/financial/ReceiptChatAssistant';
import { CashSplitCard } from '../components/financial/CashSplitCard';
import { ProtectedReceiptLink } from '../components/common/ProtectedReceiptLink';
import { EASE_OUT_EXPO, PILL_SPRING, bentoContainerVariants, bentoItemVariants } from '../lib/motion';

type FinancialAreaTab = 'area_a' | 'area_b' | 'area_c' | 'area_d' | 'dre';

interface FinancialViewProps {
  onOpenFinancialModal?: (entry?: any) => void;
  initialClientPaymentFilter?: string | null;
  onConsumeInitialFilter?: () => void;
  onOpenWhatsAppReceipt?: () => void;
}

export const FinancialView: React.FC<FinancialViewProps> = ({
  onOpenFinancialModal,
  initialClientPaymentFilter,
  onConsumeInitialFilter,
  onOpenWhatsAppReceipt,
}) => {
  const {
    orders,
    customers,
    products,
    metrics,
    financialMovements,
    suppliers,
    recordClientPaymentToSupplier,
    deleteFinancialMovement,
    syncWhatsAppReconciliationData,
  } = useSales();
  const { user, profile } = useAuth();

  const [isSyncingRecon, setIsSyncingRecon] = useState(false);
  const [syncReconMessage, setSyncReconMessage] = useState('');

  const [activeTab, setActiveTab] = useState<FinancialAreaTab>('area_a');
  const [accountingRegime, setAccountingRegime] = useState<AccountingRegime>('caixa');
  const [showFinancialCharts, setShowFinancialCharts] = useState(true);
  const [donutMode, setDonutMode] = useState<'payments' | 'expenses'>('payments');
  const [auditLog, setAuditLog] = useState<FinancialAuditEntry[]>(() => loadFinancialAuditLog());
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');

  // Modals state
  const [selectedOrderForPayment, setSelectedOrderForPayment] = useState<Order | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const [selectedOrderForCommission, setSelectedOrderForCommission] = useState<Order | null>(null);
  const [commissionModalMode, setCommissionModalMode] = useState<'configure' | 'receive'>('configure');
  const [isCommissionModalOpen, setIsCommissionModalOpen] = useState(false);

  const [selectedOrderForRecon, setSelectedOrderForRecon] = useState<Order | null>(null);
  const [isReconModalOpen, setIsReconModalOpen] = useState(false);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseInitialData, setExpenseInitialData] = useState<ExpenseInitialData | null>(null);
  const [editingExpenseMovement, setEditingExpenseMovement] = useState<FinancialMovement | null>(null);
  const [commissionReceiptInitialData, setCommissionReceiptInitialData] =
    useState<CommissionReceiptInitialData | null>(null);
  const [clientPaymentInitialData, setClientPaymentInitialData] =
    useState<ClientPaymentInitialData | null>(null);
  const [isReceiptAssistantOpen, setIsReceiptAssistantOpen] = useState(false);

  // In-app delete confirmation & action feedback
  const [movementPendingDelete, setMovementPendingDelete] = useState<FinancialMovement | null>(null);
  const [isDeletingMovement, setIsDeletingMovement] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Period filter state
  const [periodPreset, setPeriodPreset] = useState<DateRangePreset>('all');
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  // Filters state
  const [searchTerm, setSearchTerm] = useState('');
  const [clientPaymentFilter, setClientPaymentFilter] = useState<string>(
    initialClientPaymentFilter || 'all'
  );
  const [clientDebtSubFilter, setClientDebtSubFilter] = useState<ClientDebtSubFilter>('all_open');
  const [expandedDebtClientKey, setExpandedDebtClientKey] = useState<string | null>(null);
  const [copiedDebtsSummary, setCopiedDebtsSummary] = useState(false);
  const [commissionStatusFilter, setCommissionStatusFilter] = useState<string>('all');
  const [reconStatusFilter, setReconStatusFilter] = useState<string>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [movementTypeFilter, setMovementTypeFilter] = useState<string>('all');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState<string>('all');
  const [visibleMovementsCount, setVisibleMovementsCount] = useState(50);

  useEffect(() => {
    if (!initialClientPaymentFilter) return;
    setActiveTab('area_a');
    setClientPaymentFilter(initialClientPaymentFilter);
    setClientDebtSubFilter('all_open');
    onConsumeInitialFilter?.();
  }, [initialClientPaymentFilter, onConsumeInitialFilter]);

  const todayStr = formatDateToISOLocal(new Date());

  const periodRange = useMemo(
    () => computeDateRange(periodPreset, customStartDate, customEndDate),
    [periodPreset, customStartDate, customEndDate]
  );
  const isPeriodFiltered = periodPreset !== 'all';

  const normalizeSupplierLabel = (name?: string) => {
    const clean = (name || '').trim();
    if (!clean || /global\s*imports/i.test(clean)) return 'Importador';
    return clean;
  };

  const periodOrders = useMemo(() => {
    if (!isPeriodFiltered) return orders;
    return orders.filter((o) =>
      isWithinDateRange(o.orderDate || o.createdAt, periodRange.startDate, periodRange.endDate)
    );
  }, [orders, isPeriodFiltered, periodRange]);

  const periodMovements = useMemo(() => {
    if (!isPeriodFiltered) return financialMovements;
    return financialMovements.filter((m) =>
      isWithinDateRange(m.date || m.createdAt, periodRange.startDate, periodRange.endDate)
    );
  }, [financialMovements, isPeriodFiltered, periodRange]);

  const displayMetrics = useMemo(() => {
    if (!isPeriodFiltered) return metrics;

    const activeOrdersList = periodOrders.filter(
      (o) => o.status !== 'cancelled' && o.orderStatus !== 'cancelado'
    );
    const cancelledOrdersList = periodOrders.filter(
      (o) => o.status === 'cancelled' || o.orderStatus === 'cancelado'
    );

    const totalActiveSales = Number(
      activeOrdersList.reduce((acc, o) => acc + (Number(o.totalAmount) || 0), 0).toFixed(2)
    );
    const totalToVerify = Number(
      activeOrdersList
        .filter((o) => (o.clientPaymentStatus || 'a_conferir') === 'a_conferir')
        .reduce((acc, o) => acc + resolveOrderClientDebt(o).debtAmount, 0)
        .toFixed(2)
    );
    const totalToReceive = Number(
      activeOrdersList
        .reduce((acc, o) => acc + resolveOrderClientDebt(o).debtAmount, 0)
        .toFixed(2)
    );
    const ordersAwaitingFinancialConfirmation = activeOrdersList.filter(
      (o) => (o.clientPaymentStatus || 'a_conferir') === 'a_conferir'
    ).length;

    let totalCostConfiguredOrders = 0;
    let totalCostUnconfiguredOrders = 0;
    let totalCommissionExpected = 0;
    let totalCommissionToReceive = 0;
    let ordersCommissionReceivedSum = 0;
    let totalCommissionOverdue = 0;

    activeOrdersList.forEach((o) => {
      const calc = calculateOrderReceivable(o, products);
      if (calc.hasCostConfigured) {
        totalCostConfiguredOrders += 1;
        totalCommissionExpected += calc.receivableExpected;
      } else {
        totalCostUnconfiguredOrders += 1;
      }
      totalCommissionToReceive += calc.receivablePending;
      ordersCommissionReceivedSum += calc.receivedAmount;

      const effectiveDueDate = o.commissionDueDate || o.paymentDueDate;
      if (effectiveDueDate && effectiveDueDate < todayStr && calc.receivablePending > 0) {
        totalCommissionOverdue += calc.receivablePending;
      }
    });

    const standaloneCommissionSum = periodMovements
      .filter((m) => m.type === 'recebimento_comissao' && !m.orderId)
      .reduce((acc, m) => acc + (Number(m.amount) || 0), 0);

    const totalCommissionReceived = Number(
      (ordersCommissionReceivedSum + standaloneCommissionSum).toFixed(2)
    );
    const totalExpenses = Number(
      periodMovements
        .filter((m) => m.type === 'despesa_operacional')
        .reduce((acc, m) => acc + (Number(m.amount) || 0), 0)
        .toFixed(2)
    );
    const netRevenue = Number((totalCommissionReceived - totalExpenses).toFixed(2));

    return {
      ...metrics,
      totalActiveSales,
      totalActiveOrders: activeOrdersList.length,
      totalCancelledOrders: cancelledOrdersList.length,
      totalToVerify,
      totalToReceive,
      ordersAwaitingFinancialConfirmation,
      totalCostConfiguredOrders,
      totalCostUnconfiguredOrders,
      totalCommissionExpected: Number(totalCommissionExpected.toFixed(2)),
      totalCommissionToReceive: Number(totalCommissionToReceive.toFixed(2)),
      totalCommissionReceived,
      totalCommissionOverdue: Number(totalCommissionOverdue.toFixed(2)),
      totalExpenses,
      netRevenue,
    };
  }, [isPeriodFiltered, metrics, periodOrders, periodMovements, products, todayStr]);

  const cashflowSeries = useMemo(
    () => buildFinancialCashflowSeries(periodMovements, [], 8),
    [periodMovements]
  );

  const paymentStatusBreakdown = useMemo(
    () => buildClientPaymentStatusBreakdown(periodOrders),
    [periodOrders]
  );

  const expenseCategoryBreakdown = useMemo(
    () => buildExpenseCategoryBreakdown(periodMovements, []),
    [periodMovements]
  );

  const managerialDre = useMemo(
    () =>
      buildManagerialDre({
        orders: periodOrders,
        products,
        movements: periodMovements,
        regime: accountingRegime,
        maxMonths: 6,
      }),
    [periodOrders, products, periodMovements, accountingRegime]
  );

  const effectiveNetRevenue = useMemo(() => {
    if (accountingRegime === 'caixa') return displayMetrics.netRevenue;
    return Number((displayMetrics.totalCommissionExpected - displayMetrics.totalExpenses).toFixed(2));
  }, [accountingRegime, displayMetrics]);

  const availableSuppliers = useMemo(() => {
    const names = new Set<string>();
    suppliers.forEach((s) => {
      const label = normalizeSupplierLabel(s.name);
      if (label) names.add(label);
    });
    periodOrders.forEach((o) => {
      names.add(normalizeSupplierLabel(o.supplierName));
    });
    if (names.size === 0) names.add('Importador');
    return Array.from(names).sort((a, b) => {
      if (a === 'Importador') return -1;
      if (b === 'Importador') return 1;
      return a.localeCompare(b, 'pt-BR');
    });
  }, [suppliers, periodOrders]);

  const isClientDebtMode = activeTab === 'area_a' && clientPaymentFilter === 'clientes_em_debito';
  const isDueDateMode = activeTab === 'area_a' && clientPaymentFilter === 'por_vencimento';

  const receivablesByDueDate = useMemo(() => {
    const term = isDueDateMode ? searchTerm.trim().toLowerCase() : '';
    const candidateOrders = !term
      ? periodOrders
      : periodOrders.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(term) ||
            (o.clientShortName || '').toLowerCase().includes(term) ||
            (o.clientName || '').toLowerCase().includes(term) ||
            (o.clientCity || '').toLowerCase().includes(term)
        );
    return buildReceivablesByDueDate(candidateOrders);
  }, [periodOrders, isDueDateMode, searchTerm]);

  const clientDebtsReport = useMemo(
    () =>
      buildClientDebtsReport(periodOrders, customers, {
        searchTerm: isClientDebtMode ? searchTerm : '',
        subFilter: isClientDebtMode ? clientDebtSubFilter : 'all_open',
      }),
    [periodOrders, customers, isClientDebtMode, searchTerm, clientDebtSubFilter]
  );

  const handleBatchMarkAsPaid = async (selectedOrders: Order[]) => {
    if (selectedOrders.length === 0) return;
    let totalSettled = 0;
    let successCount = 0;
    const settledNumbers: string[] = [];

    for (const ord of selectedOrders) {
      const debt = resolveOrderClientDebt(ord);
      if (!debt.isInDebt || debt.debtAmount <= 0.01) continue;
      await recordClientPaymentToSupplier(ord.id, {
        amount: ord.totalAmount,
        date: todayStr,
        status: 'pago_ao_fornecedor',
        notes: 'Baixa em lote registrada no módulo Financeiro (Por Vencimento).',
        responsiblePerson: profile?.displayName || user?.displayName || 'Representante',
        autoReleaseCommission: false,
      });
      totalSettled = Number((totalSettled + debt.debtAmount).toFixed(2));
      successCount += 1;
      settledNumbers.push(`#${ord.orderNumber}`);
    }

    if (successCount > 0) {
      const nextLog = appendFinancialAuditEntry({
        action: 'baixa_em_lote',
        orderNumber: settledNumbers.slice(0, 5).join(', '),
        description: `Baixa em lote de ${successCount} pedido(s): ${settledNumbers.join(', ')}`,
        amount: totalSettled,
        reason: 'Quitação em lote via agrupamento por vencimento',
        userName: profile?.displayName || user?.displayName || 'Usuário',
        userEmail: user?.email || '',
      });
      setAuditLog(nextLog);
      setActionFeedback({
        type: 'success',
        message: `${successCount} pedido(s) quitado(s) em lote (${formatCurrency(totalSettled)}).`,
      });
      setTimeout(() => setActionFeedback(null), 6000);
    }
  };

  const handleCopyClientDebtsSummary = () => {
    if (clientDebtsReport.clients.length === 0) return;
    const todayLabel = new Date().toLocaleDateString('pt-BR');
    const lines = [
      `LEVANTAMENTO DE CLIENTES EM DÉBITO (${todayLabel})${isPeriodFiltered ? ` • ${periodRange.label}` : ''}`,
      `Total de clientes: ${clientDebtsReport.totalClients} | Pedidos em aberto: ${clientDebtsReport.totalOpenOrders}`,
      `Saldo total em débito: ${formatCurrency(clientDebtsReport.totalDebt)}`,
      '',
      ...clientDebtsReport.clients.map((c, idx) => {
        const ordersLabel = c.openOrdersCount === 1 ? '1 pedido' : `${c.openOrdersCount} pedidos`;
        const paidNote = c.totalPaidOpen > 0 ? ` (já pago: ${formatCurrency(c.totalPaidOpen)})` : '';
        return `${idx + 1}. ${c.clientShortName} (${c.clientCity}) — ${formatCurrency(c.totalDebt)} [${ordersLabel}]${paidNote}`;
      }),
    ];
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopiedDebtsSummary(true);
      setTimeout(() => setCopiedDebtsSummary(false), 2500);
    });
  };

  useEffect(() => {
    setVisibleMovementsCount(50);
  }, [movementTypeFilter, expenseCategoryFilter, searchTerm, periodPreset, customStartDate, customEndDate]);

  const cancelledOrdersCount = useMemo(
    () =>
      periodOrders.filter((o) => o.status === 'cancelled' || o.orderStatus === 'cancelado').length,
    [periodOrders]
  );

  const handleConfirmDeleteMovement = async () => {
    if (!movementPendingDelete) return;
    const trimmedReason = deleteReason.trim();
    if (trimmedReason.length < 4) return;

    setIsDeletingMovement(true);
    try {
      await deleteFinancialMovement(movementPendingDelete.id);
      const nextLog = appendFinancialAuditEntry({
        action:
          movementPendingDelete.type === 'recebimento_comissao'
            ? 'estorno_movimentacao'
            : 'exclusao_movimentacao',
        movementType: movementPendingDelete.type,
        orderNumber: movementPendingDelete.orderNumber,
        description: movementPendingDelete.description,
        amount: movementPendingDelete.amount,
        reason: trimmedReason,
        userName: profile?.displayName || user?.displayName || 'Usuário',
        userEmail: user?.email || '',
      });
      setAuditLog(nextLog);
      setActionFeedback({
        type: 'success',
        message:
          movementPendingDelete.type === 'recebimento_comissao' && movementPendingDelete.orderNumber
            ? `Repasse estornado com registro em auditoria e saldo do pedido #${movementPendingDelete.orderNumber} recalculado.`
            : 'Movimentação excluída e registrada na trilha de auditoria.',
      });
      setMovementPendingDelete(null);
      setDeleteReason('');
      setTimeout(() => setActionFeedback(null), 6000);
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message: err?.message || 'Não foi possível excluir a movimentação financeira.',
      });
      setMovementPendingDelete(null);
      setDeleteReason('');
    } finally {
      setIsDeletingMovement(false);
    }
  };

  // Filtered orders list sorted newest-first (excludes cancelled orders from active financial/receivables calculations)
  const filteredOrders = useMemo(() => {
    const filtered = periodOrders.filter((o) => {
      if (o.status === 'cancelled' || o.orderStatus === 'cancelado') {
        return false;
      }

      const searchMatch =
        !searchTerm.trim() ||
        o.orderNumber.includes(searchTerm) ||
        (o.clientShortName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (o.clientName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (o.clientCity || '').toLowerCase().includes(searchTerm.toLowerCase());

      if (!searchMatch) return false;

      if (
        activeTab === 'area_a' &&
        clientPaymentFilter !== 'all' &&
        clientPaymentFilter !== 'clientes_em_debito' &&
        clientPaymentFilter !== 'por_vencimento'
      ) {
        const currentSt = o.clientPaymentStatus || 'a_conferir';
        if (currentSt !== clientPaymentFilter) return false;
      }

      if (activeTab === 'area_b' && commissionStatusFilter !== 'all') {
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

      if (activeTab === 'area_c') {
        if (reconStatusFilter !== 'all') {
          const currentRecon = o.reconciliationStatus || 'pendente';
          if (currentRecon !== reconStatusFilter) return false;
        }
        if (supplierFilter !== 'all') {
          if (normalizeSupplierLabel(o.supplierName) !== supplierFilter) return false;
        }
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const numA = parseInt(String(a.orderNumber || '').replace(/\D/g, ''), 10) || 0;
      const numB = parseInt(String(b.orderNumber || '').replace(/\D/g, ''), 10) || 0;
      if (numB !== numA) return numB - numA;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [
    periodOrders,
    searchTerm,
    activeTab,
    clientPaymentFilter,
    commissionStatusFilter,
    reconStatusFilter,
    supplierFilter,
    products,
  ]);

  // Filtered movements for Area D sorted newest-first (never mixes customer-to-supplier liquidations with Despesas/Comissões)
  const filteredMovements = useMemo(() => {
    const filtered = periodMovements.filter((m) => {
      if (m.type === 'pagamento_cliente_fornecedor') return false;
      if (movementTypeFilter !== 'all' && m.type !== movementTypeFilter) return false;
      if (
        expenseCategoryFilter !== 'all' &&
        (movementTypeFilter === 'all' || movementTypeFilter === 'despesa_operacional')
      ) {
        if (m.type !== 'despesa_operacional' || (m.category || 'Outros') !== expenseCategoryFilter) {
          return false;
        }
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchDesc = m.description.toLowerCase().includes(term);
        const matchClient = (m.clientName || '').toLowerCase().includes(term);
        const matchOrder = (m.orderNumber || '').toLowerCase().includes(term);
        const matchCat = (m.category || '').toLowerCase().includes(term);
        if (!matchDesc && !matchClient && !matchOrder && !matchCat) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });
  }, [periodMovements, movementTypeFilter, expenseCategoryFilter, searchTerm]);

  const visibleMovements = filteredMovements.slice(0, visibleMovementsCount);

  const getClientPaymentBadge = (status?: ClientPaymentStatus) => {
    switch (status) {
      case 'pago_ao_fornecedor':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" />
            <span>Pago ao Fornecedor</span>
          </span>
        );
      case 'pagamento_parcial':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-500 border border-cyan-500/30">
            <Clock className="w-3 h-3" />
            <span>Pagamento Parcial</span>
          </span>
        );
      case 'aguardando_pagamento':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            <Clock className="w-3 h-3" />
            <span>Aguardando Pagamento</span>
          </span>
        );
      case 'em_atraso':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            <AlertTriangle className="w-3 h-3" />
            <span>Em Atraso</span>
          </span>
        );
      case 'a_conferir':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/25">
            <Clock className="w-3 h-3" />
            <span>A Conferir</span>
          </span>
        );
    }
  };

  const getCommissionBadge = (status?: CommissionStatus) => {
    switch (status) {
      case 'recebida':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" />
            <span>Recebida</span>
          </span>
        );
      case 'parcialmente_recebida':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-500 border border-cyan-500/30">
            <Clock className="w-3 h-3" />
            <span>Parcialmente Recebida</span>
          </span>
        );
      case 'a_receber':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            <Clock className="w-3 h-3" />
            <span>A Receber</span>
          </span>
        );
      case 'aguardando_confirmacao':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
            <Clock className="w-3 h-3" />
            <span>Aguardando Confirmação</span>
          </span>
        );
      case 'cancelada':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            <span>Cancelada</span>
          </span>
        );
      case 'nao_configurada':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/25">
            <AlertTriangle className="w-3 h-3" />
            <span>A Configurar</span>
          </span>
        );
    }
  };

  const getReconBadge = (status?: ReconciliationStatus) => {
    switch (status) {
      case 'conferido':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            <CheckCircle2 className="w-3 h-3" />
            <span>Conferido</span>
          </span>
        );
      case 'divergencia':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
            <AlertTriangle className="w-3 h-3" />
            <span>Divergência Justificada</span>
          </span>
        );
      case 'pendente':
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
            <Clock className="w-3 h-3" />
            <span>Pendente de Conferência</span>
          </span>
        );
    }
  };

  const getMovementTypeBadge = (type: FinancialMovementType) => {
    switch (type) {
      case 'recebimento_comissao':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
            Repasse de Comissão
          </span>
        );
      case 'pagamento_cliente_fornecedor':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-500 border border-cyan-500/30">
            Cliente → Fornecedor
          </span>
        );
      case 'despesa_operacional':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-500 border border-rose-500/30">
            Despesa de Rota
          </span>
        );
      case 'conferencia_faturamento':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
            Conferência
          </span>
        );
      case 'ajuste_comissao':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
            Regra de Comissão
          </span>
        );
      default:
        return null;
    }
  };

  const selectClass =
    'bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full px-3 py-2 sm:py-1.5 text-xs text-[var(--text-primary)] font-semibold focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-colors duration-200';

  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-4 sm:space-y-5 max-w-7xl mx-auto pb-8 sm:pb-16"
    >
      {/* Top Action Bar with Accounting Regime Switcher */}
      <motion.div
        variants={bentoItemVariants}
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h2 className="text-lg sm:text-xl font-black text-[var(--text-primary)] tracking-tight">
            Financeiro &amp; Comissões
          </h2>

          {/* Explicit Cash vs Accrual Regime Selector */}
          <div
            className="inline-flex items-center bg-[var(--bg-card)] p-1 rounded-full border border-[var(--border-hairline)] shadow-2xs"
            role="group"
            aria-label="Regime contábil"
          >
            {[
              {
                id: 'caixa' as const,
                label: 'Regime de Caixa',
                title: 'Considera apenas comissões efetivamente recebidas e despesas pagas no período',
              },
              {
                id: 'competencia' as const,
                label: 'Competência',
                title: 'Considera a margem gerada (Venda - Custo) dos pedidos feitos no período menos despesas',
              },
            ].map((reg) => {
              const active = accountingRegime === reg.id;
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setAccountingRegime(reg.id)}
                  title={reg.title}
                  className={`relative px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="financial-regime-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{reg.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto">
          {onOpenWhatsAppReceipt && (
            <button
              type="button"
              onClick={onOpenWhatsAppReceipt}
              className="col-span-2 sm:col-span-1 px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white font-bold text-xs rounded-full flex items-center justify-center gap-1.5 shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span className="truncate">Baixa WhatsApp</span>
            </button>
          )}

          <button
            onClick={() => setIsReceiptAssistantOpen(true)}
            className="px-4 py-2 bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-bold text-xs rounded-full flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-cyan-500 shrink-0" />
            <span className="truncate">Leitor IA</span>
          </button>

          <button
            onClick={() => {
              setEditingExpenseMovement(null);
              setExpenseInitialData(null);
              setIsExpenseModalOpen(true);
            }}
            className="px-4 py-2 bg-rose-500/10 hover:bg-rose-500/15 text-rose-500 border border-rose-500/30 font-bold text-xs rounded-full flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Fuel className="w-4 h-4 shrink-0" />
            <span className="truncate">Nova Despesa</span>
          </button>
        </div>
      </motion.div>

      {/* Action Feedback Banner (Errors / Successes) */}
      {actionFeedback && (
        <div
          className={`p-3.5 rounded-[22px] border text-xs font-semibold flex items-center justify-between gap-2.5 ${
            actionFeedback.type === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-500'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {actionFeedback.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="text-[var(--text-primary)]">{actionFeedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="p-1 rounded-full hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Period Filter Bar */}
      <motion.div
        variants={bentoItemVariants}
        className="bg-[var(--bg-card)] rounded-[22px] p-3 sm:p-3.5 border border-[var(--border-hairline)] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 transition-colors duration-300"
      >
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wider mr-1">
            <Calendar className="w-3.5 h-3.5 text-cyan-500" />
            <span>Período:</span>
          </div>
          {(
            [
              { id: 'all', label: 'Todo o Período' },
              { id: 'current_month', label: 'Mês Atual' },
              { id: 'previous_month', label: 'Mês Anterior' },
              { id: 'last_30_days', label: 'Últimos 30 dias' },
              { id: 'custom', label: 'Personalizado' },
            ] as { id: DateRangePreset; label: string }[]
          ).map((item) => {
            const active = periodPreset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPeriodPreset(item.id)}
                className={`relative px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors cursor-pointer ${
                  active
                    ? 'text-white'
                    : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border border-[var(--border-hairline)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="financial-period-pill"
                    transition={PILL_SPRING}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-xs"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {periodPreset === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                aria-label="Data inicial"
                className="bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25"
              />
              <span className="text-[var(--text-muted)] text-[11px] font-bold">até</span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                aria-label="Data final"
                className="bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full px-3 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25"
              />
            </div>
          )}

          {isPeriodFiltered && (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-500 text-[11px] font-bold">
              <span>{periodRange.label}</span>
              <button
                type="button"
                onClick={() => {
                  setPeriodPreset('all');
                  setCustomStartDate('');
                  setCustomEndDate('');
                }}
                title="Voltar para todo o período"
                className="p-0.5 rounded-full hover:bg-cyan-500/20 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowFinancialCharts((prev) => !prev)}
            className="px-3 py-1.5 rounded-full text-[11px] font-bold border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <BarChart3 className="w-3.5 h-3.5 text-cyan-500" />
            <span>{showFinancialCharts ? 'Ocultar gráficos' : 'Ver gráficos'}</span>
          </button>
        </div>
      </motion.div>

      {/* 4 High-Signal Executive Bento KPI Cards (with Anchor Card highlight) */}
      <motion.div
        variants={bentoItemVariants}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        {/* 1. Vendas Ativas */}
        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="bg-[var(--bg-card)] rounded-[22px] p-4 sm:p-5 border border-[var(--border-hairline)] flex flex-col justify-between min-w-0 transition-colors duration-300"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Vendas Ativas
            </span>
            <div className="w-7 h-7 rounded-xl bg-cyan-500/10 text-cyan-500 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] num-tabular tracking-tight truncate">
            {formatCurrency(displayMetrics.totalActiveSales)}
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] font-medium num-tabular truncate">
            {displayMetrics.totalActiveOrders} pedidos · A conferir{' '}
            <strong className="text-amber-500">{formatCurrency(displayMetrics.totalToVerify)}</strong>
          </div>
        </motion.div>

        {/* 2. Saldo de Comissões */}
        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="bg-[var(--bg-card)] rounded-[22px] p-4 sm:p-5 border border-[var(--border-hairline)] flex flex-col justify-between min-w-0 transition-colors duration-300"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
              Saldo de Comissões
            </span>
            <div className="w-7 h-7 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] num-tabular tracking-tight truncate">
            {formatCurrency(displayMetrics.totalCommissionToReceive)}
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] font-medium num-tabular truncate">
            Prev {formatCurrency(displayMetrics.totalCommissionExpected)} ·{' '}
            {displayMetrics.totalCommissionOverdue > 0 ? (
              <span className="text-rose-500 font-bold">
                Venc {formatCurrency(displayMetrics.totalCommissionOverdue)}
              </span>
            ) : (
              <span className="text-emerald-500 font-semibold">
                Rec {formatCurrency(displayMetrics.totalCommissionReceived)}
              </span>
            )}
          </div>
        </motion.div>

        {/* 3. Despesas de Campo */}
        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="bg-[var(--bg-card)] rounded-[22px] p-4 sm:p-5 border border-[var(--border-hairline)] flex flex-col justify-between min-w-0 transition-colors duration-300"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Despesas de Campo
            </span>
            <div className="w-7 h-7 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-500 num-tabular tracking-tight truncate">
            {formatCurrency(displayMetrics.totalExpenses)}
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] font-medium truncate">
            Combustível, fretes e rotas
          </div>
        </motion.div>

        {/* 4. Resultado Líquido — Card Âncora */}
        <motion.div
          whileHover={{ y: -2 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          style={{ background: 'var(--bg-anchor)' }}
          className="text-white rounded-[22px] p-4 sm:p-5 border border-white/10 shadow-lg flex flex-col justify-between min-w-0 relative overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              {accountingRegime === 'caixa' ? 'Resultado (Caixa)' : 'Resultado (Competência)'}
            </span>
            <div className="w-7 h-7 rounded-xl bg-cyan-500/20 text-cyan-300 flex items-center justify-center shrink-0">
              <CircleDollarSign className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`text-xl sm:text-2xl font-black num-tabular tracking-tight truncate ${
              effectiveNetRevenue >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(effectiveNetRevenue)}
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-white/10 text-[11px] text-slate-300 font-medium num-tabular truncate">
            {accountingRegime === 'caixa'
              ? `Rec ${formatCurrency(displayMetrics.totalCommissionReceived)} · Desp ${formatCurrency(
                  displayMetrics.totalExpenses
                )}`
              : `Gerado ${formatCurrency(displayMetrics.totalCommissionExpected)} · Desp ${formatCurrency(
                  displayMetrics.totalExpenses
                )}`}
          </div>
        </motion.div>
      </motion.div>

      {/* Interactive Financial Charts (Toggleable) */}
      {showFinancialCharts && (
        <motion.div variants={bentoItemVariants} className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2">
            <FinancialCashflowChart
              series={cashflowSeries}
              periodLabel={periodRange.label}
            />
          </div>
          <div className="lg:col-span-1">
            <DonutBreakdownChart
              title={donutMode === 'payments' ? 'Recebimentos' : 'Despesas por Categoria'}
              subtitle={
                donutMode === 'payments'
                  ? 'Situação dos pedidos ativos'
                  : 'Distribuição dos gastos de campo'
              }
              data={donutMode === 'payments' ? paymentStatusBreakdown : expenseCategoryBreakdown}
              countUnitSingular={donutMode === 'payments' ? 'pedido' : 'lançamento'}
              countUnitPlural={donutMode === 'payments' ? 'pedidos' : 'lançamentos'}
              emptyMessage={
                donutMode === 'payments'
                  ? 'Sem pedidos ativos neste período.'
                  : 'Nenhuma despesa registrada neste período.'
              }
              headerRight={
                <div className="inline-flex items-center bg-[var(--bg-subtle)] p-0.5 rounded-full border border-[var(--border-hairline)] shrink-0">
                  <button
                    type="button"
                    onClick={() => setDonutMode('payments')}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                      donutMode === 'payments'
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-2xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Receb.
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonutMode('expenses')}
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                      donutMode === 'expenses'
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-2xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Desp.
                  </button>
                </div>
              }
            />
          </div>
        </motion.div>
      )}

      {/* Collapsible Cash Split Summary Bar */}
      <CashSplitCard
        defaultCollapsed
        netResult={effectiveNetRevenue}
        contextLabel={
          accountingRegime === 'caixa'
            ? isPeriodFiltered
              ? `Rateio (Regime de Caixa) sobre ${periodRange.label}`
              : 'Rateio configurável em 4 partes sobre o Resultado Líquido (Caixa)'
            : isPeriodFiltered
            ? `Simulação de rateio (Competência) sobre ${periodRange.label}`
            : 'Simulação de rateio em 4 partes sobre o Resultado Econômico (Competência)'
        }
      />

      {/* Animated Tabs Navigation */}
      <div className="bg-[var(--bg-card)] rounded-[22px] p-1.5 border border-[var(--border-hairline)] grid grid-cols-2 sm:flex sm:flex-wrap items-stretch sm:items-center gap-1 transition-colors duration-300">
        {[
          { id: 'area_a' as const, label: 'Recebimentos', icon: CreditCard },
          { id: 'area_b' as const, label: 'Comissões', icon: DollarSign },
          { id: 'area_c' as const, label: 'Prestação de Contas', icon: FileCheck },
          { id: 'area_d' as const, label: 'Caixa & Despesas', icon: Receipt },
          { id: 'dre' as const, label: 'DRE Gerencial', icon: FileSpreadsheet, spanFull: true },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`relative ${tab.spanFull ? 'col-span-2 sm:col-span-1' : ''} sm:flex-1 sm:min-w-[130px] py-2 px-3 rounded-full text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 text-center leading-tight ${
                isActive
                  ? 'text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="financial-area-tab-pill"
                  transition={PILL_SPRING}
                  className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-sm"
                />
              )}
              <Icon className="w-3.5 h-3.5 shrink-0 relative z-10" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB CONTENT: DRE GERENCIAL */}
      {activeTab === 'dre' && <DreManagerialTable dre={managerialDre} />}

      {/* Sub-Filters Bar (Hidden on DRE tab) */}
      {activeTab !== 'dre' && (
        <div className="bg-[var(--bg-card)] rounded-[22px] p-3.5 sm:p-4 border border-[var(--border-hairline)] shadow-xs flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 transition-colors duration-300">
          <div className="relative w-full sm:flex-1 sm:min-w-[240px] sm:max-w-md">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder={
                isClientDebtMode
                  ? 'Buscar cliente, cidade, telefone ou nº do pedido...'
                  : 'Buscar por nº do pedido, cliente ou cidade...'
              }
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full pl-10 pr-9 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-colors duration-200"
            />
            {searchTerm && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setSearchTerm('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Dynamic filter selectors based on active tab */}
          {activeTab === 'area_a' && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 text-xs w-full sm:w-auto">
              <button
                type="button"
                onClick={() =>
                  setClientPaymentFilter(isDueDateMode ? 'all' : 'por_vencimento')
                }
                className={`px-3.5 py-2 sm:py-1.5 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 border transition-all cursor-pointer shrink-0 ${
                  isDueDateMode
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent shadow-sm'
                    : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border-[var(--border-hairline)]'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                <span>Por Vencimento</span>
                {receivablesByDueDate.overdueCount + receivablesByDueDate.dueTodayCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black num-tabular ${
                      isDueDateMode ? 'bg-white/20 text-white' : 'bg-rose-500/15 text-rose-500'
                    }`}
                  >
                    {receivablesByDueDate.overdueCount + receivablesByDueDate.dueTodayCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (clientPaymentFilter === 'clientes_em_debito') {
                    setClientPaymentFilter('all');
                  } else {
                    setClientPaymentFilter('clientes_em_debito');
                    setClientDebtSubFilter('all_open');
                    setExpandedDebtClientKey(null);
                  }
                }}
                className={`px-3.5 py-2 sm:py-1.5 rounded-full text-xs font-bold flex items-center justify-center gap-2 border transition-all cursor-pointer shrink-0 ${
                  isClientDebtMode
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-rose-500/10 hover:bg-rose-500/15 text-rose-500 border-rose-500/30'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Clientes em Débito</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black num-tabular ${
                    isClientDebtMode
                      ? 'bg-white/20 text-white'
                      : 'bg-rose-500 text-white'
                  }`}
                >
                  {clientDebtsReport.countsByStatus.all_open}
                </span>
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <span className="text-[var(--text-muted)] font-semibold shrink-0">Situação:</span>
                <select
                  value={clientPaymentFilter}
                  onChange={(e) => {
                    setClientPaymentFilter(e.target.value);
                    if (e.target.value === 'clientes_em_debito') {
                      setClientDebtSubFilter('all_open');
                      setExpandedDebtClientKey(null);
                    }
                  }}
                  className={`flex-1 sm:flex-initial ${selectClass}`}
                >
                  <option value="all">Todas as Situações (Por Pedido)</option>
                  <option value="por_vencimento">Agrupado por Vencimento (Lote)</option>
                  <option value="clientes_em_debito">Clientes em Débito (Por Cliente)</option>
                  <option value="a_conferir">A Conferir</option>
                  <option value="aguardando_pagamento">Aguardando Pagamento</option>
                  <option value="pagamento_parcial">Pagamento Parcial</option>
                  <option value="pago_ao_fornecedor">Pago ao Fornecedor</option>
                  <option value="em_atraso">Em Atraso</option>
                </select>
              </div>
            </div>
          )}

          {activeTab === 'area_b' && (
            <div className="flex items-center gap-2 text-xs w-full sm:w-auto">
              <span className="text-[var(--text-muted)] font-semibold shrink-0">Status:</span>
              <select
                value={commissionStatusFilter}
                onChange={(e) => setCommissionStatusFilter(e.target.value)}
                className={`flex-1 sm:flex-initial ${selectClass}`}
              >
                <option value="all">Todos os Status</option>
                <option value="nao_configurada">Custo não informado (A configurar)</option>
                <option value="aguardando_confirmacao">Aguardando Confirmação</option>
                <option value="a_receber">A Receber</option>
                <option value="parcialmente_recebida">Parcialmente Recebida</option>
                <option value="recebida">Recebida</option>
              </select>
            </div>
          )}

          {activeTab === 'area_c' && (
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 text-xs w-full sm:w-auto">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[var(--text-muted)] font-semibold hidden sm:inline">Fornecedor:</span>
                <select
                  value={supplierFilter}
                  onChange={(e) => setSupplierFilter(e.target.value)}
                  className={`w-full sm:w-auto ${selectClass}`}
                >
                  <option value="all">Todos Fornec.</option>
                  {availableSuppliers.map((supName) => (
                    <option key={supName} value={supName}>
                      {supName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[var(--text-muted)] font-semibold hidden sm:inline">Conferência:</span>
                <select
                  value={reconStatusFilter}
                  onChange={(e) => setReconStatusFilter(e.target.value)}
                  className={`w-full sm:w-auto ${selectClass}`}
                >
                  <option value="all">Todas Conf.</option>
                  <option value="pendente">Pendente</option>
                  <option value="conferido">Conferido</option>
                  <option value="divergencia">Com Divergência</option>
                </select>
              </div>
            </div>
          )}

          {activeTab === 'area_d' && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 text-xs w-full sm:w-auto">
              <div className="flex items-center gap-2">
                <span className="text-[var(--text-muted)] font-semibold shrink-0">Tipo:</span>
                <select
                  value={movementTypeFilter}
                  onChange={(e) => {
                    setMovementTypeFilter(e.target.value);
                    if (e.target.value !== 'all' && e.target.value !== 'despesa_operacional') {
                      setExpenseCategoryFilter('all');
                    }
                  }}
                  className={`flex-1 sm:flex-initial ${selectClass}`}
                >
                  <option value="all">Todas as Movimentações</option>
                  <option value="recebimento_comissao">Comissões Liberadas / Recebidas</option>
                  <option value="despesa_operacional">Despesas de Campo</option>
                  <option value="conferencia_faturamento">Conferências de Faturamento</option>
                  <option value="ajuste_comissao">Regras de Comissão</option>
                </select>
              </div>

              {(movementTypeFilter === 'all' || movementTypeFilter === 'despesa_operacional') && (
                <div className="flex items-center gap-2">
                  <span className="text-[var(--text-muted)] font-semibold shrink-0">Categoria:</span>
                  <select
                    value={expenseCategoryFilter}
                    onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                    className={`flex-1 sm:flex-initial ${selectClass}`}
                  >
                    <option value="all">Todas Categorias</option>
                    <option value="Combustível">Combustível</option>
                    <option value="Alimentação">Alimentação</option>
                    <option value="Hospedagem">Hospedagem</option>
                    <option value="Pedágio / Transporte">Pedágio / Transporte</option>
                    <option value="Frete / Envio">Frete / Envio</option>
                    <option value="Outros">Outros</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {activeTab !== 'area_d' && cancelledOrdersCount > 0 && (
            <span className="text-[11px] font-bold text-rose-500 bg-rose-500/10 border border-rose-500/30 px-3 py-1 rounded-full self-start sm:self-auto">
              {cancelledOrdersCount} pedidos cancelados isolados fora desta tela
            </span>
          )}
        </div>
      )}

      {/* TAB CONTENT: ÁREA A */}
      {activeTab === 'area_a' && (
        <div className="space-y-4">
          <div className="p-4 bg-cyan-500/10 border border-cyan-500/25 rounded-[22px] text-xs text-[var(--text-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Info className="w-4 h-4 text-cyan-500 shrink-0" />
              <span>
                <strong className="text-[var(--text-primary)]">Acompanhamento de Liquidação pelo Fornecedor:</strong> Aqui você acompanha se os clientes pagaram as duplicatas/faturas diretamente ao Importador.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <span className="text-[11px] font-bold text-cyan-500 num-tabular">
                Total Faturado em Aberto: {formatCurrency(displayMetrics.totalToReceive || 0)}
              </span>
              <button
                type="button"
                disabled={isSyncingRecon}
                onClick={async () => {
                  setIsSyncingRecon(true);
                  setSyncReconMessage('');
                  try {
                    const res = await syncWhatsAppReconciliationData();
                    setSyncReconMessage(
                      `Baixas aplicadas em ${res.updatedOrders} pedidos (${formatCurrency(
                        res.liberatedCommissionAmount
                      )} em comissões liberadas; ${res.cleanedLegacyMovements} liquidação(ões) removida(s) de Despesas)${
                        res.syncedToFirebase ? ' e sincronizado com o Firebase Firestore.' : '.'
                      }`
                    );
                    setTimeout(() => setSyncReconMessage(''), 7000);
                  } finally {
                    setIsSyncingRecon(false);
                  }
                }}
                className="w-full sm:w-auto px-3.5 py-2 sm:py-1.5 bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-[11px] font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-500 ${isSyncingRecon ? 'animate-spin' : ''}`} />
                <span>{isSyncingRecon ? 'Atualizando...' : 'Atualizar Baixas & Liberar Comissões'}</span>
              </button>
            </div>
          </div>

          {syncReconMessage && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-[var(--text-primary)] text-xs font-semibold rounded-2xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{syncReconMessage}</span>
            </div>
          )}

          {isDueDateMode ? (
            <ReceivablesDueDateView
              report={receivablesByDueDate}
              customers={customers}
              onOpenPaymentModal={(order) => {
                setSelectedOrderForPayment(order);
                setClientPaymentInitialData(null);
                setIsPaymentModalOpen(true);
              }}
              onBatchMarkAsPaid={handleBatchMarkAsPaid}
            />
          ) : isClientDebtMode ? (
            <div className="space-y-4">
              {/* Painel Resumo do Levantamento por Cliente */}
              <div className="bg-[var(--bg-card)] rounded-[22px] border border-rose-500/30 p-4 sm:p-5 space-y-4 transition-colors duration-300">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-black text-[var(--text-primary)]">
                        Levantamento de Clientes em Débito (Por Cliente)
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Visão consolidada com 1 linha por cliente somando todos os pedidos em aberto. Pedidos quitados e cancelados ficam de fora.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {clientDebtsReport.clients.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            generateClientDebtsPdf(clientDebtsReport, {
                              subFilter: clientDebtSubFilter,
                              searchTerm,
                              companyName: 'Seu Fornecedor',
                            })
                          }
                          className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shadow-sm"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>Gerar PDF Devedores</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyClientDebtsSummary}
                          className="px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          {copiedDebtsSummary ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-cyan-500" />
                          )}
                          <span>{copiedDebtsSummary ? 'Resumo Copiado!' : 'Copiar Resumo'}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setClientPaymentFilter('all')}
                      className="px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-bold transition-colors cursor-pointer"
                    >
                      Voltar por Pedido
                    </button>
                  </div>
                </div>

                {/* Totais Consolidados */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                      Clientes em Débito
                    </span>
                    <strong className="text-lg sm:text-xl font-black text-[var(--text-primary)] num-tabular">
                      {clientDebtsReport.totalClients}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 block">
                      Saldo Total em Débito
                    </span>
                    <strong className="text-lg sm:text-xl font-black text-rose-500 num-tabular">
                      {formatCurrency(clientDebtsReport.totalDebt)}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                      Pedidos em Aberto
                    </span>
                    <strong className="text-lg sm:text-xl font-black text-[var(--text-primary)] num-tabular">
                      {clientDebtsReport.totalOpenOrders}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 block">
                      Já Pago (Parciais)
                    </span>
                    <strong className="text-lg sm:text-xl font-black text-emerald-500 num-tabular">
                      {formatCurrency(clientDebtsReport.totalPaidOpen)}
                    </strong>
                  </div>
                </div>

                {/* Sub-filtros de situação dentro do levantamento por cliente */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--border-hairline)]">
                  {(
                    [
                      { id: 'all_open', label: 'Todos em Débito', count: clientDebtsReport.countsByStatus.all_open },
                      { id: 'em_atraso', label: 'Em Atraso', count: clientDebtsReport.countsByStatus.em_atraso },
                      { id: 'pagamento_parcial', label: 'Pagamento Parcial', count: clientDebtsReport.countsByStatus.pagamento_parcial },
                      { id: 'aguardando_pagamento', label: 'Aguardando Pagamento', count: clientDebtsReport.countsByStatus.aguardando_pagamento },
                      { id: 'a_conferir', label: 'A Conferir', count: clientDebtsReport.countsByStatus.a_conferir },
                    ] as { id: ClientDebtSubFilter; label: string; count: number }[]
                  ).map((chip) => {
                    const active = clientDebtSubFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          setClientDebtSubFilter(chip.id);
                          setExpandedDebtClientKey(null);
                        }}
                        className={`relative px-3.5 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1.5 ${
                          active
                            ? 'border-cyan-500/40 text-white'
                            : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="client-debt-subfilter-pill"
                            transition={PILL_SPRING}
                            className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-xs"
                          />
                        )}
                        <span className="relative z-10">{chip.label}</span>
                        <span
                          className={`relative z-10 px-1.5 py-0.5 rounded-full text-[10px] num-tabular ${
                            active ? 'bg-white/20 text-white' : 'bg-[var(--bg-card)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {chip.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {clientDebtsReport.clients.length === 0 ? (
                <div className="bg-[var(--bg-card)] rounded-[22px] p-8 sm:p-12 text-center border border-[var(--border-hairline)] space-y-2 transition-colors duration-300">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Nenhum cliente em débito encontrado
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                    Não há clientes com saldo em aberto para o filtro e busca selecionados.
                  </p>
                </div>
              ) : (
                <>
                  {/* Mobile Card List — Por Cliente */}
                  <div className="md:hidden space-y-2.5">
                    {clientDebtsReport.clients.map((client) => {
                      const isExpanded = expandedDebtClientKey === client.clientKey;
                      return (
                        <div
                          key={client.clientKey}
                          className="bg-[var(--bg-card)] rounded-[22px] p-4 border border-[var(--border-hairline)] space-y-2.5 text-xs transition-colors duration-300"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-black text-[var(--text-primary)] text-sm truncate">
                                {client.clientShortName}
                              </div>
                              {client.clientName && client.clientName !== client.clientShortName && (
                                <div className="text-[11px] text-[var(--text-secondary)] truncate">
                                  {client.clientName}
                                </div>
                              )}
                              <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                                {client.clientCity}
                                {client.clientPhone ? ` • ${client.clientPhone}` : ''}
                              </div>
                            </div>
                            <span className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-hairline)] text-[10px] font-bold shrink-0 num-tabular">
                              {client.openOrdersCount}{' '}
                              {client.openOrdersCount === 1 ? 'pedido' : 'pedidos'}
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {client.overdueCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-500/12 text-rose-500 border border-rose-500/25 text-[10px] font-bold">
                                {client.overdueCount} em atraso
                              </span>
                            )}
                            {client.partialCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-cyan-500/12 text-cyan-500 border border-cyan-500/25 text-[10px] font-bold">
                                {client.partialCount} parcial
                              </span>
                            )}
                            {client.waitingCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-500 border border-amber-500/25 text-[10px] font-bold">
                                {client.waitingCount} aguardando
                              </span>
                            )}
                            {client.toVerifyCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[10px] font-bold">
                                {client.toVerifyCount} a conferir
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)]">
                            <div>
                              <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                                Comprado
                              </span>
                              <span className="font-bold text-[var(--text-primary)] num-tabular">
                                {formatCurrency(client.totalBilledOpen)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                                Já Pago
                              </span>
                              <span className={`font-bold num-tabular ${client.totalPaidOpen > 0 ? 'text-emerald-500' : 'text-[var(--text-muted)]'}`}>
                                {client.totalPaidOpen > 0 ? formatCurrency(client.totalPaidOpen) : '-'}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="text-[10px] text-rose-500 font-bold uppercase block">
                                Em Débito
                              </span>
                              <span className="font-black text-rose-500 text-sm num-tabular">
                                {formatCurrency(client.totalDebt)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDebtClientKey(isExpanded ? null : client.clientKey)
                            }
                            className="w-full py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <span>
                              {isExpanded
                                ? 'Ocultar pedidos em aberto'
                                : `Ver ${client.openOrdersCount} ${
                                    client.openOrdersCount === 1 ? 'pedido em aberto' : 'pedidos em aberto'
                                  }`}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {isExpanded && (
                            <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                              {client.orders.map((item) => (
                                <div
                                  key={item.order.id}
                                  className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <div>
                                      <span className="font-mono font-bold text-[var(--text-primary)]">
                                        #{item.order.orderNumber}
                                      </span>
                                      <span className="text-[10px] text-[var(--text-muted)] ml-1.5">
                                        {item.order.orderDate ||
                                          new Date(item.order.createdAt).toLocaleDateString('pt-BR')}
                                      </span>
                                    </div>
                                    {getClientPaymentBadge(item.status)}
                                  </div>
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-[var(--text-secondary)] num-tabular">
                                      Venda: <strong className="text-[var(--text-primary)]">{formatCurrency(item.totalAmount)}</strong>
                                      {item.paidAmount > 0 && (
                                        <> • Pago: <strong className="text-emerald-500">{formatCurrency(item.paidAmount)}</strong></>
                                      )}
                                    </span>
                                    <span className="font-black text-rose-500 num-tabular">
                                      Débito: {formatCurrency(item.debtAmount)}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedOrderForPayment(item.order);
                                      setIsPaymentModalOpen(true);
                                    }}
                                    className="w-full py-1.5 bg-[var(--bg-card)] hover:bg-cyan-500/15 text-[var(--text-primary)] hover:text-cyan-400 border border-[var(--border-hairline)] rounded-full text-[11px] font-bold transition-colors cursor-pointer"
                                  >
                                    Atualizar Pagamento
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table — Por Cliente */}
                  <div className="hidden md:block bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] border-b border-[var(--border-hairline)]">
                          <tr>
                            <th className="py-3 px-4">Cliente / Praça</th>
                            <th className="py-3 px-4">Situação dos Pedidos</th>
                            <th className="py-3 px-4 text-right">Total Comprado (Aberto)</th>
                            <th className="py-3 px-4 text-right">Já Pago</th>
                            <th className="py-3 px-4 text-right">Saldo em Débito</th>
                            <th className="py-3 px-4 text-right">Detalhes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-hairline)]">
                          {clientDebtsReport.clients.map((client) => {
                            const isExpanded = expandedDebtClientKey === client.clientKey;
                            return (
                              <React.Fragment key={client.clientKey}>
                                <tr className="hover:bg-[var(--bg-card-hover)] transition-colors">
                                  <td className="py-3.5 px-4">
                                    <span className="font-black text-[var(--text-primary)] block text-sm">
                                      {client.clientShortName}
                                    </span>
                                    <span className="text-[11px] text-[var(--text-secondary)] block truncate max-w-xs">
                                      {client.clientName && client.clientName !== client.clientShortName
                                        ? `${client.clientName} • `
                                        : ''}
                                      {client.clientCity}
                                    </span>
                                    {client.clientPhone && (
                                      <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)] mt-0.5">
                                        <Phone className="w-2.5 h-2.5" />
                                        <span>{client.clientPhone}</span>
                                      </span>
                                    )}
                                  </td>

                                  <td className="py-3.5 px-4">
                                    <div className="font-bold text-[var(--text-primary)] mb-1 num-tabular">
                                      {client.openOrdersCount}{' '}
                                      {client.openOrdersCount === 1
                                        ? 'pedido em aberto'
                                        : 'pedidos em aberto'}
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                      {client.overdueCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-rose-500/12 text-rose-500 border border-rose-500/25 text-[10px] font-bold">
                                          {client.overdueCount} em atraso
                                        </span>
                                      )}
                                      {client.partialCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-cyan-500/12 text-cyan-500 border border-cyan-500/25 text-[10px] font-bold">
                                          {client.partialCount} parcial
                                        </span>
                                      )}
                                      {client.waitingCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-500 border border-amber-500/25 text-[10px] font-bold">
                                          {client.waitingCount} aguardando
                                        </span>
                                      )}
                                      {client.toVerifyCount > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[10px] font-bold">
                                          {client.toVerifyCount} a conferir
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="py-3.5 px-4 text-right font-semibold text-[var(--text-primary)] num-tabular">
                                    {formatCurrency(client.totalBilledOpen)}
                                  </td>

                                  <td className="py-3.5 px-4 text-right font-bold num-tabular">
                                    <span className={client.totalPaidOpen > 0 ? 'text-emerald-500' : 'text-[var(--text-muted)]'}>
                                      {client.totalPaidOpen > 0
                                        ? formatCurrency(client.totalPaidOpen)
                                        : '-'}
                                    </span>
                                  </td>

                                  <td className="py-3.5 px-4 text-right">
                                    <span className="font-black text-rose-500 text-sm num-tabular">
                                      {formatCurrency(client.totalDebt)}
                                    </span>
                                  </td>

                                  <td className="py-3.5 px-4 text-right">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedDebtClientKey(isExpanded ? null : client.clientKey)
                                      }
                                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[var(--bg-subtle)] hover:bg-cyan-500/15 border border-[var(--border-hairline)] text-[var(--text-primary)] hover:text-cyan-400 rounded-full text-xs font-bold transition-all cursor-pointer"
                                    >
                                      <span>{isExpanded ? 'Ocultar' : 'Ver pedidos'}</span>
                                      {isExpanded ? (
                                        <ChevronUp className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr className="bg-[var(--bg-subtle)]">
                                    <td colSpan={6} className="px-4 py-3">
                                      <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] overflow-hidden">
                                        <div className="px-3.5 py-2 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                                          Pedidos que compõem o débito de {client.clientShortName}
                                        </div>
                                        <div className="divide-y divide-[var(--border-hairline)]">
                                          {client.orders.map((item) => (
                                            <div
                                              key={item.order.id}
                                              className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                                            >
                                              <div className="flex items-center gap-3 min-w-0">
                                                <span className="font-mono font-bold text-[var(--text-primary)]">
                                                  #{item.order.orderNumber}
                                                </span>
                                                <span className="text-[11px] text-[var(--text-muted)]">
                                                  {item.order.orderDate ||
                                                    new Date(item.order.createdAt).toLocaleDateString('pt-BR')}
                                                </span>
                                                {getClientPaymentBadge(item.status)}
                                              </div>

                                              <div className="flex items-center gap-5 shrink-0 num-tabular">
                                                <div className="text-right">
                                                  <span className="text-[10px] text-[var(--text-muted)] block">Venda</span>
                                                  <span className="font-semibold text-[var(--text-primary)]">
                                                    {formatCurrency(item.totalAmount)}
                                                  </span>
                                                </div>
                                                <div className="text-right">
                                                  <span className="text-[10px] text-[var(--text-muted)] block">Pago</span>
                                                  <span className={`font-semibold ${item.paidAmount > 0 ? 'text-emerald-500' : 'text-[var(--text-muted)]'}`}>
                                                    {item.paidAmount > 0 ? formatCurrency(item.paidAmount) : '-'}
                                                  </span>
                                                </div>
                                                <div className="text-right min-w-[92px]">
                                                  <span className="text-[10px] text-rose-500 block font-bold">Em Débito</span>
                                                  <span className="font-black text-rose-500">
                                                    {formatCurrency(item.debtAmount)}
                                                  </span>
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    setSelectedOrderForPayment(item.order);
                                                    setIsPaymentModalOpen(true);
                                                  }}
                                                  className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-cyan-500/15 border border-[var(--border-hairline)] text-[var(--text-primary)] hover:text-cyan-400 rounded-full text-[11px] font-bold transition-colors cursor-pointer"
                                                >
                                                  Atualizar Pagamento
                                                </button>
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                        <tfoot
                          style={{ background: 'var(--bg-anchor)' }}
                          className="text-white font-bold text-xs"
                        >
                          <tr>
                            <td className="py-3.5 px-4">
                              TOTAL GERAL ({clientDebtsReport.totalClients}{' '}
                              {clientDebtsReport.totalClients === 1 ? 'cliente' : 'clientes'})
                            </td>
                            <td className="py-3.5 px-4 num-tabular text-slate-300">
                              {clientDebtsReport.totalOpenOrders}{' '}
                              {clientDebtsReport.totalOpenOrders === 1
                                ? 'pedido em aberto'
                                : 'pedidos em aberto'}
                            </td>
                            <td className="py-3.5 px-4 text-right num-tabular">
                              {formatCurrency(clientDebtsReport.totalBilledOpen)}
                            </td>
                            <td className="py-3.5 px-4 text-right text-emerald-400 num-tabular">
                              {clientDebtsReport.totalPaidOpen > 0
                                ? formatCurrency(clientDebtsReport.totalPaidOpen)
                                : '-'}
                            </td>
                            <td className="py-3.5 px-4 text-right text-rose-300 text-sm font-black num-tabular">
                              {formatCurrency(clientDebtsReport.totalDebt)}
                            </td>
                            <td className="py-3.5 px-4" />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Card List (Área A) */}
              <div className="md:hidden space-y-2.5">
                {filteredOrders.map((order) => {
                  const status = order.clientPaymentStatus || 'a_conferir';
                  const receivedAmount = order.supplierReceivedAmount || 0;
                  const calc = calculateOrderReceivable(order, products);

                  return (
                    <div
                      key={order.id}
                      className="bg-[var(--bg-card)] rounded-[22px] p-4 border border-[var(--border-hairline)] space-y-2.5 text-xs transition-colors duration-300"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-[var(--text-primary)]">
                              #{order.orderNumber}
                            </span>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}
                            </span>
                          </div>
                          <div className="font-bold text-[var(--text-primary)] text-sm truncate mt-0.5">
                            {order.clientShortName || order.clientName}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {order.clientCity || 'Caruaru - PE'}
                          </div>
                        </div>
                        <div className="shrink-0">{getClientPaymentBadge(status)}</div>
                      </div>

                      {order.proofDocumentUrl && (
                        <div>
                          {/^(?:https?:\/\/|\/api\/media\/)/i.test(order.proofDocumentUrl) ? (
                            <ProtectedReceiptLink url={order.proofDocumentUrl} />
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] text-[10px] font-semibold max-w-full">
                              <Receipt className="w-3 h-3 text-cyan-500 shrink-0" />
                              <span className="truncate">{order.proofDocumentUrl}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {order.clientPaymentNotes && (
                        <p className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-subtle)] px-3 py-1.5 rounded-xl border border-[var(--border-hairline)]">
                          {order.clientPaymentNotes}
                        </p>
                      )}

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-hairline)]">
                        <div>
                          <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                            Valor da Venda
                          </span>
                          <span className="font-black text-[var(--text-primary)] num-tabular">
                            {formatCurrency(order.totalAmount)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                            Recebido Fornec.
                          </span>
                          <span className={`font-black num-tabular ${receivedAmount > 0 ? 'text-emerald-500' : 'text-[var(--text-muted)]'}`}>
                            {receivedAmount > 0 ? formatCurrency(receivedAmount) : '-'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="flex items-center gap-1.5 flex-wrap">
                          <span>
                            Venc.:{' '}
                            <strong
                              className={
                                order.paymentDueDate &&
                                order.paymentDueDate < todayStr &&
                                status !== 'pago_ao_fornecedor'
                                  ? 'text-rose-500'
                                  : 'text-[var(--text-primary)]'
                              }
                            >
                              {order.paymentDueDate
                                ? new Date(order.paymentDueDate + 'T12:00:00').toLocaleDateString('pt-BR')
                                : order.paymentTerms || '28 dias'}
                            </strong>
                          </span>
                          {order.paymentDueDate &&
                            order.paymentDueDate < todayStr &&
                            status !== 'pago_ao_fornecedor' && (
                              <span className="px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 text-[9px] font-black uppercase">
                                Vencido
                              </span>
                            )}
                        </span>
                        {calc.receivedAmount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-500 border border-emerald-500/25 text-[10px] font-bold num-tabular">
                            Comissão: {formatCurrency(calc.receivedAmount)}
                          </span>
                        )}
                      </div>

                      <button
                        onClick={() => {
                          setSelectedOrderForPayment(order);
                          setIsPaymentModalOpen(true);
                        }}
                        className="w-full py-2.5 bg-[var(--bg-subtle)] hover:bg-cyan-500/15 border border-[var(--border-hairline)] text-[var(--text-primary)] hover:text-cyan-400 rounded-full text-xs font-bold transition-all cursor-pointer"
                      >
                        Atualizar Pagamento
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] border-b border-[var(--border-hairline)]">
                      <tr>
                        <th className="py-3 px-4">Pedido / Data</th>
                        <th className="py-3 px-4">Cliente / Praça</th>
                        <th className="py-3 px-4 text-right">Valor da Venda</th>
                        <th className="py-3 px-4 text-right">Valor Recebido Fornec.</th>
                        <th className="py-3 px-4 text-center">Vencimento Cliente</th>
                        <th className="py-3 px-4 text-center">Situação do Cliente</th>
                        <th className="py-3 px-4 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-hairline)]">
                      {filteredOrders.map((order) => {
                        const status = order.clientPaymentStatus || 'a_conferir';
                        const receivedAmount = order.supplierReceivedAmount || 0;
                        const calc = calculateOrderReceivable(order, products);

                        return (
                          <tr key={order.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                            <td className="py-3 px-4">
                              <span className="font-mono font-bold text-[var(--text-primary)] block">
                                #{order.orderNumber}
                              </span>
                              <span className="text-[10px] text-[var(--text-muted)]">
                                {order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}
                              </span>
                            </td>

                            <td className="py-3 px-4">
                              <span className="font-bold text-[var(--text-primary)] block">
                                {order.clientShortName || order.clientName}
                              </span>
                              <span className="text-[11px] text-[var(--text-secondary)] block truncate max-w-xs">
                                {order.clientName} • {order.clientCity || 'Caruaru - PE'}
                              </span>
                              {order.proofDocumentUrl && (
                                <div className="mt-1">
                                  {/^(?:https?:\/\/|\/api\/media\/)/i.test(order.proofDocumentUrl) ? (
                                    <ProtectedReceiptLink url={order.proofDocumentUrl} />
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] text-[10px] font-semibold">
                                      <Receipt className="w-3 h-3 text-cyan-500" />
                                      <span className="truncate max-w-[210px]">{order.proofDocumentUrl}</span>
                                    </span>
                                  )}
                                </div>
                              )}
                              {order.clientPaymentNotes && (
                                <span
                                  className="text-[10px] text-[var(--text-muted)] block mt-0.5 truncate max-w-xs"
                                  title={order.clientPaymentNotes}
                                >
                                  {order.clientPaymentNotes}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-right font-black text-[var(--text-primary)] num-tabular">
                              {formatCurrency(order.totalAmount)}
                            </td>

                            <td className="py-3 px-4 text-right font-bold num-tabular">
                              <span className={receivedAmount > 0 ? 'text-emerald-500 block' : 'text-[var(--text-muted)] block'}>
                                {receivedAmount > 0 ? formatCurrency(receivedAmount) : '-'}
                              </span>
                              {order.supplierReceivedDate && (
                                <span className="text-[10px] text-[var(--text-muted)] font-normal block">
                                  Pago em {new Date(order.supplierReceivedDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                                </span>
                              )}
                              {calc.receivedAmount > 0 && (
                                <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-500 border border-emerald-500/25 text-[10px] font-bold">
                                  Comissão liberada: {formatCurrency(calc.receivedAmount)}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-4 text-center text-[var(--text-secondary)]">
                              {(() => {
                                const isOverdue =
                                  Boolean(order.paymentDueDate) &&
                                  (order.paymentDueDate || '') < todayStr &&
                                  status !== 'pago_ao_fornecedor';
                                return (
                                  <div className="inline-flex flex-col items-center gap-0.5">
                                    <span className={isOverdue ? 'text-rose-500 font-bold' : ''}>
                                      {order.paymentDueDate
                                        ? new Date(order.paymentDueDate + 'T12:00:00').toLocaleDateString('pt-BR')
                                        : order.paymentTerms || '28 dias'}
                                    </span>
                                    {isOverdue && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 text-[9px] font-black uppercase">
                                        Vencido
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>

                            <td className="py-3 px-4 text-center">
                              {getClientPaymentBadge(status)}
                            </td>

                            <td className="py-3 px-4 text-right">
                              <button
                                onClick={() => {
                                  setSelectedOrderForPayment(order);
                                  setIsPaymentModalOpen(true);
                                }}
                                className="px-3.5 py-1.5 bg-[var(--bg-subtle)] hover:bg-cyan-500/15 border border-[var(--border-hairline)] text-[var(--text-primary)] hover:text-cyan-400 rounded-full text-xs font-bold transition-all cursor-pointer"
                              >
                                Atualizar Pagamento
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB CONTENT: ÁREA B */}
      {activeTab === 'area_b' && (
        <div className="space-y-4">
          <div className="p-4 bg-[var(--bg-card)] border border-cyan-500/25 rounded-[22px] text-xs text-[var(--text-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors duration-300">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-500 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span>
                <strong className="text-[var(--text-primary)]">Fórmula Principal (Venda - Custo):</strong> Valor a Receber = Valor de Venda - Valor de Custo. Pedidos sem custo informado ficam protegidos em <strong className="text-[var(--text-primary)]">R$ 0,00 (A configurar)</strong>.
              </span>
            </div>
            <span className="text-[11px] font-black text-cyan-500 shrink-0 num-tabular">
              Saldo Total a Receber: {formatCurrency(displayMetrics.totalCommissionToReceive)}
            </span>
          </div>

          {/* Mobile Card List (Área B) */}
          <div className="md:hidden space-y-2.5">
            {filteredOrders.map((order) => {
              const calc = calculateOrderReceivable(order, products);
              const effectiveCommDueDate = order.commissionDueDate || order.paymentDueDate;
              const isCommOverdue =
                Boolean(effectiveCommDueDate) &&
                (effectiveCommDueDate || '') < todayStr &&
                calc.receivablePending > 0;
              const commStatus: CommissionStatus = !calc.hasCostConfigured
                ? 'nao_configurada'
                : order.commissionStatus && order.commissionStatus !== 'nao_configurada'
                ? order.commissionStatus
                : calc.receivablePending <= 0 && calc.receivedAmount > 0
                ? 'recebida'
                : calc.receivedAmount > 0
                ? 'parcialmente_recebida'
                : 'a_receber';

              return (
                <div
                  key={order.id}
                  className={`bg-[var(--bg-card)] rounded-[22px] p-4 border space-y-2.5 text-xs transition-colors duration-300 ${
                    isCommOverdue ? 'border-rose-500/40' : 'border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-black text-[var(--text-primary)]">
                          #{order.orderNumber}
                        </span>
                        <span className="font-bold text-[var(--text-secondary)] truncate">
                          • {order.clientShortName || order.clientName}
                        </span>
                      </div>
                      <span className="text-[11px] text-[var(--text-muted)] block truncate">
                        Fornecedor: {normalizeSupplierLabel(order.supplierName)}
                      </span>
                      {isCommOverdue && effectiveCommDueDate && (
                        <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 text-[9px] font-black uppercase">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Repasse vencido ({new Date(effectiveCommDueDate + 'T12:00:00').toLocaleDateString('pt-BR')})
                        </span>
                      )}
                    </div>
                    <div className="shrink-0">{getCommissionBadge(commStatus)}</div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                        Venda
                      </span>
                      <span className="font-bold text-[var(--text-primary)] num-tabular">
                        {formatCurrency(calc.saleAmount)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                        Custo
                      </span>
                      {calc.hasCostConfigured ? (
                        <span className="font-bold text-[var(--text-primary)] num-tabular">
                          {formatCurrency(calc.costAmount)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-500 font-bold">
                          Não inf.
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                        A Receber
                      </span>
                      <span className={`font-black num-tabular ${calc.hasCostConfigured ? 'text-amber-500' : 'text-[var(--text-muted)]'}`}>
                        {calc.hasCostConfigured ? formatCurrency(calc.receivableExpected) : 'R$ 0,00'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)]">
                    <div className="flex items-center gap-3">
                      <span>
                        Recebido:{' '}
                        <strong className="text-emerald-500 num-tabular">
                          {calc.receivedAmount > 0 ? formatCurrency(calc.receivedAmount) : '-'}
                        </strong>
                      </span>
                      <span>
                        Saldo:{' '}
                        <strong className={`num-tabular ${calc.receivablePending > 0 ? 'text-cyan-500' : 'text-[var(--text-muted)]'}`}>
                          {calc.receivablePending > 0 ? formatCurrency(calc.receivablePending) : '-'}
                        </strong>
                      </span>
                    </div>
                    {calc.calculationType === 'percentage' && order.commissionRate ? (
                      <span className="font-bold text-[var(--text-primary)]">{order.commissionRate}%</span>
                    ) : calc.calculationType === 'fixed' && order.commissionFixedValue ? (
                      <span className="font-bold text-[var(--text-primary)]">Fixo</span>
                    ) : calc.hasCostConfigured ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/12 text-cyan-500 border border-cyan-500/25">
                        Venda - Custo
                      </span>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      onClick={() => {
                        setSelectedOrderForCommission(order);
                        setCommissionModalMode('configure');
                        setIsCommissionModalOpen(true);
                      }}
                      className="py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-xs font-bold cursor-pointer transition-colors"
                    >
                      Custo / Regra
                    </button>
                    <button
                      onClick={() => {
                        setSelectedOrderForCommission(order);
                        setCommissionModalMode('receive');
                        setIsCommissionModalOpen(true);
                      }}
                      className="py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold cursor-pointer shadow-xs transition-all"
                    >
                      Receber
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] border-b border-[var(--border-hairline)]">
                  <tr>
                    <th className="py-3 px-4">Pedido / Cliente</th>
                    <th className="py-3 px-4 text-right">Valor Venda</th>
                    <th className="py-3 px-4 text-right">Valor Custo</th>
                    <th className="py-3 px-4 text-center">Regra de Cálculo</th>
                    <th className="py-3 px-4 text-right">A Receber</th>
                    <th className="py-3 px-4 text-right">Recebido</th>
                    <th className="py-3 px-4 text-right">Saldo a Receber</th>
                    <th className="py-3 px-4 text-center">Situação</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredOrders.map((order) => {
                    const calc = calculateOrderReceivable(order, products);
                    const effectiveCommDueDate = order.commissionDueDate || order.paymentDueDate;
                    const isCommOverdue =
                      Boolean(effectiveCommDueDate) &&
                      (effectiveCommDueDate || '') < todayStr &&
                      calc.receivablePending > 0;
                    const commStatus: CommissionStatus = !calc.hasCostConfigured
                      ? 'nao_configurada'
                      : order.commissionStatus && order.commissionStatus !== 'nao_configurada'
                      ? order.commissionStatus
                      : calc.receivablePending <= 0 && calc.receivedAmount > 0
                      ? 'recebida'
                      : calc.receivedAmount > 0
                      ? 'parcialmente_recebida'
                      : 'a_receber';

                    return (
                      <tr
                        key={order.id}
                        className={`transition-colors ${
                          isCommOverdue ? 'bg-rose-500/8 hover:bg-rose-500/12' : 'hover:bg-[var(--bg-card-hover)]'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-[var(--text-primary)]">
                            #{order.orderNumber}
                          </span>{' '}
                          <span className="font-bold text-[var(--text-secondary)]">
                            • {order.clientShortName || order.clientName}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] block">
                            Fornecedor: {normalizeSupplierLabel(order.supplierName)}
                          </span>
                          {isCommOverdue && effectiveCommDueDate && (
                            <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30 text-[9px] font-black uppercase">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              Repasse vencido ({new Date(effectiveCommDueDate + 'T12:00:00').toLocaleDateString('pt-BR')})
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-semibold text-[var(--text-primary)] num-tabular">
                          {formatCurrency(calc.saleAmount)}
                        </td>

                        <td className="py-3 px-4 text-right font-semibold num-tabular">
                          {calc.hasCostConfigured ? (
                            <span className="text-[var(--text-primary)]">{formatCurrency(calc.costAmount)}</span>
                          ) : (
                            <span className="text-[11px] text-amber-500 font-bold">Não informado</span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-center">
                          {calc.calculationType === 'percentage' && order.commissionRate ? (
                            <span className="font-bold text-[var(--text-primary)]">
                              {order.commissionRate}%
                            </span>
                          ) : calc.calculationType === 'fixed' && order.commissionFixedValue ? (
                            <span className="font-bold text-[var(--text-primary)] num-tabular">
                              Fixo {formatCurrency(order.commissionFixedValue)}
                            </span>
                          ) : calc.hasCostConfigured ? (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/12 text-cyan-500 border border-cyan-500/25">
                              Venda - Custo
                            </span>
                          ) : (
                            <span className="text-[10px] text-amber-500 italic font-semibold">
                              Custo não informado
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-black num-tabular">
                          {calc.hasCostConfigured ? (
                            <span className="text-amber-500">{formatCurrency(calc.receivableExpected)}</span>
                          ) : (
                            <span className="text-[11px] text-[var(--text-muted)] font-bold" title="Aguardando preenchimento de custo">
                              R$ 0,00
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-black text-emerald-500 num-tabular">
                          {calc.receivedAmount > 0 ? formatCurrency(calc.receivedAmount) : '-'}
                        </td>

                        <td className="py-3 px-4 text-right font-black num-tabular">
                          <span className={calc.receivablePending > 0 ? 'text-cyan-500' : 'text-[var(--text-muted)]'}>
                            {calc.receivablePending > 0 ? formatCurrency(calc.receivablePending) : '-'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-center">
                          {getCommissionBadge(commStatus)}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedOrderForCommission(order);
                                setCommissionModalMode('configure');
                                setIsCommissionModalOpen(true);
                              }}
                              className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-xs font-semibold cursor-pointer transition-colors"
                              title="Informar custo ou configurar regra de recebimento"
                            >
                              Custo / Regra
                            </button>
                            <button
                              onClick={() => {
                                setSelectedOrderForCommission(order);
                                setCommissionModalMode('receive');
                                setIsCommissionModalOpen(true);
                              }}
                              className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold cursor-pointer shadow-xs transition-all"
                              title="Registrar repasse recebido"
                            >
                              Receber
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: ÁREA C */}
      {activeTab === 'area_c' && (
        <div className="space-y-4">
          <div className="p-4 bg-[var(--bg-card)] border border-indigo-500/25 rounded-[22px] text-xs text-[var(--text-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors duration-300">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-500/12 border border-indigo-500/25 text-indigo-400 flex items-center justify-center shrink-0">
                <FileCheck className="w-4 h-4" />
              </div>
              <span>
                <strong className="text-[var(--text-primary)]">Prestação de Contas & Conferência Fornecedor ↔ Representação:</strong> Registre o faturamento efetivo pelo fornecedor, justifique eventuais divergências e certifique o repasse correto de comissões.
              </span>
            </div>
            <span className="text-[11px] font-bold text-indigo-400 shrink-0">
              Fornecedor: {supplierFilter === 'all' ? 'Todos' : supplierFilter}
            </span>
          </div>

          {/* Mobile Card List (Área C) */}
          <div className="md:hidden space-y-2.5">
            {filteredOrders.map((order) => {
              const invoiced = order.invoicedAmount !== undefined ? order.invoicedAmount : order.totalAmount;
              const diff = Number((invoiced - order.totalAmount).toFixed(2));
              const hasDiff = Math.abs(diff) > 0.01;
              const reconStatus = order.reconciliationStatus || 'pendente';
              const calc = calculateOrderReceivable(order, products);

              return (
                <div
                  key={order.id}
                  className="bg-[var(--bg-card)] rounded-[22px] p-4 border border-[var(--border-hairline)] space-y-2.5 text-xs transition-colors duration-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-[var(--text-primary)]">
                          #{order.orderNumber}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                      <div className="font-bold text-[var(--text-primary)] text-sm truncate mt-0.5">
                        {order.clientShortName || order.clientName}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {order.supplierName || 'Importador'}
                      </div>
                    </div>
                    <div className="shrink-0">{getReconBadge(reconStatus)}</div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                        Venda Emitida
                      </span>
                      <span className="font-bold text-[var(--text-primary)] num-tabular">
                        {formatCurrency(order.totalAmount)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">
                        Fat. Fornecedor
                      </span>
                      <span className="font-black text-[var(--text-primary)] num-tabular">
                        {order.invoicedAmount !== undefined ? formatCurrency(order.invoicedAmount) : '-'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px]">
                    <div className="min-w-0">
                      {hasDiff ? (
                        <span className="font-bold text-amber-500 block num-tabular">
                          Diverg.: {diff < 0 ? `- ${formatCurrency(Math.abs(diff))}` : `+ ${formatCurrency(diff)}`}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">Valores coincidentes</span>
                      )}
                      {order.invoicedDivergenceReason && (
                        <span className="text-[10px] text-[var(--text-secondary)] italic block truncate">
                          {order.invoicedDivergenceReason}
                        </span>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-[10px] text-[var(--text-muted)] block">Comissão Devida</span>
                      {calc.hasCostConfigured ? (
                        <span className="font-black text-emerald-500 num-tabular">
                          {formatCurrency(calc.receivableExpected)}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-500 font-semibold">
                          Custo não inf.
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setSelectedOrderForRecon(order);
                      setIsReconModalOpen(true);
                    }}
                    className="w-full py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold transition-all cursor-pointer shadow-xs"
                  >
                    Conferir Faturamento
                  </button>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] border-b border-[var(--border-hairline)]">
                  <tr>
                    <th className="py-3 px-4">Pedido / Data</th>
                    <th className="py-3 px-4">Cliente / Fornecedor</th>
                    <th className="py-3 px-4 text-right">Venda Emitida</th>
                    <th className="py-3 px-4 text-right">Faturamento Fornecedor</th>
                    <th className="py-3 px-4 text-center">Divergência / Justificativa</th>
                    <th className="py-3 px-4 text-right">Comissão Devida</th>
                    <th className="py-3 px-4 text-center">Status Conferência</th>
                    <th className="py-3 px-4 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredOrders.map((order) => {
                    const invoiced = order.invoicedAmount !== undefined ? order.invoicedAmount : order.totalAmount;
                    const diff = Number((invoiced - order.totalAmount).toFixed(2));
                    const hasDiff = Math.abs(diff) > 0.01;
                    const reconStatus = order.reconciliationStatus || 'pendente';

                    return (
                      <tr key={order.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-[var(--text-primary)] block">
                            #{order.orderNumber}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)]">
                            {order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-bold text-[var(--text-primary)] block">
                            {order.clientShortName || order.clientName}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] block">
                            {order.supplierName || 'Importador'}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right font-bold text-[var(--text-primary)] num-tabular">
                          {formatCurrency(order.totalAmount)}
                        </td>

                        <td className="py-3 px-4 text-right font-black text-[var(--text-primary)] num-tabular">
                          {order.invoicedAmount !== undefined ? formatCurrency(order.invoicedAmount) : '-'}
                        </td>

                        <td className="py-3 px-4 text-center">
                          {hasDiff ? (
                            <div>
                              <span className="text-[11px] font-bold text-amber-500 block num-tabular">
                                {diff < 0 ? `- ${formatCurrency(Math.abs(diff))}` : `+ ${formatCurrency(diff)}`}
                              </span>
                              {order.invoicedDivergenceReason && (
                                <span className="text-[10px] text-[var(--text-secondary)] italic block truncate max-w-xs mx-auto">
                                  {order.invoicedDivergenceReason}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[var(--text-muted)] text-[11px]">Coincidente</span>
                          )}
                          {order.reconciliationNotes && (
                            <span
                              className="text-[10px] text-[var(--text-muted)] block truncate max-w-xs mx-auto mt-0.5"
                              title={order.reconciliationNotes}
                            >
                              {order.reconciliationNotes}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right font-black num-tabular">
                          {(() => {
                            const calc = calculateOrderReceivable(order, products);
                            if (!calc.hasCostConfigured) {
                              return (
                                <span className="text-[11px] text-amber-500 font-semibold">
                                  Custo não inf. (R$ 0,00)
                                </span>
                              );
                            }
                            return (
                              <span className="text-emerald-500">
                                {formatCurrency(calc.receivableExpected)}
                              </span>
                            );
                          })()}
                        </td>

                        <td className="py-3 px-4 text-center">
                          {getReconBadge(reconStatus)}
                          {order.reconciliationDate && (
                            <span className="text-[10px] text-[var(--text-muted)] block mt-0.5">
                              {new Date(order.reconciliationDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => {
                              setSelectedOrderForRecon(order);
                              setIsReconModalOpen(true);
                            }}
                            className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold transition-all cursor-pointer shadow-xs"
                          >
                            Conferir Faturamento
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT: ÁREA D */}
      {activeTab === 'area_d' && (
        <div className="space-y-4">
          <div className="p-4 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-[22px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[var(--text-secondary)] transition-colors duration-300">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-cyan-500 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <span>
                <strong className="text-[var(--text-primary)]">Comissões Liberadas & Despesas Operacionais:</strong> Os comprovantes de pagamento dos clientes ficam vinculados exclusivamente aos pedidos na <strong className="text-[var(--text-primary)]">Área A</strong>. Aqui entram apenas as comissões liberadas para o seu caixa e as despesas de rota externa.
              </span>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                onClick={() => setIsReceiptAssistantOpen(true)}
                className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-all"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Ler Comprovante IA</span>
              </button>
              <button
                onClick={() => {
                  setEditingExpenseMovement(null);
                  setExpenseInitialData(null);
                  setIsExpenseModalOpen(true);
                }}
                className="px-4 py-2 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-500 rounded-full font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Lançar Despesa</span>
              </button>
            </div>
          </div>

          {filteredMovements.length === 0 ? (
            <div className="bg-[var(--bg-card)] rounded-[22px] p-8 sm:p-12 text-center border border-[var(--border-hairline)] space-y-3 transition-colors duration-300">
              <div className="w-12 h-12 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)] mx-auto flex items-center justify-center">
                <Receipt className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Nenhuma movimentação financeira encontrada
              </h3>
              <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
                À medida que comissões forem recebidas, faturamentos forem conferidos e despesas de campo forem lançadas, a trilha completa de auditoria aparecerá aqui.
              </p>
              <div className="pt-2">
                <button
                  onClick={() => {
                    setEditingExpenseMovement(null);
                    setExpenseInitialData(null);
                    setIsExpenseModalOpen(true);
                  }}
                  className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  Registrar Primeira Despesa
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Mobile Card List (Área D) */}
              <div className="md:hidden space-y-2.5">
                {visibleMovements.map((mov) => {
                  const isExpense = mov.type === 'despesa_operacional';
                  const isCommission = mov.type === 'recebimento_comissao';

                  return (
                    <div
                      key={mov.id}
                      className="bg-[var(--bg-card)] rounded-[22px] p-4 border border-[var(--border-hairline)] space-y-2 text-xs transition-colors duration-300"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                            {mov.date ? new Date(mov.date + 'T12:00:00').toLocaleDateString('pt-BR') : '-'}
                          </span>
                          {getMovementTypeBadge(mov.type)}
                          {mov.category && isExpense && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                              {mov.category}
                            </span>
                          )}
                          {mov.orderNumber && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/12 text-cyan-500 border border-cyan-500/25">
                              #{mov.orderNumber}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 -mt-1 -mr-1 shrink-0">
                          {isExpense && (
                            <button
                              type="button"
                              onClick={() => {
                                setExpenseInitialData(null);
                                setEditingExpenseMovement(mov);
                                setIsExpenseModalOpen(true);
                              }}
                              className="p-1.5 text-[var(--text-muted)] hover:text-cyan-500 rounded-full hover:bg-cyan-500/10 transition-colors cursor-pointer"
                              title="Editar despesa"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setMovementPendingDelete(mov)}
                            className="p-1.5 text-[var(--text-muted)] hover:text-rose-500 rounded-full hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Excluir movimentação"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="font-bold text-[var(--text-primary)]">{mov.description}</div>

                      {mov.proofUrl && (
                        <div>
                          {/^(?:https?:\/\/|\/api\/media\/)/i.test(mov.proofUrl) ? (
                            <ProtectedReceiptLink url={mov.proofUrl} />
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] text-[10px] font-semibold max-w-full">
                              <Receipt className="w-3 h-3 text-cyan-500 shrink-0" />
                              <span className="truncate">{mov.proofUrl}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {mov.notes && (
                        <p className="text-[11px] text-[var(--text-secondary)] italic">{mov.notes}</p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                        <span className="text-[11px] text-[var(--text-muted)] truncate">
                          {mov.paymentMethod || 'Direto'} • {mov.responsiblePerson || 'Vendedor'}
                        </span>
                        <span className="font-black text-sm num-tabular shrink-0">
                          {isExpense ? (
                            <span className="text-rose-500">- {formatCurrency(mov.amount)}</span>
                          ) : isCommission ? (
                            <span className="text-emerald-500">+ {formatCurrency(mov.amount)}</span>
                          ) : (
                            <span className="text-[var(--text-primary)]">{formatCurrency(mov.amount)}</span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] border-b border-[var(--border-hairline)]">
                    <tr>
                      <th className="py-3 px-4">Data</th>
                      <th className="py-3 px-4">Tipo / Categoria</th>
                      <th className="py-3 px-4">Descrição / Referência</th>
                      <th className="py-3 px-4">Forma / Responsável</th>
                      <th className="py-3 px-4 text-right">Valor</th>
                      <th className="py-3 px-4 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {visibleMovements.map((mov) => {
                      const isExpense = mov.type === 'despesa_operacional';
                      const isCommission = mov.type === 'recebimento_comissao';

                      return (
                        <tr key={mov.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                          <td className="py-3 px-4 text-[var(--text-secondary)] whitespace-nowrap num-tabular">
                            {mov.date ? new Date(mov.date + 'T12:00:00').toLocaleDateString('pt-BR') : '-'}
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1">
                              {getMovementTypeBadge(mov.type)}
                              {mov.category && isExpense && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)]">
                                  {mov.category}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-[var(--text-primary)]">
                                {mov.description}
                              </span>
                              {mov.orderNumber && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-cyan-500/12 text-cyan-500 border border-cyan-500/25">
                                  #{mov.orderNumber}
                                </span>
                              )}
                            </div>
                            {mov.proofUrl && (
                              <div className="mt-1">
                                {/^(?:https?:\/\/|\/api\/media\/)/i.test(mov.proofUrl) ? (
                                  <ProtectedReceiptLink url={mov.proofUrl} />
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] text-[10px] font-semibold">
                                    <Receipt className="w-3 h-3 text-cyan-500" />
                                    <span>{mov.proofUrl}</span>
                                  </span>
                                )}
                              </div>
                            )}
                            {mov.notes && (
                              <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 italic">
                                {mov.notes}
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-[var(--text-secondary)]">
                            <span className="block font-medium text-[var(--text-primary)]">{mov.paymentMethod || 'Direto'}</span>
                            <span className="text-[10px] text-[var(--text-muted)]">{mov.responsiblePerson || 'Vendedor'}</span>
                          </td>

                          <td className="py-3 px-4 text-right font-black text-sm whitespace-nowrap num-tabular">
                            {isExpense ? (
                              <span className="text-rose-500">- {formatCurrency(mov.amount)}</span>
                            ) : isCommission ? (
                              <span className="text-emerald-500">+ {formatCurrency(mov.amount)}</span>
                            ) : (
                              <span className="text-[var(--text-primary)]">{formatCurrency(mov.amount)}</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {isExpense && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpenseInitialData(null);
                                    setEditingExpenseMovement(mov);
                                    setIsExpenseModalOpen(true);
                                  }}
                                  className="p-1.5 text-[var(--text-muted)] hover:text-cyan-500 rounded-full hover:bg-cyan-500/10 transition-colors cursor-pointer"
                                  title="Editar despesa"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setMovementPendingDelete(mov)}
                                className="p-1.5 text-[var(--text-muted)] hover:text-rose-500 rounded-full hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title="Excluir movimentação"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

              {filteredMovements.length > visibleMovements.length && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-[22px] px-4 py-3 text-xs transition-colors duration-300">
                  <span className="text-[var(--text-secondary)] font-medium num-tabular">
                    Mostrando <strong className="text-[var(--text-primary)]">{visibleMovements.length}</strong> de{' '}
                    <strong className="text-[var(--text-primary)]">{filteredMovements.length}</strong> movimentações
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setVisibleMovementsCount((prev) => prev + 50)}
                      className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white font-bold transition-all cursor-pointer shadow-xs"
                    >
                      Mostrar mais 50
                    </button>
                    <button
                      type="button"
                      onClick={() => setVisibleMovementsCount(filteredMovements.length)}
                      className="px-4 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold transition-colors cursor-pointer"
                    >
                      Ver todas ({filteredMovements.length})
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {/* Protected Reversals & Batch Actions Audit Trail */}
          {auditLog.length > 0 && (
            <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
              <button
                type="button"
                onClick={() => setShowAuditLog((prev) => !prev)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-card-hover)] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                  <History className="w-4 h-4 text-cyan-500" />
                  <span>Trilha de Auditoria (Estornos, Exclusões e Lotes)</span>
                  <span className="text-[11px] font-semibold text-[var(--text-muted)] num-tabular">
                    ({auditLog.length})
                  </span>
                </span>
                {showAuditLog ? (
                  <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
                )}
              </button>

              {showAuditLog && (
                <div className="divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)] max-h-72 overflow-y-auto">
                  {auditLog.slice(0, 30).map((entry) => (
                    <div
                      key={entry.id}
                      className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={`font-bold ${
                              entry.action === 'baixa_em_lote'
                                ? 'text-emerald-500'
                                : 'text-rose-500'
                            }`}
                          >
                            {entry.action === 'estorno_movimentacao'
                              ? 'Estorno de Comissão'
                              : entry.action === 'baixa_em_lote'
                              ? 'Baixa em Lote'
                              : 'Exclusão de Lançamento'}
                          </span>
                          <span className="text-[var(--text-primary)] font-medium truncate">
                            {entry.description}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          Motivo: <strong className="text-[var(--text-secondary)]">{entry.reason}</strong> · por{' '}
                          {entry.userName} em{' '}
                          {new Date(entry.timestamp).toLocaleString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <div className="text-right font-bold text-[var(--text-primary)] num-tabular shrink-0">
                        {formatCurrency(entry.amount)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Protected Delete / Reversal Confirmation Modal with Mandatory Audit Reason */}
      {movementPendingDelete && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
            className="bg-[var(--bg-card)] rounded-t-[24px] sm:rounded-[24px] max-w-md w-full shadow-2xl border border-[var(--border-hairline)] overflow-hidden"
          >
            <div
              style={{ background: 'var(--bg-anchor)' }}
              className="px-5 py-4 text-white flex items-center justify-between gap-3 border-b border-white/10"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-rose-500/20 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-black">
                  {movementPendingDelete.type === 'recebimento_comissao'
                    ? 'Confirmar Estorno Protegido'
                    : 'Confirmar Exclusão Protegida'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isDeletingMovement) {
                    setMovementPendingDelete(null);
                    setDeleteReason('');
                  }
                }}
                className="p-1.5 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs text-[var(--text-secondary)]">
              <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1">
                <div className="font-bold text-[var(--text-primary)]">{movementPendingDelete.description}</div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>
                    {movementPendingDelete.date
                      ? new Date(movementPendingDelete.date + 'T12:00:00').toLocaleDateString('pt-BR')
                      : '-'}
                  </span>
                  <strong className="text-[var(--text-primary)] num-tabular">
                    {formatCurrency(movementPendingDelete.amount)}
                  </strong>
                </div>
              </div>

              {movementPendingDelete.type === 'recebimento_comissao' &&
                movementPendingDelete.orderNumber && (
                  <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-[var(--text-primary)] text-[11px]">
                    <strong className="text-amber-500">Reversão automática:</strong> O valor de{' '}
                    <strong className="num-tabular">{formatCurrency(movementPendingDelete.amount)}</strong> será estornado do
                    recebimento de comissão do pedido{' '}
                    <strong>#{movementPendingDelete.orderNumber}</strong>, voltando ao saldo a receber.
                  </div>
                )}

              <div className="space-y-2">
                <label
                  htmlFor="financial-delete-reason"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Motivo obrigatório (fica salvo na auditoria)
                </label>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Lançamento duplicado',
                    'Valor digitado incorreto',
                    'Estorno / devolução',
                    'Pedido incorreto',
                  ].map((presetReason) => (
                    <button
                      key={presetReason}
                      type="button"
                      onClick={() => setDeleteReason(presetReason)}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                        deleteReason === presetReason
                          ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent'
                          : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                      }`}
                    >
                      {presetReason}
                    </button>
                  ))}
                </div>

                <textarea
                  id="financial-delete-reason"
                  rows={2}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Descreva o motivo do estorno ou exclusão (mín. 4 caracteres)..."
                  className="w-full rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none resize-none transition-all"
                />
              </div>

              <div className="pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-0 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isDeletingMovement}
                  onClick={() => {
                    setMovementPendingDelete(null);
                    setDeleteReason('');
                  }}
                  className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isDeletingMovement || deleteReason.trim().length < 4}
                  onClick={handleConfirmDeleteMovement}
                  className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {isDeletingMovement ? 'Registrando estorno...' : 'Confirmar com Auditoria'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Modals Mounting */}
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

      <CommissionModal
        order={selectedOrderForCommission}
        isOpen={isCommissionModalOpen}
        initialMode={commissionModalMode}
        initialReceiptData={commissionReceiptInitialData}
        onClose={() => {
          setIsCommissionModalOpen(false);
          setSelectedOrderForCommission(null);
          setCommissionReceiptInitialData(null);
        }}
      />

      <ReconciliationModal
        order={selectedOrderForRecon}
        isOpen={isReconModalOpen}
        onClose={() => {
          setIsReconModalOpen(false);
          setSelectedOrderForRecon(null);
        }}
      />

      <ExpenseModal
        isOpen={isExpenseModalOpen}
        initialData={expenseInitialData}
        editingMovement={editingExpenseMovement}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setExpenseInitialData(null);
          setEditingExpenseMovement(null);
        }}
      />

      <ReceiptChatAssistant
        isOpen={isReceiptAssistantOpen}
        onClose={() => setIsReceiptAssistantOpen(false)}
        orders={orders}
        onFillExpenseForm={(data) => {
          setEditingExpenseMovement(null);
          setExpenseInitialData(data);
          setIsExpenseModalOpen(true);
        }}
        onFillCommissionReceiveForm={(order, data) => {
          setSelectedOrderForCommission(order);
          setCommissionModalMode('receive');
          setCommissionReceiptInitialData(data);
          setIsCommissionModalOpen(true);
        }}
        onFillClientPaymentForm={(order, data) => {
          setSelectedOrderForPayment(order);
          setClientPaymentInitialData(data);
          setIsPaymentModalOpen(true);
        }}
      />
    </motion.div>
  );
};
