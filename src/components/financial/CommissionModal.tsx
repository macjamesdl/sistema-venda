import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { X, DollarSign, Percent, Calculator, Sparkles, AlertTriangle, Upload } from 'lucide-react';
import { Order, CommissionType } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { calculateOrderReceivable, getCatalogCostForProduct } from '../../lib/orderCalculations';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { ProtectedReceiptLink } from '../common/ProtectedReceiptLink';
import { EASE_OUT_EXPO, PILL_SPRING } from '../../lib/motion';

export interface CommissionReceiptInitialData {
  amount?: number;
  date?: string;
  method?: string;
  notes?: string;
  proofUrl?: string;
}

interface CommissionModalProps {
  order: Order | null;
  isOpen: boolean;
  initialMode?: 'configure' | 'receive';
  initialReceiptData?: CommissionReceiptInitialData | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export const CommissionModal: React.FC<CommissionModalProps> = ({
  order,
  isOpen,
  initialMode = 'configure',
  initialReceiptData,
  onClose,
  onSuccess,
}) => {
  const { configureOrderCommission, recordCommissionPayment, products } = useSales();
  const { profile } = useAuth();

  const [activeTab, setActiveTab] = useState<'configure' | 'receive'>(initialMode);

  // Configuration fields
  const [commissionType, setCommissionType] = useState<CommissionType>('margin');
  const [totalCostInput, setTotalCostInput] = useState<number | ''>('');
  const [rate, setRate] = useState<number | ''>('');
  const [fixedValue, setFixedValue] = useState<number | ''>('');
  const [commissionDueDate, setCommissionDueDate] = useState('');

  // Payment receipt fields
  const [paymentAmount, setPaymentAmount] = useState<number | ''>('');
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('PIX');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const proofFileInputRef = useRef<HTMLInputElement | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setActiveTab(initialMode);
  }, [initialMode, isOpen]);

  useEffect(() => {
    if (order) {
      setCommissionType(order.commissionType || 'margin');
      const calc = calculateOrderReceivable(order, products);
      setTotalCostInput(calc.hasCostConfigured && order.commissionType !== 'percentage' && order.commissionType !== 'fixed' ? calc.costAmount : (order.totalCost && order.totalCost > 0 ? order.totalCost : ''));
      setRate(order.commissionRate !== undefined ? order.commissionRate : '');
      setFixedValue(order.commissionFixedValue !== undefined ? order.commissionFixedValue : '');
      setCommissionDueDate(order.commissionDueDate || order.paymentDueDate || new Date().toISOString().split('T')[0]);

      const pending = calc.receivablePending;
      setPaymentAmount(
        initialReceiptData?.amount !== undefined && initialReceiptData.amount > 0
          ? initialReceiptData.amount
          : pending > 0
          ? pending
          : ''
      );
      setPaymentDate(initialReceiptData?.date || new Date().toISOString().split('T')[0]);
      setPaymentMethod(initialReceiptData?.method || 'PIX');
      setPaymentNotes(initialReceiptData?.notes || '');
      setPaymentProofUrl(initialReceiptData?.proofUrl || '');
    }
    setErrorMessage('');
  }, [order, isOpen, products, initialReceiptData]);

  if (!isOpen || !order) return null;

  const calc = calculateOrderReceivable(order, products);
  const baseOrderValue = order.invoicedAmount !== undefined && order.invoicedAmount > 0
    ? order.invoicedAmount
    : order.totalAmount;

  const numericCost = totalCostInput !== '' ? Number(totalCostInput) : 0;
  const calculatedExpected =
    commissionType === 'margin'
      ? numericCost > 0
        ? Math.max(0, Number((baseOrderValue - numericCost).toFixed(2)))
        : 0
      : commissionType === 'percentage'
      ? Number(((baseOrderValue * (Number(rate) || 0)) / 100).toFixed(2))
      : Number((Number(fixedValue) || 0).toFixed(2));

  const handleSuggestCatalogCost = () => {
    let sum = 0;
    (order.items || []).forEach((it) => {
      const unitCost = it.costPrice && it.costPrice > 0
        ? it.costPrice
        : getCatalogCostForProduct(it.code, it.name, it.productId, products, it.unit || 'duzia', it.packQuantity);
      if (unitCost && unitCost > 0) {
        sum += unitCost * (Number(it.quantity) || 1);
      }
    });
    if (sum > 0) {
      setTotalCostInput(Number(sum.toFixed(2)));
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
      setPaymentProofUrl(uploaded.url);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Não foi possível anexar o comprovante.');
    } finally {
      setIsUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleConfigureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (commissionType === 'percentage') {
      if (rate === '' || Number(rate) <= 0) {
        setErrorMessage('Informe um percentual de comissão válido maior que 0%.');
        return;
      }
    } else if (commissionType === 'fixed') {
      if (fixedValue === '' || Number(fixedValue) <= 0) {
        setErrorMessage('Informe um valor fixo de comissão maior que R$ 0,00.');
        return;
      }
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await configureOrderCommission(order.id, {
        type: commissionType,
        totalCost: commissionType === 'margin' ? (numericCost > 0 ? numericCost : 0) : undefined,
        rate: commissionType === 'percentage' ? Number(rate) : undefined,
        fixedValue: commissionType === 'fixed' ? Number(fixedValue) : undefined,
        dueDate: commissionDueDate || undefined,
      });

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err?.message || 'Erro ao configurar regra de recebimento.');
    }
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paymentAmount === '' || Number(paymentAmount) <= 0) {
      setErrorMessage('Informe um valor recebido maior que zero.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      await recordCommissionPayment(order.id, {
        amount: Number(paymentAmount),
        date: paymentDate || new Date().toISOString().split('T')[0],
        method: paymentMethod || 'PIX',
        notes: paymentNotes.trim() || undefined,
        proofUrl: paymentProofUrl.trim() || undefined,
        responsiblePerson: profile?.displayName || 'Vendedor',
      });

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err?.message || 'Erro ao registrar repasse.');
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
              Área B • Valor a Receber (Venda - Custo)
            </div>
            <h3 className="text-sm sm:text-base font-extrabold truncate mt-0.5">
              Pedido #{order.orderNumber} — {order.clientShortName || order.clientName}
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

        {/* Animated Tab Switcher */}
        <div className="flex border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1.5 gap-1 shrink-0">
          {[
            { id: 'configure' as const, label: '1. Custo & Regra' },
            { id: 'receive' as const, label: '2. Registrar Repasse' },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex-1 py-2 px-3 text-[11px] sm:text-xs font-bold rounded-full transition-colors cursor-pointer ${
                  isActive
                    ? 'text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="commission-modal-tab-pill"
                    transition={PILL_SPRING}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-sm"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Resumo da Venda */}
        <div className="p-3 sm:p-4 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] grid grid-cols-3 gap-2 text-[11px] sm:text-xs shrink-0">
          <div className="min-w-0 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-2xl px-2.5 py-2">
            <span className="text-[9px] sm:text-[10px] text-[var(--text-muted)] block uppercase font-bold truncate">
              Valor da Venda
            </span>
            <strong className="text-[var(--text-primary)] font-black num-tabular block mt-0.5">
              {formatCurrency(baseOrderValue)}
            </strong>
          </div>
          <div className="min-w-0 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-2xl px-2.5 py-2">
            <span className="text-[9px] sm:text-[10px] text-[var(--text-muted)] block uppercase font-bold truncate">
              A Receber
            </span>
            <strong className="text-amber-500 font-black num-tabular block mt-0.5">
              {calc.hasCostConfigured ? formatCurrency(calc.receivableExpected) : 'A configurar'}
            </strong>
          </div>
          <div className="min-w-0 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-2xl px-2.5 py-2">
            <span className="text-[9px] sm:text-[10px] text-[var(--text-muted)] block uppercase font-bold truncate">
              Já Recebido
            </span>
            <strong className="text-emerald-500 font-black num-tabular block mt-0.5">
              {formatCurrency(calc.receivedAmount)}
            </strong>
          </div>
        </div>

        {/* Form Body */}
        {activeTab === 'configure' ? (
          <form onSubmit={handleConfigureSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
            {errorMessage && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold rounded-2xl">
                {errorMessage}
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Modalidade de Cálculo da Representação *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { id: 'margin' as const, label: 'Venda - Custo', icon: Calculator },
                  { id: 'percentage' as const, label: 'Porcentagem', icon: Percent },
                  { id: 'fixed' as const, label: 'Valor Fixo', icon: DollarSign },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = commissionType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCommissionType(opt.id)}
                      className={`py-2.5 px-3 rounded-full text-[11px] font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        active
                          ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-500 shadow-xs'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {commissionType === 'margin' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">
                    Valor de Custo Total do Pedido (R$)
                  </label>
                  <button
                    type="button"
                    onClick={handleSuggestCatalogCost}
                    className="text-[11px] font-bold text-cyan-500 hover:text-cyan-400 flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Calcular pelo Catálogo</span>
                  </button>
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] font-bold text-xs">
                    R$
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="Deixe vazio se ainda não conferido"
                    value={totalCostInput}
                    onChange={(e) => setTotalCostInput(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className={`${inputClass} pl-10 font-bold num-tabular`}
                  />
                </div>

                {numericCost > 0 ? (
                  <div className="p-3.5 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl text-xs space-y-1">
                    <div className="flex justify-between text-[var(--text-primary)]">
                      <span>
                        Venda (<span className="num-tabular">{formatCurrency(baseOrderValue)}</span>) - Custo (
                        <span className="num-tabular">{formatCurrency(numericCost)}</span>):
                      </span>
                      <strong className="font-black text-cyan-500 num-tabular">
                        {formatCurrency(calculatedExpected)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-[var(--text-secondary)] text-[11px]">
                      <span>
                        Saldo restante após recebidos (
                        <span className="num-tabular">{formatCurrency(calc.receivedAmount)}</span>):
                      </span>
                      <strong className="num-tabular text-[var(--text-primary)]">
                        {formatCurrency(Math.max(0, calculatedExpected - calc.receivedAmount))}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-[11px] text-amber-500 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="text-[var(--text-secondary)]">
                      <strong className="text-amber-500">Regra de Segurança:</strong> Sem Valor de Custo informado, este pedido permanecerá como <strong>"Custo não informado / A configurar"</strong> com Valor a Receber = <strong className="num-tabular">R$ 0,00</strong>.
                    </span>
                  </div>
                )}
              </div>
            ) : commissionType === 'percentage' ? (
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                  Percentual de Comissão sobre a Venda (%) *
                </label>
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0.1"
                    max="100"
                    required
                    placeholder="Ex: 5"
                    value={rate}
                    onChange={(e) => setRate(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className={`${inputClass} pr-8 font-bold num-tabular`}
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] font-bold text-xs">
                    %
                  </span>
                </div>
                <div className="mt-1.5 text-[11px] text-cyan-500 font-semibold num-tabular">
                  Cálculo automático: {rate ? `${rate}% de ${formatCurrency(baseOrderValue)} = ` : ''}
                  <strong>{formatCurrency(calculatedExpected)}</strong>
                </div>
              </div>
            ) : (
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                  Valor Fixo da Negociação (R$) *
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
                    placeholder="0.00"
                    value={fixedValue}
                    onChange={(e) => setFixedValue(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className={`${inputClass} pl-10 font-bold num-tabular`}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Data Prevista para Repasse / Recebimento
              </label>
              <input
                type="date"
                value={commissionDueDate}
                onChange={(e) => setCommissionDueDate(e.target.value)}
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
                {isSubmitting ? 'Salvando...' : 'Salvar Configuração'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleReceiveSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
            {errorMessage && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold rounded-2xl">
                {errorMessage}
              </div>
            )}

            {/* Saldo Pendente */}
            <div className="p-3.5 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl flex items-center justify-between text-xs">
              <span className="text-[var(--text-primary)] font-semibold">Saldo Pendente a Receber:</span>
              <strong className="text-cyan-500 font-black text-sm num-tabular">
                {formatCurrency(calc.receivablePending)}
              </strong>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                  Valor Recebido (R$) *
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
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className={`${inputClass} pl-10 font-bold num-tabular`}
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                  Data do Repasse *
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

            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Forma de Repasse / Meio de Pagamento *
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className={`${inputClass} font-semibold`}
              >
                <option value="PIX">PIX</option>
                <option value="TED / Transferência Bancária">TED / Transferência Bancária</option>
                <option value="Depósito em Conta">Depósito em Conta</option>
                <option value="Cheque Fornecedor">Cheque Fornecedor</option>
                <option value="Dinheiro">Dinheiro</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Observações do Recebimento
              </label>
              <input
                type="text"
                placeholder="Ex: Chave PIX da empresa, número da transação bancária..."
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--text-secondary)] block">
                Comprovante do Repasse (Opcional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Referência do PIX/TED ou anexe foto/PDF ao lado..."
                  value={paymentProofUrl.startsWith('data:') ? 'Comprovante anexado' : paymentProofUrl}
                  onChange={(e) => setPaymentProofUrl(e.target.value)}
                  disabled={paymentProofUrl.startsWith('data:')}
                  className={`flex-1 ${inputClass}`}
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
                  className="px-3.5 py-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-500" />
                  <span>{isUploadingProof ? 'Enviando...' : 'Anexar'}</span>
                </button>
              </div>
              {/^(?:https?:\/\/|\/api\/media\/)/i.test(paymentProofUrl) && (
                <div className="pt-0.5 flex items-center justify-between gap-2">
                  <ProtectedReceiptLink
                    url={paymentProofUrl}
                    label="Abrir comprovante anexado"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-500 hover:underline cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => setPaymentProofUrl('')}
                    className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              )}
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
                {isSubmitting ? 'Salvando...' : 'Confirmar Recebimento'}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
};

