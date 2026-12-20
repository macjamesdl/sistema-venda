import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  X,
  ClipboardCheck,
  Package,
  DollarSign,
  TrendingUp,
  Layers,
  Copy,
  Check,
  FileSpreadsheet,
  FileText,
  AlertTriangle,
  Users,
  Trash2,
} from 'lucide-react';
import { Order, Product } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import {
  calculateItemTotalCost,
  calculateOrderReceivable,
  findCatalogProductForItem,
  getCatalogCostPerPiece,
  resolveItemSaleAmount,
  resolveItemTotalPieces,
  resolveOrderItemDisplayName,
} from '../../lib/orderCalculations';
import { finalizeWorksheetLayout } from '../../lib/exportUtils';
import { formatDateBR } from '../../lib/dateFilters';

interface OrdersSurveyModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedOrders: Order[];
  products: Product[];
  periodLabel?: string;
  onRemoveOrder: (orderId: string) => void;
  onSelectOrderDetails?: (order: Order) => void;
}

interface ConsolidatedProductRow {
  key: string;
  code: string;
  name: string;
  orderNumbers: string[];
  totalPieces: number;
  totalDozens: number;
  totalDezenas: number;
  looseUnits: number;
  totalSale: number;
  totalCost: number;
  hasAllCosts: boolean;
  totalReceivable: number;
}

export const OrdersSurveyModal: React.FC<OrdersSurveyModalProps> = ({
  isOpen,
  onClose,
  selectedOrders,
  products,
  periodLabel,
  onRemoveOrder,
  onSelectOrderDetails,
}) => {
  const [activeTab, setActiveTab] = useState<'products' | 'orders'>('products');
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);

  const survey = useMemo(() => {
    const activeOrders = selectedOrders.filter(
      (o) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled'
    );
    const cancelledOrders = selectedOrders.filter(
      (o) => o.orderStatus === 'cancelado' || o.status === 'cancelled'
    );

    const uniqueClients = new Set<string>();
    let totalSales = 0;
    let totalCost = 0;
    let totalReceivableExpected = 0;
    let totalReceived = 0;
    let totalPending = 0;
    let totalPieces = 0;
    let totalDozens = 0;
    let totalDezenas = 0;
    let totalLooseUnits = 0;
    let ordersWithoutCost = 0;
    let itemsWithoutCost = 0;
    let paidToSupplierTotal = 0;
    let pendingToSupplierTotal = 0;

    const productMap = new Map<string, ConsolidatedProductRow>();

    const perOrderDetails = activeOrders.map((order) => {
      const calc = calculateOrderReceivable(order, products);
      const clientLabel =
        order.clientShortName || order.clientName || order.customerName || 'Cliente';
      uniqueClients.add(order.clientId || order.customerId || clientLabel);

      totalSales += order.totalAmount || 0;
      totalCost += calc.costAmount;
      totalReceivableExpected += calc.receivableExpected;
      totalReceived += calc.receivedAmount;
      totalPending += calc.receivablePending;
      if (!calc.hasCostConfigured || calc.unconfiguredItemsCount > 0) {
        ordersWithoutCost += 1;
      }
      itemsWithoutCost += calc.unconfiguredItemsCount;

      const orderTotal = order.totalAmount || 0;
      const orderPaid =
        order.clientPaymentStatus === 'pago_ao_fornecedor'
          ? orderTotal
          : order.clientPaymentStatus === 'pagamento_parcial' || (order.supplierReceivedAmount || 0) > 0
          ? Math.min(orderTotal, Number(order.supplierReceivedAmount || 0))
          : 0;
      paidToSupplierTotal += orderPaid;
      pendingToSupplierTotal += Math.max(0, Number((orderTotal - orderPaid).toFixed(2)));

      const items = order.items || [];
      let orderDozens = 0;
      let orderDezenas = 0;
      let orderLooseUnits = 0;
      let orderPieces = 0;

      items.forEach((it) => {
        const matchedProd = findCatalogProductForItem(it, products);
        const pieces = resolveItemTotalPieces(it, matchedProd);
        const itemSale = resolveItemSaleAmount(it);
        const qty = Number(it.quantity) || 0;
        const unit = (it.unit || 'duzia').toLowerCase().trim();

        orderPieces += pieces;
        if (unit === 'dezena' || unit === 'dez') {
          orderDezenas += qty;
          orderLooseUnits += Number(it.extraUnits) || 0;
        } else if (unit === 'unidade' || unit === 'un' || unit === 'peça' || unit === 'peca') {
          orderLooseUnits += qty;
        } else if (unit === 'caixa' || unit === 'cx') {
          orderDozens += Math.round(pieces / 12);
        } else {
          orderDozens += qty;
          orderLooseUnits += Number(it.extraUnits) || 0;
        }

        // Resolve item cost strictly (manual first, then live catalog, else undefined)
        let resolvedCost = calculateItemTotalCost(it);
        if (resolvedCost === undefined) {
          const costPerPiece = getCatalogCostPerPiece(matchedProd);
          if (costPerPiece !== undefined && costPerPiece > 0 && pieces > 0) {
            resolvedCost = Number((costPerPiece * pieces).toFixed(2));
          }
        }

        const hasCost = resolvedCost !== undefined && resolvedCost > 0;
        const code = (it.code || matchedProd?.code || 'SEM-COD').trim();
        const name = resolveOrderItemDisplayName(it, products);
        const groupKey = `${code.toUpperCase()}::${name.toUpperCase()}`;

        const existing = productMap.get(groupKey) || {
          key: groupKey,
          code,
          name,
          orderNumbers: [],
          totalPieces: 0,
          totalDozens: 0,
          totalDezenas: 0,
          looseUnits: 0,
          totalSale: 0,
          totalCost: 0,
          hasAllCosts: true,
          totalReceivable: 0,
        };

        if (!existing.orderNumbers.includes(order.orderNumber)) {
          existing.orderNumbers.push(order.orderNumber);
        }
        existing.totalPieces += pieces;
        if (unit === 'dezena' || unit === 'dez') {
          existing.totalDezenas += qty;
          existing.looseUnits += Number(it.extraUnits) || 0;
        } else if (unit === 'unidade' || unit === 'un' || unit === 'peça' || unit === 'peca') {
          existing.looseUnits += qty;
        } else if (unit === 'caixa' || unit === 'cx') {
          existing.totalDozens += Math.round(pieces / 12);
        } else {
          existing.totalDozens += qty;
          existing.looseUnits += Number(it.extraUnits) || 0;
        }

        existing.totalSale += itemSale;
        if (hasCost) {
          existing.totalCost += resolvedCost!;
          existing.totalReceivable += Math.max(0, itemSale - resolvedCost!);
        } else {
          existing.hasAllCosts = false;
        }

        productMap.set(groupKey, existing);
      });

      if (items.length === 0) {
        orderPieces = order.totalPieces || 0;
        orderDozens = order.totalDozens || 0;
      }

      totalPieces += orderPieces;
      totalDozens += orderDozens;
      totalDezenas += orderDezenas;
      totalLooseUnits += orderLooseUnits;

      return {
        order,
        calc,
        orderPieces,
        orderDozens,
      };
    });

    const consolidatedProducts = Array.from(productMap.values()).sort(
      (a, b) => b.totalPieces - a.totalPieces || b.totalSale - a.totalSale
    );

    const avgOrderTicket = activeOrders.length > 0 ? totalSales / activeOrders.length : 0;

    return {
      activeOrders,
      cancelledOrders,
      perOrderDetails,
      consolidatedProducts,
      uniqueClientsCount: uniqueClients.size,
      totalSales: Number(totalSales.toFixed(2)),
      totalCost: Number(totalCost.toFixed(2)),
      totalReceivableExpected: Number(totalReceivableExpected.toFixed(2)),
      totalReceived: Number(totalReceived.toFixed(2)),
      totalPending: Number(totalPending.toFixed(2)),
      totalPieces,
      totalDozens,
      totalDezenas,
      totalLooseUnits,
      ordersWithoutCost,
      itemsWithoutCost,
      paidToSupplierTotal: Number(paidToSupplierTotal.toFixed(2)),
      pendingToSupplierTotal: Number(pendingToSupplierTotal.toFixed(2)),
      avgOrderTicket: Number(avgOrderTicket.toFixed(2)),
    };
  }, [selectedOrders, products]);

  if (!isOpen) return null;

  const formatVolumeSummary = (dz: number, dez: number, un: number) => {
    const parts: string[] = [];
    if (dz > 0) parts.push(`${dz} dz`);
    if (dez > 0) parts.push(`${dez} dez`);
    if (un > 0) parts.push(`${parts.length > 0 ? '+' : ''}${un} un`);
    return parts.length > 0 ? parts.join(' ') : '0 dz';
  };

  const handleCopyWhatsApp = async () => {
    const lines: string[] = [
      `📊 *LEVANTAMENTO DE PEDIDOS — SEU FORNECEDOR*`,
      periodLabel ? `📅 *Período:* ${periodLabel}` : '',
      `📋 *Pedidos Ativos:* ${survey.activeOrders.length} (${survey.uniqueClientsCount} cliente(s))`,
      `📦 *Volume Total:* ${survey.totalPieces.toLocaleString('pt-BR')} peças (${formatVolumeSummary(
        survey.totalDozens,
        survey.totalDezenas,
        survey.totalLooseUnits
      )})`,
      `💰 *Total em Vendas:* ${formatCurrency(survey.totalSales)}`,
      `📈 *Margem / A Receber (Venda - Custo):* ${formatCurrency(survey.totalReceivableExpected)}`,
      '',
      `🧾 *Pedidos Incluídos:*`,
      ...survey.perOrderDetails.map(
        ({ order, calc, orderPieces }) =>
          `• #${order.orderNumber} (${formatDateBR(order.orderDate || order.createdAt)}) — ${
            order.clientShortName || order.clientName || 'Cliente'
          }: ${orderPieces} pçs | ${formatCurrency(order.totalAmount)}${
            calc.hasCostConfigured ? ` | A Receber: ${formatCurrency(calc.receivableExpected)}` : ''
          }`
      ),
    ];

    if (survey.consolidatedProducts.length > 0) {
      lines.push('', `📦 *Consolidado por Produto:*`);
      survey.consolidatedProducts.forEach((p) => {
        lines.push(
          `• [${p.code}] ${p.name}: ${p.totalPieces} pçs (${formatVolumeSummary(
            p.totalDozens,
            p.totalDezenas,
            p.looseUnits
          )}) — ${formatCurrency(p.totalSale)}`
        );
      });
    }

    const text = lines.filter((l) => l !== undefined).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWhatsApp(true);
      setTimeout(() => setCopiedWhatsApp(false), 2500);
    } catch {
      // Fallback copy
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedWhatsApp(true);
      setTimeout(() => setCopiedWhatsApp(false), 2500);
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    const summaryRows: unknown[][] = [
      ['LEVANTAMENTO DE PEDIDOS SELECIONADOS — SEU FORNECEDOR'],
      ['Período / Filtro:', periodLabel || 'Seleção manual na listagem'],
      ['Data da emissão:', new Date().toLocaleString('pt-BR')],
      ['Pedidos Ativos Selecionados:', survey.activeOrders.length],
      ['Clientes Únicos:', survey.uniqueClientsCount],
      ['Total de Peças:', survey.totalPieces],
      ['Total em Vendas:', survey.totalSales],
      ['Custo Total Configurado:', survey.totalCost],
      ['A Receber (Venda - Custo):', survey.totalReceivableExpected],
      ['Já Recebido (Comissão):', survey.totalReceived],
      ['Saldo A Receber:', survey.totalPending],
      [],
      ['Nº Pedido', 'Data', 'Cliente', 'Praça / Cidade', 'Peças', 'Valor Venda (R$)', 'Custo (R$)', 'A Receber (R$)', 'Pgto Fornecedor'],
      ...survey.perOrderDetails.map(({ order, calc, orderPieces }) => [
        `#${order.orderNumber}`,
        formatDateBR(order.orderDate || order.createdAt),
        order.clientShortName || order.clientName || 'Cliente',
        order.clientCity || order.customerCity || '-',
        orderPieces,
        Number((order.totalAmount || 0).toFixed(2)),
        calc.hasCostConfigured ? Number(calc.costAmount.toFixed(2)) : 0,
        calc.hasCostConfigured ? Number(calc.receivableExpected.toFixed(2)) : 0,
        order.clientPaymentStatus === 'pago_ao_fornecedor'
          ? 'Pago ao Fornecedor'
          : order.clientPaymentStatus === 'em_atraso'
          ? 'Em atraso'
          : 'A conferir',
      ]),
    ];

    const wsOrders = XLSX.utils.aoa_to_sheet(summaryRows);
    finalizeWorksheetLayout(wsOrders, summaryRows, {
      bannerRowIndices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      currencyCols: [5, 6, 7],
      dataStartRow: 13,
      tableColCount: 9,
      minWidths: { 0: 14, 1: 14, 2: 28, 3: 22, 4: 12, 5: 18, 6: 18, 7: 18, 8: 20 },
    });
    XLSX.utils.book_append_sheet(wb, wsOrders, 'Pedidos Selecionados');

    const prodRows: unknown[][] = [
      ['LEVANTAMENTO CONSOLIDADO POR PRODUTO'],
      ['Total de Produtos Distintos:', survey.consolidatedProducts.length],
      [],
      ['Código', 'Produto', 'Pedidos', 'Volume', 'Total Peças', 'Venda Total (R$)', 'Custo Total (R$)', 'Margem / A Receber (R$)'],
      ...survey.consolidatedProducts.map((p) => [
        p.code,
        p.name,
        p.orderNumbers.map((n) => `#${n}`).join(', '),
        formatVolumeSummary(p.totalDozens, p.totalDezenas, p.looseUnits),
        p.totalPieces,
        Number(p.totalSale.toFixed(2)),
        Number(p.totalCost.toFixed(2)),
        Number(p.totalReceivable.toFixed(2)),
      ]),
    ];

    const wsProds = XLSX.utils.aoa_to_sheet(prodRows);
    finalizeWorksheetLayout(wsProds, prodRows, {
      bannerRowIndices: [0, 1],
      currencyCols: [5, 6, 7],
      dataStartRow: 4,
      tableColCount: 8,
      minWidths: { 0: 14, 1: 34, 2: 24, 3: 16, 4: 14, 5: 18, 6: 18, 7: 22 },
    });
    XLSX.utils.book_append_sheet(wb, wsProds, 'Produtos Consolidados');

    const stamp = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `Levantamento_Pedidos_${stamp}.xlsx`);
  };

  const handleExportPdf = () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();

    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageW, 28, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('LEVANTAMENTO DE PEDIDOS SELECIONADOS', 14, 12);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Emitido em ${new Date().toLocaleString('pt-BR')}${
        periodLabel ? ` • ${periodLabel}` : ''
      }`,
      14,
      19
    );

    // KPI Summary (somente valor bruto da venda e volume — sem exibir custo ou comissão)
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    const summaryY = 36;
    doc.text(
      `Pedidos Ativos: ${survey.activeOrders.length} (${survey.uniqueClientsCount} clientes)   |   Volume: ${survey.totalPieces.toLocaleString(
        'pt-BR'
      )} peças (${formatVolumeSummary(survey.totalDozens, survey.totalDezenas, survey.totalLooseUnits)})`,
      14,
      summaryY
    );
    doc.text(
      `Valor Total Bruto das Vendas: ${formatCurrency(survey.totalSales)}${
        survey.paidToSupplierTotal > 0
          ? `   |   Já Pago: ${formatCurrency(survey.paidToSupplierTotal)}   |   Saldo em Aberto: ${formatCurrency(
              survey.pendingToSupplierTotal
            )}`
          : ''
      }`,
      14,
      summaryY + 6
    );

    const consolidatedSalesSum = Number(
      survey.consolidatedProducts.reduce((sum, p) => sum + p.totalSale, 0).toFixed(2)
    );

    // Consolidated Products Table (somente valor bruto da venda — sem custo ou comissão)
    doc.setFontSize(10);
    doc.text('1. Consolidado por Produto', 14, 51);
    autoTable(doc, {
      startY: 54,
      head: [['Código', 'Produto', 'Pedidos', 'Volume', 'Peças', 'Valor/Pç', 'Valor da Venda (R$)']],
      body: survey.consolidatedProducts.map((p) => [
        p.code,
        p.name,
        p.orderNumbers.map((n) => `#${n}`).join(', '),
        formatVolumeSummary(p.totalDozens, p.totalDezenas, p.looseUnits),
        p.totalPieces.toLocaleString('pt-BR'),
        p.totalSale > 0 && p.totalPieces > 0
          ? formatCurrency(p.totalSale / p.totalPieces)
          : formatCurrency(0),
        formatCurrency(p.totalSale),
      ]),
      foot: [
        [
          {
            content: 'TOTAL CONSOLIDADO DAS VENDAS (VALOR BRUTO)',
            colSpan: 3,
            styles: { halign: 'left', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
          },
          {
            content: formatVolumeSummary(survey.totalDozens, survey.totalDezenas, survey.totalLooseUnits),
            styles: { halign: 'left', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
          },
          {
            content: survey.totalPieces.toLocaleString('pt-BR'),
            styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
          },
          {
            content: '',
            styles: { fillColor: [226, 232, 240] },
          },
          {
            content: formatCurrency(consolidatedSalesSum > 0 ? consolidatedSalesSum : survey.totalSales),
            styles: { halign: 'right', fontStyle: 'bold', fillColor: [209, 250, 229], textColor: [6, 95, 70] },
          },
        ],
      ],
      showFoot: 'lastPage',
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [5, 150, 105], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const afterProdY = ((doc as any).lastAutoTable?.finalY || 90) + 10;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('2. Pedidos Incluídos no Levantamento', 14, afterProdY);

    autoTable(doc, {
      startY: afterProdY + 3,
      head: [['Pedido', 'Data', 'Cliente', 'Cidade', 'Peças', 'Valor Bruto (R$)', 'Situação Pgto']],
      body: survey.perOrderDetails.map(({ order, orderPieces }) => {
        const paidLabel =
          order.clientPaymentStatus === 'pago_ao_fornecedor'
            ? 'Pago'
            : order.clientPaymentStatus === 'pagamento_parcial'
            ? `Parcial (${formatCurrency(order.supplierReceivedAmount || 0)})`
            : order.clientPaymentStatus === 'em_atraso'
            ? 'Em atraso'
            : order.clientPaymentStatus === 'aguardando_pagamento'
            ? 'Aguard. pgto'
            : 'A conferir';

        return [
          `#${order.orderNumber}`,
          formatDateBR(order.orderDate || order.createdAt),
          order.clientShortName || order.clientName || 'Cliente',
          order.clientCity || order.customerCity || '-',
          orderPieces.toLocaleString('pt-BR'),
          formatCurrency(order.totalAmount || 0),
          paidLabel,
        ];
      }),
      foot: [
        [
          {
            content: 'TOTAL GERAL DAS VENDAS (VALOR BRUTO)',
            colSpan: 4,
            styles: { halign: 'left', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
          },
          {
            content: survey.totalPieces.toLocaleString('pt-BR'),
            styles: { halign: 'right', fontStyle: 'bold', fillColor: [226, 232, 240], textColor: [15, 23, 42] },
          },
          {
            content: formatCurrency(survey.totalSales),
            styles: { halign: 'right', fontStyle: 'bold', fillColor: [209, 250, 229], textColor: [6, 95, 70] },
          },
          {
            content: '',
            styles: { fillColor: [226, 232, 240] },
          },
        ],
      ],
      showFoot: 'lastPage',
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });

    if (survey.paidToSupplierTotal > 0) {
      const afterOrdersY = ((doc as any).lastAutoTable?.finalY || 140) + 6;
      autoTable(doc, {
        startY: afterOrdersY,
        theme: 'grid',
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        columnStyles: {
          0: { halign: 'left', fontStyle: 'bold' },
          1: { halign: 'right', cellWidth: 42, fontStyle: 'bold' },
        },
        body: [
          [
            { content: 'VALOR BRUTO TOTAL DAS VENDAS SELECIONADAS', styles: { fillColor: [15, 23, 42], textColor: 255 } },
            { content: formatCurrency(survey.totalSales), styles: { fillColor: [15, 23, 42], textColor: 255 } },
          ],
          [
            { content: '(-) TOTAL JÁ PAGO PELO(S) CLIENTE(S)', styles: { fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
            { content: `- ${formatCurrency(survey.paidToSupplierTotal)}`, styles: { fillColor: [236, 253, 245], textColor: [6, 95, 70] } },
          ],
          [
            { content: '(=) SALDO RESTANTE A PAGAR (FALTA PAGAR)', styles: { fillColor: [254, 243, 199], textColor: [120, 53, 15] } },
            { content: formatCurrency(survey.pendingToSupplierTotal), styles: { fillColor: [253, 230, 138], textColor: [120, 53, 15] } },
          ],
        ],
      });
    }

    const stamp = new Date().toISOString().slice(0, 10);
    doc.save(`Levantamento_Pedidos_${stamp}.pdf`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in">
      <div className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[22px] w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-strong)] overflow-hidden">
        {/* Anchor Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="text-white px-4 sm:px-6 py-4 flex items-start sm:items-center justify-between gap-3 shrink-0 border-b border-cyan-400/15"
        >
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-300/25 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-black text-base sm:text-lg tracking-tight truncate">
                Levantamento de Pedidos Selecionados
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate num-tabular">
                {selectedOrders.length} pedido(s) selecionado(s)
                {periodLabel ? ` • ${periodLabel}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar levantamento"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 bg-[var(--bg-canvas)]">
          {/* Warning if cancelled orders were included */}
          {survey.cancelledOrders.length > 0 && (
            <div className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-3 flex items-start gap-2.5 text-xs text-[var(--text-primary)]">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <strong>{survey.cancelledOrders.length} pedido(s) cancelado(s)</strong> na seleção (
                {survey.cancelledOrders.map((o) => `#${o.orderNumber}`).join(', ')}). Pelas regras do
                sistema, pedidos cancelados não entram nas somas de faturamento, peças ou margem.
              </div>
            </div>
          )}

          {/* KPI Summary Bento Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-[var(--bg-card)] rounded-[20px] p-4 border border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                <span>Pedidos / Clientes</span>
                <Users className="w-4 h-4 text-cyan-500" />
              </div>
              <div className="mt-1.5 text-xl font-black text-[var(--text-primary)] num-tabular">
                {survey.activeOrders.length} ativo{survey.activeOrders.length === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-0.5 num-tabular">
                {survey.uniqueClientsCount} cliente(s) • Ticket médio {formatCurrency(survey.avgOrderTicket)}
              </div>
            </div>

            <div className="bg-[var(--bg-card)] rounded-[20px] p-4 border border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                <span>Volume Total</span>
                <Package className="w-4 h-4 text-blue-500" />
              </div>
              <div className="mt-1.5 text-xl font-black text-[var(--text-primary)] num-tabular">
                {survey.totalPieces.toLocaleString('pt-BR')}{' '}
                <span className="text-xs font-bold text-[var(--text-muted)]">peças</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-0.5">
                {formatVolumeSummary(survey.totalDozens, survey.totalDezenas, survey.totalLooseUnits)} •{' '}
                {survey.consolidatedProducts.length} produto(s)
              </div>
            </div>

            <div className="bg-[var(--bg-card)] rounded-[20px] p-4 border border-[var(--border-hairline)]">
              <div className="flex items-center justify-between text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                <span>Venda Total</span>
                <DollarSign className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-1.5 text-xl font-black text-[var(--text-primary)] num-tabular">
                {formatCurrency(survey.totalSales)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] font-medium mt-0.5 num-tabular">
                Pago Fornec.: {formatCurrency(survey.paidToSupplierTotal)}
              </div>
            </div>

            <div
              style={{ background: 'var(--bg-anchor)' }}
              className="rounded-[20px] p-4 border border-cyan-400/20 text-white shadow-lg shadow-slate-950/20"
            >
              <div className="flex items-center justify-between text-[10px] font-bold text-cyan-300/90 uppercase tracking-wider">
                <span>A Receber (Venda - Custo)</span>
                <TrendingUp className="w-4 h-4 text-cyan-300" />
              </div>
              <div className="mt-1.5 text-xl font-black text-white num-tabular">
                {formatCurrency(survey.totalReceivableExpected)}
              </div>
              <div className="text-[11px] text-slate-300 font-medium mt-0.5 num-tabular">
                Custo: {formatCurrency(survey.totalCost)}
                {survey.itemsWithoutCost > 0 && (
                  <span className="text-amber-300">
                    {' '}
                    • {survey.itemsWithoutCost} item(ns) s/ custo
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Sub-tabs: Produtos Consolidados vs Pedidos */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 bg-[var(--bg-card)] p-1 rounded-full border border-[var(--border-hairline)]">
              <button
                type="button"
                data-plain="true"
                onClick={() => setActiveTab('products')}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer num-tabular ${
                  activeTab === 'products'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Consolidado por Produto ({survey.consolidatedProducts.length})</span>
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={() => setActiveTab('orders')}
                className={`px-4 py-2 rounded-full text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer num-tabular ${
                  activeTab === 'orders'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Pedidos Selecionados ({survey.activeOrders.length})</span>
              </button>
            </div>
          </div>

          {/* Tab Body */}
          {activeTab === 'products' ? (
            <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden">
              {survey.consolidatedProducts.length === 0 ? (
                <div className="p-8 text-center text-xs text-[var(--text-secondary)]">
                  Nenhum item ativo encontrado nos pedidos selecionados.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] tracking-wider border-b border-[var(--border-hairline)]">
                        <tr>
                          <th className="py-3 px-4">Código / Produto</th>
                          <th className="py-3 px-3">Nos Pedidos</th>
                          <th className="py-3 px-3 text-center">Volume</th>
                          <th className="py-3 px-3 text-right">Total Peças</th>
                          <th className="py-3 px-4 text-right">Venda Total</th>
                          <th className="py-3 px-4 text-right">Custo / Margem</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-hairline)]">
                        {survey.consolidatedProducts.map((row) => (
                          <tr key={row.key} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                            <td className="py-3 px-4">
                              <span className="inline-block text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] mr-1.5">
                                {row.code}
                              </span>
                              <span className="font-bold text-[var(--text-primary)]">{row.name}</span>
                            </td>
                            <td className="py-3 px-3 text-[11px] text-[var(--text-secondary)] max-w-[180px] truncate num-tabular">
                              {row.orderNumbers.map((n) => `#${n}`).join(', ')}
                            </td>
                            <td className="py-3 px-3 text-center font-semibold text-[var(--text-secondary)]">
                              {formatVolumeSummary(row.totalDozens, row.totalDezenas, row.looseUnits)}
                            </td>
                            <td className="py-3 px-3 text-right font-black text-[var(--text-primary)] num-tabular">
                              {row.totalPieces.toLocaleString('pt-BR')} pçs
                            </td>
                            <td className="py-3 px-4 text-right font-black text-[var(--text-primary)] num-tabular">
                              {formatCurrency(row.totalSale)}
                            </td>
                            <td className="py-3 px-4 text-right num-tabular">
                              {row.totalCost > 0 ? (
                                <div>
                                  <span className="text-[11px] font-bold text-cyan-500 block">
                                    A Receber: {formatCurrency(row.totalReceivable)}
                                  </span>
                                  <span className="text-[10px] text-[var(--text-muted)]">
                                    Custo: {formatCurrency(row.totalCost)}
                                    {!row.hasAllCosts ? ' (parcial)' : ''}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/25 text-amber-500">
                                  Sem custo config.
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-[var(--border-hairline)]">
                    {survey.consolidatedProducts.map((row) => (
                      <div key={row.key} className="p-3.5 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="inline-block text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] mr-1.5">
                              {row.code}
                            </span>
                            <span className="font-bold text-xs text-[var(--text-primary)]">{row.name}</span>
                          </div>
                          <span className="font-black text-xs text-[var(--text-primary)] shrink-0 num-tabular">
                            {formatCurrency(row.totalSale)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] num-tabular">
                          <span>
                            {row.totalPieces.toLocaleString('pt-BR')} pçs (
                            {formatVolumeSummary(row.totalDozens, row.totalDezenas, row.looseUnits)})
                          </span>
                          <span className="font-semibold text-cyan-500">
                            {row.totalCost > 0
                              ? `A Receber: ${formatCurrency(row.totalReceivable)}`
                              : 'Sem custo'}
                          </span>
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate num-tabular">
                          Pedidos: {row.orderNumbers.map((n) => `#${n}`).join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] overflow-hidden">
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] uppercase font-bold text-[10px] tracking-wider border-b border-[var(--border-hairline)]">
                    <tr>
                      <th className="py-3 px-4">Pedido / Data</th>
                      <th className="py-3 px-4">Cliente / Praça</th>
                      <th className="py-3 px-3 text-right">Peças</th>
                      <th className="py-3 px-4 text-right">Valor Venda</th>
                      <th className="py-3 px-4 text-right">A Receber</th>
                      <th className="py-3 px-4 text-right">Remover</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {survey.perOrderDetails.map(({ order, calc, orderPieces }) => (
                      <tr key={order.id} className="hover:bg-[var(--bg-card-hover)] transition-colors">
                        <td className="py-3 px-4 num-tabular">
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => onSelectOrderDetails?.(order)}
                            className="font-black text-[var(--text-primary)] hover:text-cyan-500 cursor-pointer text-left transition-colors"
                          >
                            #{order.orderNumber}
                          </button>
                          <span className="text-[10px] text-[var(--text-muted)] block">
                            {formatDateBR(order.orderDate || order.createdAt)}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-[var(--text-primary)] block">
                            {order.clientShortName || order.clientName || 'Cliente'}
                          </span>
                          <span className="text-[10px] text-[var(--text-secondary)]">
                            {order.clientCity || order.customerCity || '-'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-[var(--text-primary)] num-tabular">
                          {orderPieces.toLocaleString('pt-BR')} pçs
                        </td>
                        <td className="py-3 px-4 text-right font-black text-[var(--text-primary)] num-tabular">
                          {formatCurrency(order.totalAmount)}
                        </td>
                        <td className="py-3 px-4 text-right num-tabular">
                          {calc.hasCostConfigured ? (
                            <span className="font-bold text-cyan-500">
                              {formatCurrency(calc.receivableExpected)}
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/25 text-amber-500">
                              A configurar
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => onRemoveOrder(order.id)}
                            title="Retirar deste levantamento"
                            className="p-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-rose-500/15 text-[var(--text-secondary)] hover:text-rose-500 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-[var(--border-hairline)]">
                {survey.perOrderDetails.map(({ order, calc, orderPieces }) => (
                  <div key={order.id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 num-tabular">
                        <span className="font-black text-[var(--text-primary)] text-xs">
                          #{order.orderNumber}
                        </span>
                        <span className="text-[10px] text-[var(--text-muted)]">
                          {formatDateBR(order.orderDate || order.createdAt)}
                        </span>
                      </div>
                      <div className="font-bold text-xs text-[var(--text-primary)] truncate">
                        {order.clientShortName || order.clientName || 'Cliente'}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] num-tabular">
                        {orderPieces.toLocaleString('pt-BR')} pçs • {formatCurrency(order.totalAmount)}
                        {calc.hasCostConfigured
                          ? ` • A Receber: ${formatCurrency(calc.receivableExpected)}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => onRemoveOrder(order.id)}
                      title="Retirar deste levantamento"
                      className="p-2 rounded-xl bg-[var(--bg-subtle)] hover:bg-rose-500/15 text-[var(--text-secondary)] hover:text-rose-500 shrink-0 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="bg-[var(--bg-card)] border-t border-[var(--border-hairline)] px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0">
          <div className="text-[11px] text-[var(--text-secondary)] font-medium">
            Exporte ou copie o levantamento dos pedidos selecionados.
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              data-plain="true"
              onClick={handleCopyWhatsApp}
              disabled={survey.activeOrders.length === 0}
              className="px-4 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              {copiedWhatsApp ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="text-emerald-500">Resumo Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Resumo</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-plain="true"
              onClick={handleExportExcel}
              disabled={survey.activeOrders.length === 0}
              className="px-4 py-2 rounded-full bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-500 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Exportar Excel</span>
            </button>

            <button
              type="button"
              data-plain="true"
              onClick={handleExportPdf}
              disabled={survey.activeOrders.length === 0}
              className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Gerar PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
