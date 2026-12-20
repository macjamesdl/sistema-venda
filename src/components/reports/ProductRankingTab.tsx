import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Package,
  ArrowUpDown,
  Info
} from 'lucide-react';
import { Order, Product } from '../../types';
import { DateRangeFilter, ProductRankingSort } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { buildProductRankingData } from '../../lib/reportBuilders';
import { PILL_SPRING } from '../../lib/motion';

interface ProductRankingTabProps {
  orders: Order[];
  products: Product[];
  filter: DateRangeFilter;
  sortField?: ProductRankingSort;
  onChangeSortField?: (sort: ProductRankingSort) => void;
}

export const ProductRankingTab: React.FC<ProductRankingTabProps> = ({
  orders,
  products,
  filter,
  sortField: controlledSort,
  onChangeSortField,
}) => {
  const [localSortField, setLocalSortField] = useState<ProductRankingSort>('volume');
  const sortField = controlledSort ?? localSortField;
  const setSortField = (s: ProductRankingSort) => {
    setLocalSortField(s);
    onChangeSortField?.(s);
  };

  const {
    sortedItems,
    totalCatalogDozens,
    totalCatalogPieces,
    totalCatalogVolume,
  } = buildProductRankingData(orders, products, filter, sortField);

  return (
    <div className="space-y-6">
      {/* Box de Regra de Negócio: Conversão Comercial */}
      <div className="p-3.5 sm:p-4 rounded-[22px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-start gap-3 text-xs print-avoid-break transition-colors duration-300">
        <Info className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
        <div className="text-[var(--text-secondary)] leading-relaxed">
          <strong className="font-semibold text-[var(--text-primary)]">Regra de Conversão Comercial: </strong>
          Todas as vendas são registradas na unidade comercial de <strong className="text-[var(--text-primary)]">dúzias</strong> com conversão matemática estrita
          de <strong className="text-[var(--text-primary)]">1 dúzia = 12 peças</strong>. Os valores financeiros correspondem ao volume bruto comercializado junto ao fornecedor
          sem estimativas artificiais de custos ou margens não cadastradas.
        </div>
      </div>

      {/* Barra de Ordenação e Resumo */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] print-avoid-break transition-colors duration-300">
        <div>
          <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Package className="w-4 h-4 text-cyan-500 shrink-0" />
            <span>Ranking de Giro e Desempenho dos Produtos</span>
          </h3>
          <p className="text-xs text-[var(--text-muted)] num-tabular">
            {totalCatalogDozens} dúzias comercializadas ({totalCatalogPieces} peças) totalizando {formatCurrency(totalCatalogVolume)}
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
                { id: 'volume', label: 'Maior Volume Financeiro (R$)' },
                { id: 'quantity', label: 'Maior Quantidade (Peças/Dúzias)' },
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
                      layoutId="product-ranking-sort-pill"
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

      {/* Tabela de Produtos */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        {/* Mobile Cards */}
        <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
          {sortedItems.map((item, idx) => {
            const sharePercent = totalCatalogVolume > 0 ? (item.totalVolume / totalCatalogVolume) * 100 : 0;
            return (
              <div key={item.id} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex items-start gap-2">
                    <span className="font-mono font-bold text-cyan-500 pt-0.5 shrink-0 num-tabular">#{idx + 1}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-cyan-500 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded-full text-[10px]">
                          {item.code}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] truncate">{item.category}</span>
                      </div>
                      <div className="font-bold text-[var(--text-primary)] mt-0.5">{item.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{item.supplierName}</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-black font-mono num-tabular text-[var(--text-primary)] text-sm">
                      {formatCurrency(item.totalVolume)}
                    </div>
                    <span className="text-[10px] font-mono num-tabular text-cyan-500 font-semibold">
                      {sharePercent.toFixed(1).replace('.', ',')}%
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-[var(--border-hairline)] text-[11px]">
                  <div>
                    <span className="text-[var(--text-muted)] block">Pedidos</span>
                    <strong className="font-mono num-tabular text-[var(--text-primary)]">{item.ordersCount}</strong>
                  </div>
                  <div>
                    <span className="text-[var(--text-muted)] block">Dúzias</span>
                    <strong className="font-mono num-tabular text-[var(--text-primary)]">{item.totalDozens} dz</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-[var(--text-muted)] block">Total Peças</span>
                    <strong className="font-mono num-tabular text-[var(--text-primary)]">{item.totalPieces} pcs</strong>
                  </div>
                </div>
              </div>
            );
          })}

          <div
            className="p-3.5 border-t border-cyan-500/20 flex items-center justify-between gap-2 text-xs font-bold text-white"
            style={{ background: 'var(--bg-anchor)' }}
          >
            <div>
              <span className="block">TOTAL DO CATÁLOGO</span>
              <span className="text-[11px] text-slate-300 font-normal num-tabular">
                {totalCatalogDozens} dz • {totalCatalogPieces} pcs
              </span>
            </div>
            <span className="font-mono num-tabular text-cyan-300 text-sm">{formatCurrency(totalCatalogVolume)}</span>
          </div>
        </div>

        {/* Desktop & Print Table */}
        <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-3 text-center w-12">#</th>
                <th className="py-3 px-3">Código / SKU</th>
                <th className="py-3 px-4">Descrição do Produto</th>
                <th className="py-3 px-3">Categoria</th>
                <th className="py-3 px-3 text-center">Aparições em Pedidos</th>
                <th className="py-3 px-3 text-right">Dúzias Vendidas</th>
                <th className="py-3 px-3 text-right">Total Peças (12/dz)</th>
                <th className="py-3 px-4 text-right">Volume Comercializado</th>
                <th className="py-3 px-4 text-right w-36">Participação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {sortedItems.map((item, idx) => {
                const sharePercent = totalCatalogVolume > 0 ? (item.totalVolume / totalCatalogVolume) * 100 : 0;
                return (
                  <tr key={item.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                    <td className="py-3 px-3 text-center font-bold text-cyan-500 font-mono num-tabular">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3">
                      <span className="font-mono font-bold text-cyan-500 bg-cyan-500/10 border border-cyan-500/20 px-2.5 py-0.5 rounded-full text-[11px]">
                        {item.code}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--text-primary)]">{item.name}</div>
                      <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.supplierName}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="text-[var(--text-secondary)] font-medium text-[11px]">{item.category}</span>
                    </td>
                    <td className="py-3 px-3 text-center font-mono num-tabular text-[var(--text-primary)] font-semibold">
                      {item.ordersCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                      {item.totalDozens} dz
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-primary)] font-semibold">
                      {item.totalPieces} pcs
                    </td>
                    <td className="py-3 px-4 text-right font-black font-mono num-tabular text-[var(--text-primary)] text-sm">
                      {formatCurrency(item.totalVolume)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 bg-[var(--bg-subtle)] h-1.5 rounded-full overflow-hidden hidden sm:block">
                          <div
                            className="bg-gradient-to-r from-cyan-500 to-blue-600 h-full rounded-full"
                            style={{ width: `${Math.min(100, Math.max(4, sharePercent))}%` }}
                          />
                        </div>
                        <span className="font-mono num-tabular text-[11px] text-[var(--text-secondary)] font-semibold w-10 text-right">
                          {sharePercent.toFixed(1).replace('.', ',')}%
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot
              className="font-bold border-t border-cyan-500/20 text-white print:bg-slate-50 print:text-slate-900 print:border-slate-300"
              style={{ background: 'var(--bg-anchor)' }}
            >
              <tr>
                <td colSpan={4} className="py-3 px-4">TOTAL DO CATÁLOGO COMERCIAL</td>
                <td className="py-3 px-3 text-center font-mono num-tabular">—</td>
                <td className="py-3 px-3 text-right font-mono num-tabular">{totalCatalogDozens} dz</td>
                <td className="py-3 px-3 text-right font-mono num-tabular">{totalCatalogPieces} pcs</td>
                <td className="py-3 px-4 text-right font-mono num-tabular text-cyan-300 print:text-slate-900">{formatCurrency(totalCatalogVolume)}</td>
                <td className="py-3 px-4 text-right font-mono num-tabular">100,0%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
