import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  TrendingUp,
  TrendingDown,
  BarChart3,
  Info,
} from 'lucide-react';
import { Order } from '../../types';
import { DateRangeFilter, SalesGrouping } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { buildSalesReportData } from '../../lib/reportBuilders';
import { PILL_SPRING } from '../../lib/motion';

interface SalesReportTabProps {
  orders: Order[];
  filter: DateRangeFilter;
  grouping?: SalesGrouping;
  onChangeGrouping?: (grouping: SalesGrouping) => void;
}

export const SalesReportTab: React.FC<SalesReportTabProps> = ({
  orders,
  filter,
  grouping: controlledGrouping,
  onChangeGrouping,
}) => {
  const [localGrouping, setLocalGrouping] = useState<SalesGrouping>('client');
  const grouping = controlledGrouping ?? localGrouping;
  const setGrouping = (g: SalesGrouping) => {
    setLocalGrouping(g);
    onChangeGrouping?.(g);
  };

  const {
    totalOrders,
    totalVolume,
    totalDozens,
    totalPieces,
    avgTicket,
    avgItemsPerOrder,
    prevLabel,
    volumeDelta,
    volumeDeltaPercent,
    ordersDelta,
    groupedItems,
  } = buildSalesReportData(orders, filter, grouping);

  return (
    <div className="space-y-5">
      {/* Aviso Conceitual Obrigatório */}
      <div className="p-4 rounded-[22px] bg-[var(--bg-card)] border border-amber-500/25 flex items-start gap-3 transition-colors duration-300">
        <div className="w-8 h-8 rounded-xl bg-amber-500/12 border border-amber-500/25 text-amber-500 flex items-center justify-center shrink-0">
          <Info className="w-4 h-4" />
        </div>
        <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
          <strong className="font-bold text-[var(--text-primary)] block mb-0.5">Regra Comercial Fundamental:</strong>
          O faturamento bruto dos pedidos pertence à fornecedora (<strong className="text-[var(--text-primary)]">Importador</strong>),
          que recebe diretamente dos clientes compradores. O volume exibido abaixo representa o faturamento comercial
          intermediado pela <strong className="text-[var(--text-primary)]">Seu Fornecedor</strong>, e <u>não</u> deve ser considerado receita própria da representação.
        </div>
      </div>

      {/* Grid de Indicadores Principais */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 print-avoid-break">
        <div className="bg-[var(--bg-card)] p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Pedidos Emitidos
          </span>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] mt-1 num-tabular">
            {totalOrders}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block num-tabular">
            {ordersDelta >= 0 ? `+${ordersDelta}` : `${ordersDelta}`} vs {prevLabel}
          </span>
        </div>

        {/* Card Âncora: Volume Faturado Fornecedor */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="p-4 rounded-[22px] border border-cyan-500/25 col-span-2 min-w-0 text-white shadow-sm print:bg-slate-50 print:text-slate-900 print:border-slate-300"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 print:text-slate-600 block">
              Volume Faturado Fornecedor
            </span>
            <span className="text-[10px] bg-white/10 text-cyan-200 border border-white/15 px-2 py-0.5 rounded-full font-mono shrink-0 print:bg-slate-200 print:text-slate-700">
              Importador
            </span>
          </div>
          <div className="text-xl sm:text-2xl font-black text-white print:text-slate-900 mt-1 num-tabular truncate">
            {formatCurrency(totalVolume)}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] num-tabular">
            {volumeDelta >= 0 ? (
              <span className="text-emerald-400 print:text-emerald-700 font-semibold flex items-center">
                <TrendingUp className="w-3.5 h-3.5 mr-0.5 shrink-0" />
                +{formatCurrency(volumeDelta)} ({volumeDeltaPercent >= 0 ? `+${volumeDeltaPercent.toFixed(1).replace('.', ',')}%` : '0%'})
              </span>
            ) : (
              <span className="text-rose-400 print:text-rose-700 font-semibold flex items-center">
                <TrendingDown className="w-3.5 h-3.5 mr-0.5 shrink-0" />
                {formatCurrency(volumeDelta)} ({volumeDeltaPercent.toFixed(1).replace('.', ',')}%)
              </span>
            )}
            <span className="text-slate-300 print:text-slate-500">vs {prevLabel}</span>
          </div>
        </div>

        <div className="bg-[var(--bg-card)] p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Volume em Dúzias
          </span>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] mt-1 num-tabular">
            {totalDozens} <span className="text-sm font-semibold text-[var(--text-muted)]">dz</span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Unidade comercial</span>
        </div>

        <div className="bg-[var(--bg-card)] p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Total em Peças
          </span>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] mt-1 num-tabular">
            {totalPieces} <span className="text-sm font-semibold text-[var(--text-muted)]">pcs</span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">1 dz = 12 peças</span>
        </div>

        <div className="bg-[var(--bg-card)] p-4 rounded-[22px] border border-[var(--border-hairline)] col-span-2 sm:col-span-1 min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Ticket Médio
          </span>
          <div className="text-xl font-black text-cyan-500 mt-1 num-tabular truncate">
            {formatCurrency(avgTicket)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block num-tabular">
            Média: {avgItemsPerOrder.toFixed(1).replace('.', ',')} prod/pedido
          </span>
        </div>
      </div>

      {/* Agrupamento de Vendas */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        <div className="p-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-cyan-500" />
              <span>Detalhamento Comercial Agrupado</span>
            </h3>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Visualize a distribuição de vendas por dimensão temporal, cliente, praça ou parceiro
            </p>
          </div>

          {/* Seletor de Agrupamento */}
          <div className="flex items-center gap-1 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-full overflow-x-auto no-scrollbar print:hidden">
            {(
              [
                { id: 'client', label: 'Cliente' },
                { id: 'city', label: 'Cidade' },
                { id: 'day', label: 'Dia' },
                { id: 'week', label: 'Semana' },
                { id: 'month', label: 'Mês' },
                { id: 'supplier', label: 'Fornecedor' },
              ] as const
            ).map((g) => {
              const active = grouping === g.id;
              return (
                <button
                  key={g.id}
                  onClick={() => setGrouping(g.id)}
                  className={`relative px-3 py-1.5 text-xs font-bold rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="sales-grouping-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{g.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {groupedItems.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--text-muted)]">
            Nenhuma venda localizada no período selecionado ({filter.label}).
          </div>
        ) : (
          <>
            {/* Mobile Cards (hidden on desktop and print) */}
            <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
              {groupedItems.map((item, idx) => (
                <div key={item.key || idx} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--text-primary)] truncate">{item.label}</div>
                      {item.subLabel && (
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{item.subLabel}</div>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black font-mono num-tabular text-[var(--text-primary)] text-sm">
                        {formatCurrency(item.totalVolume)}
                      </div>
                      <span className="text-[10px] font-mono font-semibold text-cyan-500 num-tabular">
                        {item.sharePercent.toFixed(1).replace('.', ',')}% do total
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px]">
                    <div>
                      <span className="text-[var(--text-muted)] block">Pedidos</span>
                      <strong className="font-mono num-tabular text-[var(--text-primary)]">{item.ordersCount}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Volume</span>
                      <strong className="font-mono num-tabular text-[var(--text-primary)]">
                        {item.totalDozens} dz ({item.totalPieces}p)
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[var(--text-muted)] block">Ticket Médio</span>
                      <strong className="font-mono num-tabular text-[var(--text-primary)]">{formatCurrency(item.avgTicket)}</strong>
                    </div>
                  </div>
                </div>
              ))}
              <div
                style={{ background: 'var(--bg-anchor)' }}
                className="p-4 font-bold text-xs text-white flex items-center justify-between gap-2"
              >
                <div>
                  <span className="block">TOTAL CONSOLIDADO</span>
                  <span className="text-[11px] text-slate-300 font-normal num-tabular">
                    {totalOrders} ped. • {totalDozens} dz ({totalPieces} pcs)
                  </span>
                </div>
                <span className="font-mono num-tabular text-cyan-300 text-sm">{formatCurrency(totalVolume)}</span>
              </div>
            </div>

            {/* Desktop & Print Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs">
              <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-bold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="py-3 px-4">Grupo / Identificação</th>
                  <th className="py-3 px-3 text-center">Pedidos</th>
                  <th className="py-3 px-3 text-right">Volume (Dúzias)</th>
                  <th className="py-3 px-3 text-right">Total Peças</th>
                  <th className="py-3 px-3 text-right">Ticket Médio</th>
                  <th className="py-3 px-4 text-right">Volume Faturado</th>
                  <th className="py-3 px-4 text-right w-36">Participação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {groupedItems.map((item, idx) => (
                  <tr key={item.key || idx} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--text-primary)]">{item.label}</div>
                      {item.subLabel && (
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.subLabel}</div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center font-mono num-tabular text-[var(--text-secondary)]">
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
                    <td className="py-3 px-4 text-right font-bold font-mono num-tabular text-[var(--text-primary)]">
                      {formatCurrency(item.totalVolume)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 bg-[var(--bg-subtle)] h-1.5 rounded-full overflow-hidden hidden sm:block">
                          <div
                            className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full rounded-full"
                            style={{ width: `${Math.min(100, Math.max(4, item.sharePercent))}%` }}
                          />
                        </div>
                        <span className="font-mono num-tabular text-[11px] text-[var(--text-secondary)] font-semibold w-10 text-right">
                          {item.sharePercent.toFixed(1).replace('.', ',')}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot
                style={{ background: 'var(--bg-anchor)' }}
                className="font-bold text-white print:bg-slate-100 print:text-slate-900"
              >
                <tr>
                  <td className="py-3 px-4">TOTAL CONSOLIDADO</td>
                  <td className="py-3 px-3 text-center font-mono num-tabular">{totalOrders}</td>
                  <td className="py-3 px-3 text-right font-mono num-tabular">{totalDozens} dz</td>
                  <td className="py-3 px-3 text-right font-mono num-tabular">{totalPieces} pcs</td>
                  <td className="py-3 px-3 text-right font-mono num-tabular">{formatCurrency(avgTicket)}</td>
                  <td className="py-3 px-4 text-right font-mono num-tabular text-cyan-300 print:text-slate-900">{formatCurrency(totalVolume)}</td>
                  <td className="py-3 px-4 text-right font-mono num-tabular">100,0%</td>
                </tr>
              </tfoot>
            </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
