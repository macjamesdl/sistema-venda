import React, { useState } from 'react';
import {
  Building2,
  Filter,
  Download,
} from 'lucide-react';
import { Order, Fornecedor, Product } from '../../types';
import { DateRangeFilter } from '../../types/reports';
import { formatCurrency } from '../../lib/formatters';
import { exportSupplierReconciliationToExcel } from '../../lib/exportUtils';
import { formatDateBR } from '../../lib/dateFilters';
import { buildSupplierReconciliationData } from '../../lib/reportBuilders';

interface SupplierReconciliationTabProps {
  orders: Order[];
  products?: Product[];
  suppliers: Fornecedor[];
  filter: DateRangeFilter;
  selectedSupplier?: string;
  onChangeSupplier?: (supplier: string) => void;
  reconStatusFilter?: string;
  onChangeReconStatusFilter?: (status: string) => void;
}

export const SupplierReconciliationTab: React.FC<SupplierReconciliationTabProps> = ({
  orders,
  products,
  suppliers,
  filter,
  selectedSupplier: controlledSupplier,
  onChangeSupplier,
  reconStatusFilter: controlledStatus,
  onChangeReconStatusFilter,
}) => {
  const [localSupplier, setLocalSupplier] = useState<string>('Importador');
  const [localStatusFilter, setLocalStatusFilter] = useState<string>('all');

  const selectedSupplier = controlledSupplier ?? localSupplier;
  const reconStatusFilter = controlledStatus ?? localStatusFilter;

  const setSelectedSupplier = (s: string) => {
    setLocalSupplier(s);
    onChangeSupplier?.(s);
  };

  const setReconStatusFilter = (st: string) => {
    setLocalStatusFilter(st);
    onChangeReconStatusFilter?.(st);
  };

  const {
    items: reconItems,
    totals: {
      totalOriginal,
      totalInvoiced,
      totalClientPaid,
      totalCommissionExpected,
      totalCommissionReceived,
      totalCommissionPending,
      divergenceCount,
    },
  } = buildSupplierReconciliationData({
    orders,
    products,
    filter,
    selectedSupplier,
    reconStatusFilter,
  });

  const handleExportExcel = () => {
    exportSupplierReconciliationToExcel(reconItems, selectedSupplier, filter.label);
  };

  return (
    <div className="space-y-6">
      {/* Box de Propósito do Demonstrativo */}
      <div className="p-4 rounded-[22px] bg-cyan-500/10 border border-cyan-500/20 flex items-start gap-3 text-xs print-avoid-break transition-colors duration-300 print:bg-blue-50 print:border-blue-200">
        <Building2 className="w-5 h-5 text-cyan-500 mt-0.5 shrink-0 print:text-blue-600" />
        <div className="text-[var(--text-secondary)] leading-relaxed print:text-blue-950">
          <strong className="font-bold text-[var(--text-primary)] block mb-0.5 print:text-blue-950">
            Conferência e Prestação de Contas — {selectedSupplier === 'all' ? 'Todos os Fornecedores' : selectedSupplier}:
          </strong>
          Este demonstrativo confronta os pedidos intermediados pela <strong className="text-[var(--text-primary)] print:text-blue-950">Seu Fornecedor</strong> com o faturamento
          efetivo da <strong className="text-[var(--text-primary)] print:text-blue-950">{selectedSupplier === 'all' ? 'Fornecedora Parceira' : selectedSupplier}</strong>, os recebimentos confirmados de duplicatas dos clientes
          e as comissões devidas à representação comercial. Não gera transferências fictícias entre as partes.
        </div>
      </div>

      {/* Grid de Balanço Geral da Prestação de Contas */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3 print-avoid-break">
        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Pedidos Encaminhados
          </span>
          <div className="text-xl sm:text-2xl font-black text-[var(--text-primary)] mt-1 num-tabular">
            {reconItems.length}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">no período</span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Valor Original Pedidos
          </span>
          <div className="text-lg sm:text-xl font-black text-[var(--text-primary)] mt-1 num-tabular truncate">
            {formatCurrency(totalOriginal)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Tabela negociada</span>
        </div>

        {/* Card Âncora: Faturado Fornecedor */}
        <div
          className="p-3.5 sm:p-4 rounded-[22px] border border-cyan-500/25 shadow-lg min-w-0 transition-colors duration-300 print:bg-slate-50 print:border-slate-300 print:shadow-none"
          style={{ background: 'var(--bg-anchor)' }}
        >
          <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 block print:text-slate-600">
            Faturado Fornecedor
          </span>
          <div className="text-lg sm:text-xl font-black text-white mt-1 num-tabular truncate print:text-slate-900">
            {formatCurrency(totalInvoiced)}
          </div>
          <span className="text-[11px] text-slate-300 mt-1 block print:text-slate-500">Notas fiscais</span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-emerald-500/25 min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-500 block">
            Quitado pelo Cliente
          </span>
          <div className="text-lg sm:text-xl font-black text-emerald-500 mt-1 num-tabular truncate">
            {formatCurrency(totalClientPaid)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] font-medium mt-1 block">Confirmado em conta</span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-amber-500/25 min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-500 block">
            Comissões Pendentes
          </span>
          <div className="text-lg sm:text-xl font-black text-amber-500 mt-1 num-tabular truncate">
            {formatCurrency(totalCommissionPending)}
          </div>
          <span className="text-[11px] text-[var(--text-muted)] font-medium mt-1 block">Aguardando repasse</span>
        </div>

        <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-rose-500/25 min-w-0 transition-colors duration-300">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
            Divergências
          </span>
          <div className="text-lg sm:text-xl font-black text-rose-500 mt-1 num-tabular">
            {divergenceCount} <span className="text-xs font-semibold text-[var(--text-muted)]">pedidos</span>
          </div>
          <span className="text-[11px] text-[var(--text-muted)] mt-1 block">Em conciliação</span>
        </div>
      </div>

      {/* Barra de Filtros e Exportação do Fornecedor (oculta na impressão) */}
      <div className="bg-[var(--bg-card)] p-3.5 sm:p-4 rounded-[22px] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 text-xs print:hidden transition-colors duration-300">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
          {/* Seletor do Fornecedor */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <Building2 className="w-4 h-4 text-cyan-500 shrink-0" />
            <span className="font-semibold text-[var(--text-secondary)] shrink-0">Fornecedor Parceiro:</span>
            <select
              aria-label="Filtrar fornecedor parceiro"
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="flex-1 sm:flex-none w-full sm:w-auto px-3 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-[var(--text-primary)] font-bold focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-colors"
            >
              <option value="Importador">Importador (Principal)</option>
              {suppliers
                .filter((s) => s.name !== 'Importador' && !/global\s*imports/i.test(s.name))
                .map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              <option value="all">Todos os Fornecedores</option>
            </select>
          </div>

          {/* Filtro Status da Conciliação */}
          <div className="flex items-center gap-1.5 min-w-0">
            <Filter className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <select
              aria-label="Filtrar situação de conferência"
              value={reconStatusFilter}
              onChange={(e) => setReconStatusFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 sm:py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 font-medium transition-colors"
            >
              <option value="all">Todas as Situações</option>
              <option value="pendente">Pendente de Conferência</option>
              <option value="conferido">Conferido e Conciliado</option>
              <option value="divergencia">Com Divergência Registrada</option>
            </select>
          </div>
        </div>

        <button
          onClick={handleExportExcel}
          className="w-full sm:w-auto px-4 py-2 sm:py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-500/40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          <span className="truncate">Exportar Planilha de Conferência (.xlsx)</span>
        </button>
      </div>

      {/* Tabela de Prestação de Contas dos Pedidos */}
      <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300">
        {/* Mobile Cards (hidden on desktop and print) */}
        <div className="md:hidden print:hidden divide-y divide-[var(--border-hairline)]">
          {reconItems.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-[var(--text-muted)]">
              Nenhum pedido localizado para a conferência com este fornecedor no período selecionado.
            </div>
          ) : (
            <>
              {reconItems.map((item) => (
                <div key={item.orderId} className="p-3.5 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-cyan-500">#{item.orderNumber}</span>
                        <span className="text-[11px] text-[var(--text-muted)] num-tabular">• {formatDateBR(item.orderDate)}</span>
                      </div>
                      <div className="font-bold text-[var(--text-primary)] truncate mt-0.5">{item.clientShortName}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{item.clientCity}</div>
                    </div>
                    <span
                      className={`inline-block text-[10px] font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                        item.reconciliationStatus === 'conferido'
                          ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                          : item.reconciliationStatus === 'divergencia'
                          ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                          : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                      }`}
                    >
                      {item.reconciliationStatus === 'conferido'
                        ? 'Conferido'
                        : item.reconciliationStatus === 'divergencia'
                        ? 'Divergência'
                        : 'A Conferir'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[var(--border-hairline)] text-[11px]">
                    <div>
                      <span className="text-[var(--text-muted)] block">Original / Faturado</span>
                      <strong className="font-mono num-tabular text-[var(--text-primary)]">
                        {formatCurrency(item.originalAmount)} / {formatCurrency(item.invoicedAmount)}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[var(--text-muted)] block">Pago p/ Cliente</span>
                      <strong className="font-mono num-tabular text-emerald-500">
                        {item.clientPaidAmount && item.clientPaidAmount > 0
                          ? formatCurrency(item.clientPaidAmount)
                          : 'Aguardando'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Com. Recebida</span>
                      <strong className="font-mono num-tabular text-emerald-500">
                        {formatCurrency(item.commissionReceived)}
                      </strong>
                    </div>
                    <div className="text-right">
                      <span className="text-[var(--text-muted)] block">Saldo Devido</span>
                      <strong className="font-mono num-tabular text-amber-500">
                        {formatCurrency(item.commissionPending)}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}

              <div
                className="p-3.5 border-t border-cyan-500/20 space-y-1.5 text-xs text-white"
                style={{ background: 'var(--bg-anchor)' }}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>TOTAIS DE CONFERÊNCIA</span>
                  <span className="text-[11px] font-mono text-slate-300 num-tabular">{reconItems.length} registros</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] font-mono num-tabular">
                  <div>
                    <span className="text-slate-400 font-sans block">Faturado</span>
                    <strong className="text-white">{formatCurrency(totalInvoiced)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 font-sans block">Com. Recebida</span>
                    <strong className="text-emerald-400">{formatCurrency(totalCommissionReceived)}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 font-sans block">Saldo Devido</span>
                    <strong className="text-amber-400">{formatCurrency(totalCommissionPending)}</strong>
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
                <th className="py-3 px-3 text-center">Nº</th>
                <th className="py-3 px-3">Data</th>
                <th className="py-3 px-4">Cliente / Praça</th>
                <th className="py-3 px-3 text-right">Valor Original</th>
                <th className="py-3 px-3 text-right">Faturado Fornec.</th>
                <th className="py-3 px-3 text-right">Pago p/ Cliente</th>
                <th className="py-3 px-3 text-center">Regra Com.</th>
                <th className="py-3 px-3 text-right">Com. Prevista</th>
                <th className="py-3 px-3 text-right">Com. Recebida</th>
                <th className="py-3 px-3 text-right">Saldo Devido</th>
                <th className="py-3 px-4 text-center">Conferência</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {reconItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-xs text-[var(--text-muted)]">
                    Nenhum pedido localizado para a conferência com este fornecedor no período selecionado.
                  </td>
                </tr>
              ) : (
                reconItems.map((item) => (
                  <tr key={item.orderId} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                    <td className="py-3 px-3 text-center font-mono font-bold text-cyan-500">
                      #{item.orderNumber}
                    </td>
                    <td className="py-3 px-3 text-[var(--text-secondary)] num-tabular">
                      {formatDateBR(item.orderDate)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[var(--text-primary)]">{item.clientShortName}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{item.clientCity}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                      {formatCurrency(item.originalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular font-semibold text-[var(--text-primary)]">
                      {formatCurrency(item.invoicedAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-emerald-500 font-semibold">
                      {item.clientPaidAmount && item.clientPaidAmount > 0
                        ? formatCurrency(item.clientPaidAmount)
                        : 'Aguardando'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <span className="font-mono text-[10px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2 py-0.5 rounded-full text-[var(--text-secondary)]">
                        {item.commissionType === 'percentage' && item.commissionRate
                          ? `${item.commissionRate}%`
                          : item.commissionType === 'fixed' && item.commissionFixedValue
                          ? formatCurrency(item.commissionFixedValue)
                          : item.commissionType === 'margin'
                          ? 'Venda - Custo'
                          : 'A configurar'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-[var(--text-secondary)]">
                      {formatCurrency(item.commissionExpected)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-emerald-500 font-semibold">
                      {formatCurrency(item.commissionReceived)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono num-tabular text-amber-500 font-semibold">
                      {formatCurrency(item.commissionPending)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-block text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${
                          item.reconciliationStatus === 'conferido'
                            ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                            : item.reconciliationStatus === 'divergencia'
                            ? 'bg-rose-500/10 text-rose-500 border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-500 border-amber-500/20'
                        }`}
                      >
                        {item.reconciliationStatus === 'conferido'
                          ? 'Conferido'
                          : item.reconciliationStatus === 'divergencia'
                          ? 'Divergência'
                          : 'A Conferir'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot
              className="font-bold border-t border-cyan-500/20 text-white print:bg-slate-50 print:text-slate-900 print:border-slate-300"
              style={{ background: 'var(--bg-anchor)' }}
            >
              <tr>
                <td colSpan={3} className="py-3 px-4">TOTAIS DE CONFERÊNCIA</td>
                <td className="py-3 px-3 text-right font-mono num-tabular">{formatCurrency(totalOriginal)}</td>
                <td className="py-3 px-3 text-right font-mono num-tabular text-cyan-300 print:text-slate-900">{formatCurrency(totalInvoiced)}</td>
                <td className="py-3 px-3 text-right font-mono num-tabular text-emerald-400 print:text-emerald-700">{formatCurrency(totalClientPaid)}</td>
                <td className="py-3 px-3 text-center">—</td>
                <td className="py-3 px-3 text-right font-mono num-tabular">{formatCurrency(totalCommissionExpected)}</td>
                <td className="py-3 px-3 text-right font-mono num-tabular text-emerald-400 print:text-emerald-700">{formatCurrency(totalCommissionReceived)}</td>
                <td className="py-3 px-3 text-right font-mono num-tabular text-amber-400 print:text-amber-700">{formatCurrency(totalCommissionPending)}</td>
                <td className="py-3 px-4 text-center font-mono text-[10px] text-slate-300 print:text-slate-500 num-tabular">
                  {reconItems.length} registros
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
