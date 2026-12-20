import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

// Install localStorage polyfill before importing firestoreSync helpers
(globalThis as any).localStorage = createMemoryStorage();

const {
  enqueueOutboxSet,
  enqueueOutboxDelete,
  getPendingOutboxEntries,
  getPendingOutboxOrderIds,
  discardOutboxEntry,
  clearAllOutboxEntries,
  mergeOutboxOrdersWithList,
  makeOutboxKey,
} = await import('../src/lib/firestoreSync');

describe('firestoreSync outbox helpers', () => {
  beforeEach(() => {
    clearAllOutboxEntries();
  });

  it('tracks pending order IDs and allows discarding a stuck local entry', () => {
    enqueueOutboxSet('pedidos', 'ped_1058_dup', {
      id: 'ped_1058_dup',
      orderNumber: '1058',
      clientName: 'Kelma',
      totalAmount: 31880,
      updatedAt: '2026-11-14T10:00:00.000Z',
    });

    assert.equal(getPendingOutboxEntries().length, 1);
    assert.equal(getPendingOutboxOrderIds().has('ped_1058_dup'), true);

    const merged = mergeOutboxOrdersWithList([], new Set());
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, 'ped_1058_dup');

    discardOutboxEntry(makeOutboxKey('pedidos', 'ped_1058_dup'));
    assert.equal(getPendingOutboxEntries().length, 0);
    assert.equal(getPendingOutboxOrderIds().has('ped_1058_dup'), false);
    assert.equal(mergeOutboxOrdersWithList([], new Set()).length, 0);
  });

  it('hides orders with pending offline deletion until synced', () => {
    enqueueOutboxDelete('pedidos', 'ped_del_1');
    const remoteOrders: any[] = [
      { id: 'ped_del_1', orderNumber: '1090', totalAmount: 500, updatedAt: '2026-12-17T10:00:00.000Z' },
      { id: 'ped_keep_1', orderNumber: '1091', totalAmount: 800, updatedAt: '2026-12-17T10:00:00.000Z' },
    ];
    const merged = mergeOutboxOrdersWithList(remoteOrders, new Set());
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, 'ped_keep_1');
  });

  it('prefers newer local edit over stale remote, and auto-dequeues when remote is newer', () => {
    enqueueOutboxSet('pedidos', 'ped_sync_1', {
      id: 'ped_sync_1',
      orderNumber: '1095',
      totalAmount: 1200,
      updatedAt: '2026-12-17T12:00:00.000Z',
    });

    const staleRemote: any[] = [
      { id: 'ped_sync_1', orderNumber: '1095', totalAmount: 1000, updatedAt: '2026-12-17T11:00:00.000Z' },
    ];
    const mergedLocalWins = mergeOutboxOrdersWithList(staleRemote, new Set());
    assert.equal(mergedLocalWins[0].totalAmount, 1200);
    assert.equal(getPendingOutboxEntries().length, 1);

    const newerRemote: any[] = [
      { id: 'ped_sync_1', orderNumber: '1095', totalAmount: 1500, updatedAt: '2026-12-17T13:00:00.000Z' },
    ];
    const mergedRemoteWins = mergeOutboxOrdersWithList(newerRemote, new Set());
    assert.equal(mergedRemoteWins[0].totalAmount, 1500);
    assert.equal(getPendingOutboxEntries().length, 0);
  });

  it('prunes pending local outbox orders whose ID or orderNumber is in deletedKeys', () => {
    enqueueOutboxSet('pedidos', 'ped_ghost_1', {
      id: 'ped_ghost_1',
      orderNumber: '1099',
      totalAmount: 300,
      updatedAt: '2026-12-17T12:00:00.000Z',
    });
    const merged = mergeOutboxOrdersWithList([], new Set(['1099']));
    assert.equal(merged.length, 0);
    assert.equal(getPendingOutboxEntries().length, 0);
  });
});
