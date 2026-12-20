import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OrderConflictError,
  checkOrderVersionConflict,
  formatOrderConflictMessage,
  getOrderVersion,
} from '../src/lib/orderConcurrency';

describe('orderConcurrency', () => {
  it('returns 0 when order or version is missing or invalid', () => {
    assert.equal(getOrderVersion(undefined), 0);
    assert.equal(getOrderVersion(null), 0);
    assert.equal(getOrderVersion({}), 0);
    assert.equal(getOrderVersion({ version: -3 }), 0);
    assert.equal(getOrderVersion({ version: Number.NaN }), 0);
  });

  it('floors valid positive version numbers', () => {
    assert.equal(getOrderVersion({ version: 1 }), 1);
    assert.equal(getOrderVersion({ version: 4.9 }), 4);
  });

  it('detects version mismatch and returns author name or email', () => {
    const res = checkOrderVersionConflict(2, {
      version: 3,
      updatedByName: 'Maria Vendedora',
      updatedByEmail: 'maria@exemplo.com',
    });

    assert.equal(res.conflict, true);
    assert.equal(res.serverVersion, 3);
    assert.equal(res.updatedByName, 'Maria Vendedora');
  });

  it('falls back to updatedByEmail when updatedByName is absent', () => {
    const res = checkOrderVersionConflict(1, {
      version: 2,
      updatedByEmail: 'joao@exemplo.com',
    });

    assert.equal(res.conflict, true);
    assert.equal(res.serverVersion, 2);
    assert.equal(res.updatedByName, 'joao@exemplo.com');
  });

  it('does not flag conflict when versions match or server doc is missing', () => {
    assert.deepEqual(checkOrderVersionConflict(5, { version: 5 }), {
      conflict: false,
      serverVersion: 5,
    });
    assert.deepEqual(checkOrderVersionConflict(1, null), {
      conflict: false,
      serverVersion: 1,
    });
  });

  it('formats OrderConflictError message cleanly', () => {
    const err = new OrderConflictError({
      orderId: 'ord_1',
      orderNumber: '1044',
      expectedVersion: 2,
      actualVersion: 3,
      updatedByName: 'Carlos',
    });

    assert.equal(err.code, 'ORDER_VERSION_CONFLICT');
    assert.equal(err.name, 'OrderConflictError');
    assert.match(err.message, /#1044/);
    assert.match(err.message, /Carlos/);
    assert.equal(
      formatOrderConflictMessage('1044', ''),
      'Conflito de edição: o pedido #1044 foi atualizado recentemente por outro membro da equipe. Os dados mais recentes foram recarregados — revise antes de salvar novamente.'
    );
  });
});
