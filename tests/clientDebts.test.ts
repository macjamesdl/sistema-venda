import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildClientDebtsReport, resolveOrderClientDebt } from '../src/lib/clientDebts';
import { buildClientDebtsPdfDocument } from '../src/lib/clientDebtsPdf';
import { Client, Order } from '../src/types';

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: overrides.id || 'ord_1',
    userId: 'u1',
    orderNumber: overrides.orderNumber || '1001',
    orderDate: overrides.orderDate || '2026-11-10',
    clientId: overrides.clientId,
    clientShortName: overrides.clientShortName || 'Cliente Teste',
    clientName: overrides.clientName || 'Cliente Teste LTDA',
    clientCity: overrides.clientCity || 'Caruaru - PE',
    items: [],
    itemsCount: 1,
    totalAmount: overrides.totalAmount ?? 1000,
    orderStatus: overrides.orderStatus || 'registrado',
    clientPaymentStatus: overrides.clientPaymentStatus,
    financialStatus: overrides.financialStatus,
    supplierReceivedAmount: overrides.supplierReceivedAmount,
    createdAt: overrides.createdAt || '2026-11-10T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-11-10T10:00:00.000Z',
    ...overrides,
  };
}

describe('clientDebts', () => {
  it('excludes cancelled and fully paid orders from debt calculation', () => {
    const paid = resolveOrderClientDebt(
      makeOrder({
        totalAmount: 2500,
        clientPaymentStatus: 'pago_ao_fornecedor',
        financialStatus: 'pago',
        supplierReceivedAmount: 2500,
      })
    );
    assert.equal(paid.isInDebt, false);
    assert.equal(paid.debtAmount, 0);

    const cancelled = resolveOrderClientDebt(
      makeOrder({
        totalAmount: 1800,
        orderStatus: 'cancelado',
        clientPaymentStatus: 'em_atraso',
      })
    );
    assert.equal(cancelled.isInDebt, false);
    assert.equal(cancelled.debtAmount, 0);
  });

  it('calculates remaining balance accurately for partial payments and ignores full default amount on unpaid status', () => {
    const partial = resolveOrderClientDebt(
      makeOrder({
        totalAmount: 5000,
        clientPaymentStatus: 'pagamento_parcial',
        supplierReceivedAmount: 1750.5,
      })
    );
    assert.equal(partial.isInDebt, true);
    assert.equal(partial.paidAmount, 1750.5);
    assert.equal(partial.debtAmount, 3249.5);

    // Mesmo se supplierReceivedAmount vier igual ao totalAmount por erro de preenchimento num pedido 'em_atraso',
    // o pedido continua aparecendo em débito integral.
    const overdueWithDefaultAmt = resolveOrderClientDebt(
      makeOrder({
        totalAmount: 3000,
        clientPaymentStatus: 'em_atraso',
        supplierReceivedAmount: 3000,
      })
    );
    assert.equal(overdueWithDefaultAmt.isInDebt, true);
    assert.equal(overdueWithDefaultAmt.paidAmount, 0);
    assert.equal(overdueWithDefaultAmt.debtAmount, 3000);
  });

  it('consolidates multiple open orders into a single row per client sorted by highest debt', () => {
    const customers: Client[] = [
      {
        id: 'cli_vandinho',
        userId: 'u1',
        shortName: 'Vandinho',
        name: 'Vandinho Confecções',
        city: 'Caruaru - PE',
        state: 'PE',
        whatsapp: '(81) 99999-1111',
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const orders: Order[] = [
      // Vandinho: 3 pedidos (1 pago, 1 parcial, 1 em atraso) -> deve consolidar apenas os 2 em aberto
      makeOrder({
        id: 'o1',
        orderNumber: '101',
        clientId: 'cli_vandinho',
        clientShortName: 'Vandinho',
        totalAmount: 2000,
        clientPaymentStatus: 'pago_ao_fornecedor',
        financialStatus: 'pago',
        supplierReceivedAmount: 2000,
      }),
      makeOrder({
        id: 'o2',
        orderNumber: '102',
        clientId: 'cli_vandinho',
        clientShortName: 'Vandinho',
        totalAmount: 4000,
        clientPaymentStatus: 'pagamento_parcial',
        supplierReceivedAmount: 1500,
        orderDate: '2026-11-05',
      }),
      makeOrder({
        id: 'o3',
        orderNumber: '103',
        // Sem clientId, mas mesmo nome normalizado -> deve consolidar no mesmo cliente!
        clientShortName: 'vandinho ',
        clientName: 'Vandinho Confecções',
        totalAmount: 3000,
        clientPaymentStatus: 'em_atraso',
        orderDate: '2026-11-12',
      }),
      // Maria Moda: 1 pedido aguardando pagamento (valor maior que Vandinho)
      makeOrder({
        id: 'o4',
        orderNumber: '104',
        clientId: 'cli_maria',
        clientShortName: 'Maria Moda',
        clientName: 'Maria Moda Atacado',
        clientCity: 'Toritama - PE',
        totalAmount: 8000,
        clientPaymentStatus: 'aguardando_pagamento',
        orderDate: '2026-11-15',
      }),
      // João Quitado: só pedido pago -> NÃO entra no levantamento
      makeOrder({
        id: 'o5',
        orderNumber: '105',
        clientId: 'cli_joao',
        clientShortName: 'João Quitado',
        totalAmount: 1200,
        clientPaymentStatus: 'pago_ao_fornecedor',
        financialStatus: 'pago',
      }),
    ];

    const report = buildClientDebtsReport(orders, customers);

    assert.equal(report.totalClients, 2);
    assert.equal(report.totalOpenOrders, 3);
    assert.equal(report.totalBilledOpen, 15000);
    assert.equal(report.totalPaidOpen, 1500);
    assert.equal(report.totalDebt, 13500);

    // Ordenado por maior saldo em débito: Maria Moda (8000) antes de Vandinho (5500)
    assert.equal(report.clients[0].clientShortName, 'Maria Moda');
    assert.equal(report.clients[0].totalDebt, 8000);
    assert.equal(report.clients[0].openOrdersCount, 1);

    assert.equal(report.clients[1].clientShortName, 'Vandinho');
    assert.equal(report.clients[1].clientPhone, '(81) 99999-1111');
    assert.equal(report.clients[1].openOrdersCount, 2);
    assert.equal(report.clients[1].totalBilledOpen, 7000);
    assert.equal(report.clients[1].totalPaidOpen, 1500);
    assert.equal(report.clients[1].totalDebt, 5500);
    assert.equal(report.clients[1].overdueCount, 1);
    assert.equal(report.clients[1].partialCount, 1);

    // Sub-filtro 'em_atraso' traz apenas Vandinho com o pedido em atraso (R$ 3.000)
    const overdueOnly = buildClientDebtsReport(orders, customers, { subFilter: 'em_atraso' });
    assert.equal(overdueOnly.totalClients, 1);
    assert.equal(overdueOnly.clients[0].clientShortName, 'Vandinho');
    assert.equal(overdueOnly.clients[0].totalDebt, 3000);
    assert.equal(overdueOnly.countsByStatus.all_open, 2);
    assert.equal(overdueOnly.countsByStatus.em_atraso, 1);
  });

  it('builds debtors PDF with consolidated values per client and excludes all product details', () => {
    const orders: Order[] = [
      makeOrder({
        id: 'o_pdf_1',
        orderNumber: '501',
        clientId: 'cli_a',
        clientShortName: 'Loja Alfa',
        clientName: 'Alfa Modas LTDA',
        clientCity: 'Caruaru - PE',
        totalAmount: 4200,
        clientPaymentStatus: 'em_atraso',
        items: [
          {
            productId: 'prd_camnk02',
            code: 'CAMNK02',
            name: 'Camisa Poliamida Masculina',
            unit: 'duzia',
            quantity: 10,
            unitPrice: 420,
            subtotal: 4200,
          },
        ],
      }),
      makeOrder({
        id: 'o_pdf_2',
        orderNumber: '502',
        clientId: 'cli_a',
        clientShortName: 'Loja Alfa',
        clientName: 'Alfa Modas LTDA',
        clientCity: 'Caruaru - PE',
        totalAmount: 1800,
        clientPaymentStatus: 'pagamento_parcial',
        supplierReceivedAmount: 800,
        items: [
          {
            productId: 'prd_top',
            code: 'NL6T64',
            name: 'Top Cropped Fitness',
            unit: 'duzia',
            quantity: 5,
            unitPrice: 360,
            subtotal: 1800,
          },
        ],
      }),
    ];

    const report = buildClientDebtsReport(orders, []);
    const { doc, fileName, rows } = buildClientDebtsPdfDocument(report, {
      subFilter: 'all_open',
      companyName: 'Seu Fornecedor',
    });

    assert.match(fileName, /^Lista_Devedores_Todos_\d{4}-\d{2}-\d{2}\.pdf$/);
    assert.equal(rows.length, 1);
    assert.ok(rows[0].clientLabel.includes('Loja Alfa'));
    assert.equal(rows[0].totalBilled.replace(/\s+/g, ' '), 'R$ 6.000,00');
    assert.equal(rows[0].totalPaid.replace(/\s+/g, ' '), 'R$ 800,00');
    assert.equal(rows[0].totalDebt.replace(/\s+/g, ' '), 'R$ 5.200,00');

    // Garante que nenhum produto ou código SKU aparece nas linhas do PDF
    const serializedRows = JSON.stringify(rows);
    assert.equal(serializedRows.includes('CAMNK02'), false);
    assert.equal(serializedRows.includes('Camisa Poliamida'), false);
    assert.equal(serializedRows.includes('Top Cropped'), false);

    // Garante que o PDF é gerado sem erros com ao menos 1 página
    assert.ok(doc.getNumberOfPages() >= 1);
    const bytes = doc.output('arraybuffer');
    assert.ok(bytes.byteLength > 1000);
  });
});
