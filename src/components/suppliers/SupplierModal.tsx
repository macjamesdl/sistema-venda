import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Building2,
  AlertCircle,
} from 'lucide-react';
import { Fornecedor } from '../../types';
import { useSales } from '../../context/SalesContext';
import { formatPhone, formatCpfCnpj } from '../../lib/formatters';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface SupplierModalProps {
  isOpen: boolean;
  supplier?: Fornecedor | null;
  onClose: () => void;
  onSuccess?: (supplierId: string) => void;
}

export const SupplierModal: React.FC<SupplierModalProps> = ({
  isOpen,
  supplier,
  onClose,
  onSuccess,
}) => {
  const { addSupplier, updateSupplier } = useSales();

  const [name, setName] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (supplier) {
      setName(supplier.name || '');
      setCnpj(supplier.cnpj || '');
      setContactName(supplier.contactName || '');
      setPhone(supplier.phone || '');
      setWhatsapp(supplier.whatsapp || '');
      setEmail(supplier.email || '');
      setAddress(supplier.address || '');
      setNotes(supplier.notes || '');
      setStatus(supplier.status || 'active');
    } else {
      setName('');
      setCnpj('');
      setContactName('');
      setPhone('');
      setWhatsapp('');
      setEmail('');
      setAddress('');
      setNotes('');
      setStatus('active');
    }
    setErrorMsg('');
  }, [supplier, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('O nome da empresa fornecedora é obrigatório.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const supplierData = {
        name: name.trim(),
        cnpj: cnpj.trim(),
        contactName: contactName.trim(),
        phone: phone.trim(),
        whatsapp: whatsapp.trim(),
        email: email.trim(),
        address: address.trim(),
        notes: notes.trim(),
        status,
      };

      let id = '';
      if (supplier) {
        await updateSupplier(supplier.id, supplierData);
        id = supplier.id;
      } else {
        id = await addSupplier(supplierData);
      }

      setIsSubmitting(false);
      onClose();
      if (onSuccess) onSuccess(id);
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(err?.message || 'Erro ao salvar empresa fornecedora.');
    }
  };

  const inputClass =
    'bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none transition-colors duration-300';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-none sm:rounded-[24px] max-w-2xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300"
      >
        {/* Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {supplier ? 'Editar Empresa Fornecedora' : 'Cadastrar Nova Empresa Fornecedora'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300/80 truncate">
                Empresa parceira responsável pelo faturamento e entrega dos produtos
              </p>
            </div>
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

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
            {errorMsg && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs rounded-2xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Destaque explicativo */}
            <div className="p-3.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-2xl text-xs text-[var(--text-secondary)] leading-relaxed">
              <span className="font-semibold text-[var(--text-primary)]">Atenção ao papel:</span> Esta é a empresa que fabrica ou importa e entrega as mercadorias aos clientes finais. Sua empresa de representação comercial é a <strong className="text-cyan-500">Seu Fornecedor</strong>.
            </div>

            {/* Dados Principais */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                    Nome da Empresa Fornecedora *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Importador"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                    CNPJ da Fornecedora
                  </label>
                  <input
                    type="text"
                    placeholder="00.000.000/0000-00"
                    value={cnpj}
                    onChange={(e) => setCnpj(formatCpfCnpj(e.target.value))}
                    className={`${inputClass} font-mono num-tabular`}
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                    Contato Comercial Identificado
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Setor de Pedidos / Expedição (opcional)"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Contatos */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                    Telefone Fixo / Comercial
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(00) 0000-0000"
                    value={phone}
                    onChange={(e) => setPhone(formatPhone(e.target.value))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                    WhatsApp para Pedidos
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="(00) 90000-0000"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(formatPhone(e.target.value))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                    E-mail Comercial
                  </label>
                  <input
                    type="email"
                    placeholder="pedidos@fornecedor.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Endereço / Centro de Distribuição */}
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Endereço / Centro de Distribuição
                </label>
                <input
                  type="text"
                  placeholder="Ex: Polo Industrial / Centro Logístico de Importação"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={inputClass}
                />
              </div>

              {/* Observações */}
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1">
                  Observações & Prazos de Faturamento
                </label>
                <textarea
                  rows={3}
                  placeholder="Informações sobre dias de corte, condições de frete e faturamento..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={`${inputClass} resize-none`}
                />
              </div>

              {/* Status */}
              <div className="flex items-center gap-4 pt-1">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Status do Fornecedor:</span>
                <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="radio"
                    name="supplier_status"
                    checked={status === 'active'}
                    onChange={() => setStatus('active')}
                    className="accent-cyan-500"
                  />
                  <span>Ativo</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                  <input
                    type="radio"
                    name="supplier_status"
                    checked={status === 'inactive'}
                    onChange={() => setStatus('inactive')}
                    className="accent-cyan-500"
                  />
                  <span>Inativo</span>
                </label>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 pt-3.5 sm:py-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 shrink-0">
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
              className="w-full sm:w-auto px-6 py-2.5 sm:py-2 rounded-full text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Salvando...' : supplier ? 'Atualizar Fornecedor' : 'Cadastrar Fornecedor'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
