import * as XLSX from 'xlsx';
import { FinancialMovement } from '../types';
import {
  MonthlyClosingData,
  ClientRankingItem,
  ProductRankingItem,
  SalesGroupedItem,
  SupplierReconciliationItem,
} from '../types/reports';
import { formatCurrency } from './formatters';
import { calculateFourPartCashSplit } from './orderCalculations';

const CURRENCY_NUM_FMT = '"R$" #,##0.00';

/**
 * Estima a largura visual em caracteres de um valor de célula para cálculo seguro de `!cols`.
 */
function estimateCellCharWidth(val: unknown, isCurrencyCol = false): number {
  if (val === null || val === undefined || val === '') return 0;

  if (typeof val === 'number' && !Number.isNaN(val)) {
    const absStr = Math.abs(val).toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const prefix = isCurrencyCol ? 'R$ ' : '';
    const sign = val < 0 ? '-' : '';
    // Folga extra de +6 caracteres para impedir ### em qualquer DPI/fonte do Excel
    return `${sign}${prefix}${absStr}`.length + 6;
  }

  const text = String(val);
  const lines = text.split(/\r?\n/);
  const longest = lines.reduce((max, line) => Math.max(max, line.length), 0);
  return longest + 4;
}

interface AutoColOptions {
  /** Índices das linhas que atuam como título/aviso no topo (podem ser mescladas na largura da tabela) */
  bannerRowIndices?: number[];
  /** Índices de colunas monetárias que receberão formatação numérica "R$" #,##0.00 */
  currencyCols?: number[];
  /** Linha a partir da qual aplicar formato monetário nas colunas `currencyCols` */
  dataStartRow?: number;
  /** Larguras mínimas explícitas por índice de coluna */
  minWidths?: Record<number, number>;
  /** Largura máxima permitida para evitar colunas excessivamente largas */
  maxColWidth?: number;
  /** Quantidade total de colunas da tabela para mesclagem de banners */
  tableColCount?: number;
}

/**
 * Calcula `ws['!cols']` dinamicamente com base em cabeçalhos e conteúdo,
 * aplica formato numérico monetário preservando tipos/fórmulas e previne cortes e ###.
 */
export function finalizeWorksheetLayout(
  ws: XLSX.WorkSheet,
  rows: unknown[][],
  options: AutoColOptions = {}
): void {
  const {
    bannerRowIndices = [],
    currencyCols = [],
    dataStartRow = 0,
    minWidths = {},
    maxColWidth = 72,
    tableColCount,
  } = options;

  const colCount =
    tableColCount ||
    rows.reduce((max, row) => Math.max(max, row ? row.length : 0), 0);

  if (colCount === 0) return;

  const bannerSet = new Set(bannerRowIndices);
  const currencySet = new Set(currencyCols);
  const colWidths = new Array<number>(colCount).fill(12);

  rows.forEach((row, rIdx) => {
    if (!row) return;
    const isBanner = bannerSet.has(rIdx);

    // Se a linha é um banner de 1 coluna (título), mesclar nas colunas da tabela e não distorcer a col 0
    if (isBanner && row.length === 1 && colCount > 1) {
      ws['!merges'] = ws['!merges'] || [];
      ws['!merges'].push({
        s: { r: rIdx, c: 0 },
        e: { r: rIdx, c: colCount - 1 },
      });
      return;
    }

    // Se a linha é um par [Rótulo, Texto Longo] no cabeçalho de uma tabela larga (>2 colunas), mesclar o valor até o fim
    if (isBanner && row.length === 2 && colCount > 2) {
      ws['!merges'] = ws['!merges'] || [];
      ws['!merges'].push({
        s: { r: rIdx, c: 1 },
        e: { r: rIdx, c: colCount - 1 },
      });
      const labelW = estimateCellCharWidth(row[0], false);
      colWidths[0] = Math.max(colWidths[0], Math.min(labelW, 34));
      return;
    }

    row.forEach((val, cIdx) => {
      if (cIdx >= colCount) return;
      const isCurr = currencySet.has(cIdx) && rIdx >= dataStartRow;
      const cellAddress = XLSX.utils.encode_cell({ r: rIdx, c: cIdx });
      const cell = ws[cellAddress];

      // Preservar fórmulas e valores numéricos; aplicar máscara monetária apenas quando numérico (não fórmula sem tipo ou string)
      if (isCurr && cell && cell.t === 'n') {
        cell.z = CURRENCY_NUM_FMT;
      }

      const estimated = estimateCellCharWidth(val, isCurr || (cell?.t === 'n' && typeof val === 'number' && !Number.isInteger(val)));
      if (estimated > colWidths[cIdx]) {
        colWidths[cIdx] = estimated;
      }
    });
  });

  // Garantir largura mínima para colunas numéricas/monetárias e ajustes explícitos
  for (let c = 0; c < colCount; c++) {
    const explicitMin = minWidths[c] ?? (currencySet.has(c) ? 22 : 12);
    colWidths[c] = Math.max(explicitMin, Math.min(maxColWidth, Math.ceil(colWidths[c])));
  }

  // Garantir que a soma das larguras de todas as colunas comporte os banners mesclados sem corte
  if (bannerRowIndices.length > 0 && colCount > 1) {
    let maxBannerLen = 0;
    bannerRowIndices.forEach((rIdx) => {
      const row = rows[rIdx];
      if (row && row.length <= 2) {
        const len = String(row[row.length - 1] || '').length + 4;
        if (len > maxBannerLen) maxBannerLen = len;
      }
    });
    const totalWidth = colWidths.reduce((s, w) => s + w, 0);
    if (maxBannerLen > totalWidth) {
      const diff = maxBannerLen - totalWidth;
      colWidths[colCount - 1] = Math.min(95, colWidths[colCount - 1] + diff);
    }
  }

  ws['!cols'] = colWidths.map((wch) => ({ wch }));
}

/**
 * Dispara o download de um arquivo XLSX no navegador
 */
export const downloadWorkbook = (workbook: XLSX.WorkBook, filename: string) => {
  XLSX.writeFile(workbook, filename, { compression: true });
};

/**
 * 1. Constrói e exporta Relatório de Vendas para Excel
 */
export const buildSalesReportWorkbook = (
  items: SalesGroupedItem[],
  groupingLabel: string,
  summary: {
    totalOrders: number;
    totalVolume: number;
    totalDozens: number;
    totalPieces: number;
    avgTicket: number;
    periodLabel: string;
  }
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  // Aba 1: Resumo Executivo
  const summaryRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    ['RELATÓRIO DE VENDAS COMERCIAIS'],
    ['Período:', summary.periodLabel],
    ['Data de Emissão:', new Date().toLocaleString('pt-BR')],
    ['Aviso Importante:', 'O faturamento dos pedidos pertence ao fornecedor (receita da representação é exclusivamente comissão).'],
    [],
    ['INDICADOR', 'VALOR'],
    ['Total de Pedidos Emitidos', summary.totalOrders],
    ['Volume Comercial Faturado (Fornecedor)', summary.totalVolume],
    ['Quantidade Total em Dúzias', summary.totalDozens],
    ['Quantidade Total de Peças (1 dz = 12 pcs)', summary.totalPieces],
    ['Ticket Médio por Pedido', summary.avgTicket],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  // Aplicar formato monetário nas linhas específicas de valor financeiro
  if (wsSummary['B9'] && wsSummary['B9'].t === 'n') wsSummary['B9'].z = CURRENCY_NUM_FMT;
  if (wsSummary['B12'] && wsSummary['B12'].t === 'n') wsSummary['B12'].z = CURRENCY_NUM_FMT;

  finalizeWorksheetLayout(wsSummary, summaryRows, {
    bannerRowIndices: [0, 1],
    minWidths: { 0: 44, 1: 36 },
    maxColWidth: 96,
  });
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Geral');

  // Aba 2: Vendas Agrupadas
  const dataRows: unknown[][] = [
    [
      `Agrupamento (${groupingLabel})`,
      'Detalhe / Complemento',
      'Qtd Pedidos',
      'Volume Faturado Fornecedor (R$)',
      'Total Dúzias',
      'Total Peças',
      'Ticket Médio (R$)',
      'Participação (%)',
    ],
    ...items.map((it) => [
      it.label,
      it.subLabel || '—',
      it.ordersCount,
      it.totalVolume,
      it.totalDozens,
      it.totalPieces,
      it.avgTicket,
      Number(it.sharePercent.toFixed(2)),
    ]),
  ];
  const wsData = XLSX.utils.aoa_to_sheet(dataRows);
  finalizeWorksheetLayout(wsData, dataRows, {
    currencyCols: [3, 6],
    dataStartRow: 1,
    minWidths: { 0: 26, 1: 30, 2: 14, 3: 32, 4: 15, 5: 15, 6: 22, 7: 18 },
  });
  XLSX.utils.book_append_sheet(wb, wsData, `Vendas por ${groupingLabel}`.slice(0, 31));

  return wb;
};

export const exportSalesReportToExcel = (
  items: SalesGroupedItem[],
  groupingLabel: string,
  summary: {
    totalOrders: number;
    totalVolume: number;
    totalDozens: number;
    totalPieces: number;
    avgTicket: number;
    periodLabel: string;
  }
) => {
  const wb = buildSalesReportWorkbook(items, groupingLabel, summary);
  downloadWorkbook(wb, `Relatorio_Vendas_${summary.periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`);
};

/**
 * 2. Constrói e exporta Ranking de Clientes para Excel
 */
export const buildClientsRankingWorkbook = (
  clients: ClientRankingItem[],
  periodLabel: string
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const headerRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    ['RANKING DE CLIENTES DA CARTEIRA'],
    ['Período Analisado:', periodLabel],
    ['Data de Geração:', new Date().toLocaleString('pt-BR')],
    ['Critério de Classificação:', 'Recorrente: 2+ pedidos e compra recente (<45 dias) | Sem Compras Recentes: >45 dias sem pedidos'],
    [],
  ];

  const tableHeader = [
    'Posição',
    'Nome de Identificação',
    'Razão Social',
    'Cidade e Praça',
    'Ponto de Referência',
    'Qtd Pedidos',
    'Volume Comprado (R$)',
    'Total Dúzias',
    'Total Peças',
    'Ticket Médio (R$)',
    'Data Última Compra',
    'Dias Sem Comprar',
    'Classificação Comercial',
    'Critério da Classificação',
  ];

  const tableRows = clients.map((c, idx) => [
    idx + 1,
    c.shortName,
    c.name,
    c.city,
    c.referencePoint || '—',
    c.ordersCount,
    c.totalVolume,
    c.totalDozens,
    c.totalPieces,
    c.avgTicket,
    c.lastPurchaseDate || '—',
    c.daysSinceLastPurchase !== undefined ? c.daysSinceLastPurchase : '—',
    c.classification === 'recorrente'
      ? 'Recorrente'
      : c.classification === 'novo'
      ? 'Cliente Novo'
      : c.classification === 'ativo'
      ? 'Ativo'
      : 'Sem compras recentes',
    c.classificationReason,
  ]);

  const allRows = [...headerRows, tableHeader, ...tableRows];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  finalizeWorksheetLayout(ws, allRows, {
    bannerRowIndices: [0, 1, 2, 3, 4],
    currencyCols: [6, 9],
    dataStartRow: headerRows.length + 1,
    tableColCount: tableHeader.length,
    minWidths: {
      0: 11,
      1: 24,
      2: 34,
      3: 24,
      4: 26,
      5: 14,
      6: 24,
      7: 15,
      8: 15,
      9: 22,
      10: 20,
      11: 18,
      12: 24,
      13: 48,
    },
  });
  XLSX.utils.book_append_sheet(wb, ws, 'Ranking Clientes');
  return wb;
};

export const exportClientsRankingToExcel = (
  clients: ClientRankingItem[],
  periodLabel: string
) => {
  const wb = buildClientsRankingWorkbook(clients, periodLabel);
  downloadWorkbook(wb, `Ranking_Clientes_${periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`);
};

/**
 * 3. Constrói e exporta Ranking de Produtos para Excel
 */
export const buildProductsRankingWorkbook = (
  products: ProductRankingItem[],
  periodLabel: string
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const headerRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    ['RANKING DE PRODUTOS COMERCIALIZADOS'],
    ['Período:', periodLabel],
    ['Regra de Conversão:', '1 dúzia = 12 peças (precisão comercial)'],
    ['Data de Emissão:', new Date().toLocaleString('pt-BR')],
    [],
  ];

  const tableHeader = [
    'Posição',
    'Código / SKU',
    'Descrição do Produto',
    'Categoria',
    'Fornecedor',
    'Pedidos Presentes',
    'Total Dúzias',
    'Total Peças',
    'Volume Financeiro Faturado (R$)',
  ];

  const tableRows = products.map((p, idx) => [
    idx + 1,
    p.code,
    p.name,
    p.category,
    p.supplierName,
    p.ordersCount,
    p.totalDozens,
    p.totalPieces,
    p.totalVolume,
  ]);

  const allRows = [...headerRows, tableHeader, ...tableRows];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  finalizeWorksheetLayout(ws, allRows, {
    bannerRowIndices: [0, 1, 2, 3, 4],
    currencyCols: [8],
    dataStartRow: headerRows.length + 1,
    tableColCount: tableHeader.length,
    minWidths: {
      0: 11,
      1: 18,
      2: 36,
      3: 20,
      4: 26,
      5: 20,
      6: 16,
      7: 16,
      8: 32,
    },
  });
  XLSX.utils.book_append_sheet(wb, ws, 'Ranking Produtos');
  return wb;
};

export const exportProductsRankingToExcel = (
  products: ProductRankingItem[],
  periodLabel: string
) => {
  const wb = buildProductsRankingWorkbook(products, periodLabel);
  downloadWorkbook(wb, `Ranking_Produtos_${periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`);
};

/**
 * 4. Constrói e exporta Relatório de Comissões para Excel
 */
export const buildCommissionsReportWorkbook = (
  ordersWithCommissions: any[],
  summary: {
    expected: number;
    received: number;
    pending: number;
    overdue: number;
    configuredCount: number;
    unconfiguredCount: number;
    periodLabel: string;
  },
  receipts: any[]
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  // Aba 1: Resumo Comissões
  const summaryRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    ['RELATÓRIO DE COMISSÕES DA REPRESENTAÇÃO'],
    ['Período:', summary.periodLabel],
    ['Aviso Legal:', 'A comissão recebida é a receita real da representação comercial Seu Fornecedor.'],
    [],
    ['INDICADOR', 'VALOR'],
    ['Comissões Previstas (Negociadas)', summary.expected],
    ['Comissões Efetivamente Recebidas (Receita Real)', summary.received],
    ['Comissões Pendentes (Saldo a Receber)', summary.pending],
    ['Comissões Vencidas', summary.overdue],
    ['Pedidos com Comissão Configurada', summary.configuredCount],
    ['Pedidos sem Comissão Configurada (A conferir)', summary.unconfiguredCount],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  ['B7', 'B8', 'B9', 'B10'].forEach((addr) => {
    if (wsSummary[addr] && wsSummary[addr].t === 'n') wsSummary[addr].z = CURRENCY_NUM_FMT;
  });
  finalizeWorksheetLayout(wsSummary, summaryRows, {
    bannerRowIndices: [0, 1],
    minWidths: { 0: 50, 1: 30 },
    maxColWidth: 88,
  });
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Comissões');

  // Aba 2: Comissões por Pedido
  const ordersHeader = [
    'Nº Pedido',
    'Data do Pedido',
    'Cliente',
    'Cidade',
    'Fornecedor',
    'Valor do Pedido (R$)',
    'Tipo Comissão',
    'Alíquota (%) / Fixo (R$)',
    'Comissão Prevista (R$)',
    'Comissão Recebida (R$)',
    'Saldo Pendente (R$)',
    'Status da Comissão',
    'Previsão de Repasse',
  ];
  const ordersRows = ordersWithCommissions.map((o) => [
    o.orderNumber,
    o.orderDate || '—',
    o.clientShortName || o.clientName || 'Cliente',
    o.clientCity || '—',
    o.supplierName || 'Importador',
    o.totalAmount || 0,
    o.commissionType === 'percentage'
      ? 'Percentual'
      : o.commissionType === 'fixed'
      ? 'Valor Fixo'
      : o.commissionType === 'margin'
      ? 'Venda - Custo'
      : 'Custo não informado',
    o.commissionType === 'percentage'
      ? `${o.commissionRate || 0}%`
      : o.commissionFixedValue
      ? formatCurrency(o.commissionFixedValue)
      : o.commissionType === 'margin'
      ? 'Margem líquida'
      : 'A configurar',
    o.commissionExpected || 0,
    o.commissionReceived || 0,
    o.commissionPending || 0,
    o.commissionStatus || 'nao_configurada',
    o.commissionDueDate || '—',
  ]);
  const allOrdersRows = [ordersHeader, ...ordersRows];
  const wsOrders = XLSX.utils.aoa_to_sheet(allOrdersRows);
  finalizeWorksheetLayout(wsOrders, allOrdersRows, {
    currencyCols: [5, 8, 9, 10],
    dataStartRow: 1,
    minWidths: {
      0: 14,
      1: 18,
      2: 26,
      3: 22,
      4: 26,
      5: 24,
      6: 22,
      7: 26,
      8: 25,
      9: 25,
      10: 24,
      11: 24,
      12: 22,
    },
  });
  XLSX.utils.book_append_sheet(wb, wsOrders, 'Comissões por Pedido');

  // Aba 3: Histórico de Recebimentos Efetivos
  const receiptsHeader = [
    'Data Recebimento',
    'Nº Pedido',
    'Cliente',
    'Descrição',
    'Valor Recebido (R$)',
    'Forma de Pagamento',
  ];
  const receiptsRows = receipts.map((r) => [
    r.date,
    r.orderNumber || '—',
    r.clientName || '—',
    r.description,
    r.amount,
    r.paymentMethod || 'Transferência',
  ]);
  const allReceiptsRows = [receiptsHeader, ...receiptsRows];
  const wsReceipts = XLSX.utils.aoa_to_sheet(allReceiptsRows);
  finalizeWorksheetLayout(wsReceipts, allReceiptsRows, {
    currencyCols: [4],
    dataStartRow: 1,
    minWidths: { 0: 20, 1: 14, 2: 26, 3: 42, 4: 24, 5: 24 },
  });
  XLSX.utils.book_append_sheet(wb, wsReceipts, 'Histórico Recebimentos');

  return wb;
};

export const exportCommissionsReportToExcel = (
  ordersWithCommissions: any[],
  summary: {
    expected: number;
    received: number;
    pending: number;
    overdue: number;
    configuredCount: number;
    unconfiguredCount: number;
    periodLabel: string;
  },
  receipts: any[]
) => {
  const wb = buildCommissionsReportWorkbook(ordersWithCommissions, summary, receipts);
  downloadWorkbook(wb, `Relatorio_Comissoes_${summary.periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`);
};

/**
 * 5. Constrói e exporta Relatório de Despesas para Excel
 */
export const buildExpensesReportWorkbook = (
  expenses: any[],
  byCategory: Record<string, number>,
  totalExpenses: number,
  periodLabel: string
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const summaryRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    ['RELATÓRIO DE DESPESAS OPERACIONAIS'],
    ['Período:', periodLabel],
    ['Total de Despesas do Período:', totalExpenses],
    [],
    ['CATEGORIA', 'VALOR TOTAL (R$)', 'PARTICIPAÇÃO (%)'],
    ...Object.entries(byCategory).map(([cat, amt]) => [
      cat,
      amt,
      totalExpenses > 0 ? Number(((amt / totalExpenses) * 100).toFixed(2)) : 0,
    ]),
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  if (wsSummary['B4'] && wsSummary['B4'].t === 'n') wsSummary['B4'].z = CURRENCY_NUM_FMT;
  finalizeWorksheetLayout(wsSummary, summaryRows, {
    bannerRowIndices: [0, 1],
    currencyCols: [1],
    dataStartRow: 6,
    tableColCount: 3,
    minWidths: { 0: 34, 1: 24, 2: 22 },
  });
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo Despesas');

  const detailHeader = [
    'Data',
    'Categoria',
    'Descrição',
    'Valor (R$)',
    'Forma de Pagamento',
    'Responsável',
    'Observações',
  ];
  const detailRows = expenses.map((e) => [
    e.date,
    e.category,
    e.description,
    e.amount,
    e.paymentMethod || '—',
    e.responsiblePerson || '—',
    e.notes || '—',
  ]);
  const allDetailRows = [detailHeader, ...detailRows];
  const wsDetail = XLSX.utils.aoa_to_sheet(allDetailRows);
  finalizeWorksheetLayout(wsDetail, allDetailRows, {
    currencyCols: [3],
    dataStartRow: 1,
    minWidths: { 0: 16, 1: 22, 2: 38, 3: 22, 4: 24, 5: 24, 6: 35 },
  });
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Lançamentos');

  return wb;
};

export const exportExpensesReportToExcel = (
  expenses: any[],
  byCategory: Record<string, number>,
  totalExpenses: number,
  periodLabel: string
) => {
  const wb = buildExpensesReportWorkbook(expenses, byCategory, totalExpenses, periodLabel);
  downloadWorkbook(wb, `Relatorio_Despesas_${periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`);
};

/**
 * 6. Constrói e exporta Resultado Financeiro Real da Representação para Excel
 */
export const buildFinancialResultWorkbook = (
  summary: {
    realRevenue: number;
    expenses: number;
    netResult: number;
    expectedCommissions: number;
    pendingCommissions: number;
    periodLabel: string;
  },
  monthlyEvolution: any[]
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const summaryRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    ['DEMONSTRATIVO DE RESULTADO FINANCEIRO DA REPRESENTAÇÃO'],
    ['Período:', summary.periodLabel],
    ['Data de Emissão:', new Date().toLocaleString('pt-BR')],
    ['Regra Fundamental:', 'Receita Real = Somente comissões efetivamente recebidas. Faturamento do fornecedor não é receita da representação.'],
    [],
    ['CONCEITO FINANCEIRO', 'VALOR (R$)', 'OBSERVAÇÃO'],
    ['RECEITA REAL (Comissões Efetivamente Recebidas)', summary.realRevenue, 'Entradas de comissão quitadas'],
    ['DESPESAS OPERACIONAIS REGISTRADAS', summary.expenses, 'Custos de campo e operação'],
    ['RESULTADO LÍQUIDO DA REPRESENTAÇÃO', summary.netResult, 'Receita Real - Despesas Operacionais'],
    [],
    ['Valores em Aberto (Informativo):', '', ''],
    ['Comissões Previstas no Período', summary.expectedCommissions, 'Não contabilizado como dinheiro em caixa'],
    ['Saldo de Comissões a Receber', summary.pendingCommissions, 'Pendências junto ao fornecedor'],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  finalizeWorksheetLayout(wsSummary, summaryRows, {
    bannerRowIndices: [0, 1, 2, 3, 4],
    currencyCols: [1],
    dataStartRow: 7,
    tableColCount: 3,
    minWidths: { 0: 52, 1: 24, 2: 44 },
  });
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resultado Líquido');

  if (monthlyEvolution.length > 0) {
    const evoHeader = ['Mês / Ano', 'Comissões Recebidas (R$)', 'Despesas (R$)', 'Resultado Líquido (R$)'];
    const evoRows = monthlyEvolution.map((m) => [m.label, m.revenue, m.expenses, m.netResult]);
    const allEvo = [evoHeader, ...evoRows];
    const wsEvo = XLSX.utils.aoa_to_sheet(allEvo);
    finalizeWorksheetLayout(wsEvo, allEvo, {
      currencyCols: [1, 2, 3],
      dataStartRow: 1,
      minWidths: { 0: 20, 1: 28, 2: 22, 3: 28 },
    });
    XLSX.utils.book_append_sheet(wb, wsEvo, 'Evolução Mensal');
  }

  return wb;
};

export const exportFinancialResultToExcel = (
  summary: {
    realRevenue: number;
    expenses: number;
    netResult: number;
    expectedCommissions: number;
    pendingCommissions: number;
    periodLabel: string;
  },
  monthlyEvolution: any[]
) => {
  const wb = buildFinancialResultWorkbook(summary, monthlyEvolution);
  downloadWorkbook(wb, `Resultado_Financeiro_${summary.periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`);
};

/**
 * 7. Constrói e exporta Fechamento Mensal Consolidado para Excel
 */
export const buildMonthlyClosingWorkbook = (
  closing: MonthlyClosingData,
  monthReceipts?: FinancialMovement[]
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const split = closing.cashSplit ?? calculateFourPartCashSplit(closing.financial.netResult);

  const rows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    [`DEMONSTRATIVO DE FECHAMENTO MENSAL — ${closing.monthName.toUpperCase()} / ${closing.year}`],
    ['Data de Geração:', new Date().toLocaleString('pt-BR')],
    [],
    ['SEÇÃO A — MOVIMENTAÇÃO COMERCIAL', 'VALOR'],
    ['Quantidade de Pedidos Realizados no Mês', closing.commercial.ordersCount],
    ['Volume Comercial Total Faturado (Fornecedor)', closing.commercial.totalVolume],
    ['Quantidade de Clientes Atendidos', closing.commercial.clientsCount],
    ['Produtos Comercializados (itens distintos)', closing.commercial.productsCount],
    ['Volume em Dúzias', closing.commercial.totalDozens],
    ['Volume Total em Peças (1 dz = 12 pcs)', closing.commercial.totalPieces],
    ['Ticket Médio por Pedido', closing.commercial.avgTicket],
    [],
    ['SEÇÃO B — MOVIMENTAÇÃO FINANCEIRA DA REPRESENTAÇÃO', 'VALOR'],
    ['Comissões Comerciais Previstas', closing.financial.commissionExpected],
    ['Comissões Efetivamente Recebidas (Receita Real)', closing.financial.commissionReceived],
    ['Comissões Pendentes de Repasse', closing.financial.commissionPending],
    ['Despesas Operacionais Registradas', closing.financial.operatingExpenses],
    ['RESULTADO LÍQUIDO DA SEU FORNECEDOR', closing.financial.netResult],
    ['Taxa de Efetivação de Comissões', `${closing.financial.commissionReceivedRate.toFixed(1)}%`],
    [],
    ['SEÇÃO C — PENDÊNCIAS COMERCIAIS & FINANCEIRAS', 'VALOR'],
    ['Pedidos Aguardando Conferência (Qtd)', closing.pendencies.ordersToVerifyCount],
    ['Volume dos Pedidos a Conferir', closing.pendencies.ordersToVerifyVolume],
    ['Pagamentos de Clientes Pendentes Fornecedor (Qtd)', closing.pendencies.awaitingClientPaymentCount],
    ['Volume Aguardando Pagamento Fornecedor', closing.pendencies.awaitingClientPaymentVolume],
    ['Comissões Aguardando Repasse do Fornecedor (Qtd)', closing.pendencies.awaitingCommissionCount],
    ['Saldo de Comissões Aguardando Repasse', closing.pendencies.awaitingCommissionAmount],
    ['Pedidos com Divergência Registrada (Qtd)', closing.pendencies.divergenceOrdersCount],
    ['Volume com Divergência de Faturamento', closing.pendencies.divergenceOrdersVolume],
    [],
    ['SEÇÃO D — ANÁLISE COMPARATIVA COM O MÊS ANTERIOR', `COMPARAÇÃO COM ${closing.comparison.prevMonthName.toUpperCase()}`],
    ['Volume de Vendas Mês Anterior', closing.comparison.prevSalesVolume],
    ['Variação de Vendas (R$)', closing.comparison.salesVolumeDelta],
    ['Crescimento / Redução Vendas (%)', `${closing.comparison.salesVolumeDeltaPercent.toFixed(1)}%`],
    ['Comissões Recebidas Mês Anterior', closing.comparison.prevCommissionReceived],
    ['Variação Comissões Recebidas (R$)', closing.comparison.commissionReceivedDelta],
    ['Crescimento / Redução Comissões (%)', `${closing.comparison.commissionReceivedDeltaPercent.toFixed(1)}%`],
    ['Despesas Mês Anterior', closing.comparison.prevExpenses],
    ['Variação de Despesas (R$)', closing.comparison.expensesDelta],
    ['Evolução Despesas (%)', `${closing.comparison.expensesDeltaPercent.toFixed(1)}%`],
    ['Resultado Líquido Mês Anterior', closing.comparison.prevNetResult],
    ['Variação Resultado Líquido (R$)', closing.comparison.netResultDelta],
    ['Evolução Resultado Líquido (%)', `${closing.comparison.netResultDeltaPercent.toFixed(1)}%`],
    [],
    ['SEÇÃO E — DIVISÃO DE RESULTADO E CAIXA (RATEIO 4 PARTES)', 'VALOR'],
    ['Base de Rateio (Resultado Líquido)', split.baseNetResult],
    ['Cota Sócio 1 (25%)', split.socio1],
    ['Cota Sócio 2 (25%)', split.socio2],
    ['Cota Sócio 3 (25%)', split.socio3],
    ['Caixa da Empresa (25% — Cobertura de Custos e Reserva)', split.caixaEmpresa],
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Formatar explicitamente apenas as linhas monetárias da coluna B (evitando contadores de qtd/peças)
  const splitRowsStart = rows.length - 4;
  const currencyRowNumbers = [
    7, 12, 15, 16, 17, 18, 19, 24, 26, 28, 30, 33, 34, 36, 37, 39, 40, 42, 43,
    splitRowsStart,
    splitRowsStart + 1,
    splitRowsStart + 2,
    splitRowsStart + 3,
    splitRowsStart + 4,
  ];
  currencyRowNumbers.forEach((rowNum) => {
    const addr = `B${rowNum}`;
    if (ws[addr] && ws[addr].t === 'n') {
      ws[addr].z = CURRENCY_NUM_FMT;
    }
  });

  finalizeWorksheetLayout(ws, rows, {
    bannerRowIndices: [0, 1],
    minWidths: { 0: 56, 1: 36 },
    maxColWidth: 80,
  });
  XLSX.utils.book_append_sheet(wb, ws, 'Fechamento Mensal');

  if (monthReceipts && monthReceipts.length > 0) {
    const recHeader = [
      'Data Efetiva Recebimento',
      'Nº Pedido',
      'Cliente',
      'Fornecedor',
      'Descrição do Repasse',
      'Forma de Pagamento',
      'Valor Recebido (R$)',
    ];
    const recRows = monthReceipts.map((r) => [
      r.date,
      r.orderNumber ? `#${r.orderNumber}` : '—',
      r.clientName || '—',
      r.supplierName || 'Importador',
      r.description,
      r.paymentMethod || 'PIX / Transferência',
      Number(r.amount) || 0,
    ]);
    const allRecRows = [recHeader, ...recRows];
    const wsRec = XLSX.utils.aoa_to_sheet(allRecRows);
    finalizeWorksheetLayout(wsRec, allRecRows, {
      currencyCols: [6],
      dataStartRow: 1,
      minWidths: { 0: 24, 1: 14, 2: 26, 3: 24, 4: 40, 5: 22, 6: 24 },
    });
    XLSX.utils.book_append_sheet(wb, wsRec, 'Comissões Recebidas');
  }

  return wb;
};

export const exportMonthlyClosingToExcel = (
  closing: MonthlyClosingData,
  monthReceipts?: FinancialMovement[]
) => {
  const wb = buildMonthlyClosingWorkbook(closing, monthReceipts);
  const title = `Fechamento_${closing.monthName}_${closing.year}`;
  downloadWorkbook(wb, `${title}.xlsx`);
};

/**
 * 8. Constrói e exporta Prestação de Contas com Fornecedor para Excel
 */
export const buildSupplierReconciliationWorkbook = (
  reconciliations: SupplierReconciliationItem[],
  supplierName: string,
  periodLabel: string
): XLSX.WorkBook => {
  const wb = XLSX.utils.book_new();

  const headerRows: unknown[][] = [
    ['MEU CONTROLE DE VENDAS — SEU FORNECEDOR'],
    [`DEMONSTRATIVO DE PRESTAÇÃO DE CONTAS E CONFERÊNCIA — ${supplierName.toUpperCase()}`],
    ['Período:', periodLabel],
    ['Data de Emissão:', new Date().toLocaleString('pt-BR')],
    ['Finalidade:', 'Conferência de pedidos encaminhados, faturamentos, pagamentos de clientes e comissões da representação.'],
    [],
  ];

  const tableHeader = [
    'Nº Pedido',
    'Data Venda',
    'Cliente',
    'Cidade',
    'Valor Original (R$)',
    'Valor Faturado Fornecedor (R$)',
    'Valor Pago pelo Cliente (R$)',
    'Status Pagamento Cliente',
    'Divergência Registrada',
    'Tipo Comissão',
    'Alíquota / Fixo',
    'Comissão Prevista (R$)',
    'Comissão Recebida (R$)',
    'Saldo Pendente (R$)',
    'Status Comissão',
    'Status Conciliação',
  ];

  const tableRows = reconciliations.map((r) => [
    r.orderNumber,
    r.orderDate,
    r.clientShortName,
    r.clientCity,
    r.originalAmount,
    r.invoicedAmount || r.originalAmount,
    r.clientPaidAmount || 0,
    r.clientPaymentStatus,
    r.divergenceReason || 'Sem divergência',
    r.commissionType === 'margin'
      ? 'Venda - Custo'
      : r.commissionType === 'percentage'
      ? 'Percentual'
      : r.commissionType === 'fixed'
      ? 'Valor Fixo'
      : 'Custo não informado',
    r.commissionRate
      ? `${r.commissionRate}%`
      : r.commissionFixedValue
      ? formatCurrency(r.commissionFixedValue)
      : r.commissionType === 'margin'
      ? 'Margem líquida'
      : 'A configurar',
    r.commissionExpected,
    r.commissionReceived,
    r.commissionPending,
    r.commissionStatus,
    r.reconciliationStatus,
  ]);

  const allRows = [...headerRows, tableHeader, ...tableRows];
  const ws = XLSX.utils.aoa_to_sheet(allRows);
  finalizeWorksheetLayout(ws, allRows, {
    bannerRowIndices: [0, 1, 2, 3, 4],
    currencyCols: [4, 5, 6, 11, 12, 13],
    dataStartRow: headerRows.length + 1,
    tableColCount: tableHeader.length,
    minWidths: {
      0: 14,
      1: 16,
      2: 26,
      3: 24,
      4: 22,
      5: 30,
      6: 28,
      7: 26,
      8: 32,
      9: 20,
      10: 20,
      11: 24,
      12: 24,
      13: 24,
      14: 24,
      15: 22,
    },
  });
  XLSX.utils.book_append_sheet(wb, ws, 'Prestação de Contas');

  return wb;
};

export const exportSupplierReconciliationToExcel = (
  reconciliations: SupplierReconciliationItem[],
  supplierName: string,
  periodLabel: string
) => {
  const wb = buildSupplierReconciliationWorkbook(reconciliations, supplierName, periodLabel);
  downloadWorkbook(
    wb,
    `Prestacao_Contas_${supplierName.replace(/\s+/g, '_')}_${periodLabel.replace(/[\/\s:]/g, '_')}.xlsx`
  );
};
