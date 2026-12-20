import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { formatCurrency } from './formatters';
import { ClientDebtsReport, ClientDebtSubFilter, ClientDebtSummary } from './clientDebts';
import { shareOrDownloadPdfFile } from './orderNotePdf';

export const CLIENT_DEBT_SUBFILTER_LABELS: Record<ClientDebtSubFilter, string> = {
  all_open: 'Todos em Débito',
  em_atraso: 'Somente Em Atraso',
  pagamento_parcial: 'Pagamento Parcial',
  aguardando_pagamento: 'Aguardando Pagamento',
  a_conferir: 'A Conferir',
};

export interface ClientDebtPdfRow {
  rank: number;
  clientLabel: string;
  ordersSummary: string;
  totalBilled: string;
  totalPaid: string;
  totalDebt: string;
}

function buildStatusBreakdownText(client: ClientDebtSummary): string {
  const parts: string[] = [];
  if (client.overdueCount > 0) parts.push(`${client.overdueCount} atraso`);
  if (client.partialCount > 0) parts.push(`${client.partialCount} parcial`);
  if (client.waitingCount > 0) parts.push(`${client.waitingCount} aguard.`);
  if (client.toVerifyCount > 0) parts.push(`${client.toVerifyCount} conferir`);
  return parts.join(' • ');
}

/**
 * Monta as linhas consolidadas por cliente para o PDF de devedores
 * (sem itens/produtos — apenas dados do cliente e valores consolidados).
 */
export function buildClientDebtsPdfRows(report: ClientDebtsReport): ClientDebtPdfRow[] {
  return report.clients.map((client, index) => {
    const clientLines: string[] = [client.clientShortName];
    const secondaryParts: string[] = [];
    if (client.clientName && client.clientName !== client.clientShortName) {
      secondaryParts.push(client.clientName);
    }
    if (client.clientCity) {
      secondaryParts.push(client.clientCity);
    }
    if (client.clientPhone) {
      secondaryParts.push(client.clientPhone);
    }
    if (secondaryParts.length > 0) {
      clientLines.push(secondaryParts.join(' • '));
    }

    const countLabel =
      client.openOrdersCount === 1 ? '1 pedido' : `${client.openOrdersCount} pedidos`;
    const statusText = buildStatusBreakdownText(client);
    const ordersSummary = statusText ? `${countLabel}\n${statusText}` : countLabel;

    return {
      rank: index + 1,
      clientLabel: clientLines.join('\n'),
      ordersSummary,
      totalBilled: formatCurrency(client.totalBilledOpen),
      totalPaid: client.totalPaidOpen > 0 ? formatCurrency(client.totalPaidOpen) : '-',
      totalDebt: formatCurrency(client.totalDebt),
    };
  });
}

export function buildClientDebtsPdfDocument(
  report: ClientDebtsReport,
  options?: {
    subFilter?: ClientDebtSubFilter;
    searchTerm?: string;
    companyName?: string;
  }
): { doc: jsPDF; fileName: string; rows: ClientDebtPdfRow[] } {
  const subFilter: ClientDebtSubFilter = options?.subFilter || 'all_open';
  const filterLabel = CLIENT_DEBT_SUBFILTER_LABELS[subFilter] || 'Todos em Débito';
  const searchTerm = (options?.searchTerm || '').trim();
  const companyName = (options?.companyName || 'Seu Fornecedor').trim();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const now = new Date();
  const emissionDate = now.toLocaleDateString('pt-BR');
  const emissionTime = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const isoDate = now.toISOString().slice(0, 10);

  // Cabeçalho principal (identidade comercial escura, sem produtos)
  doc.setFillColor(15, 23, 42); // slate-900
  doc.roundedRect(margin, margin, contentWidth, 24, 3, 3, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(52, 211, 153); // emerald-400
  doc.text(`${companyName.toUpperCase()} • FINANCEIRO`, margin + 5, margin + 6.5);

  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('LISTA DE CLIENTES EM DÉBITO', margin + 5, margin + 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text('Levantamento consolidado de valores em aberto por cliente', margin + 5, margin + 20);

  // Metadados à direita do cabeçalho
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(`Emitido em ${emissionDate} às ${emissionTime}`, pageWidth - margin - 5, margin + 8, {
    align: 'right',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(253, 164, 175); // rose-300
  doc.text(`Filtro: ${filterLabel}`, pageWidth - margin - 5, margin + 14, {
    align: 'right',
  });

  if (searchTerm) {
    doc.setTextColor(203, 213, 225);
    doc.text(`Busca: "${searchTerm.slice(0, 28)}"`, pageWidth - margin - 5, margin + 19.5, {
      align: 'right',
    });
  }

  // Faixa de Resumo Executivo (4 cartões)
  const kpiY = margin + 28;
  const kpiGap = 3;
  const kpiWidth = (contentWidth - kpiGap * 3) / 4;
  const kpiHeight = 16;

  const kpis: {
    label: string;
    value: string;
    bg: [number, number, number];
    border: [number, number, number];
    labelColor: [number, number, number];
    valueColor: [number, number, number];
  }[] = [
    {
      label: 'CLIENTES EM DÉBITO',
      value: String(report.totalClients),
      bg: [248, 250, 252],
      border: [203, 213, 225],
      labelColor: [100, 116, 139],
      valueColor: [15, 23, 42],
    },
    {
      label: 'PEDIDOS EM ABERTO',
      value: String(report.totalOpenOrders),
      bg: [248, 250, 252],
      border: [203, 213, 225],
      labelColor: [100, 116, 139],
      valueColor: [15, 23, 42],
    },
    {
      label: 'JÁ PAGO (PARCIAIS)',
      value: formatCurrency(report.totalPaidOpen),
      bg: [236, 253, 245],
      border: [167, 243, 208],
      labelColor: [6, 95, 70],
      valueColor: [4, 120, 87],
    },
    {
      label: 'SALDO TOTAL EM DÉBITO',
      value: formatCurrency(report.totalDebt),
      bg: [255, 241, 242],
      border: [253, 164, 175],
      labelColor: [159, 18, 57],
      valueColor: [190, 18, 60],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiWidth + kpiGap);
    doc.setFillColor(...kpi.bg);
    doc.setDrawColor(...kpi.border);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, kpiY, kpiWidth, kpiHeight, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...kpi.labelColor);
    doc.text(kpi.label, x + 3, kpiY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...kpi.valueColor);
    doc.text(kpi.value, x + 3, kpiY + 12.5);
  });

  // Tabela consolidada por cliente (sem produtos)
  const rows = buildClientDebtsPdfRows(report);

  autoTable(doc, {
    startY: kpiY + kpiHeight + 5,
    margin: { left: margin, right: margin, bottom: 16 },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.8,
      lineColor: [203, 213, 225],
      lineWidth: 0.25,
      valign: 'middle',
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center', fontStyle: 'bold', textColor: [100, 116, 139] },
      1: { cellWidth: 'auto', halign: 'left' },
      2: { cellWidth: 34, halign: 'left', fontSize: 7.5 },
      3: { cellWidth: 28, halign: 'right' },
      4: { cellWidth: 25, halign: 'right', textColor: [4, 120, 87] },
      5: { cellWidth: 31, halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60] },
    },
    head: [
      [
        { content: '#', styles: { halign: 'center' } },
        { content: 'CLIENTE / PRAÇA', styles: { halign: 'left' } },
        { content: 'PEDIDOS EM ABERTO', styles: { halign: 'left' } },
        { content: 'COMPRADO', styles: { halign: 'right' } },
        { content: 'JÁ PAGO', styles: { halign: 'right' } },
        { content: 'SALDO EM DÉBITO', styles: { halign: 'right' } },
      ],
    ],
    body: rows.map((r) => [
      String(r.rank),
      r.clientLabel,
      r.ordersSummary,
      r.totalBilled,
      r.totalPaid,
      r.totalDebt,
    ]),
    foot: [
      [
        { content: '', styles: { fillColor: [15, 23, 42] } },
        {
          content: `TOTAL GERAL (${report.totalClients} ${
            report.totalClients === 1 ? 'cliente' : 'clientes'
          })`,
          styles: {
            fillColor: [15, 23, 42],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8.5,
          },
        },
        {
          content: `${report.totalOpenOrders} ${
            report.totalOpenOrders === 1 ? 'pedido' : 'pedidos'
          }`,
          styles: {
            fillColor: [15, 23, 42],
            textColor: [226, 232, 240],
            fontStyle: 'bold',
            fontSize: 8,
          },
        },
        {
          content: formatCurrency(report.totalBilledOpen),
          styles: {
            halign: 'right',
            fillColor: [15, 23, 42],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 8.5,
          },
        },
        {
          content: report.totalPaidOpen > 0 ? formatCurrency(report.totalPaidOpen) : '-',
          styles: {
            halign: 'right',
            fillColor: [15, 23, 42],
            textColor: [52, 211, 153],
            fontStyle: 'bold',
            fontSize: 8.5,
          },
        },
        {
          content: formatCurrency(report.totalDebt),
          styles: {
            halign: 'right',
            fillColor: [255, 228, 230],
            textColor: [159, 18, 57],
            fontStyle: 'bold',
            fontSize: 9.5,
          },
        },
      ],
    ],
    showFoot: 'lastPage',
    didParseCell: (data) => {
      // Destaque sutil no nome do cliente (primeira linha)
      if (data.section === 'body' && data.column.index === 1) {
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // Rodapé com numeração em todas as páginas
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Lista de Clientes em Débito (Valores por Cliente) • ${companyName} • Emitido em ${emissionDate}`,
      margin,
      pageHeight - 7
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 7, {
      align: 'right',
    });
  }

  const filterSlug =
    subFilter === 'all_open'
      ? 'Todos'
      : subFilter === 'em_atraso'
      ? 'Em_Atraso'
      : subFilter === 'pagamento_parcial'
      ? 'Parcial'
      : subFilter === 'aguardando_pagamento'
      ? 'Aguardando'
      : 'A_Conferir';

  const fileName = `Lista_Devedores_${filterSlug}_${isoDate}.pdf`;
  return { doc, fileName, rows };
}

export async function generateClientDebtsPdf(
  report: ClientDebtsReport,
  options?: {
    subFilter?: ClientDebtSubFilter;
    searchTerm?: string;
    companyName?: string;
  }
): Promise<string> {
  const { doc, fileName } = buildClientDebtsPdfDocument(report, options);
  const blob = doc.output('blob');
  await shareOrDownloadPdfFile({
    blob,
    fileName,
    title: 'Lista de Clientes em Débito',
    text: `Levantamento consolidado: ${report.totalClients} ${
      report.totalClients === 1 ? 'cliente' : 'clientes'
    } em débito (${formatCurrency(report.totalDebt)}).`,
  });
  return fileName;
}
