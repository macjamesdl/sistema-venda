import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkStorefrontMinimumOrder,
  formatStorefrontDeliveryAddress,
  formatWhatsAppDisplay,
  loadSavedStorefrontCart,
  loadSavedStorefrontCustomer,
  loadSavedStorefrontOrders,
  normalizeWhatsAppNumber,
  resolveNewArrivalProducts,
  saveStorefrontCart,
  saveStorefrontCustomer,
  saveStorefrontOrderToHistory,
  STOREFRONT_CART_LOCAL_KEY,
  STOREFRONT_CUSTOMER_LOCAL_KEY,
  validateStorefrontCheckout,
} from '../src/lib/storefrontClientStorage';
import type { Order, PublicStorefrontProduct } from '../src/types';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

const sampleProduct: PublicStorefrontProduct = {
  id: 'prod-1',
  code: 'BERM-01',
  name: 'Bermuda Poliamida Masculina',
  category: 'Bermudas',
  supplierName: 'Importador',
  salePrice: 204,
  salesUnit: 'duzia',
  packQuantity: 12,
  minOrderQty: 1,
  status: 'active',
};

describe('storefrontClientStorage', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  it('persists and restores cart entries safely', () => {
    saveStorefrontCart([
      {
        key: 'prod-1__duzia',
        productId: 'prod-1',
        unit: 'duzia',
        quantity: 2,
        productSnapshot: sampleProduct,
      },
    ]);

    const restored = loadSavedStorefrontCart();
    assert.equal(restored.length, 1);
    assert.equal(restored[0].quantity, 2);
    assert.equal(restored[0].productSnapshot.code, 'BERM-01');

    saveStorefrontCart([]);
    assert.equal(localStorage.getItem(STOREFRONT_CART_LOCAL_KEY), null);
  });

  it('handles corrupted localStorage gracefully', () => {
    localStorage.setItem(STOREFRONT_CART_LOCAL_KEY, '{invalid-json');
    localStorage.setItem(STOREFRONT_CUSTOMER_LOCAL_KEY, '{invalid-json');

    assert.deepEqual(loadSavedStorefrontCart(), []);
    assert.equal(loadSavedStorefrontCustomer().deliveryType, 'endereco');
  });

  it('formats Endereço and Excursão (Ônibus / Van) delivery locations consistently', () => {
    assert.equal(
      formatStorefrontDeliveryAddress({
        deliveryType: 'endereco',
        address: '  Moda Center Box 28  ',
        excursionVehicleType: 'onibus',
        excursionName: '',
        excursionSector: '',
        excursionSpot: '',
      }),
      'Moda Center Box 28'
    );

    assert.equal(
      formatStorefrontDeliveryAddress({
        deliveryType: 'excursao',
        address: '',
        excursionVehicleType: 'onibus',
        excursionName: 'Excursão do João',
        excursionSector: 'Amarelo',
        excursionSpot: '14',
      }),
      'Excursão (Ônibus): Excursão do João • Setor: Amarelo • Vaga: 14'
    );

    assert.equal(
      formatStorefrontDeliveryAddress({
        deliveryType: 'excursao',
        address: '',
        excursionVehicleType: 'van',
        excursionName: 'Van Express',
        excursionSector: '',
        excursionSpot: '09',
      }),
      'Excursão (Van): Van Express • Vaga: 09'
    );
  });

  it('validates checkout customer fields for Endereço and Excursão (Ônibus / Van)', () => {
    assert.ok(
      validateStorefrontCheckout({
        name: 'Maria Loja',
        phone: '8199',
        city: 'Caruaru - PE',
        deliveryType: 'endereco',
        address: 'Rua 1',
        excursionVehicleType: 'onibus',
        excursionName: '',
      })?.includes('WhatsApp')
    );

    assert.ok(
      validateStorefrontCheckout({
        name: 'Maria Loja',
        phone: '(81) 99999-8888',
        city: 'Caruaru - PE',
        deliveryType: 'excursao',
        address: '',
        excursionVehicleType: 'van',
        excursionName: '',
      })?.includes('Van')
    );

    assert.equal(
      validateStorefrontCheckout({
        name: 'Maria Loja',
        phone: '(81) 99999-8888',
        city: 'Caruaru - PE',
        deliveryType: 'excursao',
        address: '',
        excursionVehicleType: 'onibus',
        excursionName: 'Excursão São José',
      }),
      null
    );
  });

  it('saves customer profile and deduplicates local order history', () => {
    saveStorefrontCustomer({
      name: 'Loja Central',
      phone: '(81) 98888-7777',
      city: 'Santa Cruz - PE',
      deliveryType: 'excursao',
      address: '',
      excursionVehicleType: 'van',
      excursionName: 'Van Norte',
      excursionSector: 'Branco',
      excursionSpot: '05',
      paymentTerms: 'PIX / Transferência',
    });

    const profile = loadSavedStorefrontCustomer();
    assert.equal(profile.deliveryType, 'excursao');
    assert.equal(profile.excursionVehicleType, 'van');
    assert.equal(profile.excursionName, 'Van Norte');

    const order1 = {
      id: 'ord-1',
      orderNumber: '1085',
      items: [],
      totalAmount: 408,
    } as unknown as Order;
    const order2 = {
      id: 'ord-2',
      orderNumber: '1086',
      items: [],
      totalAmount: 204,
    } as unknown as Order;

    saveStorefrontOrderToHistory(order1);
    saveStorefrontOrderToHistory(order2);
    saveStorefrontOrderToHistory(order1);

    const history = loadSavedStorefrontOrders();
    assert.equal(history.length, 2);
    assert.equal(history[0].orderNumber, '1085');
    assert.equal(history[1].orderNumber, '1086');
  });

  it('normalizes and formats configurable WhatsApp numbers', () => {
    assert.equal(normalizeWhatsAppNumber('(81) 98406-8230'), '5581984068230');
    assert.equal(normalizeWhatsAppNumber('558184068230'), '558184068230');
    assert.equal(normalizeWhatsAppNumber(''), '558184068230');
    assert.equal(formatWhatsAppDisplay('558184068230'), '+55 81 8406-8230');
    assert.equal(formatWhatsAppDisplay('(81) 99988-7766'), '+55 81 99988-7766');
  });

  it('enforces optional wholesale minimum pieces and minimum order amount', () => {
    const noRules = checkStorefrontMinimumOrder({
      totalPieces: 1,
      totalAmount: 17,
      minOrderPieces: 0,
      minOrderAmount: 0,
    });
    assert.equal(noRules.isMet, true);

    const belowPieces = checkStorefrontMinimumOrder({
      totalPieces: 8,
      totalAmount: 250,
      minOrderPieces: 12,
      minOrderAmount: 200,
    });
    assert.equal(belowPieces.isMet, false);
    assert.equal(belowPieces.missingPieces, 4);
    assert.ok(belowPieces.message?.includes('4 peças'));

    const metBoth = checkStorefrontMinimumOrder({
      totalPieces: 12,
      totalAmount: 204,
      minOrderPieces: 12,
      minOrderAmount: 200,
    });
    assert.equal(metBoth.isMet, true);
  });

  it('automatically places newest products first in Novidades when autoLatestArrivals is enabled', () => {
    const oldProd: PublicStorefrontProduct = {
      ...sampleProduct,
      id: 'old-1',
      code: 'OLD01',
      createdAt: '2026-01-10T10:00:00.000Z',
    };
    const newProd: PublicStorefrontProduct = {
      ...sampleProduct,
      id: 'new-1',
      code: 'NEW01',
      createdAt: '2026-12-16T10:00:00.000Z',
    };
    const pinnedProd: PublicStorefrontProduct = {
      ...sampleProduct,
      id: 'pin-1',
      code: 'PIN01',
      createdAt: '2026-02-01T10:00:00.000Z',
    };

    const autoList = resolveNewArrivalProducts([oldProd, pinnedProd, newProd], ['pin-1'], true);
    assert.equal(autoList[0].id, 'new-1');

    const manualList = resolveNewArrivalProducts([oldProd, pinnedProd, newProd], ['pin-1'], false);
    assert.deepEqual(
      manualList.map((p) => p.id),
      ['pin-1']
    );
  });
});
