import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCatalogProductNameToOrder,
  calculateFourPartCashSplit,
  calculateOrderReceivable,
  resolveOrderItemDisplayName,
  syncOrderItemsNamesFromCatalog,
} from '../src/lib/orderCalculations';
import type { Order, Product } from '../src/types';

function makeBaseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_test_1',
    userId: 'user_1',
    orderNumber: '2001',
    clientId: 'cli_1',
    clientName: 'Cliente Teste',
    orderDate: '2026-10-01',
    items: [],
    itemsCount: 0,
    totalDozens: 0,
    totalPieces: 0,
    subtotalAmount: 0,
    totalAmount: 0,
    status: 'confirmed',
    orderStatus: 'confirmado',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('orderCalculations', () => {
  it('returns zeroed receivable when order is cancelled', () => {
    const order = makeBaseOrder({
      orderStatus: 'cancelado',
      status: 'cancelled',
      totalAmount: 1500,
      commissionReceived: 300,
      items: [
        {
          productId: 'p1',
          code: 'SKU1',
          name: 'Produto Teste',
          quantity: 10,
          unit: 'duzia',
          unitPrice: 150,
          subtotal: 1500,
          costPrice: 100,
        },
      ],
    });

    const calc = calculateOrderReceivable(order, []);
    assert.equal(calc.isCancelled, true);
    assert.equal(calc.receivableExpected, 0);
    assert.equal(calc.receivablePending, 0);
    assert.equal(calc.saleAmount, 0);
  });

  it('calculates margin (Venda - Custo) using item-level cost and received deduction', () => {
    const order = makeBaseOrder({
      totalAmount: 1200,
      commissionReceived: 120,
      items: [
        {
          productId: 'p1',
          code: 'SKU1',
          name: 'Blusa Teste',
          quantity: 10,
          unit: 'duzia',
          unitPrice: 120,
          subtotal: 1200,
          costPrice: 90,
          totalCost: 900,
        },
      ],
    });

    const calc = calculateOrderReceivable(order, []);
    assert.equal(calc.hasCostConfigured, true);
    assert.equal(calc.calculationType, 'margin');
    assert.equal(calc.saleAmount, 1200);
    assert.equal(calc.costAmount, 900);
    assert.equal(calc.receivableExpected, 300);
    assert.equal(calc.receivedAmount, 120);
    assert.equal(calc.receivablePending, 180);
  });

  it('falls back to live catalog cost converted properly by pieces (1 duzia = 12 pcs)', () => {
    const catalog: Partial<Product>[] = [
      {
        id: 'prod_cat_1',
        code: 'C001',
        name: 'Camiseta Polo',
        unit: 'duzia',
        salesUnit: 'duzia',
        packQuantity: 12,
        costPrice: 120, // R$ 10/peça
      },
    ];

    const order = makeBaseOrder({
      totalAmount: 900,
      items: [
        {
          productId: 'prod_cat_1',
          code: 'C001',
          name: 'Camiseta Polo',
          quantity: 5, // 5 dúzias = 60 peças -> custo 60 * 10 = 600
          unit: 'duzia',
          unitPrice: 180,
          subtotal: 900,
        },
      ],
    });

    const calc = calculateOrderReceivable(order, catalog);
    assert.equal(calc.hasCostConfigured, true);
    assert.equal(calc.costAmount, 600);
    assert.equal(calc.receivableExpected, 300);
    assert.equal(calc.unconfiguredItemsCount, 0);
  });

  it('enforces safety rule of R$ 0.00 receivable when neither item nor catalog has cost > 0', () => {
    const order = makeBaseOrder({
      totalAmount: 800,
      items: [
        {
          productId: 'unknown_prod',
          code: 'NO_COST',
          name: 'Item Sem Custo',
          quantity: 4,
          unit: 'duzia',
          unitPrice: 200,
          subtotal: 800,
        },
      ],
    });

    const calc = calculateOrderReceivable(order, []);
    assert.equal(calc.hasCostConfigured, false);
    assert.equal(calc.costStatus, 'nao_configurado');
    assert.equal(calc.receivableExpected, 0);
    assert.equal(calc.unconfiguredItemsCount, 1);
  });

  it('supports percentage and fixed commission overrides', () => {
    const pctOrder = makeBaseOrder({
      totalAmount: 2000,
      commissionType: 'percentage',
      commissionRate: 7.5,
      commissionReceived: 50,
    });
    const pctCalc = calculateOrderReceivable(pctOrder, []);
    assert.equal(pctCalc.calculationType, 'percentage');
    assert.equal(pctCalc.receivableExpected, 150);
    assert.equal(pctCalc.receivablePending, 100);

    const fixedOrder = makeBaseOrder({
      totalAmount: 2000,
      commissionType: 'fixed',
      commissionFixedValue: 250,
    });
    const fixedCalc = calculateOrderReceivable(fixedOrder, []);
    assert.equal(fixedCalc.calculationType, 'fixed');
    assert.equal(fixedCalc.receivableExpected, 250);
    assert.equal(fixedCalc.receivablePending, 250);
  });

  it('splits net result across 4 parts preserving exact cents on remainder', () => {
    const split = calculateFourPartCashSplit(100.01);
    assert.equal(split.isPositive, true);
    assert.equal(split.socio1, 25);
    assert.equal(split.socio2, 25);
    assert.equal(split.socio3, 25);
    assert.equal(split.caixaEmpresa, 25.01);

    const negSplit = calculateFourPartCashSplit(-50);
    assert.equal(negSplit.isPositive, false);
    assert.equal(negSplit.distributableAmount, 0);
  });

  it('uses isolated item-level cost override per order without altering catalog or other orders', () => {
    const catalog: Partial<Product>[] = [
      {
        id: 'prd_dw5314',
        code: 'DW5314',
        name: 'Top Fitness Nadador',
        unit: 'duzia',
        salesUnit: 'duzia',
        packQuantity: 12,
        costPrice: 120, // Fixo no catálogo: R$ 10,00/peça
      },
    ];

    // Pedido A com desconto negociado isolado de R$ 9,00/peça (R$ 108,00/dz)
    const discountedOrder = makeBaseOrder({
      id: 'ord_a',
      totalAmount: 3150, // 300 pçs * R$ 10,50
      items: [
        {
          productId: 'prd_dw5314',
          code: 'DW5314',
          name: 'Top Fitness Nadador',
          quantity: 25,
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 300,
          unitPrice: 126,
          pricePerPiece: 10.5,
          pricingBasis: 'piece',
          subtotal: 3150,
          costPrice: 108, // R$ 9,00/peça * 12
          totalCost: 2700,
        },
      ],
    });

    // Pedido B sem custo customizado -> continua usando o custo fixo do catálogo (R$ 10,00/peça)
    const normalOrder = makeBaseOrder({
      id: 'ord_b',
      totalAmount: 3150,
      items: [
        {
          productId: 'prd_dw5314',
          code: 'DW5314',
          name: 'Top Fitness Nadador',
          quantity: 25,
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 300,
          unitPrice: 126,
          pricePerPiece: 10.5,
          pricingBasis: 'piece',
          subtotal: 3150,
        },
      ],
    });

    const calcA = calculateOrderReceivable(discountedOrder, catalog);
    const calcB = calculateOrderReceivable(normalOrder, catalog);

    assert.equal(calcA.costAmount, 2700);
    assert.equal(calcA.receivableExpected, 450);
    assert.equal(calcB.costAmount, 3000);
    assert.equal(calcB.receivableExpected, 150);
    assert.equal(catalog[0].costPrice, 120);
  });

  it('calculates isolated item cost accurately when extraUnits (+/- un) are present', () => {
    const order = makeBaseOrder({
      totalAmount: 2100,
      items: [
        {
          productId: 'prd_x',
          code: 'X01',
          name: 'Conjunto Teste',
          quantity: 10,
          extraUnits: -6, // 10 dz - 6 un = 114 pçs = 9.5 dz
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 114,
          unitPrice: 200,
          subtotal: 1900,
          costPrice: 120, // 9.5 * 120 = 1140
        },
      ],
    });

    const calc = calculateOrderReceivable(order, []);
    assert.equal(calc.costAmount, 1140);
    assert.equal(calc.receivableExpected, 760);
  });

  it('propagates ONLY product name to existing orders (e.g. CAMNK02 -> Camisa Poliamida Masculina) without altering prices, costs, code, or totals', () => {
    const vandinhoOrder = makeBaseOrder({
      id: 'ped_1029',
      orderNumber: '1029',
      clientName: 'Vandinho',
      totalAmount: 2348,
      subtotalAmount: 2348,
      discountAmount: 0,
      commissionExpected: 350,
      items: [
        {
          productId: 'prd_camisa_poliamida_02',
          code: 'CAMNK02',
          name: 'Camisa Nike Masculina Estampada Silk High',
          unit: 'duzia',
          packQuantity: 12,
          quantity: 3,
          totalPieces: 36,
          unitPrice: 216,
          pricePerDozen: 216,
          pricePerPiece: 18,
          subtotal: 648,
          costPrice: 180,
          totalCost: 540,
          isManualPrice: true,
        },
        {
          productId: 'prd_camisa_30_1',
          code: 'CAM30.1-1',
          name: 'Camisa Masculina Premium 30.1 Penteada',
          unit: 'unidade',
          packQuantity: 1,
          quantity: 100,
          totalPieces: 100,
          unitPrice: 17,
          pricePerPiece: 17,
          subtotal: 1700,
        },
      ],
    });

    const result = applyCatalogProductNameToOrder(vandinhoOrder, {
      id: 'prd_camisa_poliamida_02',
      code: 'CAMNK02',
      name: 'Camisa Poliamida Masculina',
    });

    assert.equal(result.changed, true);
    assert.equal(result.updatedItemsCount, 1);

    const updatedItem = result.order.items[0];
    assert.equal(updatedItem.name, 'Camisa Poliamida Masculina');
    // Strictly untouched fields:
    assert.equal(updatedItem.productId, 'prd_camisa_poliamida_02');
    assert.equal(updatedItem.code, 'CAMNK02');
    assert.equal(updatedItem.quantity, 3);
    assert.equal(updatedItem.totalPieces, 36);
    assert.equal(updatedItem.unitPrice, 216);
    assert.equal(updatedItem.pricePerDozen, 216);
    assert.equal(updatedItem.pricePerPiece, 18);
    assert.equal(updatedItem.subtotal, 648);
    assert.equal(updatedItem.costPrice, 180);
    assert.equal(updatedItem.totalCost, 540);
    assert.equal(updatedItem.isManualPrice, true);

    // Other item and order totals untouched:
    assert.equal(result.order.items[1].name, 'Camisa Masculina Premium 30.1 Penteada');
    assert.equal(result.order.totalAmount, 2348);
    assert.equal(result.order.commissionExpected, 350);
  });

  it('matches legacy code/id aliases (CAMISA_POLIAMIDA02 / prd_camnk02) when resolving and propagating names without changing item code', () => {
    const legacyOrder = makeBaseOrder({
      items: [
        {
          productId: 'prd_camnk02',
          code: 'CAMISA_POLIAMIDA02',
          name: 'Camisa Nike Masculina Estampada Silk High',
          unit: 'duzia',
          packQuantity: 12,
          quantity: 2,
          totalPieces: 24,
          unitPrice: 204,
          subtotal: 408,
        },
      ],
    });

    const catalog: Partial<Product>[] = [
      {
        id: 'prd_camisa_poliamida_02',
        code: 'CAMNK02',
        name: 'Camisa Poliamida Masculina',
        updatedAt: '2026-11-20T04:00:00.000Z',
      },
    ];

    assert.equal(resolveOrderItemDisplayName(legacyOrder.items[0], catalog), 'Camisa Poliamida Masculina');

    const synced = syncOrderItemsNamesFromCatalog(legacyOrder, catalog, {
      onlyWhenCatalogRenamed: true,
    });
    assert.equal(synced.changed, true);
    assert.equal(synced.order.items[0].name, 'Camisa Poliamida Masculina');
    assert.equal(synced.order.items[0].code, 'CAMISA_POLIAMIDA02'); // code NOT altered
    assert.equal(synced.order.items[0].unitPrice, 204);
    assert.equal(synced.order.items[0].subtotal, 408);
  });

  it('does not trigger unnecessary rewrites for untouched seed products whose normalized name already matches', () => {
    const order = makeBaseOrder({
      items: [
        {
          productId: 'prd_blusinha_manga',
          code: 'BDS401',
          name: 'Blusinha com Manga',
          unit: 'duzia',
          packQuantity: 12,
          quantity: 5,
          totalPieces: 60,
          unitPrice: 150,
          subtotal: 750,
        },
      ],
    });

    const untouchedSeedCatalog: Partial<Product>[] = [
      {
        id: 'prd_blusinha_manga',
        code: 'BDS401',
        name: 'Blusinha com Manga (Ref. BDS401)',
        updatedAt: '2026-10-15T10:00:00.000Z',
      },
    ];

    const synced = syncOrderItemsNamesFromCatalog(order, untouchedSeedCatalog, {
      onlyWhenCatalogRenamed: true,
    });
    assert.equal(synced.changed, false);
  });
});
