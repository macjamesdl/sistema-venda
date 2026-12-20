import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  Firestore,
} from 'firebase/firestore';
import {
  db,
  sanitizeFirestoreData,
  isFirestoreQuotaError,
  isFirestoreWritesPausedForQuota,
  markFirestoreQuotaExhausted,
  clearFirestoreQuotaPaused,
  createFirestoreQuotaAbortWaiter,
} from './firebase';
import type { Order } from '../types';

export const FIRESTORE_WRITE_TIMEOUT_MS = 5000;

export interface BatchOp {
  type: 'set' | 'update' | 'delete';
  ref: any;
  data?: any;
  options?: any;
}

export const safeCommitBatch = async (ops: BatchOp[]): Promise<boolean> => {
  if (ops.length === 0) return true;
  if (isFirestoreWritesPausedForQuota()) return false;

  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    if (isFirestoreWritesPausedForQuota()) return false;
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((op) => {
      if (op.type === 'set') {
        const sanitized = sanitizeFirestoreData(op.data);
        if (op.options) {
          batch.set(op.ref, sanitized, op.options);
        } else {
          batch.set(op.ref, sanitized);
        }
      } else if (op.type === 'update') {
        batch.update(op.ref, sanitizeFirestoreData(op.data));
      } else if (op.type === 'delete') {
        batch.delete(op.ref);
      }
    });

    let timer: ReturnType<typeof setTimeout> | undefined;
    let completed = false;
    let raceSettled = false;
    const quotaAbort = createFirestoreQuotaAbortWaiter();
    try {
      const commitPromise = batch.commit().then(
        () => {
          completed = true;
          clearFirestoreQuotaPaused();
        },
        (err) => {
          if (isFirestoreQuotaError(err)) {
            markFirestoreQuotaExhausted();
            return;
          }
          if (!raceSettled) {
            throw err;
          }
          console.warn('Firestore background batch rejected after timeout:', err);
        }
      );
      await Promise.race([
        commitPromise,
        quotaAbort.promise,
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, FIRESTORE_WRITE_TIMEOUT_MS);
        }),
      ]);
      if (!completed) return false;
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
        return false;
      }
      throw err;
    } finally {
      raceSettled = true;
      quotaAbort.cancel();
      if (timer) clearTimeout(timer);
    }
  }
  return true;
};

export const safeSetDoc = async (docRef: any, data: any, options?: any): Promise<boolean> => {
  if (isFirestoreWritesPausedForQuota()) return false;
  const sanitized = sanitizeFirestoreData(data);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let completed = false;
  let raceSettled = false;
  const quotaAbort = createFirestoreQuotaAbortWaiter();
  try {
    const writePromise = (options
      ? setDoc(docRef, sanitized, options)
      : setDoc(docRef, sanitized)
    ).then(
      () => {
        completed = true;
        clearFirestoreQuotaPaused();
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
          return;
        }
        if (!raceSettled) {
          throw err;
        }
        console.warn('Firestore background write rejected after timeout:', err);
      }
    );
    await Promise.race([
      writePromise,
      quotaAbort.promise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, FIRESTORE_WRITE_TIMEOUT_MS);
      }),
    ]);
    return completed;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExhausted();
      return false;
    }
    throw err;
  } finally {
    raceSettled = true;
    quotaAbort.cancel();
    if (timer) clearTimeout(timer);
  }
};

export const safeUpdateDoc = async (docRef: any, patch: any): Promise<boolean> => {
  if (isFirestoreWritesPausedForQuota()) return false;
  const sanitized = sanitizeFirestoreData(patch);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let completed = false;
  let raceSettled = false;
  const quotaAbort = createFirestoreQuotaAbortWaiter();
  try {
    const updatePromise = updateDoc(docRef, sanitized).then(
      () => {
        completed = true;
        clearFirestoreQuotaPaused();
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
          return;
        }
        if (!raceSettled) {
          throw err;
        }
        console.warn('Firestore background update rejected after timeout:', err);
      }
    );
    await Promise.race([
      updatePromise,
      quotaAbort.promise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, FIRESTORE_WRITE_TIMEOUT_MS);
      }),
    ]);
    return completed;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExhausted();
      return false;
    }
    throw err;
  } finally {
    raceSettled = true;
    quotaAbort.cancel();
    if (timer) clearTimeout(timer);
  }
};

export const safeDeleteDoc = async (docRef: any): Promise<boolean> => {
  if (isFirestoreWritesPausedForQuota()) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let completed = false;
  let raceSettled = false;
  const quotaAbort = createFirestoreQuotaAbortWaiter();
  try {
    const deletePromise = deleteDoc(docRef).then(
      () => {
        completed = true;
        clearFirestoreQuotaPaused();
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
          return;
        }
        if (!raceSettled) {
          throw err;
        }
        console.warn('Firestore background delete rejected after timeout:', err);
      }
    );
    await Promise.race([
      deletePromise,
      quotaAbort.promise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, FIRESTORE_WRITE_TIMEOUT_MS);
      }),
    ]);
    return completed;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExhausted();
      return false;
    }
    throw err;
  } finally {
    raceSettled = true;
    quotaAbort.cancel();
    if (timer) clearTimeout(timer);
  }
};

// ============================================================
// UNIFIED PERSISTENT OUTBOX QUEUE (OFFLINE / RETRY SYNC)
// ============================================================

export type OutboxCollectionName =
  | 'fornecedores'
  | 'clientes'
  | 'produtos'
  | 'pedidos'
  | 'pagamentos'
  | 'movimentacoes_financeiras'
  | 'workspace_meta';

export interface OutboxEntry {
  key: string;
  collectionName: OutboxCollectionName;
  docId: string;
  operation: 'set' | 'delete';
  data?: Record<string, any>;
  merge?: boolean;
  updatedAt: string;
  attempts: number;
  lastError?: string;
}

const OUTBOX_STORAGE_KEY = 'meu_controle_vendas_outbox_v1';
const LEGACY_PENDING_ORDERS_STORAGE_KEY = 'meu_controle_vendas_pending_orders_v1';

const outboxCountListeners = new Set<(count: number) => void>();
let legacyOutboxMigrated = false;

export const makeOutboxKey = (collectionName: OutboxCollectionName, docId: string): string =>
  `${collectionName}:${docId}`;

function notifyOutboxListeners(map: Record<string, OutboxEntry>): void {
  const count = Object.keys(map).length;
  outboxCountListeners.forEach((cb) => {
    try {
      cb(count);
    } catch {
      // ignore listener error
    }
  });
}

function saveOutboxMap(map: Record<string, OutboxEntry>): void {
  try {
    const keys = Object.keys(map);
    if (keys.length === 0) {
      localStorage.removeItem(OUTBOX_STORAGE_KEY);
    } else {
      localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(map));
    }
  } catch (err) {
    console.warn('Falha ao persistir fila de sincronização (outbox):', err);
  }
  notifyOutboxListeners(map);
}

export function loadOutboxMap(): Record<string, OutboxEntry> {
  let map: Record<string, OutboxEntry> = {};
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        map = parsed as Record<string, OutboxEntry>;
      }
    }
  } catch {
    map = {};
  }

  // Migração única da fila antiga isolada de pedidos pendentes -> outbox unificada
  if (!legacyOutboxMigrated) {
    legacyOutboxMigrated = true;
    try {
      const legacyRaw = localStorage.getItem(LEGACY_PENDING_ORDERS_STORAGE_KEY);
      if (legacyRaw) {
        const legacyMap = JSON.parse(legacyRaw) as Record<string, Order>;
        if (legacyMap && typeof legacyMap === 'object') {
          let changed = false;
          for (const [orderId, orderData] of Object.entries(legacyMap)) {
            if (!orderId || !orderData) continue;
            const key = makeOutboxKey('pedidos', orderId);
            const existing = map[key];
            const legacyTs = orderData.updatedAt || orderData.createdAt || new Date().toISOString();
            if (!existing || legacyTs > existing.updatedAt) {
              map[key] = {
                key,
                collectionName: 'pedidos',
                docId: orderId,
                operation: 'set',
                data: orderData as Record<string, any>,
                merge: true,
                updatedAt: legacyTs,
                attempts: 0,
              };
              changed = true;
            }
          }
          if (changed) {
            saveOutboxMap(map);
          }
        }
        localStorage.removeItem(LEGACY_PENDING_ORDERS_STORAGE_KEY);
      }
    } catch {
      // ignore migration errors
    }
  }

  return map;
}

export function getOutboxCount(): number {
  return Object.keys(loadOutboxMap()).length;
}

export function subscribeOutboxCount(listener: (count: number) => void): () => void {
  outboxCountListeners.add(listener);
  return () => {
    outboxCountListeners.delete(listener);
  };
}

export function enqueueOutboxSet(
  collectionName: OutboxCollectionName,
  docId: string,
  data: Record<string, any>,
  merge = true
): void {
  if (!docId) return;
  const map = loadOutboxMap();
  const key = makeOutboxKey(collectionName, docId);
  map[key] = {
    key,
    collectionName,
    docId,
    operation: 'set',
    data: sanitizeFirestoreData(data),
    merge,
    updatedAt: String(data?.updatedAt || new Date().toISOString()),
    attempts: map[key]?.attempts || 0,
  };
  saveOutboxMap(map);
}

export function enqueueOutboxDelete(collectionName: OutboxCollectionName, docId: string): void {
  if (!docId) return;
  const map = loadOutboxMap();
  const key = makeOutboxKey(collectionName, docId);
  map[key] = {
    key,
    collectionName,
    docId,
    operation: 'delete',
    updatedAt: new Date().toISOString(),
    attempts: map[key]?.attempts || 0,
  };
  saveOutboxMap(map);
}

export function dequeueOutboxKey(collectionName: OutboxCollectionName, docId: string): void {
  dequeueOutboxKeys([makeOutboxKey(collectionName, docId)]);
}

export function dequeueOutboxKeys(keys: string[]): void {
  if (keys.length === 0) return;
  const map = loadOutboxMap();
  let changed = false;
  for (const key of keys) {
    if (map[key]) {
      delete map[key];
      changed = true;
    }
  }
  if (changed) {
    saveOutboxMap(map);
  }
}

export function getPendingOutboxEntries(): OutboxEntry[] {
  const map = loadOutboxMap();
  return Object.values(map).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function getPendingOutboxOrderIds(): Set<string> {
  const map = loadOutboxMap();
  const ids = new Set<string>();
  for (const entry of Object.values(map)) {
    if (entry.collectionName === 'pedidos' && entry.operation === 'set') {
      ids.add(entry.docId);
    }
  }
  return ids;
}

export function discardOutboxEntry(key: string): void {
  if (!key) return;
  dequeueOutboxKeys([key]);
}

export function clearAllOutboxEntries(): void {
  saveOutboxMap({});
}

export function mergeOutboxOrdersWithList(baseList: Order[], deletedKeys: Set<string>): Order[] {
  const map = loadOutboxMap();
  const pendingOrderEntries = Object.values(map).filter((e) => e.collectionName === 'pedidos');
  if (pendingOrderEntries.length === 0) return baseList;

  const entryById = new Map<string, OutboxEntry>();
  pendingOrderEntries.forEach((e) => entryById.set(e.docId, e));

  const keysToDequeue: string[] = [];
  const mergedMap = new Map<string, Order>();

  for (const o of baseList) {
    const entry = entryById.get(o.id);
    if (!entry) {
      mergedMap.set(o.id, o);
      continue;
    }

    if (entry.operation === 'delete') {
      // Exclusão pendente na outbox continua ocultando item até sincronizar
      continue;
    }

    const pendingOrder = entry.data as Order | undefined;
    if (!pendingOrder) {
      mergedMap.set(o.id, o);
      continue;
    }

    const pendingTs = pendingOrder.updatedAt || pendingOrder.createdAt || entry.updatedAt || '';
    const remoteTs = o.updatedAt || o.createdAt || '';
    if (pendingTs >= remoteTs) {
      mergedMap.set(o.id, pendingOrder);
    } else {
      keysToDequeue.push(entry.key);
      mergedMap.set(o.id, o);
    }
  }

  for (const entry of pendingOrderEntries) {
    if (entry.operation === 'delete') continue;
    const pendingOrder = entry.data as Order | undefined;
    if (!pendingOrder) continue;
    const num = (pendingOrder.orderNumber || '').toString().trim();
    if (deletedKeys.has(pendingOrder.id) || (num && deletedKeys.has(num))) {
      keysToDequeue.push(entry.key);
      continue;
    }
    if (!mergedMap.has(pendingOrder.id)) {
      mergedMap.set(pendingOrder.id, pendingOrder);
    }
  }

  if (keysToDequeue.length > 0) {
    dequeueOutboxKeys(keysToDequeue);
  }

  return Array.from(mergedMap.values());
}

let outboxFlushInFlight = false;

export async function flushOutboxToFirestore(firestoreDb: Firestore = db): Promise<number> {
  if (outboxFlushInFlight || isFirestoreWritesPausedForQuota()) return 0;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;

  const map = loadOutboxMap();
  const entries = Object.values(map).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  if (entries.length === 0) return 0;

  outboxFlushInFlight = true;
  let flushedCount = 0;

  try {
    const CHUNK = 50;
    for (let i = 0; i < entries.length; i += CHUNK) {
      if (isFirestoreWritesPausedForQuota()) break;
      const slice = entries.slice(i, i + CHUNK);
      const ops: BatchOp[] = slice.map((entry) => {
        const ref = doc(firestoreDb, entry.collectionName, entry.docId);
        if (entry.operation === 'delete') {
          return { type: 'delete', ref };
        }
        return {
          type: 'set',
          ref,
          data: entry.data || {},
          options: entry.merge === false ? undefined : { merge: true },
        };
      });

      let batchErrorMsg = '';
      let ok = false;
      try {
        ok = await safeCommitBatch(ops);
      } catch (batchErr: any) {
        batchErrorMsg = String(batchErr?.code || batchErr?.message || 'Erro ao enviar lote');
        ok = false;
      }

      if (ok) {
        dequeueOutboxKeys(slice.map((e) => e.key));
        flushedCount += slice.length;
      } else {
        // Fallback: try items individually so one invalid doc does not block valid pending items
        const succeededKeys: string[] = [];
        const failedErrors = new Map<string, string>();

        for (const entry of slice) {
          if (isFirestoreWritesPausedForQuota()) break;
          const ref = doc(firestoreDb, entry.collectionName, entry.docId);
          try {
            const singleOk =
              entry.operation === 'delete'
                ? await safeDeleteDoc(ref)
                : await safeSetDoc(
                    ref,
                    entry.data || {},
                    entry.merge === false ? undefined : { merge: true }
                  );
            if (singleOk) {
              succeededKeys.push(entry.key);
              flushedCount += 1;
            } else {
              failedErrors.set(
                entry.key,
                batchErrorMsg || 'Tempo limite ou cota pausada durante sincronização.'
              );
            }
          } catch (singleErr: any) {
            failedErrors.set(
              entry.key,
              String(singleErr?.code || singleErr?.message || 'Rejeitado pelo servidor').slice(0, 180)
            );
          }
        }

        if (succeededKeys.length > 0) {
          dequeueOutboxKeys(succeededKeys);
        }

        if (failedErrors.size > 0) {
          const latestMap = loadOutboxMap();
          let updatedAttempts = false;
          failedErrors.forEach((errMsg, key) => {
            if (latestMap[key]) {
              latestMap[key] = {
                ...latestMap[key],
                attempts: (latestMap[key].attempts || 0) + 1,
                lastError: errMsg,
              };
              updatedAttempts = true;
            }
          });
          if (updatedAttempts) {
            saveOutboxMap(latestMap);
          }
          break;
        }
      }
    }
  } catch (err) {
    console.warn('Aviso ao descarregar fila de sincronização pendente:', err);
  } finally {
    outboxFlushInFlight = false;
  }

  return flushedCount;
}
