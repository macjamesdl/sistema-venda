import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientPaymentStatusBreakdown,
  buildExpenseCategoryBreakdown,
  buildFinancialCashflowSeries,
  buildSalesTimelineSeries,
} from '../src/lib/analyticsCharts';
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

describe('analyticsCharts', () => {
  const products: Product[] = [];

  it('builds daily sales timeline when orders span <= 35 days and ignores cancelled orders', () => {
    const orders: Order[] = [
      makeOrder({ id: 'o1', orderDate: '2026-04-05', totalAmount: 1000 }),
      makeOrder({
        id: 'o2',
        orderDate: '2026-04-05',
        totalAmount: 500,
        items: [makeItem({ unitPrice: 50, costPrice: 30, quantity: 10, subtotal: 500 })],
      }),
      makeOrder({
        id: 'o3',
        orderDate: '2026-04-12',
        totalAmount: 2000,
        items: [makeItem({ unitPrice: 200, costPrice: 150, quantity: 10, subtotal: 2000 })],
      }),
      makeOrder({
        id: 'o4',
        orderDate: '2026-04-15',
        totalAmount: 9999,
        status: 'cancelled',
        orderStatus: 'cancelado',
      }),
    ];

    const series = buildSalesTimelineSeries(orders, products);
    assert.equal(series.granularity, 'day');
    assert.equal(series.points.length, 2);
    assert.equal(series.points[0].sales, 1500);
    assert.equal(series.points[0].margin, 500);
    assert.equal(series.points[0].ordersCount, 2);
    assert.equal(series.points[1].sales, 2000);
    assert.equal(series.points[1].margin, 500);
    assert.equal(series.totalSales, 3500);
    assert.equal(series.totalMargin, 1000);
    assert.equal(series.totalOrders, 3);
  });

  it('switches automatically to monthly grouping when orders span multiple months', () => {
    const orders: Order[] = [
      makeOrder({ id: 'o1', orderDate: '2026-01-10', totalAmount: 1200 }),
      makeOrder({ id: 'o2', orderDate: '2026-03-20', totalAmount: 1800 }),
    ];

    const series = buildSalesTimelineSeries(orders, products);
    assert.equal(series.granularity, 'month');
    assert.deepEqual(
      series.points.map((p) => p.key),
      ['2026-01', '2026-03']
    );
    assert.equal(series.totalSales, 3000);
  });

  it('breaks down client payment statuses accurately without cancelled orders', () => {
    const orders: Order[] = [
      makeOrder({
        id: 'o1',
        totalAmount: 1000,
        clientPaymentStatus: 'pago_ao_fornecedor',
        supplierReceivedAmount: 1000,
      }),
      makeOrder({
        id: 'o2',
        totalAmount: 500,
        clientPaymentStatus: 'pagamento_parcial',
        supplierReceivedAmount: 200,
      }),
      makeOrder({
        id: 'o3',
        totalAmount: 300,
        clientPaymentStatus: 'a_conferir',
        supplierReceivedAmount: 0,
      }),
      makeOrder({
        id: 'o4',
        totalAmount: 200,
        clientPaymentStatus: 'em_atraso',
        supplierReceivedAmount: 0,
      }),
      makeOrder({
        id: 'o5',
        totalAmount: 5000,
        status: 'cancelled',
        orderStatus: 'cancelado',
      }),
    ];

    const breakdown = buildClientPaymentStatusBreakdown(orders);
    assert.equal(breakdown.totalAmount, 2000);
    assert.equal(breakdown.totalCount, 4);
    assert.equal(breakdown.segments.find((s) => s.key === 'pago')?.percentage, 50);
    assert.equal(breakdown.segments.find((s) => s.key === 'parcial')?.percentage, 25);
    assert.equal(breakdown.segments.find((s) => s.key === 'aguardando')?.percentage, 15);
    assert.equal(breakdown.segments.find((s) => s.key === 'atraso')?.percentage, 10);
  });

  it('builds monthly cashflow series and expense category breakdown', () => {
    const movements: FinancialMovement[] = [
      {
        id: 'm1',
        userId: 'u1',
        type: 'recebimento_comissao',
        amount: 2500,
        date: '2026-03-15',
        description: 'Comissão março',
        createdAt: '2026-03-15T10:00:00.000Z',
      },
      {
        id: 'm2',
        userId: 'u1',
        type: 'despesa_operacional',
        category: 'Combustível',
        amount: 600,
        date: '2026-03-18',
        description: 'Gasolina rota',
        createdAt: '2026-03-18T10:00:00.000Z',
      },
      {
        id: 'm3',
        userId: 'u1',
        type: 'despesa_operacional',
        category: 'Alimentação',
        amount: 400,
        date: '2026-04-02',
        description: 'Almoço estrada',
        createdAt: '2026-04-02T10:00:00.000Z',
      },
      {
        id: 'm4',
        userId: 'u1',
        type: 'recebimento_comissao',
        amount: 1500,
        date: '2026-04-10',
        description: 'Comissão abril',
        createdAt: '2026-04-10T10:00:00.000Z',
      },
    ];

    const cashflow = buildFinancialCashflowSeries(movements);
    assert.equal(cashflow.points.length, 2);
    assert.equal(cashflow.points[0].key, '2026-03');
    assert.equal(cashflow.points[0].received, 2500);
    assert.equal(cashflow.points[0].expenses, 600);
    assert.equal(cashflow.points[0].net, 1900);
    assert.equal(cashflow.points[1].key, '2026-04');
    assert.equal(cashflow.points[1].received, 1500);
    assert.equal(cashflow.points[1].expenses, 400);
    assert.equal(cashflow.points[1].net, 1100);
    assert.equal(cashflow.totalNet, 3000);

    const expenses = buildExpenseCategoryBreakdown(movements);
    assert.equal(expenses.totalAmount, 1000);
    assert.equal(expenses.segments.length, 2);
    assert.equal(expenses.segments[0].label, 'Combustível');
    assert.equal(expenses.segments[0].amount, 600);
    assert.equal(expenses.segments[0].percentage, 60);
    assert.equal(expenses.segments[1].label, 'Alimentação');
    assert.equal(expenses.segments[1].amount, 400);
    assert.equal(expenses.segments[1].percentage, 40);
  });
});
