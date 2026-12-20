import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Users,
  Search,
  PlusCircle,
  Phone,
  MessageCircle,
  MapPin,
  Edit2,
  Trash2,
  ShoppingBag,
  Upload,
  Eye,
  CheckCircle2,
  Power,
  X,
  MoreHorizontal,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useSales } from '../context/SalesContext';
import { Client } from '../types';
import { formatPhone, cleanDigits, formatCurrency } from '../lib/formatters';
import {
  bentoContainerVariants,
  bentoItemVariants,
  PILL_SPRING,
} from '../lib/motion';
import { ConfirmDeleteModal } from '../components/common/ConfirmDeleteModal';
import { DataImportModal } from '../components/common/DataImportModal';
import { ClientDetailsModal } from '../components/customers/ClientDetailsModal';
import { ActionPopover, ActionPopoverItem } from '../components/orders/ActionPopover';

interface CustomersViewProps {
  onOpenCustomerModal: (customer?: Client) => void;
  onNewOrderForCustomer: (customer: Client) => void;
  searchQuery: string;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  onOpenCustomerModal,
  onNewOrderForCustomer,
  searchQuery,
}) => {
  const { customers, deleteCustomer, toggleCustomerStatus, orders } = useSales();
  const [localSearch, setLocalSearch] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'active' | 'inactive'>('all');

  // Modal states
  const [detailsClient, setDetailsClient] = useState<Client | null>(null);
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const activeSearch = searchQuery || localSearch;

  // Extract cities from all customer addresses
  const cities = useMemo(
    () =>
      Array.from(
        new Set(
          customers
            .flatMap((c) => c.addresses?.map((a) => a.city) || [])
            .filter(Boolean)
        )
      ),
    [customers]
  );

  const activeCustomersCount = useMemo(
    () => customers.filter((c) => c.status === 'active').length,
    [customers]
  );

  const inactiveCustomersCount = useMemo(
    () => customers.filter((c) => c.status === 'inactive').length,
    [customers]
  );

  // Portfolio summary metrics (non-cancelled orders across customers)
  const portfolioStats = useMemo(() => {
    const customerIds = new Set(customers.map((c) => c.id));
    const validOrders = orders.filter(
      (o) =>
        o.status !== 'cancelled' &&
        o.orderStatus !== 'cancelado' &&
        (customerIds.has(o.customerId || '') || customerIds.has(o.clientId || ''))
    );
    const totalVolume = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    return {
      totalVolume,
      ordersCount: validOrders.length,
    };
  }, [customers, orders]);

  const filteredCustomers = customers.filter((cust) => {
    const q = activeSearch.toLowerCase().trim();
    const cleanSearchDigits = cleanDigits(q);

    const matchesName =
      cust.name.toLowerCase().includes(q) ||
      (cust.tradeName && cust.tradeName.toLowerCase().includes(q));

    const matchesPhone =
      cleanSearchDigits &&
      (cleanDigits(cust.phone).includes(cleanSearchDigits) ||
        cleanDigits(cust.whatsapp).includes(cleanSearchDigits));

    const matchesAddress = cust.addresses?.some(
      (a) =>
        a.city.toLowerCase().includes(q) ||
        a.neighborhood?.toLowerCase().includes(q) ||
        a.street.toLowerCase().includes(q)
    );

    const matchesSearch = !q || matchesName || matchesPhone || matchesAddress;
    const matchesCity =
      selectedCity === 'all' ||
      cust.addresses?.some((a) => a.city === selectedCity);
    const matchesStatus = selectedStatus === 'all' || cust.status === selectedStatus;

    return matchesSearch && matchesCity && matchesStatus;
  });

  const getCustomerOrderStats = (customerId: string) => {
    const clientOrders = orders.filter(
      (o) =>
        (o.customerId === customerId || o.clientId === customerId) &&
        o.status !== 'cancelled' &&
        o.orderStatus !== 'cancelado'
    );
    const totalAmount = clientOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    return {
      count: clientOrders.length,
      totalAmount,
    };
  };

  const handleOpenWhatsApp = (e: React.MouseEvent, phoneNum?: string, name?: string) => {
    e.stopPropagation();
    if (!phoneNum) return;
    const clean = phoneNum.replace(/\D/g, '');
    if (!clean) return;
    const msg = `Olá ${name || ''}, tudo bem? Aqui é do Meu Controle de Vendas. Gostaria de verificar seu pedido para esta semana.`;
    window.open(`https://wa.me/55${clean}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const confirmDelete = async () => {
    if (!deletingClient) return;
    await deleteCustomer(deletingClient.id);
    setDeletingClient(null);
    setSuccessBanner(`Cliente "${deletingClient.name}" excluído com sucesso.`);
    setTimeout(() => setSuccessBanner(null), 3000);
  };

  const statusTabs: { id: 'all' | 'active' | 'inactive'; label: string; count: number }[] = [
    { id: 'all', label: 'Todos', count: customers.length },
    { id: 'active', label: 'Ativos', count: activeCustomersCount },
    { id: 'inactive', label: 'Inativos', count: inactiveCustomersCount },
  ];

  return (
    <div className="space-y-5 max-w-7xl mx-auto pb-12">
      {/* Top Banner Success Toast */}
      {successBanner && (
        <div className="p-3.5 bg-cyan-500/12 border border-cyan-500/25 text-cyan-500 text-xs rounded-2xl flex items-center gap-2.5 shadow-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="font-semibold text-[var(--text-primary)]">{successBanner}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            Carteira de Clientes
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Pontos de venda, contatos de compras, múltiplos endereços e histórico
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            data-plain="true"
            onClick={() => setIsImportModalOpen(true)}
            className="px-4 py-2.5 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold text-xs lg:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
            title="Importar lista de clientes por arquivo CSV ou JSON"
          >
            <Upload className="w-4 h-4 text-cyan-500 shrink-0" />
            <span className="hidden sm:inline">Importar Planilha</span>
            <span className="sm:hidden">Importar</span>
          </button>

          <button
            type="button"
            data-plain="true"
            onClick={() => onOpenCustomerModal()}
            className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs lg:text-sm shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Cadastrar Cliente</span>
          </button>
        </div>
      </div>

      {/* 3 Compact Bento Mini-KPIs */}
      <motion.div
        variants={bentoContainerVariants}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        {/* KPI 1: Total de Clientes */}
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Total de Clientes
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] num-tabular mt-1 tracking-tight">
              {customers.length}
            </div>
            <span className="text-[11px] text-[var(--text-secondary)] block mt-1">
              {cities.length} {cities.length === 1 ? 'praça atendida' : 'praças atendidas'}
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </motion.div>

        {/* KPI 2: Clientes Ativos */}
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] block">
              Clientes Ativos
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl sm:text-3xl font-bold text-[var(--text-primary)] num-tabular tracking-tight">
                {activeCustomersCount}
              </span>
              {inactiveCustomersCount > 0 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] num-tabular">
                  {inactiveCustomersCount} inativo{inactiveCustomersCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <span className="text-[11px] text-[var(--text-secondary)] block mt-1 num-tabular">
              {customers.length > 0
                ? `${Math.round((activeCustomersCount / customers.length) * 100)}% da carteira ativa`
                : 'Nenhum cadastro ainda'}
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-blue-500/12 border border-blue-500/20 text-blue-500 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        </motion.div>

        {/* KPI 3: Volume Acumulado em Carteira (Anchor Card) */}
        <motion.div
          variants={bentoItemVariants}
          style={{ background: 'var(--bg-anchor)' }}
          className="rounded-[22px] border border-cyan-400/20 p-4 sm:p-5 text-white flex items-center justify-between gap-3 shadow-lg shadow-slate-950/20 relative overflow-hidden"
        >
          <div className="min-w-0 relative z-10">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-200/80 block">
              Volume Acumulado em Carteira
            </span>
            <div className="text-2xl sm:text-3xl font-bold text-white num-tabular mt-1 tracking-tight truncate">
              {formatCurrency(portfolioStats.totalVolume)}
            </div>
            <span className="text-[11px] text-slate-300 block mt-1 num-tabular">
              {portfolioStats.ordersCount}{' '}
              {portfolioStats.ordersCount === 1 ? 'pedido ativo registrado' : 'pedidos ativos registrados'}
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0 relative z-10">
            <Wallet className="w-5 h-5" />
          </div>
        </motion.div>
      </motion.div>

      {/* Filter and Search Bar (Bento Panel) */}
      <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Animated Status Pills */}
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-x-auto no-scrollbar max-w-full">
            {statusTabs.map((tab) => {
              const isActive = selectedStatus === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-plain="true"
                  onClick={() => setSelectedStatus(tab.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isActive
                      ? 'text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="customers-status-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-sm shadow-cyan-500/25"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  <span
                    className={`relative z-10 text-[10px] px-1.5 py-0.2 rounded-full num-tabular ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--border-hairline)]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search by Name, Phone or City */}
          <div className="relative w-full md:w-auto md:min-w-[300px]">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Pesquisar por nome, telefone ou cidade..."
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              className="bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full pl-10 pr-9 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {localSearch && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setLocalSearch('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Animated City Filter Pills */}
        {cities.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-3 border-t border-[var(--border-hairline)] text-xs">
            <span className="text-[var(--text-muted)] font-semibold text-[11px] uppercase tracking-wider shrink-0 mr-1">
              Praça:
            </span>
            {['all', ...cities].map((city) => {
              const isSelected = selectedCity === city;
              return (
                <button
                  key={city}
                  type="button"
                  data-plain="true"
                  onClick={() => setSelectedCity(city)}
                  className={`relative px-3 py-1 rounded-full text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    isSelected
                      ? 'text-cyan-500'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="customers-city-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-cyan-500/12 border border-cyan-500/30"
                    />
                  )}
                  <span className="relative z-10">{city === 'all' ? 'Todas' : city}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Customers Cards Grid */}
      {filteredCustomers.length === 0 ? (
        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 mx-auto flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Nenhum cliente encontrado
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
            {customers.length === 0
              ? 'Comece cadastrando os estabelecimentos comerciais atendidos por você ou importe sua planilha.'
              : 'Nenhum cliente corresponde aos termos da pesquisa aplicada.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-plain="true"
              onClick={() => onOpenCustomerModal()}
              className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
            >
              Cadastrar Primeiro Cliente
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={() => setIsImportModalOpen(true)}
              className="px-4 py-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold transition-all cursor-pointer"
            >
              Importar Planilha
            </button>
          </div>
        </div>
      ) : (
        <motion.div
          variants={bentoContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {filteredCustomers.map((cust) => {
            const stats = getCustomerOrderStats(cust.id);
            const defaultAddress =
              cust.addresses?.find((a) => a.isDefault) || cust.addresses?.[0];
            const phoneToUse = cust.whatsapp || cust.phone;
            const formattedContact = formatPhone(phoneToUse || '').trim();
            const citySubtitle = defaultAddress?.city
              ? `${defaultAddress.city}${defaultAddress.state ? `/${defaultAddress.state}` : ''}`
              : cust.city
              ? `${cust.city}${cust.state ? `/${cust.state}` : ''}`
              : '';

            const menuItems: ActionPopoverItem[] = [
              {
                id: 'details',
                label: 'Ver Detalhes',
                description: 'Histórico e endereços completos',
                icon: <Eye className="w-3.5 h-3.5" />,
                onClick: () => setDetailsClient(cust),
              },
              {
                id: 'edit',
                label: 'Editar Cliente',
                description: 'Alterar dados e locais de entrega',
                icon: <Edit2 className="w-3.5 h-3.5" />,
                onClick: () => onOpenCustomerModal(cust),
              },
              {
                id: 'toggle',
                label: cust.status === 'active' ? 'Desativar Cliente' : 'Ativar Cliente',
                icon: <Power className="w-3.5 h-3.5" />,
                tone: cust.status === 'active' ? 'default' : 'accent',
                onClick: () => toggleCustomerStatus(cust.id),
              },
              {
                id: 'delete',
                label: 'Excluir Cliente',
                icon: <Trash2 className="w-3.5 h-3.5" />,
                tone: 'danger',
                dividerBefore: true,
                onClick: () => setDeletingClient(cust),
              },
            ];

            return (
              <motion.div
                key={cust.id}
                variants={bentoItemVariants}
                whileHover={{ y: -2 }}
                onClick={() => setDetailsClient(cust)}
                className={`rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:border-cyan-400/40 p-4 sm:p-5 transition-colors flex flex-col justify-between space-y-4 group cursor-pointer ${
                  cust.status === 'inactive' ? 'opacity-70' : ''
                }`}
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-cyan-500/10 text-cyan-500 border border-cyan-500/20 flex items-center justify-center font-bold text-sm shrink-0">
                        {(cust.name?.[0] || '?').toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="font-bold text-sm text-[var(--text-primary)] truncate">
                            {cust.name}
                          </h4>
                          {cust.status === 'inactive' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] shrink-0">
                              Inativo
                            </span>
                          )}
                        </div>
                        {cust.tradeName && (
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {cust.tradeName}
                          </div>
                        )}
                        <div className="text-[11px] text-[var(--text-secondary)] font-medium flex items-center gap-1.5 mt-0.5 min-w-0">
                          {formattedContact ? (
                            <>
                              <Phone className="w-3 h-3 text-cyan-500 shrink-0" />
                              <span className="truncate num-tabular">{formattedContact}</span>
                            </>
                          ) : citySubtitle ? (
                            <>
                              <MapPin className="w-3 h-3 text-cyan-500 shrink-0" />
                              <span className="truncate">{citySubtitle}</span>
                            </>
                          ) : (
                            <span className="text-[var(--text-muted)] italic truncate">
                              Sem contato informado
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Clean contextual "..." menu */}
                    <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                      <ActionPopover
                        headerLabel="Ações do Cliente"
                        items={menuItems}
                        trigger={({ isOpen, onClick, buttonRef }) => (
                          <button
                            ref={buttonRef}
                            type="button"
                            data-plain="true"
                            onClick={onClick}
                            aria-label="Mais ações do cliente"
                            className={`w-8 h-8 rounded-full flex items-center justify-center border transition-all cursor-pointer ${
                              isOpen
                                ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-500'
                                : 'bg-transparent border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] hover:border-[var(--border-hairline)] group-hover:text-[var(--text-secondary)]'
                            }`}
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                        )}
                      />
                    </div>
                  </div>

                  {/* Address Summary Strip */}
                  <div className="mt-3.5 text-xs">
                    <div className="flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 py-2.5">
                      <MapPin className="w-3.5 h-3.5 text-cyan-500 shrink-0 mt-0.5" />
                      <div className="leading-snug min-w-0 flex-1">
                        {defaultAddress ? (
                          defaultAddress.deliveryType === 'excursao' ||
                          Boolean(defaultAddress.excursionName) ? (
                            <>
                              <span className="font-semibold text-[var(--text-primary)] block truncate">
                                Excursão ({defaultAddress.excursionVehicleType === 'van' ? 'Van' : 'Ônibus'}):{' '}
                                {defaultAddress.excursionName || defaultAddress.street}
                              </span>
                              <span className="text-[var(--text-secondary)] text-[11px] block truncate">
                                {[
                                  defaultAddress.excursionSector
                                    ? `Setor: ${defaultAddress.excursionSector}`
                                    : '',
                                  defaultAddress.excursionSpot
                                    ? `Vaga: ${defaultAddress.excursionSpot}`
                                    : '',
                                  !defaultAddress.excursionSector && !defaultAddress.excursionSpot
                                    ? defaultAddress.excursionLocation
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' • ') || `${defaultAddress.city}/${defaultAddress.state}`}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="font-semibold text-[var(--text-primary)] block truncate">
                                {defaultAddress.street}
                                {defaultAddress.number ? `, ${defaultAddress.number}` : ''}
                              </span>
                              <span className="text-[var(--text-secondary)] text-[11px] block truncate">
                                {defaultAddress.neighborhood ? `${defaultAddress.neighborhood} • ` : ''}
                                {defaultAddress.city}/{defaultAddress.state}
                              </span>
                            </>
                          )
                        ) : (
                          <span className="text-[var(--text-muted)] italic">
                            Endereço não cadastrado
                          </span>
                        )}
                        {cust.addresses && cust.addresses.length > 1 && (
                          <span className="text-[10px] text-cyan-500 font-semibold block mt-0.5">
                            +{cust.addresses.length - 1} outro(s) local(is) de entrega
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer: Metrics & Action Pills */}
                <div
                  className="pt-3 border-t border-[var(--border-hairline)] space-y-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between text-xs">
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-semibold tracking-wider">
                        Total em Vendas
                      </span>
                      <span className="font-bold text-sm text-[var(--text-primary)] num-tabular">
                        {formatCurrency(stats.totalAmount)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-semibold tracking-wider">
                        Pedidos
                      </span>
                      <span className="font-semibold text-xs text-[var(--text-secondary)] num-tabular">
                        {stats.count} {stats.count === 1 ? 'compra' : 'compras'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-plain="true"
                      onClick={(e) => handleOpenWhatsApp(e, phoneToUse, cust.name)}
                      disabled={!formattedContact}
                      className="py-2 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-cyan-500" />
                      <span>WhatsApp</span>
                    </button>

                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => onNewOrderForCustomer(cust)}
                      style={{ background: 'var(--bg-anchor)' }}
                      className="py-2 px-3 rounded-full border border-cyan-400/20 hover:brightness-115 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-cyan-300" />
                      <span>+ Pedido</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {/* Details Modal */}
      <ClientDetailsModal
        client={detailsClient}
        isOpen={!!detailsClient}
        onClose={() => setDetailsClient(null)}
        onEdit={(c) => {
          setDetailsClient(null);
          onOpenCustomerModal(c);
        }}
        onNewOrder={(c) => onNewOrderForCustomer(c)}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!deletingClient}
        title="Excluir Cadastro do Cliente"
        itemName={deletingClient?.name}
        itemDetails={deletingClient ? `Telefone: ${formatPhone(deletingClient.phone)}` : undefined}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingClient(null)}
      />

      {/* Import Modal */}
      <DataImportModal
        isOpen={isImportModalOpen}
        type="clients"
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={(count) => {
          setSuccessBanner(`${count} cliente(s) importados com sucesso para o banco de dados!`);
          setTimeout(() => setSuccessBanner(null), 4000);
        }}
      />
    </div>
  );
};
