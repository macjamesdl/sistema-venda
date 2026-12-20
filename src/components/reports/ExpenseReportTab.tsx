import React, { useState } from 'react';
import {
  Fuel,
  Utensils,
  Hotel,
  Car,
  Tag,
  Info
} from 'lucide-react';
import { FinancialMovement, FinancialEntry } from '../../types';
import { DateRangeFilter } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { formatDateBR } from '../../lib/dateFilters';
import { buildExpensesReportData } from '../../lib/reportBuilders';

interface ExpenseReportTabProps {
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  filter: DateRangeFilter;
  selectedCategory?: string;
  onChangeSelectedCategory?: (cat: string) => void;
}

export const ExpenseReportTab: React.FC<ExpenseReportTabProps> = ({
  financialMovements,
  financialEntries,
  filter,
  selectedCategory: controlledCategory,
  onChangeSelectedCategory,
}) => {
  const [localCategory, setLocalCategory] = useState<string>('all');
  const selectedCategory = controlledCategory ?? localCategory;
  const setSelectedCategory = (cat: string) => {
    setLocalCategory(cat);
    onChangeSelectedCategory?.(cat);
  };

  const {
    allExpenses,
    categoryTotals,
    totalExpenses,
    filteredList,
  } = buildExpensesReportData({
    financialMovements,
    financialEntries,
    filter,
    selectedCategory,
  });

  const getCategoryIcon = (cat: string) => {
    switch (cat.toLowerCase()) {
      case 'combustível':
        return <Fuel className="w-4 h-4 text-amber-500" />;
      case 'alimentação':
        return <Utensils className="w-4 h-4 text-emerald-500" />;
      case 'hospedagem':
        return <Hotel className="w-4 h-4 text-indigo-400" />;
      case 'pedágio':
      case 'transporte':
        return <Car className="w-4 h-4 text-cyan-500" />;
      default:
        return <Tag className="w-4 h-4 text-[var(--text-muted)]" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Box de Informação */}
      <div className="p-4 rounded-[22px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-start gap-3 text-xs print-avoid-break transition-colors duration-300">
        <Info className="w-4 h-4 text-cyan-500 mt-0.5 shrink-0" />
        <div className="text-[var(--text-secondary)] leading-relaxed">
          <strong className="font-semibold text-[var(--text-primary)]">Despesas Operacionais Reais: </strong>
          Este demonstrativo considera <strong className="text-[var(--text-primary)]">exclusivamente</strong> os lançamentos de custos operacionais e de viagem
          efetivamente cadastrados pela <strong className="text-[var(--text-primary)]">Seu Fornecedor</strong>. Nenhum valor estimado, presumido ou fictício é incluído.
        </div>
      </div>

      {/* KPI Geral de Despesas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 print-avoid-break">
        {/* Card Âncora */}
        <div
          className="p-3.5 sm:p-5 rounded-[22px] border border-cyan-500/25 shadow-lg min-w-0 transition-colors duration-300 print:bg-slate-50 print:border-slate-300 print:shadow-none"
          style={{ background: 'var(--bg-anchor)' }}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 block print:text-slate-600">
            Total de Despesas Operacionais
          </span>
          <div className="text-lg sm:text-2xl font-black text-rose-400 mt-1 num-tabular truncate print:text-rose-600">
            {formatCurrency(totalExpenses)}
          </div>
          <span className="text-xs text-slate-300 mt-1 block num-tabular print:text-slate-500">
            {allExpenses.length} lançamentos no período
          </span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-5 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Maior Centro de Custo
          </span>
          <div className="text-base sm:text-lg font-bold text-[var(--text-primary)] mt-1 truncate">
            {Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Nenhuma'}
          </div>
          <span className="text-xs text-rose-500 font-semibold mt-1 block num-tabular">
            {formatCurrency(Object.entries(categoryTotals).sort((a, b) => b[1] - a[1])[0]?.[1] || 0)}
          </span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-5 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Média por Lançamento
          </span>
          <div className="text-lg sm:text-2xl font-black text-[var(--text-primary)] mt-1 num-tabular truncate">
            {formatCurrency(allExpenses.length > 0 ? totalExpenses / allExpenses.length : 0)}
          </div>
          <span className="text-xs text-[var(--text-muted)] mt-1 block">Custo médio unitário</span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-5 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Impacto no Resultado
          </span>
          <div className="text-xs sm:text-sm font-semibold text-[var(--text-secondary)] mt-1 leading-snug">
            Deduzido diretamente do resultado líquido da representação comercial.
          </div>
        </div>
      </div>

      {/* Distribuição por Categoria de Despesa */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 print-avoid-break transition-colors duration-300">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-hairline)]">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Despesas por Categoria Operacional
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Participação de cada categoria nos gastos totais do período
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-[var(--text-primary)] num-tabular">
            Total: {formatCurrency(totalExpenses)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {Object.entries(categoryTotals).map(([cat, amt]) => {
            const percent = totalExpenses > 0 ? (amt / totalExpenses) * 100 : 0;
            const isSelected = selectedCategory === cat;
            return (
              <div
                key={cat}
                onClick={() => setSelectedCategory(isSelected ? 'all' : cat)}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-cyan-500/50 bg-cyan-500/10'
                    : 'border-[var(--border-hairline)] hover:border-cyan-500/30 bg-[var(--bg-subtle)]'
                }`}
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                    {getCategoryIcon(cat)}
                    <span>{cat}</span>
                  </div>
                  <span className="font-mono font-bold text-[var(--text-primary)] num-tabular">
                    {formatCurrency(amt)}
                  </span>
                </div>

                <div className="w-full bg-[var(--bg-input)] h-1.5 rounded-full overflow-hidden mb-1">
                  <div
                    className="bg-gradient-to-r from-cyan-500 to-blue-600 h-full rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] num-tabular">
                  <span>{percent.toFixed(1).replace('.', ',')}% do total</span>
                  {isSelected && (
                    <span className="font-semibold text-cyan-500">Filtro aplicado</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Histórico Detalhado de Lançamentos de Despesas */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        <div className="p-3.5 sm:p-4 border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Histórico de Lançamentos de Despesas
            </h3>
            {selectedCategory !== 'all' && (
              <span className="text-[11px] bg-cyan-500/10 text-cyan-500 border border-cyan-500/20 px-2.5 py-0.5 rounded-full font-medium">
                Filtrado por: {selectedCategory}
              </span>
            )}
          </div>
          {selectedCategory !== 'all' && (
            <button
              onClick={() => setSelectedCategory('all')}
              className="text-xs text-cyan-500 hover:text-cyan-400 underline font-semibold cursor-pointer print:hidden"
            >
              Ver todas as categorias
            </button>
          )}
        </div>

        {filteredList.length === 0 ? (
          <div className="py-12 text-center text-xs text-[var(--text-muted)]">
            Nenhuma despesa operacional cadastrada para este período.
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
              {filteredList.map((exp) => (
                <div key={exp.id} className="p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                        {getCategoryIcon(exp.category)}
                        <span>{exp.category}</span>
                      </span>
                      <div className="font-bold text-[var(--text-primary)] mt-1">{exp.description}</div>
                      {exp.notes && <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{exp.notes}</div>}
                    </div>
                    <strong className="font-black font-mono num-tabular text-rose-500 text-sm shrink-0">
                      {formatCurrency(exp.amount)}
                    </strong>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[var(--text-muted)] pt-1">
                    <span>{formatDateBR(exp.date)} • {exp.paymentMethod || 'Cartão / PIX'}</span>
                    <span>{exp.responsiblePerson || 'Seu Fornecedor'}</span>
                  </div>
                </div>
              ))}
              <div
                className="p-3.5 border-t border-cyan-500/20 flex items-center justify-between gap-2 text-xs font-bold text-white"
                style={{ background: 'var(--bg-anchor)' }}
              >
                <span>
                  TOTAL DE DESPESAS {selectedCategory !== 'all' ? `(${selectedCategory.toUpperCase()})` : ''}
                </span>
                <span className="font-black font-mono num-tabular text-rose-400 text-sm shrink-0">
                  {formatCurrency(filteredList.reduce((sum, e) => sum + e.amount, 0))}
                </span>
              </div>
            </div>

            {/* Desktop & Print Table */}
            <div className="hidden md:block print:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Data</th>
                    <th className="py-3 px-3">Categoria</th>
                    <th className="py-3 px-4">Descrição da Despesa</th>
                    <th className="py-3 px-3">Forma de Pagamento</th>
                    <th className="py-3 px-3">Responsável</th>
                    <th className="py-3 px-4 text-right">Valor Registrado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredList.map((exp) => (
                    <tr key={exp.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                      <td className="py-3 px-4 font-medium text-[var(--text-secondary)] num-tabular">
                        {formatDateBR(exp.date)}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)]">
                          {getCategoryIcon(exp.category)}
                          <span>{exp.category}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[var(--text-primary)]">{exp.description}</div>
                        {exp.notes && (
                          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{exp.notes}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)]">
                        {exp.paymentMethod || 'Cartão / PIX'}
                      </td>
                      <td className="py-3 px-3 text-[var(--text-secondary)]">
                        {exp.responsiblePerson || 'Seu Fornecedor'}
                      </td>
                      <td className="py-3 px-4 text-right font-black font-mono num-tabular text-rose-500 text-sm">
                        {formatCurrency(exp.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot
                  className="font-bold border-t border-cyan-500/20 text-white print:bg-slate-50 print:text-slate-900 print:border-slate-300"
                  style={{ background: 'var(--bg-anchor)' }}
                >
                  <tr>
                    <td colSpan={5} className="py-3 px-4">
                      TOTAL DE DESPESAS {selectedCategory !== 'all' ? `(${selectedCategory.toUpperCase()})` : ''}
                    </td>
                    <td className="py-3 px-4 text-right font-black font-mono num-tabular text-rose-400 print:text-rose-600 text-sm">
                      {formatCurrency(filteredList.reduce((sum, e) => sum + e.amount, 0))}
                    </td>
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
