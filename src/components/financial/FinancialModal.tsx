import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { X, CircleDollarSign, AlertCircle } from 'lucide-react';
import { FinancialEntry, FinancialType, FinancialStatus } from '../../types';
import { useSales } from '../../context/SalesContext';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface FinancialModalProps {
  isOpen: boolean;
  entry?: FinancialEntry | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export const FinancialModal: React.FC<FinancialModalProps> = ({
  isOpen,
  entry,
  onClose,
  onSuccess,
}) => {
  const { addFinancialEntry, updateFinancialEntry } = useSales();

  const [type, setType] = useState<FinancialType>('commission');
  const [category, setCategory] = useState('Comissão de Venda');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentDate, setPaymentDate] = useState('');
  const [status, setStatus] = useState<FinancialStatus>('pending');
  const [customerName, setCustomerName] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (entry) {
      setType(entry.type);
      setCategory(entry.category || 'Geral');
      setDescription(entry.description || '');
      setAmount(entry.amount || '');
      setDueDate(entry.dueDate || new Date().toISOString().split('T')[0]);
      setPaymentDate(entry.paymentDate || '');
      setStatus(entry.status || 'pending');
      setCustomerName(entry.customerName || '');
      setNotes(entry.notes || '');
    } else {
      setType('commission');
      setCategory('Comissão de Venda');
      setDescription('');
      setAmount('');
      setDueDate(new Date().toISOString().split('T')[0]);
      setPaymentDate('');
      setStatus('pending');
      setCustomerName('');
      setNotes('');
    }
    setErrorMsg('');
  }, [entry, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      setErrorMsg('Informe uma descrição para o lançamento.');
      return;
    }
    if (amount === '' || Number(amount) <= 0) {
      setErrorMsg('Informe um valor válido maior que zero.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const data = {
        type,
        category: category.trim() || 'Geral',
        description: description.trim(),
        amount: Number(amount),
        dueDate,
        paymentDate: paymentDate || undefined,
        status,
        customerName: customerName.trim() || undefined,
        notes: notes.trim() || undefined,
      };

      if (entry) {
        await updateFinancialEntry(entry.id, data);
      } else {
        await addFinancialEntry(data);
      }

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(err?.message || 'Erro ao salvar lançamento.');
    }
  };

  const expenseCategories = [
    'Combustível',
    'Alimentação / Refeição',
    'Pedágio',
    'Hospedagem / Viagem',
    'Manutenção do Veículo',
    'Telefonia / Internet',
    'Outros Gastos de Campo',
  ];

  const commissionCategories = [
    'Comissão de Venda',
    'Bônus / Premiação de Meta',
    'Adiantamento de Comissão',
    'Reembolso de Despesas',
    'Outras Receitas',
  ];

  const inputClass =
    'w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-colors duration-200';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] rounded-[24px] max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300"
      >
        {/* Anchor Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 flex items-center justify-center font-bold shrink-0">
              <CircleDollarSign className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                {entry ? 'Editar Lançamento' : 'Novo Lançamento Financeiro'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                Controle de comissões e despesas de rota externa
              </p>
            </div>
          </div>
          <button
            data-plain="true"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
            {errorMsg && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-semibold rounded-2xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Tipo de Lançamento */}
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Tipo de Movimentação *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setType('commission');
                    setCategory('Comissão de Venda');
                  }}
                  className={`py-2.5 px-3 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    type === 'commission'
                      ? 'bg-cyan-500/15 border-cyan-500/50 text-cyan-500 shadow-xs'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]'
                  }`}
                >
                  Comissão / Receita
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setType('expense');
                    setCategory('Combustível');
                  }}
                  className={`py-2.5 px-3 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    type === 'expense'
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-500 shadow-xs'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)]'
                  }`}
                >
                  Despesa de Campo
                </button>
              </div>
            </div>

            {/* Categoria */}
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {(type === 'commission' ? commissionCategories : expenseCategories).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Descrição */}
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Descrição do Lançamento *
              </label>
              <input
                type="text"
                required
                placeholder={
                  type === 'commission'
                    ? 'Ex: Comissão Pedido #PED-2026-005'
                    : 'Ex: Abastecimento Posto Rodovia SP-330'
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            </div>

            {/* Valor e Data */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                  Valor (R$) *
                </label>
                <div className="relative">
                  <span className="text-[11px] text-[var(--text-muted)] font-bold absolute left-3.5 top-1/2 -translate-y-1/2">
                    R$
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) =>
                      setAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    className={`${inputClass} pl-10 font-bold num-tabular`}
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                  Data Prevista / Vencimento *
                </label>
                <input
                  type="date"
                  required
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Status */}
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Situação
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as FinancialStatus)}
                className={inputClass}
              >
                <option value="pending">Pendente / A Receber / A Pagar</option>
                <option value="received">Recebido (Comissão Paga)</option>
                <option value="paid">Pago (Despesa Liquidada)</option>
              </select>
            </div>

            {/* Anotações */}
            <div>
              <label className="text-xs font-bold text-[var(--text-secondary)] block mb-1.5">
                Observações
              </label>
              <input
                type="text"
                placeholder="Ex: Anexo do cupom fiscal, número do PIX..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 shrink-0">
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
              className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white shadow-md shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {entry ? 'Atualizar Lançamento' : 'Salvar Lançamento'}
            </button>
          </div>
        </form>
      </motion.div>
    </motion.div>
  );
};
