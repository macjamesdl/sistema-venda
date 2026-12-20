import React, { useState } from 'react';
import {
  CircleDollarSign,
  Filter,
  Building2,
  Users,
  Search
} from 'lucide-react';
import { Order, FinancialMovement, Fornecedor, Client, Product } from '../../types';
import { DateRangeFilter } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { formatDateBR } from '../../lib/dateFilters';
import { calculateOrderReceivable } from '../../lib/orderCalculations';
import { buildCommissionsReportData } from '../../lib/reportBuilders';

interface CommissionReportTabProps {
  orders: Order[];
  products?: Product[];
  financialMovements: FinancialMovement[];
  suppliers: Fornecedor[];
  customers: Client[];
  filter: DateRangeFilter;
  selectedSupplier?: string;
  onChangeSupplier?: (s: string) => void;
  selectedClient?: string;
  onChangeClient?: (c: string) => void;
  commissionStatusFilter?: string;
  onChangeCommissionStatusFilter?: (st: string) => void;
  searchQuery?: string;
  onChangeSearchQuery?: (q: string) => void;
}

export const CommissionReportTab: React.FC<CommissionReportTabProps> = ({
  orders,
  products,
  financialMovements,
  suppliers,
  customers,
  filter,
  selectedSupplier: controlledSupplier,
  onChangeSupplier,
  selectedClient: controlledClient,
  onChangeClient,
  commissionStatusFilter: controlledStatus,
  onChangeCommissionStatusFilter,
  searchQuery: controlledSearch,
  onChangeSearchQuery,
}) => {
  const [localSupplier, setLocalSupplier] = useState<string>('all');
  const [localClient, setLocalClient] = useState<string>('all');
  const [localStatusFilter, setLocalStatusFilter] = useState<string>('all');
  const [localSearchQuery, setLocalSearchQuery] = useState('');

  const selectedSupplier = controlledSupplier ?? localSupplier;
  const selectedClient = controlledClient ?? localClient;
  const commissionStatusFilter = controlledStatus ?? localStatusFilter;
  const searchQuery = controlledSearch ?? localSearchQuery;

  const setSelectedSupplier = (v: string) => {
    setLocalSupplier(v);
    onChangeSupplier?.(v);
  };
  const setSelectedClient = (v: string) => {
    setLocalClient(v);
    onChangeClient?.(v);
  };
  const setCommissionStatusFilter = (v: string) => {
    setLocalStatusFilter(v);
    onChangeCommissionStatusFilter?.(v);
  };
  const setSearchQuery = (v: string) => {
    setLocalSearchQuery(v);
    onChangeSearchQuery?.(v);
  };

  const {
    filteredOrders,
    commissionReceipts,
    expectedTotal,
    receivedTotal,
    pendingTotal,
    overdueTotal,
    partiallyReceivedCount,
    configuredCount,
    unconfiguredCount,
    totalReceivedFromReceipts,
    effectiveRevenueReceived,
  } = buildCommissionsReportData({
    orders,
    products,
    financialMovements,
    filter,
    selectedSupplier,
    selectedClient,
    commissionStatusFilter,
    searchQuery,
  });

  return (
    <div className="space-y-6">
      {/* Aviso de Segregação Obrigatória */}
      <div className="p-4 rounded-[22px] bg-emerald-500/10 border border-emerald-500/20 flex items-start gap-3 print-avoid-break transition-colors duration-300 print:bg-emerald-50 print:border-emerald-200">
        <CircleDollarSign className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5 print:text-emerald-600" />
        <div className="text-xs text-[var(--text-secondary)] leading-relaxed print:text-emerald-950">
          <strong className="font-bold text-[var(--text-primary)] block mb-0.5 print:text-emerald-950">
            Painel de Receita Real da Representação:
          </strong>
          Apenas comissões <strong className="text-[var(--text-primary)] print:text-emerald-950">efetivamente recebidas</strong> constituem receita financeira realizada da{' '}
          <strong className="text-[var(--text-primary)] print:text-emerald-950">Seu Fornecedor</strong>. Comissões previstas ou negociadas permanecem como expectativas a receber
          e não entram em caixa até a confirmação do repasse pelo fornecedor.
        </div>
      </div>

      {/* Grid de Cards Segregados de Comissões */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3 print-avoid-break">
        {/* Comissões Previstas */}
        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Comissões Previstas
          </span>
          <div className="text-lg sm:text-xl font-black text-[var(--text-primary)] mt-1 num-tabular truncate">
            {formatCurrency(expectedTotal)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Expectativa contratual</span>
        </div>

        {/* Comissões Recebidas (Receita Real) — Card Âncora */}
        <div
          className="p-3.5 sm:p-4 rounded-[22px] border border-cyan-500/25 shadow-lg min-w-0 transition-colors duration-300 print:bg-slate-50 print:border-slate-300 print:shadow-none"
          style={{ background: 'var(--bg-anchor)' }}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 block print:text-emerald-700">
            Comissões Recebidas
          </span>
          <div className="text-lg sm:text-2xl font-black text-emerald-400 mt-1 num-tabular truncate print:text-emerald-700">
            {formatCurrency(effectiveRevenueReceived)}
          </div>
          <span className="text-[11px] text-slate-300 font-semibold mt-1 block print:text-emerald-700">
            Receita Real em Caixa
          </span>
        </div>

        {/* Comissões a Receber (Saldo Pendente) */}
        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-amber-500/25 min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500 block">
            Saldo a Receber
          </span>
          <div className="text-lg sm:text-2xl font-black text-amber-500 mt-1 num-tabular truncate">
            {formatCurrency(pendingTotal)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] font-semibold mt-1 block">Pendente de repasse</span>
        </div>

        {/* Parcialmente Recebidas */}
        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Parcialmente Pagas
          </span>
          <div className="text-lg sm:text-xl font-black text-[var(--text-primary)] mt-1 num-tabular">
            {partiallyReceivedCount} <span className="text-xs font-semibold text-[var(--text-muted)]">pedidos</span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Com saldo residual</span>
        </div>

        {/* Comissões Vencidas */}
        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-rose-500/25 min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-500 block">
            Comissões Vencidas
          </span>
          <div className="text-lg sm:text-xl font-black text-rose-500 mt-1 num-tabular truncate">
            {formatCurrency(overdueTotal)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] font-semibold mt-1 block">Prazo expirado</span>
        </div>

        {/* Status de Configuração */}
        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Configuração
          </span>
          <div className="text-sm font-bold text-[var(--text-primary)] mt-1 space-y-0.5">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)] font-normal">Configurados:</span>
              <span className="font-mono num-tabular">{configuredCount}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)] font-normal">A conferir:</span>
              <span className="font-mono num-tabular text-amber-500">{unconfiguredCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Barra de Filtros Específicos (oculta na impressão) */}
      <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 text-xs print:hidden transition-colors duration-300">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
          {/* Busca por número ou cliente */}
          <div className="relative w-full sm:w-52">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar pedido ou cliente..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8.5 pr-3 py-2 sm:py-1.5 rounded-full bg-[var(--bg-input)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-colors"
            />
          </div>

          {/* Filtro Fornecedor */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Building2 className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 font-medium transition-colors"
            >
              <option value="all">Todos os Fornecedores</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Filtro Cliente */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Users className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={selectedClient}
              onChange={(e) => setSelectedClient(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 font-medium transition-colors"
            >
              <option value="all">Todos os Clientes</option>
              {customers.map((c) => (
                <option key={c.id} value={c.shortName}>
                  {c.shortName} ({c.city})
                </option>
              ))}
            </select>
          </div>

          {/* Filtro Status da Comissão */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Filter className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              value={commissionStatusFilter}
              onChange={(e) => setCommissionStatusFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 font-medium transition-colors"
            >
              <option value="all">Todos os Status de Comissão</option>
              <option value="nao_configurada">Não configurada / A conferir</option>
              <option value="a_receber">A receber</option>
              <option value="parcialmente_recebida">Parcialmente recebida</option>
              <option value="recebida">Recebida integralmente</option>
              <option value="cancelada">Cancelada</option>
            </select>
          </div>
        </div>

        <span className="text-[11px] font-medium text-[var(--text-muted)] num-tabular">
          Exibindo {filteredOrders.length} pedido(s)
        </span>
      </div>

      {/* Tabela de Comissões por Pedido */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        <div className="p-3.5 sm:p-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-1.5">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Acompanhamento de Comissões por Pedido
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            Período: {filter.label}
          </span>
        </div>

        {/* Mobile Cards (hidden on desktop and print) */}
        <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
          {filteredOrders.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              Nenhum pedido atende aos filtros selecionados.
            </div>
          ) : (
            <>
              {filteredOrders.map((o) => {
                const calc = calculateOrderReceivable(o, products);
                const isConfig = calc.hasCostConfigured;
                const expected = calc.receivableExpected;
                const received = calc.receivedAmount;
                const pending = calc.receivablePending;
                const effectiveStatus = !calc.hasCostConfigured
                  ? 'nao_configurada'
                  : o.commissionStatus && o.commissionStatus !== 'nao_configurada'
                  ? o.commissionStatus
                  : pending <= 0 && received > 0
                  ? 'recebida'
                  : received > 0
                  ? 'parcialmente_recebida'
                  : 'a_receber';

                return (
                  <div key={o.id} className="p-3.5 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-cyan-500">#{o.orderNumber}</span>
                          <span className="text-[11px] text-[var(--text-muted)]">• {formatDateBR(o.orderDate || o.createdAt)}</span>
                        </div>
                        <div className="font-bold text-[var(--text-primary)] truncate mt-0.5">
                          {o.clientShortName || o.clientName}
                        </div>
                      </div>
                      <span
                        className={`inline-block text-[10px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                          effectiveStatus === 'recebida'
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            : effectiveStatus === 'parcialmente_recebida'
                            ? 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20'
                            : effectiveStatus === 'a_receber'
                            ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                            : effectiveStatus === 'cancelada'
                            ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-500 border-amber-500/25'
                        }`}
                      >
                        {effectiveStatus === 'recebida'
                          ? 'Recebida'
                          : effectiveStatus === 'parcialmente_recebida'
                          ? 'Parcial'
                          : effectiveStatus === 'a_receber'
                          ? 'A Receber'
                          : effectiveStatus === 'cancelada'
                          ? 'Cancelada'
                          : 'A Configurar'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[var(--border-hairline)] text-[11px]">
                      <div>
                        <span className="text-[var(--text-muted)] block">Venda / Custo</span>
                        <strong className="font-mono num-tabular text-[var(--text-primary)]">
                          {formatCurrency(calc.saleAmount)} / {calc.hasCostConfigured ? formatCurrency(calc.costAmount) : 'Não inf.'}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--text-muted)] block">A Receber</span>
                        <strong className="font-mono num-tabular text-[var(--text-primary)]">
                          {isConfig ? formatCurrency(expected) : 'R$ 0,00'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[var(--text-muted)] block">Recebido em Caixa</span>
                        <strong className="font-mono num-tabular text-emerald-500">
                          {received > 0 ? formatCurrency(received) : 'R$ 0,00'}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-[var(--text-muted)] block">Saldo Pendente</span>
                        <strong className="font-mono num-tabular text-amber-500">
                          {isConfig && pending > 0 ? formatCurrency(pending) : 'R$ 0,00'}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div
                className="p-3.5 border-t border-cyan-500/20 space-y-1 text-xs text-white"
                style={{ background: 'var(--bg-anchor)' }}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>TOTAIS DO PERÍODO</span>
                  <span className="text-[11px] font-mono text-slate-300 num-tabular">
                    {configuredCount} conf. / {unconfiguredCount} pend.
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono num-tabular">
                  <div>
                    <span className="text-slate-400 font-sans block">A Receber</span>
                    <strong className="text-white">{formatCurrency(expectedTotal)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 font-sans block">Recebido</span>
                    <strong className="text-emerald-400">{formatCurrency(receivedTotal)}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 font-sans block">Pendente</span>
                    <strong className="text-amber-400">{formatCurrency(pendingTotal)}</strong>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Desktop & Print Table */}
        <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-3 text-center">Nº Pedido</th>
                <th className="py-3 px-3">Data</th>
                <th className="py-3 px-4">Cliente / Praça</th>
                <th className="py-3 px-3 text-right">Valor Venda</th>
                <th className="py-3 px-3 text-right">Valor Custo</th>
                <th className="py-3 px-3 text-center">Regra Cálculo</th>
                <th className="py-3 px-3 text-right">A Receber</th>
                <th className="py-3 px-3 text-right">Recebido em Caixa</th>
                <th className="py-3 px-3 text-right">Saldo Pendente</th>
                <th className="py-3 px-4 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs text-[var(--text-muted)]">
                    Nenhum pedido atende aos filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => {
                  const calc = calculateOrderReceivable(o, products);
                  const isConfig = calc.hasCostConfigured;
                  const expected = calc.receivableExpected;
                  const received = calc.receivedAmount;
                  const pending = calc.receivablePending;
                  const effectiveStatus = !calc.hasCostConfigured
                    ? 'nao_configurada'
                    : o.commissionStatus && o.commissionStatus !== 'nao_configurada'
                    ? o.commissionStatus
                    : pending <= 0 && received > 0
                    ? 'recebida'
                    : received > 0
                    ? 'parcialmente_recebida'
                    : 'a_receber';

                  return (
                    <tr key={o.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                      <td className="py-3 px-3 text-center font-mono font-bold text-cyan-500">
                        #{o.orderNumber}
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)] num-tabular">
                        {formatDateBR(o.orderDate || o.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--text-primary)]">{o.clientShortName || o.clientName}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">{o.clientCity || 'Caruaru - PE'}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                        {formatCurrency(calc.saleAmount)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono num-tabular">
                        {calc.hasCostConfigured ? (
                          <span className="text-[var(--text-secondary)]">{formatCurrency(calc.costAmount)}</span>
                        ) : (
                          <span className="text-amber-500 text-[11px] font-semibold">Não inf.</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isConfig ? (
                          <span className="font-mono text-[11px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 py-0.5 rounded-full text-[var(--text-secondary)]">
                            {calc.calculationType === 'percentage'
                              ? `${o.commissionRate || 0}%`
                              : calc.calculationType === 'fixed' && o.commissionFixedValue
                              ? formatCurrency(o.commissionFixedValue)
                              : 'Venda - Custo'}
                          </span>
                        ) : (
                          <span className="text-amber-500 text-[11px] bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full font-medium">
                            Custo não informado
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-primary)]">
                        {isConfig ? formatCurrency(expected) : 'R$ 0,00'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono num-tabular font-semibold text-emerald-500">
                        {received > 0 ? formatCurrency(received) : 'R$ 0,00'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono num-tabular font-semibold text-amber-500">
                        {isConfig && pending > 0 ? formatCurrency(pending) : 'R$ 0,00'}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-block text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                            effectiveStatus === 'recebida'
                              ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                              : effectiveStatus === 'parcialmente_recebida'
                              ? 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20'
                              : effectiveStatus === 'a_receber'
                              ? 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                              : effectiveStatus === 'cancelada'
                              ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                              : 'bg-amber-500/10 text-amber-500 border-amber-500/25'
                          }`}
                        >
                          {effectiveStatus === 'recebida'
                            ? 'Recebida'
                            : effectiveStatus === 'parcialmente_recebida'
                            ? 'Parcial'
                            : effectiveStatus === 'a_receber'
                            ? 'A Receber'
                            : effectiveStatus === 'cancelada'
                            ? 'Cancelada'
                            : 'A Configurar'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot
              className="font-bold border-t border-cyan-500/20 text-white print:bg-slate-50 print:text-slate-900 print:border-slate-300"
              style={{ background: 'var(--bg-anchor)' }}
            >
              <tr>
                <td colSpan={6} className="py-3 px-4">TOTAIS A RECEBER (VENDA - CUSTO) DO PERÍODO</td>
                <td className="py-3 px-3 text-right font-mono num-tabular">{formatCurrency(expectedTotal)}</td>
                <td className="py-3 px-3 text-right font-mono num-tabular text-emerald-400 print:text-emerald-700">
                  {formatCurrency(receivedTotal)}
                </td>
                <td className="py-3 px-3 text-right font-mono num-tabular text-amber-400 print:text-amber-700">
                  {formatCurrency(pendingTotal)}
                </td>
                <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-300 print:text-slate-600 num-tabular">
                  {configuredCount} conf. / {unconfiguredCount} pend.
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Histórico Efetivo de Recebimentos de Comissões */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        <div className="p-3.5 sm:p-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Histórico de Lançamentos de Recebimentos
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Entradas de comissão registradas e comprovadas no período
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-emerald-500 num-tabular">
            Total recebido: {formatCurrency(totalReceivedFromReceipts)}
          </span>
        </div>

        {commissionReceipts.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            Nenhum recebimento de comissão lançado nas movimentações financeiras para este período.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
              {commissionReceipts.map((r) => (
                <div key={r.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--text-primary)] block truncate">{r.clientName || 'Representação'}</span>
                      <span className="text-[11px] text-[var(--text-muted)] block">
                        {formatDateBR(r.date)} • {r.orderNumber ? `Pedido #${r.orderNumber}` : 'Avulso'} • {r.paymentMethod || 'PIX / TED'}
                      </span>
                    </div>
                    <strong className="font-black font-mono num-tabular text-emerald-500 shrink-0">
                      {formatCurrency(r.amount)}
                    </strong>
                  </div>
                  {r.description && <p className="text-[11px] text-[var(--text-secondary)]">{r.description}</p>}
                </div>
              ))}
            </div>

            {/* Desktop & Print Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4">Data Recebimento</th>
                    <th className="py-2.5 px-3">Nº Pedido</th>
                    <th className="py-2.5 px-4">Cliente / Origem</th>
                    <th className="py-2.5 px-4">Descrição do Repasse</th>
                    <th className="py-2.5 px-3">Forma</th>
                    <th className="py-2.5 px-4 text-right">Valor Efetivado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {commissionReceipts.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                      <td className="py-2.5 px-4 font-medium text-[var(--text-secondary)] num-tabular">{formatDateBR(r.date)}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-cyan-500">
                        {r.orderNumber ? `#${r.orderNumber}` : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-[var(--text-primary)]">{r.clientName || 'Representação'}</td>
                      <td className="py-2.5 px-4 text-[var(--text-secondary)]">{r.description}</td>
                      <td className="py-2.5 px-3 text-[var(--text-muted)]">{r.paymentMethod || 'PIX / TED'}</td>
                      <td className="py-2.5 px-4 text-right font-black font-mono num-tabular text-emerald-500">
                        {formatCurrency(r.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
