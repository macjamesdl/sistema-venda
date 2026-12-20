import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Order, Product } from '../src/types';
import {
  applyCatalogProductNameToOrder,
  calculateOrderReceivable,
} from '../src/lib/orderCalculations';

describe('order editing & isolated cost preservation', () => {
  const catalogProducts: Product[] = [
    {
      id: 'prod_berm_pol',
      userId: 'u1',
      supplierName: 'Importador',
      code: 'BERMPOL01',
      name: 'Bermuda Poliamida Masculina Bolso de Zíper',
      category: 'Bermudas',
      salesUnit: 'duzia',
      packQuantity: 12,
      costPrice: 192, // R$ 16,00/pç
      galpaoPrice: 198, // R$ 16,50/pç
      salePrice: 204, // R$ 17,00/pç
      lojistaPrice: 204,
      status: 'active',
      createdAt: '2026-12-15T10:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z',
    },
  ];

  it('propagates catalog product rename to order items without mutating prices, quantities, or costs', () => {
    const order: Order = {
      id: 'ped_edit_1',
      userId: 'u1',
      orderNumber: '1100',
      orderDate: '2026-12-16',
      clientName: 'Bira Modas',
      orderStatus: 'registrado',
      financialStatus: 'a_conferir',
      items: [
        {
          productId: 'prod_berm_pol',
          code: 'BERMPOL01',
          name: 'Bermuda Poliamida Antiga',
          unit: 'duzia',
          packQuantity: 12,
          quantity: 2,
          extraUnits: 3,
          totalPieces: 27,
          pricingBasis: 'piece',
          pricePerPiece: 17,
          unitPrice: 204,
          costPrice: 186, // R$ 15,50/pç * 12
          subtotal: 459,
        },
      ],
      itemsCount: 1,
      totalDozens: 2.25,
      totalPieces: 27,
      subtotalAmount: 459,
      totalAmount: 459,
      createdAt: '2026-12-16T10:00:00.000Z',
      updatedAt: '2026-12-16T10:00:00.000Z',
    };

    const res = applyCatalogProductNameToOrder(order, {
      id: 'prod_berm_pol',
      code: 'BERMPOL01',
      name: 'Bermuda Poliamida Masculina Bolso de Zíper',
    });

    assert.equal(res.changed, true);
    assert.equal(res.order.items[0].name, 'Bermuda Poliamida Masculina Bolso de Zíper');
    assert.equal(res.order.items[0].pricePerPiece, 17);
    assert.equal(res.order.items[0].costPrice, 186);
    assert.equal(res.order.items[0].extraUnits, 3);
    assert.equal(res.order.items[0].totalPieces, 27);
    assert.equal(res.order.totalAmount, 459);
  });

  it('respects isolated per-order cost override (Venda - Custo) including avulsos', () => {
    const orderWithOverride: Order = {
      id: 'ped_edit_2',
      userId: 'u1',
      orderNumber: '1101',
      orderDate: '2026-12-16',
      clientName: 'Sandra Modas',
      orderStatus: 'registrado',
      financialStatus: 'a_conferir',
      items: [
        {
          productId: 'prod_berm_pol',
          code: 'BERMPOL01',
          name: 'Bermuda Poliamida Masculina Bolso de Zíper',
          unit: 'duzia',
          packQuantity: 12,
          quantity: 1,
          extraUnits: 2, // 14 peças
          totalPieces: 14,
          pricingBasis: 'piece',
          pricePerPiece: 17,
          unitPrice: 204,
          costPrice: 180, // custo isolado de R$ 15/pç (R$ 180/dz), enquanto catálogo é R$ 16/pç
          subtotal: 238, // 14 * 17
        },
      ],
      itemsCount: 1,
      totalDozens: 1.17,
      totalPieces: 14,
      subtotalAmount: 238,
      totalAmount: 238,
      createdAt: '2026-12-16T10:00:00.000Z',
      updatedAt: '2026-12-16T10:00:00.000Z',
    };

    const calc = calculateOrderReceivable(orderWithOverride, catalogProducts);
    // Venda 238 - Custo (14 * 15 = 210) = R$ 28,00
    assert.equal(calc.hasCostConfigured, true);
    assert.equal(calc.costAmount, 210);
    assert.equal(calc.receivableExpected, 28);
    assert.equal(calc.receivablePending, 28);
  });
});
