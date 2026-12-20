import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  Users,
  Package,
  CircleDollarSign,
  Receipt,
  Scale,
  Calendar,
  Building2,
  Copy,
  CheckCircle2,
  Printer,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { useSales } from '../context/SalesContext';
import {
  DateRangePreset,
  DateRangeFilter,
  ReportsTab,
  SalesGrouping,
  ClientRankingSort,
  ProductRankingSort,
} from '../types/reports';
import { Order, Client, Product, FinancialMovement, FinancialEntry } from '../types';
import { computeDateRange, getMonthNameBR } from '../lib/dateFilters';
import { formatCurrency } from '../lib/formatters';
import {
  buildSalesReportData,
  buildClientRankingData,
  buildProductRankingData,
  buildCommissionsReportData,
  buildExpensesReportData,
  buildFinancialResultData,
  buildMonthlyClosingData,
  buildSupplierReconciliationData,
} from '../lib/reportBuilders';
import {
  buildSalesReportWorkbook,
  buildClientsRankingWorkbook,
  buildProductsRankingWorkbook,
  buildCommissionsReportWorkbook,
  buildExpensesReportWorkbook,
  buildFinancialResultWorkbook,
  buildMonthlyClosingWorkbook,
  buildSupplierReconciliationWorkbook,
  downloadWorkbook,
} from '../lib/exportUtils';
import { ReportsFilterBar } from '../components/reports/ReportsFilterBar';
import { SalesReportTab } from '../components/reports/SalesReportTab';
import { ClientRankingTab } from '../components/reports/ClientRankingTab';
import { ProductRankingTab } from '../components/reports/ProductRankingTab';
import { CommissionReportTab } from '../components/reports/CommissionReportTab';
import { ExpenseReportTab } from '../components/reports/ExpenseReportTab';
import { FinancialResultTab } from '../components/reports/FinancialResultTab';
import { MonthlyClosingTab } from '../components/reports/MonthlyClosingTab';
import { SupplierReconciliationTab } from '../components/reports/SupplierReconciliationTab';
import { PILL_SPRING, bentoContainerVariants } from '../lib/motion';

export interface GlobalReportExportParams {
  activeTab: ReportsTab;
  orders: Order[];
  customers: Client[];
  products: Product[];
  financialMovements: FinancialMovement[];
  financialEntries: FinancialEntry[];
  dateFilter: DateRangeFilter;
  salesGrouping: SalesGrouping;
  clientSortField: ClientRankingSort;
  clientInactivityDays: number;
  productSortField: ProductRankingSort;
  commSupplier: string;
  commClient: string;
  commStatusFilter: string;
  commSearchQuery: string;
  expenseCategory: string;
  closingMonth: number;
  closingYear: number;
  reconSupplier: string;
  reconStatusFilter: string;
}

const SALES_GROUPING_LABELS: Record<SalesGrouping, string> = {
  client: 'Cliente',
  city: 'Cidade',
  day: 'Dia',
  week: 'Semana',
  month: 'Mês',
  supplier: 'Fornecedor',
};

/**
 * Construtor único da planilha XLSX para qualquer uma das 8 abas de Relatórios.
 * Usado pelo botão global "Exportar Excel" e validado diretamente nos testes automatizados.
 */
export function buildWorkbookForActiveReportTab(params: GlobalReportExportParams): XLSX.WorkBook {
  const {
    activeTab,
    orders,
    customers,
    products,
    financialMovements,
    financialEntries,
    dateFilter,
    salesGrouping,
    clientSortField,
    clientInactivityDays,
    productSortField,
    commSupplier,
    commClient,
    commStatusFilter,
    commSearchQuery,
    expenseCategory,
    closingMonth,
    closingYear,
    reconSupplier,
    reconStatusFilter,
  } = params;

  switch (activeTab) {
    case 'vendas': {
      const sales = buildSalesReportData(orders, dateFilter, salesGrouping);
      return buildSalesReportWorkbook(sales.groupedItems, SALES_GROUPING_LABELS[salesGrouping], {
        totalOrders: sales.totalOrders,
        totalVolume: sales.totalVolume,
        totalDozens: sales.totalDozens,
        totalPieces: sales.totalPieces,
        avgTicket: sales.avgTicket,
        periodLabel: dateFilter.label,
      });
    }

    case 'clientes': {
      const clientsData = buildClientRankingData(
        orders,
        customers,
        dateFilter,
        clientSortField,
        clientInactivityDays
      );
      return buildClientsRankingWorkbook(clientsData.sortedItems, dateFilter.label);
    }

    case 'produtos': {
      const prodData = buildProductRankingData(orders, products, dateFilter, productSortField);
      return buildProductsRankingWorkbook(prodData.sortedItems, dateFilter.label);
    }

    case 'comissoes': {
      const commData = buildCommissionsReportData({
        orders,
        products,
        financialMovements,
        filter: dateFilter,
        selectedSupplier: commSupplier,
        selectedClient: commClient,
        commissionStatusFilter: commStatusFilter,
        searchQuery: commSearchQuery,
      });
      return buildCommissionsReportWorkbook(
        commData.mappedOrders.map((m) => m.exportRow),
        {
          expected: commData.expectedTotal,
          received: commData.effectiveRevenueReceived,
          pending: commData.pendingTotal,
          overdue: commData.overdueTotal,
          configuredCount: commData.configuredCount,
          unconfiguredCount: commData.unconfiguredCount,
          periodLabel: dateFilter.label,
        },
        commData.commissionReceipts
      );
    }

    case 'despesas': {
      const expData = buildExpensesReportData({
        financialMovements,
        financialEntries,
        filter: dateFilter,
        selectedCategory: expenseCategory,
      });
      return buildExpensesReportWorkbook(
        expData.filteredList,
        expData.categoryTotals,
        expData.totalExpenses,
        dateFilter.label
      );
    }

    case 'resultado': {
      const resData = buildFinancialResultData({
        orders,
        products,
        financialMovements,
        financialEntries,
        filter: dateFilter,
      });
      return buildFinancialResultWorkbook(
        {
          realRevenue: resData.realRevenue,
          expenses: resData.totalExpenses,
          netResult: resData.netResult,
          expectedCommissions: resData.totalCommissionExpected,
          pendingCommissions: resData.totalCommissionPending,
          periodLabel: dateFilter.label,
        },
        []
      );
    }

    case 'fechamento': {
      const { closingData, monthReceipts } = buildMonthlyClosingData({
        orders,
        products,
        financialMovements,
        financialEntries,
        month: closingMonth,
        year: closingYear,
      });
      return buildMonthlyClosingWorkbook(closingData, monthReceipts);
    }

    case 'prestacao': {
      const reconData = buildSupplierReconciliationData({
        orders,
        products,
        filter: dateFilter,
        selectedSupplier: reconSupplier,
        reconStatusFilter,
      });
      return buildSupplierReconciliationWorkbook(
        reconData.items,
        reconSupplier === 'all' ? 'Todos_Fornecedores' : reconSupplier,
        dateFilter.label
      );
    }
  }
}

/**
 * Resolve o nome do arquivo XLSX de acordo com a aba ativa e filtros aplicados.
 */
export function getFilenameForActiveReportTab(params: GlobalReportExportParams): string {
  const safePeriod = params.dateFilter.label.replace(/[\/\s:]/g, '_');
  switch (params.activeTab) {
    case 'vendas':
      return `Relatorio_Vendas_${safePeriod}.xlsx`;
    case 'clientes':
      return `Ranking_Clientes_${safePeriod}.xlsx`;
    case 'produtos':
      return `Ranking_Produtos_${safePeriod}.xlsx`;
    case 'comissoes':
      return `Relatorio_Comissoes_${safePeriod}.xlsx`;
    case 'despesas':
      return `Relatorio_Despesas_${safePeriod}.xlsx`;
    case 'resultado':
      return `Resultado_Financeiro_${safePeriod}.xlsx`;
    case 'fechamento':
      return `Fechamento_${getMonthNameBR(params.closingMonth)}_${params.closingYear}.xlsx`;
    case 'prestacao': {
      const supName =
        params.reconSupplier === 'all' ? 'Todos_Fornecedores' : params.reconSupplier;
      return `Prestacao_Contas_${supName.replace(/\s+/g, '_')}_${safePeriod}.xlsx`;
    }
  }
}

/**
 * Executa o download XLSX da aba ativa reutilizando o construtor único `buildWorkbookForActiveReportTab`.
 */
export function triggerExcelExportForActiveTab(params: GlobalReportExportParams): void {
  const wb = buildWorkbookForActiveReportTab(params);
  downloadWorkbook(wb, getFilenameForActiveReportTab(params));
}

export const ReportsView: React.FC = () => {
  const { orders, customers, products, suppliers, financialMovements, financialEntries } = useSales();

  // Estado da aba ativa
  const [activeTab, setActiveTab] = useState<ReportsTab>('vendas');

  // Filtro global de período (padrão: Todo Histórico para visualizar os pedidos 1001 a 1043 e permitir filtrar qualquer período)
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>(() => computeDateRange('all'));

  // Estados elevados das sub-abas para que o botão global "Exportar Excel" exporte exatamente o que está em tela
  const [salesGrouping, setSalesGrouping] = useState<SalesGrouping>('client');
  const [clientSortField, setClientSortField] = useState<ClientRankingSort>('volume');
  const [clientInactivityDays, setClientInactivityDays] = useState<number>(45);
  const [productSortField, setProductSortField] = useState<ProductRankingSort>('volume');

  const [commSupplier, setCommSupplier] = useState<string>('all');
  const [commClient, setCommClient] = useState<string>('all');
  const [commStatusFilter, setCommStatusFilter] = useState<string>('all');
  const [commSearchQuery, setCommSearchQuery] = useState<string>('');

  const [expenseCategory, setExpenseCategory] = useState<string>('all');

  const [closingMonth, setClosingMonth] = useState<number>(10);
  const [closingYear, setClosingYear] = useState<number>(2026);

  const [reconSupplier, setReconSupplier] = useState<string>('Importador');
  const [reconStatusFilter, setReconStatusFilter] = useState<string>('all');

  const [copied, setCopied] = useState(false);

  const handleSelectPreset = (preset: DateRangePreset) => {
    setDateFilter(computeDateRange(preset, dateFilter.customStartDate, dateFilter.customEndDate));
  };

  const handleCustomDateChange = (start: string, end: string) => {
    setDateFilter(computeDateRange('custom', start, end));
  };

  const handlePrintPdf = () => {
    window.print();
  };

  // Exportação dinâmica para Excel da aba ativa (100% sincronizada com as sub-abas)
  const handleExportExcel = () => {
    triggerExcelExportForActiveTab({
      activeTab,
      orders,
      customers,
      products,
      financialMovements,
      financialEntries,
      dateFilter,
      salesGrouping,
      clientSortField,
      clientInactivityDays,
      productSortField,
      commSupplier,
      commClient,
      commStatusFilter,
      commSearchQuery,
      expenseCategory,
      closingMonth,
      closingYear,
      reconSupplier,
      reconStatusFilter,
    });
  };

  // Copiar resumo executivo para WhatsApp / Área de transferência
  const handleCopySummary = () => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled' && o.orderStatus !== 'cancelado');
    const totalVolume = validOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const totalDozens = validOrders.reduce((sum, o) => sum + (o.totalDozens || o.itemsCount || 0), 0);
    const totalPieces = validOrders.reduce(
      (sum, o) => sum + (o.totalPieces || (o.totalDozens || o.itemsCount || 0) * 12),
      0
    );

    const commReceived = financialMovements
      .filter((m) => m.type === 'recebimento_comissao')
      .reduce((s, m) => s + m.amount, 0);

    const expensesTotal = financialMovements
      .filter((m) => m.type === 'despesa_operacional')
      .reduce((s, m) => s + m.amount, 0);

    const text =
      `📊 *RESUMO EXECUTIVO — MEU CONTROLE DE VENDAS*\n` +
      `🏢 *Empresa Representante:* Seu Fornecedor\n` +
      `🤝 *Fornecedor Parceiro:* Importador\n` +
      `📅 *Período:* ${dateFilter.label}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `📦 *Pedidos Emitidos:* ${validOrders.length}\n` +
      `💰 *Faturamento Fornecedor (Volume):* ${formatCurrency(totalVolume)}\n` +
      `📐 *Volume:* ${totalDozens} dúzias (${totalPieces} peças)\n` +
      `🎯 *Ticket Médio:* ${formatCurrency(validOrders.length > 0 ? totalVolume / validOrders.length : 0)}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `💼 *Receita Real (Comissões Recebidas):* ${formatCurrency(commReceived)}\n` +
      `📉 *Despesas Operacionais:* ${formatCurrency(expensesTotal)}\n` +
      `⚖️ *Resultado Líquido:* ${formatCurrency(commReceived - expensesTotal)}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `*Aviso:* O faturamento bruto pertence ao Importador; a receita da representação comercial é exclusivamente a comissão recebida.`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Configuração das 8 abas de navegação
  const tabConfig: { id: ReportsTab; label: string; icon: any }[] = [
    { id: 'vendas', label: 'Vendas & Giro', icon: BarChart3 },
    { id: 'clientes', label: 'Ranking Clientes', icon: Users },
    { id: 'produtos', label: 'Ranking Produtos', icon: Package },
    { id: 'comissoes', label: 'Comissões', icon: CircleDollarSign },
    { id: 'despesas', label: 'Despesas', icon: Receipt },
    { id: 'resultado', label: 'Resultado Real', icon: Scale },
    { id: 'fechamento', label: 'Fechamento Mensal', icon: Calendar },
    { id: 'prestacao', label: 'Prestação de Contas', icon: Building2 },
  ];

  const activeTabLabel = tabConfig.find((t) => t.id === activeTab)?.label || 'Relatório';
  const printPeriodLabel =
    activeTab === 'fechamento'
      ? `Competência: ${getMonthNameBR(closingMonth)} / ${closingYear}`
      : `Período: ${dateFilter.label}`;

  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 max-w-7xl mx-auto pb-16 print:pb-0 print:max-w-none print:space-y-4"
    >
      {/* Cabeçalho Oficial de Impressão (visível exclusivamente na impressão/PDF) */}
      <div className="hidden print:block pb-3 mb-3 border-b-2 border-slate-900">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-widest text-slate-500 font-bold">
              Meu Controle de Vendas
            </div>
            <h1 className="text-xl font-black uppercase text-slate-900 tracking-tight">
              Seu Fornecedor — Representação Comercial
            </h1>
            <p className="text-xs text-slate-700 font-semibold mt-0.5">
              Relatório: {activeTabLabel} · {printPeriodLabel}
            </p>
          </div>
          <div className="text-right text-[11px] text-slate-600 font-mono shrink-0">
            <div>Emissão: {new Date().toLocaleString('pt-BR')}</div>
            <div>
              Parceiro:{' '}
              {activeTab === 'prestacao' && reconSupplier !== 'all'
                ? reconSupplier
                : 'Importador'}
            </div>
          </div>
        </div>
      </div>

      {/* Header Principal da Tela (oculto na impressão) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 print:hidden">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl lg:text-2xl font-black text-[var(--text-primary)] tracking-tight">
              Relatórios Gerenciais & Fechamento
            </h2>
            <span className="text-[11px] bg-cyan-500/12 text-cyan-500 border border-cyan-500/25 font-mono px-2.5 py-0.5 rounded-full font-bold shrink-0">
              BI & Fechamento
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Apuração comercial, ranking da carteira, receita real de comissões e fechamento mensal da{' '}
            <strong className="text-[var(--text-primary)]">Seu Fornecedor</strong>
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            onClick={handleCopySummary}
            className="px-4 py-2 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <Copy className="w-4 h-4 text-cyan-500 shrink-0" />
            )}
            <span className="truncate">{copied ? 'Copiado p/ WhatsApp!' : 'Copiar Resumo'}</span>
          </button>

          <button
            onClick={handlePrintPdf}
            className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span className="truncate">Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* Barra Global de Filtros de Período */}
      <ReportsFilterBar
        currentFilter={dateFilter}
        onSelectPreset={handleSelectPreset}
        onCustomDateChange={handleCustomDateChange}
        activeTab={activeTab}
        onExportExcel={handleExportExcel}
        onPrintPdf={handlePrintPdf}
      />

      {/* Barra de Abas dos 8 Módulos de Relatórios */}
      <div className="print:hidden overflow-x-auto no-scrollbar">
        <nav className="inline-flex items-center gap-1 p-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] min-w-max transition-colors duration-300">
          {tabConfig.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-3.5 py-2 text-xs font-bold rounded-full transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="reports-active-tab-pill"
                    transition={PILL_SPRING}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-xs"
                  />
                )}
                <Icon className={`relative z-10 w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-[var(--text-muted)]'}`} />
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Conteúdo Dinâmico da Aba Selecionada */}
      <div>
        {activeTab === 'vendas' && (
          <SalesReportTab
            orders={orders}
            filter={dateFilter}
            grouping={salesGrouping}
            onChangeGrouping={setSalesGrouping}
          />
        )}

        {activeTab === 'clientes' && (
          <ClientRankingTab
            orders={orders}
            customers={customers}
            filter={dateFilter}
            sortField={clientSortField}
            onChangeSortField={setClientSortField}
            inactivityThresholdDays={clientInactivityDays}
            onChangeInactivityThresholdDays={setClientInactivityDays}
          />
        )}

        {activeTab === 'produtos' && (
          <ProductRankingTab
            orders={orders}
            products={products}
            filter={dateFilter}
            sortField={productSortField}
            onChangeSortField={setProductSortField}
          />
        )}

        {activeTab === 'comissoes' && (
          <CommissionReportTab
            orders={orders}
            products={products}
            financialMovements={financialMovements}
            suppliers={suppliers}
            customers={customers}
            filter={dateFilter}
            selectedSupplier={commSupplier}
            onChangeSupplier={setCommSupplier}
            selectedClient={commClient}
            onChangeClient={setCommClient}
            commissionStatusFilter={commStatusFilter}
            onChangeCommissionStatusFilter={setCommStatusFilter}
            searchQuery={commSearchQuery}
            onChangeSearchQuery={setCommSearchQuery}
          />
        )}

        {activeTab === 'despesas' && (
          <ExpenseReportTab
            financialMovements={financialMovements}
            financialEntries={financialEntries}
            filter={dateFilter}
            selectedCategory={expenseCategory}
            onChangeSelectedCategory={setExpenseCategory}
          />
        )}

        {activeTab === 'resultado' && (
          <FinancialResultTab
            orders={orders}
            products={products}
            financialMovements={financialMovements}
            financialEntries={financialEntries}
            filter={dateFilter}
          />
        )}

        {activeTab === 'fechamento' && (
          <MonthlyClosingTab
            orders={orders}
            products={products}
            financialMovements={financialMovements}
            financialEntries={financialEntries}
            onPrintPdf={handlePrintPdf}
            selectedMonth={closingMonth}
            selectedYear={closingYear}
            onChangeMonth={setClosingMonth}
            onChangeYear={setClosingYear}
          />
        )}

        {activeTab === 'prestacao' && (
          <SupplierReconciliationTab
            orders={orders}
            products={products}
            suppliers={suppliers}
            filter={dateFilter}
            selectedSupplier={reconSupplier}
            onChangeSupplier={setReconSupplier}
            reconStatusFilter={reconStatusFilter}
            onChangeReconStatusFilter={setReconStatusFilter}
          />
        )}
      </div>
    </motion.div>
  );
};
