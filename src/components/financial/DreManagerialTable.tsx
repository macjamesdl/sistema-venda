import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Download, Layers } from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';
import {
  buildDreCsvContent,
  ManagerialDreReport,
} from '../../lib/financialInsights';

interface DreManagerialTableProps {
  dre: ManagerialDreReport;
}

export const DreManagerialTable: React.FC<DreManagerialTableProps> = ({ dre }) => {
  const [expensesExpanded, setExpensesExpanded] = useState(true);
  const [revenueExpanded, setRevenueExpanded] = useState(true);

  const handleExportCsv = () => {
    const csv = buildDreCsvContent(dre);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dre-gerencial-${dre.regime}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatSigned = (value: number) => {
    if (Math.abs(value) < 0.005) return 'R$ 0,00';
    return value < 0 ? `-${formatCurrency(Math.abs(value))}` : formatCurrency(value);
  };

  return (
    <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
              DRE Gerencial Mensal
            </h3>
            <span className="text-[11px] font-semibold text-cyan-500">
              · {dre.regime === 'caixa' ? 'Regime de Caixa' : 'Regime de Competência'}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {dre.regime === 'caixa'
              ? 'Resultado calculado sobre comissões efetivamente recebidas menos despesas pagas no mês.'
              : 'Resultado econômico calculado sobre a margem gerada (Venda - Custo) dos pedidos do mês menos despesas.'}
          </p>
        </div>

        {dre.months.length > 0 && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] text-xs font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-cyan-500" />
            <span>Exportar DRE (CSV)</span>
          </button>
        )}
      </div>

      {dre.months.length === 0 ? (
        <div className="py-12 text-center space-y-2 px-4">
          <Layers className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Sem movimentação suficiente para montar o DRE neste período
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            Assim que houver pedidos ativos, comissões ou despesas no período selecionado, o demonstrativo mês a mês aparecerá aqui.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse min-w-[640px]">
            <thead>
              <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-3 px-4 text-left sticky left-0 bg-[var(--bg-card)] z-10 min-w-[230px]">
                  Estrutura Gerencial
                </th>
                {dre.months.map((m) => (
                  <th key={m.key} className="py-3 px-3 text-right num-tabular whitespace-nowrap">
                    {m.label}
                  </th>
                ))}
                <th className="py-3 px-4 text-right num-tabular whitespace-nowrap text-[var(--text-primary)] border-l border-[var(--border-hairline)]">
                  Total
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[var(--border-hairline)]">
              {/* Group 1: Receita Bruta & Margem (Collapsible) */}
              <tr className="hover:bg-[var(--bg-card-hover)] transition-colors">
                <td className="py-2.5 px-4 font-bold text-[var(--text-primary)] sticky left-0 bg-[var(--bg-card)] z-10">
                  <button
                    type="button"
                    onClick={() => setRevenueExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-left cursor-pointer hover:text-cyan-500 transition-colors"
                  >
                    {revenueExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    )}
                    <span>(+) Receita Bruta de Vendas</span>
                  </button>
                </td>
                {dre.months.map((m) => (
                  <td key={m.key} className="py-2.5 px-3 text-right font-semibold text-[var(--text-primary)] num-tabular whitespace-nowrap">
                    {formatCurrency(m.grossSales)}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-bold text-[var(--text-primary)] num-tabular whitespace-nowrap bg-[var(--bg-subtle)] border-l border-[var(--border-hairline)]">
                  {formatCurrency(dre.totals.grossSales)}
                </td>
              </tr>

              {revenueExpanded && (
                <>
                  <tr className="hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] transition-colors">
                    <td className="py-2 pl-9 pr-4 sticky left-0 bg-[var(--bg-card)] z-10">
                      (-) Custo dos Produtos (Fornecedor)
                    </td>
                    {dre.months.map((m) => (
                      <td key={m.key} className="py-2 px-3 text-right num-tabular whitespace-nowrap">
                        {formatSigned(-m.supplierCost)}
                      </td>
                    ))}
                    <td className="py-2 px-4 text-right font-medium num-tabular whitespace-nowrap bg-[var(--bg-subtle)] border-l border-[var(--border-hairline)]">
                      {formatSigned(-dre.totals.supplierCost)}
                    </td>
                  </tr>

                  <tr className="bg-[var(--bg-subtle)] font-bold text-[var(--text-primary)]">
                    <td className="py-2.5 px-4 sticky left-0 bg-[var(--bg-card)] z-10">
                      (=) Margem Bruta (Venda - Custo)
                    </td>
                    {dre.months.map((m) => (
                      <td key={m.key} className="py-2.5 px-3 text-right num-tabular whitespace-nowrap">
                        <div>{formatCurrency(m.grossMargin)}</div>
                        <div className="text-[10px] font-medium text-cyan-500 num-tabular">
                          {m.marginPercent.toFixed(1).replace('.', ',')}%
                        </div>
                      </td>
                    ))}
                    <td className="py-2.5 px-4 text-right num-tabular whitespace-nowrap border-l border-[var(--border-hairline)]">
                      <div>{formatCurrency(dre.totals.grossMargin)}</div>
                      <div className="text-[10px] font-semibold text-cyan-500 num-tabular">
                        {dre.totals.marginPercent.toFixed(1).replace('.', ',')}%
                      </div>
                    </td>
                  </tr>
                </>
              )}

              {/* Regime de Caixa Timing Bridge */}
              {dre.regime === 'caixa' && (
                <>
                  <tr className="hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] transition-colors">
                    <td className="py-2 pl-9 pr-4 sticky left-0 bg-[var(--bg-card)] z-10">
                      (+/-) Diferença de Caixa (Recebido - Gerado)
                    </td>
                    {dre.months.map((m) => (
                      <td
                        key={m.key}
                        className={`py-2 px-3 text-right num-tabular whitespace-nowrap ${
                          m.cashTimingGap < 0 ? 'text-amber-500' : 'text-emerald-500'
                        }`}
                      >
                        {formatSigned(m.cashTimingGap)}
                      </td>
                    ))}
                    <td
                      className={`py-2 px-4 text-right font-semibold num-tabular whitespace-nowrap bg-[var(--bg-subtle)] border-l border-[var(--border-hairline)] ${
                        dre.totals.cashTimingGap < 0 ? 'text-amber-500' : 'text-emerald-500'
                      }`}
                    >
                      {formatSigned(dre.totals.cashTimingGap)}
                    </td>
                  </tr>

                  <tr className="bg-cyan-500/8 font-bold text-cyan-500">
                    <td className="py-2.5 px-4 sticky left-0 bg-[var(--bg-card)] z-10 text-cyan-500">
                      (=) Comissões Efetivamente Recebidas
                    </td>
                    {dre.months.map((m) => (
                      <td key={m.key} className="py-2.5 px-3 text-right num-tabular whitespace-nowrap">
                        {formatCurrency(m.receivedCommissions)}
                      </td>
                    ))}
                    <td className="py-2.5 px-4 text-right num-tabular whitespace-nowrap border-l border-[var(--border-hairline)]">
                      {formatCurrency(dre.totals.receivedCommissions)}
                    </td>
                  </tr>
                </>
              )}

              {/* Group 2: Despesas Operacionais (Collapsible by Category) */}
              <tr className="hover:bg-[var(--bg-card-hover)] transition-colors">
                <td className="py-2.5 px-4 font-bold text-rose-500 sticky left-0 bg-[var(--bg-card)] z-10">
                  <button
                    type="button"
                    onClick={() => setExpensesExpanded((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-left cursor-pointer hover:text-rose-400"
                  >
                    {expensesExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    <span>(-) Despesas Operacionais de Campo</span>
                  </button>
                </td>
                {dre.months.map((m) => (
                  <td key={m.key} className="py-2.5 px-3 text-right font-semibold text-rose-500 num-tabular whitespace-nowrap">
                    {formatSigned(-m.totalExpenses)}
                  </td>
                ))}
                <td className="py-2.5 px-4 text-right font-bold text-rose-500 num-tabular whitespace-nowrap bg-[var(--bg-subtle)] border-l border-[var(--border-hairline)]">
                  {formatSigned(-dre.totals.totalExpenses)}
                </td>
              </tr>

              {expensesExpanded &&
                dre.expenseCategories.map((cat) => (
                  <tr key={cat} className="hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] transition-colors">
                    <td className="py-2 pl-9 pr-4 sticky left-0 bg-[var(--bg-card)] z-10 truncate max-w-[240px]">
                      {cat}
                    </td>
                    {dre.months.map((m) => {
                      const val = m.expensesByCategory[cat] || 0;
                      return (
                        <td key={m.key} className="py-2 px-3 text-right num-tabular whitespace-nowrap">
                          {val > 0 ? formatSigned(-val) : <span className="text-[var(--text-muted)]">—</span>}
                        </td>
                      );
                    })}
                    <td className="py-2 px-4 text-right font-medium num-tabular whitespace-nowrap bg-[var(--bg-subtle)] border-l border-[var(--border-hairline)]">
                      {formatSigned(-(dre.totals.expensesByCategory[cat] || 0))}
                    </td>
                  </tr>
                ))}

              {/* Bottom Line Anchor Row: Resultado Líquido Operacional */}
              <tr
                style={{ background: 'var(--bg-anchor)' }}
                className="text-white font-bold"
              >
                <td className="py-3.5 px-4 sticky left-0 bg-[#0B192C] z-10">
                  (=) Resultado Líquido Operacional
                </td>
                {dre.months.map((m) => (
                  <td
                    key={m.key}
                    className={`py-3.5 px-3 text-right num-tabular whitespace-nowrap ${
                      m.netResult >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <div>{formatSigned(m.netResult)}</div>
                    <div className="text-[10px] font-medium text-slate-300/80 num-tabular">
                      {m.netPercentOfSales.toFixed(1).replace('.', ',')}% s/ vendas
                    </div>
                  </td>
                ))}
                <td
                  className={`py-3.5 px-4 text-right num-tabular whitespace-nowrap bg-white/8 border-l border-white/10 ${
                    dre.totals.netResult >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  <div>{formatSigned(dre.totals.netResult)}</div>
                  <div className="text-[10px] font-medium text-slate-300/80 num-tabular">
                    {dre.totals.netPercentOfSales.toFixed(1).replace('.', ',')}% s/ vendas
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
