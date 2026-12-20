import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  MessageCircle,
  Square,
  X,
} from 'lucide-react';
import { Client, Order } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { formatDateBR } from '../../lib/dateFilters';
import {
  DueDateBucketKey,
  ReceivablesByDueDateReport,
} from '../../lib/financialInsights';
import { buildWhatsAppChatUrl } from '../../lib/whatsappBridge';

interface ReceivablesDueDateViewProps {
  report: ReceivablesByDueDateReport;
  customers: Client[];
  onOpenPaymentModal: (order: Order) => void;
  onBatchMarkAsPaid: (orders: Order[]) => Promise<void>;
}

const BUCKET_STYLE: Record<
  DueDateBucketKey,
  { headerBg: string; titleColor: string; totalColor: string }
> = {
  overdue: {
    headerBg: 'bg-rose-500/10 border-rose-500/20',
    titleColor: 'text-rose-500',
    totalColor: 'text-rose-500',
  },
  today: {
    headerBg: 'bg-amber-500/10 border-amber-500/20',
    titleColor: 'text-amber-500',
    totalColor: 'text-amber-500',
  },
  next_7_days: {
    headerBg: 'bg-cyan-500/10 border-cyan-500/20',
    titleColor: 'text-cyan-500',
    totalColor: 'text-cyan-500',
  },
  upcoming_or_unscheduled: {
    headerBg: 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]',
    titleColor: 'text-[var(--text-primary)]',
    totalColor: 'text-[var(--text-secondary)]',
  },
};

export const ReceivablesDueDateView: React.FC<ReceivablesDueDateViewProps> = ({
  report,
  customers,
  onOpenPaymentModal,
  onBatchMarkAsPaid,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchPaid, setConfirmBatchPaid] = useState(false);
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);
  const [copiedCollection, setCopiedCollection] = useState(false);

  const allItems = useMemo(
    () => report.buckets.flatMap((b) => b.items),
    [report.buckets]
  );

  const selectedItems = useMemo(
    () => allItems.filter((item) => selectedIds.includes(item.order.id)),
    [allItems, selectedIds]
  );

  const selectedTotal = useMemo(
    () => Number(selectedItems.reduce((sum, i) => sum + i.debt.debtAmount, 0).toFixed(2)),
    [selectedItems]
  );

  const toggleSelectOrder = (orderId: string) => {
    setConfirmBatchPaid(false);
    setSelectedIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectBucket = (bucketOrderIds: string[]) => {
    setConfirmBatchPaid(false);
    const allSelected = bucketOrderIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !bucketOrderIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...bucketOrderIds])));
    }
  };

  const handleConfirmBatchPay = async () => {
    if (selectedItems.length === 0) return;
    setIsProcessingBatch(true);
    try {
      await onBatchMarkAsPaid(selectedItems.map((i) => i.order));
      setSelectedIds([]);
      setConfirmBatchPaid(false);
    } finally {
      setIsProcessingBatch(false);
    }
  };

  const buildCollectionText = () => {
    if (selectedItems.length === 0) return '';
    const uniqueClients = new Set(
      selectedItems.map((i) => i.order.clientShortName || i.order.clientName || i.order.customerName)
    );
    const lines: string[] = [];
    if (uniqueClients.size === 1) {
      const clientLabel = Array.from(uniqueClients)[0];
      lines.push(`Olá, ${clientLabel}! Segue o resumo de pedidos em aberto para conferência:`);
    } else {
      lines.push('Resumo de pedidos selecionados para cobrança:');
    }
    lines.push('');
    selectedItems.forEach((item) => {
      const dueStr = item.dueDateISO ? ` (venc. ${formatDateBR(item.dueDateISO)})` : '';
      const clientPrefix =
        uniqueClients.size > 1
          ? `${item.order.clientShortName || item.order.clientName} — `
          : '';
      lines.push(
        `• ${clientPrefix}Pedido #${item.order.orderNumber}${dueStr}: saldo ${formatCurrency(
          item.debt.debtAmount
        )}`
      );
    });
    lines.push('');
    lines.push(`Total em aberto: ${formatCurrency(selectedTotal)}`);
    return lines.join('\n');
  };

  const handleCopyCollection = () => {
    const text = buildCollectionText();
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedCollection(true);
      setTimeout(() => setCopiedCollection(false), 2500);
    });
  };

  const singleClientWhatsAppUrl = useMemo(() => {
    if (selectedItems.length === 0) return null;
    const first = selectedItems[0].order;
    const sameClient = selectedItems.every(
      (item) =>
        (item.order.clientId && first.clientId && item.order.clientId === first.clientId) ||
        (item.order.clientShortName || item.order.clientName) ===
          (first.clientShortName || first.clientName)
    );
    if (!sameClient) return null;

    const matchedCustomer = customers.find(
      (c) =>
        (first.clientId && c.id === first.clientId) ||
        (first.customerId && c.id === first.customerId)
    );
    const phone = first.customerPhone || matchedCustomer?.whatsapp || matchedCustomer?.phone || '';
    if (!phone) return null;
    return buildWhatsAppChatUrl(phone, buildCollectionText());
  }, [selectedItems, customers]);

  const formatDaysLabel = (daysDelta: number | null, bucket: DueDateBucketKey) => {
    if (daysDelta === null) {
      return bucket === 'overdue' ? 'Marcado em atraso' : 'Sem vencimento';
    }
    if (daysDelta < 0) {
      const abs = Math.abs(daysDelta);
      return `${abs} ${abs === 1 ? 'dia' : 'dias'} em atraso`;
    }
    if (daysDelta === 0) return 'Vence hoje';
    return `Vence em ${daysDelta} ${daysDelta === 1 ? 'dia' : 'dias'}`;
  };

  if (report.totalOpenCount === 0) {
    return (
      <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] py-12 px-4 text-center space-y-2 transition-colors duration-300">
        <CheckCircle2 className="w-7 h-7 text-cyan-500 mx-auto" />
        <p className="text-sm font-bold text-[var(--text-primary)]">
          Nenhum pedido em aberto neste período
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          Todos os pedidos ativos já constam como pagos ao fornecedor.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Maturity Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-[20px] bg-[var(--bg-card)] border border-rose-500/25 p-3.5 sm:p-4 transition-colors duration-300">
          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-rose-500">
            <span>Em Atraso</span>
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-base sm:text-xl font-bold text-rose-500 num-tabular mt-1 truncate">
            {formatCurrency(report.overdueTotal)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] num-tabular mt-0.5">
            {report.overdueCount} {report.overdueCount === 1 ? 'pedido' : 'pedidos'}
          </div>
        </div>

        <div className="rounded-[20px] bg-[var(--bg-card)] border border-amber-500/25 p-3.5 sm:p-4 transition-colors duration-300">
          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-amber-500">
            <span>Vence Hoje</span>
            <Clock className="w-3.5 h-3.5 shrink-0" />
          </div>
          <div className="text-base sm:text-xl font-bold text-[var(--text-primary)] num-tabular mt-1 truncate">
            {formatCurrency(report.dueTodayTotal)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] num-tabular mt-0.5">
            {report.dueTodayCount} {report.dueTodayCount === 1 ? 'pedido' : 'pedidos'}
          </div>
        </div>

        <div className="rounded-[20px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3.5 sm:p-4 transition-colors duration-300">
          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <span>Próximos 7d</span>
            <CalendarClock className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          </div>
          <div className="text-base sm:text-xl font-bold text-[var(--text-primary)] num-tabular mt-1 truncate">
            {formatCurrency(report.next7DaysTotal)}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] num-tabular mt-0.5">
            {report.next7DaysCount} {report.next7DaysCount === 1 ? 'pedido' : 'pedidos'}
          </div>
        </div>
      </div>

      {/* Batch Action Bar */}
      {selectedItems.length > 0 && (
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="text-white rounded-[20px] border border-cyan-400/25 p-3.5 sm:px-4 sm:py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-lg shadow-slate-950/15"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <span className="font-semibold num-tabular">
              {selectedItems.length}{' '}
              {selectedItems.length === 1 ? 'pedido selecionado' : 'pedidos selecionados'}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-bold text-cyan-300 num-tabular">
              {formatCurrency(selectedTotal)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {confirmBatchPaid ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-amber-300 font-semibold">
                  Confirmar quitação de {selectedItems.length} pedido(s)?
                </span>
                <button
                  type="button"
                  disabled={isProcessingBatch}
                  onClick={handleConfirmBatchPay}
                  className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs cursor-pointer disabled:opacity-50"
                >
                  {isProcessingBatch ? 'Processando...' : 'Sim, marcar pago'}
                </button>
                <button
                  type="button"
                  disabled={isProcessingBatch}
                  onClick={() => setConfirmBatchPaid(false)}
                  className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Voltar
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmBatchPaid(true)}
                  className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-md shadow-cyan-500/20"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Marcar Pago (Lote)</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyCollection}
                  className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCollection ? (
                    <Check className="w-3.5 h-3.5 text-cyan-300" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedCollection ? 'Copiado!' : 'Copiar Cobrança'}</span>
                </button>

                {singleClientWhatsAppUrl && (
                  <a
                    href={singleClientWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-emerald-500/20 border border-white/15 hover:border-emerald-400/40 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Cobrar WhatsApp</span>
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  aria-label="Limpar seleção"
                  className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Maturity Buckets */}
      <div className="space-y-3">
        {report.buckets
          .filter((b) => b.count > 0)
          .map((bucket) => {
            const style = BUCKET_STYLE[bucket.key];
            const bucketIds = bucket.items.map((i) => i.order.id);
            const allBucketSelected = bucketIds.every((id) => selectedIds.includes(id));

            return (
              <div
                key={bucket.key}
                className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300"
              >
                <div
                  className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${style.headerBg}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleSelectBucket(bucketIds)}
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                      title={allBucketSelected ? 'Desmarcar grupo' : 'Selecionar todo o grupo'}
                    >
                      {allBucketSelected ? (
                        <CheckSquare className="w-4 h-4 text-cyan-500" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                    <span className={`text-xs font-bold truncate ${style.titleColor}`}>
                      {bucket.label}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] num-tabular shrink-0">
                      · {bucket.count}
                    </span>
                  </div>

                  <div className={`text-xs sm:text-sm font-bold num-tabular shrink-0 ${style.totalColor}`}>
                    {formatCurrency(bucket.totalDebt)}
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-hairline)]">
                  {bucket.items.map((item) => {
                    const isChecked = selectedIds.includes(item.order.id);
                    return (
                      <div
                        key={item.order.id}
                        className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition-colors ${
                          isChecked ? 'bg-cyan-500/8' : 'hover:bg-[var(--bg-card-hover)]'
                        }`}
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => toggleSelectOrder(item.order.id)}
                            className="mt-0.5 sm:mt-0 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                            aria-label={`Selecionar pedido #${item.order.orderNumber}`}
                          >
                            {isChecked ? (
                              <CheckSquare className="w-4 h-4 text-cyan-500" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono text-xs font-bold text-cyan-500 num-tabular">
                                #{item.order.orderNumber}
                              </span>
                              <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                                {item.order.clientShortName ||
                                  item.order.clientName ||
                                  item.order.customerName}
                              </span>
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2 mt-0.5 num-tabular">
                              <span>{item.order.clientCity || item.order.customerCity || '—'}</span>
                              <span>·</span>
                              <span
                                className={
                                  bucket.key === 'overdue'
                                    ? 'text-rose-500 font-semibold'
                                    : bucket.key === 'today'
                                    ? 'text-amber-500 font-semibold'
                                    : 'text-[var(--text-secondary)]'
                                }
                              >
                                {formatDaysLabel(item.daysDelta, bucket.key)}
                                {item.dueDateISO ? ` (${formatDateBR(item.dueDateISO)})` : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 pl-7 sm:pl-0 shrink-0">
                          <div className="text-left sm:text-right num-tabular">
                            <div className="text-sm font-bold text-[var(--text-primary)]">
                              {formatCurrency(item.debt.debtAmount)}
                            </div>
                            {item.debt.paidAmount > 0 && (
                              <div className="text-[10px] text-emerald-500 font-semibold">
                                Pago {formatCurrency(item.debt.paidAmount)} de{' '}
                                {formatCurrency(item.debt.totalAmount)}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenPaymentModal(item.order)}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-gradient-to-r hover:from-cyan-500 hover:to-blue-600 border border-[var(--border-hairline)] hover:border-transparent text-[var(--text-primary)] hover:text-white text-xs font-semibold transition-all cursor-pointer shrink-0"
                          >
                            Dar baixa
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
};
