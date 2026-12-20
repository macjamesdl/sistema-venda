import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  Client,
  Product,
  Order,
  OrderItem,
  PricingBasis,
  FinancialEntry,
  OrderStatus,
  StatusHistoryEntry,
  DashboardMetrics,
  ClientAddress,
  Fornecedor,
  ClientPaymentStatus,
  FinancialStatus,
  CommissionStatus,
  CommissionType,
  ReconciliationStatus,
  FinancialMovementType,
  FinancialMovement,
} from '../types';
import {
  db,
  handleFirestoreError,
  OperationType,
  sanitizeFirestoreData,
  isFirestoreQuotaError,
  isFirestoreWritesPausedForQuota,
  markFirestoreQuotaExhausted,
  clearFirestoreQuotaPaused,
  createFirestoreQuotaAbortWaiter,
} from '../lib/firebase';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  getDocs,
  getDoc,
  getDocsFromServer,
  getDocFromServer,
  deleteDoc,
  writeBatch,
  runTransaction,
  limit,
} from 'firebase/firestore';
import { syncPublicStorefrontCatalog } from '../lib/storefrontConfig';
import {
  SHARED_WORKSPACE_ID,
  SHARED_VITRINE_ID,
  WorkspaceMeta,
  normalizeEmail,
} from '../lib/workspace';
import {
  BatchOp,
  FIRESTORE_WRITE_TIMEOUT_MS,
  OutboxEntry,
  dequeueOutboxKey,
  dequeueOutboxKeys,
  discardOutboxEntry,
  enqueueOutboxDelete,
  enqueueOutboxSet,
  flushOutboxToFirestore,
  getOutboxCount,
  getPendingOutboxEntries,
  getPendingOutboxOrderIds,
  makeOutboxKey,
  mergeOutboxOrdersWithList,
  safeCommitBatch,
  safeDeleteDoc,
  safeSetDoc,
  safeUpdateDoc,
  subscribeOutboxCount,
} from '../lib/firestoreSync';
import {
  applyEtapa12OrderBackfill,
  auditAndDeduplicateOrders,
  buildLiberatedCommissionMovementsForOrders,
  getSeedClients,
  getSeedOrders,
  getSeedProducts,
  getSeedSuppliers,
  patchEtapa12CommissionMovements,
  syncProductsWithEtapa12Catalog,
} from '../lib/legacyCatalogSync';
import { cleanDigits, formatCurrency } from '../lib/formatters';
import {
  ensureRequiredSuppliers,
  applyProductSupplierTransfers,
} from '../lib/supplierTransfers';
import {
  WHATSAPP_RECONCILIATION_PATCHES,
  LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS,
  buildWhatsAppCommissionMovements,
} from '../data/whatsappPaymentReconciliation';
import { CATALOG_PRODUCTS } from '../data/catalogProducts';
import { deleteMediaByUrl } from '../lib/mediaStorage';
import { loadLocalStorefrontConfig } from '../lib/storefrontConfig';
import {
  OrderConflictError,
  checkOrderVersionConflict,
  getOrderVersion,
} from '../lib/orderConcurrency';
import {
  EXCURSION_OPERATIONAL_FEE,
  EXCURSION_OPERATIONAL_FEE_CATEGORY,
  EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
  isExcursionDeliveryLocation,
} from '../lib/customerDelivery';
import { resolveOrderClientDebt } from '../lib/clientDebts';

export const getOrderStatusLabel = (status: any): string => {
  switch (status) {
    case 'draft':
      return 'Rascunho';
    case 'registrado':
      return 'Registrado';
    case 'enviado_ao_fornecedor':
    case 'sent_to_supplier':
      return 'Enviado ao Fornecedor';
    case 'confirmado':
    case 'confirmed':
      return 'Confirmado pelo Fornecedor';
    case 'em_transporte':
    case 'dispatched':
      return 'Em Transporte';
    case 'entregue':
    case 'delivered':
      return 'Entregue';
    case 'cancelado':
    case 'cancelled':
      return 'Cancelado';
    default:
      return String(status || 'Registrado');
  }
};

import {
  applyCatalogProductNameToOrder,
  calculateOrderReceivable,
  getCatalogCostForProduct,
  resolveOrderItemDisplayName,
  syncOrderItemsNamesFromCatalog,
} from '../lib/orderCalculations';

interface SalesContextType {
  suppliers: Fornecedor[];
  customers: Client[];
  products: Product[];
  orders: Order[];
  financialEntries: FinancialEntry[];
  financialMovements: FinancialMovement[];
  metrics: DashboardMetrics;
  loading: boolean;
  addSupplier: (supplier: Omit<Fornecedor, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateSupplier: (id: string, supplier: Partial<Fornecedor>) => Promise<void>;
  toggleSupplierStatus: (id: string) => Promise<void>;
  deleteSupplier: (id: string) => Promise<void>;
  addCustomer: (customer: Omit<Client, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateCustomer: (id: string, customer: Partial<Client>) => Promise<void>;
  toggleCustomerStatus: (id: string) => Promise<void>;
  deleteCustomer: (id: string) => Promise<void>;
  addProduct: (product: Omit<Product, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateProduct: (id: string, product: Partial<Product>) => Promise<void>;
  toggleProductStatus: (id: string) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  addOrder: (order: Omit<Order, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateOrder: (id: string, order: Partial<Order>) => Promise<void>;
  updateOrderStatus: (id: string, status: any, note?: string) => Promise<void>;
  duplicateOrder: (id: string) => Promise<string>;
  cancelOrder: (id: string, reason?: string) => Promise<void>;
  deleteOrder: (id: string) => Promise<void>;
  getNextOrderNumber: () => string;
  reserveNextOrderNumber: () => Promise<string>;
  addFinancialEntry: (entry: Omit<FinancialEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateFinancialEntry: (id: string, entry: Partial<FinancialEntry>) => Promise<void>;
  deleteFinancialEntry: (id: string) => Promise<void>;
  // Etapa 04 & 05.1: Gestão Financeira, Prestação de Contas e Cálculo Venda - Custo
  configureOrderCommission: (
    orderId: string,
    config: { type: CommissionType; rate?: number; fixedValue?: number; totalCost?: number; dueDate?: string }
  ) => Promise<void>;
  updateOrderCosts: (
    orderId: string,
    itemCosts?: { index: number; costPrice: number }[],
    orderTotalCost?: number
  ) => Promise<void>;
  fillOrderCostsFromCatalog: (orderId: string) => Promise<void>;
  recordCommissionPayment: (
    orderId: string,
    payment: { amount: number; date: string; method: string; notes?: string; proofUrl?: string; responsiblePerson?: string }
  ) => Promise<void>;
  recordClientPaymentToSupplier: (
    orderId: string,
    payment: {
      amount: number;
      date: string;
      status: ClientPaymentStatus;
      notes?: string;
      proofUrl?: string;
      responsiblePerson?: string;
      autoReleaseCommission?: boolean;
    }
  ) => Promise<void>;
  recordSupplierReconciliation: (
    orderId: string,
    recon: { invoicedAmount: number; divergenceReason?: string; status: ReconciliationStatus; date: string; notes?: string; responsiblePerson?: string }
  ) => Promise<void>;
  addExpense: (expense: {
    description: string;
    category: string;
    amount: number;
    date: string;
    notes?: string;
    paymentMethod?: string;
    proofUrl?: string;
    orderId?: string;
    orderNumber?: string;
    clientId?: string;
    clientName?: string;
  }) => Promise<string>;
  updateExpense: (
    movementId: string,
    expense: {
      description: string;
      category: string;
      amount: number;
      date: string;
      notes?: string;
      paymentMethod?: string;
      proofUrl?: string;
      orderId?: string;
      orderNumber?: string;
      clientId?: string;
      clientName?: string;
    }
  ) => Promise<void>;
  deleteFinancialMovement: (id: string) => Promise<void>;
  generateSupplierOrderText: (order: Order) => string;
  importBatchClients: (clients: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>[]) => Promise<number>;
  importBatchProducts: (products: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>[]) => Promise<number>;
  loadSampleDemoData: () => Promise<void>;
  clearAllDemoData: () => Promise<void>;
  syncWhatsAppReconciliationData: () => Promise<{
    updatedOrders: number;
    addedMovements: number;
    liberatedCommissionAmount: number;
    cleanedLegacyMovements: number;
    syncedToFirebase: boolean;
  }>;
  migrateWorkspaceData: (force?: boolean) => Promise<{ migratedCount: number; alreadyMigrated: boolean }>;
  exportWorkspaceBackupJson: () => string;
  historyScope: 'recent_90d' | 'all';
  historyCutoffDate: string;
  isWindowedHistoryActive: boolean;
  isLoadingFullHistory: boolean;
  loadFullHistory: () => Promise<void>;
  pendingSyncCount: number;
  pendingOutboxEntries: OutboxEntry[];
  pendingOutboxOrderIds: string[];
  flushOutbox: () => Promise<number>;
  discardLocalOutboxItem: (outboxKey: string) => void;
  inspectCloudOrders: () => Promise<{
    serverOrders: Order[];
    duplicateOrderNumbers: { orderNumber: string; orders: Order[] }[];
    hiddenByLocalStorageOnly: Order[];
    hiddenByWorkspaceMeta: Order[];
    localDeletedKeysOnly: string[];
    cloudDeletedKeys: string[];
    localOnlyOutboxOrders: OutboxEntry[];
  }>;
  deleteSpecificCloudOrderDoc: (orderId: string) => Promise<void>;
  unhideLocalDeletedOrderKey: (key: string) => Promise<void>;
  forceCleanCloudResync: () => Promise<number>;
}

const SalesContext = createContext<SalesContextType | undefined>(undefined);

const STORAGE_KEYS = {
  SUPPLIERS: 'meu_controle_vendas_suppliers_v3',
  CUSTOMERS: 'meu_controle_vendas_clients_v3',
  PRODUCTS: 'meu_controle_vendas_products_v3',
  ORDERS: 'meu_controle_vendas_orders_v3',
  FINANCIAL: 'meu_controle_vendas_financial_v3',
  MOVEMENTS: 'meu_controle_vendas_financial_movements_v1',
};

export const SalesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, profile, accessStatus, isAdmin } = useAuth();
  const currentUserId = user?.uid || profile?.uid || 'vendedor-principal';
  const [workspaceMeta, setWorkspaceMeta] = useState<WorkspaceMeta | null>(null);
  const workspaceMetaRef = React.useRef<WorkspaceMeta | null>(null);
  workspaceMetaRef.current = workspaceMeta;
  const persistTimersRef = React.useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const stripLargeInlineDataUrls = (value: unknown): unknown => {
    if (typeof value === 'string') {
      return value.startsWith('data:') && value.length > 2048 ? '' : value;
    }
    if (Array.isArray(value)) {
      return value.map(stripLargeInlineDataUrls);
    }
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        out[k] = stripLargeInlineDataUrls(v);
      }
      return out;
    }
    return value;
  };

  const safeLocalStorageSetJson = (key: string, data: unknown) => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      try {
        // Fallback seguro contra QuotaExceededError: preserva dados essenciais removendo Base64 > 2KB
        // (o IndexedDB persistentLocalCache do Firestore mantém os documentos completos offline)
        localStorage.setItem(key, JSON.stringify(stripLargeInlineDataUrls(data)));
      } catch (innerErr) {
        console.warn(`LocalStorage cache quota warning for ${key}:`, innerErr);
      }
    }
  };

  const schedulePersistState = (key: string, data: unknown) => {
    if (persistTimersRef.current[key]) {
      clearTimeout(persistTimersRef.current[key]);
    }
    persistTimersRef.current[key] = setTimeout(() => {
      delete persistTimersRef.current[key];
      safeLocalStorageSetJson(key, data);
    }, 250);
  };

  const getAuditMetadata = () => ({
    workspaceId: SHARED_WORKSPACE_ID,
    updatedByUid: user?.uid || currentUserId,
    updatedByEmail: normalizeEmail(user?.email || profile?.email || ''),
    updatedByName: profile?.displayName || user?.displayName || 'Usuário',
  });

  // State with automatic idempotent fallback to INITIAL dataset
  const getDeletedKeysFromStorage = (storageKey: string): Set<string> => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return new Set();
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
    } catch {
      return new Set();
    }
  };

  const addDeletedKeyToStorage = (storageKey: string, ...keysToAdd: (string | undefined)[]) => {
    const keys = getDeletedKeysFromStorage(storageKey);
    keysToAdd.forEach((k) => {
      if (k && String(k).trim()) keys.add(String(k).trim());
    });
    safeLocalStorageSetJson(storageKey, Array.from(keys));
  };

  const removeDeletedKeyFromStorage = (storageKey: string, ...keysToRemove: (string | undefined)[]) => {
    const keys = getDeletedKeysFromStorage(storageKey);
    let changed = false;
    keysToRemove.forEach((k) => {
      const cleaned = String(k || '').trim();
      if (cleaned && keys.delete(cleaned)) {
        changed = true;
      }
    });
    if (changed) {
      safeLocalStorageSetJson(storageKey, Array.from(keys));
    }
  };

  const DELETED_KEYS_STORAGE = {
    SUPPLIERS: 'meu_controle_vendas_deleted_suppliers_v1',
    CUSTOMERS: 'meu_controle_vendas_deleted_customers_v1',
    PRODUCTS: 'meu_controle_vendas_deleted_products_v1',
    ORDERS: 'meu_controle_vendas_deleted_orders_v1',
  };

  const getMergedDeletedSet = (
    storageKey: string,
    metaField: keyof Pick<
      WorkspaceMeta,
      'deletedSupplierIds' | 'deletedClientIds' | 'deletedProductIds' | 'deletedOrderKeys'
    >
  ): Set<string> => {
    const set = getDeletedKeysFromStorage(storageKey);
    const cloudList = workspaceMetaRef.current?.[metaField];
    if (Array.isArray(cloudList)) {
      cloudList.forEach((item) => {
        if (item && String(item).trim()) set.add(String(item).trim());
      });
    }
    return set;
  };

  const syncDeletedKeysToWorkspaceMeta = async (
    metaField: keyof Pick<
      WorkspaceMeta,
      'deletedSupplierIds' | 'deletedClientIds' | 'deletedProductIds' | 'deletedOrderKeys'
    >,
    ...keysToAdd: (string | undefined)[]
  ) => {
    const cleaned = keysToAdd.map((k) => String(k || '').trim()).filter(Boolean);
    if (cleaned.length === 0) return;

    const currentCloud = Array.isArray(workspaceMetaRef.current?.[metaField])
      ? workspaceMetaRef.current![metaField]!
      : [];
    const merged = Array.from(new Set([...currentCloud, ...cleaned]));

    const nextMeta: WorkspaceMeta = {
      id: SHARED_WORKSPACE_ID,
      workspaceId: SHARED_WORKSPACE_ID,
      ...(workspaceMetaRef.current || {}),
      [metaField]: merged,
      updatedAt: new Date().toISOString(),
    };
    workspaceMetaRef.current = nextMeta;
    setWorkspaceMeta(nextMeta);

    if (user && accessStatus === 'authorized' && !isFirestoreWritesPausedForQuota()) {
      await safeSetDoc(
        doc(db, 'workspace_meta', SHARED_WORKSPACE_ID),
        {
          workspaceId: SHARED_WORKSPACE_ID,
          [metaField]: merged,
          updatedAt: nextMeta.updatedAt,
        },
        { merge: true }
      ).catch(() => {});
    }
  };

  const getDeletedOrderKeys = (): Set<string> =>
    getMergedDeletedSet(DELETED_KEYS_STORAGE.ORDERS, 'deletedOrderKeys');

  const markOrderAsDeletedLocally = (orderId: string, orderNumber?: string) => {
    const num = String(orderNumber || '').trim();
    const isSeedOrderId = /^ped_10[0-5]\d$/.test(orderId);
    const hasSiblingSameNumber =
      Boolean(num) &&
      ordersRef.current.some(
        (o) => o.id !== orderId && String(o.orderNumber || '').trim() === num
      );
    const keysToMark =
      isSeedOrderId && !hasSiblingSameNumber && num ? [orderId, num] : [orderId];

    addDeletedKeyToStorage(DELETED_KEYS_STORAGE.ORDERS, ...keysToMark);
    void syncDeletedKeysToWorkspaceMeta('deletedOrderKeys', ...keysToMark);
  };

  const [suppliers, setSuppliers] = useState<Fornecedor[]>(() => {
    const deletedSupIds = getDeletedKeysFromStorage(DELETED_KEYS_STORAGE.SUPPLIERS);
    const saved = localStorage.getItem(STORAGE_KEYS.SUPPLIERS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed
            .filter((s: Fornecedor) => !deletedSupIds.has(s.id))
            .map((s: Fornecedor) => {
              const hasLegacyName = !s.name || /global\s*imports/i.test(s.name);
              const hasHewerton = /hewerton/i.test(s.contactName || '');
              const hasLegacyEmail = /globalimportsbrasil/i.test(s.email || '');
              const hasLegacyNotes = /hewerton|global\s*imports/i.test(s.notes || '');
              if (!hasLegacyName && !hasHewerton && !hasLegacyEmail && !hasLegacyNotes) return s;
              return {
                ...s,
                name: hasLegacyName ? 'Importador' : s.name,
                contactName: hasHewerton ? '' : s.contactName,
                email: hasLegacyEmail ? '' : s.email,
                notes: hasLegacyNotes
                  ? 'Empresa importadora/fornecedora parceira responsável pelo faturamento e despacho dos pedidos.'
                  : s.notes,
              };
            });
          const ensured = ensureRequiredSuppliers(cleaned, currentUserId, deletedSupIds);
          localStorage.setItem(STORAGE_KEYS.SUPPLIERS, JSON.stringify(ensured.suppliers));
          return ensured.suppliers;
        }
      } catch (e) {}
    }
    const seeded = getSeedSuppliers(currentUserId).filter((s) => !deletedSupIds.has(s.id));
    localStorage.setItem(STORAGE_KEYS.SUPPLIERS, JSON.stringify(seeded));
    return seeded;
  });

  const [customers, setCustomers] = useState<Client[]>(() => {
    const deletedCustIds = getDeletedKeysFromStorage(DELETED_KEYS_STORAGE.CUSTOMERS);
    const seeded = getSeedClients(currentUserId).filter((c) => !deletedCustIds.has(c.id));
    const saved = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const activeParsed = parsed.filter((c: Client) => !deletedCustIds.has(c.id));
          const existingIds = new Set(activeParsed.map((c: Client) => c.id));
          const missing = seeded.filter((sc) => !existingIds.has(sc.id));
          const combined = missing.length > 0 ? [...activeParsed, ...missing] : activeParsed;
          localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(combined));
          return combined;
        }
      } catch (e) {}
    }
    localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(seeded));
    return seeded;
  });

  const [products, setProducts] = useState<Product[]>(() => {
    const deletedProdIds = getDeletedKeysFromStorage(DELETED_KEYS_STORAGE.PRODUCTS);
    const seeded = getSeedProducts(currentUserId).filter((p) => !deletedProdIds.has(p.id));
    const saved = localStorage.getItem(STORAGE_KEYS.PRODUCTS);
    const etapa12SkuFlag = 'meu_controle_vendas_etapa12_sku_v1';
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const activeParsed = parsed.filter((p: Product) => !deletedProdIds.has(p.id));
          const forceBackfill = !localStorage.getItem(etapa12SkuFlag);
          const { products: synced } = syncProductsWithEtapa12Catalog(activeParsed, seeded, forceBackfill);
          const brandCleaned = synced
            .filter((p) => !deletedProdIds.has(p.id))
            .map((p) =>
              !p.supplierName || /global\s*imports/i.test(p.supplierName)
                ? { ...p, supplierName: 'Importador' }
                : p
            );
          const { products: transferred } = applyProductSupplierTransfers(brandCleaned, suppliers);
          localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(transferred));
          localStorage.setItem(etapa12SkuFlag, '1');
          return transferred;
        }
      } catch (e) {}
    }
    const { products: transferredSeed } = applyProductSupplierTransfers(seeded, suppliers);
    localStorage.setItem(STORAGE_KEYS.PRODUCTS, JSON.stringify(transferredSeed));
    localStorage.setItem(etapa12SkuFlag, '1');
    return transferredSeed;
  });

  const [orders, setOrders] = useState<Order[]>(() => {
    const seeded = getSeedOrders(currentUserId);
    const saved = localStorage.getItem(STORAGE_KEYS.ORDERS);
    const etapa12OrdersFlag = 'meu_controle_vendas_etapa12_orders_v1';
    const purgeCancelledLocalFlag = 'meu_controle_vendas_purge_cancelled_v1';
    const deletedKeys = getDeletedOrderKeys();
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          let working = parsed;
          if (!localStorage.getItem(purgeCancelledLocalFlag)) {
            working = working.filter(
              (o: Order) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled'
            );
            localStorage.setItem(purgeCancelledLocalFlag, '1');
          }
          if (!localStorage.getItem(etapa12OrdersFlag)) {
            working = applyEtapa12OrderBackfill(working).orders;
            localStorage.setItem(etapa12OrdersFlag, '1');
          }
          const { orders: audited } = auditAndDeduplicateOrders(working);
          const existingNums = new Set(audited.map((o: Order) => (o.orderNumber || '').toString().trim()));
          const missing = seeded.filter((so) => {
            const num = so.orderNumber.toString().trim();
            return !existingNums.has(num) && !deletedKeys.has(so.id) && !deletedKeys.has(num);
          });
          const baseCombined = missing.length > 0 ? [...audited, ...missing] : audited;
          const combined = mergeOutboxOrdersWithList(baseCombined, deletedKeys);
          combined.sort((a, b) => parseInt(a.orderNumber) - parseInt(b.orderNumber));
          localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(combined));
          return combined;
        }
      } catch (e) {}
    }
    const filteredSeeded = seeded.filter(
      (so) => !deletedKeys.has(so.id) && !deletedKeys.has(so.orderNumber.toString().trim())
    );
    const combinedSeeded = mergeOutboxOrdersWithList(filteredSeeded, deletedKeys);
    combinedSeeded.sort((a, b) => parseInt(a.orderNumber) - parseInt(b.orderNumber));
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(combinedSeeded));
    localStorage.setItem(etapa12OrdersFlag, '1');
    localStorage.setItem(purgeCancelledLocalFlag, '1');
    return combinedSeeded;
  });

  const [financialEntries, setFinancialEntries] = useState<FinancialEntry[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.FINANCIAL);
    return saved ? JSON.parse(saved) : [];
  });

  const [financialMovements, setFinancialMovements] = useState<FinancialMovement[]>(() => {
    const localSeedFlag = 'meu_controle_vendas_etapa11_comm_lib_local_v1';
    const etapa12MovFlag = 'meu_controle_vendas_etapa12_mov_v1';
    const legacySet = new Set(LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS);
    let initial: FinancialMovement[] = [];
    const saved = localStorage.getItem(STORAGE_KEYS.MOVEMENTS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) initial = parsed;
      } catch (e) {}
    }

    // Remover sempre liquidações de clientes que pertencem aos pedidos (Área A) e não às Despesas (Área D)
    // e atualizar branding Global Imports / Hewerton -> Importador
    const cleaned = initial
      .filter((m) => !legacySet.has(m.id) && m.type !== 'pagamento_cliente_fornecedor')
      .map((m) => {
        const supChanged = m.supplierName && /global\s*imports/i.test(m.supplierName);
        const respChanged = m.responsiblePerson && /hewerton/i.test(m.responsiblePerson);
        const notesChanged = m.notes && /global\s*imports/i.test(m.notes);
        if (!supChanged && !respChanged && !notesChanged) return m;
        return {
          ...m,
          ...(supChanged ? { supplierName: 'Importador' } : {}),
          ...(respChanged
            ? { responsiblePerson: m.responsiblePerson!.replace(/Hewerton(?:\s*Genu[ií]no)?/gi, 'Importador') }
            : {}),
          ...(notesChanged
            ? { notes: m.notes!.replace(/Global\s*Imports(?:\s*Brasil)?/gi, 'Importador') }
            : {}),
        };
      });
    const hadLegacy = cleaned.length !== initial.length;
    initial = cleaned;

    if (!localStorage.getItem(etapa12MovFlag)) {
      const patched = patchEtapa12CommissionMovements(initial);
      initial = patched.movements;
      if (patched.changedIds.length > 0) {
        localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(initial));
      }
      localStorage.setItem(etapa12MovFlag, '1');
    }

    if (!localStorage.getItem(localSeedFlag) || hadLegacy) {
      const missing = buildLiberatedCommissionMovementsForOrders(orders, initial, currentUserId, products);
      if (missing.length > 0 || hadLegacy) {
        initial = [...initial, ...missing];
        localStorage.setItem(STORAGE_KEYS.MOVEMENTS, JSON.stringify(initial));
      }
      localStorage.setItem(localSeedFlag, '1');
    }

    return initial;
  });

  const [loading, setLoading] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => getOutboxCount());
  const [pendingOutboxEntries, setPendingOutboxEntries] = useState<OutboxEntry[]>(() =>
    getPendingOutboxEntries()
  );
  const [pendingOutboxOrderIds, setPendingOutboxOrderIds] = useState<string[]>(() =>
    Array.from(getPendingOutboxOrderIds())
  );

  const suppliersRef = React.useRef<Fornecedor[]>(suppliers);
  suppliersRef.current = suppliers;
  const customersRef = React.useRef<Client[]>(customers);
  customersRef.current = customers;
  const productsRef = React.useRef<Product[]>(products);
  productsRef.current = products;
  const ordersRef = React.useRef<Order[]>(orders);
  ordersRef.current = orders;
  const movementsRef = React.useRef<FinancialMovement[]>(financialMovements);
  movementsRef.current = financialMovements;
  const entriesRef = React.useRef<FinancialEntry[]>(financialEntries);
  entriesRef.current = financialEntries;

  // Track document IDs actually present in Firestore so deleting local-only seed items never hits resource == null
  const firestoreSupplierIdsRef = React.useRef<Set<string> | null>(null);
  const firestoreClientIdsRef = React.useRef<Set<string> | null>(null);
  const firestoreProductIdsRef = React.useRef<Set<string> | null>(null);
  const firestoreOrderIdsRef = React.useRef<Set<string> | null>(null);
  const suppliersSyncedFromFsRef = React.useRef<boolean>(false);
  const productsSyncedFromFsRef = React.useRef<boolean>(false);
  const ordersSyncedFromFsRef = React.useRef<boolean>(false);
  const supplierTransferSyncInFlightRef = React.useRef<boolean>(false);
  const catalogNamesReconcileInFlightRef = React.useRef<boolean>(false);
  const catalogNamesReconciledSigRef = React.useRef<string>('');
  const syncedNewSeedProductIdsRef = React.useRef<Set<string>>(new Set());
  const intakeInFlightRef = React.useRef<Set<string>>(new Set());

  const historyCutoffDate = React.useMemo(
    () => new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    []
  );
  const [historyScope, setHistoryScope] = useState<'recent_90d' | 'all'>('recent_90d');
  const [forceUnindexedWindow, setForceUnindexedWindow] = useState<boolean>(false);
  const [isLoadingFullHistory, setIsLoadingFullHistory] = useState<boolean>(false);
  const fullHistoryResolversRef = React.useRef<(() => void)[]>([]);
  const isWindowedHistoryActive = Boolean(
    user && accessStatus === 'authorized' && historyScope === 'recent_90d' && !forceUnindexedWindow
  );

  const loadFullHistory = async (): Promise<void> => {
    if (historyScope === 'all' || forceUnindexedWindow) return;
    setIsLoadingFullHistory(true);
    setHistoryScope('all');
    await new Promise<void>((resolve) => {
      fullHistoryResolversRef.current.push(resolve);
      setTimeout(resolve, 4000);
    });
    setIsLoadingFullHistory(false);
  };

  const mergeServerOrderLocally = (orderId: string, serverData?: Partial<Order>) => {
    if (!serverData) return;
    const prevOrder = ordersRef.current.find((o) => o.id === orderId);
    const mergedOrder: Order = {
      ...(prevOrder || ({} as Order)),
      ...serverData,
      id: serverData.id || orderId,
    } as Order;
    const nextList = ordersRef.current.map((o) => (o.id === orderId ? mergedOrder : o));
    ordersRef.current = nextList;
    setOrders(nextList);
    schedulePersistState(STORAGE_KEYS.ORDERS, nextList);
    dequeueOutboxKey('pedidos', orderId);
  };

  const flushOutbox = async (): Promise<number> => {
    if (!user || accessStatus !== 'authorized') return 0;
    const count = await flushOutboxToFirestore(db);
    setPendingOutboxEntries(getPendingOutboxEntries());
    setPendingOutboxOrderIds(Array.from(getPendingOutboxOrderIds()));
    return count;
  };

  const forceCleanCloudResync = async (): Promise<number> => {
    if (!user || accessStatus !== 'authorized') {
      throw new Error('Conecte-se à equipe antes de ressincronizar com a nuvem.');
    }
    const [ordersSnap, metaSnap] = await Promise.all([
      getDocsFromServer(
        query(collection(db, 'pedidos'), where('workspaceId', '==', SHARED_WORKSPACE_ID))
      ),
      getDocFromServer(doc(db, 'workspace_meta', SHARED_WORKSPACE_ID)).catch(() => null),
    ]);

    if (metaSnap && metaSnap.exists()) {
      const freshMeta = metaSnap.data() as WorkspaceMeta;
      workspaceMetaRef.current = freshMeta;
      setWorkspaceMeta(freshMeta);
    }

    const serverIds = new Set(ordersSnap.docs.map((d) => d.id));
    firestoreOrderIdsRef.current = serverIds;

    const deletedKeys = getDeletedOrderKeys();
    const rawServerList = ordersSnap.docs.map((d) => {
      const data = d.data() as Order;
      return {
        ...data,
        id: data.id || d.id,
        userId: data.userId || user.uid,
        workspaceId: data.workspaceId || SHARED_WORKSPACE_ID,
      };
    });

    const filtered = rawServerList.filter((o) => {
      const num = (o.orderNumber || '').toString().trim();
      return !deletedKeys.has(o.id) && !(num && deletedKeys.has(num));
    });

    const { orders: audited } = auditAndDeduplicateOrders(filtered, productsRef.current);
    const merged = mergeOutboxOrdersWithList(audited, deletedKeys);
    merged.sort((a, b) => parseInt(a.orderNumber || '0', 10) - parseInt(b.orderNumber || '0', 10));

    ordersRef.current = merged;
    setOrders(merged);
    safeLocalStorageSetJson(STORAGE_KEYS.ORDERS, merged);
    setPendingOutboxEntries(getPendingOutboxEntries());
    setPendingOutboxOrderIds(Array.from(getPendingOutboxOrderIds()));
    return merged.length;
  };

  const discardLocalOutboxItem = (outboxKey: string) => {
    const targetEntry = getPendingOutboxEntries().find((e) => e.key === outboxKey);
    discardOutboxEntry(outboxKey);
    if (
      targetEntry &&
      targetEntry.collectionName === 'pedidos' &&
      targetEntry.operation === 'set'
    ) {
      const existsInCloud = Boolean(firestoreOrderIdsRef.current?.has(targetEntry.docId));
      if (!existsInCloud) {
        const nextList = ordersRef.current.filter((o) => o.id !== targetEntry.docId);
        ordersRef.current = nextList;
        setOrders(nextList);
        safeLocalStorageSetJson(STORAGE_KEYS.ORDERS, nextList);
      } else {
        void forceCleanCloudResync().catch(() => {});
      }
    }
    setPendingOutboxEntries(getPendingOutboxEntries());
    setPendingOutboxOrderIds(Array.from(getPendingOutboxOrderIds()));
  };

  const inspectCloudOrders = async () => {
    if (!user || accessStatus !== 'authorized') {
      throw new Error('Conecte-se à equipe para inspecionar os pedidos na nuvem.');
    }

    const [ordersSnap, metaSnap] = await Promise.all([
      getDocsFromServer(
        query(collection(db, 'pedidos'), where('workspaceId', '==', SHARED_WORKSPACE_ID))
      ),
      getDocFromServer(doc(db, 'workspace_meta', SHARED_WORKSPACE_ID)).catch(() => null),
    ]);

    const serverOrders: Order[] = ordersSnap.docs
      .map((d) => {
        const data = d.data() as Order;
        return {
          ...data,
          id: data.id || d.id,
          userId: data.userId || user.uid,
          workspaceId: data.workspaceId || SHARED_WORKSPACE_ID,
        };
      })
      .sort((a, b) => parseInt(b.orderNumber || '0', 10) - parseInt(a.orderNumber || '0', 10));

    const cloudMeta = metaSnap && metaSnap.exists() ? (metaSnap.data() as WorkspaceMeta) : workspaceMetaRef.current;
    const cloudDeletedSet = new Set(
      Array.isArray(cloudMeta?.deletedOrderKeys) ? cloudMeta!.deletedOrderKeys!.map(String) : []
    );
    const localDeletedSet = getDeletedKeysFromStorage(DELETED_KEYS_STORAGE.ORDERS);

    const byOrderNumber = new Map<string, Order[]>();
    for (const o of serverOrders) {
      const num = String(o.orderNumber || '').trim();
      if (!num) continue;
      const arr = byOrderNumber.get(num) || [];
      arr.push(o);
      byOrderNumber.set(num, arr);
    }

    const duplicateOrderNumbers = Array.from(byOrderNumber.entries())
      .filter(([, list]) => list.length > 1)
      .map(([orderNumber, list]) => ({ orderNumber, orders: list }));

    const hiddenByLocalStorageOnly = serverOrders.filter((o) => {
      const num = String(o.orderNumber || '').trim();
      const hiddenLocally = localDeletedSet.has(o.id) || (Boolean(num) && localDeletedSet.has(num));
      const hiddenInCloud = cloudDeletedSet.has(o.id) || (Boolean(num) && cloudDeletedSet.has(num));
      return hiddenLocally && !hiddenInCloud;
    });

    const hiddenByWorkspaceMeta = serverOrders.filter((o) => {
      const num = String(o.orderNumber || '').trim();
      return cloudDeletedSet.has(o.id) || (Boolean(num) && cloudDeletedSet.has(num));
    });

    const localDeletedKeysOnly = Array.from(localDeletedSet).filter((k) => !cloudDeletedSet.has(k));
    const localOnlyOutboxOrders = getPendingOutboxEntries().filter(
      (e) => e.collectionName === 'pedidos'
    );

    return {
      serverOrders,
      duplicateOrderNumbers,
      hiddenByLocalStorageOnly,
      hiddenByWorkspaceMeta,
      localDeletedKeysOnly,
      cloudDeletedKeys: Array.from(cloudDeletedSet),
      localOnlyOutboxOrders,
    };
  };

  const deleteSpecificCloudOrderDoc = async (orderId: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir documentos diretamente da nuvem.');
    }
    dequeueOutboxKey('pedidos', orderId);
    addDeletedKeyToStorage(DELETED_KEYS_STORAGE.ORDERS, orderId);
    await syncDeletedKeysToWorkspaceMeta('deletedOrderKeys', orderId);
    if (user && accessStatus === 'authorized') {
      await deleteDoc(doc(db, 'pedidos', orderId));
    }
    const nextList = ordersRef.current.filter((o) => o.id !== orderId);
    ordersRef.current = nextList;
    setOrders(nextList);
    safeLocalStorageSetJson(STORAGE_KEYS.ORDERS, nextList);
    firestoreOrderIdsRef.current?.delete(orderId);
  };

  const unhideLocalDeletedOrderKey = async (key: string): Promise<void> => {
    removeDeletedKeyFromStorage(DELETED_KEYS_STORAGE.ORDERS, key);
    if (user && accessStatus === 'authorized') {
      await forceCleanCloudResync();
    }
  };

  useEffect(() => {
    const syncOutboxState = (count: number) => {
      setPendingSyncCount(count);
      setPendingOutboxEntries(getPendingOutboxEntries());
      setPendingOutboxOrderIds(Array.from(getPendingOutboxOrderIds()));
    };
    const unsub = subscribeOutboxCount(syncOutboxState);
    syncOutboxState(getOutboxCount());
    return unsub;
  }, []);

  useEffect(() => {
    if (!user || accessStatus !== 'authorized') return;
    const handleOnline = () => {
      void flushOutboxToFirestore(db);
    };
    window.addEventListener('online', handleOnline);
    const interval = setInterval(() => {
      if (getOutboxCount() > 0 && !isFirestoreWritesPausedForQuota()) {
        void flushOutboxToFirestore(db);
      }
    }, 30000);
    return () => {
      window.removeEventListener('online', handleOnline);
      clearInterval(interval);
    };
  }, [user, accessStatus]);

  const syncSupplierTransfersToFirestore = async (
    uid: string,
    addedSups: Fornecedor[],
    movedProds: Product[]
  ) => {
    if ((addedSups.length === 0 && movedProds.length === 0) || isFirestoreWritesPausedForQuota()) {
      return;
    }
    if (supplierTransferSyncInFlightRef.current) return;
    supplierTransferSyncInFlightRef.current = true;
    try {
      const ops: BatchOp[] = [
        ...addedSups.map((sup) => ({
          type: 'set' as const,
          ref: doc(db, 'fornecedores', sup.id),
          data: {
            ...sup,
            userId: sup.userId && sup.userId !== 'vendedor-principal' ? sup.userId : uid,
            workspaceId: SHARED_WORKSPACE_ID,
          },
          options: { merge: true },
        })),
        ...movedProds.map((prod) => ({
          type: 'set' as const,
          ref: doc(db, 'produtos', prod.id),
          data: {
            ...prod,
            userId: prod.userId && prod.userId !== 'vendedor-principal' ? prod.userId : uid,
            workspaceId: SHARED_WORKSPACE_ID,
          },
          options: { merge: true },
        })),
      ];
      const ok = await safeCommitBatch(ops);
      if (ok) {
        addedSups.forEach((sup) => firestoreSupplierIdsRef.current?.add(sup.id));
        movedProds.forEach((prod) => firestoreProductIdsRef.current?.add(prod.id));
      }
    } catch (err) {
      console.warn('Falha ao sincronizar transferência de fornecedores:', err);
    } finally {
      supplierTransferSyncInFlightRef.current = false;
    }
  };

  const migrateWorkspaceData = async (
    force = false
  ): Promise<{ migratedCount: number; alreadyMigrated: boolean }> => {
    if (!user || accessStatus !== 'authorized' || isFirestoreWritesPausedForQuota()) {
      return { migratedCount: 0, alreadyMigrated: false };
    }

    const localMigratedKey = `meu_controle_vendas_ws_migrated_${SHARED_WORKSPACE_ID}_${user.uid}`;
    if (!force && localStorage.getItem(localMigratedKey) === '1') {
      return { migratedCount: 0, alreadyMigrated: true };
    }

    const metaRef = doc(db, 'workspace_meta', SHARED_WORKSPACE_ID);
    let existingMeta: WorkspaceMeta | null = workspaceMetaRef.current;

    try {
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists()) {
        existingMeta = metaSnap.data() as WorkspaceMeta;
        workspaceMetaRef.current = existingMeta;
        setWorkspaceMeta(existingMeta);
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
        return { migratedCount: 0, alreadyMigrated: false };
      }
    }

    const migratedUids = Array.isArray(existingMeta?.migratedOwnerUids)
      ? existingMeta!.migratedOwnerUids!
      : [];
    if (!force && migratedUids.includes(user.uid)) {
      try {
        localStorage.setItem(localMigratedKey, '1');
      } catch {
        // ignore storage flag failure
      }
      return { migratedCount: 0, alreadyMigrated: true };
    }

    const collectionsToMigrate = [
      'fornecedores',
      'clientes',
      'produtos',
      'pedidos',
      'pagamentos',
      'movimentacoes_financeiras',
    ];

    const pendingUpdates: { col: string; id: string }[] = [];
    for (const colName of collectionsToMigrate) {
      try {
        const snap = await getDocs(query(collection(db, colName), where('userId', '==', user.uid)));
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.workspaceId !== SHARED_WORKSPACE_ID) {
            pendingUpdates.push({ col: colName, id: d.id });
          }
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
          return { migratedCount: 0, alreadyMigrated: false };
        }
      }
    }

    let migratedCount = 0;
    const CHUNK_SIZE = 400;
    for (let i = 0; i < pendingUpdates.length; i += CHUNK_SIZE) {
      const chunk = pendingUpdates.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((item) => {
        batch.update(doc(db, item.col, item.id), {
          workspaceId: SHARED_WORKSPACE_ID,
        });
      });
      await batch.commit();
      migratedCount += chunk.length;
    }

    // Migrate legacy storefront doc (vitrine_publica/{uid}) into shared vitrine_principal if needed
    try {
      const sharedStoreRef = doc(db, 'vitrine_publica', SHARED_VITRINE_ID);
      const sharedStoreSnap = await getDoc(sharedStoreRef);
      if (!sharedStoreSnap.exists()) {
        const legacyStoreSnap = await getDoc(doc(db, 'vitrine_publica', user.uid));
        if (legacyStoreSnap.exists()) {
          const legacyData = legacyStoreSnap.data();
          const now = new Date().toISOString();
          await safeSetDoc(
            sharedStoreRef,
            {
              ...legacyData,
              userId: legacyData.userId || user.uid,
              workspaceId: SHARED_WORKSPACE_ID,
              updatedAt: now,
            },
            { merge: true }
          );
          await safeSetDoc(
            doc(db, 'configuracoes', `vitrine_${SHARED_WORKSPACE_ID}`),
            {
              ...legacyData,
              userId: legacyData.userId || user.uid,
              workspaceId: SHARED_WORKSPACE_ID,
              updatedAt: now,
            },
            { merge: true }
          );
          migratedCount += 1;
        }
      }
    } catch {
      // Ignore if legacy storefront does not exist
    }

    const now = new Date().toISOString();
    const nextMigratedUids = Array.from(new Set([...migratedUids, user.uid]));
    const nextMeta: WorkspaceMeta = {
      id: SHARED_WORKSPACE_ID,
      workspaceId: SHARED_WORKSPACE_ID,
      ...(existingMeta || {}),
      migratedOwnerUids: nextMigratedUids,
      ...(migratedCount > 0 ? { seededInitialData: true } : {}),
      updatedAt: now,
    };
    workspaceMetaRef.current = nextMeta;
    setWorkspaceMeta(nextMeta);
    await safeSetDoc(metaRef, nextMeta, { merge: true }).catch(() => {});
    try {
      localStorage.setItem(localMigratedKey, '1');
    } catch {
      // ignore storage flag failure
    }

    return { migratedCount, alreadyMigrated: false };
  };

  // Sync shared workspace metadata, partners, catalog, payments & storefront intake
  useEffect(() => {
    if (!user || accessStatus !== 'authorized') {
      firestoreSupplierIdsRef.current = null;
      firestoreClientIdsRef.current = null;
      firestoreProductIdsRef.current = null;
      firestoreOrderIdsRef.current = null;
      suppliersSyncedFromFsRef.current = false;
      productsSyncedFromFsRef.current = false;
      ordersSyncedFromFsRef.current = false;
      catalogNamesReconcileInFlightRef.current = false;
      catalogNamesReconciledSigRef.current = '';
      setHistoryScope('recent_90d');
      setForceUnindexedWindow(false);
      setIsLoadingFullHistory(false);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const unsubs: (() => void)[] = [];
    setLoading(true);
    const userId = user.uid;

    const bootstrapAndSubscribe = () => {
      // Não bloquear listeners com migração; o IndexedDB local entrega o cache imediatamente
      void migrateWorkspaceData(false).catch((err) => {
        console.warn('Aviso durante migração automática do espaço compartilhado:', err);
      });
      // Reenvia mutações pendentes na outbox assim que a sessão estiver autorizada
      void flushOutboxToFirestore(db).catch(() => {});
      if (cancelled) return;

      const metaDocRef = doc(db, 'workspace_meta', SHARED_WORKSPACE_ID);
      const unsubMeta = onSnapshot(
        metaDocRef,
        (snap) => {
          if (!snap.exists()) return;
          const meta = snap.data() as WorkspaceMeta;
          workspaceMetaRef.current = meta;
          setWorkspaceMeta(meta);

          // Apply cloud deletions immediately across connected teammates
          const deletedOrderSet = new Set(meta.deletedOrderKeys || []);
          if (deletedOrderSet.size > 0) {
            const filteredOrders = ordersRef.current.filter((o) => {
              const num = (o.orderNumber || '').toString().trim();
              return !deletedOrderSet.has(o.id) && !(num && deletedOrderSet.has(num));
            });
            if (filteredOrders.length !== ordersRef.current.length) {
              ordersRef.current = filteredOrders;
              setOrders(filteredOrders);
              schedulePersistState(STORAGE_KEYS.ORDERS, filteredOrders);
            }
          }
          const deletedProdSet = new Set(meta.deletedProductIds || []);
          if (deletedProdSet.size > 0) {
            const filteredProds = productsRef.current.filter((p) => !deletedProdSet.has(p.id));
            if (filteredProds.length !== productsRef.current.length) {
              productsRef.current = filteredProds;
              setProducts(filteredProds);
              schedulePersistState(STORAGE_KEYS.PRODUCTS, filteredProds);
            }
          }
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
          }
        }
      );
      unsubs.push(unsubMeta);

      const suppliersQuery = query(
        collection(db, 'fornecedores'),
        where('workspaceId', '==', SHARED_WORKSPACE_ID),
        limit(200)
      );
      const clientsQuery = query(
        collection(db, 'clientes'),
        where('workspaceId', '==', SHARED_WORKSPACE_ID),
        limit(1000)
      );
      const productsQuery = query(
        collection(db, 'produtos'),
        where('workspaceId', '==', SHARED_WORKSPACE_ID),
        limit(500)
      );
      const paymentsQuery = query(
        collection(db, 'pagamentos'),
        where('workspaceId', '==', SHARED_WORKSPACE_ID),
        limit(500)
      );

      const unsubSuppliers = onSnapshot(
        suppliersQuery,
        (snapshot) => {
          firestoreSupplierIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
          const deletedSupIds = getMergedDeletedSet(
            DELETED_KEYS_STORAGE.SUPPLIERS,
            'deletedSupplierIds'
          );
          if (!snapshot.empty) {
            const list = snapshot.docs.map((d) => d.data() as Fornecedor);
            const normalized = list
              .filter((s) => !deletedSupIds.has(s.id))
              .map((s) => {
                const hasLegacyName = !s.name || /global\s*imports/i.test(s.name);
                const hasHewerton = /hewerton/i.test(s.contactName || '');
                const hasLegacyEmail = /globalimportsbrasil/i.test(s.email || '');
                const hasLegacyNotes = /hewerton|global\s*imports/i.test(s.notes || '');
                if (!hasLegacyName && !hasHewerton && !hasLegacyEmail && !hasLegacyNotes) return s;
                return {
                  ...s,
                  name: hasLegacyName ? 'Importador' : s.name,
                  contactName: hasHewerton ? '' : s.contactName,
                  email: hasLegacyEmail ? '' : s.email,
                  notes: hasLegacyNotes
                    ? 'Empresa importadora/fornecedora parceira responsável pelo faturamento e despacho dos pedidos.'
                    : s.notes,
                };
              });
            const { suppliers: ensuredSups, addedSuppliers } = ensureRequiredSuppliers(
              normalized,
              userId,
              deletedSupIds
            );
            suppliersRef.current = ensuredSups;
            setSuppliers(ensuredSups);
            schedulePersistState(STORAGE_KEYS.SUPPLIERS, ensuredSups);

            suppliersSyncedFromFsRef.current = true;
            const {
              products: transferredProds,
              transferredProducts,
              changed: prodsChanged,
            } = applyProductSupplierTransfers(productsRef.current, ensuredSups);
            if (prodsChanged) {
              productsRef.current = transferredProds;
              setProducts(transferredProds);
              schedulePersistState(STORAGE_KEYS.PRODUCTS, transferredProds);
            }
            if (!snapshot.metadata.fromCache && (addedSuppliers.length > 0 || transferredProducts.length > 0)) {
              void syncSupplierTransfersToFirestore(userId, addedSuppliers, transferredProducts);
            }
          } else if (!snapshot.metadata.fromCache) {
            const initial = getSeedSuppliers(userId)
              .filter((s) => !deletedSupIds.has(s.id))
              .map((s) => ({ ...s, workspaceId: SHARED_WORKSPACE_ID }));
            suppliersRef.current = initial;
            setSuppliers(initial);
            schedulePersistState(STORAGE_KEYS.SUPPLIERS, initial);

            suppliersSyncedFromFsRef.current = true;
            const {
              products: transferredProds,
              transferredProducts,
              changed: prodsChanged,
            } = applyProductSupplierTransfers(productsRef.current, initial);
            if (prodsChanged) {
              productsRef.current = transferredProds;
              setProducts(transferredProds);
              schedulePersistState(STORAGE_KEYS.PRODUCTS, transferredProds);
            }
            if (!workspaceMetaRef.current?.seededInitialData && (initial.length > 0 || transferredProducts.length > 0)) {
              void syncSupplierTransfersToFirestore(userId, initial, transferredProducts);
            }
          }
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
            return;
          }
          handleFirestoreError(error, OperationType.GET, 'fornecedores');
        }
      );

      const unsubClients = onSnapshot(
        clientsQuery,
        (snapshot) => {
          firestoreClientIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
          const deletedCustIds = getMergedDeletedSet(
            DELETED_KEYS_STORAGE.CUSTOMERS,
            'deletedClientIds'
          );
          const seedList = getSeedClients(userId)
            .filter((sc) => !deletedCustIds.has(sc.id))
            .map((sc) => ({ ...sc, workspaceId: SHARED_WORKSPACE_ID }));
          if (!snapshot.empty) {
            const list = snapshot.docs.map((d) => d.data() as Client);
            const cleanList = list.filter(
              (c) =>
                !deletedCustIds.has(c.id) &&
                (c.id === 'cli_manuel_kiwi' ||
                  (!c.shortName?.toLowerCase().includes('manoel wiki') &&
                    !c.name?.toLowerCase().includes('manoel wiki')))
            );
            const existingIds = new Set(cleanList.map((c) => c.id));
            const missingSeed = workspaceMetaRef.current?.seededInitialData
              ? []
              : seedList.filter((sc) => !existingIds.has(sc.id));
            const mergedList = missingSeed.length > 0 ? [...cleanList, ...missingSeed] : cleanList;
            customersRef.current = mergedList;
            setCustomers(mergedList);
            schedulePersistState(STORAGE_KEYS.CUSTOMERS, mergedList);
          } else if (!snapshot.metadata.fromCache) {
            const initial = seedList;
            customersRef.current = initial;
            setCustomers(initial);
            schedulePersistState(STORAGE_KEYS.CUSTOMERS, initial);
          }
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
            return;
          }
          handleFirestoreError(error, OperationType.GET, 'clientes');
        }
      );

      const unsubProducts = onSnapshot(
        productsQuery,
        (snapshot) => {
          firestoreProductIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
          const deletedProdIds = getMergedDeletedSet(
            DELETED_KEYS_STORAGE.PRODUCTS,
            'deletedProductIds'
          );
          const seedList = getSeedProducts(userId)
            .filter((sp) => !deletedProdIds.has(sp.id))
            .map((sp) => ({ ...sp, workspaceId: SHARED_WORKSPACE_ID }));
          if (!snapshot.empty) {
            const list = snapshot.docs
              .map((d) => d.data() as Product)
              .filter((p) => !deletedProdIds.has(p.id));
            const skuFsFlag = `meu_controle_vendas_etapa12_sku_fs_v1_${SHARED_WORKSPACE_ID}`;
            const forceSkuBackfill = !localStorage.getItem(skuFsFlag);
            const { products: mergedList } = syncProductsWithEtapa12Catalog(list, seedList, forceSkuBackfill);

            const brandCleaned = mergedList
              .filter((p) => !deletedProdIds.has(p.id))
              .map((p) => {
                if (!p.supplierName || /global\s*imports/i.test(p.supplierName)) {
                  return { ...p, supplierName: 'Importador' };
                }
                return p;
              });

            const { products: transferredList, transferredProducts } = applyProductSupplierTransfers(
              brandCleaned,
              suppliersRef.current
            );

            if (forceSkuBackfill && !snapshot.metadata.fromCache) {
              localStorage.setItem(skuFsFlag, '1');
            }

            productsRef.current = transferredList;
            setProducts(transferredList);
            schedulePersistState(STORAGE_KEYS.PRODUCTS, transferredList);

            if (!snapshot.metadata.fromCache) {
              productsSyncedFromFsRef.current = true;
              if (ordersSyncedFromFsRef.current) {
                void reconcileCatalogNamesWithOrders(transferredList);
              }
            }

            const autoPersistSeedIds = new Set([
              'prd_bermuda_poliamida_ziper',
              'prd_camisa_poliamida_dryfit',
            ]);
            const newSeedProductsToPersist = transferredList.filter(
              (p) =>
                autoPersistSeedIds.has(p.id) &&
                !firestoreProductIdsRef.current?.has(p.id) &&
                !syncedNewSeedProductIdsRef.current.has(p.id)
            );
            const productsToSyncToFs = Array.from(
              new Map(
                [...transferredProducts, ...newSeedProductsToPersist].map((p) => [p.id, p])
              ).values()
            );
            if (!snapshot.metadata.fromCache && productsToSyncToFs.length > 0 && (suppliersSyncedFromFsRef.current || newSeedProductsToPersist.length > 0)) {
              newSeedProductsToPersist.forEach((p) => syncedNewSeedProductIdsRef.current.add(p.id));
              void syncSupplierTransfersToFirestore(userId, [], productsToSyncToFs);
            }
          } else if (!snapshot.metadata.fromCache) {
            const { products: initial } = applyProductSupplierTransfers(seedList, suppliersRef.current);
            productsRef.current = initial;
            setProducts(initial);
            schedulePersistState(STORAGE_KEYS.PRODUCTS, initial);
            productsSyncedFromFsRef.current = true;
          }
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
            return;
          }
          handleFirestoreError(error, OperationType.GET, 'produtos');
        }
      );

      const unsubPayments = onSnapshot(
        paymentsQuery,
        (snapshot) => {
          const list = snapshot.docs.map((d) => d.data() as FinancialEntry);
          setFinancialEntries(list);
          schedulePersistState(STORAGE_KEYS.FINANCIAL, list);
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
            return;
          }
          handleFirestoreError(error, OperationType.GET, 'pagamentos');
        }
      );

      const storefrontIntakeQuery = query(
        collection(db, 'pedidos_vitrine'),
        where('workspaceId', '==', SHARED_WORKSPACE_ID),
        limit(100)
      );

      const unsubStorefrontIntake = onSnapshot(
        storefrontIntakeQuery,
        (snapshot) => {
          if (snapshot.empty || snapshot.metadata.fromCache || isFirestoreWritesPausedForQuota()) {
            return;
          }
          const CLEANUP_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

          snapshot.docs.forEach((intakeDoc) => {
            const data = intakeDoc.data() as Record<string, any>;
            const submissionId = intakeDoc.id;

            // Limpeza automática de documentos já importados há mais de 7 dias (apenas admin, sem exigir índice composto)
            if (data?.status === 'importado') {
              if (!isAdmin || intakeInFlightRef.current.has(submissionId)) return;
              const refIso = String(data.importedAt || data.createdAt || '');
              const refMs = Date.parse(refIso);
              if (Number.isFinite(refMs) && Date.now() - refMs > CLEANUP_RETENTION_MS) {
                intakeInFlightRef.current.add(submissionId);
                void safeDeleteDoc(doc(db, 'pedidos_vitrine', submissionId)).finally(() => {
                  intakeInFlightRef.current.delete(submissionId);
                });
              }
              return;
            }

            if (data?.status !== 'pendente') return;
            if (intakeInFlightRef.current.has(submissionId)) return;

            const deterministicOrderId = `ped_vit_${submissionId}`;
            const alreadyImported = ordersRef.current.find(
              (o) => o.storefrontSubmissionId === submissionId || o.id === deterministicOrderId
            );
            if (alreadyImported) {
              intakeInFlightRef.current.add(submissionId);
              void safeUpdateDoc(doc(db, 'pedidos_vitrine', submissionId), {
                status: 'importado',
                importedOrderId: alreadyImported.id,
                importedOrderNumber: alreadyImported.orderNumber,
                importedAt: new Date().toISOString(),
              }).finally(() => {
                intakeInFlightRef.current.delete(submissionId);
              });
              return;
            }

            intakeInFlightRef.current.add(submissionId);
            void (async () => {
              try {
                const intakeRef = doc(db, 'pedidos_vitrine', submissionId);
                const metaRef = doc(db, 'workspace_meta', SHARED_WORKSPACE_ID);

                const txResult = await runTransaction(db, async (tx) => {
                  // 1. Todas as leituras da transação primeiro
                  const intakeSnap = await tx.get(intakeRef);
                  if (!intakeSnap.exists() || intakeSnap.data()?.status !== 'pendente') {
                    return { skipped: true as const };
                  }
                  const liveData = intakeSnap.data() as Record<string, any>;
                  const metaSnap = await tx.get(metaRef);

                  const clientName = String(liveData.clientName || 'Cliente Vitrine').trim().slice(0, 180);
                  const clientPhone = String(liveData.clientPhone || '').trim().slice(0, 30);
                  const clientCity = String(liveData.clientCity || '').trim().slice(0, 100);
                  const deliveryAddress = String(liveData.deliveryAddress || '').trim().slice(0, 200);
                  const cleanPhone = cleanDigits(clientPhone);

                  const existingCustomer =
                    cleanPhone.length >= 8
                      ? customersRef.current.find((c) => {
                          const cPhone = cleanDigits(c.phone || '');
                          const cWa = cleanDigits(c.whatsapp || '');
                          return cPhone === cleanPhone || cWa === cleanPhone;
                        })
                      : undefined;

                  const deterministicClientId = `cli_vit_${submissionId}`;
                  const clientRef = existingCustomer ? null : doc(db, 'clientes', deterministicClientId);
                  const clientSnap = clientRef ? await tx.get(clientRef) : null;

                  // 2. Cálculos e montagem determinística do pedido/cliente
                  const nowIso = new Date().toISOString();
                  const serverLast = metaSnap.exists()
                    ? Number(metaSnap.data()?.lastOrderNumber || 1000)
                    : 1000;
                  const nextNum = Math.max(1000, serverLast, computeLocalMaxOrderNumber()) + 1;
                  const orderNumber = String(nextNum);

                  const rawItems: OrderItem[] = Array.isArray(liveData.items) ? liveData.items : [];
                  const activeCatalogById = new Map<string, Partial<Product>>();
                  CATALOG_PRODUCTS.forEach((cp) => activeCatalogById.set(cp.id, cp));
                  productsRef.current.forEach((rp) => activeCatalogById.set(rp.id, rp));

                  let recalculatedTotal = 0;
                  let recalculatedPieces = 0;
                  let recalculatedDozens = 0;

                  const items: OrderItem[] = rawItems.map((it) => {
                    const catalogProd = it?.productId ? activeCatalogById.get(it.productId) : undefined;
                    const unit = it?.unit || (catalogProd?.salesUnit as any) || 'duzia';
                    const qty = Math.max(1, Number(it?.quantity || 1));

                    let unitPrice = Number(it?.unitPrice || 0);
                    let packQty = Number(it?.packQuantity || (unit === 'unidade' ? 1 : unit === 'dezena' ? 10 : 12));
                    let pricingBasis: PricingBasis =
                      it?.pricingBasis || (unit === 'unidade' ? 'piece' : unit === 'dezena' ? 'ten' : 'dozen');

                    if (catalogProd) {
                      const baseProdPrice =
                        catalogProd.isPromotion && Number(catalogProd.promoPrice) > 0
                          ? Number(catalogProd.promoPrice)
                          : Number(catalogProd.lojistaPrice ?? catalogProd.salePrice ?? 0);
                      const prodPack =
                        catalogProd.salesUnit === 'duzia'
                          ? Number(catalogProd.packQuantity || 12)
                          : catalogProd.salesUnit === 'dezena'
                          ? Number(catalogProd.packQuantity || 10)
                          : catalogProd.salesUnit === 'unidade'
                          ? 1
                          : Number(catalogProd.packQuantity || 12);
                      const perPiece = prodPack > 0 ? baseProdPrice / prodPack : baseProdPrice;

                      if (unit === 'unidade') {
                        unitPrice = Number(perPiece.toFixed(2));
                        packQty = 1;
                        pricingBasis = 'piece';
                      } else if (unit === 'dezena') {
                        unitPrice = Number((perPiece * 10).toFixed(2));
                        packQty = 10;
                        pricingBasis = 'ten';
                      } else {
                        unitPrice = Number((perPiece * 12).toFixed(2));
                        packQty = 12;
                        pricingBasis = 'dozen';
                      }
                    }

                    const totalPiecesItem = Math.round(qty * packQty);
                    const subtotal = Number((qty * unitPrice).toFixed(2));
                    const pricePerPiece = packQty > 0 ? Number((unitPrice / packQty).toFixed(2)) : unitPrice;
                    const pricePerDozen = Number((pricePerPiece * 12).toFixed(2));

                    recalculatedTotal = Number((recalculatedTotal + subtotal).toFixed(2));
                    recalculatedPieces += totalPiecesItem;
                    if (unit === 'duzia') recalculatedDozens += qty;

                    return {
                      ...it,
                      code: catalogProd?.code || it.code || '',
                      name: catalogProd?.name || it.name || 'Produto',
                      unit,
                      packQuantity: packQty,
                      quantity: qty,
                      totalPieces: totalPiecesItem,
                      pricingBasis,
                      pricePerPiece,
                      pricePerDozen,
                      unitPrice,
                      subtotal,
                      priceTier: 'lojista',
                    };
                  });

                  const totalAmount =
                    recalculatedTotal > 0 ? recalculatedTotal : Number(liveData.totalAmount || 0);
                  const audit = getAuditMetadata();

                  let createdClient: Client | null = null;
                  const resolvedClientId = existingCustomer ? existingCustomer.id : deterministicClientId;
                  const resolvedClientName = existingCustomer ? existingCustomer.name : clientName;
                  const resolvedClientShortName = (
                    existingCustomer?.shortName ||
                    existingCustomer?.name ||
                    clientName
                  ).slice(0, 120);

                  const isExcursionDelivery = isExcursionDeliveryLocation(deliveryAddress);
                  const detectedVehicleType = /van/i.test(deliveryAddress) ? 'van' : 'onibus';
                  const detectedVehicleLabel = detectedVehicleType === 'van' ? 'Van' : 'Ônibus';

                  if (!existingCustomer && clientRef && clientSnap && !clientSnap.exists()) {
                    createdClient = {
                      id: deterministicClientId,
                      userId,
                      ...audit,
                      name: clientName || 'Cliente Vitrine',
                      shortName: clientName.slice(0, 120) || 'Cliente Vitrine',
                      phone: clientPhone,
                      whatsapp: clientPhone,
                      city: clientCity,
                      state: '',
                      address: deliveryAddress,
                      deliveryLocation: deliveryAddress,
                      ...(isExcursionDelivery
                        ? {
                            addresses: [
                              {
                                id: `addr_${deterministicClientId}`,
                                deliveryType: 'excursao' as const,
                                label: `Excursão (${detectedVehicleLabel})`,
                                excursionVehicleType: detectedVehicleType,
                                excursionName: deliveryAddress.slice(0, 180),
                                street: deliveryAddress.slice(0, 180),
                                number: detectedVehicleLabel,
                                city: clientCity,
                                state: '',
                                isDefault: true,
                              },
                            ],
                          }
                        : {}),
                      status: 'active',
                      notes: 'Cliente cadastrado automaticamente via Site de Vendas.',
                      createdAt: nowIso,
                      updatedAt: nowIso,
                    };
                  }

                  const orderDateIso = String(liveData.createdAt || nowIso).slice(0, 10);
                  const importedOrder: Order = {
                    id: deterministicOrderId,
                    userId,
                    ...audit,
                    source: 'vitrine',
                    storefrontSubmissionId: submissionId,
                    orderNumber,
                    orderDate: orderDateIso,
                    clientId: resolvedClientId,
                    clientShortName: resolvedClientShortName,
                    clientName: resolvedClientName.slice(0, 180),
                    clientPhone,
                    clientCity,
                    representativeCompany: 'Seu Fornecedor',
                    supplierName: 'Importador',
                    deliveryAddress: deliveryAddress.slice(0, 300),
                    deliveryAddressText: `${deliveryAddress} - ${clientCity}`.slice(0, 300),
                    items,
                    itemsCount: items.length,
                    totalDozens: recalculatedDozens || Number(liveData.totalDozens || 0),
                    totalPieces: recalculatedPieces || Number(liveData.totalPieces || 0),
                    subtotalAmount: totalAmount,
                    totalAmount,
                    ...(isExcursionDelivery
                      ? {
                          operationalCost: EXCURSION_OPERATIONAL_FEE,
                          operationalCostCategory: EXCURSION_OPERATIONAL_FEE_CATEGORY,
                          operationalCostNotes: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
                        }
                      : {}),
                    priceTier: 'lojista',
                    orderStatus: 'registrado',
                    status: 'draft',
                    financialStatus: 'a_conferir',
                    clientPaymentStatus: 'a_conferir',
                    commissionType: 'margin',
                    commissionStatus: 'nao_configurada',
                    reconciliationStatus: 'pendente',
                    paymentTerms: String(liveData.paymentTerms || 'A combinar com fornecedor').slice(0, 120),
                    notes: String(liveData.notes || 'Pedido realizado pelo cliente no Site de Vendas.').slice(0, 2000),
                    statusHistory: [
                      {
                        status: 'registrado',
                        label: 'Registrado',
                        timestamp: nowIso,
                        notes: 'Pedido importado automaticamente do Site de Vendas.',
                        userName: profile?.displayName || user.displayName || 'Site de Vendas',
                      },
                    ],
                    version: 1,
                    createdAt: nowIso,
                    updatedAt: nowIso,
                  };

                  // 3. Escritas atômicas dentro da transação
                  if (createdClient && clientRef) {
                    tx.set(clientRef, sanitizeFirestoreData(createdClient));
                  }
                  tx.set(doc(db, 'pedidos', deterministicOrderId), sanitizeFirestoreData(importedOrder));
                  if (isExcursionDelivery) {
                    const excursionMovementId = `mov_exc_${deterministicOrderId}`;
                    const excursionEntryId = `pay_exc_${deterministicOrderId}`;
                    const excursionMovement: FinancialMovement = {
                      id: excursionMovementId,
                      userId,
                      ...audit,
                      type: 'despesa_operacional',
                      category: EXCURSION_OPERATIONAL_FEE_CATEGORY,
                      description: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
                      amount: EXCURSION_OPERATIONAL_FEE,
                      date: orderDateIso,
                      paymentMethod: 'Dinheiro/PIX',
                      responsiblePerson: profile?.displayName || user.displayName || 'Site de Vendas',
                      notes: `Cobrança operacional automática para entrega em excursão — Pedido #${orderNumber}`,
                      orderId: deterministicOrderId,
                      orderNumber,
                      clientId: resolvedClientId,
                      clientName: resolvedClientName.slice(0, 180),
                      createdAt: nowIso,
                    };
                    const excursionEntry: FinancialEntry = {
                      id: excursionEntryId,
                      userId,
                      ...audit,
                      type: 'expense',
                      category: EXCURSION_OPERATIONAL_FEE_CATEGORY,
                      description: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
                      amount: EXCURSION_OPERATIONAL_FEE,
                      dueDate: orderDateIso,
                      paymentDate: orderDateIso,
                      status: 'paid',
                      orderId: deterministicOrderId,
                      customerName: resolvedClientName.slice(0, 180),
                      notes: `Cobrança operacional automática para entrega em excursão — Pedido #${orderNumber}`,
                      createdAt: nowIso,
                      updatedAt: nowIso,
                    };
                    tx.set(
                      doc(db, 'movimentacoes_financeiras', excursionMovementId),
                      sanitizeFirestoreData(excursionMovement)
                    );
                    tx.set(
                      doc(db, 'pagamentos', excursionEntryId),
                      sanitizeFirestoreData(excursionEntry)
                    );
                  }
                  tx.update(
                    intakeRef,
                    sanitizeFirestoreData({
                      status: 'importado',
                      importedOrderId: deterministicOrderId,
                      importedOrderNumber: orderNumber,
                      importedAt: nowIso,
                    })
                  );
                  tx.set(
                    metaRef,
                    sanitizeFirestoreData({
                      workspaceId: SHARED_WORKSPACE_ID,
                      lastOrderNumber: nextNum,
                      updatedAt: nowIso,
                      updatedByEmail: normalizeEmail(user.email) || undefined,
                    }),
                    { merge: true }
                  );

                  return {
                    skipped: false as const,
                    order: importedOrder,
                    createdClient,
                    nextNum,
                    nowIso,
                  };
                });

                if (txResult && !txResult.skipped) {
                  clearFirestoreQuotaPaused();
                  const nextMeta: WorkspaceMeta = {
                    id: SHARED_WORKSPACE_ID,
                    workspaceId: SHARED_WORKSPACE_ID,
                    ...(workspaceMetaRef.current || {}),
                    lastOrderNumber: txResult.nextNum,
                    updatedAt: txResult.nowIso,
                  };
                  workspaceMetaRef.current = nextMeta;
                  setWorkspaceMeta(nextMeta);

                  if (txResult.createdClient) {
                    const hasClient = customersRef.current.some((c) => c.id === txResult.createdClient!.id);
                    if (!hasClient) {
                      const nextCustomers = [txResult.createdClient, ...customersRef.current];
                      customersRef.current = nextCustomers;
                      setCustomers(nextCustomers);
                      schedulePersistState(STORAGE_KEYS.CUSTOMERS, nextCustomers);
                    }
                    firestoreClientIdsRef.current?.add(txResult.createdClient.id);
                  }

                  const hasOrder = ordersRef.current.some(
                    (o) =>
                      o.id === txResult.order.id ||
                      o.storefrontSubmissionId === txResult.order.storefrontSubmissionId
                  );
                  if (!hasOrder) {
                    const nextOrders = [txResult.order, ...ordersRef.current];
                    ordersRef.current = nextOrders;
                    setOrders(nextOrders);
                    schedulePersistState(STORAGE_KEYS.ORDERS, nextOrders);
                  }
                  firestoreOrderIdsRef.current?.add(txResult.order.id);
                  dequeueOutboxKey('pedidos', txResult.order.id);
                }
              } catch (err) {
                if (isFirestoreQuotaError(err)) {
                  markFirestoreQuotaExhausted();
                } else {
                  console.warn('Erro ao importar pedido da fila da vitrine:', err);
                }
              } finally {
                intakeInFlightRef.current.delete(submissionId);
              }
            })();
          });
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
          }
        }
      );

      unsubs.push(
        unsubSuppliers,
        unsubClients,
        unsubProducts,
        unsubPayments,
        unsubStorefrontIntake
      );
    };

    bootstrapAndSubscribe();

    return () => {
      cancelled = true;
      unsubs.forEach((fn) => fn());
      Object.values(persistTimersRef.current).forEach((t) => clearTimeout(t));
      persistTimersRef.current = {};
    };
  }, [user, accessStatus]);

  // Dedicated time-windowed listener for pedidos & movimentacoes_financeiras (90d default + on-demand full history)
  useEffect(() => {
    if (!user || accessStatus !== 'authorized') {
      return;
    }

    const userId = user.uid;
    const useWindow = historyScope === 'recent_90d' && !forceUnindexedWindow;

    const ordersQuery = useWindow
      ? query(
          collection(db, 'pedidos'),
          where('workspaceId', '==', SHARED_WORKSPACE_ID),
          where('orderDate', '>=', historyCutoffDate),
          limit(500)
        )
      : query(
          collection(db, 'pedidos'),
          where('workspaceId', '==', SHARED_WORKSPACE_ID),
          limit(2000)
        );

    const movementsQuery = useWindow
      ? query(
          collection(db, 'movimentacoes_financeiras'),
          where('workspaceId', '==', SHARED_WORKSPACE_ID),
          where('date', '>=', historyCutoffDate),
          limit(600)
        )
      : query(
          collection(db, 'movimentacoes_financeiras'),
          where('workspaceId', '==', SHARED_WORKSPACE_ID),
          limit(2500)
        );

    const unsubOrders = onSnapshot(
      ordersQuery,
      (snapshot) => {
        firestoreOrderIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
        const seedList = getSeedOrders(userId)
          .filter((so) => !useWindow || String(so.orderDate || '') >= historyCutoffDate)
          .map((so) => ({
            ...so,
            workspaceId: SHARED_WORKSPACE_ID,
          }));
        const deletedKeys = getDeletedOrderKeys();
        if (!snapshot.empty) {
          const list = snapshot.docs.map((d) => {
            const data = d.data() as Order;
            return {
              ...data,
              id: data.id || d.id,
              userId: data.userId || userId,
              workspaceId: data.workspaceId || SHARED_WORKSPACE_ID,
            };
          });
          const TEST_CANCELLED_ORDER_IDS = new Set([
            'ped_1019',
            'ped_1020',
            'ped_1021',
            'ped_1022',
            'ped_1023',
            'ped_1025',
            'ped_1026',
            'ped_1027',
          ]);
          const purgeCancelledFsFlag = `meu_controle_vendas_purge_cancelled_fs_v1_${SHARED_WORKSPACE_ID}`;
          const shouldPurgeCancelled = !localStorage.getItem(purgeCancelledFsFlag);
          const activeSnapshotList = list.filter((o) => {
            const num = (o.orderNumber || '').toString().trim();
            if (TEST_CANCELLED_ORDER_IDS.has(o.id)) return false;
            if (deletedKeys.has(o.id) || (num && deletedKeys.has(num))) return false;
            if (shouldPurgeCancelled && (o.orderStatus === 'cancelado' || o.status === 'cancelled')) {
              return false;
            }
            return true;
          });
          if (shouldPurgeCancelled && !snapshot.metadata.fromCache) {
            localStorage.setItem(purgeCancelledFsFlag, '1');
          }

          const etapa12OrdersFsFlag = `meu_controle_vendas_etapa12_orders_fs_v1_${SHARED_WORKSPACE_ID}`;
          const shouldBackfillEtapa12 = !localStorage.getItem(etapa12OrdersFsFlag);
          const etapa12Res = shouldBackfillEtapa12
            ? applyEtapa12OrderBackfill(activeSnapshotList)
            : { orders: activeSnapshotList, changed: false, changedOrderIds: [] };

          const { orders: audited } = auditAndDeduplicateOrders(etapa12Res.orders, productsRef.current);
          const existingNums = new Set(audited.map((o) => (o.orderNumber || '').toString().trim()));
          const missingSeed = workspaceMetaRef.current?.seededInitialData
            ? []
            : seedList.filter((so) => {
                const num = so.orderNumber.toString().trim();
                return !existingNums.has(num) && !deletedKeys.has(so.id) && !deletedKeys.has(num);
              });

          const baseMerged = missingSeed.length > 0 ? [...audited, ...missingSeed] : [...audited];
          const mergedOrders = mergeOutboxOrdersWithList(baseMerged, deletedKeys).map(
            (ord) =>
              syncOrderItemsNamesFromCatalog(ord, productsRef.current, {
                onlyWhenCatalogRenamed: true,
              }).order
          );
          mergedOrders.sort((a, b) => parseInt(a.orderNumber) - parseInt(b.orderNumber));
          ordersRef.current = mergedOrders;
          setOrders(mergedOrders);
          schedulePersistState(STORAGE_KEYS.ORDERS, mergedOrders);

          if (!snapshot.metadata.fromCache) {
            ordersSyncedFromFsRef.current = true;
            if (productsSyncedFromFsRef.current) {
              void reconcileCatalogNamesWithOrders(productsRef.current);
            }
          }

          if (shouldBackfillEtapa12 && !snapshot.metadata.fromCache) {
            localStorage.setItem(etapa12OrdersFsFlag, '1');
          }

          const missingCommissionMovs = buildLiberatedCommissionMovementsForOrders(
            mergedOrders,
            movementsRef.current,
            userId,
            productsRef.current
          );
          if (missingCommissionMovs.length > 0) {
            const nextMovs = [...movementsRef.current, ...missingCommissionMovs];
            movementsRef.current = nextMovs;
            setFinancialMovements(nextMovs);
            schedulePersistState(STORAGE_KEYS.MOVEMENTS, nextMovs);
          }
        } else if (!snapshot.metadata.fromCache) {
          const filteredSeed = seedList.filter((so) => {
            const num = so.orderNumber.toString().trim();
            return !deletedKeys.has(so.id) && !deletedKeys.has(num);
          });
          const initial = mergeOutboxOrdersWithList(filteredSeed, deletedKeys);
          initial.sort((a, b) => parseInt(a.orderNumber) - parseInt(b.orderNumber));
          ordersRef.current = initial;
          setOrders(initial);
          schedulePersistState(STORAGE_KEYS.ORDERS, initial);
        }

        if (!useWindow && !snapshot.metadata.fromCache) {
          setIsLoadingFullHistory(false);
          const resolvers = fullHistoryResolversRef.current.splice(0);
          resolvers.forEach((fn) => fn());
        }
      },
      (error) => {
        if (isFirestoreQuotaError(error)) {
          markFirestoreQuotaExhausted();
          return;
        }
        if (
          useWindow &&
          ((error as any)?.code === 'failed-precondition' || /index/i.test(String(error?.message || '')))
        ) {
          console.warn('Índice composto ausente para janela de pedidos; alternando para consulta completa.');
          setForceUnindexedWindow(true);
          return;
        }
        handleFirestoreError(error, OperationType.GET, 'pedidos');
      }
    );

    const unsubMovements = onSnapshot(
      movementsQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => {
          const data = d.data() as FinancialMovement;
          return {
            ...data,
            id: data.id || d.id,
            userId: data.userId || userId,
            workspaceId: data.workspaceId || SHARED_WORKSPACE_ID,
          };
        });

        const legacySet = new Set(LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS);

        let merged: FinancialMovement[] = list
          .filter((m) => !legacySet.has(m.id) && m.type !== 'pagamento_cliente_fornecedor')
          .map((m) => {
            const supChanged = m.supplierName && /global\s*imports/i.test(m.supplierName);
            const respChanged = m.responsiblePerson && /hewerton/i.test(m.responsiblePerson);
            const notesChanged = m.notes && /global\s*imports/i.test(m.notes);
            if (!supChanged && !respChanged && !notesChanged) return m;
            return {
              ...m,
              ...(supChanged ? { supplierName: 'Importador' } : {}),
              ...(respChanged
                ? { responsiblePerson: m.responsiblePerson!.replace(/Hewerton(?:\s*Genu[ií]no)?/gi, 'Importador') }
                : {}),
              ...(notesChanged
                ? { notes: m.notes!.replace(/Global\s*Imports(?:\s*Brasil)?/gi, 'Importador') }
                : {}),
            };
          });

        const etapa12MovPatched = patchEtapa12CommissionMovements(merged);
        merged = etapa12MovPatched.movements;

        const missing = buildLiberatedCommissionMovementsForOrders(
          ordersRef.current,
          merged,
          userId,
          productsRef.current
        );
        if (missing.length > 0) {
          merged = [...merged, ...missing];
        }

        movementsRef.current = merged;
        setFinancialMovements(merged);
        schedulePersistState(STORAGE_KEYS.MOVEMENTS, merged);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        if (isFirestoreQuotaError(error)) {
          markFirestoreQuotaExhausted();
          return;
        }
        if (
          useWindow &&
          ((error as any)?.code === 'failed-precondition' || /index/i.test(String(error?.message || '')))
        ) {
          console.warn('Índice composto ausente para janela de movimentações; alternando para consulta completa.');
          setForceUnindexedWindow(true);
          return;
        }
        handleFirestoreError(error, OperationType.GET, 'movimentacoes_financeiras');
      }
    );

    return () => {
      unsubOrders();
      unsubMovements();
    };
  }, [user, accessStatus, historyScope, forceUnindexedWindow, historyCutoffDate]);

  const persistState = (key: string, data: any) => {
    schedulePersistState(key, data);
  };

  // SUPPLIER ACTIONS
  const addSupplier = async (data: Omit<Fornecedor, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const id = `forn_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const newSupplier: Fornecedor = {
      ...data,
      id,
      userId: user?.uid || currentUserId,
      ...getAuditMetadata(),
      createdAt: now,
      updatedAt: now,
    };

    const updated = [newSupplier, ...suppliers];
    setSuppliers(updated);
    persistState(STORAGE_KEYS.SUPPLIERS, updated);
    enqueueOutboxSet('fornecedores', id, newSupplier, false);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeSetDoc(doc(db, 'fornecedores', id), newSupplier);
        if (synced) {
          dequeueOutboxKey('fornecedores', id);
          firestoreSupplierIdsRef.current?.add(id);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `fornecedores/${id}`);
      }
    }
    return id;
  };

  const updateSupplier = async (id: string, data: Partial<Fornecedor>): Promise<void> => {
    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const updated = suppliers.map((s) =>
      s.id === id
        ? {
            ...s,
            ...data,
            userId: s.userId && s.userId !== 'vendedor-principal' ? s.userId : user?.uid || currentUserId,
            ...audit,
            updatedAt: now,
          }
        : s
    );
    setSuppliers(updated);
    persistState(STORAGE_KEYS.SUPPLIERS, updated);

    const target = updated.find((s) => s.id === id);
    if (target) enqueueOutboxSet('fornecedores', id, target, true);

    if (user && accessStatus === 'authorized' && target) {
      try {
        const synced = await safeSetDoc(doc(db, 'fornecedores', id), target, { merge: true });
        if (synced) dequeueOutboxKey('fornecedores', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `fornecedores/${id}`);
      }
    }
  };

  const toggleSupplierStatus = async (id: string): Promise<void> => {
    const target = suppliers.find((s) => s.id === id);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'inactive' : 'active';
    await updateSupplier(id, { status: nextStatus });
  };

  const deleteSupplier = async (id: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir fornecedores.');
    }
    addDeletedKeyToStorage(DELETED_KEYS_STORAGE.SUPPLIERS, id);
    void syncDeletedKeysToWorkspaceMeta('deletedSupplierIds', id);
    const updated = suppliers.filter((s) => s.id !== id);
    setSuppliers(updated);
    persistState(STORAGE_KEYS.SUPPLIERS, updated);

    const existsInCloud = !firestoreSupplierIdsRef.current || firestoreSupplierIdsRef.current.has(id);
    if (existsInCloud) enqueueOutboxDelete('fornecedores', id);
    if (user && accessStatus === 'authorized' && existsInCloud) {
      try {
        const synced = await safeDeleteDoc(doc(db, 'fornecedores', id));
        if (synced) dequeueOutboxKey('fornecedores', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `fornecedores/${id}`);
      }
    }
  };

  // CLIENT ACTIONS with duplicate validation
  const addCustomer = async (data: Omit<Client, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const cleanNewPhone = cleanDigits(data.phone || data.whatsapp);
    if (cleanNewPhone) {
      const duplicate = customers.find((c) => {
        const cPhone = cleanDigits(c.phone || c.whatsapp);
        return cPhone === cleanNewPhone;
      });
      if (duplicate) {
        throw new Error(
          `Já existe um cliente cadastrado com este telefone/WhatsApp (${data.phone}): "${duplicate.name}". Não é permitido cadastros duplicados.`
        );
      }
    }

    const id = `cli_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const newClient: Client = {
      ...data,
      id,
      userId: user?.uid || currentUserId,
      ...getAuditMetadata(),
      createdAt: now,
      updatedAt: now,
    };

    const updated = [newClient, ...customersRef.current];
    customersRef.current = updated;
    setCustomers(updated);
    persistState(STORAGE_KEYS.CUSTOMERS, updated);
    enqueueOutboxSet('clientes', id, newClient, false);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeSetDoc(doc(db, 'clientes', id), newClient);
        if (synced) {
          dequeueOutboxKey('clientes', id);
          firestoreClientIdsRef.current?.add(id);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `clientes/${id}`);
      }
    }
    return id;
  };

  const updateCustomer = async (id: string, data: Partial<Client>): Promise<void> => {
    if (data.phone || data.whatsapp) {
      const checkPhone = cleanDigits(data.phone || data.whatsapp);
      const duplicate = customers.find(
        (c) => c.id !== id && cleanDigits(c.phone || c.whatsapp) === checkPhone
      );
      if (duplicate) {
        throw new Error(
          `O telefone informado (${data.phone || data.whatsapp}) já está em uso por outro cliente: "${duplicate.name}".`
        );
      }
    }

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const updated = customersRef.current.map((c) =>
      c.id === id
        ? {
            ...c,
            ...data,
            userId: c.userId && c.userId !== 'vendedor-principal' ? c.userId : user?.uid || currentUserId,
            ...audit,
            updatedAt: now,
          }
        : c
    );
    customersRef.current = updated;
    setCustomers(updated);
    persistState(STORAGE_KEYS.CUSTOMERS, updated);

    const target = updated.find((c) => c.id === id);
    if (target) enqueueOutboxSet('clientes', id, target, true);

    if (user && accessStatus === 'authorized' && target) {
      try {
        const synced = await safeSetDoc(doc(db, 'clientes', id), target, { merge: true });
        if (synced) dequeueOutboxKey('clientes', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `clientes/${id}`);
      }
    }
  };

  const toggleCustomerStatus = async (id: string): Promise<void> => {
    const target = customers.find((c) => c.id === id);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'inactive' : 'active';
    await updateCustomer(id, { status: nextStatus });
  };

  const deleteCustomer = async (id: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir clientes.');
    }
    addDeletedKeyToStorage(DELETED_KEYS_STORAGE.CUSTOMERS, id);
    void syncDeletedKeysToWorkspaceMeta('deletedClientIds', id);
    const updated = customersRef.current.filter((c) => c.id !== id);
    customersRef.current = updated;
    setCustomers(updated);
    persistState(STORAGE_KEYS.CUSTOMERS, updated);

    const existsInCloud = !firestoreClientIdsRef.current || firestoreClientIdsRef.current.has(id);
    if (existsInCloud) enqueueOutboxDelete('clientes', id);
    if (user && accessStatus === 'authorized' && existsInCloud) {
      try {
        const synced = await safeDeleteDoc(doc(db, 'clientes', id));
        if (synced) dequeueOutboxKey('clientes', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `clientes/${id}`);
      }
    }
  };

  // PRODUCT ACTIONS with duplicate code validation and automatic formulas
  const addProduct = async (data: Omit<Product, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const normCode = data.code.trim().toLowerCase();
    const duplicate = products.find((p) => p.code.trim().toLowerCase() === normCode);
    if (duplicate) {
      throw new Error(
        `Já existe um produto com o Código/SKU '${data.code}': "${duplicate.name}". Utilize um código diferente.`
      );
    }

    const lojistaPrice = data.lojistaPrice ?? data.salePrice;
    const costPrice = data.costPrice !== undefined ? data.costPrice : 0;
    const unitProfit = data.costPrice !== undefined ? lojistaPrice - costPrice : undefined;
    const profitMargin =
      data.costPrice !== undefined && lojistaPrice > 0
        ? ((unitProfit || 0) / lojistaPrice) * 100
        : undefined;

    const id = `prd_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const now = new Date().toISOString();
    const newProduct: Product = {
      ...data,
      salePrice: lojistaPrice,
      lojistaPrice,
      id,
      userId: user?.uid || currentUserId,
      ...getAuditMetadata(),
      unitProfit,
      profitMargin,
      createdAt: now,
      updatedAt: now,
    };

    const updated = [newProduct, ...products];
    setProducts(updated);
    persistState(STORAGE_KEYS.PRODUCTS, updated);
    enqueueOutboxSet('produtos', id, newProduct, false);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeSetDoc(doc(db, 'produtos', id), newProduct);
        if (synced) {
          dequeueOutboxKey('produtos', id);
          firestoreProductIdsRef.current?.add(id);
          if (isAdmin) {
            void syncPublicStorefrontCatalog(user.uid, updated);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `produtos/${id}`);
      }
    }
    return id;
  };

  const updateProduct = async (id: string, data: Partial<Product>): Promise<void> => {
    if (data.code) {
      const normCode = data.code.trim().toLowerCase();
      const duplicate = products.find(
        (p) => p.id !== id && p.code.trim().toLowerCase() === normCode
      );
      if (duplicate) {
        throw new Error(
          `O Código/SKU '${data.code}' já pertence a outro produto cadastrado ("${duplicate.name}").`
        );
      }
    }

    const current = products.find((p) => p.id === id);
    const hasExplicitCostKey = Object.prototype.hasOwnProperty.call(data, 'costPrice');
    const cost = hasExplicitCostKey ? data.costPrice : current?.costPrice;
    const hasValidCost = cost !== undefined && cost !== null && Number(cost) > 0;
    const sale = data.salePrice !== undefined ? data.salePrice : (data.lojistaPrice ?? current?.salePrice ?? 0);
    const lojistaPrice = data.lojistaPrice ?? sale;

    const unitProfit = hasValidCost ? Number((sale - Number(cost)).toFixed(2)) : undefined;
    const profitMargin = hasValidCost && sale > 0 ? Number((((unitProfit || 0) / sale) * 100).toFixed(2)) : undefined;

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const updated = products.map((p) =>
      p.id === id
        ? {
            ...p,
            ...data,
            userId: p.userId && p.userId !== 'vendedor-principal' ? p.userId : user?.uid || currentUserId,
            ...audit,
            salePrice: sale,
            lojistaPrice,
            costPrice: hasValidCost ? Number(cost) : undefined,
            unitProfit,
            profitMargin,
            updatedAt: now,
          }
        : p
    );
    setProducts(updated);
    persistState(STORAGE_KEYS.PRODUCTS, updated);

    const target = updated.find((p) => p.id === id);
    if (target) enqueueOutboxSet('produtos', id, target, true);

    if (user && accessStatus === 'authorized' && target) {
      try {
        const synced = await safeSetDoc(doc(db, 'produtos', id), target);
        if (synced) {
          dequeueOutboxKey('produtos', id);
          if (current?.photoUrl && data.photoUrl !== undefined && current.photoUrl !== data.photoUrl) {
            void deleteMediaByUrl(current.photoUrl);
          }
          if (isAdmin) {
            void syncPublicStorefrontCatalog(user.uid, updated);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `produtos/${id}`);
      }
    }

    if (target && data.name !== undefined && target.name.trim().length > 0) {
      await propagateProductNameToOrders(
        { id: target.id, code: target.code, name: target.name.trim() },
        current?.code
      );
    }
  };

  /**
   * Propaga APENAS `item.name` para pedidos existentes (memória + Firestore completo)
   * quando o nome de um produto é editado no catálogo.
   * Nunca altera valor de venda, custo, código, quantidade ou totais.
   */
  const propagateProductNameToOrders = async (
    product: Pick<Product, 'id' | 'code' | 'name'>,
    previousCode?: string
  ): Promise<number> => {
    const nextName = (product.name || '').trim();
    if (!nextName) return 0;

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const pendingOutboxIds = getPendingOutboxOrderIds();

    let localChangedCount = 0;
    const locallyUpdatedOrders: Order[] = [];
    const nextLocalOrders = ordersRef.current.map((ord) => {
      const res = applyCatalogProductNameToOrder(ord, product, { previousCode });
      if (!res.changed) return ord;
      localChangedCount += 1;
      const updatedOrd: Order = {
        ...res.order,
        ...audit,
        updatedAt: now,
      };
      locallyUpdatedOrders.push(updatedOrd);
      return updatedOrd;
    });

    if (localChangedCount > 0) {
      ordersRef.current = nextLocalOrders;
      setOrders(nextLocalOrders);
      persistState(STORAGE_KEYS.ORDERS, nextLocalOrders);
      locallyUpdatedOrders.forEach((ord) => {
        if (pendingOutboxIds.has(ord.id)) {
          enqueueOutboxSet('pedidos', ord.id, ord, true);
        }
      });
    }

    if (!user || accessStatus !== 'authorized') {
      locallyUpdatedOrders.forEach((ord) => {
        enqueueOutboxSet('pedidos', ord.id, ord, true);
      });
      return localChangedCount;
    }

    try {
      const batchOps: BatchOp[] = [];
      const ordersToQueueOnFallback: Order[] = [];
      const seenIds = new Set<string>();

      if (isWindowedHistoryActive && !isFirestoreWritesPausedForQuota()) {
        // Busca também pedidos mais antigos (fora da janela de 90 dias) para atualizar o nome em todas as notas
        const allOrdersSnap = await getDocs(
          query(collection(db, 'pedidos'), where('workspaceId', '==', SHARED_WORKSPACE_ID))
        );
        allOrdersSnap.docs.forEach((d) => {
          const data = d.data() as Order;
          const ord: Order = { ...data, id: data.id || d.id };
          const res = applyCatalogProductNameToOrder(ord, product, { previousCode });
          if (!res.changed) return;
          seenIds.add(ord.id);
          const updatedOrd: Order = {
            ...res.order,
            ...audit,
            updatedAt: now,
          };
          ordersToQueueOnFallback.push(updatedOrd);
          batchOps.push({
            type: 'update',
            ref: doc(db, 'pedidos', ord.id),
            data: {
              items: updatedOrd.items,
              ...audit,
              updatedAt: now,
            },
          });
        });
      }

      // Garante também qualquer pedido alterado em memória já presente no Firestore
      locallyUpdatedOrders.forEach((ord) => {
        if (seenIds.has(ord.id)) return;
        const existsInCloud = !firestoreOrderIdsRef.current || firestoreOrderIdsRef.current.has(ord.id);
        if (!existsInCloud) {
          enqueueOutboxSet('pedidos', ord.id, ord, true);
          return;
        }
        seenIds.add(ord.id);
        ordersToQueueOnFallback.push(ord);
        batchOps.push({
          type: 'update',
          ref: doc(db, 'pedidos', ord.id),
          data: {
            items: ord.items,
            ...audit,
            updatedAt: now,
          },
        });
      });

      if (batchOps.length > 0) {
        const ok = await safeCommitBatch(batchOps);
        if (!ok) {
          ordersToQueueOnFallback.forEach((ord) => {
            enqueueOutboxSet('pedidos', ord.id, ord, true);
          });
        }
      }
      return Math.max(localChangedCount, batchOps.length);
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
      } else {
        console.warn('Falha ao propagar nome do produto nos pedidos do Firestore:', err);
      }
      locallyUpdatedOrders.forEach((ord) => {
        enqueueOutboxSet('pedidos', ord.id, ord, true);
      });
      return localChangedCount;
    }
  };

  /**
   * Reconciliação idempotente de nomes de produtos já renomeados no catálogo
   * (ex.: produto renomeado antes desta atualização ou em outro dispositivo)
   * garantindo atualização APENAS de `item.name` nos pedidos anteriores.
   */
  const reconcileCatalogNamesWithOrders = async (liveProducts: Product[]): Promise<void> => {
    if (catalogNamesReconcileInFlightRef.current || liveProducts.length === 0) return;

    const userEditedProducts = liveProducts.filter(
      (p) => Boolean(p.updatedAt && p.updatedAt !== '2026-10-15T10:00:00.000Z')
    );
    if (userEditedProducts.length === 0) return;

    const sig = userEditedProducts
      .map((p) => `${p.id}:${(p.name || '').trim()}`)
      .sort()
      .join('|');
    if (!sig || catalogNamesReconciledSigRef.current === sig) return;

    catalogNamesReconcileInFlightRef.current = true;
    catalogNamesReconciledSigRef.current = sig;

    try {
      const now = new Date().toISOString();
      const audit = getAuditMetadata();

      let localChanged = false;
      const locallyChangedOrders: Order[] = [];
      const nextLocalOrders = ordersRef.current.map((ord) => {
        const res = syncOrderItemsNamesFromCatalog(ord, liveProducts, {
          onlyWhenCatalogRenamed: true,
        });
        if (!res.changed) return ord;
        localChanged = true;
        const updatedOrd: Order = { ...res.order, ...audit, updatedAt: now };
        locallyChangedOrders.push(updatedOrd);
        return updatedOrd;
      });

      if (localChanged) {
        ordersRef.current = nextLocalOrders;
        setOrders(nextLocalOrders);
        schedulePersistState(STORAGE_KEYS.ORDERS, nextLocalOrders);
      }

      if (!user || accessStatus !== 'authorized' || isFirestoreWritesPausedForQuota()) return;

      const batchOps: BatchOp[] = [];
      const seenIds = new Set<string>();

      if (isWindowedHistoryActive) {
        const allOrdersSnap = await getDocs(
          query(collection(db, 'pedidos'), where('workspaceId', '==', SHARED_WORKSPACE_ID))
        );
        allOrdersSnap.docs.forEach((d) => {
          const data = d.data() as Order;
          const ord: Order = { ...data, id: data.id || d.id };
          const res = syncOrderItemsNamesFromCatalog(ord, liveProducts, {
            onlyWhenCatalogRenamed: true,
          });
          if (!res.changed) return;
          seenIds.add(ord.id);
          batchOps.push({
            type: 'update',
            ref: doc(db, 'pedidos', ord.id),
            data: {
              items: res.order.items,
              ...audit,
              updatedAt: now,
            },
          });
        });
      } else {
        locallyChangedOrders.forEach((ord) => {
          const existsInCloud = !firestoreOrderIdsRef.current || firestoreOrderIdsRef.current.has(ord.id);
          if (!existsInCloud || seenIds.has(ord.id)) return;
          seenIds.add(ord.id);
          batchOps.push({
            type: 'update',
            ref: doc(db, 'pedidos', ord.id),
            data: {
              items: ord.items,
              ...audit,
              updatedAt: now,
            },
          });
        });
      }

      if (batchOps.length > 0) {
        await safeCommitBatch(batchOps);
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
      } else {
        console.warn('Reconciliação automática de nomes de produtos nos pedidos falhou:', err);
      }
    } finally {
      catalogNamesReconcileInFlightRef.current = false;
    }
  };

  const toggleProductStatus = async (id: string): Promise<void> => {
    const target = products.find((p) => p.id === id);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'inactive' : 'active';
    await updateProduct(id, { status: nextStatus });
  };

  const deleteProduct = async (id: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir produtos.');
    }
    const targetProd = productsRef.current.find((p) => p.id === id);
    addDeletedKeyToStorage(DELETED_KEYS_STORAGE.PRODUCTS, id);
    void syncDeletedKeysToWorkspaceMeta('deletedProductIds', id);
    const updated = productsRef.current.filter((p) => p.id !== id);
    productsRef.current = updated;
    setProducts(updated);
    persistState(STORAGE_KEYS.PRODUCTS, updated);

    const existsInCloud = !firestoreProductIdsRef.current || firestoreProductIdsRef.current.has(id);
    if (existsInCloud) enqueueOutboxDelete('produtos', id);
    if (user && accessStatus === 'authorized' && existsInCloud) {
      try {
        const synced = await safeDeleteDoc(doc(db, 'produtos', id));
        if (synced) {
          dequeueOutboxKey('produtos', id);
          if (targetProd?.photoUrl) {
            void deleteMediaByUrl(targetProd.photoUrl);
          }
          if (isAdmin) {
            void syncPublicStorefrontCatalog(user.uid, updated);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `produtos/${id}`);
      }
    }
  };

  // ORDER ACTIONS
  const computeLocalMaxOrderNumber = (): number => {
    let max = Math.max(1000, Number(workspaceMetaRef.current?.lastOrderNumber || 1000));
    for (const o of ordersRef.current) {
      const parsed = parseInt(String(o.orderNumber).replace(/\D/g, ''), 10);
      if (!isNaN(parsed) && parsed > max) {
        max = parsed;
      }
    }
    return max;
  };

  const getNextOrderNumber = (): string => {
    return String(computeLocalMaxOrderNumber() + 1);
  };

  const reserveNextOrderNumber = async (): Promise<string> => {
    const localMax = computeLocalMaxOrderNumber();
    if (!user || accessStatus !== 'authorized' || isFirestoreWritesPausedForQuota()) {
      return String(localMax + 1);
    }

    const metaRef = doc(db, 'workspace_meta', SHARED_WORKSPACE_ID);
    const quotaAbort = createFirestoreQuotaAbortWaiter();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const txPromise = runTransaction(db, async (tx) => {
        const snap = await tx.get(metaRef);
        const serverLast = snap.exists() ? Number(snap.data()?.lastOrderNumber || 1000) : 1000;
        const nextNum = Math.max(1000, serverLast, localMax) + 1;
        tx.set(
          metaRef,
          sanitizeFirestoreData({
            workspaceId: SHARED_WORKSPACE_ID,
            lastOrderNumber: nextNum,
            updatedAt: new Date().toISOString(),
            updatedByEmail: normalizeEmail(user.email) || undefined,
          }),
          { merge: true }
        );
        return nextNum;
      });

      const reserved = await Promise.race([
        txPromise,
        quotaAbort.promise.then(() => null),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), FIRESTORE_WRITE_TIMEOUT_MS);
        }),
      ]);

      if (typeof reserved === 'number' && reserved > 0) {
        clearFirestoreQuotaPaused();
        const nextMeta: WorkspaceMeta = {
          id: SHARED_WORKSPACE_ID,
          workspaceId: SHARED_WORKSPACE_ID,
          ...(workspaceMetaRef.current || {}),
          lastOrderNumber: reserved,
          updatedAt: new Date().toISOString(),
        };
        workspaceMetaRef.current = nextMeta;
        setWorkspaceMeta(nextMeta);
        return String(reserved);
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
      } else {
        console.warn('Fallback na numeração atômica de pedido:', err);
      }
    } finally {
      quotaAbort.cancel();
      if (timer) clearTimeout(timer);
    }

    return String(localMax + 1);
  };

  const addOrder = async (data: Omit<Order, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const id = `ped_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = new Date().toISOString();
    let orderNumber =
      data.orderNumber && data.orderNumber.trim() !== ''
        ? data.orderNumber.trim()
        : await reserveNextOrderNumber();

    // Prevent duplicate order numbers; if collision occurred from a stale preview, reserve atomically
    const duplicate = ordersRef.current.find((o) => o.orderNumber === orderNumber);
    if (duplicate) {
      if (!data.orderNumber || data.orderNumber.trim() === '') {
        orderNumber = await reserveNextOrderNumber();
      } else {
        throw new Error(`Já existe um pedido registrado com o número #${orderNumber}.`);
      }
    }

    // Precise calculations of quantities & amounts according to commercial rules:
    // 1 dúzia = 12 peças | 1 dezena = 10 peças (+ ajuste opcional de unidades avulsas)
    const normalizedItems: OrderItem[] = data.items.map((it) => {
      const q = Number(it.quantity) || 0;
      const unit = it.unit || 'duzia';
      const pack = it.packQuantity || (unit === 'duzia' ? 12 : unit === 'dezena' ? 10 : unit === 'caixa' ? 600 : 1);
      const extraUnits = unit === 'duzia' || unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
      const expectedPieces =
        unit === 'duzia'
          ? Math.max(1, q * 12 + extraUnits)
          : unit === 'dezena'
          ? Math.max(1, q * pack + extraUnits)
          : unit === 'unidade'
          ? q
          : it.totalPieces || q * pack;
      const isPiece = it.pricingBasis === 'piece' || unit === 'unidade';
      let pricePerPiece = it.pricePerPiece;
      let pricePerDozen = it.pricePerDozen || it.unitPrice;
      let resolvedUnitPrice = it.unitPrice;
      let subtotal = it.subtotal;

      if (unit === 'unidade') {
        const pieceVal = Number(it.pricePerPiece ?? it.unitPrice ?? 0);
        pricePerPiece = pieceVal;
        pricePerDozen = Number((pieceVal * 12).toFixed(2));
        resolvedUnitPrice = pieceVal;
        subtotal = Number((q * pieceVal).toFixed(2));
      } else if (unit === 'caixa') {
        subtotal = Number((q * (it.unitPrice || 0)).toFixed(2));
      } else if (unit === 'dezena') {
        if (isPiece) {
          const pieceVal = Number(it.pricePerPiece ?? (it.unitPrice ? it.unitPrice / pack : 0));
          pricePerPiece = pieceVal;
          pricePerDozen = Number((pieceVal * 12).toFixed(2));
          resolvedUnitPrice = Number((pieceVal * pack).toFixed(2));
          subtotal = Number((expectedPieces * pieceVal).toFixed(2));
        } else {
          const tenVal = Number(it.unitPrice ?? (it.pricePerPiece ? it.pricePerPiece * pack : 0));
          resolvedUnitPrice = tenVal;
          pricePerPiece = Number((tenVal / pack).toFixed(2));
          pricePerDozen = Number((pricePerPiece * 12).toFixed(2));
          subtotal =
            extraUnits !== 0
              ? Number(((expectedPieces / pack) * tenVal).toFixed(2))
              : Number((q * tenVal).toFixed(2));
        }
      } else if (isPiece) {
        const pieceVal = Number(it.pricePerPiece ?? (pricePerDozen ? pricePerDozen / 12 : 0));
        pricePerPiece = pieceVal;
        pricePerDozen = Number((pieceVal * 12).toFixed(2));
        resolvedUnitPrice = pricePerDozen;
        subtotal = Number((expectedPieces * pieceVal).toFixed(2));
      } else {
        const dozenVal = Number(it.pricePerDozen ?? it.unitPrice ?? 0);
        pricePerDozen = dozenVal;
        pricePerPiece = Number((dozenVal / 12).toFixed(2));
        resolvedUnitPrice = dozenVal;
        subtotal =
          extraUnits !== 0
            ? Number(((expectedPieces / 12) * dozenVal).toFixed(2))
            : Number((q * dozenVal).toFixed(2));
      }

      const normalizedCost =
        it.costPrice && it.costPrice > 0
          ? extraUnits !== 0 && (unit === 'duzia' || unit === 'dezena')
            ? Number(((expectedPieces / pack) * it.costPrice).toFixed(2))
            : Number((q * it.costPrice).toFixed(2))
          : it.totalCost;

      const cleanedItem: OrderItem = {
        ...it,
        unit,
        packQuantity: pack,
        quantity: q,
        totalPieces: expectedPieces,
        pricingBasis: it.pricingBasis || (unit === 'unidade' ? 'piece' : unit === 'dezena' ? 'ten' : 'dozen'),
        pricePerPiece,
        pricePerDozen,
        unitPrice: resolvedUnitPrice,
        subtotal,
        ...(normalizedCost !== undefined ? { totalCost: normalizedCost } : {}),
      };
      if (extraUnits !== 0) {
        cleanedItem.extraUnits = extraUnits;
      } else {
        delete cleanedItem.extraUnits;
      }
      return cleanedItem;
    });

    const totalDozens = normalizedItems.reduce(
      (sum, it) => sum + (it.unit === 'duzia' ? it.quantity : it.unit === 'caixa' ? Math.round((it.totalPieces || 0) / 12) : 0),
      0
    );
    const totalPieces = normalizedItems.reduce(
      (sum, it) =>
        sum +
        (it.totalPieces ||
          (it.unit === 'unidade'
            ? it.quantity
            : it.unit === 'dezena'
            ? it.quantity * (it.packQuantity || 10)
            : it.quantity * 12)),
      0
    );
    const totalAmount = Number(normalizedItems.reduce((sum, it) => sum + it.subtotal, 0).toFixed(2));

    const initialStatus = data.orderStatus || 'registrado';
    const initialHistory: StatusHistoryEntry[] = data.statusHistory && data.statusHistory.length > 0
      ? data.statusHistory
      : [
          {
            status: initialStatus,
            label: getOrderStatusLabel(initialStatus),
            timestamp: now,
            notes: 'Pedido emitido no sistema.',
            userName: profile?.displayName || 'Vendedor',
          },
        ];

    const newOrder: Order = {
      ...data,
      id,
      userId: user?.uid || currentUserId,
      ...getAuditMetadata(),
      orderNumber,
      orderDate: data.orderDate || now.split('T')[0],
      items: normalizedItems,
      totalDozens,
      totalPieces,
      subtotalAmount: totalAmount,
      totalAmount,
      itemsCount: normalizedItems.length,
      orderStatus: initialStatus,
      status:
        initialStatus === 'enviado_ao_fornecedor'
          ? 'sent_to_supplier'
          : initialStatus === 'confirmado'
          ? 'confirmed'
          : initialStatus === 'em_transporte'
          ? 'dispatched'
          : initialStatus === 'entregue'
          ? 'delivered'
          : initialStatus === 'cancelado'
          ? 'cancelled'
          : 'draft',
      financialStatus: data.financialStatus || 'a_conferir',
      statusHistory: initialHistory,
      representativeCompany: data.representativeCompany || 'Seu Fornecedor',
      supplierName:
        data.supplierName && !/global\s*imports/i.test(data.supplierName)
          ? data.supplierName
          : profile?.supplierName && !/global\s*imports/i.test(profile.supplierName)
          ? profile.supplierName
          : 'Importador',
      commercialContact:
        data.commercialContact && !/hewerton/i.test(data.commercialContact)
          ? data.commercialContact
          : profile?.supplierContact && !/hewerton/i.test(profile.supplierContact)
          ? profile.supplierContact
          : '',
      version: 1,
      createdAt: now,
      updatedAt: now,
    };

    const updated = [newOrder, ...ordersRef.current];
    ordersRef.current = updated;
    setOrders(updated);
    persistState(STORAGE_KEYS.ORDERS, updated);
    enqueueOutboxSet('pedidos', id, newOrder, true);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeSetDoc(doc(db, 'pedidos', id), newOrder);
        if (synced) {
          dequeueOutboxKey('pedidos', id);
          firestoreOrderIdsRef.current?.add(id);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `pedidos/${id}`);
      }
    }
    return id;
  };

  const updateOrder = async (id: string, data: Partial<Order>): Promise<void> => {
    const now = new Date().toISOString();
    const updated = ordersRef.current.map((o) => {
      if (o.id !== id) return o;
      const rawItems = data.items || o.items;
      const normalizedItems: OrderItem[] = rawItems.map((it) => {
        const q = Number(it.quantity) || 0;
        const unit = it.unit || 'duzia';
        const pack = it.packQuantity || (unit === 'duzia' ? 12 : unit === 'dezena' ? 10 : unit === 'caixa' ? 600 : 1);
        const extraUnits = unit === 'duzia' || unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
        const expectedPieces =
          unit === 'duzia'
            ? Math.max(1, q * 12 + extraUnits)
            : unit === 'dezena'
            ? Math.max(1, q * pack + extraUnits)
            : unit === 'unidade'
            ? q
            : it.totalPieces || q * pack;
        const isPiece = it.pricingBasis === 'piece' || unit === 'unidade';
        let pricePerPiece = it.pricePerPiece;
        let pricePerDozen = it.pricePerDozen || it.unitPrice;
        let resolvedUnitPrice = it.unitPrice;
        let subtotal = it.subtotal;

        if (unit === 'unidade') {
          const pieceVal = Number(
            it.pricePerPiece && it.pricePerPiece > 0 ? it.pricePerPiece : it.unitPrice ?? 0
          );
          pricePerPiece = pieceVal;
          pricePerDozen = Number((pieceVal * 12).toFixed(2));
          resolvedUnitPrice = pieceVal;
          subtotal = Number((q * pieceVal).toFixed(2));
        } else if (unit === 'caixa') {
          subtotal = Number((q * (it.unitPrice || 0)).toFixed(2));
        } else if (unit === 'dezena') {
          if (isPiece) {
            const pieceVal = Number(
              it.pricePerPiece && it.pricePerPiece > 0
                ? it.pricePerPiece
                : it.unitPrice
                ? it.unitPrice / pack
                : 0
            );
            pricePerPiece = pieceVal;
            pricePerDozen = Number((pieceVal * 12).toFixed(2));
            resolvedUnitPrice = Number((pieceVal * pack).toFixed(2));
            subtotal = Number((expectedPieces * pieceVal).toFixed(2));
          } else {
            const tenVal = Number(
              it.unitPrice && it.unitPrice > 0
                ? it.unitPrice
                : it.pricePerPiece
                ? it.pricePerPiece * pack
                : 0
            );
            resolvedUnitPrice = tenVal;
            pricePerPiece = Number((tenVal / pack).toFixed(2));
            pricePerDozen = Number((pricePerPiece * 12).toFixed(2));
            subtotal =
              extraUnits !== 0
                ? Number(((expectedPieces / pack) * tenVal).toFixed(2))
                : Number((q * tenVal).toFixed(2));
          }
        } else if (isPiece) {
          const pieceVal = Number(
            it.pricePerPiece && it.pricePerPiece > 0
              ? it.pricePerPiece
              : pricePerDozen
              ? pricePerDozen / 12
              : 0
          );
          pricePerPiece = pieceVal;
          pricePerDozen = Number((pieceVal * 12).toFixed(2));
          resolvedUnitPrice = pricePerDozen;
          subtotal = Number((expectedPieces * pieceVal).toFixed(2));
        } else {
          const dozenVal = Number(
            it.pricePerDozen && it.pricePerDozen > 0 ? it.pricePerDozen : it.unitPrice ?? 0
          );
          pricePerDozen = dozenVal;
          pricePerPiece = Number((dozenVal / 12).toFixed(2));
          resolvedUnitPrice = dozenVal;
          subtotal =
            extraUnits !== 0
              ? Number(((expectedPieces / 12) * dozenVal).toFixed(2))
              : Number((q * dozenVal).toFixed(2));
        }

        const normalizedCost =
          it.costPrice && it.costPrice > 0
            ? extraUnits !== 0 && (unit === 'duzia' || unit === 'dezena')
              ? Number(((expectedPieces / pack) * it.costPrice).toFixed(2))
              : Number((q * it.costPrice).toFixed(2))
            : it.totalCost;

        const cleanedItem: OrderItem = {
          ...it,
          unit,
          packQuantity: pack,
          quantity: q,
          totalPieces: expectedPieces,
          pricingBasis: it.pricingBasis || (unit === 'unidade' ? 'piece' : unit === 'dezena' ? 'ten' : 'dozen'),
          pricePerPiece,
          pricePerDozen,
          unitPrice: resolvedUnitPrice,
          subtotal,
          ...(normalizedCost !== undefined ? { totalCost: normalizedCost } : {}),
        };
        if (extraUnits !== 0) {
          cleanedItem.extraUnits = extraUnits;
        } else {
          delete cleanedItem.extraUnits;
        }
        return cleanedItem;
      });

      const totalDozens = normalizedItems.reduce(
        (sum, it) => sum + (it.unit === 'duzia' ? it.quantity : it.unit === 'caixa' ? Math.round((it.totalPieces || 0) / 12) : 0),
        0
      );
      const totalPieces = normalizedItems.reduce(
        (sum, it) =>
          sum +
          (it.totalPieces ||
            (it.unit === 'unidade'
              ? it.quantity
              : it.unit === 'dezena'
              ? it.quantity * (it.packQuantity || 10)
              : it.quantity * 12)),
        0
      );
      const itemsSubtotal = Number(normalizedItems.reduce((sum, it) => sum + it.subtotal, 0).toFixed(2));
      const discount = Number(data.discountAmount ?? o.discountAmount ?? 0);
      const totalAmount = Math.max(0, Number((itemsSubtotal - discount).toFixed(2)));

      const audit = getAuditMetadata();
      const expectedVersion = getOrderVersion(o);
      const nextOrder: Order = {
        ...o,
        ...data,
        userId: o.userId && o.userId !== 'vendedor-principal' ? o.userId : user?.uid || currentUserId,
        ...audit,
        items: normalizedItems,
        itemsCount: normalizedItems.length,
        totalDozens,
        totalPieces,
        subtotalAmount: itemsSubtotal,
        totalAmount,
        version: expectedVersion + 1,
        updatedAt: now,
      };

      if (
        nextOrder.orderStatus !== 'cancelado' &&
        nextOrder.status !== 'cancelled' &&
        data.commissionExpected === undefined &&
        data.commissionPending === undefined
      ) {
        const calc = calculateOrderReceivable(nextOrder, productsRef.current);
        nextOrder.commissionExpected = calc.receivableExpected;
        nextOrder.commissionPending = calc.receivablePending;
        if (!calc.hasCostConfigured) {
          nextOrder.commissionStatus = 'nao_configurada';
        } else if ((nextOrder.commissionReceived || 0) >= calc.receivableExpected && calc.receivableExpected > 0) {
          nextOrder.commissionStatus = 'recebida';
        } else if ((nextOrder.commissionReceived || 0) > 0) {
          nextOrder.commissionStatus = 'parcialmente_recebida';
        } else {
          nextOrder.commissionStatus = 'a_receber';
        }
      }

      return nextOrder;
    });

    const target = updated.find((o) => o.id === id);
    if (!target) return;
    const prevOrder = ordersRef.current.find((o) => o.id === id);
    const expectedVersion = getOrderVersion(prevOrder);

    if (user && accessStatus === 'authorized' && !isFirestoreWritesPausedForQuota()) {
      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'pedidos', id);
          const snap = await tx.get(orderRef);
          if (snap.exists()) {
            const serverData = snap.data() as Partial<Order>;
            const conflictCheck = checkOrderVersionConflict(expectedVersion, serverData);
            if (conflictCheck.conflict) {
              throw new OrderConflictError({
                orderId: id,
                orderNumber: prevOrder?.orderNumber || target.orderNumber,
                expectedVersion,
                actualVersion: conflictCheck.serverVersion,
                updatedByName: conflictCheck.updatedByName,
                serverSnapshot: serverData,
              });
            }
          }
          tx.set(orderRef, sanitizeFirestoreData(target), { merge: true });
        });
        clearFirestoreQuotaPaused();
        ordersRef.current = updated;
        setOrders(updated);
        persistState(STORAGE_KEYS.ORDERS, updated);
        dequeueOutboxKey('pedidos', id);
        firestoreOrderIdsRef.current?.add(id);
        return;
      } catch (err) {
        if (err instanceof OrderConflictError) {
          mergeServerOrderLocally(id, err.serverSnapshot);
          throw err;
        }
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
        } else if (/permission-denied|PERMISSION_DENIED/i.test(String((err as any)?.code || (err as any)?.message || ''))) {
          handleFirestoreError(err, OperationType.UPDATE, `pedidos/${id}`);
          return;
        }
      }
    }

    ordersRef.current = updated;
    setOrders(updated);
    persistState(STORAGE_KEYS.ORDERS, updated);
    enqueueOutboxSet('pedidos', id, target, true);
  };

  const updateOrderStatus = async (id: string, status: any, note?: string): Promise<void> => {
    const order = ordersRef.current.find((o) => o.id === id);
    if (!order) return;

    const now = new Date().toISOString();
    const label = getOrderStatusLabel(status);
    const newEntry: StatusHistoryEntry = {
      status,
      label,
      timestamp: now,
      notes: note || `Status alterado para "${label}".`,
      userName: profile?.displayName || user?.displayName || 'Vendedor',
    };

    const updatedHistory = [...(order.statusHistory || []), newEntry];
    const mappedLegacyStatus: Order['status'] =
      status === 'enviado_ao_fornecedor'
        ? 'sent_to_supplier'
        : status === 'confirmado'
        ? 'confirmed'
        : status === 'em_transporte'
        ? 'dispatched'
        : status === 'entregue'
        ? 'delivered'
        : status === 'cancelado'
        ? 'cancelled'
        : 'draft';

    const expectedVersion = getOrderVersion(order);
    const statusPatch = {
      orderStatus: status as OrderStatus,
      status: mappedLegacyStatus,
      statusHistory: updatedHistory,
      ...(status === 'enviado_ao_fornecedor' ? { sentToSupplierAt: now } : {}),
      version: expectedVersion + 1,
      updatedAt: now,
      ...getAuditMetadata(),
    };

    if (
      user &&
      accessStatus === 'authorized' &&
      !isFirestoreWritesPausedForQuota() &&
      firestoreOrderIdsRef.current?.has(id)
    ) {
      const updated = ordersRef.current.map((o) => (o.id === id ? { ...o, ...statusPatch } : o));
      const target = updated.find((o) => o.id === id);

      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'pedidos', id);
          const snap = await tx.get(orderRef);
          if (snap.exists()) {
            const serverData = snap.data() as Partial<Order>;
            const conflictCheck = checkOrderVersionConflict(expectedVersion, serverData);
            if (conflictCheck.conflict) {
              throw new OrderConflictError({
                orderId: id,
                orderNumber: order.orderNumber,
                expectedVersion,
                actualVersion: conflictCheck.serverVersion,
                updatedByName: conflictCheck.updatedByName,
                serverSnapshot: serverData,
              });
            }
          }
          tx.update(orderRef, sanitizeFirestoreData(statusPatch));
        });
        clearFirestoreQuotaPaused();
        ordersRef.current = updated;
        setOrders(updated);
        persistState(STORAGE_KEYS.ORDERS, updated);
        dequeueOutboxKey('pedidos', id);
        return;
      } catch (err) {
        if (err instanceof OrderConflictError) {
          mergeServerOrderLocally(id, err.serverSnapshot);
          throw err;
        }
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
        } else if (/permission-denied|PERMISSION_DENIED/i.test(String((err as any)?.code || (err as any)?.message || ''))) {
          handleFirestoreError(err, OperationType.UPDATE, `pedidos/${id}`);
          return;
        }
        ordersRef.current = updated;
        setOrders(updated);
        persistState(STORAGE_KEYS.ORDERS, updated);
        if (target) enqueueOutboxSet('pedidos', id, target, true);
        return;
      }
    }

    await updateOrder(id, statusPatch);
  };

  const duplicateOrder = async (orderId: string): Promise<string> => {
    const source = ordersRef.current.find((o) => o.id === orderId);
    if (!source) throw new Error('Pedido original não encontrado para duplicação.');

    const nextNumber = await reserveNextOrderNumber();
    const now = new Date().toISOString();

    const cloneData: Omit<Order, 'id' | 'userId' | 'createdAt' | 'updatedAt'> = {
      ...source,
      orderNumber: nextNumber,
      orderDate: now.split('T')[0],
      items: source.items.map((it) => ({ ...it })),
      orderStatus: 'registrado',
      financialStatus: 'a_conferir',
      notes: `Duplicado a partir do pedido #${source.orderNumber}.${source.notes ? ' ' + source.notes : ''}`,
      statusHistory: [
        {
          status: 'registrado',
          label: 'Registrado',
          timestamp: now,
          notes: `Pedido duplicado a partir do pedido #${source.orderNumber}.`,
          userName: profile?.displayName || 'Vendedor',
        },
      ],
    };

    return await addOrder(cloneData);
  };

  const cancelOrder = async (id: string, reason?: string): Promise<void> => {
    const order = ordersRef.current.find((o) => o.id === id);
    if (!order) return;

    await updateOrderStatus(id, 'cancelado', reason || 'Pedido cancelado.');
  };

  const deleteOrder = async (id: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir pedidos.');
    }
    const targetOrder = ordersRef.current.find((o) => o.id === id);
    markOrderAsDeletedLocally(id, targetOrder?.orderNumber);
    dequeueOutboxKey('pedidos', id);

    const updated = ordersRef.current.filter((o) => o.id !== id);
    ordersRef.current = updated;
    setOrders(updated);
    persistState(STORAGE_KEYS.ORDERS, updated);

    const linkedMovements = movementsRef.current.filter((m) => m.orderId === id);
    if (linkedMovements.length > 0) {
      const nextMovements = movementsRef.current.filter((m) => m.orderId !== id);
      movementsRef.current = nextMovements;
      setFinancialMovements(nextMovements);
      persistState(STORAGE_KEYS.MOVEMENTS, nextMovements);
    }

    const isLocalSeedOnly =
      /^ped_10[0-5]\d$/.test(id) && firestoreOrderIdsRef.current && !firestoreOrderIdsRef.current.has(id);
    const shouldAttemptCloudDelete = !isLocalSeedOnly;
    const outboxKeysToClear: string[] = [];
    if (shouldAttemptCloudDelete) {
      enqueueOutboxDelete('pedidos', id);
      outboxKeysToClear.push(makeOutboxKey('pedidos', id));
    }
    linkedMovements.forEach((lm) => {
      enqueueOutboxDelete('movimentacoes_financeiras', lm.id);
      outboxKeysToClear.push(makeOutboxKey('movimentacoes_financeiras', lm.id));
    });

    if (user && accessStatus === 'authorized') {
      const batchOps: BatchOp[] = [];
      if (shouldAttemptCloudDelete) {
        batchOps.push({ type: 'delete', ref: doc(db, 'pedidos', id) });
      }
      linkedMovements.forEach((lm) => {
        batchOps.push({ type: 'delete', ref: doc(db, 'movimentacoes_financeiras', lm.id) });
      });
      if (batchOps.length > 0) {
        try {
          const synced = await safeCommitBatch(batchOps);
          if (synced) {
            dequeueOutboxKeys(outboxKeysToClear);
            firestoreOrderIdsRef.current?.delete(id);
            if (targetOrder?.proofDocumentUrl) {
              void deleteMediaByUrl(targetOrder.proofDocumentUrl);
            }
            linkedMovements.forEach((lm) => {
              if (lm.proofUrl) void deleteMediaByUrl(lm.proofUrl);
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `pedidos/${id}`);
        }
      }
    }
  };

  // FINANCIAL ACTIONS
  const addFinancialEntry = async (data: Omit<FinancialEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>): Promise<string> => {
    const id = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = new Date().toISOString();
    const newEntry: FinancialEntry = {
      ...data,
      id,
      userId: user?.uid || currentUserId,
      ...getAuditMetadata(),
      createdAt: now,
      updatedAt: now,
    };

    const updated = [newEntry, ...entriesRef.current];
    entriesRef.current = updated;
    setFinancialEntries(updated);
    persistState(STORAGE_KEYS.FINANCIAL, updated);
    enqueueOutboxSet('pagamentos', id, newEntry, false);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeSetDoc(doc(db, 'pagamentos', id), newEntry);
        if (synced) dequeueOutboxKey('pagamentos', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `pagamentos/${id}`);
      }
    }
    return id;
  };

  const updateFinancialEntry = async (id: string, data: Partial<FinancialEntry>): Promise<void> => {
    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const updated = financialEntries.map((f) =>
      f.id === id
        ? {
            ...f,
            ...data,
            userId: f.userId && f.userId !== 'vendedor-principal' ? f.userId : user?.uid || currentUserId,
            ...audit,
            updatedAt: now,
          }
        : f
    );
    setFinancialEntries(updated);
    persistState(STORAGE_KEYS.FINANCIAL, updated);

    const target = updated.find((f) => f.id === id);
    if (target) enqueueOutboxSet('pagamentos', id, target, true);

    if (user && accessStatus === 'authorized' && target) {
      try {
        const synced = await safeSetDoc(doc(db, 'pagamentos', id), target, { merge: true });
        if (synced) dequeueOutboxKey('pagamentos', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `pagamentos/${id}`);
      }
    }
  };

  const deleteFinancialEntry = async (id: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir lançamentos financeiros.');
    }
    const updated = financialEntries.filter((f) => f.id !== id);
    setFinancialEntries(updated);
    persistState(STORAGE_KEYS.FINANCIAL, updated);
    enqueueOutboxDelete('pagamentos', id);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeDeleteDoc(doc(db, 'pagamentos', id));
        if (synced) dequeueOutboxKey('pagamentos', id);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `pagamentos/${id}`);
      }
    }
  };

  // ETAPA 04 & 05.1: AÇÕES DO MÓDULO FINANCEIRO, PRESTAÇÃO DE CONTAS E VENDA - CUSTO
  const configureOrderCommission = async (
    orderId: string,
    config: { type: CommissionType; rate?: number; fixedValue?: number; totalCost?: number; dueDate?: string }
  ): Promise<void> => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;

    const now = new Date().toISOString();
    const rate = config.rate !== undefined ? Number(config.rate) : undefined;
    const fixedVal = config.fixedValue !== undefined ? Number(config.fixedValue) : undefined;
    const totalCost = config.totalCost !== undefined ? Number(config.totalCost) : order.totalCost;

    let expected = 0;
    const baseValue = order.invoicedAmount !== undefined && order.invoicedAmount > 0 ? order.invoicedAmount : order.totalAmount;
    if (config.type === 'percentage') {
      expected = Number(((baseValue * (rate || 0)) / 100).toFixed(2));
    } else if (config.type === 'fixed') {
      expected = Number((fixedVal || 0).toFixed(2));
    } else {
      // 'margin' (Venda - Custo): REGRA DE SEGURANÇA OBRIGATÓRIA
      if (totalCost !== undefined && totalCost > 0) {
        expected = Math.max(0, Number((baseValue - totalCost).toFixed(2)));
      } else {
        expected = 0;
      }
    }

    const currentReceived = Number(order.commissionReceived || 0);
    const pending = Math.max(0, Number((expected - currentReceived).toFixed(2)));

    let status: CommissionStatus = 'a_receber';
    if (config.type === 'margin' && (!totalCost || totalCost <= 0)) {
      status = 'nao_configurada';
    } else if (expected > 0 && currentReceived >= expected) {
      status = 'recebida';
    } else if (currentReceived > 0) {
      status = 'parcialmente_recebida';
    } else if (order.orderStatus === 'registrado') {
      status = 'aguardando_confirmacao';
    }

    await updateOrder(orderId, {
      commissionType: config.type,
      commissionRate: rate,
      commissionFixedValue: fixedVal,
      totalCost,
      commissionExpected: expected,
      commissionPending: pending,
      commissionDueDate: config.dueDate || order.commissionDueDate || order.paymentDueDate,
      commissionStatus: status,
      totalCommission: expected,
    });

    const movementId = `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newMovement: FinancialMovement = {
      id: movementId,
      userId: user?.uid || currentUserId,
      ...getAuditMetadata(),
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientId: order.clientId,
      clientName: order.clientShortName || order.clientName,
      supplierId: order.supplierId,
      supplierName:
        !order.supplierName || /global\s*imports/i.test(order.supplierName)
          ? 'Importador'
          : order.supplierName,
      type: 'ajuste_comissao',
      category: 'Comissão Negociada',
      description: `Configuração de comissão/margem do Pedido #${order.orderNumber} (${
        config.type === 'margin'
          ? `Venda - Custo R$ ${(totalCost || 0).toFixed(2)}`
          : config.type === 'percentage'
          ? `${rate}%`
          : `R$ ${fixedVal?.toFixed(2)}`
      } = R$ ${expected.toFixed(2)})`,
      amount: expected,
      date: config.dueDate || now.split('T')[0],
      responsiblePerson: profile?.displayName || 'Vendedor',
      notes: `Previsão calculada sobre o valor de R$ ${baseValue.toFixed(2)}`,
      createdAt: now,
    };

    const updatedMovements = [newMovement, ...financialMovements];
    setFinancialMovements(updatedMovements);
    persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
    enqueueOutboxSet('movimentacoes_financeiras', movementId, newMovement, false);

    if (user && accessStatus === 'authorized') {
      try {
        const synced = await safeSetDoc(doc(db, 'movimentacoes_financeiras', movementId), newMovement);
        if (synced) dequeueOutboxKey('movimentacoes_financeiras', movementId);
      } catch (e) {
        console.warn('Erro ao salvar movimentação no Firestore:', e);
      }
    }
  };

  const updateOrderCosts = async (
    orderId: string,
    itemCosts?: { index: number; costPrice: number }[],
    orderTotalCost?: number
  ): Promise<void> => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;

    let updatedItems = [...(order.items || [])];
    if (itemCosts && itemCosts.length > 0) {
      updatedItems = updatedItems.map((it, idx) => {
        const found = itemCosts.find((c) => c.index === idx);
        if (found) {
          const cp = Number(found.costPrice);
          if (!cp || cp <= 0 || Number.isNaN(cp)) {
            const copy = { ...it };
            delete copy.costPrice;
            delete copy.totalCost;
            return copy;
          }
          const u = it.unit || 'duzia';
          const pack = it.packQuantity || (u === 'dezena' ? 10 : u === 'unidade' ? 1 : u === 'caixa' ? 600 : 12);
          const extra = u === 'duzia' || u === 'dezena' ? Number(it.extraUnits) || 0 : 0;
          const q = Number(it.quantity) || 1;
          const pieces = it.totalPieces || Math.max(1, q * pack + extra);
          const totalCost =
            extra !== 0 && (u === 'duzia' || u === 'dezena')
              ? Number(((pieces / pack) * cp).toFixed(2))
              : Number((cp * q).toFixed(2));
          return {
            ...it,
            costPrice: cp,
            totalCost,
          };
        }
        return it;
      });
    }

    let calculatedTotalCost = orderTotalCost;
    if (calculatedTotalCost === undefined) {
      const sumItems = updatedItems.reduce((acc, it) => acc + (it.totalCost || 0), 0);
      if (sumItems > 0) {
        calculatedTotalCost = Number(sumItems.toFixed(2));
      } else if (order.totalCost) {
        calculatedTotalCost = order.totalCost;
      }
    }

    const saleAmount = order.invoicedAmount && order.invoicedAmount > 0 ? order.invoicedAmount : order.totalAmount;
    const receivedAmount = order.commissionReceived || 0;

    let newExpected = 0;
    let newPending = 0;
    let newStatus: CommissionStatus = 'nao_configurada';

    if (calculatedTotalCost !== undefined && calculatedTotalCost > 0) {
      newExpected = Math.max(0, Number((saleAmount - calculatedTotalCost).toFixed(2)));
      newPending = Math.max(0, Number((newExpected - receivedAmount).toFixed(2)));
      newStatus = receivedAmount >= newExpected ? 'recebida' : receivedAmount > 0 ? 'parcialmente_recebida' : 'a_receber';
    }

    await updateOrder(orderId, {
      items: updatedItems,
      totalCost: calculatedTotalCost,
      commissionType: 'margin',
      commissionExpected: newExpected,
      commissionPending: newPending,
      commissionStatus: newStatus,
      totalCommission: newExpected,
    });
  };

  const fillOrderCostsFromCatalog = async (orderId: string): Promise<void> => {
    const order = orders.find((o) => o.id === orderId);
    if (!order) return;

    let totalCalculated = 0;
    const updatedItems = (order.items || []).map((it) => {
      const catalogCost = getCatalogCostForProduct(
        it.code,
        it.name,
        it.productId,
        products,
        it.unit || 'duzia',
        it.packQuantity
      );
      const cp = it.costPrice !== undefined && it.costPrice > 0 ? it.costPrice : (catalogCost || 0);
      const totalCost = cp > 0 ? Number((cp * (it.quantity || 1)).toFixed(2)) : 0;
      totalCalculated += totalCost;
      return {
        ...it,
        ...(cp > 0 ? { costPrice: cp, totalCost } : {}),
      };
    });

    const saleAmount = order.invoicedAmount && order.invoicedAmount > 0 ? order.invoicedAmount : order.totalAmount;
    const receivedAmount = order.commissionReceived || 0;
    const newExpected = totalCalculated > 0 ? Math.max(0, Number((saleAmount - totalCalculated).toFixed(2))) : 0;
    const newPending = Math.max(0, Number((newExpected - receivedAmount).toFixed(2)));
    const newStatus: CommissionStatus = newExpected > 0
      ? (receivedAmount >= newExpected ? 'recebida' : receivedAmount > 0 ? 'parcialmente_recebida' : 'a_receber')
      : 'nao_configurada';

    await updateOrder(orderId, {
      items: updatedItems,
      totalCost: totalCalculated > 0 ? Number(totalCalculated.toFixed(2)) : undefined,
      commissionType: 'margin',
      commissionExpected: newExpected,
      commissionPending: newPending,
      commissionStatus: newStatus,
      totalCommission: newExpected,
    });
  };

  const recordCommissionPayment = async (
    orderId: string,
    payment: { amount: number; date: string; method: string; notes?: string; proofUrl?: string; responsiblePerson?: string }
  ): Promise<void> => {
    const order = ordersRef.current.find((o) => o.id === orderId);
    if (!order) return;

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const payAmount = Number(payment.amount);
    const prevReceived = Number(order.commissionReceived || 0);
    const newReceived = Number((prevReceived + payAmount).toFixed(2));
    const expected = Number(order.commissionExpected || order.totalCommission || 0);
    const pending = Math.max(0, Number((expected - newReceived).toFixed(2)));

    let status: CommissionStatus = 'a_receber';
    if (expected > 0 && newReceived >= expected) {
      status = 'recebida';
    } else if (newReceived > 0) {
      status = 'parcialmente_recebida';
    }

    const expectedVersion = getOrderVersion(order);
    const orderPatch = {
      commissionReceived: newReceived,
      commissionPending: pending,
      commissionStatus: status,
      version: expectedVersion + 1,
      updatedAt: now,
      ...audit,
    };

    const updatedOrders = ordersRef.current.map((o) => (o.id === orderId ? { ...o, ...orderPatch } : o));
    const updatedOrder = updatedOrders.find((o) => o.id === orderId);

    const movementId = `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newMovement: FinancialMovement = {
      id: movementId,
      userId: user?.uid || currentUserId,
      ...audit,
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientId: order.clientId,
      clientName: order.clientShortName || order.clientName,
      supplierId: order.supplierId,
      supplierName:
        !order.supplierName || /global\s*imports/i.test(order.supplierName)
          ? 'Importador'
          : order.supplierName,
      type: 'recebimento_comissao',
      category: 'Repasse de Comissão',
      description: `Recebimento de comissão ref. Pedido #${order.orderNumber} via ${payment.method}`,
      amount: payAmount,
      date: payment.date || now.split('T')[0],
      paymentMethod: payment.method,
      responsiblePerson: payment.responsiblePerson || profile?.displayName || 'Vendedor',
      ...(payment.proofUrl ? { proofUrl: payment.proofUrl } : {}),
      notes: payment.notes,
      createdAt: now,
    };

    const updatedMovements = [newMovement, ...movementsRef.current];

    const entryId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newEntry: FinancialEntry = {
      id: entryId,
      userId: user?.uid || currentUserId,
      ...audit,
      type: 'commission',
      category: 'Comissão de Venda',
      description: `Comissão recebida Pedido #${order.orderNumber} - ${order.clientShortName || order.clientName}`,
      amount: payAmount,
      dueDate: payment.date,
      paymentDate: payment.date,
      status: 'received',
      orderId: order.id,
      customerName: order.clientShortName || order.clientName,
      notes: `Forma: ${payment.method}.${payment.notes ? ' ' + payment.notes : ''}`,
      createdAt: now,
      updatedAt: now,
    };

    const updatedEntries = [newEntry, ...entriesRef.current];

    if (user && accessStatus === 'authorized' && !isFirestoreWritesPausedForQuota()) {
      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'pedidos', orderId);
          const snap = await tx.get(orderRef);
          if (snap.exists()) {
            const serverData = snap.data() as Partial<Order>;
            const conflictCheck = checkOrderVersionConflict(expectedVersion, serverData);
            if (conflictCheck.conflict) {
              throw new OrderConflictError({
                orderId,
                orderNumber: order.orderNumber,
                expectedVersion,
                actualVersion: conflictCheck.serverVersion,
                updatedByName: conflictCheck.updatedByName,
                serverSnapshot: serverData,
              });
            }
          }
          if (firestoreOrderIdsRef.current?.has(orderId) || snap.exists()) {
            tx.update(orderRef, sanitizeFirestoreData(orderPatch));
          } else {
            tx.set(orderRef, sanitizeFirestoreData(updatedOrder || order), { merge: true });
          }
          tx.set(doc(db, 'movimentacoes_financeiras', movementId), sanitizeFirestoreData(newMovement));
          tx.set(doc(db, 'pagamentos', entryId), sanitizeFirestoreData(newEntry));
        });
        clearFirestoreQuotaPaused();
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);
        persistState(STORAGE_KEYS.ORDERS, updatedOrders);
        movementsRef.current = updatedMovements;
        setFinancialMovements(updatedMovements);
        persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
        entriesRef.current = updatedEntries;
        setFinancialEntries(updatedEntries);
        persistState(STORAGE_KEYS.FINANCIAL, updatedEntries);
        dequeueOutboxKeys([
          makeOutboxKey('pedidos', orderId),
          makeOutboxKey('movimentacoes_financeiras', movementId),
          makeOutboxKey('pagamentos', entryId),
        ]);
        firestoreOrderIdsRef.current?.add(orderId);
        return;
      } catch (e) {
        if (e instanceof OrderConflictError) {
          mergeServerOrderLocally(orderId, e.serverSnapshot);
          throw e;
        }
        if (isFirestoreQuotaError(e)) {
          markFirestoreQuotaExhausted();
        } else {
          console.warn('Erro ao salvar recebimento de comissão em transação no Firestore:', e);
        }
      }
    }

    ordersRef.current = updatedOrders;
    setOrders(updatedOrders);
    persistState(STORAGE_KEYS.ORDERS, updatedOrders);
    if (updatedOrder) enqueueOutboxSet('pedidos', orderId, updatedOrder, true);
    movementsRef.current = updatedMovements;
    setFinancialMovements(updatedMovements);
    persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
    enqueueOutboxSet('movimentacoes_financeiras', movementId, newMovement, false);
    entriesRef.current = updatedEntries;
    setFinancialEntries(updatedEntries);
    persistState(STORAGE_KEYS.FINANCIAL, updatedEntries);
    enqueueOutboxSet('pagamentos', entryId, newEntry, false);
  };

  const recordClientPaymentToSupplier = async (
    orderId: string,
    payment: {
      amount: number;
      date: string;
      status: ClientPaymentStatus;
      notes?: string;
      proofUrl?: string;
      responsiblePerson?: string;
      autoReleaseCommission?: boolean;
    }
  ): Promise<void> => {
    const order = ordersRef.current.find((o) => o.id === orderId);
    if (!order) return;

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const payAmount = Number(payment.amount);
    const shouldRelease =
      payment.autoReleaseCommission !== false &&
      (payment.status === 'pago_ao_fornecedor' || (payment.status === 'pagamento_parcial' && payAmount > 0));

    const nextFinancialStatus: FinancialStatus =
      payment.status === 'pago_ao_fornecedor'
        ? 'pago'
        : payment.status === 'pagamento_parcial'
        ? 'parcialmente_pago'
        : payment.status === 'aguardando_pagamento' || payment.status === 'em_atraso'
        ? 'pendente'
        : order.financialStatus || 'a_conferir';

    const expectedVersion = getOrderVersion(order);
    const orderUpdates: Partial<Order> = {
      clientPaymentStatus: payment.status,
      supplierReceivedAmount: payAmount,
      supplierReceivedDate: payment.date,
      clientPaymentNotes: payment.notes,
      proofDocumentUrl: payment.proofUrl,
      financialStatus: nextFinancialStatus,
      reconciliationStatus: order.reconciliationStatus || 'conferido',
      version: expectedVersion + 1,
      updatedAt: now,
      ...audit,
    };

    let commissionMovementToCreate: FinancialMovement | null = null;

    if (shouldRelease) {
      const calc = calculateOrderReceivable(order, productsRef.current);
      if (calc.hasCostConfigured && calc.receivableExpected > 0) {
        const targetReceived =
          payment.status === 'pago_ao_fornecedor'
            ? calc.receivableExpected
            : calc.saleAmount > 0
            ? Number((calc.receivableExpected * Math.min(1, payAmount / calc.saleAmount)).toFixed(2))
            : 0;
        const alreadyReceived = Number(order.commissionReceived || 0);
        const delta = Math.max(0, Number((targetReceived - alreadyReceived).toFixed(2)));

        if (delta > 0) {
          const pending = Math.max(0, Number((calc.receivableExpected - targetReceived).toFixed(2)));
          orderUpdates.commissionType = order.commissionType || calc.calculationType || 'margin';
          orderUpdates.commissionExpected = calc.receivableExpected;
          orderUpdates.commissionReceived = targetReceived;
          orderUpdates.commissionPending = pending;
          orderUpdates.commissionStatus =
            targetReceived >= calc.receivableExpected ? 'recebida' : 'parcialmente_recebida';

          const movementId = `mov_comissao_baixa_${order.orderNumber || order.id}_${Date.now()}`;
          commissionMovementToCreate = {
            id: movementId,
            userId: user?.uid || currentUserId,
            ...audit,
            orderId: order.id,
            orderNumber: order.orderNumber,
            clientId: order.clientId,
            clientName: order.clientShortName || order.clientName,
            supplierId: order.supplierId || 'forn_global_imports',
            supplierName:
              !order.supplierName || /global\s*imports/i.test(order.supplierName)
                ? 'Importador'
                : order.supplierName,
            type: 'recebimento_comissao',
            category: 'Comissão Liberada (Pagamento do Cliente)',
            description: `Comissão liberada Pedido #${order.orderNumber} (${
              order.clientShortName || order.clientName
            }) — Cliente pagou ${formatCurrency(payAmount)} ao fornecedor`,
            amount: delta,
            date: payment.date || now.split('T')[0],
            paymentMethod: 'Quitado ao Fornecedor',
            responsiblePerson: payment.responsiblePerson || profile?.displayName || 'Vendedor',
            proofUrl: payment.proofUrl,
            notes: payment.notes,
            createdAt: now,
          };
        }
      }
    }

    const updatedOrders = ordersRef.current.map((o) =>
      o.id === orderId ? { ...o, ...orderUpdates } : o
    );
    const updatedOrder = updatedOrders.find((o) => o.id === orderId);
    const updatedMovements = commissionMovementToCreate
      ? [commissionMovementToCreate, ...movementsRef.current]
      : movementsRef.current;

    if (user && accessStatus === 'authorized' && !isFirestoreWritesPausedForQuota()) {
      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'pedidos', orderId);
          const snap = await tx.get(orderRef);
          if (snap.exists()) {
            const serverData = snap.data() as Partial<Order>;
            const conflictCheck = checkOrderVersionConflict(expectedVersion, serverData);
            if (conflictCheck.conflict) {
              throw new OrderConflictError({
                orderId,
                orderNumber: order.orderNumber,
                expectedVersion,
                actualVersion: conflictCheck.serverVersion,
                updatedByName: conflictCheck.updatedByName,
                serverSnapshot: serverData,
              });
            }
          }
          if (firestoreOrderIdsRef.current?.has(orderId) || snap.exists()) {
            tx.update(orderRef, sanitizeFirestoreData(orderUpdates));
          } else {
            tx.set(orderRef, sanitizeFirestoreData(updatedOrder || order), { merge: true });
          }
          if (commissionMovementToCreate) {
            tx.set(
              doc(db, 'movimentacoes_financeiras', commissionMovementToCreate.id),
              sanitizeFirestoreData(commissionMovementToCreate)
            );
          }
        });
        clearFirestoreQuotaPaused();
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);
        persistState(STORAGE_KEYS.ORDERS, updatedOrders);
        if (commissionMovementToCreate) {
          movementsRef.current = updatedMovements;
          setFinancialMovements(updatedMovements);
          persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
        }
        const outboxKeys = [makeOutboxKey('pedidos', orderId)];
        if (commissionMovementToCreate) {
          outboxKeys.push(makeOutboxKey('movimentacoes_financeiras', commissionMovementToCreate.id));
        }
        dequeueOutboxKeys(outboxKeys);
        firestoreOrderIdsRef.current?.add(orderId);
        return;
      } catch (e) {
        if (e instanceof OrderConflictError) {
          mergeServerOrderLocally(orderId, e.serverSnapshot);
          throw e;
        }
        if (isFirestoreQuotaError(e)) {
          markFirestoreQuotaExhausted();
        } else {
          console.warn('Erro ao salvar pagamento do cliente em transação no Firestore:', e);
        }
      }
    }

    ordersRef.current = updatedOrders;
    setOrders(updatedOrders);
    persistState(STORAGE_KEYS.ORDERS, updatedOrders);
    if (updatedOrder) enqueueOutboxSet('pedidos', orderId, updatedOrder, true);
    if (commissionMovementToCreate) {
      movementsRef.current = updatedMovements;
      setFinancialMovements(updatedMovements);
      persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
      enqueueOutboxSet('movimentacoes_financeiras', commissionMovementToCreate.id, commissionMovementToCreate, false);
    }
  };

  const recordSupplierReconciliation = async (
    orderId: string,
    recon: { invoicedAmount: number; divergenceReason?: string; status: ReconciliationStatus; date: string; notes?: string; responsiblePerson?: string }
  ): Promise<void> => {
    const order = ordersRef.current.find((o) => o.id === orderId);
    if (!order) return;

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const invoiced = Number(recon.invoicedAmount);

    const calcAfterRecon = calculateOrderReceivable({ ...order, invoicedAmount: invoiced }, productsRef.current);
    const newExpected = calcAfterRecon.receivableExpected;
    const newPending = calcAfterRecon.receivablePending;

    const expectedVersion = getOrderVersion(order);
    const orderPatch = {
      invoicedAmount: invoiced,
      invoicedDivergenceReason: recon.divergenceReason,
      reconciliationStatus: recon.status,
      reconciliationDate: recon.date,
      reconciliationNotes: recon.notes,
      commissionExpected: newExpected,
      commissionPending: newPending,
      version: expectedVersion + 1,
      updatedAt: now,
      ...audit,
    };

    const updatedOrders = ordersRef.current.map((o) => (o.id === orderId ? { ...o, ...orderPatch } : o));
    const updatedOrder = updatedOrders.find((o) => o.id === orderId);

    const movementId = `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const newMovement: FinancialMovement = {
      id: movementId,
      userId: user?.uid || currentUserId,
      ...audit,
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientId: order.clientId,
      clientName: order.clientShortName || order.clientName,
      supplierId: order.supplierId,
      supplierName:
        !order.supplierName || /global\s*imports/i.test(order.supplierName)
          ? 'Importador'
          : order.supplierName,
      type: 'conferencia_faturamento',
      category: 'Conferência de Faturamento',
      description: `Conferência Fornecedor ↔ Representação ref. Pedido #${order.orderNumber}: faturado R$ ${invoiced.toFixed(2)} (venda R$ ${order.totalAmount.toFixed(2)}) - Status: ${recon.status}`,
      amount: invoiced,
      date: recon.date || now.split('T')[0],
      responsiblePerson: recon.responsiblePerson || profile?.displayName || 'Vendedor',
      notes: recon.divergenceReason ? `Divergência: ${recon.divergenceReason}. ${recon.notes || ''}` : recon.notes,
      createdAt: now,
    };

    const updatedMovements = [newMovement, ...movementsRef.current];

    if (user && accessStatus === 'authorized' && !isFirestoreWritesPausedForQuota()) {
      try {
        await runTransaction(db, async (tx) => {
          const orderRef = doc(db, 'pedidos', orderId);
          const snap = await tx.get(orderRef);
          if (snap.exists()) {
            const serverData = snap.data() as Partial<Order>;
            const conflictCheck = checkOrderVersionConflict(expectedVersion, serverData);
            if (conflictCheck.conflict) {
              throw new OrderConflictError({
                orderId,
                orderNumber: order.orderNumber,
                expectedVersion,
                actualVersion: conflictCheck.serverVersion,
                updatedByName: conflictCheck.updatedByName,
                serverSnapshot: serverData,
              });
            }
          }
          if (firestoreOrderIdsRef.current?.has(orderId) || snap.exists()) {
            tx.update(orderRef, sanitizeFirestoreData(orderPatch));
          } else {
            tx.set(orderRef, sanitizeFirestoreData(updatedOrder || order), { merge: true });
          }
          tx.set(doc(db, 'movimentacoes_financeiras', movementId), sanitizeFirestoreData(newMovement));
        });
        clearFirestoreQuotaPaused();
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);
        persistState(STORAGE_KEYS.ORDERS, updatedOrders);
        movementsRef.current = updatedMovements;
        setFinancialMovements(updatedMovements);
        persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
        dequeueOutboxKeys([
          makeOutboxKey('pedidos', orderId),
          makeOutboxKey('movimentacoes_financeiras', movementId),
        ]);
        firestoreOrderIdsRef.current?.add(orderId);
        return;
      } catch (e) {
        if (e instanceof OrderConflictError) {
          mergeServerOrderLocally(orderId, e.serverSnapshot);
          throw e;
        }
        if (isFirestoreQuotaError(e)) {
          markFirestoreQuotaExhausted();
        } else {
          console.warn('Erro ao salvar conferência em transação no Firestore:', e);
        }
      }
    }

    ordersRef.current = updatedOrders;
    setOrders(updatedOrders);
    persistState(STORAGE_KEYS.ORDERS, updatedOrders);
    if (updatedOrder) enqueueOutboxSet('pedidos', orderId, updatedOrder, true);
    movementsRef.current = updatedMovements;
    setFinancialMovements(updatedMovements);
    persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);
    enqueueOutboxSet('movimentacoes_financeiras', movementId, newMovement, false);
  };

  const addExpense = async (expense: {
    description: string;
    category: string;
    amount: number;
    date: string;
    notes?: string;
    paymentMethod?: string;
    proofUrl?: string;
    orderId?: string;
    orderNumber?: string;
    clientId?: string;
    clientName?: string;
  }): Promise<string> => {
    const movementId = `mov_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const entryId = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const numericAmount = Number(Number(expense.amount).toFixed(2));
    const newMovement: FinancialMovement = {
      id: movementId,
      userId: user?.uid || currentUserId,
      ...audit,
      type: 'despesa_operacional',
      category: expense.category,
      description: expense.description,
      amount: numericAmount,
      date: expense.date || now.split('T')[0],
      paymentMethod: expense.paymentMethod || 'Dinheiro/PIX',
      responsiblePerson: profile?.displayName || 'Vendedor',
      notes: expense.notes,
      ...(expense.proofUrl ? { proofUrl: expense.proofUrl } : {}),
      ...(expense.orderId ? { orderId: expense.orderId } : {}),
      ...(expense.orderNumber ? { orderNumber: expense.orderNumber } : {}),
      ...(expense.clientId ? { clientId: expense.clientId } : {}),
      ...(expense.clientName ? { clientName: expense.clientName } : {}),
      createdAt: now,
    };

    const updatedMovements = [newMovement, ...movementsRef.current];
    movementsRef.current = updatedMovements;
    setFinancialMovements(updatedMovements);
    persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);

    let updatedLinkedOrder: Order | undefined;
    let linkedOrderPatch: Record<string, any> | undefined;
    if (expense.orderId) {
      const targetOrder = ordersRef.current.find((o) => o.id === expense.orderId);
      if (targetOrder) {
        const orderExpensesTotal = Number(
          updatedMovements
            .filter(
              (m) =>
                m.type === 'despesa_operacional' &&
                (m.orderId === expense.orderId ||
                  (targetOrder.orderNumber && m.orderNumber === targetOrder.orderNumber))
            )
            .reduce((sum, m) => sum + (Number(m.amount) || 0), 0)
            .toFixed(2)
        );
        linkedOrderPatch = {
          ...audit,
          operationalCost: orderExpensesTotal,
          operationalCostCategory: expense.category,
          operationalCostNotes: expense.description,
          updatedAt: now,
        };
        const updatedOrders = ordersRef.current.map((o) =>
          o.id === expense.orderId ? { ...o, ...linkedOrderPatch } : o
        );
        ordersRef.current = updatedOrders;
        setOrders(updatedOrders);
        persistState(STORAGE_KEYS.ORDERS, updatedOrders);
        updatedLinkedOrder = updatedOrders.find((o) => o.id === expense.orderId);
      }
    }

    const newEntry: FinancialEntry = {
      id: entryId,
      userId: user?.uid || currentUserId,
      ...audit,
      type: 'expense',
      category: expense.category,
      description: expense.description,
      amount: numericAmount,
      dueDate: expense.date,
      paymentDate: expense.date,
      status: 'paid',
      orderId: expense.orderId,
      customerName: expense.clientName,
      notes: expense.notes,
      createdAt: now,
      updatedAt: now,
    };

    const updatedEntries = [newEntry, ...entriesRef.current];
    entriesRef.current = updatedEntries;
    setFinancialEntries(updatedEntries);
    persistState(STORAGE_KEYS.FINANCIAL, updatedEntries);

    enqueueOutboxSet('movimentacoes_financeiras', movementId, newMovement, false);
    enqueueOutboxSet('pagamentos', entryId, newEntry, false);
    const expenseOutboxKeys = [
      makeOutboxKey('movimentacoes_financeiras', movementId),
      makeOutboxKey('pagamentos', entryId),
    ];
    if (expense.orderId && updatedLinkedOrder) {
      enqueueOutboxSet('pedidos', expense.orderId, updatedLinkedOrder, true);
      expenseOutboxKeys.push(makeOutboxKey('pedidos', expense.orderId));
    }

    if (user && accessStatus === 'authorized') {
      try {
        const batchOps: BatchOp[] = [
          { type: 'set', ref: doc(db, 'movimentacoes_financeiras', movementId), data: newMovement },
          { type: 'set', ref: doc(db, 'pagamentos', entryId), data: newEntry },
        ];
        if (expense.orderId && linkedOrderPatch) {
          batchOps.push(
            firestoreOrderIdsRef.current?.has(expense.orderId)
              ? { type: 'update', ref: doc(db, 'pedidos', expense.orderId), data: linkedOrderPatch }
              : { type: 'set', ref: doc(db, 'pedidos', expense.orderId), data: updatedLinkedOrder, options: { merge: true } }
          );
        }
        const ok = await safeCommitBatch(batchOps);
        if (ok) dequeueOutboxKeys(expenseOutboxKeys);
      } catch (e) {
        console.warn('Erro ao salvar despesa em lote no Firestore:', e);
      }
    }

    return movementId;
  };

  const updateExpense = async (
    movementId: string,
    expense: {
      description: string;
      category: string;
      amount: number;
      date: string;
      notes?: string;
      paymentMethod?: string;
      proofUrl?: string;
      orderId?: string;
      orderNumber?: string;
      clientId?: string;
      clientName?: string;
    }
  ): Promise<void> => {
    const existing = movementsRef.current.find((m) => m.id === movementId);
    if (!existing) return;

    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const numericAmount = Number(Number(expense.amount).toFixed(2));
    const nextProofUrl = expense.proofUrl?.trim() || undefined;

    if (existing.proofUrl && existing.proofUrl !== nextProofUrl) {
      void deleteMediaByUrl(existing.proofUrl);
    }

    const updatedMovement: FinancialMovement = {
      ...existing,
      ...audit,
      category: expense.category,
      description: expense.description,
      amount: numericAmount,
      date: expense.date || existing.date || now.split('T')[0],
      paymentMethod: expense.paymentMethod || existing.paymentMethod || 'Dinheiro/PIX',
      notes: expense.notes,
      proofUrl: nextProofUrl,
      orderId: expense.orderId || undefined,
      orderNumber: expense.orderNumber || undefined,
      clientId: expense.clientId || undefined,
      clientName: expense.clientName || undefined,
    };

    const updatedMovements = movementsRef.current.map((m) =>
      m.id === movementId ? updatedMovement : m
    );
    movementsRef.current = updatedMovements;
    setFinancialMovements(updatedMovements);
    persistState(STORAGE_KEYS.MOVEMENTS, updatedMovements);

    const batchOps: BatchOp[] = [
      {
        type: 'set',
        ref: doc(db, 'movimentacoes_financeiras', movementId),
        data: updatedMovement,
        options: { merge: true },
      },
    ];
    enqueueOutboxSet('movimentacoes_financeiras', movementId, updatedMovement, true);
    const outboxKeys = [makeOutboxKey('movimentacoes_financeiras', movementId)];

    const matchingEntry = entriesRef.current.find(
      (f) =>
        f.type === 'expense' &&
        Math.abs((Number(f.amount) || 0) - (Number(existing.amount) || 0)) < 0.01 &&
        (f.description || '').trim() === (existing.description || '').trim() &&
        (f.paymentDate || f.dueDate || '').slice(0, 10) === (existing.date || '').slice(0, 10)
    );
    if (matchingEntry) {
      const updatedEntry: FinancialEntry = {
        ...matchingEntry,
        ...audit,
        category: expense.category,
        description: expense.description,
        amount: numericAmount,
        dueDate: updatedMovement.date,
        paymentDate: updatedMovement.date,
        orderId: expense.orderId || undefined,
        customerName: expense.clientName || undefined,
        notes: expense.notes,
        updatedAt: now,
      };
      const nextEntries = entriesRef.current.map((f) =>
        f.id === matchingEntry.id ? updatedEntry : f
      );
      entriesRef.current = nextEntries;
      setFinancialEntries(nextEntries);
      persistState(STORAGE_KEYS.FINANCIAL, nextEntries);
      batchOps.push({
        type: 'set',
        ref: doc(db, 'pagamentos', matchingEntry.id),
        data: updatedEntry,
        options: { merge: true },
      });
      enqueueOutboxSet('pagamentos', matchingEntry.id, updatedEntry, true);
      outboxKeys.push(makeOutboxKey('pagamentos', matchingEntry.id));
    }

    const affectedOrderIds = new Set<string>();
    if (existing.orderId) affectedOrderIds.add(existing.orderId);
    if (expense.orderId) affectedOrderIds.add(expense.orderId);

    if (affectedOrderIds.size > 0) {
      let nextOrders = ordersRef.current;
      for (const ordId of affectedOrderIds) {
        const targetOrder = nextOrders.find((o) => o.id === ordId);
        if (!targetOrder) continue;
        const orderMovs = updatedMovements.filter(
          (m) =>
            m.type === 'despesa_operacional' &&
            (m.orderId === ordId ||
              (targetOrder.orderNumber && m.orderNumber === targetOrder.orderNumber))
        );
        const orderTotal = Number(
          orderMovs.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)
        );
        const orderPatch = {
          ...audit,
          operationalCost: orderTotal,
          operationalCostCategory: orderTotal > 0 ? orderMovs[0]?.category || '' : '',
          operationalCostNotes:
            orderTotal > 0
              ? orderMovs.map((m) => m.description).filter(Boolean).join(' | ')
              : '',
          updatedAt: now,
        };
        nextOrders = nextOrders.map((o) => (o.id === ordId ? { ...o, ...orderPatch } : o));
        const updatedOrd = nextOrders.find((o) => o.id === ordId);
        if (updatedOrd) {
          enqueueOutboxSet('pedidos', ordId, updatedOrd, true);
          outboxKeys.push(makeOutboxKey('pedidos', ordId));
          batchOps.push(
            firestoreOrderIdsRef.current?.has(ordId)
              ? { type: 'update', ref: doc(db, 'pedidos', ordId), data: orderPatch }
              : { type: 'set', ref: doc(db, 'pedidos', ordId), data: updatedOrd, options: { merge: true } }
          );
        }
      }
      ordersRef.current = nextOrders;
      setOrders(nextOrders);
      persistState(STORAGE_KEYS.ORDERS, nextOrders);
    }

    if (user && accessStatus === 'authorized') {
      try {
        const ok = await safeCommitBatch(batchOps);
        if (ok) dequeueOutboxKeys(outboxKeys);
      } catch (e) {
        console.warn('Erro ao atualizar despesa em lote no Firestore:', e);
      }
    }
  };

  const deleteFinancialMovement = async (id: string): Promise<void> => {
    if (user && !isAdmin) {
      throw new Error('Somente administradores podem excluir movimentações financeiras.');
    }
    const targetMov = movementsRef.current.find((m) => m.id === id);
    if (targetMov?.proofUrl) {
      void deleteMediaByUrl(targetMov.proofUrl);
    }
    const updated = movementsRef.current.filter((m) => m.id !== id);
    movementsRef.current = updated;
    setFinancialMovements(updated);
    persistState(STORAGE_KEYS.MOVEMENTS, updated);

    const batchOps: BatchOp[] = [
      { type: 'delete', ref: doc(db, 'movimentacoes_financeiras', id) },
    ];
    enqueueOutboxDelete('movimentacoes_financeiras', id);
    const keysToDequeue = [makeOutboxKey('movimentacoes_financeiras', id)];

    if (targetMov && targetMov.type === 'recebimento_comissao') {
      const matchingEntry = entriesRef.current.find(
        (f) =>
          f.type === 'commission' &&
          f.status === 'received' &&
          Math.abs((Number(f.amount) || 0) - (Number(targetMov.amount) || 0)) < 0.01 &&
          ((targetMov.orderId && f.orderId === targetMov.orderId) ||
            (f.paymentDate || f.dueDate || '').slice(0, 10) === (targetMov.date || '').slice(0, 10))
      );
      if (matchingEntry) {
        const nextEntries = entriesRef.current.filter((f) => f.id !== matchingEntry.id);
        entriesRef.current = nextEntries;
        setFinancialEntries(nextEntries);
        persistState(STORAGE_KEYS.FINANCIAL, nextEntries);
        batchOps.push({ type: 'delete', ref: doc(db, 'pagamentos', matchingEntry.id) });
        enqueueOutboxDelete('pagamentos', matchingEntry.id);
        keysToDequeue.push(makeOutboxKey('pagamentos', matchingEntry.id));
      }

      const targetOrder = ordersRef.current.find(
        (o) =>
          (targetMov.orderId && o.id === targetMov.orderId) ||
          (targetMov.orderNumber && o.orderNumber === targetMov.orderNumber)
      );
      if (targetOrder) {
        const now = new Date().toISOString();
        const audit = getAuditMetadata();
        const currentReceived = Number(targetOrder.commissionReceived || 0);
        const nextReceived = Math.max(
          0,
          Number((currentReceived - (Number(targetMov.amount) || 0)).toFixed(2))
        );
        const calcAfterReversal = calculateOrderReceivable(
          { ...targetOrder, commissionReceived: nextReceived },
          productsRef.current
        );
        const nextStatus: CommissionStatus = !calcAfterReversal.hasCostConfigured
          ? 'nao_configurada'
          : calcAfterReversal.receivableExpected > 0 && nextReceived >= calcAfterReversal.receivableExpected
          ? 'recebida'
          : nextReceived > 0
          ? 'parcialmente_recebida'
          : 'a_receber';

        const orderPatch = {
          ...audit,
          commissionReceived: nextReceived,
          commissionPending: calcAfterReversal.receivablePending,
          commissionStatus: nextStatus,
          version: getOrderVersion(targetOrder) + 1,
          updatedAt: now,
        };
        const nextOrders = ordersRef.current.map((o) =>
          o.id === targetOrder.id ? { ...o, ...orderPatch } : o
        );
        ordersRef.current = nextOrders;
        setOrders(nextOrders);
        persistState(STORAGE_KEYS.ORDERS, nextOrders);
        const updatedOrd = nextOrders.find((o) => o.id === targetOrder.id);
        if (updatedOrd) {
          enqueueOutboxSet('pedidos', targetOrder.id, updatedOrd, true);
          keysToDequeue.push(makeOutboxKey('pedidos', targetOrder.id));
        }
        batchOps.push(
          firestoreOrderIdsRef.current?.has(targetOrder.id)
            ? { type: 'update', ref: doc(db, 'pedidos', targetOrder.id), data: orderPatch }
            : { type: 'set', ref: doc(db, 'pedidos', targetOrder.id), data: updatedOrd, options: { merge: true } }
        );
      }
    }

    if (targetMov && targetMov.type === 'despesa_operacional') {
      const matchingEntry = entriesRef.current.find(
        (f) =>
          f.type === 'expense' &&
          Math.abs((Number(f.amount) || 0) - (Number(targetMov.amount) || 0)) < 0.01 &&
          (f.description || '').trim() === (targetMov.description || '').trim() &&
          (f.paymentDate || f.dueDate || '').slice(0, 10) === (targetMov.date || '').slice(0, 10)
      );
      if (matchingEntry) {
        const nextEntries = entriesRef.current.filter((f) => f.id !== matchingEntry.id);
        entriesRef.current = nextEntries;
        setFinancialEntries(nextEntries);
        persistState(STORAGE_KEYS.FINANCIAL, nextEntries);
        batchOps.push({ type: 'delete', ref: doc(db, 'pagamentos', matchingEntry.id) });
        enqueueOutboxDelete('pagamentos', matchingEntry.id);
        keysToDequeue.push(makeOutboxKey('pagamentos', matchingEntry.id));
      }

      if (targetMov.orderId) {
        const now = new Date().toISOString();
        const targetOrder = ordersRef.current.find((o) => o.id === targetMov.orderId);
        if (targetOrder) {
          const remainingMovs = updated.filter(
            (m) =>
              m.type === 'despesa_operacional' &&
              (m.orderId === targetMov.orderId ||
                (targetOrder.orderNumber && m.orderNumber === targetOrder.orderNumber))
          );
          const remainingTotal = Number(
            remainingMovs.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)
          );
          const audit = getAuditMetadata();
          const orderPatch = {
            ...audit,
            operationalCost: remainingTotal,
            operationalCostCategory: remainingTotal > 0 ? remainingMovs[0]?.category || '' : '',
            operationalCostNotes:
              remainingTotal > 0
                ? remainingMovs.map((m) => m.description).filter(Boolean).join(' | ')
                : '',
            updatedAt: now,
          };
          const nextOrders = ordersRef.current.map((o) =>
            o.id === targetMov.orderId ? { ...o, ...orderPatch } : o
          );
          ordersRef.current = nextOrders;
          setOrders(nextOrders);
          persistState(STORAGE_KEYS.ORDERS, nextOrders);
          const updatedOrd = nextOrders.find((o) => o.id === targetMov.orderId);
          if (updatedOrd) {
            enqueueOutboxSet('pedidos', targetMov.orderId, updatedOrd, true);
            keysToDequeue.push(makeOutboxKey('pedidos', targetMov.orderId));
          }
          batchOps.push(
            firestoreOrderIdsRef.current?.has(targetMov.orderId)
              ? { type: 'update', ref: doc(db, 'pedidos', targetMov.orderId), data: orderPatch }
              : { type: 'set', ref: doc(db, 'pedidos', targetMov.orderId), data: updatedOrd, options: { merge: true } }
          );
        }
      }
    }

    if (user && accessStatus === 'authorized') {
      try {
        const ok = await safeCommitBatch(batchOps);
        if (ok) dequeueOutboxKeys(keysToDequeue);
      } catch (e) {
        console.warn('Erro ao remover movimentação em lote do Firestore:', e);
      }
    }
  };

  // BATCH IMPORTERS
  const importBatchClients = async (items: Omit<Client, 'id' | 'createdAt' | 'updatedAt'>[]): Promise<number> => {
    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const newClients: Client[] = items.map((item, idx) => ({
      ...item,
      id: `cli_imp_${Date.now()}_${idx}`,
      userId: user?.uid || currentUserId,
      ...audit,
      createdAt: now,
      updatedAt: now,
    }));

    const updated = [...newClients, ...customersRef.current];
    customersRef.current = updated;
    setCustomers(updated);
    persistState(STORAGE_KEYS.CUSTOMERS, updated);
    newClients.forEach((c) => enqueueOutboxSet('clientes', c.id, c, false));

    if (user && accessStatus === 'authorized') {
      try {
        const ops: BatchOp[] = newClients.map((client) => ({
          type: 'set',
          ref: doc(db, 'clientes', client.id),
          data: client,
        }));
        const ok = await safeCommitBatch(ops);
        if (ok) {
          dequeueOutboxKeys(newClients.map((c) => makeOutboxKey('clientes', c.id)));
          newClients.forEach((c) => firestoreClientIdsRef.current?.add(c.id));
        }
      } catch (e) {
        console.warn('Erro ao salvar lote de clientes importados:', e);
      }
    }
    return newClients.length;
  };

  const importBatchProducts = async (items: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>[]): Promise<number> => {
    const now = new Date().toISOString();
    const audit = getAuditMetadata();
    const newProducts: Product[] = items.map((item, idx) => ({
      ...item,
      id: `prd_imp_${Date.now()}_${idx}`,
      userId: user?.uid || currentUserId,
      ...audit,
      createdAt: now,
      updatedAt: now,
    }));

    const updated = [...newProducts, ...products];
    setProducts(updated);
    persistState(STORAGE_KEYS.PRODUCTS, updated);
    newProducts.forEach((p) => enqueueOutboxSet('produtos', p.id, p, false));

    if (user && accessStatus === 'authorized') {
      try {
        const ops: BatchOp[] = newProducts.map((product) => ({
          type: 'set',
          ref: doc(db, 'produtos', product.id),
          data: product,
        }));
        const ok = await safeCommitBatch(ops);
        if (ok) {
          dequeueOutboxKeys(newProducts.map((p) => makeOutboxKey('produtos', p.id)));
          newProducts.forEach((p) => firestoreProductIdsRef.current?.add(p.id));
          if (isAdmin) {
            void syncPublicStorefrontCatalog(user.uid, updated);
          }
        }
      } catch (e) {
        console.warn('Erro ao salvar lote de produtos importados:', e);
      }
    }
    return newProducts.length;
  };

  // FORMAT SUPPLIER WHATSAPP ORDER DISPATCH
  const generateSupplierOrderText = (order: Order): string => {
    const customer = customers.find((c) => c.id === order.clientId || c.id === order.customerId);
    const sellerCompany = order.representativeCompany || 'Seu Fornecedor';
    const supplier =
      !order.supplierName || /global\s*imports/i.test(order.supplierName)
        ? 'Importador'
        : order.supplierName;
    const rawContact = order.commercialContact || '';
    const contact = /hewerton/i.test(rawContact) ? '' : rawContact.trim();

    const itemsFormatted = order.items
      .map((it, idx) => {
        const unit = it.unit || 'duzia';
        const pack = it.packQuantity || (unit === 'dezena' ? 10 : unit === 'caixa' ? 600 : unit === 'unidade' ? 1 : 12);
        const extraUnits = unit === 'duzia' || unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
        const totalPieces = it.totalPieces || Math.max(1, it.quantity * pack + extraUnits);
        const adjText =
          extraUnits > 0 ? ` + ${extraUnits} un` : extraUnits < 0 ? ` - ${Math.abs(extraUnits)} un` : '';

        let qtyText = `${it.quantity} dúzia(s)${adjText} (${totalPieces} peças)`;
        let pricingText = '';

        if (unit === 'unidade') {
          qtyText = `${it.quantity} ${it.quantity === 1 ? 'unidade' : 'unidades'} (${totalPieces} peças)`;
          pricingText = `R$ ${(it.pricePerPiece || it.unitPrice).toFixed(2)} / peça`;
        } else if (unit === 'dezena') {
          qtyText = `${it.quantity} ${it.quantity === 1 ? 'dezena' : 'dezenas'}${adjText} (${totalPieces} peças)`;
          pricingText =
            it.pricingBasis === 'piece' && it.pricePerPiece
              ? `R$ ${it.pricePerPiece.toFixed(2)} / peça (equiv. R$ ${it.unitPrice.toFixed(2)} / dezena)`
              : `R$ ${it.unitPrice.toFixed(2)} / dezena (equiv. R$ ${(it.unitPrice / pack).toFixed(2)} / peça)`;
        } else if (unit === 'caixa') {
          qtyText = `${it.quantity} ${it.quantity === 1 ? 'caixa' : 'caixas'} (${totalPieces} peças)`;
          pricingText = `R$ ${it.unitPrice.toFixed(2)} / caixa`;
        } else {
          pricingText =
            it.pricingBasis === 'piece' && it.pricePerPiece
              ? `R$ ${it.pricePerPiece.toFixed(2)} / peça (equiv. R$ ${(it.pricePerDozen || it.unitPrice).toFixed(2)} / dz)`
              : `R$ ${(it.pricePerDozen || it.unitPrice).toFixed(2)} / dúzia`;
        }

        const displayName = resolveOrderItemDisplayName(it, productsRef.current);

        return (
          `🔹 *${idx + 1}. ${displayName}*\n` +
          `   Cód/SKU: *${it.code || '-'}*\n` +
          `   Quantidade: *${qtyText}*\n` +
          `   Preço Negociado: *${pricingText}*\n` +
          `   Subtotal: *R$ ${it.subtotal.toFixed(2)}*`
        );
      })
      .join('\n\n');

    const addressText =
      order.deliveryAddress ||
      (customer?.deliveryLocation ? `${customer.deliveryLocation} - ${customer.referencePoint || ''}` : '') ||
      order.customerCity ||
      'A combinar no polo comercial';

    const clientTitle =
      order.clientShortName && order.clientName
        ? `${order.clientName} (${order.clientShortName})`
        : order.customerName || order.clientName || 'Cliente';

    const tierText =
      order.priceTier === 'galpao'
        ? 'Preço Galpão'
        : order.priceTier === 'lojista'
        ? 'Preço Lojista'
        : 'Tabela Padrão';

    return (
      `📦 *NOVO PEDIDO DE VENDA - ENCAMINHAMENTO PARA FATURAMENTO E ENTREGA*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🏢 *Empresa de Representação:* ${sellerCompany}\n` +
      `🏭 *Empresa Fornecedora:* ${supplier}\n` +
      (contact ? `👤 *Contato Comercial:* ${contact}\n` : '') +
      `📄 *Pedido Nº:* ${order.orderNumber}\n` +
      `🏷️ *Tabela Aplicada:* ${tierText}\n` +
      `📅 *Data do Pedido:* ${order.orderDate || new Date(order.createdAt).toLocaleDateString('pt-BR')}\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🏪 *DADOS DO CLIENTE / COMPRADOR:*\n` +
      `• *Razão Social:* ${clientTitle}\n` +
      (order.clientCnpj || customer?.document ? `• *CNPJ/CPF:* ${order.clientCnpj || customer?.document}\n` : '') +
      `• *Cidade / Polo:* ${order.clientCity || customer?.city || 'Caruaru - PE'}\n` +
      `• *Local de Entrega:* ${addressText}\n` +
      (order.referencePoint || customer?.referencePoint ? `• *Ponto de Referência:* ${order.referencePoint || customer?.referencePoint}\n` : '') +
      (customer?.phone || order.clientPhone || order.customerPhone ? `• *Contato:* ${customer?.phone || order.clientPhone || order.customerPhone}\n` : '') +
      `\n` +
      `📋 *ITENS DO PEDIDO:*\n` +
      `${itemsFormatted}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `💰 *VALOR TOTAL DO PEDIDO: R$ ${order.totalAmount.toFixed(2)}*\n` +
      `💳 *Forma de Pagamento:* ${order.paymentMethod || 'A combinar com fornecedor'}\n` +
      `⏳ *Status Financeiro:* ${order.financialStatus === 'a_conferir' ? 'A conferir' : order.financialStatus}\n` +
      (order.notes ? `📝 *Observações:* ${order.notes}\n` : '') +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `✅ *Favor confirmar o recebimento, faturamento e programação de despacho.*`
    );
  };

  const syncWhatsAppReconciliationData = async (): Promise<{
    updatedOrders: number;
    addedMovements: number;
    liberatedCommissionAmount: number;
    cleanedLegacyMovements: number;
    syncedToFirebase: boolean;
  }> => {
    const targetUserId = user?.uid || currentUserId;
    const audit = getAuditMetadata();
    const now = new Date().toISOString();
    let updatedOrders = 0;
    const ordersChangedIds = new Set<string>();

    const updatedOrderList: Order[] = orders.map((ord) => {
      const num = (ord.orderNumber || '').toString().trim();
      const patch = WHATSAPP_RECONCILIATION_PATCHES[num];
      let nextOrd: Order = ord;

      const isUntouchedOrder =
        (!ord.clientPaymentStatus || ord.clientPaymentStatus === 'a_conferir') &&
        !(Number(ord.supplierReceivedAmount || 0) > 0);

      if (patch && isUntouchedOrder) {
        updatedOrders += 1;
        ordersChangedIds.add(ord.id);
        nextOrd = {
          ...nextOrd,
          userId: nextOrd.userId && nextOrd.userId !== 'vendedor-principal' ? nextOrd.userId : targetUserId,
          ...audit,
          clientPaymentStatus: patch.clientPaymentStatus,
          financialStatus: patch.financialStatus,
          supplierReceivedAmount: patch.supplierReceivedAmount,
          ...(patch.supplierReceivedDate ? { supplierReceivedDate: patch.supplierReceivedDate } : {}),
          ...(patch.proofDocumentUrl ? { proofDocumentUrl: patch.proofDocumentUrl } : {}),
          clientPaymentNotes: patch.clientPaymentNotes,
          reconciliationStatus: patch.reconciliationStatus,
          invoicedAmount: patch.invoicedAmount,
          reconciliationDate: patch.reconciliationDate,
          reconciliationNotes: patch.reconciliationNotes,
          updatedAt: now,
        };
      }

      // Liberar comissão de qualquer pedido ativo já pago ao fornecedor que ainda esteja com recebido === 0
      const isCancelled = nextOrd.orderStatus === 'cancelado' || nextOrd.status === 'cancelled';
      if (!isCancelled) {
        const calc = calculateOrderReceivable(nextOrd, products);
        if (nextOrd.clientPaymentStatus === 'pago_ao_fornecedor') {
          const targetCommission =
            patch && (patch.liberatedCommissionAmount || 0) > 0
              ? Number(patch.liberatedCommissionAmount)
              : calc.receivableExpected;
          if (targetCommission > 0 && (nextOrd.commissionReceived || 0) < targetCommission) {
            if (!ordersChangedIds.has(nextOrd.id)) {
              updatedOrders += 1;
              ordersChangedIds.add(nextOrd.id);
            }
            nextOrd = {
              ...nextOrd,
              userId: nextOrd.userId && nextOrd.userId !== 'vendedor-principal' ? nextOrd.userId : targetUserId,
              ...audit,
              commissionType: nextOrd.commissionType || calc.calculationType || 'margin',
              commissionExpected: calc.receivableExpected > 0 ? calc.receivableExpected : targetCommission,
              commissionReceived: targetCommission,
              commissionPending: 0,
              commissionStatus: 'recebida',
              updatedAt: now,
            };
          }
        } else if (
          nextOrd.clientPaymentStatus === 'pagamento_parcial' &&
          (nextOrd.supplierReceivedAmount || 0) > 0 &&
          calc.hasCostConfigured &&
          calc.receivableExpected > 0 &&
          calc.saleAmount > 0 &&
          (nextOrd.commissionReceived || 0) <= 0
        ) {
          const ratio = Math.min(1, Number(nextOrd.supplierReceivedAmount) / calc.saleAmount);
          const targetCommission = Number((calc.receivableExpected * ratio).toFixed(2));
          if (targetCommission > 0) {
            if (!ordersChangedIds.has(nextOrd.id)) {
              updatedOrders += 1;
              ordersChangedIds.add(nextOrd.id);
            }
            const pending = Math.max(0, Number((calc.receivableExpected - targetCommission).toFixed(2)));
            nextOrd = {
              ...nextOrd,
              userId: nextOrd.userId && nextOrd.userId !== 'vendedor-principal' ? nextOrd.userId : targetUserId,
              ...audit,
              commissionType: nextOrd.commissionType || calc.calculationType || 'margin',
              commissionExpected: calc.receivableExpected,
              commissionReceived: targetCommission,
              commissionPending: pending,
              commissionStatus: targetCommission >= calc.receivableExpected ? 'recebida' : 'parcialmente_recebida',
              updatedAt: now,
            };
          }
        }
      }

      return nextOrd;
    });

    setOrders(updatedOrderList);
    persistState(STORAGE_KEYS.ORDERS, updatedOrderList);

    const legacySet = new Set(LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS);
    const legacyIdsToDelete = new Set<string>();
    let cleanedLegacyMovements = 0;

    const cleanMovements = financialMovements.filter((m) => {
      const isLegacy = legacySet.has(m.id) || m.type === 'pagamento_cliente_fornecedor';
      if (isLegacy) {
        cleanedLegacyMovements += 1;
        legacyIdsToDelete.add(m.id);
        return false;
      }
      return true;
    });

    const newCommissionMovements = buildLiberatedCommissionMovementsForOrders(
      updatedOrderList,
      cleanMovements,
      targetUserId,
      products
    ).map((rm) => ({ ...rm, ...audit }));

    const existingMovMap = new Map(cleanMovements.map((m) => [m.id, m]));
    let addedMovements = 0;
    newCommissionMovements.forEach((rm) => {
      if (!existingMovMap.has(rm.id)) {
        addedMovements += 1;
      }
      existingMovMap.set(rm.id, rm);
    });

    const mergedMovements = Array.from(existingMovMap.values());
    setFinancialMovements(mergedMovements);
    persistState(STORAGE_KEYS.MOVEMENTS, mergedMovements);

    const liberatedCommissionAmount = Number(
      updatedOrderList
        .filter((o) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled')
        .reduce((sum, o) => sum + (o.commissionReceived || 0), 0)
        .toFixed(2)
    );

    let syncedToFirebase = false;
    if (user && accessStatus === 'authorized') {
      try {
        const ordersToSave = updatedOrderList.filter(
          (o) =>
            ordersChangedIds.has(o.id) ||
            Boolean(WHATSAPP_RECONCILIATION_PATCHES[(o.orderNumber || '').toString().trim()])
        );
        const ops: BatchOp[] = [
          ...ordersToSave.map((o) => ({
            type: 'set' as const,
            ref: doc(db, 'pedidos', o.id),
            data: o,
            options: { merge: true },
          })),
          ...newCommissionMovements.map((rm) => ({
            type: 'set' as const,
            ref: doc(db, 'movimentacoes_financeiras', rm.id),
            data: rm,
            options: { merge: true },
          })),
          ...Array.from(legacyIdsToDelete).map((legacyId) => ({
            type: 'delete' as const,
            ref: doc(db, 'movimentacoes_financeiras', legacyId),
          })),
        ];
        syncedToFirebase = await safeCommitBatch(ops);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'pedidos/movimentacoes_financeiras');
      }
    }

    return {
      updatedOrders,
      addedMovements,
      liberatedCommissionAmount,
      cleanedLegacyMovements,
      syncedToFirebase,
    };
  };

  const loadSampleDemoData = async () => {
    const targetUserId = user?.uid || currentUserId;
    const audit = getAuditMetadata();
    const s = getSeedSuppliers(targetUserId).map((item) => ({ ...item, ...audit }));
    const c = getSeedClients(targetUserId).map((item) => ({ ...item, ...audit }));
    const p = getSeedProducts(targetUserId).map((item) => ({ ...item, ...audit }));
    const o = getSeedOrders(targetUserId).map((item) => ({ ...item, ...audit }));
    const m = buildWhatsAppCommissionMovements(targetUserId).map((item) => ({ ...item, ...audit }));
    const legacySet = new Set(LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS);

    setSuppliers(s);
    customersRef.current = c;
    setCustomers(c);
    setProducts(p);
    setOrders(o);
    setFinancialMovements((prev) => {
      const cleanedPrev = prev.filter((item) => !legacySet.has(item.id) && item.type !== 'pagamento_cliente_fornecedor');
      const map = new Map(cleanedPrev.map((item) => [item.id, item]));
      m.forEach((item) => map.set(item.id, item));
      const combined = Array.from(map.values());
      persistState(STORAGE_KEYS.MOVEMENTS, combined);
      return combined;
    });

    persistState(STORAGE_KEYS.SUPPLIERS, s);
    persistState(STORAGE_KEYS.CUSTOMERS, c);
    persistState(STORAGE_KEYS.PRODUCTS, p);
    persistState(STORAGE_KEYS.ORDERS, o);

    if (user && accessStatus === 'authorized') {
      const ops: BatchOp[] = [
        ...s.map((item) => ({ type: 'set' as const, ref: doc(db, 'fornecedores', item.id), data: item, options: { merge: true } })),
        ...c.map((item) => ({ type: 'set' as const, ref: doc(db, 'clientes', item.id), data: item, options: { merge: true } })),
        ...p.map((item) => ({ type: 'set' as const, ref: doc(db, 'produtos', item.id), data: item, options: { merge: true } })),
        ...o.map((item) => ({ type: 'set' as const, ref: doc(db, 'pedidos', item.id), data: item, options: { merge: true } })),
        ...m.map((item) => ({ type: 'set' as const, ref: doc(db, 'movimentacoes_financeiras', item.id), data: item, options: { merge: true } })),
        ...LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS.map((legacyId) => ({
          type: 'delete' as const,
          ref: doc(db, 'movimentacoes_financeiras', legacyId),
        })),
        {
          type: 'set',
          ref: doc(db, 'workspace_meta', SHARED_WORKSPACE_ID),
          data: {
            workspaceId: SHARED_WORKSPACE_ID,
            seededInitialData: true,
            updatedAt: new Date().toISOString(),
          },
          options: { merge: true },
        },
      ];
      await safeCommitBatch(ops).catch(() => {});
    }
  };

  const clearAllDemoData = async () => {
    if (user && !isAdmin) {
      throw new Error('Apenas administradores da equipe podem limpar todos os dados.');
    }
    const prevSuppliers = [...suppliers];
    const prevCustomers = [...customers];
    const prevProducts = [...products];
    const prevOrders = [...orders];
    const prevEntries = [...financialEntries];
    const prevMovements = [...financialMovements];

    setSuppliers([]);
    customersRef.current = [];
    setCustomers([]);
    setProducts([]);
    setOrders([]);
    setFinancialEntries([]);
    setFinancialMovements([]);

    localStorage.removeItem(STORAGE_KEYS.SUPPLIERS);
    localStorage.removeItem(STORAGE_KEYS.CUSTOMERS);
    localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
    localStorage.removeItem(STORAGE_KEYS.ORDERS);
    localStorage.removeItem(STORAGE_KEYS.FINANCIAL);
    localStorage.removeItem(STORAGE_KEYS.MOVEMENTS);

    if (user && accessStatus === 'authorized') {
      const ops: BatchOp[] = [
        ...prevSuppliers.map((s) => ({ type: 'delete' as const, ref: doc(db, 'fornecedores', s.id) })),
        ...prevCustomers.map((c) => ({ type: 'delete' as const, ref: doc(db, 'clientes', c.id) })),
        ...prevProducts.map((p) => ({ type: 'delete' as const, ref: doc(db, 'produtos', p.id) })),
        ...prevOrders.map((o) => ({ type: 'delete' as const, ref: doc(db, 'pedidos', o.id) })),
        ...prevEntries.map((f) => ({ type: 'delete' as const, ref: doc(db, 'pagamentos', f.id) })),
        ...prevMovements.map((m) => ({ type: 'delete' as const, ref: doc(db, 'movimentacoes_financeiras', m.id) })),
      ];
      await safeCommitBatch(ops).catch(() => {});
    }
  };

  const exportWorkspaceBackupJson = (): string => {
    let storefrontConfig: unknown = null;
    try {
      storefrontConfig = loadLocalStorefrontConfig();
    } catch {
      storefrontConfig = null;
    }
    const payload = {
      backupVersion: '1.0',
      exportedAt: new Date().toISOString(),
      exportedByEmail: normalizeEmail(user?.email || profile?.email || ''),
      workspaceId: SHARED_WORKSPACE_ID,
      historyScope: isWindowedHistoryActive ? 'recent_90d' : 'all',
      historyCutoffDate: isWindowedHistoryActive ? historyCutoffDate : null,
      summary: {
        suppliers: suppliersRef.current.length,
        customers: customersRef.current.length,
        products: productsRef.current.length,
        orders: ordersRef.current.length,
        financialEntries: entriesRef.current.length,
        financialMovements: movementsRef.current.length,
      },
      data: {
        suppliers: suppliersRef.current,
        customers: customersRef.current,
        products: productsRef.current,
        orders: ordersRef.current,
        financialEntries: entriesRef.current,
        financialMovements: movementsRef.current,
        workspaceMeta: workspaceMetaRef.current,
        storefrontConfig,
      },
    };
    return JSON.stringify(payload, null, 2);
  };

  // Reactive metrics bound to real dataset (memoized; single calculateOrderReceivable pass per order)
  const metrics: DashboardMetrics = React.useMemo(() => {
    const activeOrders = orders.filter((o) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled');
    const cancelledOrders = orders.filter((o) => o.orderStatus === 'cancelado' || o.status === 'cancelled');

    const totalActiveOrders = activeOrders.length;
    const totalCancelledOrders = cancelledOrders.length;
    const totalOrders = totalActiveOrders; // Pedidos faturáveis ativos

    const totalActiveSales = activeOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
    const totalCancelledSales = cancelledOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    const totalActivePieces = activeOrders.reduce((sum, o) => sum + (o.totalPieces || 0), 0);
    const totalCancelledPieces = cancelledOrders.reduce((sum, o) => sum + (o.totalPieces || 0), 0);

    const ordersPendingSupplier = activeOrders.filter(
      (o) =>
        o.orderStatus === 'registrado' ||
        o.orderStatus === 'enviado_ao_fornecedor' ||
        o.status === 'draft' ||
        o.status === 'sent_to_supplier'
    ).length;

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const todayStr = now.toISOString().split('T')[0];

    const isOrderInCurrentMonth = (order: Order): boolean => {
      if (order.orderStatus === 'cancelado' || order.status === 'cancelled') return false;
      const dateStr = order.orderDate || order.createdAt;
      if (!dateStr) return false;

      let d: Date | null = null;
      if (dateStr.includes('/')) {
        const parts = dateStr.split('/');
        if (parts.length === 3) {
          d = new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
        }
      } else {
        d = new Date(dateStr);
      }
      if (!d || isNaN(d.getTime())) return false;

      return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
    };

    // 1. Vendas Ativas no Mês: considera exclusivamente pedidos ativos do mês e ano atuais
    const totalSalesMonth = activeOrders
      .filter(isOrderInCurrentMonth)
      .reduce((sum, o) => sum + (o.totalAmount || 0), 0);

    // 2. Vendas Históricas Ativas: total acumulado de todos os pedidos ativos não cancelados
    const totalSalesHistorical = totalActiveSales;

    // Clientes e Produtos ativos
    const totalCustomers = customers.length;
    const activeProducts = products.filter((p) => p.status === 'active').length;

    // 3. Valores a Conferir e A Receber dos Clientes (descontando pagamentos parciais)
    const totalToVerify = Number(
      activeOrders
        .filter((o) => (o.clientPaymentStatus || o.financialStatus || 'a_conferir') === 'a_conferir')
        .reduce((sum, o) => sum + resolveOrderClientDebt(o).debtAmount, 0)
        .toFixed(2)
    );

    const totalToReceive = Number(
      activeOrders
        .reduce((sum, o) => sum + resolveOrderClientDebt(o).debtAmount, 0)
        .toFixed(2)
    );

    // CÁLCULO SEGURO VENDA - CUSTO (calculado apenas 1x por pedido ativo e reutilizado)
    let totalCostConfiguredOrders = 0;
    let totalCostUnconfiguredOrders = 0;
    let totalCommissionExpected = 0;
    let totalCommissionToReceive = 0;
    let totalCommissionMonth = 0;
    let totalCommissionOverdue = 0;
    let ordersCommissionReceivedSum = 0;
    const activeOrderIds = new Set<string>();
    const activeOrderNumbers = new Set<string>();

    for (const o of activeOrders) {
      activeOrderIds.add(o.id);
      if (o.orderNumber) activeOrderNumbers.add(o.orderNumber);
      const calc = calculateOrderReceivable(o, products);
      if (calc.hasCostConfigured) totalCostConfiguredOrders += 1;
      if (!calc.hasCostConfigured || calc.unconfiguredItemsCount > 0) {
        totalCostUnconfiguredOrders += 1;
      }
      totalCommissionExpected += calc.receivableExpected;
      totalCommissionToReceive += calc.receivablePending;
      ordersCommissionReceivedSum += o.commissionReceived || 0;

      if (isOrderInCurrentMonth(o)) {
        totalCommissionMonth += calc.receivableExpected;
      }
      const effectiveDueDate = o.commissionDueDate || o.paymentDueDate;
      if (calc.receivablePending > 0 && effectiveDueDate && effectiveDueDate < todayStr) {
        totalCommissionOverdue += calc.receivablePending;
      }
    }

    // Comissões Recebidas (fonte única: soma dos pedidos ativos + eventuais recebimentos avulsos sem pedido ativo)
    const standaloneCommissionMovementsSum = financialMovements
      .filter(
        (m) =>
          m.type === 'recebimento_comissao' &&
          (!m.orderId || !activeOrderIds.has(m.orderId)) &&
          (!m.orderNumber || !activeOrderNumbers.has(m.orderNumber))
      )
      .reduce((sum, m) => sum + (m.amount || 0), 0);
    const totalCommissionReceived = Number(
      (ordersCommissionReceivedSum + standaloneCommissionMovementsSum).toFixed(2)
    );

    // Despesas Operacionais de Campo (fonte única: Área D / financialMovements, com fallback legado apenas se vazia)
    const movementsExpensesSum = financialMovements
      .filter((m) => m.type === 'despesa_operacional')
      .reduce((sum, m) => sum + (m.amount || 0), 0);
    const entriesExpensesSum = financialEntries
      .filter((f) => f.type === 'expense')
      .reduce((sum, f) => sum + (f.amount || 0), 0);
    const totalExpenses = Number(
      (financialMovements.length > 0 ? movementsExpensesSum : entriesExpensesSum).toFixed(2)
    );

    // Resultado Líquido da Representação (Comissões Recebidas - Despesas de Campo)
    const netRevenue = Number((totalCommissionReceived - totalExpenses).toFixed(2));

    // Clientes com Pagamento Pendente ao Fornecedor
    const ordersPendingClientPayment = activeOrders.filter(
      (o) =>
        o.clientPaymentStatus === 'aguardando_pagamento' ||
        o.clientPaymentStatus === 'pagamento_parcial' ||
        o.clientPaymentStatus === 'em_atraso'
    ).length;

    // Pedidos Aguardando Confirmação Financeira (a conferir)
    const ordersAwaitingFinancialConfirmation = activeOrders.filter(
      (o) => o.clientPaymentStatus === 'a_conferir' || o.financialStatus === 'a_conferir'
    ).length;

    const totalCommissionPending = totalCommissionToReceive;

    const recentOrders = [...orders]
      .sort((a, b) => {
        const timeDiff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        if (timeDiff !== 0) return timeDiff;
        return parseInt(b.orderNumber || '0', 10) - parseInt(a.orderNumber || '0', 10);
      })
      .slice(0, 10);

    return {
      totalOrders,
      ordersPendingSupplier,
      totalSalesMonth,
      totalSalesHistorical,
      totalCommissionMonth,
      totalCommissionPending,
      totalCustomers,
      activeProducts,
      totalToVerify,
      totalToReceive,
      recentOrders,
      // Etapa 04 Metrics:
      totalCommissionExpected,
      totalCommissionToReceive,
      totalCommissionReceived,
      totalCommissionOverdue,
      totalExpenses,
      netRevenue,
      ordersPendingClientPayment,
      ordersAwaitingFinancialConfirmation,
      // Auditoria e Venda - Custo:
      totalActiveOrders,
      totalCancelledOrders,
      totalActiveSales,
      totalCancelledSales,
      totalActivePieces,
      totalCancelledPieces,
      totalCostConfiguredOrders,
      totalCostUnconfiguredOrders,
    };
  }, [orders, customers.length, products, financialMovements, financialEntries]);

  const contextValue = React.useMemo<SalesContextType>(
    () => ({
      suppliers,
      customers,
      products,
      orders,
      financialEntries,
      financialMovements,
      metrics,
      loading,
      addSupplier,
      updateSupplier,
      toggleSupplierStatus,
      deleteSupplier,
      addCustomer,
      updateCustomer,
      toggleCustomerStatus,
      deleteCustomer,
      addProduct,
      updateProduct,
      toggleProductStatus,
      deleteProduct,
      addOrder,
      updateOrder,
      updateOrderStatus,
      duplicateOrder,
      cancelOrder,
      deleteOrder,
      getNextOrderNumber,
      reserveNextOrderNumber,
      addFinancialEntry,
      updateFinancialEntry,
      deleteFinancialEntry,
      configureOrderCommission,
      updateOrderCosts,
      fillOrderCostsFromCatalog,
      recordCommissionPayment,
      recordClientPaymentToSupplier,
      recordSupplierReconciliation,
      addExpense,
      updateExpense,
      deleteFinancialMovement,
      generateSupplierOrderText,
      importBatchClients,
      importBatchProducts,
      loadSampleDemoData,
      clearAllDemoData,
      syncWhatsAppReconciliationData,
      migrateWorkspaceData,
      exportWorkspaceBackupJson,
      historyScope,
      historyCutoffDate,
      isWindowedHistoryActive,
      isLoadingFullHistory,
      loadFullHistory,
      pendingSyncCount,
      pendingOutboxEntries,
      pendingOutboxOrderIds,
      flushOutbox,
      discardLocalOutboxItem,
      inspectCloudOrders,
      deleteSpecificCloudOrderDoc,
      unhideLocalDeletedOrderKey,
      forceCleanCloudResync,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      suppliers,
      customers,
      products,
      orders,
      financialEntries,
      financialMovements,
      metrics,
      loading,
      historyScope,
      historyCutoffDate,
      isWindowedHistoryActive,
      isLoadingFullHistory,
      pendingSyncCount,
      pendingOutboxEntries,
      pendingOutboxOrderIds,
      user,
      isAdmin,
    ]
  );

  return (
    <SalesContext.Provider value={contextValue}>
      {children}
    </SalesContext.Provider>
  );
};

export const useOptionalSales = () => useContext(SalesContext);

export const useSales = () => {
  const context = useContext(SalesContext);
  if (!context) {
    throw new Error('useSales must be used within a SalesProvider');
  }
  return context;
};
