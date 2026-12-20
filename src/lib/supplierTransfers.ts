import { Fornecedor, Product } from '../types';
import { INITIAL_SUPPLIERS } from './migration';

// Timestamp cutoff so future manual user edits via ProductModal/SupplierModal are never overwritten
export const SUPPLIER_TRANSFER_CUTOFF_ISO = '2026-11-15T19:05:00.000Z';

export const normalizeSupplierText = (value?: string): string =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

export const ensureRequiredSuppliers = (
  rawSuppliers: Fornecedor[],
  userId: string,
  deletedSupIds: Set<string>
): { suppliers: Fornecedor[]; addedSuppliers: Fornecedor[]; changed: boolean } => {
  const existing = [...rawSuppliers];
  const addedSuppliers: Fornecedor[] = [];
  let changed = false;

  const matchesSeedName = (existingSup: Fornecedor, seedId: string, seedName: string): boolean => {
    if (existingSup.id === seedId) return true;
    const normExisting = normalizeSupplierText(existingSup.name);
    const normSeed = normalizeSupplierText(seedName);
    if (normExisting === normSeed) return true;
    if (seedId === 'forn_manuel_kiwi' && (normExisting === 'manoel kiwi' || normExisting.includes('manuel kiwi'))) {
      return true;
    }
    return false;
  };

  for (const seed of INITIAL_SUPPLIERS) {
    if (deletedSupIds.has(seed.id)) continue;
    const alreadyExists = existing.some((s) => matchesSeedName(s, seed.id, seed.name));
    if (!alreadyExists) {
      const created: Fornecedor = {
        ...seed,
        userId,
        createdAt: SUPPLIER_TRANSFER_CUTOFF_ISO,
        updatedAt: SUPPLIER_TRANSFER_CUTOFF_ISO,
      };
      existing.push(created);
      addedSuppliers.push(created);
      changed = true;
    }
  }

  return { suppliers: existing, addedSuppliers, changed };
};

type TransferTargetKey = 'daniel' | 'caio' | 'manuel_kiwi';

const getProductTransferTarget = (product: Product): TransferTargetKey | null => {
  const idLower = (product.id || '').trim().toLowerCase();
  const codeUpper = (product.code || '').trim().toUpperCase();
  const nameNorm = normalizeSupplierText(product.name);
  const combinedNorm = [
    product.name,
    product.code,
    product.category,
    product.description,
    product.notes,
  ]
    .map(normalizeSupplierText)
    .join(' ');

  // 1. Daniel: Regata Dry Fit Colmeia/Comeia & Camisa Dry Fit Colmeia/Comeia
  if (
    idLower === 'prd_regata_dryfit' ||
    idLower === 'prd_camisa_dryfit' ||
    codeUpper === 'CAMD001' ||
    codeUpper === 'CAMD002' ||
    /\b(colmeia|comeia)\b/.test(nameNorm)
  ) {
    return 'daniel';
  }

  // 2. Caio: Regata poliamida masculina, camisa/blusa normal poliamida masculina, camisa algodão fio 30.1
  if (
    idLower === 'prd_regata_poliamida' ||
    idLower === 'prd_camisa_poliamida_01' ||
    idLower === 'prd_camisa_30_1' ||
    codeUpper === 'REGATA_POLIAMIDA' ||
    codeUpper === 'CAMNK01' ||
    codeUpper === 'CAM30.1-1' ||
    (/\bregata\b/.test(nameNorm) && /\bpoliamida\b/.test(nameNorm)) ||
    (/\b(camisa|blusa)\b/.test(nameNorm) &&
      /\bpoliamida\b/.test(nameNorm) &&
      !/\b(estampada|silk|nike)\b/.test(nameNorm)) ||
    /\b(30\.1|30,1|fio\s*30)\b/.test(nameNorm)
  ) {
    return 'caio';
  }

  // 3. Manuel Kiwi: Short tricô liso/listrado, Calça Solis, Short Adriane, Short Sena tricô
  if (/\b(trico|tricot|solis|adriane|sena)\b/.test(combinedNorm)) {
    return 'manuel_kiwi';
  }

  return null;
};

const findResolvedSupplier = (
  suppliers: Fornecedor[],
  key: TransferTargetKey
): { id: string; name: string } | null => {
  if (key === 'daniel') {
    const match =
      suppliers.find((s) => normalizeSupplierText(s.name) === 'daniel') ||
      suppliers.find((s) => s.id === 'forn_daniel');
    return match ? { id: match.id, name: match.name } : { id: 'forn_daniel', name: 'Daniel' };
  }
  if (key === 'caio') {
    const match =
      suppliers.find((s) => normalizeSupplierText(s.name) === 'caio') ||
      suppliers.find((s) => s.id === 'forn_caio');
    return match ? { id: match.id, name: match.name } : { id: 'forn_caio', name: 'Caio' };
  }
  const match =
    suppliers.find((s) => {
      const n = normalizeSupplierText(s.name);
      return n === 'manuel kiwi' || n === 'manoel kiwi' || n.includes('manuel kiwi');
    }) || suppliers.find((s) => s.id === 'forn_manuel_kiwi');
  return match ? { id: match.id, name: match.name } : { id: 'forn_manuel_kiwi', name: 'Manuel Kiwi' };
};

export const applyProductSupplierTransfers = (
  rawProducts: Product[],
  resolvedSuppliers: Fornecedor[]
): { products: Product[]; transferredProducts: Product[]; changed: boolean } => {
  const transferredProducts: Product[] = [];
  let changed = false;

  const updated = rawProducts.map((product) => {
    const targetKey = getProductTransferTarget(product);
    if (!targetKey) return product;

    // Respect any manual user edits performed after this migration cutoff
    if (product.updatedAt && product.updatedAt > SUPPLIER_TRANSFER_CUTOFF_ISO) {
      return product;
    }

    const targetSupplier = findResolvedSupplier(resolvedSuppliers, targetKey);
    if (!targetSupplier) return product;

    const alreadyLinked =
      product.supplierId === targetSupplier.id &&
      normalizeSupplierText(product.supplierName) === normalizeSupplierText(targetSupplier.name);

    if (alreadyLinked) return product;

    changed = true;
    const nextProduct: Product = {
      ...product,
      supplierId: targetSupplier.id,
      supplierName: targetSupplier.name,
      updatedAt: SUPPLIER_TRANSFER_CUTOFF_ISO,
    };
    transferredProducts.push(nextProduct);
    return nextProduct;
  });

  return { products: updated, transferredProducts, changed };
};
