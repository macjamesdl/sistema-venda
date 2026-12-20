import React, { useMemo, useState } from 'react';
import { Bus, CheckCircle2, MapPin, Plus, Search, User, X } from 'lucide-react';
import { Client, ClientAddress, DeliveryAddressType } from '../../../types';
import { formatPhone } from '../../../lib/formatters';
import {
  EXCURSION_OPERATIONAL_FEE,
  formatPrimaryDeliveryLocation,
  isClientExcursionDelivery,
  normalizeCustomerAddresses,
} from '../../../lib/customerDelivery';

interface PdvClientPickerModalProps {
  isOpen: boolean;
  customers: Client[];
  selectedCustomerId: string;
  onSelectCustomer: (customerId: string) => void;
  onCreateCustomer: (
    data: Omit<Client, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  onClose: () => void;
}

export const PdvClientPickerModal: React.FC<PdvClientPickerModalProps> = ({
  isOpen,
  customers,
  selectedCustomerId,
  onSelectCustomer,
  onCreateCustomer,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);
  const [shortName, setShortName] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Caruaru');
  const [stateUf, setStateUf] = useState('PE');

  // Separated delivery type: Endereço vs Excursão (Ônibus / Van)
  const [deliveryType, setDeliveryType] = useState<DeliveryAddressType>('endereco');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [referencePoint, setReferencePoint] = useState('');
  const [excursionVehicle, setExcursionVehicle] = useState<'onibus' | 'van'>('onibus');
  const [excursionName, setExcursionName] = useState('');
  const [excursionSector, setExcursionSector] = useState('');
  const [excursionSpot, setExcursionSpot] = useState('');

  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.shortName?.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.city && c.city.toLowerCase().includes(q))
    );
  }, [customers, search]);

  if (!isOpen) return null;

  const handleSubmitNewClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shortName.trim() || !name.trim()) {
      setFormError('Informe o Nome Curto e o Nome / Razão Social do cliente.');
      return;
    }
    if (deliveryType === 'excursao' && !excursionName.trim()) {
      setFormError(
        `Informe o nome da Excursão (${excursionVehicle === 'van' ? 'Van' : 'Ônibus'}).`
      );
      return;
    }

    setIsSaving(true);
    setFormError('');
    try {
      const cleanCity = city.trim() || 'Caruaru';
      const cleanState = stateUf.trim().toUpperCase() || 'PE';

      const draftAddress: ClientAddress =
        deliveryType === 'excursao'
          ? {
              id: 'addr_1',
              deliveryType: 'excursao',
              label: `Excursão (${excursionVehicle === 'van' ? 'Van' : 'Ônibus'})`,
              excursionVehicleType: excursionVehicle,
              excursionName: excursionName.trim(),
              excursionSector: excursionSector.trim() || undefined,
              excursionSpot: excursionSpot.trim() || undefined,
              street: excursionName.trim(),
              number: '',
              city: cleanCity,
              state: cleanState,
              isDefault: true,
            }
          : {
              id: 'addr_1',
              deliveryType: 'endereco',
              label: 'Endereço',
              street: deliveryLocation.trim() || 'Feira / Ponto Comercial',
              number: 'S/N',
              referencePoint: referencePoint.trim() || undefined,
              city: cleanCity,
              state: cleanState,
              isDefault: true,
            };

      const normalizedAddresses = normalizeCustomerAddresses([draftAddress], cleanCity, cleanState);
      const primaryLocation =
        deliveryType === 'excursao'
          ? formatPrimaryDeliveryLocation(normalizedAddresses[0])
          : deliveryLocation.trim() || 'Feira / Ponto Comercial';

      const createdId = await onCreateCustomer({
        shortName: shortName.trim(),
        name: name.trim(),
        phone: phone.trim(),
        whatsapp: phone.trim(),
        city: cleanCity,
        state: cleanState,
        deliveryLocation: primaryLocation,
        referencePoint: deliveryType === 'endereco' ? referencePoint.trim() : '',
        addresses: normalizedAddresses,
        status: 'active',
      });
      onSelectCustomer(createdId);
      setShowNewForm(false);
      setShortName('');
      setName('');
      setPhone('');
      setDeliveryType('endereco');
      setDeliveryLocation('');
      setReferencePoint('');
      setExcursionVehicle('onibus');
      setExcursionName('');
      setExcursionSector('');
      setExcursionSpot('');
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'Não foi possível cadastrar o cliente.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-none sm:rounded-[22px] max-w-2xl w-full h-[100dvh] sm:h-auto sm:max-h-[88vh] flex flex-col shadow-2xl border border-[var(--border-strong)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/12 border border-cyan-500/25 text-cyan-500 flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                {showNewForm ? 'Cadastrar Novo Cliente' : 'Selecionar Cliente do Pedido'}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] truncate num-tabular">
                {showNewForm
                  ? 'Cadastro rápido para iniciar o pedido agora.'
                  : `${customers.length} clientes cadastrados na carteira`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-plain="true"
              onClick={() => {
                setShowNewForm((prev) => !prev);
                setFormError('');
              }}
              className="px-3.5 py-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-500 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {showNewForm ? (
                <span>Voltar à Lista</span>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Novo Cliente</span>
                </>
              )}
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={onClose}
              aria-label="Fechar"
              className="p-2 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {showNewForm ? (
          <form onSubmit={handleSubmitNewClient} className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs">
            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 font-medium">
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  Nome Curto / Apelido *
                </label>
                <input
                  type="text"
                  required
                  value={shortName}
                  onChange={(e) => setShortName(e.target.value)}
                  placeholder="Ex: João Modas"
                  className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  Razão Social / Nome Completo *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: João Silva Confecções"
                  className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
              <div>
                <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                  WhatsApp / Telefone
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  placeholder="(81) 99999-9999"
                  className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] num-tabular"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="font-semibold text-[var(--text-secondary)] block mb-1">Cidade</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)]"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[var(--text-secondary)] block mb-1">UF</label>
                  <input
                    type="text"
                    maxLength={2}
                    value={stateUf}
                    onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                    className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] text-center uppercase"
                  />
                </div>
              </div>
            </div>

            {/* Tipo de Entrega: Endereço vs Excursão */}
            <div className="p-3.5 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-[var(--text-primary)]">Local de Entrega</span>
                <div className="inline-flex p-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)]">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => setDeliveryType('endereco')}
                    className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      deliveryType === 'endereco'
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
                    onClick={() => setDeliveryType('excursao')}
                    className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      deliveryType === 'excursao'
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Bus className="w-3.5 h-3.5" />
                    <span>Excursão</span>
                  </button>
                </div>
              </div>

              {deliveryType === 'excursao' ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setExcursionVehicle('onibus')}
                      className={`py-2 px-3 rounded-full border text-xs font-bold transition-all cursor-pointer ${
                        excursionVehicle === 'onibus'
                          ? 'bg-gradient-to-r from-cyan-500 to-blue-600 border-transparent text-white'
                          : 'bg-[var(--bg-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Ônibus
                    </button>
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setExcursionVehicle('van')}
                      className={`py-2 px-3 rounded-full border text-xs font-bold transition-all cursor-pointer ${
                        excursionVehicle === 'van'
                          ? 'bg-gradient-to-r from-cyan-500 to-blue-600 border-transparent text-white'
                          : 'bg-[var(--bg-card)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Van
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="sm:col-span-2">
                      <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                        Nome da Excursão ({excursionVehicle === 'van' ? 'Van' : 'Ônibus'}) *
                      </label>
                      <input
                        type="text"
                        required
                        value={excursionName}
                        onChange={(e) => setExcursionName(e.target.value)}
                        placeholder={
                          excursionVehicle === 'van'
                            ? 'Ex: Van do João'
                            : 'Ex: Ônibus São José'
                        }
                        className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[var(--text-secondary)] block mb-1">Setor</label>
                      <input
                        type="text"
                        value={excursionSector}
                        onChange={(e) => setExcursionSector(e.target.value)}
                        placeholder="Ex: Azul"
                        className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-[var(--text-secondary)] block mb-1">Vaga</label>
                      <input
                        type="text"
                        value={excursionSpot}
                        onChange={(e) => setExcursionSpot(e.target.value)}
                        placeholder="Ex: 12"
                        className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-cyan-500 font-medium">
                    Entregas em excursão incluem cobrança operacional automática de{' '}
                    <strong className="num-tabular">
                      R$ {EXCURSION_OPERATIONAL_FEE.toFixed(2).replace('.', ',')}
                    </strong>
                    .
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                      Endereço / Box / Banca
                    </label>
                    <input
                      type="text"
                      value={deliveryLocation}
                      onChange={(e) => setDeliveryLocation(e.target.value)}
                      placeholder="Ex: Moda Center, Box 12"
                      className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-[var(--text-secondary)] block mb-1">
                      Ponto de Referência
                    </label>
                    <input
                      type="text"
                      value={referencePoint}
                      onChange={(e) => setReferencePoint(e.target.value)}
                      placeholder="Ex: Setor Verde, Rua F"
                      className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                data-plain="true"
                onClick={() => setShowNewForm(false)}
                className="px-4 py-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--text-primary)] font-semibold hover:bg-[var(--bg-card-hover)] transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                data-plain="true"
                disabled={isSaving}
                className="px-5 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold shadow-md shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Salvando...' : 'Salvar e Selecionar'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nome curto, razão social, cidade ou telefone..."
                  className="bento-input w-full pl-9 pr-9 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
                {search && (
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => setSearch('')}
                    aria-label="Limpar busca"
                    className="absolute right-2.5 p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filteredCustomers.length === 0 ? (
                <div className="sm:col-span-2 py-10 text-center space-y-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">Nenhum cliente encontrado</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Tente outro termo ou clique em &quot;Novo Cliente&quot; para cadastrar agora.
                  </p>
                </div>
              ) : (
                filteredCustomers.map((client) => {
                  const isSelected = client.id === selectedCustomerId;
                  const isExcursion = isClientExcursionDelivery(client);
                  return (
                    <button
                      key={client.id}
                      type="button"
                      data-plain="true"
                      onClick={() => {
                        onSelectCustomer(client.id);
                        onClose();
                      }}
                      className={`text-left p-3.5 rounded-[18px] border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-cyan-500 bg-cyan-500/10 ring-1 ring-cyan-500/30'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                            {client.shortName || client.name}
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                            {client.name}
                          </div>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                        )}
                      </div>
                      <div className="mt-2 pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                        <span className="truncate">
                          {client.city
                            ? `${client.city}${client.state ? ` - ${client.state}` : ''}`
                            : 'Sem cidade'}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium truncate max-w-[58%] ${
                            isExcursion ? 'text-blue-500' : 'text-cyan-500'
                          }`}
                        >
                          {isExcursion ? (
                            <Bus className="w-3 h-3 shrink-0" />
                          ) : (
                            <MapPin className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">
                            {client.deliveryLocation || 'Feira / Ponto'}
                          </span>
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
