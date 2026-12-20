import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { X, FileCheck } from 'lucide-react';
import { Order, ReconciliationStatus } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface ReconciliationModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ReconciliationModal: React.FC<ReconciliationModalProps> = ({
  order,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { recordSupplierReconciliation } = useSales();
  const { profile } = useAuth();

  const [invoicedAmount, setInvoicedAmount] = useState<number | ''>('');
  const [divergenceReason, setDivergenceReason] = useState('');
  const [reconciliationStatus, setReconciliationStatus] = useState<ReconciliationStatus>('conferido');
  const [reconciliationDate, setReconciliationDate] = useState('');
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (order) {
      setInvoicedAmount(order.invoicedAmount !== undefined ? order.invoicedAmount : order.totalAmount);
      setDivergenceReason(order.invoicedDivergenceReason || '');
      setReconciliationStatus(order.reconciliationStatus || 'conferido');
      setReconciliationDate(order.reconciliationDate || new Date().toISOString().split('T')[0]);
      setNotes(order.reconciliationNotes || '');
    }
    setErrorMessage('');
  }, [order, isOpen]);

  if (!isOpen || !order) return null;

  const originalTotal = order.totalAmount;
  const currentInvoiced = invoicedAmount !== '' ? Number(invoicedAmount) : originalTotal;
  const diff = Number((currentInvoiced - originalTotal).toFixed(2));
  const hasDivergence = Math.abs(diff) > 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (invoicedAmount === '' || Number(invoicedAmount) < 0) {
      setErrorMessage('Informe um valor faturado válido.');
      return;
    }

    if (hasDivergence && !divergenceReason.trim()) {
      setErrorMessage('Há divergência de valor entre a venda e o faturamento. Informe a justificativa (ex: produto esgotado).');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await recordSupplierReconciliation(order.id, {
        invoicedAmount: Number(invoicedAmount),
        divergenceReason: divergenceReason.trim() || undefined,
        status: hasDivergence && reconciliationStatus === 'conferido' ? 'divergencia' : reconciliationStatus,
        date: reconciliationDate || new Date().toISOString().split('T')[0],
        notes: notes.trim() || undefined,
        responsiblePerson: profile?.displayName || 'Vendedor',
      });

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err?.message || 'Erro ao registrar conferência.');
    }
  };

  const inputClass =
    'w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-colors duration-200';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] rounded-none sm:rounded-[24px] max-w-lg w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] shadow-2xl border-0 sm:border border-[var(--border-hairline)] overflow-hidden flex flex-col transition-colors duration-300"
      >
        {/* Anchor Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 truncate">
              Área C • Prestação de Contas Fornecedor ↔ Representação
            </div>
            <h3 className="text-sm sm:text-base font-extrabold truncate mt-0.5">
              Conferir Pedido #{order.orderNumber} — {order.clientShortName || order.clientName}
            </h3>
          </div>
          <button
            data-plain="true"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info callout */}
        <div className="p-3.5 sm:p-4 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[11px] sm:text-xs text-[var(--text-secondary)] flex items-start gap-2.5 shrink-0">
          <FileCheck className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
          <div>
            Conferência comercial entre os pedidos emitidos pela representação e as notas faturadas pelo{' '}
            <strong className="text-[var(--text-primary)]">
              {order.supplierName && !/global\s*imports/i.test(order.supplierName)
                ? order.supplierName
                : 'Importador'}
            </strong>.
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {errorMessage && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold rounded-2xl">
              {errorMessage}
            </div>
          )}

          {/* Venda Emitida vs Faturada */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-2xl text-xs">
            <div>
              <span className="text-[var(--text-muted)] block text-[11px] font-semibold">
                Valor Emitido (Pedido):
              </span>
              <strong className="text-[var(--text-primary)] text-sm font-black num-tabular block mt-0.5">
                {formatCurrency(originalTotal)}
              </strong>
              <span className="text-[10px] text-[var(--text-muted)] block mt-0.5">
                {order.itemsCount || order.items.length} item(ns) negociado(s)
              </span>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block text-[11px] font-semibold">
                Situação da Conferência:
              </span>
              <span
                className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold mt-1.5 border ${
                  hasDivergence
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                    : 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                }`}
              >
                {hasDivergence ? 'Divergência de Valores' : 'Valores Coincidentes'}
              </span>
            </div>
          </div>

          {/* Valor Faturado */}
          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
              Valor Efetivamente Faturado pelo Fornecedor (R$) *
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] font-bold text-xs">
                R$
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                required
                value={invoicedAmount}
                onChange={(e) => setInvoicedAmount(e.target.value === '' ? '' : parseFloat(e.target.value))}
                className={`${inputClass} pl-10 font-bold num-tabular`}
              />
            </div>
            {hasDivergence && (
              <div className="mt-2 p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-[var(--text-primary)] flex items-center justify-between">
                <span>Diferença apurada:</span>
                <strong className={`num-tabular ${diff < 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                  {diff < 0 ? `- ${formatCurrency(Math.abs(diff))}` : `+ ${formatCurrency(diff)}`}
                </strong>
              </div>
            )}
          </div>

          {/* Justificativa da divergência */}
          {hasDivergence && (
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Motivo / Justificativa da Divergência *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Produto SKU TOALHA01 com estoque indisponível no faturamento..."
                value={divergenceReason}
                onChange={(e) => setDivergenceReason(e.target.value)}
                className={inputClass}
              />
            </div>
          )}

          {/* Status e Data */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Status da Conferência *
              </label>
              <select
                value={reconciliationStatus}
                onChange={(e) => setReconciliationStatus(e.target.value as ReconciliationStatus)}
                className={`${inputClass} font-semibold`}
              >
                <option value="conferido">Conferido e Validado</option>
                <option value="divergencia">Divergência Pendente de Acerto</option>
                <option value="pendente">Pendente de Conferência</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Data da Conferência *
              </label>
              <input
                type="date"
                required
                value={reconciliationDate}
                onChange={(e) => setReconciliationDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
              Notas da Conciliação
            </label>
            <textarea
              rows={2}
              placeholder="Anotações internas sobre nota fiscal do fornecedor, CTE, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-0 border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white shadow-md shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Salvando...' : 'Salvar Conferência'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};
