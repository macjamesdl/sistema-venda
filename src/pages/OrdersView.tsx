import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ClipboardList,
  Search,
  PlusCircle,
  Send,
  Eye,
  Trash2,
  Copy,
  Ban,
  CheckCircle2,
  RotateCcw,
  AlertCircle,
  FileText,
  FileSpreadsheet,
  Calendar,
  ClipboardCheck,
  CheckSquare,
  Square,
  X,
  MessageCircle,
  ChevronDown,
  MoreHorizontal,
  TrendingUp,
  Package,
} from 'lucide-react';
import { useSales } from '../context/SalesContext';
import { useAuth } from '../context/AuthContext';
import { Order } from '../types';
import { DateRangePreset } from '../types/reports';
import { formatCurrency } from '../lib/formatters';
import { calculateOrderReceivable } from '../lib/orderCalculations';
import {
  generateOrderNotePdfFile,
  generateSupplierOrderNotePdfFile,
  shareOrDownloadPdfFile,
} from '../lib/orderNotePdf';
import {
  computeDateRange,
  endOfDay,
  formatDateBR,
  formatDateToISOLocal,
  parseDateSafely,
  startOfDay,
} from '../lib/dateFilters';
import { bentoContainerVariants, bentoItemVariants } from '../lib/motion';
import { OrdersSurveyModal } from '../components/orders/OrdersSurveyModal';
import { ClientOrderWhatsAppModal } from '../components/orders/ClientOrderWhatsAppModal';
import { ActionPopover, ActionPopoverItem } from '../components/orders/ActionPopover';

interface OrdersViewProps {
  onOpenNewOrder: () => void;
  onSelectOrder: (order: Order) => void;
  searchQuery: string;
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

export const OrdersView: React.FC<OrdersViewProps> = ({
  onOpenNewOrder,
  onSelectOrder,
  searchQuery,
}) => {
  const {
    orders,
    products,
    customers,
    deleteOrder,
    duplicateOrder,
    cancelOrder,
    updateOrderStatus,
    financialMovements,
    generateSupplierOrderText,
    pendingOutboxOrderIds,
  } = useSales();
  const { profile } = useAuth();
  const pendingOutboxSet = useMemo(() => new Set(pendingOutboxOrderIds), [pendingOutboxOrderIds]);

  const [localSearch, setLocalSearch] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [cancelModalOrder, setCancelModalOrder] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteModalOrder, setDeleteModalOrder] = useState<Order | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [clientWhatsAppOrder, setClientWhatsAppOrder] = useState<Order | null>(null);

  // Date filter state (top bar alongside Emitir Novo Pedido)
  const [datePreset, setDatePreset] = useState<DateRangePreset>('all');
  const [startInputBR, setStartInputBR] = useState<string>('');
  const [endInputBR, setEndInputBR] = useState<string>('');
  const [startISO, setStartISO] = useState<string>('');
  const [endISO, setEndISO] = useState<string>('');

  // Multi-order selection for "Levantamento"
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [isSurveyModalOpen, setIsSurveyModalOpen] = useState(false);
  const [visibleOrdersCount, setVisibleOrdersCount] = useState(50);

  const activeSearch = searchQuery || localSearch;

  useEffect(() => {
    setVisibleOrdersCount(50);
  }, [datePreset, startISO, endISO, activeSearch]);

  const handleSelectDatePreset = (nextPreset: DateRangePreset) => {
    setDatePreset(nextPreset);
    if (nextPreset === 'all') {
      setStartISO('');
      setEndISO('');
      setStartInputBR('');
      setEndInputBR('');
      return;
    }
    if (nextPreset === 'custom') return;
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
      setDatePreset(endISO ? 'custom' : 'all');
      return;
    }
    const iso = brDateToISO(masked);
    if (iso) {
      setStartISO(iso);
      setDatePreset('custom');
    }
  };

  const handleEndTextChange = (val: string) => {
    const masked = applyDateMaskBR(val);
    setEndInputBR(masked);
    if (masked === '') {
      setEndISO('');
      setDatePreset(startISO ? 'custom' : 'all');
      return;
    }
    const iso = brDateToISO(masked);
    if (iso) {
      setEndISO(iso);
      setDatePreset('custom');
    }
  };

  const handleStartNativeChange = (isoVal: string) => {
    setStartISO(isoVal);
    setStartInputBR(isoDateToBR(isoVal));
    setDatePreset(!isoVal && !endISO ? 'all' : 'custom');
  };

  const handleEndNativeChange = (isoVal: string) => {
    setEndISO(isoVal);
    setEndInputBR(isoDateToBR(isoVal));
    setDatePreset(!isoVal && !startISO ? 'all' : 'custom');
  };

  const activeDateRange = useMemo(() => {
    if (datePreset === 'all' && !startISO && !endISO) {
      return {
        isFiltered: false,
        label: 'Todo o período',
        startDate: null as Date | null,
        endDate: null as Date | null,
      };
    }
    if (datePreset === 'custom') {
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
      return {
        isFiltered: Boolean(sDate || eDate),
        label,
        startDate: sDate ? startOfDay(sDate) : null,
        endDate: eDate ? endOfDay(eDate) : null,
      };
    }
    const computed = computeDateRange(datePreset, startISO, endISO);
    return {
      isFiltered: true,
      label: computed.label,
      startDate: computed.startDate,
      endDate: computed.endDate,
    };
  }, [datePreset, startISO, endISO]);

  // Filter orders by date, status, and query
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      // Date range filter
      if (activeDateRange.isFiltered) {
        const orderDate = parseDateSafely(order.orderDate || order.createdAt);
        if (!orderDate) return false;
        const time = orderDate.getTime();
        if (activeDateRange.startDate && time < activeDateRange.startDate.getTime()) return false;
        if (activeDateRange.endDate && time > activeDateRange.endDate.getTime()) return false;
      }

      const q = activeSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        order.orderNumber.toLowerCase().includes(q) ||
        (order.clientName && order.clientName.toLowerCase().includes(q)) ||
        (order.clientShortName && order.clientShortName.toLowerCase().includes(q)) ||
        (order.customerName && order.customerName.toLowerCase().includes(q)) ||
        (order.clientCity && order.clientCity.toLowerCase().includes(q)) ||
        (order.customerCity && order.customerCity.toLowerCase().includes(q)) ||
        (order.referencePoint && order.referencePoint.toLowerCase().includes(q));

      return matchesSearch;
    }).sort((a, b) => {
      const numA = parseInt((a.orderNumber || '').replace(/\D/g, ''), 10);
      const numB = parseInt((b.orderNumber || '').replace(/\D/g, ''), 10);
      if (!isNaN(numA) && !isNaN(numB) && numB !== numA) {
        return numB - numA;
      }
      const timeA = parseDateSafely(a.createdAt || a.orderDate)?.getTime() || 0;
      const timeB = parseDateSafely(b.createdAt || b.orderDate)?.getTime() || 0;
      if (timeB !== timeA) return timeB - timeA;
      return (b.orderNumber || '').localeCompare(a.orderNumber || '', 'pt-BR', { numeric: true });
    });
  }, [orders, activeDateRange, activeSearch]);

  const visibleOrders = useMemo(
    () => filteredOrders.slice(0, visibleOrdersCount),
    [filteredOrders, visibleOrdersCount]
  );

  // Consolidated indicators computed dynamically over the current filtered listing
  const listingIndicators = useMemo(() => {
    const activeList = filteredOrders.filter(
      (o) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled'
    );
    const cancelledList = filteredOrders.filter(
      (o) => o.orderStatus === 'cancelado' || o.status === 'cancelled'
    );

    const activeSales = activeList.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const activePieces = activeList.reduce((sum, o) => sum + (o.totalPieces || 0), 0);
    const cancelledSales = cancelledList.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    const calcs = activeList.map((o) => calculateOrderReceivable(o, products));
    const commissionExpected = calcs.reduce((sum, c) => sum + c.receivableExpected, 0);
    const unconfiguredCount = calcs.filter(
      (c) => !c.hasCostConfigured || c.unconfiguredItemsCount > 0
    ).length;

    return {
      activeCount: activeList.length,
      activeSales,
      activePieces,
      cancelledCount: cancelledList.length,
      cancelledSales,
      commissionExpected,
      unconfiguredCount,
    };
  }, [filteredOrders, products]);

  // Selection helpers
  const selectedIdSet = useMemo(() => new Set(selectedOrderIds), [selectedOrderIds]);

  const selectedOrdersList = useMemo(
    () => orders.filter((o) => selectedIdSet.has(o.id)),
    [orders, selectedIdSet]
  );

  const selectedVisibleCount = useMemo(
    () => filteredOrders.filter((o) => selectedIdSet.has(o.id)).length,
    [filteredOrders, selectedIdSet]
  );

  const allVisibleSelected =
    filteredOrders.length > 0 && selectedVisibleCount === filteredOrders.length;

  const selectedQuickSummary = useMemo(() => {
    const activeSel = selectedOrdersList.filter(
      (o) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled'
    );
    const totalSales = activeSel.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const totalPieces = activeSel.reduce((s, o) => s + (o.totalPieces || 0), 0);
    return {
      totalCount: selectedOrdersList.length,
      activeCount: activeSel.length,
      totalSales,
      totalPieces,
    };
  }, [selectedOrdersList]);

  const toggleOrderSelection = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleIds = new Set(filteredOrders.map((o) => o.id));
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      const next = new Set(selectedOrderIds);
      filteredOrders.forEach((o) => next.add(o.id));
      setSelectedOrderIds(Array.from(next));
    }
  };

  const clearSelection = () => {
    setSelectedOrderIds([]);
  };

  const getStatusBadge = (status: any) => {
    switch (status) {
      case 'registrado':
      case 'draft':
        return {
          label: 'Registrado',
          color: 'bg-sky-500/12 text-sky-600 dark:text-sky-300 border-sky-500/20',
          dot: 'bg-sky-400',
        };
      case 'enviado_ao_fornecedor':
      case 'sent_to_supplier':
        return {
          label: 'No Fornecedor',
          color: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border-indigo-500/20',
          dot: 'bg-indigo-400',
        };
      case 'confirmado':
      case 'confirmed':
        return {
          label: 'Confirmado',
          color: 'bg-amber-500/12 text-amber-600 dark:text-amber-300 border-amber-500/20',
          dot: 'bg-amber-400',
        };
      case 'em_transporte':
      case 'dispatched':
        return {
          label: 'Em Transporte',
          color: 'bg-purple-500/12 text-purple-600 dark:text-purple-300 border-purple-500/20',
          dot: 'bg-purple-400',
        };
      case 'entregue':
      case 'delivered':
        return {
          label: 'Entregue',
          color: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border-emerald-500/20',
          dot: 'bg-emerald-400',
        };
      case 'cancelado':
      case 'cancelled':
        return {
          label: 'Cancelado',
          color: 'bg-rose-500/12 text-rose-600 dark:text-rose-300 border-rose-500/20',
          dot: 'bg-rose-400',
        };
      default:
        return {
          label: 'Registrado',
          color: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]',
          dot: 'bg-slate-400',
        };
    }
  };

  const getPaymentBadge = (paymentStatus?: string) => {
    switch (paymentStatus) {
      case 'pago_ao_fornecedor':
        return {
          label: 'Pago Fornecedor',
          color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border-emerald-500/20',
        };
      case 'em_atraso':
        return {
          label: 'Em atraso',
          color: 'bg-rose-500/10 text-rose-600 dark:text-rose-300 border-rose-500/20',
        };
      case 'pagamento_parcial':
        return {
          label: 'Pagto parcial',
          color: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-300 border-cyan-500/20',
        };
      case 'aguardando_pagamento':
        return {
          label: 'Aguard. pgto',
          color: 'bg-amber-500/10 text-amber-600 dark:text-amber-300 border-amber-500/20',
        };
      default:
        return {
          label: 'A conferir',
          color: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]',
        };
    }
  };

  const calculateQuantities = (order: Order) => {
    const items = order.items || [];
    const dezenas = items.reduce((acc, it) => acc + (it.unit === 'dezena' ? Number(it.quantity) || 0 : 0), 0);
    const looseUnits = items.reduce((acc, it) => {
      if (it.unit === 'unidade') return acc + (Number(it.quantity) || 0);
      if (it.unit === 'duzia' || it.unit === 'dezena' || !it.unit) return acc + (Number(it.extraUnits) || 0);
      return acc;
    }, 0);
    const dozens =
      order.totalDozens ??
      items.reduce(
        (acc, it) =>
          acc +
          (it.unit === 'duzia' || !it.unit
            ? Number(it.quantity) || 0
            : it.unit === 'caixa'
            ? Math.round((it.totalPieces || (Number(it.quantity) || 0) * (it.packQuantity || 600)) / 12)
            : 0),
        0
      );
    const pieces =
      order.totalPieces ??
      items.reduce((acc, it) => {
        const pack =
          it.packQuantity ||
          (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : it.unit === 'caixa' ? 600 : 12);
        const extra = it.unit === 'duzia' || it.unit === 'dezena' || !it.unit ? Number(it.extraUnits) || 0 : 0;
        return acc + (it.totalPieces || Math.max(1, (Number(it.quantity) || 0) * pack + extra));
      }, 0);

    const shortParts: string[] = [];
    if (dozens > 0) shortParts.push(`${dozens} dz`);
    if (dezenas > 0) shortParts.push(`${dezenas} dez`);
    if (looseUnits > 0) shortParts.push(`${shortParts.length > 0 ? '+' : ''}${looseUnits} un`);
    else if (looseUnits < 0) shortParts.push(`-${Math.abs(looseUnits)} un`);
    const volumeShortLabel = shortParts.length > 0 ? shortParts.join(' ') : '0 dz';

    const longParts: string[] = [];
    if (dozens > 0) longParts.push(`${dozens} ${dozens === 1 ? 'dúzia' : 'dúzias'}`);
    if (dezenas > 0) longParts.push(`${dezenas} ${dezenas === 1 ? 'dezena' : 'dezenas'}`);
    if (looseUnits > 0) {
      const unitWord = looseUnits === 1 ? 'unidade' : 'unidades';
      longParts.push(`${longParts.length > 0 ? '+ ' : ''}${looseUnits} ${unitWord}`);
    } else if (looseUnits < 0) {
      const absU = Math.abs(looseUnits);
      longParts.push(`- ${absU} ${absU === 1 ? 'unidade' : 'unidades'}`);
    }
    const volumeLongLabel = longParts.length > 0 ? longParts.join(' ') : '0 dúzias';

    return { dozens, dezenas, pieces, volumeShortLabel, volumeLongLabel };
  };

  const handleQuickWhatsAppDispatch = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    const text = generateSupplierOrderText(order);
    const supplierPhone = profile?.supplierWhatsapp || '81999998888';
    const cleanPhone = supplierPhone.replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank');
    if (order.status === 'draft' || order.orderStatus === 'registrado') {
      updateOrderStatus(order.id, 'enviado_ao_fornecedor', 'Encaminhado ao fornecedor via WhatsApp');
    }
  };

  const handleDownloadNotePdf = async (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    const customer = customers.find((c) => c.id === order.clientId || c.id === order.customerId);
    const orderOperationalMovements = financialMovements.filter(
      (m) =>
        m.type === 'despesa_operacional' &&
        (m.orderId === order.id || (order.orderNumber && m.orderNumber === order.orderNumber))
    );
    const { fileName, blob } = generateOrderNotePdfFile(
      order,
      customer,
      orderOperationalMovements,
      false,
      products
    );
    const result = await shareOrDownloadPdfFile({
      blob,
      fileName,
      title: `Nota do Pedido #${order.orderNumber}`,
      text: `Nota do pedido #${order.orderNumber} — ${order.clientShortName || order.clientName || order.customerName}`,
    });
    if (result !== 'cancelled') {
      setActionFeedback(
        result === 'shared'
          ? `Nota PDF Cliente compartilhada: ${fileName}`
          : `Nota PDF Cliente gerada: ${fileName}`
      );
      setTimeout(() => setActionFeedback(null), 3500);
    }
  };

  const handleDownloadSupplierNotePdf = async (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    const customer = customers.find((c) => c.id === order.clientId || c.id === order.customerId);
    const { fileName, blob } = generateSupplierOrderNotePdfFile(order, customer, products, false);
    const result = await shareOrDownloadPdfFile({
      blob,
      fileName,
      title: `Nota Fornecedor — Pedido #${order.orderNumber}`,
      text: `Nota de separação do pedido #${order.orderNumber} — ${order.clientShortName || order.clientName || order.customerName}`,
    });
    if (result !== 'cancelled') {
      setActionFeedback(
        result === 'shared'
          ? `Nota PDF Fornecedor compartilhada: ${fileName}`
          : `Nota PDF Fornecedor gerada: ${fileName}`
      );
      setTimeout(() => setActionFeedback(null), 3500);
    }
  };

  const handleDuplicate = async (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    try {
      await duplicateOrder(order.id);
      setActionFeedback(`Pedido duplicado com sucesso!`);
      setTimeout(() => setActionFeedback(null), 3000);
    } catch (err: any) {
      alert(err.message || 'Erro ao duplicar pedido');
    }
  };

  const openCancelModal = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    setCancelModalOrder(order);
    setCancelReason('');
  };

  const confirmCancelOrder = async () => {
    if (!cancelModalOrder) return;
    try {
      await cancelOrder(cancelModalOrder.id, cancelReason || 'Cancelado pelo vendedor na listagem');
      setCancelModalOrder(null);
      setActionFeedback(`Pedido #${cancelModalOrder.orderNumber} cancelado.`);
      setTimeout(() => setActionFeedback(null), 3000);
    } catch (err: any) {
      setActionFeedback(err.message || 'Erro ao cancelar pedido.');
      setTimeout(() => setActionFeedback(null), 3500);
    }
  };

  const openDeleteModal = (e: React.MouseEvent, order: Order) => {
    e.stopPropagation();
    setDeleteModalOrder(order);
  };

  const confirmDeleteOrder = async () => {
    if (!deleteModalOrder) return;
    setIsDeletingOrder(true);
    try {
      const num = deleteModalOrder.orderNumber;
      const deletedId = deleteModalOrder.id;
      await deleteOrder(deletedId);
      setSelectedOrderIds((prev) => prev.filter((id) => id !== deletedId));
      setDeleteModalOrder(null);
      setActionFeedback(`Pedido #${num} excluído do histórico.`);
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (err: any) {
      setActionFeedback(err.message || 'Erro ao excluir pedido do histórico.');
      setTimeout(() => setActionFeedback(null), 3500);
    } finally {
      setIsDeletingOrder(false);
    }
  };

  const buildNotesMenuItems = (order: Order): ActionPopoverItem[] => [
    {
      id: 'pdf-client',
      label: 'Nota PDF Cliente',
      description: 'Planilha de venda e total (sem custos)',
      icon: <FileSpreadsheet className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />,
      onClick: (e) => handleDownloadNotePdf(e, order),
    },
    {
      id: 'pdf-supplier',
      label: 'Nota PDF Fornecedor',
      description: 'Separação, quantidades e custos',
      icon: <FileText className="w-4 h-4 text-blue-500 dark:text-blue-400" />,
      onClick: (e) => handleDownloadSupplierNotePdf(e, order),
    },
    {
      id: 'wa-supplier',
      label: 'WhatsApp Fornecedor',
      description: 'Encaminhar pedido formatado',
      icon: <Send className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />,
      onClick: (e) => handleQuickWhatsAppDispatch(e, order),
      dividerBefore: true,
    },
  ];

  const buildMoreMenuItems = (order: Order, isCancelled: boolean): ActionPopoverItem[] => [
    {
      id: 'duplicate',
      label: 'Duplicar Pedido',
      description: 'Clonar com novo número sequencial',
      icon: <Copy className="w-4 h-4 text-sky-500 dark:text-sky-400" />,
      onClick: (e) => handleDuplicate(e, order),
    },
    isCancelled
      ? {
          id: 'delete',
          label: 'Excluir do Histórico',
          description: 'Remover pedido cancelado',
          icon: <Trash2 className="w-4 h-4" />,
          tone: 'danger',
          dividerBefore: true,
          onClick: (e) => openDeleteModal(e, order),
        }
      : {
          id: 'cancel',
          label: 'Cancelar Pedido',
          description: 'Preserva no histórico como cancelado',
          icon: <Ban className="w-4 h-4" />,
          tone: 'danger',
          dividerBefore: true,
          onClick: (e) => openCancelModal(e, order),
        },
  ];

  const isAnyFilterActive =
    activeDateRange.isFiltered || Boolean(activeSearch.trim());

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-24">
      {/* Toast Feedback */}
      {actionFeedback && (
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="fixed top-4 right-4 z-[90] text-white px-4 py-2.5 rounded-full shadow-2xl text-xs font-semibold flex items-center gap-2 border border-cyan-400/25 backdrop-blur-xl animate-in slide-in-from-top-2"
        >
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>{actionFeedback}</span>
        </div>
      )}

      {/* Top Header: Title + Primary / Secondary Pill CTAs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl lg:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
              Pedidos de Venda
            </h2>
            {isAnyFilterActive && (
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-cyan-500/12 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20">
                {activeDateRange.isFiltered ? activeDateRange.label : 'Filtrado'}
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Gerencie emissões, notas em PDF, despacho ao fornecedor e acompanhamento de margem.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            data-plain="true"
            onClick={() => {
              if (selectedOrdersList.length > 0) {
                setIsSurveyModalOpen(true);
              } else if (filteredOrders.length > 0) {
                setActionFeedback('Marque os pedidos na lista abaixo para gerar o levantamento.');
                setTimeout(() => setActionFeedback(null), 3500);
              }
            }}
            className={`flex-1 sm:flex-none px-4 py-2.5 rounded-full text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap border backdrop-blur-sm ${
              selectedOrdersList.length > 0
                ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-600 dark:text-cyan-300 hover:bg-cyan-500/20 shadow-xs'
                : 'bg-[var(--bg-card)]/80 hover:bg-[var(--bg-card-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 text-cyan-500 dark:text-cyan-400 shrink-0" />
            <span className="num-tabular">
              {selectedOrdersList.length > 0
                ? `Fazer Levantamento (${selectedOrdersList.length})`
                : 'Fazer Levantamento'}
            </span>
          </button>

          <button
            type="button"
            data-plain="true"
            onClick={onOpenNewOrder}
            className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs lg:text-sm shadow-[0_8px_24px_-6px_rgba(6,182,212,0.45)] flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>+ Emitir Novo Pedido</span>
          </button>
        </div>
      </div>

      {/* Pending Offline Sync Warning */}
      {pendingOutboxOrderIds.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/25 rounded-[20px] px-4 py-3 text-xs text-amber-700 dark:text-amber-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {pendingOutboxOrderIds.length === 1
                ? 'Existe 1 pedido salvo apenas no cache local deste aparelho.'
                : `Existem ${pendingOutboxOrderIds.length} pedidos salvos apenas no cache local deste aparelho.`}
            </p>
            <p className="text-[11px] opacity-85 mt-0.5">
              Pedidos marcados com <strong>&quot;Apenas local&quot;</strong> ainda não foram enviados para a nuvem e não aparecem em outros aparelhos. Acesse <strong>Configurações &gt; Sincronização entre Dispositivos</strong> para reenviar ou descartar.
            </p>
          </div>
        </div>
      )}

      {/* Unified Bento Filter Panel (Date Range + Search + Select All) */}
      <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Date Preset + De / Até */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
            <div className="relative flex items-center">
              <Calendar className="w-4 h-4 text-cyan-500 dark:text-cyan-400 absolute left-3 pointer-events-none" />
              <select
                aria-label="Período rápido de pedidos"
                value={datePreset}
                onChange={(e) => handleSelectDatePreset(e.target.value as DateRangePreset)}
                className="bento-input w-full sm:w-auto pl-9 pr-3 py-2 rounded-xl text-xs font-semibold bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] outline-none cursor-pointer"
              >
                <option value="all">Todas as datas</option>
                <option value="today">Hoje</option>
                <option value="last_7_days">Últimos 7 dias</option>
                <option value="last_30_days">Últimos 30 dias</option>
                <option value="current_month">Mês atual</option>
                <option value="previous_month">Mês anterior</option>
                <option value="custom">Personalizado</option>
              </select>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <div className="editable-box min-w-0 flex items-center gap-1.5 rounded-xl px-2.5 py-2 sm:py-1.5">
                <label
                  htmlFor="orders-date-start"
                  className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0"
                >
                  De:
                </label>
                <input
                  id="orders-date-start"
                  type="text"
                  inputMode="numeric"
                  placeholder="DD/MM/AAAA"
                  maxLength={10}
                  value={startInputBR}
                  onChange={(e) => handleStartTextChange(e.target.value)}
                  className="w-full min-w-0 sm:w-[82px] bg-transparent text-xs font-mono font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] num-tabular"
                />
                <div className="relative w-4 h-4 flex items-center justify-center text-[var(--text-secondary)] hover:text-cyan-400 shrink-0 transition-colors">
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

              <div className="editable-box min-w-0 flex items-center gap-1.5 rounded-xl px-2.5 py-2 sm:py-1.5">
                <label
                  htmlFor="orders-date-end"
                  className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0"
                >
                  Até:
                </label>
                <input
                  id="orders-date-end"
                  type="text"
                  inputMode="numeric"
                  placeholder="DD/MM/AAAA"
                  maxLength={10}
                  value={endInputBR}
                  onChange={(e) => handleEndTextChange(e.target.value)}
                  className="w-full min-w-0 sm:w-[82px] bg-transparent text-xs font-mono font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] num-tabular"
                />
                <div className="relative w-4 h-4 flex items-center justify-center text-[var(--text-secondary)] hover:text-cyan-400 shrink-0 transition-colors">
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

            {activeDateRange.isFiltered && (
              <button
                type="button"
                data-plain="true"
                onClick={() => handleSelectDatePreset('all')}
                title="Limpar filtro de data"
                className="px-3 py-2 sm:py-1.5 rounded-xl bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Limpar</span>
              </button>
            )}
          </div>

          <div className="hidden lg:block w-px h-7 bg-[var(--border-hairline)] shrink-0" />

          {/* Search Input + Select All */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 min-w-0">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Filtrar por nº, cliente, cidade ou praça..."
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                className="bento-input w-full rounded-xl pl-9 pr-9 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {localSearch && (
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => setLocalSearch('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full cursor-pointer transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {filteredOrders.length > 0 && (
              <button
                type="button"
                data-plain="true"
                onClick={toggleSelectAllVisible}
                className={`px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  allVisibleSelected
                    ? 'bg-cyan-500/12 border-cyan-500/30 text-cyan-600 dark:text-cyan-300'
                    : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {allVisibleSelected ? (
                  <>
                    <CheckSquare className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
                    <span className="num-tabular">Desmarcar ({filteredOrders.length})</span>
                  </>
                ) : (
                  <>
                    <Square className="w-3.5 h-3.5 opacity-70" />
                    <span className="num-tabular">Selecionar ({filteredOrders.length})</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 3 Bento Mini-KPI Summary Cards (Staggered Entrance) */}
      <motion.div
        variants={bentoContainerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        {/* KPI 1: Pedidos Ativos */}
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 flex flex-col justify-between gap-3 transition-colors hover:border-[var(--border-strong)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Pedidos Ativos
            </span>
            <span className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 dark:text-cyan-400 flex items-center justify-center shrink-0">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-2xl lg:text-[26px] font-bold tracking-tight text-[var(--text-primary)] num-tabular leading-none">
                {formatCurrency(listingIndicators.activeSales)}
              </span>
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] num-tabular">
                {listingIndicators.activeCount}{' '}
                {listingIndicators.activeCount === 1 ? 'pedido' : 'pedidos'}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-2 num-tabular">
              Volume consolidado:{' '}
              <strong className="text-[var(--text-primary)] font-semibold">
                {listingIndicators.activePieces.toLocaleString('pt-BR')} peças
              </strong>
            </p>
          </div>
        </motion.div>

        {/* KPI 2: Cancelados */}
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-5 flex flex-col justify-between gap-3 transition-colors hover:border-[var(--border-strong)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Cancelados
            </span>
            <span className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 dark:text-rose-400 flex items-center justify-center shrink-0">
              <Ban className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-2xl lg:text-[26px] font-bold tracking-tight text-[var(--text-primary)] num-tabular leading-none">
                {listingIndicators.cancelledCount}
              </span>
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/20 num-tabular">
                {formatCurrency(listingIndicators.cancelledSales)}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-2">
              Preservados no histórico e excluídos das somas de faturamento.
            </p>
          </div>
        </motion.div>

        {/* KPI 3: A Receber (Venda - Custo) — Anchor Card */}
        <motion.div
          variants={bentoItemVariants}
          style={{ background: 'var(--bg-anchor)' }}
          className="relative overflow-hidden rounded-[22px] border border-cyan-400/20 p-5 text-white flex flex-col justify-between gap-3 shadow-[0_12px_32px_-12px_rgba(6,182,212,0.3)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-cyan-400/15 blur-2xl"
          />
          <div className="relative flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-200/80">
              A Receber (Venda - Custo)
            </span>
            <span className="w-8 h-8 rounded-xl bg-cyan-400/15 border border-cyan-400/25 text-cyan-300 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="relative">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-2xl lg:text-[26px] font-bold tracking-tight text-white num-tabular leading-none">
                {formatCurrency(listingIndicators.commissionExpected)}
              </span>
              {listingIndicators.unconfiguredCount > 0 && (
                <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/25 num-tabular">
                  {listingIndicators.unconfiguredCount} a configurar
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300/80 mt-2">
              {listingIndicators.unconfiguredCount > 0
                ? 'Configure o custo pendente para refletir a margem integral.'
                : 'Margem prevista dos pedidos ativos na listagem atual.'}
            </p>
          </div>
        </motion.div>
      </motion.div>

      {/* Orders List / Table */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)] mx-auto flex items-center justify-center">
            <ClipboardList className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Nenhum pedido encontrado
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
            {orders.length === 0
              ? 'Você ainda não registrou nenhum pedido. Crie seu primeiro pedido clicando no botão abaixo.'
              : 'Nenhum pedido corresponde aos filtros de data, status ou busca aplicados.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            {isAnyFilterActive && (
              <button
                type="button"
                data-plain="true"
                onClick={() => {
                  handleSelectDatePreset('all');
                  setLocalSearch('');
                }}
                className="px-4 py-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold transition-colors cursor-pointer"
              >
                Limpar Filtros
              </button>
            )}
            <button
              type="button"
              data-plain="true"
              onClick={onOpenNewOrder}
              className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold transition-all cursor-pointer shadow-md"
            >
              + Emitir Novo Pedido
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Desktop Table View (Bento Card) */}
          <div className="hidden md:block rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] uppercase font-semibold text-[10px] tracking-wider border-b border-[var(--border-hairline)]">
                  <tr>
                    <th
                      className="py-3.5 pl-4 pr-2 w-10 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        ref={(el) => {
                          if (el) {
                            el.indeterminate =
                              selectedVisibleCount > 0 && selectedVisibleCount < filteredOrders.length;
                          }
                        }}
                        onChange={toggleSelectAllVisible}
                        aria-label="Selecionar todos os pedidos visíveis"
                        title="Selecionar todos os pedidos visíveis para levantamento"
                        className="w-4 h-4 rounded border-[var(--border-strong)] text-cyan-500 focus:ring-cyan-500 cursor-pointer accent-cyan-500"
                      />
                    </th>
                    <th className="py-3.5 px-4">Pedido / Data</th>
                    <th className="py-3.5 px-4">Cliente / Praça</th>
                    <th className="py-3.5 px-3 text-center">Quantidades</th>
                    <th className="py-3.5 px-4 text-right">Valor Venda / Margem</th>
                    <th className="py-3.5 px-4 text-center">Status / Financeiro</th>
                    <th className="py-3.5 px-4 text-right">Ações Rápidas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {visibleOrders.map((order) => {
                    const badge = getStatusBadge(order.orderStatus || order.status);
                    const paymentBadge = getPaymentBadge(order.clientPaymentStatus);
                    const { pieces, volumeLongLabel } = calculateQuantities(order);
                    const isCancelled =
                      (order.orderStatus || order.status) === 'cancelado' ||
                      order.status === 'cancelled';
                    const calc = calculateOrderReceivable(order, products);
                    const isSelected = selectedIdSet.has(order.id);
                    const notesMenuItems = buildNotesMenuItems(order);
                    const moreMenuItems = buildMoreMenuItems(order, isCancelled);

                    return (
                      <tr
                        key={order.id}
                        onClick={() => onSelectOrder(order)}
                        className={`transition-colors cursor-pointer group ${
                          isSelected
                            ? 'bg-cyan-500/8 hover:bg-cyan-500/12'
                            : 'hover:bg-[var(--bg-card-hover)]'
                        }`}
                      >
                        <td
                          className="py-3.5 pl-4 pr-2 text-center"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleOrderSelection(order.id);
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            aria-label={`Selecionar pedido #${order.orderNumber}`}
                            className="w-4 h-4 rounded border-[var(--border-strong)] text-cyan-500 focus:ring-cyan-500 cursor-pointer accent-cyan-500"
                          />
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-[var(--text-primary)] group-hover:text-cyan-500 dark:group-hover:text-cyan-400 transition-colors num-tabular">
                              #{order.orderNumber}
                            </span>
                            {pendingOutboxSet.has(order.id) && (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25">
                                Apenas local
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--text-muted)] block mt-0.5 num-tabular">
                            {order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 max-w-[260px]">
                          <span className="font-bold text-[var(--text-primary)] text-sm block truncate">
                            {order.clientShortName || order.customerName || order.clientName}
                          </span>
                          <span className="text-[11px] text-[var(--text-secondary)] block truncate">
                            {order.clientName || 'Consumidor Comercial'}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5 truncate">
                            <span className="truncate">
                              {order.clientCity || order.customerCity || 'Local não cadastrado'}
                            </span>
                            {order.referencePoint && (
                              <span className="truncate">• {order.referencePoint}</span>
                            )}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <span className="font-semibold text-[var(--text-primary)] text-xs block num-tabular">
                            {volumeLongLabel}
                          </span>
                          <span className="text-[11px] text-[var(--text-secondary)] block num-tabular mt-0.5">
                            {pieces.toLocaleString('pt-BR')} peças
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          <span className="font-bold text-[var(--text-primary)] text-sm block num-tabular">
                            {formatCurrency(order.totalAmount)}
                          </span>
                          {isCancelled ? (
                            <span className="text-[10px] font-medium text-rose-500 dark:text-rose-400 block mt-0.5">
                              Cancelado
                            </span>
                          ) : calc.hasCostConfigured ? (
                            <span className="text-[11px] font-medium text-cyan-600 dark:text-cyan-400 block mt-0.5 num-tabular">
                              A Receber: {formatCurrency(calc.receivableExpected)}
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/20 inline-block mt-1 num-tabular">
                              Custo a configurar
                            </span>
                          )}
                          <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 num-tabular">
                            {order.items?.length || order.itemsCount} itens
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <div className="flex flex-col items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-0.5 rounded-full border ${badge.color}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                              <span>{badge.label}</span>
                            </span>
                            <span
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${paymentBadge.color}`}
                            >
                              {paymentBadge.label}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {/* 1. WhatsApp Cliente (Ghost/Outline Clean Button) */}
                            <button
                              type="button"
                              data-plain="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                setClientWhatsAppOrder(order);
                              }}
                              title="Enviar Nota PDF e valor a pagar no WhatsApp do Cliente"
                              aria-label={`WhatsApp Cliente do pedido #${order.orderNumber}`}
                              className="h-8 w-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-emerald-500 dark:hover:text-emerald-400 hover:border-emerald-500/35 hover:bg-emerald-500/10 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>

                            {/* 2. Dropdown Notas (Nota PDF Cliente, Nota PDF Fornecedor, WhatsApp Fornecedor) */}
                            <ActionPopover
                              headerLabel={`Pedido #${order.orderNumber}`}
                              items={notesMenuItems}
                              widthClassName="w-60"
                              trigger={({ isOpen, onClick, buttonRef }) => (
                                <button
                                  ref={buttonRef}
                                  type="button"
                                  data-plain="true"
                                  onClick={onClick}
                                  aria-expanded={isOpen}
                                  aria-haspopup="menu"
                                  title="Notas PDF e envio ao fornecedor"
                                  className={`h-8 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    isOpen
                                      ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                                      : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] hover:border-[var(--border-strong)]'
                                  }`}
                                >
                                  <FileText className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
                                  <span>Notas</span>
                                  <ChevronDown
                                    className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                                      isOpen ? 'rotate-180' : ''
                                    }`}
                                  />
                                </button>
                              )}
                            />

                            {/* 3. Ver (Olho) + Menu ... (Duplicar, Cancelar / Excluir) */}
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => onSelectOrder(order)}
                              title="Ver detalhes do pedido"
                              aria-label={`Ver detalhes do pedido #${order.orderNumber}`}
                              className="h-8 w-8 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-cyan-500 dark:hover:text-cyan-400 hover:border-cyan-500/35 hover:bg-cyan-500/10 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            <ActionPopover
                              headerLabel="Mais ações"
                              items={moreMenuItems}
                              widthClassName="w-56"
                              trigger={({ isOpen, onClick, buttonRef }) => (
                                <button
                                  ref={buttonRef}
                                  type="button"
                                  data-plain="true"
                                  onClick={onClick}
                                  aria-expanded={isOpen}
                                  aria-haspopup="menu"
                                  title="Mais ações do pedido"
                                  aria-label={`Mais ações do pedido #${order.orderNumber}`}
                                  className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                                    isOpen
                                      ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                                      : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] hover:border-[var(--border-strong)]'
                                  }`}
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                              )}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card View (Bento Cards with streamlined 3-action bar) */}
          <div className="md:hidden space-y-3">
            {visibleOrders.map((order) => {
              const badge = getStatusBadge(order.orderStatus || order.status);
              const paymentBadge = getPaymentBadge(order.clientPaymentStatus);
              const { pieces, volumeShortLabel } = calculateQuantities(order);
              const isCancelled =
                (order.orderStatus || order.status) === 'cancelado' || order.status === 'cancelled';
              const calc = calculateOrderReceivable(order, products);
              const isSelected = selectedIdSet.has(order.id);
              const notesMenuItems = buildNotesMenuItems(order);
              const moreMenuItems = buildMoreMenuItems(order, isCancelled);

              return (
                <div
                  key={order.id}
                  onClick={() => onSelectOrder(order)}
                  className={`rounded-[22px] p-4 border space-y-3 active:scale-[0.995] transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-cyan-500/8 border-cyan-500/45 ring-1 ring-cyan-400/30'
                      : 'bg-[var(--bg-card)] border-[var(--border-hairline)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 shrink-0">
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleOrderSelection(order.id);
                        }}
                        className="pt-0.5"
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          aria-label={`Selecionar pedido #${order.orderNumber}`}
                          className="w-5 h-5 rounded border-[var(--border-strong)] text-cyan-500 cursor-pointer accent-cyan-500"
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[var(--text-primary)] text-sm num-tabular">
                            #{order.orderNumber}
                          </span>
                          {pendingOutboxSet.has(order.id) && (
                            <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25">
                              Apenas local
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] block num-tabular">
                          {order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${badge.color}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                        <span>{badge.label}</span>
                      </span>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${paymentBadge.color}`}
                      >
                        {paymentBadge.label}
                      </span>
                    </div>
                  </div>

                  <div className="bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-3 rounded-2xl text-xs space-y-0.5">
                    <div className="font-bold text-[var(--text-primary)] text-sm truncate">
                      {order.clientShortName || order.customerName || order.clientName}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {order.clientName || 'Consumidor Comercial'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] pt-0.5 truncate">
                      {order.clientCity || order.customerCity || 'Localidade não informada'}
                      {order.referencePoint && ` • ${order.referencePoint}`}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-[var(--border-hairline)]">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] block">
                        Volume Total
                      </span>
                      <span className="font-semibold text-[var(--text-primary)] num-tabular">
                        {volumeShortLabel}{' '}
                        <span className="text-[var(--text-secondary)] font-normal">
                          ({pieces.toLocaleString('pt-BR')} pçs)
                        </span>
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] block">
                        Valor da Venda
                      </span>
                      <span className="text-sm font-bold text-[var(--text-primary)] num-tabular block">
                        {formatCurrency(order.totalAmount)}
                      </span>
                      {!isCancelled && calc.hasCostConfigured && (
                        <span className="text-[10px] font-medium text-cyan-600 dark:text-cyan-400 num-tabular">
                          A Receber: {formatCurrency(calc.receivableExpected)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Streamlined Mobile Action Bar (3 standardized controls) */}
                  <div
                    className="pt-2.5 border-t border-[var(--border-hairline)] flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      data-plain="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setClientWhatsAppOrder(order);
                      }}
                      className="flex-1 min-h-[38px] px-3 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">WhatsApp</span>
                    </button>

                    <ActionPopover
                      headerLabel={`Pedido #${order.orderNumber}`}
                      items={notesMenuItems}
                      widthClassName="w-60"
                      trigger={({ isOpen, onClick, buttonRef }) => (
                        <button
                          ref={buttonRef}
                          type="button"
                          data-plain="true"
                          onClick={onClick}
                          aria-expanded={isOpen}
                          aria-haspopup="menu"
                          className={`min-h-[38px] px-3 py-2 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            isOpen
                              ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400" />
                          <span>Notas</span>
                          <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                        </button>
                      )}
                    />

                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => onSelectOrder(order)}
                      aria-label={`Ver detalhes do pedido #${order.orderNumber}`}
                      className="h-[38px] w-[38px] rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>

                    <ActionPopover
                      headerLabel="Mais ações"
                      items={moreMenuItems}
                      widthClassName="w-56"
                      trigger={({ isOpen, onClick, buttonRef }) => (
                        <button
                          ref={buttonRef}
                          type="button"
                          data-plain="true"
                          onClick={onClick}
                          aria-expanded={isOpen}
                          aria-haspopup="menu"
                          aria-label={`Mais ações do pedido #${order.orderNumber}`}
                          className={`h-[38px] w-[38px] rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                            isOpen
                              ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      )}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {filteredOrders.length > visibleOrders.length && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 rounded-[20px] bg-[var(--bg-card)] border border-[var(--border-hairline)] px-4 py-3 text-xs">
              <span className="text-[var(--text-secondary)] font-medium num-tabular">
                Mostrando <strong className="text-[var(--text-primary)]">{visibleOrders.length}</strong> de{' '}
                <strong className="text-[var(--text-primary)]">{filteredOrders.length}</strong> pedidos
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => setVisibleOrdersCount((prev) => prev + 50)}
                  className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold transition-all cursor-pointer"
                >
                  Mostrar mais 50
                </button>
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => setVisibleOrdersCount(filteredOrders.length)}
                  className="px-4 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold transition-colors cursor-pointer num-tabular"
                >
                  Ver todos ({filteredOrders.length})
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Selection Bar for Levantamento */}
      {selectedOrdersList.length > 0 && (
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="fixed bottom-[max(5.25rem,calc(4.5rem+env(safe-area-inset-bottom)))] lg:bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-3xl text-white rounded-[22px] px-4 py-3 shadow-2xl border border-cyan-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in slide-in-from-bottom-4 backdrop-blur-xl"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30 flex items-center justify-center font-bold text-sm shrink-0 num-tabular">
              {selectedOrdersList.length}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold truncate num-tabular">
                {selectedOrdersList.length}{' '}
                {selectedOrdersList.length === 1 ? 'pedido selecionado' : 'pedidos selecionados'}
              </div>
              <div className="text-[11px] text-slate-300 truncate num-tabular">
                {formatCurrency(selectedQuickSummary.totalSales)} •{' '}
                {selectedQuickSummary.totalPieces.toLocaleString('pt-BR')} peças
                {selectedQuickSummary.activeCount < selectedQuickSummary.totalCount
                  ? ` (${selectedQuickSummary.activeCount} ativo(s))`
                  : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              data-plain="true"
              onClick={clearSelection}
              className="px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpar</span>
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={() => setIsSurveyModalOpen(true)}
              className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg cursor-pointer transition-all"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>Fazer Levantamento</span>
            </button>
          </div>
        </div>
      )}

      {/* Orders Survey Modal (Levantamento dos Pedidos Selecionados) */}
      <OrdersSurveyModal
        isOpen={isSurveyModalOpen}
        onClose={() => setIsSurveyModalOpen(false)}
        selectedOrders={selectedOrdersList}
        products={products}
        periodLabel={activeDateRange.isFiltered ? activeDateRange.label : undefined}
        onRemoveOrder={(id) => setSelectedOrderIds((prev) => prev.filter((item) => item !== id))}
        onSelectOrderDetails={(order) => {
          setIsSurveyModalOpen(false);
          onSelectOrder(order);
        }}
      />

      {/* Cancel Order Confirmation Modal */}
      {cancelModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in">
          <div className="bg-[var(--bg-card)] rounded-[22px] p-5 sm:p-6 max-w-md w-full shadow-2xl border border-[var(--border-strong)] space-y-4">
            <div className="flex items-center gap-3 text-rose-500 dark:text-rose-400">
              <div className="p-3 bg-rose-500/12 border border-rose-500/20 rounded-2xl shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--text-primary)] text-base num-tabular">
                  Cancelar Pedido #{cancelModalOrder.orderNumber}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  Cliente: {cancelModalOrder.clientShortName || cancelModalOrder.clientName}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Tem certeza que deseja cancelar este pedido? O status será alterado para{' '}
              <strong className="text-[var(--text-primary)]">Cancelado</strong> e o histórico registrará a justificativa. O registro não será apagado.
            </p>

            <div>
              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1.5">
                Motivo do cancelamento (opcional):
              </label>
              <input
                type="text"
                placeholder="Ex: Cliente desistiu da cor / Fornecedor sem matéria-prima"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                data-plain="true"
                onClick={() => setCancelModalOrder(null)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs cursor-pointer transition-colors"
              >
                Voltar
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={confirmCancelOrder}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
              >
                Confirmar Cancelamento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Cancelled Order Confirmation Modal */}
      {deleteModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in">
          <div className="bg-[var(--bg-card)] rounded-[22px] p-5 sm:p-6 max-w-md w-full shadow-2xl border border-[var(--border-strong)] space-y-4">
            <div className="flex items-center gap-3 text-rose-500 dark:text-rose-400">
              <div className="p-3 bg-rose-500/12 border border-rose-500/20 rounded-2xl shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--text-primary)] text-base num-tabular">
                  Excluir Pedido #{deleteModalOrder.orderNumber}
                </h3>
                <p className="text-xs text-[var(--text-secondary)] truncate">
                  Cliente: {deleteModalOrder.clientShortName || deleteModalOrder.clientName}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              Deseja excluir este pedido cancelado permanentemente do histórico da ferramenta? Esta
              ação remove o registro e não poderá ser desfeita.
            </p>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                data-plain="true"
                disabled={isDeletingOrder}
                onClick={() => setDeleteModalOrder(null)}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs cursor-pointer disabled:opacity-50 transition-colors"
              >
                Voltar
              </button>
              <button
                type="button"
                data-plain="true"
                disabled={isDeletingOrder}
                onClick={confirmDeleteOrder}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingOrder ? 'Excluindo...' : 'Excluir do Histórico'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Client PDF Note WhatsApp Modal */}
      {clientWhatsAppOrder && (
        <ClientOrderWhatsAppModal
          isOpen={true}
          mode="resend"
          order={clientWhatsAppOrder}
          customer={customers.find(
            (c) =>
              c.id === clientWhatsAppOrder.clientId || c.id === clientWhatsAppOrder.customerId
          )}
          operationalMovements={financialMovements.filter(
            (m) =>
              m.type === 'despesa_operacional' &&
              (m.orderId === clientWhatsAppOrder.id ||
                (clientWhatsAppOrder.orderNumber &&
                  m.orderNumber === clientWhatsAppOrder.orderNumber))
          )}
          products={products}
          onClose={() => setClientWhatsAppOrder(null)}
        />
      )}
    </div>
  );
};
