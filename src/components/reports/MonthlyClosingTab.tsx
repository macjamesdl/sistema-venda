import React, { useState } from 'react';
import {
  Calendar,
  TrendingUp,
  TrendingDown,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import { Order, FinancialMovement, FinancialEntry, Product } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { exportMonthlyClosingToExcel } from '../../lib/exportUtils';
import { getMonthNameBR, formatDateBR } from '../../lib/dateFilters';
import { buildMonthlyClosingData } from '../../lib/reportBuilders';
import { CashSplitCard } from '../financial/CashSplitCard';

interface MonthlyClosingTabProps {
  orders: Order[];
  products?: Product[];
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  onPrintPdf: () => void;
  selectedMonth?: number;
  selectedYear?: number;
  onChangeMonth?: (month: number) => void;
  onChangeYear?: (year: number) => void;
}

export const MonthlyClosingTab: React.FC<MonthlyClosingTabProps> = ({
  orders,
  products,
  financialMovements,
  financialEntries,
  onPrintPdf,
  selectedMonth: controlledMonth,
  selectedYear: controlledYear,
  onChangeMonth,
  onChangeYear,
}) => {
  // Padrão: Outubro de 2026 (mês dos pedidos históricos 1001 a 1006)
  const [localMonth, setLocalMonth] = useState<number>(10);
  const [localYear, setLocalYear] = useState<number>(2026);

  const selectedMonth = controlledMonth ?? localMonth;
  const selectedYear = controlledYear ?? localYear;

  const setSelectedMonth = (m: number) => {
    setLocalMonth(m);
    onChangeMonth?.(m);
  };

  const setSelectedYear = (y: number) => {
    setLocalYear(y);
    onChangeYear?.(y);
  };

  const { closingData, monthReceipts } = buildMonthlyClosingData({
    orders,
    products,
    financialMovements,
    financialEntries,
    month: selectedMonth,
    year: selectedYear,
  });

  const {
    commercial: {
      ordersCount: commercialOrdersCount,
      totalVolume: commercialTotalVolume,
      clientsCount,
      productsCount,
      totalDozens,
      totalPieces,
      avgTicket,
    },
    financial: {
      commissionExpected,
      commissionReceived,
      commissionPending,
      operatingExpenses,
      netResult,
    },
    pendencies: {
      ordersToVerifyCount,
      ordersToVerifyVolume,
      awaitingClientPaymentCount,
      awaitingClientPaymentVolume,
      awaitingCommissionCount,
      awaitingCommissionAmount,
      divergenceOrdersCount,
      divergenceOrdersVolume,
    },
    comparison: {
      prevMonthName,
      prevSalesVolume,
      salesVolumeDelta,
      salesVolumeDeltaPercent,
      prevCommissionReceived,
      commissionReceivedDelta,
      commissionReceivedDeltaPercent,
      prevExpenses,
      expensesDelta,
      expensesDeltaPercent,
      prevNetResult,
      netResultDelta,
      netResultDeltaPercent,
    },
  } = closingData;

  const handleExportExcel = () => {
    exportMonthlyClosingToExcel(closingData, monthReceipts);
  };

  return (
    <div className="space-y-5">
      {/* Seletor de Mês e Ano & Ações de Exportação */}
      <div className="bg-[var(--bg-card)] p-4 rounded-[22px] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 print:hidden transition-colors duration-300">
        <div className="flex items-center gap-3">
          <div
            style={{ background: 'var(--bg-anchor)' }}
            className="p-2.5 rounded-2xl text-cyan-300 border border-cyan-500/25 shrink-0"
          >
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-[var(--text-primary)] tracking-tight">
              Fechamento Mensal Consolidado
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Demonstrativo de apuração comercial e financeira da representação
            </p>
          </div>
        </div>

        {/* Controles de Período e Exportação */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
          {/* Seletor de Mês */}
          <select
            aria-label="Selecionar mês do fechamento"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(Number(e.target.value))}
            className="px-3.5 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-xs font-bold text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-all"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => (
              <option key={m} value={m}>
                {getMonthNameBR(m)}
              </option>
            ))}
          </select>

          {/* Seletor de Ano */}
          <select
            aria-label="Selecionar ano do fechamento"
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="px-3.5 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-xs font-bold text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-all"
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            onClick={handleExportExcel}
            className="px-4 py-2 sm:py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Exportar XLSX</span>
          </button>

          <button
            onClick={onPrintPdf}
            className="px-4 py-2 sm:py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* Cabeçalho do Fechamento (Card Âncora) */}
      <div
        style={{ background: 'var(--bg-anchor)' }}
        className="p-5 rounded-[22px] text-white border border-cyan-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print-avoid-break print:bg-slate-50 print:text-slate-900 print:border print:border-slate-300"
      >
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-cyan-300 print:text-emerald-700 font-bold block mb-1">
            DEMONSTRATIVO OFICIAL DE FECHAMENTO
          </span>
          <h2 className="text-lg sm:text-xl font-black">
            {closingData.monthName.toUpperCase()} / {closingData.year}
          </h2>
          <span className="text-xs text-slate-300 print:text-slate-700">
            Empresa Representante: <strong>Seu Fornecedor</strong> · Parceiro: <strong>Importador</strong>
          </span>
        </div>

        <div className="text-left sm:text-right pt-2 sm:pt-0 border-t border-white/10 sm:border-t-0">
          <span className="text-[10px] text-slate-300 print:text-slate-600 block uppercase">Resultado Líquido do Mês</span>
          <span
            className={`text-xl sm:text-2xl font-black num-tabular font-mono ${
              netResult >= 0 ? 'text-emerald-400 print:text-emerald-700' : 'text-rose-400 print:text-rose-700'
            }`}
          >
            {formatCurrency(netResult)}
          </span>
        </div>
      </div>

      {/* SEÇÃO A: MOVIMENTAÇÃO COMERCIAL */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 print-avoid-break transition-colors duration-300">
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-cyan-500/15 border border-cyan-500/25 text-cyan-500 font-black text-xs flex items-center justify-center shrink-0">
              A
            </span>
            <h3 className="font-bold text-sm text-[var(--text-primary)] uppercase tracking-wide">
              Movimentação Comercial do Mês
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted)]">Data de realização dos pedidos</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Pedidos Realizados</span>
            <span className="text-lg sm:text-xl font-black text-[var(--text-primary)] num-tabular block mt-1">
              {commercialOrdersCount}
            </span>
            <span className="text-[10px] text-[var(--text-muted)]">pedidos no mês</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] col-span-2 min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">
              Volume Comercial Faturado (Fornecedor)
            </span>
            <span className="text-lg sm:text-xl font-black text-[var(--text-primary)] num-tabular block mt-1 truncate">
              {formatCurrency(commercialTotalVolume)}
            </span>
            <span className="text-[10px] text-[var(--text-muted)]">Total vendido ao cliente</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Clientes Atendidos</span>
            <span className="text-lg sm:text-xl font-black text-[var(--text-primary)] num-tabular block mt-1">
              {clientsCount}
            </span>
            <span className="text-[10px] text-[var(--text-muted)]">compradores ativos</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Volume em Dúzias</span>
            <span className="text-lg sm:text-xl font-black text-[var(--text-primary)] num-tabular block mt-1">
              {totalDozens} dz
            </span>
            <span className="text-[10px] text-[var(--text-muted)] num-tabular">{totalPieces} peças (12/dz)</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] col-span-2 sm:col-span-1 min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Ticket Médio</span>
            <span className="text-lg sm:text-xl font-black text-cyan-500 num-tabular block mt-1 truncate">
              {formatCurrency(avgTicket)}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] num-tabular">{productsCount} SKUs distintos</span>
          </div>
        </div>
      </div>

      {/* SEÇÃO B: MOVIMENTAÇÃO FINANCEIRA */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 transition-colors duration-300">
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-3 border-b border-[var(--border-hairline)] print-avoid-break">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-500 font-black text-xs flex items-center justify-center shrink-0">
              B
            </span>
            <h3 className="font-bold text-sm text-[var(--text-primary)] uppercase tracking-wide">
              Movimentação Financeira da Representação
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted)]">Apuração exclusiva por data efetiva de repasse</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 print-avoid-break">
          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Comissões Previstas</span>
            <span className="text-base sm:text-xl font-black text-[var(--text-primary)] num-tabular block mt-1 truncate">
              {formatCurrency(commissionExpected)}
            </span>
            <span className="text-[10px] text-[var(--text-muted)]">Expectativa dos pedidos do mês</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 min-w-0">
            <span className="text-[11px] text-emerald-500 font-semibold block">
              Comissões Recebidas (Receita Real)
            </span>
            <span className="text-base sm:text-xl font-black text-emerald-500 num-tabular block mt-1 truncate">
              {formatCurrency(commissionReceived)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] font-medium num-tabular">
              {monthReceipts.length} repasse(s) efetivado(s) no mês
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 min-w-0">
            <span className="text-[11px] text-amber-500 font-semibold block">Comissões Pendentes</span>
            <span className="text-base sm:text-xl font-black text-amber-500 num-tabular block mt-1 truncate">
              {formatCurrency(commissionPending)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] font-medium">Aguardando repasse</span>
          </div>

          <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 min-w-0">
            <span className="text-[11px] text-rose-500 font-semibold block">Despesas Operacionais</span>
            <span className="text-base sm:text-xl font-black text-rose-500 num-tabular block mt-1 truncate">
              {formatCurrency(operatingExpenses)}
            </span>
            <span className="text-[10px] text-[var(--text-secondary)] font-medium">Custos registrados no mês</span>
          </div>

          <div
            style={{ background: 'var(--bg-anchor)' }}
            className="p-3.5 rounded-2xl border border-cyan-500/25 col-span-2 lg:col-span-1 min-w-0 text-white print:bg-slate-100 print:text-slate-900"
          >
            <span className="text-[11px] font-bold block text-cyan-300 print:text-slate-700">
              Resultado Líquido
            </span>
            <span
              className={`text-lg sm:text-xl font-black num-tabular block mt-1 truncate ${
                netResult >= 0 ? 'text-emerald-400 print:text-emerald-700' : 'text-rose-400 print:text-rose-700'
              }`}
            >
              {formatCurrency(netResult)}
            </span>
            <span className="text-[10px] text-slate-300 print:text-slate-600">Receita Real - Despesas</span>
          </div>
        </div>

        {/* Detalhamento transparente dos repasses efetivados no mês (parciais / múltiplos) */}
        {monthReceipts.length > 0 && (
          <div className="pt-3 border-t border-[var(--border-hairline)]">
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-500">
                Repasses de Comissão Recebidos em {closingData.monthName}/{closingData.year} (Data Efetiva)
              </span>
              <span className="text-[11px] font-mono font-bold text-emerald-500 num-tabular">
                Total: {formatCurrency(commissionReceived)}
              </span>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)] rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
              {monthReceipts.map((r) => (
                <div key={r.id} className="p-3 space-y-1 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--text-primary)] block truncate">{r.clientName || 'Representação'}</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {formatDateBR(r.date)} • {r.orderNumber ? `#${r.orderNumber}` : 'Avulso'} • {r.paymentMethod || 'PIX'}
                      </span>
                    </div>
                    <strong className="font-mono font-bold text-emerald-500 num-tabular shrink-0">
                      {formatCurrency(r.amount)}
                    </strong>
                  </div>
                  {r.description && <p className="text-[11px] text-[var(--text-secondary)]">{r.description}</p>}
                </div>
              ))}
            </div>

            {/* Desktop & Print Table */}
            <div className="hidden md:block print:block overflow-x-auto rounded-2xl border border-[var(--border-hairline)]">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--bg-subtle)] text-[10px] uppercase text-[var(--text-muted)] font-bold border-b border-[var(--border-hairline)]">
                  <tr>
                    <th className="py-2.5 px-3">Data Efetiva</th>
                    <th className="py-2.5 px-3">Pedido</th>
                    <th className="py-2.5 px-3">Cliente</th>
                    <th className="py-2.5 px-3">Descrição</th>
                    <th className="py-2.5 px-3">Forma</th>
                    <th className="py-2.5 px-3 text-right">Valor Recebido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {monthReceipts.map((r) => (
                    <tr key={r.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                      <td className="py-2.5 px-3 font-medium text-[var(--text-secondary)] num-tabular">{formatDateBR(r.date)}</td>
                      <td className="py-2.5 px-3 font-mono font-bold text-[var(--text-primary)]">
                        {r.orderNumber ? `#${r.orderNumber}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[var(--text-primary)]">{r.clientName || 'Representação'}</td>
                      <td className="py-2.5 px-3 text-[var(--text-secondary)]">{r.description}</td>
                      <td className="py-2.5 px-3 text-[var(--text-muted)]">{r.paymentMethod || 'PIX / Transferência'}</td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-500 num-tabular">
                        {formatCurrency(r.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* SEÇÃO C: PENDÊNCIAS COMERCIAIS & FINANCEIRAS */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 print-avoid-break transition-colors duration-300">
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-500/25 text-amber-500 font-black text-xs flex items-center justify-center shrink-0">
              C
            </span>
            <h3 className="font-bold text-sm text-[var(--text-primary)] uppercase tracking-wide">
              Pendências e Itens a Conferir do Período
            </h3>
          </div>
          <span className="text-xs text-amber-500 font-semibold">Acompanhamento e Auditoria</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-semibold text-[var(--text-secondary)] truncate">Pedidos a Conferir</span>
              <span className="font-mono bg-[var(--bg-card)] border border-[var(--border-hairline)] px-2 py-0.5 rounded-full text-[10px] text-[var(--text-primary)] font-bold shrink-0 num-tabular">
                {ordersToVerifyCount}
              </span>
            </div>
            <div className="text-base sm:text-lg font-black text-[var(--text-primary)] num-tabular truncate">
              {formatCurrency(ordersToVerifyVolume)}
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">
              Pedidos históricos em conferência inicial
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-semibold text-[var(--text-secondary)] truncate">Pagamentos Pendentes</span>
              <span className="font-mono bg-amber-500/15 border border-amber-500/25 px-2 py-0.5 rounded-full text-[10px] text-amber-500 font-bold shrink-0 num-tabular">
                {awaitingClientPaymentCount}
              </span>
            </div>
            <div className="text-base sm:text-lg font-black text-[var(--text-primary)] num-tabular truncate">
              {formatCurrency(awaitingClientPaymentVolume)}
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">
              Ainda não confirmados pelo fornecedor
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-semibold text-[var(--text-secondary)] truncate">Comissões a Repassar</span>
              <span className="font-mono bg-cyan-500/15 border border-cyan-500/25 px-2 py-0.5 rounded-full text-[10px] text-cyan-500 font-bold shrink-0 num-tabular">
                {awaitingCommissionCount}
              </span>
            </div>
            <div className="text-base sm:text-lg font-black text-amber-500 num-tabular truncate">
              {formatCurrency(awaitingCommissionAmount)}
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">
              Devidas pelo Importador
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] min-w-0">
            <div className="flex items-center justify-between gap-1 text-xs mb-1">
              <span className="font-semibold text-[var(--text-secondary)] truncate">Divergências</span>
              <span className="font-mono bg-rose-500/15 border border-rose-500/25 px-2 py-0.5 rounded-full text-[10px] text-rose-500 font-bold shrink-0 num-tabular">
                {divergenceOrdersCount}
              </span>
            </div>
            <div className="text-base sm:text-lg font-black text-[var(--text-primary)] num-tabular truncate">
              {formatCurrency(divergenceOrdersVolume)}
            </div>
            <span className="text-[10px] text-[var(--text-muted)]">
              Diferença entre pedido e nota fiscal
            </span>
          </div>
        </div>
      </div>

      {/* SEÇÃO D: ANÁLISE COMPARATIVA COM O MÊS ANTERIOR */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 print-avoid-break transition-colors duration-300">
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-blue-500/15 border border-blue-500/25 text-blue-400 font-black text-xs flex items-center justify-center shrink-0">
              D
            </span>
            <h3 className="font-bold text-sm text-[var(--text-primary)] uppercase tracking-wide">
              Análise Comparativa com {prevMonthName.toUpperCase()}
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted)]">Deltas nominais e percentuais</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {/* Delta Vendas */}
          <div className="p-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Vendas Fornecedor</span>
            <div className="text-base font-black text-[var(--text-primary)] num-tabular mt-1">
              {formatCurrency(commercialTotalVolume)}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 font-semibold num-tabular">
              {salesVolumeDelta >= 0 ? (
                <span className="text-emerald-500 flex items-center">
                  <TrendingUp className="w-3.5 h-3.5 mr-0.5" />
                  +{formatCurrency(salesVolumeDelta)} ({salesVolumeDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              ) : (
                <span className="text-rose-500 flex items-center">
                  <TrendingDown className="w-3.5 h-3.5 mr-0.5" />
                  {formatCurrency(salesVolumeDelta)} ({salesVolumeDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              )}
            </div>
            <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 num-tabular">
              vs {formatCurrency(prevSalesVolume)}
            </span>
          </div>

          {/* Delta Comissões Recebidas */}
          <div className="p-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Comissões Recebidas</span>
            <div className="text-base font-black text-emerald-500 num-tabular mt-1">
              {formatCurrency(commissionReceived)}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 font-semibold num-tabular">
              {commissionReceivedDelta >= 0 ? (
                <span className="text-emerald-500 flex items-center">
                  <TrendingUp className="w-3.5 h-3.5 mr-0.5" />
                  +{formatCurrency(commissionReceivedDelta)} ({commissionReceivedDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              ) : (
                <span className="text-rose-500 flex items-center">
                  <TrendingDown className="w-3.5 h-3.5 mr-0.5" />
                  {formatCurrency(commissionReceivedDelta)} ({commissionReceivedDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              )}
            </div>
            <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 num-tabular">
              vs {formatCurrency(prevCommissionReceived)}
            </span>
          </div>

          {/* Delta Despesas */}
          <div className="p-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Despesas Operacionais</span>
            <div className="text-base font-black text-rose-500 num-tabular mt-1">
              {formatCurrency(operatingExpenses)}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 font-semibold num-tabular">
              {expensesDelta <= 0 ? (
                <span className="text-emerald-500 flex items-center">
                  <TrendingDown className="w-3.5 h-3.5 mr-0.5" />
                  {formatCurrency(expensesDelta)} ({expensesDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              ) : (
                <span className="text-rose-500 flex items-center">
                  <TrendingUp className="w-3.5 h-3.5 mr-0.5" />
                  +{formatCurrency(expensesDelta)} ({expensesDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              )}
            </div>
            <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 num-tabular">
              vs {formatCurrency(prevExpenses)}
            </span>
          </div>

          {/* Delta Resultado Líquido */}
          <div className="p-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
            <span className="text-[11px] text-[var(--text-muted)] font-semibold block">Resultado Líquido</span>
            <div
              className={`text-base font-black num-tabular mt-1 ${
                netResult >= 0 ? 'text-emerald-500' : 'text-rose-500'
              }`}
            >
              {formatCurrency(netResult)}
            </div>
            <div className="flex items-center gap-1 text-xs mt-1 font-semibold num-tabular">
              {netResultDelta >= 0 ? (
                <span className="text-emerald-500 flex items-center">
                  <TrendingUp className="w-3.5 h-3.5 mr-0.5" />
                  +{formatCurrency(netResultDelta)} ({netResultDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              ) : (
                <span className="text-rose-500 flex items-center">
                  <TrendingDown className="w-3.5 h-3.5 mr-0.5" />
                  {formatCurrency(netResultDelta)} ({netResultDeltaPercent.toFixed(1).replace('.', ',')}%)
                </span>
              )}
            </div>
            <span className="text-[10px] text-[var(--text-muted)] block mt-0.5 num-tabular">
              vs {formatCurrency(prevNetResult)}
            </span>
          </div>
        </div>
      </div>

      {/* SEÇÃO E: DIVISÃO DE RESULTADO E CAIXA (RATEIO 4 PARTES) */}
      <CashSplitCard
        netResult={netResult}
        sectionBadge="E"
        contextLabel={`Rateio igualitário em 4 partes sobre o resultado líquido de ${closingData.monthName}/${closingData.year}`}
      />
    </div>
  );
};
