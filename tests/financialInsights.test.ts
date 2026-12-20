import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDreCsvContent,
  buildManagerialDre,
  buildReceivablesByDueDate,
  computePercentageDelta,
  computePreviousDateRange,
} from '../src/lib/financialInsights';
import { FinancialMovement, Order, OrderItem, Product } from '../src/types';

function makeItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    productId: overrides.productId || 'p1',
    code: overrides.code || 'P01',
    name: overrides.name || 'Produto A',
    unit: overrides.unit || 'unidade',
    quantity: overrides.quantity ?? 10,
    unitPrice: overrides.unitPrice ?? 100,
    costPrice: overrides.costPrice ?? 70,
    subtotal: overrides.subtotal ?? 1000,
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: overrides.id || 'o1',
    userId: 'u1',
    orderNumber: overrides.orderNumber || '1001',
    customerId: 'c1',
    customerName: 'Cliente Teste',
    clientName: 'Cliente Teste',
    clientShortName: 'Cliente',
    items: overrides.items || [makeItem()],
    itemsCount: overrides.items?.length ?? 1,
    totalAmount: overrides.totalAmount ?? 1000,
    status: overrides.status || 'confirmed',
    orderStatus: overrides.orderStatus || 'confirmado',
    financialStatus: overrides.financialStatus || 'pendente',
    orderDate: overrides.orderDate || '2026-04-10',
    createdAt: overrides.createdAt || '2026-04-10T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-04-10T10:00:00.000Z',
    clientPaymentStatus: overrides.clientPaymentStatus || 'aguardando_pagamento',
    supplierReceivedAmount: overrides.supplierReceivedAmount ?? 0,
    ...overrides,
  } as Order;
}

describe('financialInsights', () => {
  it('computes previous calendar month and arbitrary N-day previous spans cleanly', () => {
    const aprilRange = computePreviousDateRange(
      new Date(2026, 3, 1),
      new Date(2026, 3, 30)
    );
    assert.ok(aprilRange);
    assert.equal(aprilRange.startDate.getFullYear(), 2026);
    assert.equal(aprilRange.startDate.getMonth(), 2); // March
    assert.equal(aprilRange.startDate.getDate(), 1);
    assert.equal(aprilRange.endDate.getDate(), 31);

    const sevenDayRange = computePreviousDateRange(
      new Date(2026, 3, 11),
      new Date(2026, 3, 17)
    );
    assert.ok(sevenDayRange);
    assert.equal(sevenDayRange.startDate.getDate(), 4);
    assert.equal(sevenDayRange.endDate.getDate(), 10);
  });

  it('computes percentage deltas safely without zero-division distortion', () => {
    const up = computePercentageDelta(1250, 1000);
    assert.equal(up.percent, 25);
    assert.equal(up.direction, 'up');

    const down = computePercentageDelta(800, 1000);
    assert.equal(down.percent, -20);
    assert.equal(down.direction, 'down');

    const noBase = computePercentageDelta(500, 0);
    assert.equal(noBase.percent, null);
    assert.equal(noBase.direction, 'up');
  });

  it('groups open receivables accurately by due date and ignores paid/cancelled orders', () => {
    const refDate = new Date(2026, 3, 15); // 2026-04-15
    const orders: Order[] = [
      makeOrder({ id: 'o1', orderNumber: '101', totalAmount: 1000, paymentDueDate: '2026-04-10' }),
      makeOrder({ id: 'o2', orderNumber: '102', totalAmount: 600, paymentDueDate: '2026-04-15' }),
      makeOrder({ id: 'o3', orderNumber: '103', totalAmount: 800, paymentDueDate: '2026-04-20' }),
      makeOrder({ id: 'o4', orderNumber: '104', totalAmount: 400 }),
      makeOrder({
        id: 'o5',
        orderNumber: '105',
        totalAmount: 900,
        clientPaymentStatus: 'pago_ao_fornecedor',
        supplierReceivedAmount: 900,
        paymentDueDate: '2026-04-10',
      }),
      makeOrder({
        id: 'o6',
        orderNumber: '106',
        totalAmount: 700,
        status: 'cancelled',
        orderStatus: 'cancelado',
        paymentDueDate: '2026-04-10',
      }),
    ];

    const report = buildReceivablesByDueDate(orders, refDate);
    assert.equal(report.totalOpenCount, 4);
    assert.equal(report.totalOpenDebt, 2800);
    assert.equal(report.overdueCount, 1);
    assert.equal(report.overdueTotal, 1000);
    assert.equal(report.dueTodayCount, 1);
    assert.equal(report.dueTodayTotal, 600);
    assert.equal(report.next7DaysCount, 1);
    assert.equal(report.next7DaysTotal, 800);
  });

  it('builds monthly Managerial DRE separating Caixa vs Competência and exports CSV', () => {
    const products: Product[] = [];
    const orders: Order[] = [
      makeOrder({
        id: 'o1',
        orderDate: '2026-03-10',
        totalAmount: 2000,
        items: [makeItem({ unitPrice: 200, costPrice: 140, quantity: 10, subtotal: 2000 })],
      }),
      makeOrder({
        id: 'o2',
        orderDate: '2026-04-05',
        totalAmount: 1000,
        items: [makeItem({ unitPrice: 100, costPrice: 70, quantity: 10, subtotal: 1000 })],
      }),
    ];

    const movements: FinancialMovement[] = [
      {
        id: 'm1',
        userId: 'u1',
        type: 'recebimento_comissao',
        amount: 500,
        date: '2026-03-25',
        description: 'Comissão março',
        createdAt: '2026-03-25T10:00:00.000Z',
      },
      {
        id: 'm2',
        userId: 'u1',
        type: 'despesa_operacional',
        category: 'Combustível',
        amount: 200,
        date: '2026-03-26',
        description: 'Abastecimento',
        createdAt: '2026-03-26T10:00:00.000Z',
      },
      {
        id: 'm3',
        userId: 'u1',
        type: 'despesa_operacional',
        category: 'Alimentação',
        amount: 100,
        date: '2026-04-08',
        description: 'Almoço',
        createdAt: '2026-04-08T10:00:00.000Z',
      },
    ];

    const dreCaixa = buildManagerialDre({
      orders,
      products,
      movements,
      regime: 'caixa',
    });
    assert.equal(dreCaixa.months.length, 2);
    assert.equal(dreCaixa.totals.grossSales, 3000);
    assert.equal(dreCaixa.totals.supplierCost, 2100);
    assert.equal(dreCaixa.totals.grossMargin, 900);
    assert.equal(dreCaixa.totals.receivedCommissions, 500);
    assert.equal(dreCaixa.totals.totalExpenses, 300);
    assert.equal(dreCaixa.totals.netResult, 200); // 500 received - 300 expenses

    const dreCompetencia = buildManagerialDre({
      orders,
      products,
      movements,
      regime: 'competencia',
    });
    assert.equal(dreCompetencia.totals.netResult, 600); // 900 grossMargin - 300 expenses

    const csv = buildDreCsvContent(dreCaixa);
    assert.ok(csv.includes('Receita Bruta de Vendas'));
    assert.ok(csv.includes('Combustível'));
    assert.ok(csv.includes('Resultado Liquido Operacional'));
  });
});
