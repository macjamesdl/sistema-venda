import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSupplierOrderPdfData } from '../src/lib/orderNotePdf';
import type { Order, Product } from '../src/types';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_sup_1',
    userId: 'user_1',
    orderNumber: '1064',
    clientId: 'cli_1',
    clientName: 'Cliente Teste',
    orderDate: '2026-11-18',
    items: [],
    itemsCount: 0,
    totalDozens: 0,
    totalPieces: 0,
    subtotalAmount: 0,
    totalAmount: 0,
    status: 'confirmed',
    orderStatus: 'registrado',
    createdAt: '2026-11-18T10:00:00.000Z',
    updatedAt: '2026-11-18T10:00:00.000Z',
    ...overrides,
  };
}

describe('orderNotePdf — Nota PDF Fornecedor', () => {
  it('resolves product code, name, quantities and cost while ignoring client sale prices', () => {
    const catalog: Partial<Product>[] = [
      {
        id: 'prd_dw5314',
        code: 'DW5314',
        name: 'Top Fitness Nadador',
        unit: 'duzia',
        salesUnit: 'duzia',
        packQuantity: 12,
        costPrice: 120, // R$ 10,00 / pç
        salePrice: 150,
      },
      {
        id: 'prd_bds401',
        code: 'BDS401',
        name: 'Blusinha Manga',
        unit: 'duzia',
        salesUnit: 'duzia',
        packQuantity: 12,
        costPrice: 132, // R$ 11,00 / pç
        salePrice: 168,
      },
    ];

    const order = makeOrder({
      totalAmount: 6500, // valor de venda ao cliente NÃO deve entrar no PDF fornecedor
      items: [
        {
          productId: 'prd_dw5314',
          code: 'DW5314',
          name: 'Top Fitness Nadador',
          quantity: 25,
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 300,
          pricingBasis: 'piece',
          pricePerPiece: 10.5,
          unitPrice: 126,
          subtotal: 3150,
          // Custo negociado isolado neste pedido: R$ 9,00/pç (R$ 108/dz)
          costPrice: 108,
          totalCost: 2700,
        },
        {
          productId: 'prd_bds401',
          code: 'BDS401',
          name: 'Blusinha Manga',
          quantity: 10,
          extraUnits: -2, // 118 peças
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 118,
          pricingBasis: 'dozen',
          unitPrice: 168,
          subtotal: 1652,
          // Sem custo manual -> usa catálogo (R$ 11,00/pç * 118 = R$ 1.298,00)
        },
      ],
    });

    const data = resolveSupplierOrderPdfData(order, catalog);

    assert.equal(data.items.length, 2);
    assert.equal(data.totalPieces, 418);
    assert.equal(data.volumeSummary, '35 dz -2 un');

    // Item 1: custo negociado isolado
    assert.equal(data.items[0].code, 'DW5314');
    assert.equal(data.items[0].qtyLabel, '25 dz');
    assert.equal(data.items[0].pieces, 300);
    assert.equal(data.items[0].costAmount, 2700);
    assert.equal(data.items[0].isNegotiatedCost, true);
    assert.match(data.items[0].costUnitLabel, /9,00\s*\/\s*pç/);

    // Item 2: fallback para custo do catálogo com ajuste -2un
    assert.equal(data.items[1].code, 'BDS401');
    assert.equal(data.items[1].qtyLabel, '10 dz -2un');
    assert.equal(data.items[1].pieces, 118);
    assert.equal(data.items[1].costAmount, 1298);
    assert.equal(data.items[1].isNegotiatedCost, false);
    assert.match(data.items[1].costUnitLabel, /132,00\s*\/\s*dz/);

    // Total de custo = 2700 + 1298 = 3998 (nunca 6500 de venda)
    assert.equal(data.totalCostAmount, 3998);
    assert.equal(data.hasCostConfigured, true);
    assert.equal(data.unconfiguredItemsCount, 0);
  });

  it('marks items without cost as Não informado without falling back to sale price', () => {
    const order = makeOrder({
      totalAmount: 2400,
      items: [
        {
          productId: 'prd_sem_custo',
          code: 'XYZ99',
          name: 'Produto Novo Sem Custo',
          quantity: 10,
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 120,
          unitPrice: 240,
          subtotal: 2400,
        },
      ],
    });

    const data = resolveSupplierOrderPdfData(order, []);
    assert.equal(data.items[0].hasCost, false);
    assert.equal(data.items[0].costUnitLabel, 'Não informado');
    assert.equal(data.items[0].totalCostLabel, 'Não informado');
    assert.equal(data.totalCostAmount, 0);
    assert.equal(data.hasCostConfigured, false);
    assert.equal(data.unconfiguredItemsCount, 1);
  });

  it('displays renamed catalog product name (e.g. CAMNK02 -> Camisa Poliamida Masculina) while keeping code and costs intact', () => {
    const catalog: Partial<Product>[] = [
      {
        id: 'prd_camisa_poliamida_02',
        code: 'CAMNK02',
        name: 'Camisa Poliamida Masculina',
        unit: 'duzia',
        salesUnit: 'duzia',
        packQuantity: 12,
        costPrice: 180,
        salePrice: 216,
      },
    ];

    const order = makeOrder({
      orderNumber: '1029',
      clientName: 'Vandinho',
      totalAmount: 648,
      items: [
        {
          productId: 'prd_camisa_poliamida_02',
          code: 'CAMNK02',
          name: 'Camisa Nike Masculina Estampada Silk High',
          quantity: 3,
          unit: 'duzia',
          packQuantity: 12,
          totalPieces: 36,
          unitPrice: 216,
          subtotal: 648,
        },
      ],
    });

    const data = resolveSupplierOrderPdfData(order, catalog);
    assert.equal(data.items[0].code, 'CAMNK02');
    assert.equal(data.items[0].name, 'Camisa Poliamida Masculina');
    assert.equal(data.items[0].pieces, 36);
    assert.equal(data.items[0].costAmount, 540);
  });
});
