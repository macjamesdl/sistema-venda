import type {
  Client,
  FinancialMovement,
  Fornecedor,
  Order,
  OrderStatus,
  Product,
} from '../types';
import {
  INITIAL_CLIENTS,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_SUPPLIERS,
} from './migration';
import {
  calculateOrderReceivable,
  getDefaultGalpaoPrice,
  getProductPackQuantity,
  LEGACY_PRODUCT_CODE_ALIASES,
  LEGACY_PRODUCT_ID_ALIASES,
} from './orderCalculations';
import {
  buildWhatsAppCommissionMovements,
  WHATSAPP_RECONCILIATION_PATCHES,
} from '../data/whatsappPaymentReconciliation';
import { formatCurrency } from './formatters';

export const getSeedSuppliers = (userId: string): Fornecedor[] => {
  const now = '2026-10-15T10:00:00.000Z';
  return INITIAL_SUPPLIERS.map((s) => ({
    ...s,
    userId,
    createdAt: now,
    updatedAt: now,
  }));
};

export const getSeedClients = (userId: string): Client[] => {
  const now = '2026-10-15T10:00:00.000Z';
  return INITIAL_CLIENTS.map((c) => ({
    ...c,
    userId,
    createdAt: now,
    updatedAt: now,
    addresses: [
      {
        id: `addr_${c.id}`,
        label: 'Local de Entrega Principal',
        street: c.deliveryLocation || 'Feira / Ponto Comercial',
        number: 'S/N',
        city: c.city,
        state: c.state,
        referencePoint: c.referencePoint,
        isDefault: true,
      },
    ],
  }));
};

export const getSeedProducts = (userId: string): Product[] => {
  const now = '2026-10-15T10:00:00.000Z';
  return INITIAL_PRODUCTS.map((p) => {
    const pack = getProductPackQuantity(p);
    const lojistaPrice = p.lojistaPrice ?? p.salePrice;
    const galpaoPrice = p.galpaoPrice ?? getDefaultGalpaoPrice(p.costPrice, pack);
    return {
      ...p,
      lojistaPrice,
      ...(galpaoPrice !== undefined ? { galpaoPrice } : {}),
      userId,
      createdAt: now,
      updatedAt: now,
    };
  });
};

export const mapOrderStatusToLegacy = (orderStatus?: OrderStatus): Order['status'] => {
  switch (orderStatus) {
    case 'enviado_ao_fornecedor':
    case 'sent_to_supplier':
      return 'sent_to_supplier';
    case 'confirmado':
    case 'confirmed':
      return 'confirmed';
    case 'em_transporte':
    case 'dispatched':
      return 'dispatched';
    case 'entregue':
    case 'delivered':
      return 'delivered';
    case 'cancelado':
    case 'cancelled':
      return 'cancelled';
    default:
      return 'draft';
  }
};

export const getSeedOrders = (userId: string): Order[] => {
  const now = '2026-10-15T10:00:00.000Z';
  return INITIAL_ORDERS.map((o) => ({
    ...o,
    userId,
    customerId: o.clientId,
    customerName: o.clientName,
    customerPhone: o.clientPhone || '',
    customerCity: o.clientCity,
    status: mapOrderStatusToLegacy(o.orderStatus),
    commissionType: o.commissionType || 'margin',
    createdAt: now,
    updatedAt: now,
  }));
};

const SEED_PRODUCTS_BY_ID = new Map(INITIAL_PRODUCTS.map((p) => [p.id, p]));
const SEED_ORDERS_BY_NUMBER = new Map(INITIAL_ORDERS.map((o) => [String(o.orderNumber).trim(), o]));

export const syncProductsWithEtapa12Catalog = (
  rawProducts: Product[],
  seedList: Product[],
  forceSkuBackfill: boolean
): { products: Product[]; changed: boolean; updatedIds: string[]; deletedIds: string[] } => {
  let changed = false;
  const updatedIds: string[] = [];
  const deletedIds: string[] = [];

  // Remove legacy duplicate prd_nl3k16 (consolidated into prd_nl5k16 / NL3K16)
  const filtered = rawProducts.filter((p) => {
    if (p.id === 'prd_nl3k16') {
      changed = true;
      deletedIds.push(p.id);
      return false;
    }
    return true;
  });

  const existingIds = new Set(filtered.map((p) => p.id));
  const existingCodes = new Set(filtered.map((p) => (p.code || '').trim().toUpperCase()));
  const missing = seedList.filter(
    (sp) => !existingIds.has(sp.id) && !existingCodes.has(sp.code.trim().toUpperCase())
  );

  const updatedExisting = filtered.map((p) => {
    const mappedId = LEGACY_PRODUCT_ID_ALIASES[(p.id || '').trim().toLowerCase()] || p.id;
    const seedById = seedList.find((s) => s.id === p.id || s.id === mappedId);
    const upperCode = (p.code || '').trim().toUpperCase();
    const mappedCode = LEGACY_PRODUCT_CODE_ALIASES[upperCode] || upperCode;
    const seedByCode = seedList.find((s) => s.code.trim().toUpperCase() === mappedCode);
    const seed = seedById || seedByCode;

    if (!seed) return p;

    const isUntouchedSeed = !p.updatedAt || p.updatedAt === '2026-10-15T10:00:00.000Z';
    const hasLegacyCodeAlias = Boolean(LEGACY_PRODUCT_CODE_ALIASES[upperCode]);
    const codeNeedsSync = forceSkuBackfill && (isUntouchedSeed || hasLegacyCodeAlias) && p.code !== seed.code;
    const nameOrDescNeedsSync =
      forceSkuBackfill &&
      isUntouchedSeed &&
      (p.name !== seed.name || (seed.description && p.description !== seed.description));
    const skuNeedsSync = codeNeedsSync || nameOrDescNeedsSync;
    const priceNeedsSync =
      isUntouchedSeed && (p.salePrice !== seed.salePrice || p.costPrice !== seed.costPrice);
    const isSeedWebpAvailable = Boolean(seed.photoUrl && seed.photoUrl.startsWith('/assets/aistudio/'));
    const hasCustomUploadedPhoto = Boolean(
      p.photoUrl && (p.photoUrl.startsWith('data:') || p.photoUrl.startsWith('http') || p.photoUrl.startsWith('/api/media/'))
    );
    const photoNeedsSync = Boolean(
      isSeedWebpAvailable && !hasCustomUploadedPhoto && p.photoUrl !== seed.photoUrl
    );

    if (skuNeedsSync || priceNeedsSync || photoNeedsSync) {
      changed = true;
      updatedIds.push(p.id);
      const updated: Product = {
        ...p,
        ...(codeNeedsSync ? { code: seed.code } : {}),
        ...(nameOrDescNeedsSync
          ? {
              name: seed.name,
              ...(seed.description ? { description: seed.description } : {}),
            }
          : {}),
        ...(priceNeedsSync
          ? {
              costPrice: seed.costPrice,
              salePrice: seed.salePrice,
              lojistaPrice: seed.lojistaPrice ?? seed.salePrice,
              ...(seed.galpaoPrice !== undefined ? { galpaoPrice: seed.galpaoPrice } : {}),
              unitProfit: seed.unitProfit,
              profitMargin: seed.profitMargin,
            }
          : {}),
      };
      const photo = photoNeedsSync ? seed.photoUrl : p.photoUrl || seed.photoUrl;
      if (photo) {
        updated.photoUrl = photo;
      } else {
        delete updated.photoUrl;
      }
      return updated;
    }
    return p;
  });

  if (missing.length > 0) {
    changed = true;
    missing.forEach((m) => updatedIds.push(m.id));
  }

  return {
    products: missing.length > 0 ? [...updatedExisting, ...missing] : updatedExisting,
    changed,
    updatedIds,
    deletedIds,
  };
};

export const applyEtapa12OrderBackfill = (
  ordersList: Order[]
): { orders: Order[]; changed: boolean; changedOrderIds: string[] } => {
  let changed = false;
  const changedOrderIds: string[] = [];

  const updated = ordersList.map((ord) => {
    const num = (ord.orderNumber || '').toString().trim();
    const numInt = parseInt(num, 10);
    const seedMatch = SEED_ORDERS_BY_NUMBER.get(num);
    if (!seedMatch) return ord;

    let nextOrd = ord;
    let ordChanged = false;

    if (!isNaN(numInt) && numInt >= 1001 && numInt <= 1043 && seedMatch.orderDate && nextOrd.orderDate !== seedMatch.orderDate) {
      nextOrd = { ...nextOrd, orderDate: seedMatch.orderDate };
      ordChanged = true;
    }

    if (
      num === '1005' &&
      !nextOrd.proofDocumentUrl &&
      (nextOrd.clientPaymentStatus === 'a_conferir' || !nextOrd.clientPaymentStatus)
    ) {
      nextOrd = {
        ...nextOrd,
        clientPaymentStatus: seedMatch.clientPaymentStatus || 'aguardando_pagamento',
        financialStatus: seedMatch.financialStatus || 'pendente',
        supplierReceivedAmount: 0,
        clientPaymentNotes: seedMatch.clientPaymentNotes,
        reconciliationStatus: seedMatch.reconciliationStatus || 'conferido',
        invoicedAmount: seedMatch.invoicedAmount ?? nextOrd.totalAmount,
        reconciliationDate: seedMatch.reconciliationDate,
        reconciliationNotes: seedMatch.reconciliationNotes,
        notes: seedMatch.notes || nextOrd.notes,
      };
      ordChanged = true;
    }

    if (num === '1031' && Number(nextOrd.commissionReceived || 0) === 156) {
      nextOrd = {
        ...nextOrd,
        commissionExpected: 192,
        commissionReceived: 192,
        commissionPending: 0,
        commissionStatus: 'recebida',
        notes: seedMatch.notes || nextOrd.notes,
      };
      ordChanged = true;
    }

    if (Array.isArray(nextOrd.items) && nextOrd.items.length > 0) {
      let itemsChanged = false;
      const fixedItems = nextOrd.items.map((it, idx) => {
        const seedItem = seedMatch.items?.[idx];
        const nextProductId = it.productId === 'prd_nl3k16' ? 'prd_nl5k16' : it.productId;
        const upperCode = (it.code || '').trim().toUpperCase();
        const aliasCode = LEGACY_PRODUCT_CODE_ALIASES[upperCode];
        const canonicalSeedProd = SEED_PRODUCTS_BY_ID.get(nextProductId);

        let targetProductId = nextProductId;
        let targetCode = aliasCode || it.code;
        let targetName = (it.name || '').trim() ? it.name : (canonicalSeedProd?.name || it.name);

        if (seedItem && (seedItem.productId === nextProductId || seedItem.subtotal === it.subtotal || num === '1056')) {
          targetProductId = seedItem.productId;
          targetCode = seedItem.code;
          if (!(it.name || '').trim()) {
            targetName = seedItem.name;
          }
        }

        if (targetProductId !== it.productId || targetCode !== it.code || targetName !== it.name) {
          itemsChanged = true;
          return {
            ...it,
            productId: targetProductId,
            code: targetCode,
            name: targetName,
          };
        }
        return it;
      });

      if (itemsChanged) {
        nextOrd = { ...nextOrd, items: fixedItems };
        ordChanged = true;
      }
    }

    if (ordChanged) {
      changed = true;
      changedOrderIds.push(nextOrd.id);
    }
    return nextOrd;
  });

  return { orders: updated, changed, changedOrderIds };
};

export const patchEtapa12CommissionMovements = (
  movementsList: FinancialMovement[]
): { movements: FinancialMovement[]; changedIds: string[] } => {
  const changedIds: string[] = [];
  const next = movementsList.map((m) => {
    if (
      (m.id === 'mov_comissao_etapa08_ped_1031' || m.id === 'mov_comissao_auto_ped_1031') &&
      Number(m.amount) === 156
    ) {
      changedIds.push(m.id);
      return { ...m, amount: 192 };
    }
    return m;
  });
  return { movements: next, changedIds };
};

export const auditAndDeduplicateOrders = (
  rawOrders: Order[],
  catalogProducts?: Partial<Product>[]
): { orders: Order[]; changed: boolean; liberatedOrderNumbers: string[]; changedOrderIds: string[] } => {
  let changed = false;
  const liberatedOrderNumbers: string[] = [];
  const changedOrderIds: string[] = [];
  const seenOrderNumbers = new Set<string>();
  const seenIds = new Set<string>();
  const result: Order[] = [];

  for (const o of rawOrders) {
    const num = (o.orderNumber || '').toString().trim();
    const id = (o.id || '').toString().trim();

    if (num && seenOrderNumbers.has(num)) {
      changed = true;
      continue;
    }
    if (id && seenIds.has(id)) {
      changed = true;
      continue;
    }

    if (num) seenOrderNumbers.add(num);
    if (id) seenIds.add(id);

    if (num === '1004' || id === 'ped_1004') {
      const isItem1Correct =
        o.items?.length === 2 &&
        o.items[0]?.code === 'BD5K01' &&
        o.items[0]?.quantity === 1 &&
        o.items[0]?.unitPrice === 126 &&
        o.items[0]?.subtotal === 126;

      const isItem2Correct =
        o.items?.length === 2 &&
        o.items[1]?.code === 'D9508' &&
        o.items[1]?.quantity === 1 &&
        o.items[1]?.unitPrice === 186 &&
        o.items[1]?.subtotal === 186;

      const isTotalCorrect = o.totalAmount === 312 && o.subtotalAmount === 312;

      if (!isItem1Correct || !isItem2Correct || !isTotalCorrect) {
        changed = true;
        changedOrderIds.push(o.id || 'ped_1004');
        result.push({
          ...o,
          orderNumber: '1004',
          clientShortName: 'Adriano',
          clientName: 'Adriano Confecções Têxtil Ltda',
          clientCnpj: '31.456.789/0001-44',
          clientCity: 'Toritama - PE',
          representativeCompany: 'Seu Fornecedor',
          supplierName: 'Importador',
          commercialContact: '',
          deliveryAddress: 'Corredor A, Box 33',
          referencePoint: 'Parque das Feiras de Toritama - Galpão 1',
          items: [
            {
              productId: 'prd_bd5k01',
              code: 'BD5K01',
              name: 'Short Fitness Feminino Cós Canelado',
              unit: 'duzia',
              packQuantity: 12,
              quantity: 1,
              totalPieces: 12,
              unitPrice: 126.0,
              subtotal: 126.0,
            },
            {
              productId: 'prd_d9508',
              code: 'D9508',
              name: 'Legging Fitness Modeladora',
              unit: 'duzia',
              packQuantity: 12,
              quantity: 1,
              totalPieces: 12,
              unitPrice: 186.0,
              subtotal: 186.0,
            },
          ],
          itemsCount: 2,
          totalDozens: 2,
          totalPieces: 24,
          subtotalAmount: 312.0,
          discountAmount: 0.0,
          totalAmount: 312.0,
          orderStatus: 'registrado',
          financialStatus: 'a_conferir',
        });
        continue;
      }
    }

    let currentOrder = o;
    let ordChanged = false;

    if (
      num === '1023' &&
      (currentOrder.clientShortName?.toLowerCase().includes('manoel wiki') ||
        currentOrder.clientName?.toLowerCase().includes('manoel wiki') ||
        currentOrder.clientId !== 'cli_manuel_kiwi')
    ) {
      changed = true;
      ordChanged = true;
      currentOrder = {
        ...currentOrder,
        clientId: 'cli_manuel_kiwi',
        customerId: 'cli_manuel_kiwi',
        clientShortName: 'Manuel Kiwi Atacado',
        clientName: 'Manuel Kiwi Atacado Ltda',
        customerName: 'Manuel Kiwi Atacado Ltda',
        clientCnpj: '45.123.456/0001-12',
      };
    }

    if (num === '1029') {
      const camItem = currentOrder.items?.find((it) => it.code === 'CAM30.1-1');
      if (currentOrder.totalDozens === 192 || (camItem && camItem.unit !== 'unidade')) {
        changed = true;
        ordChanged = true;
        const fixedItems = (currentOrder.items || []).map((it) =>
          it.code === 'CAM30.1-1'
            ? {
                ...it,
                unit: 'unidade' as const,
                packQuantity: 1,
                totalPieces: it.quantity,
                pricingBasis: 'piece' as const,
                pricePerPiece: 17,
              }
            : it
        );
        currentOrder = {
          ...currentOrder,
          items: fixedItems,
          totalDozens: 92,
          totalPieces: 1204,
        };
      }
    }

    if (num === '1043' && (!currentOrder.items || currentOrder.items.length === 0)) {
      const seed1043 = INITIAL_ORDERS.find((s) => s.orderNumber === '1043');
      if (seed1043 && seed1043.items.length > 0) {
        changed = true;
        ordChanged = true;
        currentOrder = {
          ...currentOrder,
          items: seed1043.items,
          itemsCount: seed1043.items.length,
          totalDozens: seed1043.totalDozens,
          totalPieces: seed1043.totalPieces,
          totalAmount: seed1043.totalAmount,
          subtotalAmount: seed1043.totalAmount,
        };
      }
    }

    const reconPatch = WHATSAPP_RECONCILIATION_PATCHES[num];
    if (reconPatch) {
      const hasUserManualPaymentState =
        currentOrder.clientPaymentStatus === 'pagamento_parcial' ||
        (currentOrder.supplierReceivedAmount || 0) > 0 ||
        (Boolean(currentOrder.proofDocumentUrl) &&
          currentOrder.proofDocumentUrl !== reconPatch.proofDocumentUrl);

      const isAlreadyReconciledSameOrNewer =
        currentOrder.reconciliationStatus === 'conferido' &&
        (reconPatch.clientPaymentStatus !== 'pago_ao_fornecedor' ||
          !reconPatch.proofDocumentUrl ||
          Boolean(currentOrder.proofDocumentUrl));

      if (!hasUserManualPaymentState && !isAlreadyReconciledSameOrNewer) {
        changed = true;
        ordChanged = true;
        currentOrder = {
          ...currentOrder,
          clientPaymentStatus: reconPatch.clientPaymentStatus,
          financialStatus: reconPatch.financialStatus,
          supplierReceivedAmount: reconPatch.supplierReceivedAmount,
          ...(reconPatch.supplierReceivedDate
            ? { supplierReceivedDate: reconPatch.supplierReceivedDate }
            : {}),
          ...(reconPatch.proofDocumentUrl
            ? { proofDocumentUrl: reconPatch.proofDocumentUrl }
            : {}),
          clientPaymentNotes: reconPatch.clientPaymentNotes,
          reconciliationStatus: reconPatch.reconciliationStatus,
          invoicedAmount: reconPatch.invoicedAmount,
          reconciliationDate: reconPatch.reconciliationDate,
          reconciliationNotes: reconPatch.reconciliationNotes,
        };
      }
    }

    const isOrderCancelled = currentOrder.orderStatus === 'cancelado' || currentOrder.status === 'cancelled';
    if (num === '1031' && Number(currentOrder.commissionReceived || 0) === 156) {
      changed = true;
      ordChanged = true;
      liberatedOrderNumbers.push('1031');
      currentOrder = {
        ...currentOrder,
        commissionExpected: 192,
        commissionReceived: 192,
        commissionPending: 0,
        commissionStatus: 'recebida',
      };
    }

    if (!isOrderCancelled && (currentOrder.commissionReceived || 0) <= 0) {
      if (currentOrder.clientPaymentStatus === 'pago_ao_fornecedor') {
        const preCalc = calculateOrderReceivable(currentOrder, catalogProducts);
        const liberatedAmount =
          reconPatch && (reconPatch.liberatedCommissionAmount || 0) > 0
            ? Number(reconPatch.liberatedCommissionAmount)
            : preCalc.receivableExpected;
        if (liberatedAmount > 0) {
          changed = true;
          ordChanged = true;
          if (num) liberatedOrderNumbers.push(num);
          currentOrder = {
            ...currentOrder,
            commissionType: currentOrder.commissionType || preCalc.calculationType || 'margin',
            commissionExpected: preCalc.receivableExpected > 0 ? preCalc.receivableExpected : liberatedAmount,
            commissionReceived: liberatedAmount,
            commissionPending: 0,
            commissionStatus: 'recebida',
          };
        }
      } else if (
        currentOrder.clientPaymentStatus === 'pagamento_parcial' &&
        (currentOrder.supplierReceivedAmount || 0) > 0
      ) {
        const preCalc = calculateOrderReceivable(currentOrder, catalogProducts);
        if (preCalc.hasCostConfigured && preCalc.receivableExpected > 0 && preCalc.saleAmount > 0) {
          const ratio = Math.min(1, Number(currentOrder.supplierReceivedAmount) / preCalc.saleAmount);
          const liberatedAmount = Number((preCalc.receivableExpected * ratio).toFixed(2));
          if (liberatedAmount > 0) {
            changed = true;
            ordChanged = true;
            if (num) liberatedOrderNumbers.push(num);
            const pending = Math.max(0, Number((preCalc.receivableExpected - liberatedAmount).toFixed(2)));
            currentOrder = {
              ...currentOrder,
              commissionType: currentOrder.commissionType || preCalc.calculationType || 'margin',
              commissionExpected: preCalc.receivableExpected,
              commissionReceived: liberatedAmount,
              commissionPending: pending,
              commissionStatus: liberatedAmount >= preCalc.receivableExpected ? 'recebida' : 'parcialmente_recebida',
            };
          }
        }
      }
    }

    const normalizedItems = (currentOrder.items || []).map((it) => {
      const q = Number(it.quantity) || 0;
      const extraUnits =
        it.unit === 'duzia' || it.unit === 'dezena' || !it.unit ? Number(it.extraUnits) || 0 : 0;
      let expectedPieces = it.totalPieces || q * 12;
      let subtotal = it.subtotal;
      let pricePerPiece = it.pricePerPiece;
      let pricePerDozen = it.pricePerDozen || it.unitPrice;
      let unitPrice = it.unitPrice;

      if (it.unit === 'caixa') {
        const pack = it.packQuantity || 600;
        expectedPieces = it.totalPieces || q * pack;
        subtotal = it.subtotal || q * it.unitPrice;
      } else if (it.unit === 'unidade') {
        expectedPieces = q;
        subtotal = it.subtotal || q * it.unitPrice;
      } else if (it.unit === 'dezena') {
        const pack = it.packQuantity && it.packQuantity > 0 ? Number(it.packQuantity) : 10;
        expectedPieces =
          extraUnits !== 0 ? Math.max(1, q * pack + extraUnits) : (it.totalPieces || q * pack);
        if (it.pricingBasis === 'piece' && it.pricePerPiece) {
          pricePerPiece = Number(it.pricePerPiece);
          const tenVal = Number((pricePerPiece * pack).toFixed(2));
          pricePerDozen = Number((pricePerPiece * 12).toFixed(2));
          unitPrice = it.unitPrice && it.unitPrice > 0 ? it.unitPrice : tenVal;
          subtotal = it.subtotal || Number((expectedPieces * pricePerPiece).toFixed(2));
        } else {
          const tenVal = Number(it.unitPrice ?? (it.pricePerPiece ? it.pricePerPiece * pack : 0));
          unitPrice = tenVal;
          pricePerPiece = Number((tenVal / pack).toFixed(2));
          pricePerDozen = Number((pricePerPiece * 12).toFixed(2));
          subtotal =
            it.subtotal ||
            (extraUnits !== 0
              ? Number(((expectedPieces / pack) * tenVal).toFixed(2))
              : Number((q * tenVal).toFixed(2)));
        }
      } else {
        expectedPieces = extraUnits !== 0 ? Math.max(1, q * 12 + extraUnits) : q * 12;
        if (it.pricingBasis === 'piece' && it.pricePerPiece) {
          pricePerDozen = it.pricePerPiece * 12;
          subtotal = expectedPieces * it.pricePerPiece;
        } else {
          pricePerPiece = Number((pricePerDozen / 12).toFixed(2));
          subtotal =
            it.subtotal ||
            (extraUnits !== 0
              ? Number(((expectedPieces / 12) * pricePerDozen).toFixed(2))
              : q * pricePerDozen);
        }
      }

      return {
        ...it,
        ...(extraUnits !== 0 ? { extraUnits } : {}),
        quantity: q,
        totalPieces: expectedPieces,
        pricePerPiece,
        pricePerDozen,
        unitPrice,
        subtotal,
      };
    });

    const totalDozens = currentOrder.totalDozens !== undefined
      ? currentOrder.totalDozens
      : normalizedItems.reduce(
          (acc, it) => acc + (it.unit === 'duzia' ? it.quantity : it.unit === 'caixa' ? it.quantity * 50 : 0),
          0
        );
    const totalPieces = currentOrder.totalPieces !== undefined
      ? currentOrder.totalPieces
      : normalizedItems.reduce(
          (acc, it) =>
            acc +
            (it.totalPieces ||
              (it.unit === 'unidade'
                ? it.quantity
                : it.unit === 'dezena'
                ? it.quantity * (it.packQuantity || 10)
                : it.quantity * 12)),
          0
        );
    const totalAmount = Number(
      (currentOrder.totalAmount || normalizedItems.reduce((acc, it) => acc + it.subtotal, 0)).toFixed(2)
    );

    const effectiveType = currentOrder.commissionType || 'margin';
    const calc = calculateOrderReceivable(
      {
        ...currentOrder,
        items: normalizedItems,
        totalAmount,
        commissionType: effectiveType,
      },
      catalogProducts
    );
    const isCancelled = currentOrder.orderStatus === 'cancelado' || currentOrder.status === 'cancelled';

    const sanitizedSupplierName =
      !currentOrder.supplierName || /global\s*imports/i.test(currentOrder.supplierName)
        ? 'Importador'
        : currentOrder.supplierName;
    const sanitizedContact =
      currentOrder.commercialContact && !/hewerton/i.test(currentOrder.commercialContact)
        ? currentOrder.commercialContact
        : '';
    if (
      sanitizedSupplierName !== (currentOrder.supplierName || '') ||
      (currentOrder.commercialContact || '') !== sanitizedContact
    ) {
      changed = true;
      ordChanged = true;
    }

    if (ordChanged && currentOrder.id) {
      changedOrderIds.push(currentOrder.id);
    }

    result.push({
      ...currentOrder,
      supplierName: sanitizedSupplierName,
      commercialContact: sanitizedContact,
      items: normalizedItems,
      totalDozens,
      totalPieces,
      totalAmount,
      subtotalAmount: totalAmount,
      financialStatus: currentOrder.financialStatus || 'a_conferir',
      clientPaymentStatus: currentOrder.clientPaymentStatus || 'a_conferir',
      commissionStatus: isCancelled
        ? 'cancelada'
        : calc.hasCostConfigured
        ? calc.receivedAmount >= calc.receivableExpected && calc.receivableExpected > 0
          ? 'recebida'
          : calc.receivedAmount > 0
          ? 'parcialmente_recebida'
          : 'a_receber'
        : 'nao_configurada',
      commissionType: effectiveType,
      commissionExpected: calc.receivableExpected,
      commissionReceived: calc.receivedAmount,
      commissionPending: calc.receivablePending,
      reconciliationStatus: currentOrder.reconciliationStatus || 'pendente',
    });
  }

  return { orders: result, changed, liberatedOrderNumbers, changedOrderIds };
};

export const buildLiberatedCommissionMovementsForOrders = (
  ordersList: Order[],
  existingMovements: FinancialMovement[],
  userId: string,
  catalogProducts: Partial<Product>[]
): FinancialMovement[] => {
  const whatsappMovements = buildWhatsAppCommissionMovements(userId);
  const existingIds = new Set(existingMovements.map((m) => m.id));
  const coveredOrderIds = new Set(
    existingMovements
      .filter((m) => m.type === 'recebimento_comissao' && m.orderId)
      .map((m) => String(m.orderId))
  );
  const coveredOrderNumbers = new Set(
    existingMovements
      .filter((m) => m.type === 'recebimento_comissao' && m.orderNumber)
      .map((m) => String(m.orderNumber).trim())
  );

  const generated: FinancialMovement[] = [];

  for (const wm of whatsappMovements) {
    if (!existingIds.has(wm.id) && !coveredOrderIds.has(String(wm.orderId || '')) && !coveredOrderNumbers.has(String(wm.orderNumber || '').trim())) {
      generated.push(wm);
      existingIds.add(wm.id);
      if (wm.orderId) coveredOrderIds.add(String(wm.orderId));
      if (wm.orderNumber) coveredOrderNumbers.add(String(wm.orderNumber).trim());
    }
  }

  for (const ord of ordersList) {
    if (ord.orderStatus === 'cancelado' || ord.status === 'cancelled') continue;
    const isPaid =
      ord.clientPaymentStatus === 'pago_ao_fornecedor' ||
      (ord.clientPaymentStatus === 'pagamento_parcial' && (ord.supplierReceivedAmount || 0) > 0);
    if (!isPaid) continue;

    const num = (ord.orderNumber || '').toString().trim();
    if (coveredOrderIds.has(ord.id) || (num && coveredOrderNumbers.has(num))) {
      continue;
    }

    const calc = calculateOrderReceivable(ord, catalogProducts);
    let liberated = Number(ord.commissionReceived || 0);
    if (liberated <= 0 && calc.hasCostConfigured && calc.receivableExpected > 0) {
      if (ord.clientPaymentStatus === 'pago_ao_fornecedor') {
        liberated = calc.receivableExpected;
      } else if ((ord.supplierReceivedAmount || 0) > 0 && calc.saleAmount > 0) {
        const ratio = Math.min(1, Number(ord.supplierReceivedAmount) / calc.saleAmount);
        liberated = Number((calc.receivableExpected * ratio).toFixed(2));
      }
    }

    if (liberated <= 0) continue;

    const movId = `mov_comissao_auto_ped_${num || ord.id}`;
    if (existingIds.has(movId)) continue;

    generated.push({
      id: movId,
      userId,
      orderId: ord.id,
      orderNumber: ord.orderNumber,
      clientId: ord.clientId,
      clientName: ord.clientShortName || ord.clientName,
      supplierId: ord.supplierId || 'forn_global_imports',
      supplierName:
        !ord.supplierName || /global\s*imports/i.test(ord.supplierName)
          ? 'Importador'
          : ord.supplierName,
      type: 'recebimento_comissao',
      category: 'Comissão Liberada (Pagamento do Cliente)',
      description: `Comissão liberada Pedido #${ord.orderNumber} (${ord.clientShortName || ord.clientName}) — Cliente quitou ${formatCurrency(
        ord.supplierReceivedAmount || ord.totalAmount
      )} ao fornecedor`,
      amount: liberated,
      date: ord.supplierReceivedDate || ord.orderDate || new Date().toISOString().split('T')[0],
      paymentMethod: 'Quitado ao Fornecedor',
      responsiblePerson: 'Liberação Automática (Venda - Custo)',
      proofUrl: ord.proofDocumentUrl,
      notes: ord.clientPaymentNotes,
      createdAt: ord.updatedAt || new Date().toISOString(),
    });
    existingIds.add(movId);
    coveredOrderIds.add(ord.id);
    if (num) coveredOrderNumbers.add(num);
  }

  return generated;
};
