import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  TrendingDown,
  Fuel,
  Utensils,
  Navigation,
  Hotel,
  Car,
  Phone,
  Receipt,
  Truck,
  AlertCircle,
  Upload,
  Trash2,
} from 'lucide-react';
import { FinancialMovement } from '../../types';
import { useSales } from '../../context/SalesContext';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { formatCurrency } from '../../lib/formatters';
import { EASE_OUT_EXPO } from '../../lib/motion';
import { ProtectedReceiptLink } from '../common/ProtectedReceiptLink';

export interface ExpenseInitialData {
  category?: string;
  description?: string;
  amount?: number;
  date?: string;
  paymentMethod?: string;
  proofUrl?: string;
  orderId?: string;
  notes?: string;
}

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialData?: ExpenseInitialData | null;
  editingMovement?: FinancialMovement | null;
}

const KNOWN_PAYMENT_METHODS = [
  'Cartão de Débito / PIX',
  'Dinheiro',
  'Cartão de Crédito Corporativo',
  'Vale / Faturado Posto',
  'Dinheiro/PIX',
];

const EXPENSE_CATEGORIES = [
  { label: 'Combustível', icon: Fuel },
  { label: 'Alimentação / Refeição', icon: Utensils },
  { label: 'Pedágio', icon: Navigation },
  { label: 'Frete / Envio', icon: Truck },
  { label: 'Hospedagem / Viagem', icon: Hotel },
  { label: 'Manutenção Veicular', icon: Car },
  { label: 'Telefonia / Dados', icon: Phone },
  { label: 'Outras despesas', icon: Receipt },
];

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialData,
  editingMovement,
}) => {
  const { addExpense, updateExpense, orders } = useSales();

  const [category, setCategory] = useState('Combustível');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState('Cartão de Débito / PIX');
  const [linkedOrderId, setLinkedOrderId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingProof, setIsUploadingProof] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const proofInputRef = useRef<HTMLInputElement | null>(null);

  const activeOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled' && o.orderStatus !== 'cancelado')
        .sort((a, b) => {
          const numA = parseInt((a.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
          const numB = parseInt((b.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
          if (numB !== numA) return numB - numA;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        }),
    [orders]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (editingMovement) {
      setCategory(editingMovement.category || 'Combustível');
      setDescription(editingMovement.description || '');
      setAmount(editingMovement.amount > 0 ? Number(editingMovement.amount) : '');
      setDate(editingMovement.date || new Date().toISOString().split('T')[0]);
      setPaymentMethod(
        editingMovement.paymentMethod && KNOWN_PAYMENT_METHODS.includes(editingMovement.paymentMethod)
          ? editingMovement.paymentMethod === 'Dinheiro/PIX'
            ? 'Cartão de Débito / PIX'
            : editingMovement.paymentMethod
          : 'Cartão de Débito / PIX'
      );
      setLinkedOrderId(editingMovement.orderId || '');
      setProofUrl(editingMovement.proofUrl || '');
      setNotes(editingMovement.notes || '');
    } else if (initialData) {
      setCategory(initialData.category || 'Combustível');
      setDescription(initialData.description || '');
      setAmount(
        initialData.amount !== undefined && initialData.amount > 0
          ? Number(initialData.amount)
          : ''
      );
      setDate(initialData.date || new Date().toISOString().split('T')[0]);
      setPaymentMethod(
        initialData.paymentMethod && KNOWN_PAYMENT_METHODS.includes(initialData.paymentMethod)
          ? initialData.paymentMethod === 'Dinheiro/PIX'
            ? 'Cartão de Débito / PIX'
            : initialData.paymentMethod
          : 'Cartão de Débito / PIX'
      );
      setLinkedOrderId(initialData.orderId || '');
      setProofUrl(initialData.proofUrl || '');
      setNotes(initialData.notes || '');
    } else {
      setCategory('Combustível');
      setDescription('');
      setAmount('');
      setDate(new Date().toISOString().split('T')[0]);
      setPaymentMethod('Cartão de Débito / PIX');
      setLinkedOrderId('');
      setProofUrl('');
      setNotes('');
    }
    setErrorMessage('');
  }, [initialData, editingMovement, isOpen]);

  if (!isOpen) return null;

  const isEditing = Boolean(editingMovement);

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingProof(true);
    setErrorMessage('');
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        itemId: editingMovement?.id || `desp_${Date.now()}`,
        preset: 'receipt',
      });
      setProofUrl(uploaded.url);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Não foi possível anexar o comprovante da despesa.');
    } finally {
      setIsUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setErrorMessage('Informe uma descrição da despesa de campo.');
      return;
    }
    if (amount === '' || Number(amount) <= 0) {
      setErrorMessage('Informe um valor de despesa válido maior que zero.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    const linkedOrder = linkedOrderId
      ? activeOrders.find((o) => o.id === linkedOrderId)
      : undefined;

    const payload = {
      description: description.trim(),
      category,
      amount: Number(amount),
      date: date || new Date().toISOString().split('T')[0],
      paymentMethod,
      proofUrl: proofUrl.trim() || undefined,
      notes: notes.trim() || undefined,
      orderId: linkedOrder?.id,
      orderNumber: linkedOrder?.orderNumber,
      clientId: linkedOrder?.clientId,
      clientName: linkedOrder ? linkedOrder.clientShortName || linkedOrder.clientName : undefined,
    };

    try {
      if (editingMovement) {
        await updateExpense(editingMovement.id, payload);
      } else {
        await addExpense(payload);
      }

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMessage(err?.message || 'Erro ao salvar despesa.');
    }
  };

  const inputClass =
    'bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none transition-colors duration-300';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 overflow-y-auto">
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
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-rose-500/20 text-rose-400 border border-rose-400/30 flex items-center justify-center shrink-0">
              <TrendingDown className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-rose-300 truncate">
                Área D · Custos Operacionais da Representação
              </div>
              <h3 className="text-sm sm:text-base font-bold truncate">
                {isEditing ? 'Editar Despesa de Rota / Campo' : 'Nova Despesa de Rota / Campo'}
              </h3>
            </div>
          </div>
          <button
            data-plain="true"
            type="button"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Informative Notice */}
        <div className="p-3 sm:px-6 bg-rose-500/8 border-b border-[var(--border-hairline)] text-[11px] sm:text-xs text-[var(--text-secondary)] shrink-0">
          <strong className="text-rose-500">Atenção:</strong> As despesas operacionais da Seu Fornecedor são deduzidas{' '}
          <strong className="text-[var(--text-primary)]">exclusivamente das comissões recebidas</strong> para apuração do lucro líquido real da representação comercial.
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
            {errorMessage && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs rounded-2xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Categoria */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Categoria da Despesa *
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {EXPENSE_CATEGORIES.map((c) => {
                  const Icon = c.icon;
                  const isSelected = category === c.label;
                  return (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => setCategory(c.label)}
                      className={`p-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-cyan-500/12 border-cyan-500/40 text-cyan-500'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-cyan-500' : 'text-[var(--text-muted)]'}`} />
                      <span className="truncate">{c.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Descrição */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                Descrição do Gasto *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Abastecimento Posto BR na BR-232 rota Caruaru-Toritama"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            </div>

            {/* Valor e Data */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Valor da Despesa (R$) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] font-bold text-xs">
                    R$
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))}
                    className={`${inputClass} pl-9 font-bold num-tabular`}
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Data do Gasto *
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Forma de Pagamento & Pedido Vinculado */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Forma de Pagamento
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className={`${inputClass} font-semibold`}
                >
                  <option value="Cartão de Débito / PIX">Cartão de Débito / PIX</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Cartão de Crédito Corporativo">Cartão de Crédito Corporativo</option>
                  <option value="Vale / Faturado Posto">Vale / Faturado Posto</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Vincular a Pedido (Opcional)
                </label>
                <select
                  value={linkedOrderId}
                  onChange={(e) => setLinkedOrderId(e.target.value)}
                  className={`${inputClass} font-semibold`}
                >
                  <option value="">Sem vínculo (Despesa geral)</option>
                  {activeOrders.slice(0, 60).map((o) => (
                    <option key={o.id} value={o.id}>
                      #{o.orderNumber} — {o.clientShortName || o.clientName} ({formatCurrency(o.totalAmount)})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Anexo de Comprovante */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[var(--text-secondary)] block">
                Comprovante / Cupom Fiscal (Foto ou PDF)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  placeholder="Referência do cupom ou anexe a foto/PDF ao lado..."
                  value={proofUrl.startsWith('/api/media/') ? 'Comprovante anexado com segurança' : proofUrl}
                  onChange={(e) => setProofUrl(e.target.value)}
                  disabled={proofUrl.startsWith('/api/media/')}
                  className={`${inputClass} flex-1`}
                />
                <input
                  ref={proofInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleProofUpload}
                  disabled={isUploadingProof}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingProof}
                  onClick={() => proofInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-500" />
                  <span>{isUploadingProof ? 'Enviando...' : 'Anexar'}</span>
                </button>
              </div>
              {proofUrl && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {/^(?:https?:\/\/|\/api\/media\/)/i.test(proofUrl) ? (
                    <ProtectedReceiptLink
                      url={proofUrl}
                      label="Abrir comprovante anexado"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-500 hover:underline cursor-pointer"
                    />
                  ) : (
                    <span className="text-[11px] text-[var(--text-muted)] truncate">{proofUrl}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setProofUrl('')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500 hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover</span>
                  </button>
                </div>
              )}
            </div>

            {/* Observações */}
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                Observações Adicionais
              </label>
              <input
                type="text"
                placeholder="Ex: Cupom Fiscal nº 049102, Km 142.300..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploadingProof}
              className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting
                ? 'Salvando...'
                : isEditing
                ? 'Salvar Alterações'
                : 'Registrar Despesa'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
