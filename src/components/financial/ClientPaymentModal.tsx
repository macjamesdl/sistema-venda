import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { X, Clock, Upload } from 'lucide-react';
import { Order, ClientPaymentStatus } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { calculateOrderReceivable } from '../../lib/orderCalculations';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { EASE_OUT_EXPO } from '../../lib/motion';
import { ProtectedReceiptLink } from '../common/ProtectedReceiptLink';

export interface ClientPaymentInitialData {
  amount?: number;
  date?: string;
  status?: ClientPaymentStatus;
  proofUrl?: string;
  notes?: string;
}

interface ClientPaymentModalProps {
  order: Order | null;
  isOpen: boolean;
  initialPaymentData?: ClientPaymentInitialData | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export const ClientPaymentModal: React.FC<ClientPaymentModalProps> = ({
  order,
  isOpen,
  initialPaymentData,
  onClose,
  onSuccess,
}) => {
  const { recordClientPaymentToSupplier, products } = useSales();
  const { profile } = useAuth();

  const [status, setStatus] = useState<ClientPaymentStatus>('a_conferir');
  const [amount, setAmount] = useState<number | ''>('');
  const [paymentDate, setPaymentDate] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [autoReleaseCommission, setAutoReleaseCommission] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const proofFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (order) {
      setStatus(initialPaymentData?.status || order.clientPaymentStatus || 'a_conferir');
      setAmount(
        initialPaymentData?.amount !== undefined && initialPaymentData.amount > 0
          ? initialPaymentData.amount
          : order.supplierReceivedAmount !== undefined && order.supplierReceivedAmount > 0
          ? order.supplierReceivedAmount
          : order.totalAmount
      );
      setPaymentDate(
        initialPaymentData?.date ||
          order.supplierReceivedDate ||
          new Date().toISOString().split('T')[0]
      );
      setProofUrl(initialPaymentData?.proofUrl || order.proofDocumentUrl || '');
      setNotes(initialPaymentData?.notes || order.clientPaymentNotes || '');
      setAutoReleaseCommission(true);
    }
    setErrorMessage('');
  }, [order, isOpen, initialPaymentData]);

  if (!isOpen || !order) return null;

  const calc = calculateOrderReceivable(order, products);
  const numericAmount = amount === '' ? 0 : Number(amount);
  const remainingAmount = Math.max(0, Number((order.totalAmount - numericAmount).toFixed(2)));
  const targetLiberatedPreview =
    status === 'pago_ao_fornecedor'
      ? calc.receivableExpected
      : status === 'pagamento_parcial' && numericAmount > 0 && calc.saleAmount > 0
      ? Number((calc.receivableExpected * Math.min(1, numericAmount / calc.saleAmount)).toFixed(2))
      : 0;
  const deltaLiberatedPreview = Math.max(
    0,
    Number((targetLiberatedPreview - calc.receivedAmount).toFixed(2))
  );

  const handleStatusSelectChange = (nextStatus: ClientPaymentStatus) => {
    setStatus(nextStatus);
    setErrorMessage('');
    if (
      nextStatus === 'pagamento_parcial' &&
      Number(amount) === order.totalAmount &&
      (!order.supplierReceivedAmount || order.supplierReceivedAmount <= 0)
    ) {
      setAmount('');
    } else if (nextStatus === 'pago_ao_fornecedor' && (amount === '' || Number(amount) <= 0)) {
      setAmount(order.totalAmount);
    }
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !order) return;
    setIsUploadingProof(true);
    setErrorMessage('');
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        itemId: order.orderNumber || order.id,
        preset: 'receipt',
      });
      setProofUrl(uploaded.url);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Não foi possível anexar o comprovante.');
    } finally {
      setIsUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount === '' || Number(amount) < 0) {
      setErrorMessage('Informe um valor válido.');
      return;
    }
    if (status === 'pagamento_parcial' && Number(amount) <= 0) {
      setErrorMessage('Para Pagamento Parcial, informe o valor já pago pelo cliente (maior que R$ 0,00).');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await recordClientPaymentToSupplier(order.id, {
        amount: Number(amount),
        date: paymentDate || new Date().toISOString().split('T')[0],
        status,
        proofUrl: proofUrl.trim() || undefined,
        notes: notes.trim() || undefined,
        responsiblePerson: profile?.displayName || 'Vendedor',
        autoReleaseCommission,
      });

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err?.message || 'Erro ao registrar pagamento do cliente.');
    }
  };

  const inputClass =
    'bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none transition-colors duration-300';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-none sm:rounded-[24px] max-w-lg w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] shadow-2xl border-0 sm:border border-[var(--border-hairline)] overflow-hidden flex flex-col transition-colors duration-300"
      >
        {/* Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300 truncate">
              Área A · Recebimento do Cliente pelo Fornecedor
            </div>
            <h3 className="text-sm sm:text-base font-bold truncate mt-0.5">
              Pedido #{order.orderNumber} — {order.clientShortName || order.clientName}
            </h3>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informational Callout */}
        <div className="p-3.5 sm:px-6 bg-cyan-500/8 border-b border-[var(--border-hairline)] text-[11px] sm:text-xs text-[var(--text-secondary)] flex items-start gap-2.5 shrink-0">
          <Clock className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
          <div>
            <strong className="text-[var(--text-primary)]">Regra de Negócio:</strong> O pagamento do cliente fica vinculado diretamente ao Pedido na <strong className="text-[var(--text-primary)]">Área A</strong> (nunca entra como despesa). Quando marcado como <strong className="text-[var(--text-primary)]">Pago ao Fornecedor</strong>, sua comissão (<strong className="text-[var(--text-primary)]">Venda - Custo</strong>) é liberada automaticamente para o <strong className="text-[var(--text-primary)]">Resultado Líquido</strong>.
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
          {errorMessage && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs rounded-2xl">
              {errorMessage}
            </div>
          )}

          {/* Dados da Venda */}
          <div className="grid grid-cols-2 gap-3 p-3.5 bg-[var(--bg-subtle)] rounded-2xl border border-[var(--border-hairline)] text-xs">
            <div>
              <span className="text-[var(--text-muted)] block text-[11px]">Valor Total da Venda:</span>
              <strong className="text-[var(--text-primary)] text-sm font-bold num-tabular">
                {formatCurrency(order.totalAmount)}
              </strong>
            </div>
            <div>
              <span className="text-[var(--text-muted)] block text-[11px]">Forma de Pagamento:</span>
              <span className="text-[var(--text-primary)] font-semibold">
                {order.paymentMethod || 'A combinar'}
              </span>
            </div>
          </div>

          {/* Status do Pagamento */}
          <div>
            <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
              Situação de Pagamento pelo Cliente *
            </label>
            <select
              value={status}
              onChange={(e) => handleStatusSelectChange(e.target.value as ClientPaymentStatus)}
              className={`${inputClass} font-semibold`}
            >
              <option value="a_conferir">A Conferir (Aguardando conferência com fornecedor)</option>
              <option value="aguardando_pagamento">Aguardando Pagamento (Fatura em aberto no prazo)</option>
              <option value="pagamento_parcial">Pagamento Parcial (Parte quitada pelo cliente)</option>
              <option value="pago_ao_fornecedor">Pago ao Fornecedor (Fatura integralmente quitada)</option>
              <option value="em_atraso">Em Atraso (Vencimento expirado sem pagamento)</option>
            </select>
          </div>

          {/* Valor Confirmado & Data */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                {status === 'pagamento_parcial'
                  ? 'Valor Parcial Já Pago (R$) *'
                  : 'Valor Recebido pelo Fornecedor (R$) *'}
              </label>
              <div className="relative">
                <span className="text-[var(--text-muted)] text-xs font-bold absolute left-3 top-1/2 -translate-y-1/2">
                  R$
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  required
                  placeholder={status === 'pagamento_parcial' ? 'Ex: 1500.00' : '0.00'}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))}
                  className={`${inputClass} pl-9 font-bold num-tabular`}
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                Data do Recebimento / Confirmação *
              </label>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Comparativo Pagamento Parcial / Saldo Restante */}
          {status === 'pagamento_parcial' && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-500">
                Comparativo para Relatório e PDF do Cliente
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="bg-[var(--bg-card)] rounded-xl p-2 border border-[var(--border-hairline)]">
                  <span className="text-[10px] text-[var(--text-muted)] block">Total do Pedido</span>
                  <strong className="text-[var(--text-primary)] font-bold num-tabular">
                    {formatCurrency(order.totalAmount)}
                  </strong>
                </div>
                <div className="bg-[var(--bg-card)] rounded-xl p-2 border border-emerald-500/25">
                  <span className="text-[10px] text-emerald-500 block">(-) Parcial Pago</span>
                  <strong className="text-emerald-500 font-bold num-tabular">
                    {formatCurrency(numericAmount)}
                  </strong>
                </div>
                <div className="bg-[var(--bg-card)] rounded-xl p-2 border border-amber-500/35">
                  <span className="text-[10px] text-amber-500 font-semibold block">(=) Falta Pagar</span>
                  <strong className="text-amber-500 font-bold num-tabular">
                    {formatCurrency(remainingAmount)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Referência / Anexo do Comprovante */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)] block">
              Comprovante ou Referência da Duplicata
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="Ex: Depósito Doc #88412, ou anexe foto/PDF ao lado..."
                value={proofUrl.startsWith('data:') ? 'Comprovante anexado (cache local)' : proofUrl}
                onChange={(e) => setProofUrl(e.target.value)}
                disabled={proofUrl.startsWith('data:')}
                className={`${inputClass} flex-1`}
              />
              <input
                ref={proofFileInputRef}
                type="file"
                accept="image/*,application/pdf"
                onChange={handleProofUpload}
                disabled={isUploadingProof}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingProof}
                onClick={() => proofFileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 text-cyan-500" />
                <span>{isUploadingProof ? 'Enviando...' : 'Anexar Comprovante'}</span>
              </button>
            </div>
            {/^(?:https?:\/\/|\/api\/media\/)/i.test(proofUrl) && (
              <div className="pt-0.5">
                <ProtectedReceiptLink
                  url={proofUrl}
                  label="Abrir comprovante anexado"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-500 hover:underline cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Observações */}
          <div>
            <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
              Observações Adicionais
            </label>
            <textarea
              rows={2}
              placeholder="Informações adicionais do acerto com o fornecedor..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClass}
            />
          </div>

          {/* Liberação Automática de Comissão */}
          {(status === 'pago_ao_fornecedor' || status === 'pagamento_parcial') && (
            <div className="p-3.5 rounded-2xl bg-cyan-500/8 border border-cyan-500/25 space-y-1.5">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoReleaseCommission}
                  onChange={(e) => setAutoReleaseCommission(e.target.checked)}
                  className="mt-0.5 rounded accent-cyan-500"
                />
                <div className="text-xs">
                  <span className="font-bold text-[var(--text-primary)] block">
                    Liberar comissão deste pedido no Resultado Líquido
                  </span>
                  {!calc.hasCostConfigured ? (
                    <span className="text-[11px] text-amber-500 block mt-0.5">
                      Custo ainda não configurado na Área B — informe o custo do pedido para calcular a comissão automaticamente.
                    </span>
                  ) : deltaLiberatedPreview > 0 ? (
                    <span className="text-[11px] text-[var(--text-secondary)] block mt-0.5 num-tabular">
                      Será creditado <strong className="text-emerald-500">+{formatCurrency(deltaLiberatedPreview)}</strong> em{' '}
                      <strong className="text-[var(--text-primary)]">Valores Recebidos</strong> (comissão total do pedido: {formatCurrency(calc.receivableExpected)}).
                    </span>
                  ) : (
                    <span className="text-[11px] text-cyan-500 block mt-0.5 num-tabular">
                      A comissão de {formatCurrency(calc.receivedAmount)} deste pedido já está liberada no caixa.
                    </span>
                  )}
                </div>
              </label>
            </div>
          )}

          {/* Footer buttons */}
          <div className="pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-0 border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Salvando...' : 'Salvar Situação de Pagamento'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
