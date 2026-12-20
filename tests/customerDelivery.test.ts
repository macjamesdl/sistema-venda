import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ClientAddress } from '../src/types';
import {
  EXCURSION_OPERATIONAL_FEE,
  isClientExcursionDelivery,
  isExcursionDeliveryLocation,
  resolveAddressDeliveryType,
  validateCustomerAddresses,
  normalizeCustomerAddresses,
  formatPrimaryDeliveryLocation,
} from '../src/lib/customerDelivery';

describe('customerDelivery (Endereço vs Excursão — Ônibus / Van)', () => {
  it('defines automatic R$ 10 operational fee for excursion deliveries', () => {
    assert.equal(EXCURSION_OPERATIONAL_FEE, 10);
  });

  it('infers legacy excursion addresses even without explicit deliveryType', () => {
    assert.equal(resolveAddressDeliveryType({ label: 'Excursão do Norte' }), 'excursao');
    assert.equal(resolveAddressDeliveryType({ excursionName: 'Excursão São José' }), 'excursao');
    assert.equal(resolveAddressDeliveryType({ street: 'Rua 4', number: '12' }), 'endereco');
  });

  it('detects excursion delivery from location strings and client records', () => {
    assert.equal(isExcursionDeliveryLocation('Excursão (Ônibus): São José • Setor: Amarelo • Vaga: 14'), true);
    assert.equal(isExcursionDeliveryLocation('Excursão (Van): Van Express • Vaga: 09'), true);
    assert.equal(isExcursionDeliveryLocation('Van: Van do Carlos'), true);
    assert.equal(isExcursionDeliveryLocation('Av. Agamenon Magalhães, 500'), false);

    assert.equal(
      isClientExcursionDelivery({
        addresses: [
          {
            id: 'a1',
            deliveryType: 'excursao',
            excursionVehicleType: 'onibus',
            excursionName: 'Excursão Norte',
            street: 'Excursão Norte',
            number: 'Ônibus',
            city: 'Caruaru',
            state: 'PE',
            isDefault: true,
          },
        ],
      }),
      true
    );

    assert.equal(
      isClientExcursionDelivery({
        deliveryLocation: 'Rua das Flores, 120',
      }),
      false
    );
  });

  it('requires choosing Ônibus or Van before accepting an excursion delivery', () => {
    const addr: ClientAddress = {
      id: 'addr_1',
      deliveryType: 'excursao',
      label: 'Excursão',
      state: 'PE',
      city: 'Caruaru',
      street: '',
      number: '',
      isDefault: true,
    };
    assert.equal(
      validateCustomerAddresses([addr]),
      'Marque se a entrega 1 é Ônibus ou Van.'
    );
  });

  it('requires Nome after selecting Van or Ônibus, while Setor and Vaga remain optional', () => {
    const missingName: ClientAddress = {
      id: 'addr_1',
      deliveryType: 'excursao',
      excursionVehicleType: 'van',
      excursionName: '   ',
      state: 'PE',
      city: '',
      street: '',
      number: '',
      isDefault: true,
    };
    assert.equal(
      validateCustomerAddresses([missingName]),
      'Informe o Nome da Excursão (Van) no local de entrega 1.'
    );

    const validVan: ClientAddress = {
      ...missingName,
      excursionName: 'Van do Júnior',
    };
    assert.equal(validateCustomerAddresses([validVan]), null);
  });

  it('normalizes and formats Excursão (Ônibus / Van) delivery with Setor and Vaga cleanly', () => {
    const raw: ClientAddress[] = [
      {
        id: 'addr_1',
        deliveryType: 'excursao',
        excursionVehicleType: 'van',
        excursionName: '  Van do Carlos  ',
        excursionSector: 'Azul',
        excursionSpot: '14',
        state: '',
        city: '',
        street: '',
        number: '',
        isDefault: true,
      },
      {
        id: 'addr_2',
        deliveryType: 'excursao',
        excursionVehicleType: 'onibus',
        excursionName: 'Excursão São José',
        excursionSector: 'Amarelo',
        excursionSpot: '08',
        state: '',
        city: '',
        street: '',
        number: '',
        isDefault: false,
      },
    ];

    const normalized = normalizeCustomerAddresses(raw, 'Caruaru', 'PE');
    assert.equal(normalized[0].label, 'Excursão (Van)');
    assert.equal(normalized[0].excursionName, 'Van do Carlos');
    assert.equal(normalized[0].excursionLocation, 'Setor Azul • Vaga 14');
    assert.equal(normalized[0].city, 'Caruaru');
    assert.equal(normalized[0].state, 'PE');

    assert.equal(
      formatPrimaryDeliveryLocation(normalized[0]),
      'Excursão (Van): Van do Carlos • Setor: Azul • Vaga: 14'
    );
    assert.equal(normalized[1].label, 'Excursão (Ônibus)');
    assert.equal(
      formatPrimaryDeliveryLocation(normalized[1]),
      'Excursão (Ônibus): Excursão São José • Setor: Amarelo • Vaga: 08'
    );
  });

  it('validates and formats standard Endereço entries', () => {
    const missingCity: ClientAddress = {
      id: 'addr_1',
      deliveryType: 'endereco',
      street: 'Av. Agamenon Magalhães',
      number: '500',
      city: '',
      state: 'PE',
      isDefault: true,
    };
    assert.equal(
      validateCustomerAddresses([missingCity]),
      'Informe a Cidade no local de entrega 1.'
    );

    const validAddr: ClientAddress = { ...missingCity, city: 'Caruaru' };
    assert.equal(validateCustomerAddresses([validAddr]), null);
    const normalized = normalizeCustomerAddresses([validAddr], 'Caruaru', 'PE');
    assert.equal(formatPrimaryDeliveryLocation(normalized[0]), 'Av. Agamenon Magalhães, 500');
  });
});
