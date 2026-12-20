import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  MapPin,
  Phone,
  Building,
  AlertCircle,
  Plus,
  Trash2,
  Bus,
} from 'lucide-react';
import { Client, ClientAddress, DeliveryAddressType, ExcursionVehicleType } from '../../types';
import { useSales } from '../../context/SalesContext';
import {
  formatPhone,
  formatCep,
  cleanDigits,
  fetchAddressByCep,
} from '../../lib/formatters';
import {
  EXCURSION_OPERATIONAL_FEE,
  normalizeExcursionVehicleType,
  resolveAddressDeliveryType,
  validateCustomerAddresses,
  normalizeCustomerAddresses,
  formatPrimaryDeliveryLocation,
} from '../../lib/customerDelivery';

interface CustomerModalProps {
  isOpen: boolean;
  customer?: Client | null;
  onClose: () => void;
  onSuccess?: (customerId: string) => void;
}

export const CustomerModal: React.FC<CustomerModalProps> = ({
  isOpen,
  customer,
  onClose,
  onSuccess,
}) => {
  const { addCustomer, updateCustomer } = useSales();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');

  const createEmptyAddress = (
    isDefault = false,
    deliveryType: DeliveryAddressType = 'endereco'
  ): ClientAddress => ({
    id: isDefault ? 'addr_1' : `addr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    deliveryType,
    label: deliveryType === 'excursao' ? 'Excursão (Ônibus)' : 'Endereço',
    cep: '',
    state: 'PE',
    city: '',
    neighborhood: '',
    street: '',
    number: '',
    complement: '',
    referencePoint: '',
    excursionVehicleType: deliveryType === 'excursao' ? 'onibus' : undefined,
    excursionName: '',
    excursionSector: '',
    excursionSpot: '',
    isDefault,
  });

  // Multiple Addresses
  const [addresses, setAddresses] = useState<ClientAddress[]>([createEmptyAddress(true)]);

  const [searchingCepIndex, setSearchingCepIndex] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (customer) {
      setName(customer.name || '');
      setPhone(formatPhone(customer.whatsapp || customer.phone) || '');
      setNotes(customer.notes || '');
      setStatus(customer.status || 'active');

      if (customer.addresses && customer.addresses.length > 0) {
        setAddresses(
          customer.addresses.map((addr) => {
            const type = resolveAddressDeliveryType(addr);
            const vehicleType: ExcursionVehicleType | undefined =
              type === 'excursao'
                ? normalizeExcursionVehicleType(addr.excursionVehicleType)
                : undefined;
            return {
              ...addr,
              deliveryType: type,
              label:
                type === 'excursao'
                  ? `Excursão (${vehicleType === 'van' ? 'Van' : 'Ônibus'})`
                  : 'Endereço',
              excursionVehicleType: vehicleType,
              excursionName: addr.excursionName || (type === 'excursao' ? addr.street || '' : ''),
              excursionSector: addr.excursionSector || '',
              excursionSpot: addr.excursionSpot || addr.excursionLocation || '',
            };
          })
        );
      } else {
        setAddresses([createEmptyAddress(true)]);
      }
    } else {
      setName('');
      setPhone('');
      setNotes('');
      setStatus('active');
      setAddresses([createEmptyAddress(true)]);
    }
    setErrorMsg('');
  }, [customer, isOpen]);

  if (!isOpen) return null;

  const handleAddAddress = (deliveryType: DeliveryAddressType = 'endereco') => {
    const newAddr: ClientAddress = {
      ...createEmptyAddress(false, deliveryType),
      city: addresses[0]?.city || '',
      state: addresses[0]?.state || 'PE',
    };
    setAddresses([...addresses, newAddr]);
  };

  const handleRemoveAddress = (idx: number) => {
    if (addresses.length <= 1) return;
    setAddresses(addresses.filter((_, i) => i !== idx));
  };

  const handleUpdateAddress = (idx: number, patch: Partial<ClientAddress>) => {
    const updated = addresses.map((addr, i) => (i === idx ? { ...addr, ...patch } : addr));
    setAddresses(updated);
  };

  const handleCepLookup = async (idx: number, rawCep: string) => {
    const digits = cleanDigits(rawCep);
    if (digits.length !== 8) return;

    setSearchingCepIndex(idx);
    try {
      const result = await fetchAddressByCep(digits);
      if (result) {
        handleUpdateAddress(idx, {
          street: result.street,
          neighborhood: result.neighborhood,
          city: result.city,
          state: result.state,
        });
      }
    } finally {
      setSearchingCepIndex(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Informe o Nome Completo ou Razão Social do cliente.');
      return;
    }
    if (!phone.trim()) {
      setErrorMsg('Informe o Telefone / WhatsApp para contato.');
      return;
    }

    const addressError = validateCustomerAddresses(addresses);
    if (addressError) {
      setErrorMsg(addressError);
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const primaryCity = addresses[0]?.city?.trim() || customer?.city || 'Caruaru';
      const primaryState = addresses[0]?.state?.trim() || customer?.state || 'PE';
      const shortName = name.trim().split(' ')[0];
      const formattedContact = formatPhone(phone.trim());

      const normalizedAddresses = normalizeCustomerAddresses(addresses, primaryCity, primaryState);
      const primaryAddr = normalizedAddresses[0];
      const primaryDeliveryLocation = formatPrimaryDeliveryLocation(primaryAddr);

      const data = {
        shortName,
        name: name.trim(),
        phone: formattedContact,
        whatsapp: formattedContact,
        city: primaryCity,
        state: primaryState,
        deliveryLocation: primaryDeliveryLocation,
        referencePoint: primaryAddr?.referencePoint || undefined,
        addresses: normalizedAddresses,
        notes: notes.trim() || undefined,
        status,
      };

      let customerId = customer?.id;
      if (customer) {
        await updateCustomer(customer.id, data);
      } else {
        customerId = await addCustomer(data);
      }

      setIsSubmitting(false);
      onClose();
      if (onSuccess && customerId) onSuccess(customerId);
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(err?.message || 'Erro ao salvar cliente.');
    }
  };

  const inputClass =
    'bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 overflow-y-auto animate-in fade-in">
      <div className="bg-[var(--bg-card)] rounded-none sm:rounded-[22px] max-w-3xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-strong)] overflow-hidden animate-in zoom-in-95">
        {/* Header (Anchor) */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-cyan-400/15"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 flex items-center justify-center font-bold shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {customer ? 'Editar Cliente' : 'Novo Cliente / Ponto de Venda'}
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300/80 truncate">
                Cadastro de dados comerciais e múltiplos endereços de entrega
              </p>
            </div>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar modal"
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
            {errorMsg && (
              <div className="p-3 bg-rose-500/12 border border-rose-500/30 text-rose-500 text-xs rounded-2xl flex items-center gap-2 font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* 1. Dados Principais e Contato */}
            <div className="space-y-3">
              <h4 className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-cyan-500" />
                Dados Principais do Cliente
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1.5">
                    Nome Completo ou Razão Social *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Comercial Silva & Filhos Ltda"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 mb-1.5">
                    <Phone className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Telefone / WhatsApp *</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    placeholder="(11) 90000-0000"
                    value={phone}
                    onChange={(e) => setPhone(formatPhone(e.target.value))}
                    className={`${inputClass} num-tabular`}
                  />
                </div>
              </div>
            </div>

            {/* 2. Endereços e Excursão de Entrega */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                  Endereços e Excursão ({addresses.length})
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleAddAddress('endereco')}
                    className="px-3 py-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/12 hover:bg-cyan-500/20 text-xs text-cyan-500 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Endereço</span>
                  </button>
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleAddAddress('excursao')}
                    className="px-3 py-1.5 rounded-full border border-blue-500/30 bg-blue-500/12 hover:bg-blue-500/20 text-xs text-blue-500 font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Bus className="w-3.5 h-3.5" />
                    <span>+ Excursão</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {addresses.map((addr, idx) => {
                  const deliveryType = resolveAddressDeliveryType(addr);
                  const isExcursao = deliveryType === 'excursao';
                  const activeVehicle = normalizeExcursionVehicleType(addr.excursionVehicleType);

                  return (
                    <div
                      key={addr.id || idx}
                      className={`p-4 rounded-2xl border space-y-3.5 relative ${
                        isExcursao
                          ? 'bg-blue-500/5 border-blue-500/25'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="w-5 h-5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 num-tabular">
                            {idx + 1}
                          </span>
                          <div className="inline-flex items-center p-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)]">
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() =>
                                handleUpdateAddress(idx, {
                                  deliveryType: 'endereco',
                                  label: 'Endereço',
                                })
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                                !isExcursao
                                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>Endereço</span>
                            </button>
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() =>
                                handleUpdateAddress(idx, {
                                  deliveryType: 'excursao',
                                  label: `Excursão (${activeVehicle === 'van' ? 'Van' : 'Ônibus'})`,
                                  excursionVehicleType: addr.excursionVehicleType
                                    ? normalizeExcursionVehicleType(addr.excursionVehicleType)
                                    : 'onibus',
                                })
                              }
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                                isExcursao
                                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              <Bus className="w-3.5 h-3.5" />
                              <span>Excursão</span>
                            </button>
                          </div>
                        </div>

                        {addresses.length > 1 && (
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => handleRemoveAddress(idx)}
                            className="p-1.5 text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 rounded-full transition-colors cursor-pointer"
                            title="Remover este local de entrega"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {isExcursao ? (
                        <div className="space-y-3">
                          {/* Campo separado de Excursão: Ônibus ou Van */}
                          <div>
                            <label className="text-[11px] font-semibold text-[var(--text-primary)] block mb-1.5">
                              Tipo de Transporte na Excursão *
                            </label>
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                data-plain="true"
                                onClick={() =>
                                  handleUpdateAddress(idx, {
                                    excursionVehicleType: 'onibus',
                                    label: 'Excursão (Ônibus)',
                                  })
                                }
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                                  activeVehicle === 'onibus'
                                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 border-transparent text-white shadow-sm'
                                    : 'bg-[var(--bg-card)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-cyan-400/40'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                    activeVehicle === 'onibus'
                                      ? 'border-white'
                                      : 'border-[var(--border-strong)]'
                                  }`}
                                >
                                  {activeVehicle === 'onibus' && (
                                    <span className="w-2 h-2 rounded-full bg-white" />
                                  )}
                                </span>
                                <span>Ônibus</span>
                              </button>

                              <button
                                type="button"
                                data-plain="true"
                                onClick={() =>
                                  handleUpdateAddress(idx, {
                                    excursionVehicleType: 'van',
                                    label: 'Excursão (Van)',
                                  })
                                }
                                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-full border text-xs font-semibold transition-all cursor-pointer ${
                                  activeVehicle === 'van'
                                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 border-transparent text-white shadow-sm'
                                    : 'bg-[var(--bg-card)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-cyan-400/40'
                                }`}
                              >
                                <span
                                  className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                    activeVehicle === 'van'
                                      ? 'border-white'
                                      : 'border-[var(--border-strong)]'
                                  }`}
                                >
                                  {activeVehicle === 'van' && (
                                    <span className="w-2 h-2 rounded-full bg-white" />
                                  )}
                                </span>
                                <span>Van</span>
                              </button>
                            </div>
                          </div>

                          {/* Dados da Excursão: Nome, Setor e Vaga */}
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-0.5">
                            <div className="sm:col-span-2">
                              <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                                Nome da Excursão ({activeVehicle === 'van' ? 'Van' : 'Ônibus'}) *
                              </label>
                              <input
                                type="text"
                                required
                                placeholder={
                                  activeVehicle === 'van'
                                    ? 'Ex: Van do João'
                                    : 'Ex: Ônibus São José / Excursão do João'
                                }
                                value={addr.excursionName || ''}
                                onChange={(e) =>
                                  handleUpdateAddress(idx, { excursionName: e.target.value })
                                }
                                className={inputClass}
                              />
                            </div>

                            <div>
                              <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                                Setor
                              </label>
                              <input
                                type="text"
                                placeholder="Ex: Setor Azul"
                                value={addr.excursionSector || ''}
                                onChange={(e) =>
                                  handleUpdateAddress(idx, { excursionSector: e.target.value })
                                }
                                className={inputClass}
                              />
                            </div>

                            <div>
                              <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                                Vaga
                              </label>
                              <input
                                type="text"
                                placeholder="Ex: Vaga 12"
                                value={addr.excursionSpot || ''}
                                onChange={(e) =>
                                  handleUpdateAddress(idx, { excursionSpot: e.target.value })
                                }
                                className={inputClass}
                              />
                            </div>
                          </div>

                          <div className="px-3.5 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-[11px] text-[var(--text-primary)] font-medium">
                            Cobrança operacional automática de{' '}
                            <strong className="text-cyan-500 num-tabular">
                              R$ {EXCURSION_OPERATIONAL_FEE.toFixed(2).replace('.', ',')}
                            </strong>{' '}
                            aplicada nos pedidos com entrega em excursão.
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              CEP
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                placeholder="00000-000"
                                value={addr.cep || ''}
                                onChange={(e) => {
                                  const val = formatCep(e.target.value);
                                  handleUpdateAddress(idx, { cep: val });
                                  if (cleanDigits(val).length === 8) {
                                    handleCepLookup(idx, val);
                                  }
                                }}
                                className={`${inputClass} font-mono num-tabular`}
                              />
                              {searchingCepIndex === idx && (
                                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-cyan-500 font-semibold animate-pulse">
                                  Buscando...
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="sm:col-span-2">
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Rua / Avenida *
                            </label>
                            <input
                              type="text"
                              required
                              placeholder="Logradouro"
                              value={addr.street}
                              onChange={(e) => handleUpdateAddress(idx, { street: e.target.value })}
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Número *
                            </label>
                            <input
                              type="text"
                              required
                              placeholder="123"
                              value={addr.number}
                              onChange={(e) => handleUpdateAddress(idx, { number: e.target.value })}
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Complemento
                            </label>
                            <input
                              type="text"
                              placeholder="Sala, Galpão..."
                              value={addr.complement || ''}
                              onChange={(e) =>
                                handleUpdateAddress(idx, { complement: e.target.value })
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Bairro
                            </label>
                            <input
                              type="text"
                              placeholder="Bairro"
                              value={addr.neighborhood || ''}
                              onChange={(e) =>
                                handleUpdateAddress(idx, { neighborhood: e.target.value })
                              }
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Cidade *
                            </label>
                            <input
                              type="text"
                              required
                              placeholder="Cidade"
                              value={addr.city}
                              onChange={(e) => handleUpdateAddress(idx, { city: e.target.value })}
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Estado (UF) *
                            </label>
                            <input
                              type="text"
                              maxLength={2}
                              placeholder="PE"
                              value={addr.state}
                              onChange={(e) =>
                                handleUpdateAddress(idx, { state: e.target.value.toUpperCase() })
                              }
                              className={`${inputClass} uppercase`}
                            />
                          </div>

                          <div className="sm:col-span-4">
                            <label className="text-[11px] font-medium text-[var(--text-secondary)] block mb-1">
                              Ponto de Referência para Entrega (Para a transportadora)
                            </label>
                            <input
                              type="text"
                              placeholder="Ex: Entrada lateral pela rua dos fundos; ao lado do posto Shell"
                              value={addr.referencePoint || ''}
                              onChange={(e) =>
                                handleUpdateAddress(idx, { referencePoint: e.target.value })
                              }
                              className={inputClass}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Observações e Status */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1.5">
                  Observações Comerciais
                </label>
                <input
                  type="text"
                  placeholder="Ex: Horário comercial das 08h às 17h; falar com responsável de compras"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1.5">
                  Status do Cadastro
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                  className={`${inputClass} font-semibold`}
                >
                  <option value="active">Ativo na Carteira</option>
                  <option value="inactive">Desativado / Inativo</option>
                </select>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 pt-3.5 sm:py-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              data-plain="true"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-plain="true"
              disabled={isSubmitting}
              className="w-full sm:w-auto px-6 py-2.5 rounded-full text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <span>Gravando no Firestore...</span>
              ) : (
                <span>{customer ? 'Atualizar Cliente' : 'Salvar Cliente no Firestore'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
