import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Client, FinancialMovement, Order, OrderItem, Product } from '../types';
import { formatCurrency } from './formatters';
import {
  findCatalogProductForItem,
  getCatalogCostPerPiece,
  resolveOrderItemDisplayName,
} from './orderCalculations';

/**
 * Remove qualquer menção interna a Custo de Produto, Lucro, Margem, Spread ou Comissão
 * para garantir que a Nota do Pedido em PDF enviada ao cliente exiba apenas
 * dados comerciais, preços de compra do cliente, custo operacional explícito (ex.: frete)
 * e valor total gasto no pedido.
 */
export function sanitizeNoteWithoutCosts(raw?: string | null): string {
  if (!raw) return '';
  let text = String(raw);

  // Remove blocos entre parênteses que mencionem custo interno, lucro, spread, margem ou comissão
  text = text.replace(/\([^)]*(?:Custo|Lucro|Spread|Margem|Comiss[aã]o|Repasse|A\s+receber)[^)]*\)/gi, '');

  // Remove trechos isolados com valores internos (Custo unitário/produto, Lucro, Spread, Comissão, Margem)
  text = text.replace(
    /(?:Custo(?:\s+(?:Unit[aá]rio|Total|Informado))?|Lucro(?:\s+L[ií]quido)?|Spread(?:\s+Real)?|Margem|Comiss[aã]o(?:\s+(?:Liberada|Prevista|Total))?|Repasse|Saldo\s+a\s+receber|A\s+receber)\s*:?\s*R\$\s*[\d.,]+(?:\s*\/\s*[a-zA-Zçãõáéíóú]+)?/gi,
    ''
  );

  // Limpa separadores órfãos e espaços extras
  text = text
    .replace(/\(\s*\)/g, '')
    .replace(/(?:\s*\|\s*){2,}/g, ' | ')
    .replace(/(?:^\s*\|\s*|\s*\|\s*$)/g, '')
    .replace(/\s*-\s*$/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.,;])/g, '$1')
    .trim();

  return text;
}

function sanitizeSupplierForNote(raw?: string | null): string {
  const val = (raw || '').trim();
  if (!val || /global\s*imports/i.test(val)) return 'Importador';
  return val;
}

function formatDateBr(dateStr?: string): string {
  if (!dateStr) return new Date().toLocaleDateString('pt-BR');
  if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
    const [y, m, d] = dateStr.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  const parsed = new Date(dateStr);
  return isNaN(parsed.getTime()) ? dateStr : parsed.toLocaleDateString('pt-BR');
}

function getItemSaleDisplay(it: OrderItem): { unitShort: string; pieces: number; salePriceLabel: string; subtotal: number } {
  const qty = Number(it.quantity) || 0;
  const u = (it.unit || 'duzia').toLowerCase();
  const unitShort =
    u === 'unidade'
      ? 'un'
      : u === 'caixa'
      ? 'cx'
      : u === 'dezena' || u === 'dez'
      ? 'dez'
      : 'dz';

  const pack =
    it.packQuantity && Number(it.packQuantity) > 0
      ? Number(it.packQuantity)
      : u === 'unidade'
      ? 1
      : u === 'caixa'
      ? 600
      : u === 'dezena' || u === 'dez'
      ? 10
      : 12;

  const extraUnits = u === 'duzia' || u === 'dezena' || u === 'dez' ? Number(it.extraUnits) || 0 : 0;

  const pieces =
    u === 'unidade'
      ? qty
      : u === 'duzia' || u === 'dezena' || u === 'dez'
      ? Math.max(1, qty * pack + extraUnits)
      : it.totalPieces && Number(it.totalPieces) > 0
      ? Number(it.totalPieces)
      : Math.max(1, qty * pack);

  const subtotal =
    Number(it.subtotal ?? 0) > 0
      ? Number(it.subtotal)
      : extraUnits !== 0
      ? Number(((pieces / pack) * (Number(it.unitPrice) || 0)).toFixed(2))
      : Number(((Number(it.unitPrice) || 0) * qty).toFixed(2));

  const isPieceBasis = it.pricingBasis === 'piece' || u === 'unidade';

  if (isPieceBasis) {
    const piecePrice =
      it.pricePerPiece && Number(it.pricePerPiece) > 0
        ? Number(it.pricePerPiece)
        : u === 'unidade' && Number(it.unitPrice) > 0
        ? Number(it.unitPrice)
        : pieces > 0 && subtotal > 0
        ? subtotal / pieces
        : Number(it.unitPrice || 0) / pack;

    return {
      unitShort,
      pieces,
      salePriceLabel: `${formatCurrency(piecePrice)} / pç`,
      subtotal,
    };
  }

  const packPrice =
    u === 'dezena' || u === 'dez' || u === 'caixa'
      ? Number(it.unitPrice) > 0
        ? Number(it.unitPrice)
        : qty > 0 && subtotal > 0
        ? subtotal / qty
        : 0
      : it.pricePerDozen && Number(it.pricePerDozen) > 0
      ? Number(it.pricePerDozen)
      : Number(it.unitPrice) > 0
      ? Number(it.unitPrice)
      : qty > 0 && subtotal > 0
      ? subtotal / qty
      : 0;

  return {
    unitShort,
    pieces,
    salePriceLabel: `${formatCurrency(packPrice)} / ${unitShort}`,
    subtotal,
  };
}

interface OperationalCostLine {
  category: string;
  description: string;
  amount: number;
}

function resolveOperationalCostsForOrder(
  order: Order,
  operationalMovements?: FinancialMovement[]
): OperationalCostLine[] {
  const matchedMovs = (operationalMovements || []).filter(
    (m) =>
      m.type === 'despesa_operacional' &&
      Number(m.amount) > 0 &&
      (m.orderId === order.id || (order.orderNumber && m.orderNumber === order.orderNumber))
  );

  if (matchedMovs.length > 0) {
    return matchedMovs.map((m) => {
      const cat = (m.category || 'Custo Operacional').trim();
      const rawDesc = (m.description || '').trim();
      // Se a descrição for apenas o padrão automático "Categoria — Pedido #XXXX (Cliente)", evita redundância mantendo destaque limpo
      const isAutoDesc =
        !rawDesc ||
        rawDesc.toLowerCase() === cat.toLowerCase() ||
        new RegExp(`^${cat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[—-]\\s*Pedido\\s*#`, 'i').test(rawDesc);

      return {
        category: cat,
        description: isAutoDesc ? '' : rawDesc,
        amount: Number(Number(m.amount).toFixed(2)),
      };
    });
  }

  if (Number(order.operationalCost || 0) > 0) {
    const cat = (order.operationalCostCategory || 'Frete / Envio').trim();
    const rawDesc = (order.operationalCostNotes || '').trim();
    const isAutoDesc =
      !rawDesc ||
      rawDesc.toLowerCase() === cat.toLowerCase() ||
      new RegExp(`^${cat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[—-]\\s*Pedido\\s*#`, 'i').test(rawDesc);

    return [
      {
        category: cat,
        description: isAutoDesc ? '' : rawDesc,
        amount: Number(Number(order.operationalCost).toFixed(2)),
      },
    ];
  }

  return [];
}

/**
 * Gera e faz o download direto de um PDF em formato de planilha (A4, grade estruturada)
 * para envio ao cliente: exibe dados do pedido, valor de compra dos produtos,
 * custo operacional ao final com destaque do motivo (ex.: Frete) e total geral gasto,
 * omitindo estritamente quaisquer informações de custo interno de produto, lucro ou comissão.
 */
function buildOrderNotePdfDocument(
  order: Order,
  customer?: Client,
  operationalMovements?: FinancialMovement[],
  catalogProducts?: Partial<Product>[]
): { doc: jsPDF; fileName: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const clientShort = order.clientShortName || customer?.shortName || '';
  const clientName = order.clientName || order.customerName || customer?.name || 'Cliente';
  const clientLabel =
    clientShort && clientShort.toLowerCase() !== clientName.toLowerCase()
      ? `${clientShort} — ${clientName}`
      : clientName;

  const orderDateBr = formatDateBr(order.orderDate || order.createdAt);

  const items = order.items || [];
  const computedPieces = items.reduce((sum, it) => sum + getItemSaleDisplay(it).pieces, 0);
  const totalPieces = items.length > 0 ? computedPieces : (order.totalPieces ?? 0);

  const itemsSubtotalSum = Number(items.reduce((sum, it) => sum + getItemSaleDisplay(it).subtotal, 0).toFixed(2));
  const discountAmount = Number(order.discountAmount || 0);
  const productsNetTotal =
    items.length > 0
      ? Math.max(0, Number((itemsSubtotalSum - discountAmount).toFixed(2)))
      : Number(order.totalAmount ?? 0);

  const operationalLines = resolveOperationalCostsForOrder(order, operationalMovements);
  const operationalTotal = Number(
    operationalLines.reduce((sum, op) => sum + op.amount, 0).toFixed(2)
  );
  const grandTotal = Number((productsNetTotal + operationalTotal).toFixed(2));

  // ============================================================================
  // 1. IDENTIFICAÇÃO SIMPLIFICADA: SOMENTE CLIENTE E DATA
  // ============================================================================
  autoTable(doc, {
    startY: 14,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.6,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 22, textColor: [51, 65, 85] },
      1: { cellWidth: contentWidth - 78, fontStyle: 'bold' },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 28, textColor: [51, 65, 85] },
      3: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
    },
    body: [['Cliente', clientLabel, 'Data da Venda', orderDateBr]],
  });

  const afterClientY = (doc as any).lastAutoTable.finalY + 5;

  // ============================================================================
  // 3. TABELA DE PRODUTOS (VALOR DE COMPRA DO CLIENTE & TOTAL DOS PRODUTOS)
  // ============================================================================
  const tableRows = items.map((it, idx) => {
    const { pieces, salePriceLabel, subtotal } = getItemSaleDisplay(it);
    const resolvedName = resolveOrderItemDisplayName(it, catalogProducts);
    const cleanItemName = sanitizeNoteWithoutCosts(resolvedName) || resolvedName || 'Produto';

    return [
      String(idx + 1).padStart(2, '0'),
      it.code || '—',
      cleanItemName,
      `${pieces.toLocaleString('pt-BR')} pçs`,
      salePriceLabel,
      formatCurrency(subtotal),
    ];
  });

  if (tableRows.length === 0) {
    tableRows.push([
      '01',
      '—',
      'Pedido registrado conforme negociação comercial',
      `${totalPieces.toLocaleString('pt-BR')} pçs`,
      '—',
      formatCurrency(productsNetTotal),
    ]);
  }

  autoTable(doc, {
    startY: afterClientY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      lineColor: [51, 65, 85],
      lineWidth: 0.25,
      cellPadding: 2.5,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 13, fontStyle: 'bold' },
      1: { halign: 'center', cellWidth: 22, font: 'courier', fontStyle: 'bold' },
      2: { halign: 'left' },
      3: { halign: 'right', cellWidth: 22, fontStyle: 'bold' },
      4: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
      5: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
    },
    head: [['Item', 'Código', 'Descrição do Produto', 'Peças', 'Valor Compra', 'Total Item']],
    body: tableRows,
    foot: [
      [
        {
          content: `COMPRA DO CLIENTE (PRODUTOS): ${items.length} ${items.length === 1 ? 'item' : 'itens'}`,
          colSpan: 3,
          styles: { halign: 'left', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
        },
        {
          content: `${totalPieces.toLocaleString('pt-BR')} pçs`,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
        },
        {
          content: 'TOTAL PRODUTOS',
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [15, 23, 42], textColor: [255, 255, 255] },
        },
        {
          content: formatCurrency(productsNetTotal),
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [209, 250, 229], textColor: [6, 95, 70] },
        },
      ],
    ],
    showFoot: 'lastPage',
  });

  // ============================================================================
  // 4. FECHAMENTO FINANCEIRO: SOMENTE VALOR TOTAL GERAL DO PEDIDO
  // ============================================================================
  let afterTableY = (doc as any).lastAutoTable.finalY + 5;
  if (afterTableY + 20 > pageHeight - 14) {
    doc.addPage();
    afterTableY = 16;
  }

  autoTable(doc, {
    startY: afterTableY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.8,
      lineColor: [148, 163, 184],
      lineWidth: 0.3,
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'left' },
      1: { halign: 'right', cellWidth: 42 },
    },
    body: [
      [
        {
          content: 'VALOR TOTAL GERAL DO PEDIDO',
          styles: {
            fillColor: [15, 23, 42], // Slate-900
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9,
          },
        },
        {
          content: formatCurrency(grandTotal),
          styles: {
            halign: 'right',
            fillColor: [209, 250, 229], // Emerald-100
            textColor: [6, 95, 70], // Emerald-800
            fontStyle: 'bold',
            fontSize: 10.5,
          },
        },
      ],
    ],
  });

  // Rodapé com numeração de páginas em todas as folhas
  const totalPages = doc.getNumberOfPages();
  const emissionDate = new Date().toLocaleDateString('pt-BR');
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Nota do Pedido para Cliente • Emitido em ${emissionDate}`,
      margin,
      pageHeight - 7
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  const safeClient = (clientShort || clientName || 'Cliente')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);

  const fileName = `Nota_Pedido_${order.orderNumber}_${safeClient || 'Venda'}.pdf`;
  return { doc, fileName };
}

export function generateOrderNotePdfFile(
  order: Order,
  customer?: Client,
  operationalMovements?: FinancialMovement[],
  autoDownload: boolean = true,
  catalogProducts?: Partial<Product>[]
): { fileName: string; blob: Blob } {
  const { doc, fileName } = buildOrderNotePdfDocument(
    order,
    customer,
    operationalMovements,
    catalogProducts
  );
  const blob = doc.output('blob');
  if (autoDownload) {
    doc.save(fileName);
  }
  return { fileName, blob };
}

export function generateOrderNotePdf(
  order: Order,
  customer?: Client,
  operationalMovements?: FinancialMovement[],
  catalogProducts?: Partial<Product>[]
): string {
  const { doc, fileName } = buildOrderNotePdfDocument(
    order,
    customer,
    operationalMovements,
    catalogProducts
  );
  doc.save(fileName);
  return fileName;
}

export interface SupplierPdfItemRow {
  indexLabel: string;
  code: string;
  name: string;
  qtyLabel: string;
  pieces: number;
  unitShort: string;
  costUnitLabel: string;
  totalCostLabel: string;
  costAmount: number;
  hasCost: boolean;
  isNegotiatedCost: boolean;
}

export interface SupplierOrderPdfData {
  items: SupplierPdfItemRow[];
  totalDozens: number;
  totalDezenas: number;
  totalLooseUnits: number;
  totalPieces: number;
  volumeSummary: string;
  totalCostAmount: number;
  hasCostConfigured: boolean;
  configuredItemsCount: number;
  unconfiguredItemsCount: number;
  usedOrderLevelFallbackCost: boolean;
}

/**
 * Resolve estritamente os dados da Nota PDF Fornecedor (Separação & Conferência de Custo):
 * - Inclui código, descrição do produto, quantidade/peças e custo (isolado do pedido ou catálogo).
 * - Nunca utiliza nem expõe preços de venda ao cliente, descontos comerciais ou margem/comissão.
 */
export function resolveSupplierOrderPdfData(
  order: Order,
  catalogProducts?: Partial<Product>[]
): SupplierOrderPdfData {
  const rawItems = order.items || [];
  const catalog = catalogProducts || [];

  const totalDozens =
    rawItems.length > 0
      ? rawItems.reduce((sum, it) => {
          const q = Number(it.quantity) || 0;
          if (it.unit === 'caixa') return sum + q * ((it.packQuantity || 600) / 12);
          if (it.unit === 'duzia' || !it.unit) return sum + q;
          return sum;
        }, 0)
      : (order.totalDozens ?? 0);

  const totalDezenas = rawItems.reduce((sum, it) => {
    const q = Number(it.quantity) || 0;
    const u = (it.unit || '').toLowerCase();
    return u === 'dezena' || u === 'dez' ? sum + q : sum;
  }, 0);

  const totalLooseUnits = rawItems.reduce((sum, it) => {
    const u = (it.unit || '').toLowerCase();
    if (u === 'unidade') return sum + (Number(it.quantity) || 0);
    if (u === 'duzia' || u === 'dezena' || u === 'dez' || !u) return sum + (Number(it.extraUnits) || 0);
    return sum;
  }, 0);

  let totalPiecesComputed = 0;
  let totalCostSum = 0;
  let configuredItemsCount = 0;
  let unconfiguredItemsCount = 0;

  const resolvedItems: SupplierPdfItemRow[] = rawItems.map((it, idx) => {
    const qty = Number(it.quantity) || 0;
    const u = (it.unit || 'duzia').toLowerCase();
    const unitShort =
      u === 'unidade'
        ? 'un'
        : u === 'caixa'
        ? 'cx'
        : u === 'dezena' || u === 'dez'
        ? 'dez'
        : 'dz';

    const pack =
      it.packQuantity && Number(it.packQuantity) > 0
        ? Number(it.packQuantity)
        : u === 'unidade'
        ? 1
        : u === 'caixa'
        ? 600
        : u === 'dezena' || u === 'dez'
        ? 10
        : 12;

    const extraUnits = u === 'duzia' || u === 'dezena' || u === 'dez' ? Number(it.extraUnits) || 0 : 0;
    const pieces =
      u === 'unidade'
        ? qty
        : u === 'duzia' || u === 'dezena' || u === 'dez'
        ? Math.max(1, qty * pack + extraUnits)
        : it.totalPieces && Number(it.totalPieces) > 0
        ? Number(it.totalPieces)
        : Math.max(1, qty * pack);

    totalPiecesComputed += pieces;

    const adjLabel =
      extraUnits > 0 ? ` +${extraUnits}un` : extraUnits < 0 ? ` -${Math.abs(extraUnits)}un` : '';
    const qtyLabel = `${qty} ${unitShort}${adjLabel}`;

    const matchedProd = findCatalogProductForItem(it, catalog);
    const catalogPerPiece = getCatalogCostPerPiece(matchedProd);

    let hasCost = false;
    let costAmount = 0;
    let costPerPiece = 0;
    let costPerPack = 0;
    let isNegotiatedCost = false;

    // 1º Prioridade: custo isolado informado no próprio item do pedido
    if (it.totalCost !== undefined && Number(it.totalCost) > 0) {
      hasCost = true;
      costAmount = Number(Number(it.totalCost).toFixed(2));
      costPerPiece = pieces > 0 ? costAmount / pieces : 0;
      costPerPack =
        it.costPrice !== undefined && Number(it.costPrice) > 0
          ? Number(it.costPrice)
          : costPerPiece * pack;
      if (catalogPerPiece && Math.abs(costPerPiece - catalogPerPiece) > 0.005) {
        isNegotiatedCost = true;
      }
    } else if (it.costPrice !== undefined && Number(it.costPrice) > 0) {
      hasCost = true;
      costPerPack = Number(it.costPrice);
      costPerPiece = pack > 0 ? costPerPack / pack : costPerPack;
      costAmount =
        extraUnits !== 0 && (u === 'duzia' || u === 'dezena' || u === 'dez')
          ? Number(((pieces / pack) * costPerPack).toFixed(2))
          : Number((costPerPack * qty).toFixed(2));
      if (catalogPerPiece && Math.abs(costPerPiece - catalogPerPiece) > 0.005) {
        isNegotiatedCost = true;
      }
    } else if (catalogPerPiece !== undefined && catalogPerPiece > 0 && pieces > 0) {
      // 2º Prioridade: custo padrão cadastrado no catálogo (1 dz = 12 pçs, 1 dez = 10 pçs)
      hasCost = true;
      costPerPiece = catalogPerPiece;
      costPerPack = catalogPerPiece * pack;
      costAmount = Number((catalogPerPiece * pieces).toFixed(2));
    }

    if (hasCost && costAmount > 0) {
      configuredItemsCount += 1;
      totalCostSum += costAmount;
    } else {
      hasCost = false;
      costAmount = 0;
      unconfiguredItemsCount += 1;
    }

    const isPieceBasis = it.pricingBasis === 'piece' || u === 'unidade';
    const costUnitLabel = hasCost
      ? isPieceBasis
        ? `${formatCurrency(costPerPiece)} / pç`
        : `${formatCurrency(costPerPack)} / ${unitShort}`
      : 'Não informado';

    const resolvedName = resolveOrderItemDisplayName(it, catalog);
    const cleanName = sanitizeNoteWithoutCosts(resolvedName) || resolvedName || 'Produto';

    return {
      indexLabel: String(idx + 1).padStart(2, '0'),
      code: it.code || '—',
      name: cleanName,
      qtyLabel,
      pieces,
      unitShort,
      costUnitLabel,
      totalCostLabel: hasCost ? formatCurrency(costAmount) : 'Não informado',
      costAmount,
      hasCost,
      isNegotiatedCost,
    };
  });

  const totalPieces = rawItems.length > 0 ? totalPiecesComputed : (order.totalPieces ?? 0);

  let finalTotalCost = Number(totalCostSum.toFixed(2));
  let usedOrderLevelFallbackCost = false;
  if (configuredItemsCount === 0 && order.totalCost !== undefined && Number(order.totalCost) > 0) {
    finalTotalCost = Number(Number(order.totalCost).toFixed(2));
    usedOrderLevelFallbackCost = true;
  }

  const volumeParts: string[] = [];
  if (totalDozens > 0) volumeParts.push(`${totalDozens} dz`);
  if (totalDezenas > 0) volumeParts.push(`${totalDezenas} dez`);
  if (totalLooseUnits > 0) volumeParts.push(`+${totalLooseUnits} un`);
  else if (totalLooseUnits < 0) volumeParts.push(`-${Math.abs(totalLooseUnits)} un`);
  const volumeSummary = volumeParts.length > 0 ? volumeParts.join(' ') : '0 dz';

  return {
    items: resolvedItems,
    totalDozens,
    totalDezenas,
    totalLooseUnits,
    totalPieces,
    volumeSummary,
    totalCostAmount: finalTotalCost,
    hasCostConfigured: configuredItemsCount > 0 || usedOrderLevelFallbackCost,
    configuredItemsCount,
    unconfiguredItemsCount: usedOrderLevelFallbackCost ? 0 : unconfiguredItemsCount,
    usedOrderLevelFallbackCost,
  };
}

/**
 * Gera a Nota PDF Fornecedor (Separação & Conferência de Custo):
 * - Exibe Código, Nome do Produto, Quantidade, Peças e Custo (unitário e total).
 * - Omite estritamente valores de venda ao cliente, pagamento do cliente, margem ou comissão.
 */
function buildSupplierOrderNotePdfDocument(
  order: Order,
  customer?: Client,
  catalogProducts?: Partial<Product>[]
): { doc: jsPDF; fileName: string } {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;

  const supplierName = sanitizeSupplierForNote(order.supplierName);

  const clientShort = order.clientShortName || customer?.shortName || '';
  const clientName = order.clientName || order.customerName || customer?.name || 'Cliente';
  const clientLabel =
    clientShort && clientShort.toLowerCase() !== clientName.toLowerCase()
      ? `${clientShort} — ${clientName}`
      : clientName;

  const orderDateBr = formatDateBr(order.orderDate || order.createdAt);
  const supplierData = resolveSupplierOrderPdfData(order, catalogProducts);

  // ============================================================================
  // 1. IDENTIFICAÇÃO DO PEDIDO PARA SEPARAÇÃO
  // ============================================================================
  autoTable(doc, {
    startY: 14,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.3,
      cellPadding: 2.5,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 26, textColor: [51, 65, 85] },
      1: { cellWidth: contentWidth - 86, fontStyle: 'bold' },
      2: { fontStyle: 'bold', fillColor: [241, 245, 249], cellWidth: 28, textColor: [51, 65, 85] },
      3: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
    },
    body: [
      ['Fornecedor', supplierName, 'Data do Pedido', orderDateBr],
      [
        'Cliente / Ref.',
        clientLabel,
        'Total de Peças',
        `${supplierData.totalPieces.toLocaleString('pt-BR')} pçs`,
      ],
    ],
  });

  const afterHeaderY = (doc as any).lastAutoTable.finalY + 5;

  // ============================================================================
  // 3. TABELA DE PRODUTOS (CÓDIGO, PRODUTO, PEÇAS E CUSTO)
  // ============================================================================
  const tableRows = supplierData.items.map((row) => [
    row.indexLabel,
    row.code,
    row.name,
    `${row.pieces.toLocaleString('pt-BR')} pçs`,
    row.costUnitLabel,
    row.totalCostLabel,
  ]);

  if (tableRows.length === 0) {
    tableRows.push([
      '01',
      '—',
      'Itens conforme separação do pedido',
      `${supplierData.totalPieces.toLocaleString('pt-BR')} pçs`,
      '—',
      supplierData.hasCostConfigured ? formatCurrency(supplierData.totalCostAmount) : 'Não informado',
    ]);
  }

  autoTable(doc, {
    startY: afterHeaderY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      lineColor: [51, 65, 85],
      lineWidth: 0.25,
      cellPadding: 2.5,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      lineColor: [148, 163, 184],
      lineWidth: 0.25,
      textColor: [15, 23, 42],
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 13, fontStyle: 'bold' },
      1: { halign: 'center', cellWidth: 22, font: 'courier', fontStyle: 'bold' },
      2: { halign: 'left' },
      3: { halign: 'right', cellWidth: 22, fontStyle: 'bold' },
      4: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
      5: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
    },
    head: [['Item', 'Código', 'Descrição do Produto', 'Peças', 'Custo Unit.', 'Total Custo']],
    body: tableRows,
    foot: [
      [
        {
          content: `SEPARAÇÃO FORNECEDOR: ${supplierData.items.length} ${supplierData.items.length === 1 ? 'item' : 'itens'}`,
          colSpan: 3,
          styles: { halign: 'left', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
        },
        {
          content: `${supplierData.totalPieces.toLocaleString('pt-BR')} pçs`,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
        },
        {
          content: 'TOTAL CUSTO',
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [30, 41, 59], textColor: [255, 255, 255] },
        },
        {
          content: supplierData.hasCostConfigured
            ? formatCurrency(supplierData.totalCostAmount)
            : 'A conferir',
          styles: {
            halign: 'right',
            fontStyle: 'bold',
            fillColor: [254, 243, 199],
            textColor: [120, 53, 15],
          },
        },
      ],
    ],
    showFoot: 'lastPage',
  });

  // ============================================================================
  // 4. FECHAMENTO DE CONFERÊNCIA DE CUSTO: SOMENTE VALOR TOTAL GERAL DO PEDIDO
  // ============================================================================
  let afterTableY = (doc as any).lastAutoTable.finalY + 5;
  if (afterTableY + 20 > pageHeight - 14) {
    doc.addPage();
    afterTableY = 16;
  }

  autoTable(doc, {
    startY: afterTableY,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.8,
      lineColor: [148, 163, 184],
      lineWidth: 0.3,
      valign: 'middle',
    },
    columnStyles: {
      0: { halign: 'left' },
      1: { halign: 'right', cellWidth: 42 },
    },
    body: [
      [
        {
          content: 'VALOR TOTAL GERAL DO PEDIDO',
          styles: {
            fillColor: [30, 41, 59],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9,
          },
        },
        {
          content: supplierData.hasCostConfigured
            ? formatCurrency(supplierData.totalCostAmount)
            : 'Não informado',
          styles: {
            halign: 'right',
            fillColor: [254, 243, 199],
            textColor: [120, 53, 15],
            fontStyle: 'bold',
            fontSize: 10.5,
          },
        },
      ],
    ],
  });

  // Rodapé com numeração de páginas em todas as folhas
  const totalPages = doc.getNumberOfPages();
  const emissionDate = new Date().toLocaleDateString('pt-BR');
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Nota PDF Fornecedor (Separação & Conferência de Custo) • Emitido em ${emissionDate}`,
      margin,
      pageHeight - 7
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  const safeClient = (clientShort || clientName || 'Fornecedor')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);

  const fileName = `Nota_Fornecedor_Pedido_${order.orderNumber}_${safeClient || 'Separacao'}.pdf`;
  return { doc, fileName };
}

export function generateSupplierOrderNotePdfFile(
  order: Order,
  customer?: Client,
  catalogProducts?: Partial<Product>[],
  autoDownload: boolean = true
): { fileName: string; blob: Blob } {
  const { doc, fileName } = buildSupplierOrderNotePdfDocument(order, customer, catalogProducts);
  const blob = doc.output('blob');
  if (autoDownload) {
    doc.save(fileName);
  }
  return { fileName, blob };
}

export function generateSupplierOrderNotePdf(
  order: Order,
  customer?: Client,
  catalogProducts?: Partial<Product>[]
): string {
  const { doc, fileName } = buildSupplierOrderNotePdfDocument(order, customer, catalogProducts);
  doc.save(fileName);
  return fileName;
}

export async function shareOrDownloadPdfFile(params: {
  blob: Blob;
  fileName: string;
  title: string;
  text?: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { blob, fileName, title, text } = params;

  const isMobileUa =
    typeof navigator !== 'undefined' &&
    /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent || '');

  if (
    isMobileUa &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File === 'function'
  ) {
    try {
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
      const shareData: ShareData = {
        title,
        ...(text ? { text } : {}),
        files: [pdfFile],
      };
      if (!navigator.canShare || navigator.canShare({ files: [pdfFile] })) {
        await navigator.share(shareData);
        return 'shared';
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to direct download on any non-abort error
    }
  }

  // Standard file download fallback (desktop or browsers without file Web Share)
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  return 'downloaded';
}
