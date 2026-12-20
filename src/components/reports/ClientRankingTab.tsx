import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Users,
  MapPin,
  ArrowUpDown,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Info
} from 'lucide-react';
import { Order, Client } from '../../types';
import { DateRangeFilter, ClientRankingSort } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { formatDateBR } from '../../lib/dateFilters';
import { buildClientRankingData } from '../../lib/reportBuilders';
import { PILL_SPRING } from '../../lib/motion';

interface ClientRankingTabProps {
  orders: Order[];
  customers: Client[];
  filter: DateRangeFilter;
  sortField?: ClientRankingSort;
  onChangeSortField?: (sort: ClientRankingSort) => void;
  inactivityThresholdDays?: number;
  onChangeInactivityThresholdDays?: (days: number) => void;
}

export const ClientRankingTab: React.FC<ClientRankingTabProps> = ({
  orders,
  customers,
  filter,
  sortField: controlledSort,
  onChangeSortField,
  inactivityThresholdDays: controlledThreshold,
  onChangeInactivityThresholdDays,
}) => {
  const [localSortField, setLocalSortField] = useState<ClientRankingSort>('volume');
  const [localThreshold, setLocalThreshold] = useState<number>(45);

  const sortField = controlledSort ?? localSortField;
  const inactivityThresholdDays = controlledThreshold ?? localThreshold;

  const setSortField = (s: ClientRankingSort) => {
    setLocalSortField(s);
    onChangeSortField?.(s);
  };

  const setInactivityThresholdDays = (d: number) => {
    setLocalThreshold(d);
    onChangeInactivityThresholdDays?.(d);
  };

  const { sortedItems, clientsWithOrders, totalVolumePurchased } = buildClientRankingData(
    orders,
    customers,
    filter,
    sortField,
    inactivityThresholdDays
  );

  return (
    <div className="space-y-6">
      {/* Box de Critério Explicativo de Classificação */}
      <div className="p-3.5 sm:p-4 rounded-[22px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs print-avoid-break transition-colors duration-300">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
          <div className="text-[var(--text-secondary)] leading-relaxed">
            <span className="font-semibold text-[var(--text-primary)]">Critério de Classificação da Carteira: </span>
            <span className="text-emerald-500 font-semibold">Recorrente:</span> 2+ compras e atividade recente. |{' '}
            <span className="text-cyan-500 font-semibold">Ativo:</span> compra nos últimos {inactivityThresholdDays} dias. |{' '}
            <span className="text-rose-500 font-semibold">Sem compras recentes:</span> ausência de pedidos há mais de {inactivityThresholdDays} dias.
          </div>
        </div>

        {/* Ajuste do limite de inatividade */}
        <div className="flex items-center gap-2 shrink-0 print:hidden">
          <span className="text-[11px] text-[var(--text-muted)] font-medium">Prazo de alerta:</span>
          <select
            value={inactivityThresholdDays}
            onChange={(e) => setInactivityThresholdDays(Number(e.target.value))}
            className="px-3 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-colors"
          >
            <option value={30}>30 dias</option>
            <option value={45}>45 dias (padrão)</option>
            <option value={60}>60 dias</option>
            <option value={90}>90 dias</option>
          </select>
        </div>
      </div>

      {/* Barra de Ordenação */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] print-avoid-break transition-colors duration-300">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-500 shrink-0" />
            <span>Ranking da Carteira de Clientes</span>
          </h3>
          <p className="text-xs text-[var(--text-muted)] num-tabular">
            {clientsWithOrders.length} clientes compraram no período ({formatCurrency(totalVolumePurchased)} intermediado)
          </p>
        </div>

        {/* Botões de Ordenação Animados */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar print:hidden">
          <span className="text-xs font-medium text-[var(--text-muted)] mr-1 flex items-center gap-1 shrink-0">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>Ordenar por:</span>
          </span>

          <div className="flex items-center gap-1 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
            {(
              [
                { id: 'volume', label: 'Maior Volume' },
                { id: 'orders', label: 'Qtd Pedidos' },
                { id: 'ticket', label: 'Ticket Médio' },
                { id: 'recent', label: 'Mais Recente' },
              ] as const
            ).map((s) => {
              const active = sortField === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setSortField(s.id)}
                  className={`relative px-3 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="client-ranking-sort-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tabela de Ranking de Clientes */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        {/* Mobile Cards */}
        <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
          {sortedItems.map((item, idx) => (
            <div key={item.id} className="p-3.5 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex items-start gap-2">
                  <span className="font-mono font-bold text-cyan-500 text-xs pt-0.5 shrink-0 num-tabular">#{idx + 1}</span>
                  <div className="min-w-0">
                    <div className="font-bold text-[var(--text-primary)] text-sm truncate">{item.shortName}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{item.name}</div>
                    <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                      <span className="truncate">{item.city}</span>
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                    item.classification === 'recorrente'
                      ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                      : item.classification === 'ativo'
                      ? 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20'
                      : item.classification === 'novo'
                      ? 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                      : 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                  }`}
                >
                  {item.classification === 'recorrente' && <CheckCircle2 className="w-3 h-3" />}
                  {item.classification === 'ativo' && <Sparkles className="w-3 h-3" />}
                  {item.classification === 'sem_compras_recentes' && <AlertCircle className="w-3 h-3" />}
                  <span>
                    {item.classification === 'recorrente'
                      ? 'Recorrente'
                      : item.classification === 'ativo'
                      ? 'Ativo'
                      : item.classification === 'novo'
                      ? 'Novo'
                      : 'Sem Compras'}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-[var(--border-hairline)] text-[11px]">
                <div>
                  <span className="text-[var(--text-muted)] block">Pedidos / Vol.</span>
                  <strong className="font-mono num-tabular text-[var(--text-primary)]">
                    {item.ordersCount} • {item.totalDozens}dz
                  </strong>
                </div>
                <div>
                  <span className="text-[var(--text-muted)] block">Ticket / Últ.</span>
                  <strong className="font-mono num-tabular text-[var(--text-primary)]">
                    {formatCurrency(item.avgTicket)}
                  </strong>
                  {item.lastPurchaseDate && (
                    <span className="text-[10px] text-[var(--text-muted)] block num-tabular">{formatDateBR(item.lastPurchaseDate)}</span>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-[var(--text-muted)] block">Volume Total</span>
                  <strong className="font-black font-mono num-tabular text-[var(--text-primary)] text-sm">
                    {formatCurrency(item.totalVolume)}
                  </strong>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop & Print Table */}
        <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-3 text-center w-12">#</th>
                <th className="py-3 px-4">Cliente / Razão Social</th>
                <th className="py-3 px-3">Praça / Referência</th>
                <th className="py-3 px-3 text-center">Pedidos</th>
                <th className="py-3 px-3 text-right">Dúzias</th>
                <th className="py-3 px-3 text-right">Peças (12/dz)</th>
                <th className="py-3 px-3 text-right">Ticket Médio</th>
                <th className="py-3 px-4 text-right">Volume Total</th>
                <th className="py-3 px-3 text-center">Última Compra</th>
                <th className="py-3 px-4 text-center">Classificação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {sortedItems.map((item, idx) => (
                <tr key={item.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                  <td className="py-3 px-3 text-center font-bold text-cyan-500 font-mono num-tabular">
                    {idx + 1}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[var(--text-primary)] text-sm">{item.shortName}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate max-w-xs">{item.name}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-[var(--text-secondary)] flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                      <span>{item.city}</span>
                    </div>
                    {item.referencePoint && (
                      <div className="text-[10px] text-[var(--text-muted)] truncate max-w-[180px]">
                        {item.referencePoint}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-center font-mono num-tabular font-semibold text-[var(--text-primary)]">
                    {item.ordersCount}
                  </td>
                  <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                    {item.totalDozens} dz
                  </td>
                  <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                    {item.totalPieces} pcs
                  </td>
                  <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                    {formatCurrency(item.avgTicket)}
                  </td>
                  <td className="py-3 px-4 text-right font-black font-mono num-tabular text-[var(--text-primary)] text-sm">
                    {formatCurrency(item.totalVolume)}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {item.lastPurchaseDate ? (
                      <div>
                        <div className="font-medium text-[var(--text-secondary)] num-tabular">{formatDateBR(item.lastPurchaseDate)}</div>
                        {item.daysSinceLastPurchase !== undefined && (
                          <div className="text-[10px] text-[var(--text-muted)] num-tabular">
                            há {item.daysSinceLastPurchase} dia(s)
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-[var(--text-muted)] opacity-60">Sem pedidos</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      title={item.classificationReason}
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                        item.classification === 'recorrente'
                          ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                          : item.classification === 'ativo'
                          ? 'bg-cyan-500/10 text-cyan-500 border-cyan-500/20'
                          : item.classification === 'novo'
                          ? 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                          : 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                      }`}
                    >
                      {item.classification === 'recorrente' && <CheckCircle2 className="w-3 h-3" />}
                      {item.classification === 'ativo' && <Sparkles className="w-3 h-3" />}
                      {item.classification === 'sem_compras_recentes' && <AlertCircle className="w-3 h-3" />}
                      <span>
                        {item.classification === 'recorrente'
                          ? 'Recorrente'
                          : item.classification === 'ativo'
                          ? 'Ativo'
                          : item.classification === 'novo'
                          ? 'Novo Cliente'
                          : 'Sem Compras Recentes'}
                      </span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
