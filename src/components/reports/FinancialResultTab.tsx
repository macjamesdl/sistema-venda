import React from 'react';
import { Scale } from 'lucide-react';
import { FinancialMovement, Order, FinancialEntry, Product } from '../../types';
import { DateRangeFilter } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { buildFinancialResultData } from '../../lib/reportBuilders';

interface FinancialResultTabProps {
  orders: Order[];
  products?: Product[];
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  filter: DateRangeFilter;
}

export const FinancialResultTab: React.FC<FinancialResultTabProps> = ({
  orders,
  products,
  financialMovements,
  financialEntries,
  filter,
}) => {
  const {
    realRevenue,
    totalExpenses,
    netResult,
    prevLabel,
    prevReceipts,
    prevExpenses,
    prevNetResult,
    revenueDelta,
    revenueDeltaPercent,
    expensesDelta,
    expensesDeltaPercent,
    netDelta,
    netDeltaPercent,
    totalVolumeSuppliers,
    totalCommissionExpected,
    totalCommissionPending,
  } = buildFinancialResultData({
    orders,
    products,
    financialMovements,
    financialEntries,
    filter,
  });

  return (
    <div className="space-y-5">
      {/* Aviso Primordial de Auditoria */}
      <div
        style={{ background: 'var(--bg-anchor)' }}
        className="p-4 sm:p-5 rounded-[22px] text-white border border-cyan-500/20 space-y-2 print-avoid-break print:bg-slate-50 print:text-slate-900 print:border print:border-slate-300"
      >
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300 print:text-emerald-700">
          <Scale className="w-4 h-4" />
          <span>Equação Contábil da Representação Comercial</span>
        </div>
        <p className="text-xs text-slate-200 print:text-slate-700 leading-relaxed">
          <strong className="text-white print:text-slate-900">RECEITA REAL</strong> (Comissões efetivamente recebidas em caixa)
          <span className="text-rose-400 print:text-rose-700 font-bold"> — </span>
          <strong className="text-white print:text-slate-900">DESPESAS</strong> (Custos operacionais e despesas de viagem)
          <span className="text-cyan-300 print:text-emerald-700 font-bold"> = </span>
          <strong className="text-emerald-300 print:text-emerald-800 font-bold">RESULTADO LÍQUIDO DA SEU FORNECEDOR</strong>.
        </p>
        <p className="text-[11px] text-slate-300 print:text-slate-600 num-tabular">
          O faturamento bruto de {formatCurrency(totalVolumeSuppliers)} pertence exclusivamente ao Importador
          e não é somado à receita da representação.
        </p>
      </div>

      {/* Grid Principal dos 3 Pilares */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 print-avoid-break">
        {/* Pilar 1: Receita Real */}
        <div className="bg-[var(--bg-card)] rounded-[22px] p-5 border border-[var(--border-hairline)] space-y-2 transition-colors duration-300">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-emerald-500 font-bold uppercase tracking-wider">
            <span>Receita Real da Representação</span>
            <span className="bg-emerald-500/12 text-emerald-500 border border-emerald-500/25 px-2.5 py-0.5 rounded-full text-[10px] font-mono">
              Comissões Pagas
            </span>
          </div>

          <div className="text-2xl sm:text-3xl font-black text-emerald-500 num-tabular">
            {formatCurrency(realRevenue)}
          </div>

          <div className="text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between">
            <span>vs {prevLabel}:</span>
            <span className="font-bold num-tabular text-[var(--text-primary)]">
              {revenueDelta >= 0 ? `+${formatCurrency(revenueDelta)}` : formatCurrency(revenueDelta)}
            </span>
          </div>
        </div>

        {/* Pilar 2: Despesas */}
        <div className="bg-[var(--bg-card)] rounded-[22px] p-5 border border-[var(--border-hairline)] space-y-2 transition-colors duration-300">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-rose-500 font-bold uppercase tracking-wider">
            <span>Despesas Operacionais</span>
            <span className="bg-rose-500/12 text-rose-500 border border-rose-500/25 px-2.5 py-0.5 rounded-full text-[10px] font-mono">
              Custos Registrados
            </span>
          </div>

          <div className="text-2xl sm:text-3xl font-black text-rose-500 num-tabular">
            {formatCurrency(totalExpenses)}
          </div>

          <div className="text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between">
            <span>vs {prevLabel}:</span>
            <span className="font-bold num-tabular text-[var(--text-primary)]">
              {expensesDelta >= 0 ? `+${formatCurrency(expensesDelta)}` : formatCurrency(expensesDelta)}
            </span>
          </div>
        </div>

        {/* Pilar 3 (Card Âncora): Resultado Líquido */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="rounded-[22px] p-5 border border-cyan-500/30 shadow-sm space-y-2 text-white print:bg-slate-50 print:text-slate-900 print:border-slate-300"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs font-bold uppercase tracking-wider">
            <span className="text-cyan-300 print:text-slate-800">
              Resultado Líquido do Período
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono border ${
                netResult >= 0
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30 print:text-emerald-800'
                  : 'bg-rose-500/20 text-rose-300 border-rose-400/30 print:text-rose-800'
              }`}
            >
              {netResult >= 0 ? 'Superávit' : 'Déficit'}
            </span>
          </div>

          <div
            className={`text-2xl sm:text-3xl font-black num-tabular ${
              netResult >= 0 ? 'text-emerald-400 print:text-emerald-700' : 'text-rose-400 print:text-rose-700'
            }`}
          >
            {formatCurrency(netResult)}
          </div>

          <div className="text-xs text-slate-300 print:text-slate-600 pt-2 border-t border-white/10 print:border-slate-200 flex items-center justify-between">
            <span>Margem s/ Comissões:</span>
            <span className="font-bold num-tabular text-white print:text-slate-900">
              {realRevenue > 0 ? `${((netResult / realRevenue) * 100).toFixed(1).replace('.', ',')}%` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Demonstrativo Estruturado Comparativo */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        <div className="p-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Demonstrativo Comparativo de Resultado Financeiro
          </h3>
          <span className="text-xs text-[var(--text-secondary)]">
            Comparação: {filter.label} vs {prevLabel}
          </span>
        </div>

        {/* Mobile Comparative Cards */}
        <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)] text-xs">
          <div className="p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                Receita Real (Comissões)
              </span>
              <strong className="font-black font-mono num-tabular text-emerald-500 text-sm">
                {formatCurrency(realRevenue)}
              </strong>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] num-tabular">
              <span>Anterior: {formatCurrency(prevReceipts)}</span>
              <span className={revenueDelta >= 0 ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold'}>
                {revenueDelta >= 0 ? `+${formatCurrency(revenueDelta)}` : formatCurrency(revenueDelta)} ({revenueDeltaPercent.toFixed(1).replace('.', ',')}%)
              </span>
            </div>
          </div>

          <div className="p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                (-) Despesas Operacionais
              </span>
              <strong className="font-black font-mono num-tabular text-rose-500 text-sm">
                {formatCurrency(totalExpenses)}
              </strong>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] num-tabular">
              <span>Anterior: {formatCurrency(prevExpenses)}</span>
              <span className={expensesDelta >= 0 ? 'text-rose-500 font-semibold' : 'text-emerald-500 font-semibold'}>
                {expensesDelta >= 0 ? `+${formatCurrency(expensesDelta)}` : formatCurrency(expensesDelta)} ({expensesDeltaPercent.toFixed(1).replace('.', ',')}%)
              </span>
            </div>
          </div>

          <div className="p-4 bg-[var(--bg-subtle)] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--text-primary)]">(=) RESULTADO LÍQUIDO</span>
              <strong className={`font-black font-mono num-tabular text-sm ${netResult >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {formatCurrency(netResult)}
              </strong>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] num-tabular">
              <span>Anterior: {formatCurrency(prevNetResult)}</span>
              <span className={netDelta >= 0 ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold'}>
                {netDelta >= 0 ? `+${formatCurrency(netDelta)}` : formatCurrency(netDelta)} ({netDeltaPercent.toFixed(1).replace('.', ',')}%)
              </span>
            </div>
          </div>

          <div className="p-4 space-y-1.5 text-[11px] text-[var(--text-muted)]">
            <div className="flex justify-between gap-2">
              <span className="italic">* Comissões Previstas (Expectativa):</span>
              <strong className="font-mono num-tabular text-[var(--text-primary)]">{formatCurrency(totalCommissionExpected)}</strong>
            </div>
            <div className="flex justify-between gap-2">
              <span className="italic">* Comissões Pendentes (A Receber):</span>
              <strong className="font-mono num-tabular text-amber-500">{formatCurrency(totalCommissionPending)}</strong>
            </div>
          </div>
        </div>

        {/* Desktop & Print Table */}
        <div className="hidden md:block print:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[var(--text-muted)] font-bold uppercase text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Linha do Demonstrativo</th>
                <th className="py-3 px-4 text-right">Período Atual</th>
                <th className="py-3 px-4 text-right">Período Anterior</th>
                <th className="py-3 px-4 text-right">Variação (R$)</th>
                <th className="py-3 px-4 text-right">Variação (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {/* Linha 1: Receita Real */}
              <tr className="hover:bg-[var(--bg-card-hover)] transition-colors">
                <td className="py-3.5 px-4 font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                  <span>Receita Real (Comissões Recebidas)</span>
                </td>
                <td className="py-3.5 px-4 text-right font-black font-mono num-tabular text-emerald-500">
                  {formatCurrency(realRevenue)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular text-[var(--text-muted)]">
                  {formatCurrency(prevReceipts)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular font-semibold text-[var(--text-primary)]">
                  {revenueDelta >= 0 ? `+${formatCurrency(revenueDelta)}` : formatCurrency(revenueDelta)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular font-semibold">
                  {revenueDelta >= 0 ? (
                    <span className="text-emerald-500">+{revenueDeltaPercent.toFixed(1).replace('.', ',')}%</span>
                  ) : (
                    <span className="text-rose-500">{revenueDeltaPercent.toFixed(1).replace('.', ',')}%</span>
                  )}
                </td>
              </tr>

              {/* Linha 2: Despesas Operacionais */}
              <tr className="hover:bg-[var(--bg-card-hover)] transition-colors">
                <td className="py-3.5 px-4 font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                  <span>(-) Despesas Operacionais Realizadas</span>
                </td>
                <td className="py-3.5 px-4 text-right font-black font-mono num-tabular text-rose-500">
                  {formatCurrency(totalExpenses)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular text-[var(--text-muted)]">
                  {formatCurrency(prevExpenses)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular font-semibold text-[var(--text-primary)]">
                  {expensesDelta >= 0 ? `+${formatCurrency(expensesDelta)}` : formatCurrency(expensesDelta)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular font-semibold">
                  {expensesDelta >= 0 ? (
                    <span className="text-rose-500">+{expensesDeltaPercent.toFixed(1).replace('.', ',')}%</span>
                  ) : (
                    <span className="text-emerald-500">{expensesDeltaPercent.toFixed(1).replace('.', ',')}%</span>
                  )}
                </td>
              </tr>

              {/* Linha 3: Resultado Líquido */}
              <tr className="bg-[var(--bg-subtle)] font-bold border-t border-b border-[var(--border-hairline)]">
                <td className="py-3.5 px-4 text-[var(--text-primary)] text-sm">
                  (=) RESULTADO LÍQUIDO DA SEU FORNECEDOR
                </td>
                <td
                  className={`py-3.5 px-4 text-right font-black font-mono num-tabular text-sm ${
                    netResult >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {formatCurrency(netResult)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular text-[var(--text-secondary)]">
                  {formatCurrency(prevNetResult)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular text-[var(--text-primary)]">
                  {netDelta >= 0 ? `+${formatCurrency(netDelta)}` : formatCurrency(netDelta)}
                </td>
                <td className="py-3.5 px-4 text-right font-mono num-tabular">
                  {netDelta >= 0 ? (
                    <span className="text-emerald-500">+{netDeltaPercent.toFixed(1).replace('.', ',')}%</span>
                  ) : (
                    <span className="text-rose-500">{netDeltaPercent.toFixed(1).replace('.', ',')}%</span>
                  )}
                </td>
              </tr>

              {/* Linhas Informativas / Fora do DRE Real */}
              <tr className="text-[var(--text-muted)] text-[11px]">
                <td className="py-2.5 px-4 italic">
                  * Informativo: Comissões Previstas em Aberto (Expectativa)
                </td>
                <td className="py-2.5 px-4 text-right font-mono num-tabular text-[var(--text-secondary)]">
                  {formatCurrency(totalCommissionExpected)}
                </td>
                <td colSpan={3} className="py-2.5 px-4 text-[var(--text-muted)] italic">
                  (Não compõe receita em caixa até a liquidação)
                </td>
              </tr>

              <tr className="text-[var(--text-muted)] text-[11px]">
                <td className="py-2.5 px-4 italic">
                  * Informativo: Saldo de Comissões Pendentes (A Receber)
                </td>
                <td className="py-2.5 px-4 text-right font-mono num-tabular text-amber-500 font-semibold">
                  {formatCurrency(totalCommissionPending)}
                </td>
                <td colSpan={3} className="py-2.5 px-4 text-[var(--text-muted)] italic">
                  (Pendência financeira junto ao Importador)
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
