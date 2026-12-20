import { Order, OrderItem, Product, FinancialMovement, FinancialEntry, PriceTier, PricingBasis } from '../types';
import { FourPartCashSplit } from '../types/reports';
import { CATALOG_PRODUCTS } from '../data/catalogProducts';
import { parseDateSafely, startOfDay, endOfDay } from './dateFilters';

export interface OrderReceivableCalculation {
  hasCostConfigured: boolean;
  costStatus: 'configurado' | 'nao_configurado';
  hasPartialCost?: boolean;
  itemsCount: number;
  configuredItemsCount: number;
  unconfiguredItemsCount: number;
  saleAmount: number;
  costAmount: number;
  receivableExpected: number; // Total gerado (Venda - Custo) dos itens com custo configurado
  receivedAmount: number;      // Já recebido pela representação Seu Fornecedor
  receivablePending: number;   // Saldo a receber (receivableExpected - receivedAmount)
  isCancelled: boolean;
  calculationType: 'margin' | 'percentage' | 'fixed';
}

export interface UnconfiguredCostItemDetail {
  orderId: string;
  orderNumber: string;
  clientName: string;
  orderDate?: string;
  productId?: string;
  code: string;
  name: string;
  quantity: number;
  unit: string;
  inCatalog: boolean;
  catalogProductId?: string;
  order: Order;
}

export interface DashboardPeriodSummary {
  activeOrders: Order[];
  cancelledOrders: Order[];
  recentOrders: Order[];
  activeOrdersCount: number;
  activeSalesTotal: number;
  activeDozens: number;
  activePieces: number;
  cancelledOrdersCount: number;
  cancelledSalesTotal: number;
  cancelledPieces: number;
  generatedMarginTotal: number;
  receivedFromPeriodOrders: number;
  valorAReceber: number;
  itemsWithoutCostCount: number;
  ordersWithoutCostCount: number;
  ordersWithCostCount: number;
  unconfiguredCostItems: UnconfiguredCostItemDetail[];
  expensesInPeriod: number;
  commissionReceivedInPeriod: number;
  netRevenueInPeriod: number;
}

/**
 * Normaliza nome removendo sufixos "(Ref. ...)", hífens/pontuação e espaços extras
 */
function normalizeProductName(val?: string): string {
  if (!val) return '';
  return val
    .replace(/\(ref\.[^)]*\)/gi, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Mapeamento de IDs e SKUs legados para os códigos oficiais conferidos no catálogo.
 * Garante compatibilidade retroativa com documentos salvos no Firestore/localStorage.
 */
export const LEGACY_PRODUCT_ID_ALIASES: Record<string, string> = {
  prd_nl3k16: 'prd_nl5k16',
  prd_bds401: 'prd_blusinha_manga',
  prd_bds402: 'prd_bd5k02',
  prd_bds403: 'prd_bd6k03',
  prd_bds405: 'prd_bd6k05',
  prd_bgs401: 'prd_bd5k01_lilas',
  prd_nl6t64: 'prd_top_cropped',
  prd_nl8w26: 'prd_nl8w28',
  prd_d9506: 'prd_d9504',
  prd_d9513: 'prd_calca_01',
  prd_d9514: 'prd_calca_02',
  prd_nl3k11: 'prd_nl5k11',
  prd_nl3k14: 'prd_nl5k14',
  prd_nl3k15: 'prd_nl5k15',
  prd_nl3k17: 'prd_nl5k17',
  prd_nl3k18: 'prd_nl5k18',
  prd_cam30_1_1: 'prd_camisa_30_1',
  prd_camd001: 'prd_regata_dryfit',
  prd_camd002: 'prd_camisa_dryfit',
  prd_camnk01: 'prd_camisa_poliamida_01',
  prd_camnk02: 'prd_camisa_poliamida_02',
  prd_8918: 'prd_8910',
};

export const LEGACY_PRODUCT_CODE_ALIASES: Record<string, string> = {
  BLUSINHA_MANGA: 'BDS401',
  BD5K02: 'BDS402',
  BD5K01_LILAS: 'BGS401',
  BD6K05: 'BDS405',
  BD6K03: 'BDS403',
  TOP_CROPPED: 'NL6T64',
  NL8W28: 'NL8W26',
  CALCA01: 'D9513',
  CALCA02: 'D9514',
  D9504: 'D9506',
  CAMISA30_1: 'CAM30.1-1',
  CAMISA_DRYFIT: 'CAMD002',
  CAMISA_POLIAMIDA01: 'CAMNK01',
  CAMISA_POLIAMIDA02: 'CAMNK02',
  REGATA_DRYFIT: 'CAMD001',
  '8910': '8918',
  NL5K11: 'NL3K11',
  NL5K14: 'NL3K14',
  NL5K15: 'NL3K15',
  NL5K16: 'NL3K16',
  NL5K17: 'NL3K17',
  NL5K18: 'NL3K18',
};

const REVERSE_LEGACY_PRODUCT_ID_ALIASES: Record<string, string[]> = Object.entries(
  LEGACY_PRODUCT_ID_ALIASES
).reduce<Record<string, string[]>>((acc, [legacyId, canonicalId]) => {
  const key = canonicalId.trim().toLowerCase();
  if (!acc[key]) acc[key] = [];
  acc[key].push(legacyId.trim().toLowerCase());
  return acc;
}, {});

const REVERSE_LEGACY_PRODUCT_CODE_ALIASES: Record<string, string[]> = Object.entries(
  LEGACY_PRODUCT_CODE_ALIASES
).reduce<Record<string, string[]>>((acc, [legacyCode, canonicalCode]) => {
  const key = canonicalCode.trim().toUpperCase();
  if (!acc[key]) acc[key] = [];
  acc[key].push(legacyCode.trim().toUpperCase());
  return acc;
}, {});

function getNormalizedIdVariants(rawId?: string): Set<string> {
  const set = new Set<string>();
  const clean = (rawId || '').trim().toLowerCase();
  if (!clean) return set;
  set.add(clean);
  const mapped = LEGACY_PRODUCT_ID_ALIASES[clean];
  if (mapped) {
    set.add(mapped.trim().toLowerCase());
    (REVERSE_LEGACY_PRODUCT_ID_ALIASES[mapped.trim().toLowerCase()] || []).forEach((v) => set.add(v));
  }
  (REVERSE_LEGACY_PRODUCT_ID_ALIASES[clean] || []).forEach((v) => set.add(v));
  return set;
}

function getNormalizedCodeVariants(rawCode?: string): Set<string> {
  const set = new Set<string>();
  const clean = (rawCode || '').trim().toUpperCase();
  if (!clean) return set;
  set.add(clean);
  const mapped = LEGACY_PRODUCT_CODE_ALIASES[clean];
  if (mapped) {
    set.add(mapped.trim().toUpperCase());
    (REVERSE_LEGACY_PRODUCT_CODE_ALIASES[mapped.trim().toUpperCase()] || []).forEach((v) => set.add(v));
  }
  (REVERSE_LEGACY_PRODUCT_CODE_ALIASES[clean] || []).forEach((v) => set.add(v));
  return set;
}

/**
 * Encontra o produto correspondente no catálogo vivo estritamente por identidade
 * (ID -> Código SKU -> Aliases Legados bidirecionais), sem fallback ambíguo por nome.
 */
export function findCatalogProductByIdentity(
  item: Partial<OrderItem>,
  catalogProducts?: Partial<Product>[]
): Partial<Product> | undefined {
  if (!catalogProducts || catalogProducts.length === 0) return undefined;

  const idClean = (item.productId || '').trim().toLowerCase();
  const codeClean = (item.code || '').trim().toUpperCase();

  if (idClean) {
    const byId = catalogProducts.find((p) => (p.id || '').trim().toLowerCase() === idClean);
    if (byId) return byId;
  }

  if (codeClean) {
    const byCode = catalogProducts.find((p) => (p.code || '').trim().toUpperCase() === codeClean);
    if (byCode) return byCode;
  }

  if (idClean) {
    const idVariants = getNormalizedIdVariants(idClean);
    const byMappedId = catalogProducts.find((p) => {
      const pId = (p.id || '').trim().toLowerCase();
      return Boolean(pId && idVariants.has(pId));
    });
    if (byMappedId) return byMappedId;
  }

  if (codeClean) {
    const codeVariants = getNormalizedCodeVariants(codeClean);
    const byMappedCode = catalogProducts.find((p) => {
      const pCode = (p.code || '').trim().toUpperCase();
      return Boolean(pCode && codeVariants.has(pCode));
    });
    if (byMappedCode) return byMappedCode;
  }

  return undefined;
}

/**
 * Verifica se um item de pedido corresponde a um produto específico do catálogo
 * (comparando ID, Código SKU e aliases legados, sem alterar código nem preços).
 */
export function doesOrderItemMatchCatalogProduct(
  item: Partial<OrderItem>,
  product: Pick<Product, 'id' | 'code'>,
  previousCode?: string
): boolean {
  const itemIdVariants = getNormalizedIdVariants(item.productId);
  const prodIdVariants = getNormalizedIdVariants(product.id);
  for (const v of prodIdVariants) {
    if (itemIdVariants.has(v)) return true;
  }

  const itemCodeVariants = getNormalizedCodeVariants(item.code);
  const prodCodeVariants = getNormalizedCodeVariants(product.code);
  if (previousCode) {
    getNormalizedCodeVariants(previousCode).forEach((v) => prodCodeVariants.add(v));
  }
  for (const v of prodCodeVariants) {
    if (itemCodeVariants.has(v)) return true;
  }

  return false;
}

/**
 * Resolve o nome de exibição atual de um item de pedido priorizando o nome vivo
 * do produto correspondente no catálogo (por ID/Código/Alias), sem alterar preços, custos ou código.
 */
export function resolveOrderItemDisplayName(
  item: Partial<OrderItem>,
  catalogProducts?: Partial<Product>[]
): string {
  const matched = findCatalogProductByIdentity(item, catalogProducts);
  const catalogName = (matched?.name || '').trim();
  if (catalogName) return catalogName;
  return (item.name || 'Produto').trim();
}

/**
 * Propaga APENAS o nome de um produto renomeado para os itens correspondentes de um pedido.
 * Nunca altera valor de venda, custo, código, quantidade, peças ou totais.
 */
export function applyCatalogProductNameToOrder(
  order: Order,
  product: Pick<Product, 'id' | 'code' | 'name'>,
  options?: { previousCode?: string }
): { order: Order; changed: boolean; updatedItemsCount: number } {
  const nextName = (product.name || '').trim();
  if (!nextName || !Array.isArray(order.items) || order.items.length === 0) {
    return { order, changed: false, updatedItemsCount: 0 };
  }

  let updatedItemsCount = 0;
  const nextItems = order.items.map((it) => {
    if (!doesOrderItemMatchCatalogProduct(it, product, options?.previousCode)) {
      return it;
    }
    if ((it.name || '').trim() === nextName) {
      return it;
    }
    updatedItemsCount += 1;
    return {
      ...it,
      name: nextName,
    };
  });

  if (updatedItemsCount === 0) {
    return { order, changed: false, updatedItemsCount: 0 };
  }

  return {
    order: {
      ...order,
      items: nextItems,
    },
    changed: true,
    updatedItemsCount,
  };
}

const DEFAULT_SEED_UPDATED_AT = '2026-10-15T10:00:00.000Z';

/**
 * Sincroniza APENAS `item.name` de um pedido com os nomes atuais do catálogo vivo.
 * Quando `onlyWhenCatalogRenamed` está ativo, evita escritas desnecessárias em itens
 * de produtos seed nunca editados cujo nome normalizado já corresponde ao catálogo.
 */
export function syncOrderItemsNamesFromCatalog(
  order: Order,
  catalogProducts: Partial<Product>[],
  options?: { onlyWhenCatalogRenamed?: boolean }
): { order: Order; changed: boolean; updatedItemsCount: number } {
  if (!Array.isArray(order.items) || order.items.length === 0 || !catalogProducts || catalogProducts.length === 0) {
    return { order, changed: false, updatedItemsCount: 0 };
  }

  let updatedItemsCount = 0;
  const nextItems = order.items.map((it) => {
    const matched = findCatalogProductByIdentity(it, catalogProducts);
    const nextName = (matched?.name || '').trim();
    if (!nextName) return it;

    const currentName = (it.name || '').trim();
    if (currentName === nextName) return it;

    if (options?.onlyWhenCatalogRenamed) {
      const isUserEditedProduct = Boolean(
        matched?.updatedAt && matched.updatedAt !== DEFAULT_SEED_UPDATED_AT
      );
      const normalizedDiffers = normalizeProductName(currentName) !== normalizeProductName(nextName);
      if (!isUserEditedProduct && !normalizedDiffers) {
        return it;
      }
    }

    updatedItemsCount += 1;
    return {
      ...it,
      name: nextName,
    };
  });

  if (updatedItemsCount === 0) {
    return { order, changed: false, updatedItemsCount: 0 };
  }

  return {
    order: {
      ...order,
      items: nextItems,
    },
    changed: true,
    updatedItemsCount,
  };
}

/**
 * Encontra o produto correspondente no catálogo vivo (prioridade: ID -> Código SKU -> Aliases Legados -> Nome normalizado).
 * Não inventa custos fictícios caso o produto não esteja cadastrado ou esteja sem costPrice (> 0).
 */
export function findCatalogProductForItem(
  item: Partial<OrderItem>,
  catalogProducts: Partial<Product>[]
): Partial<Product> | undefined {
  if (!catalogProducts || catalogProducts.length === 0) return undefined;

  const byIdentity = findCatalogProductByIdentity(item, catalogProducts);
  if (byIdentity) return byIdentity;

  const nameNorm = normalizeProductName(item.name);
  if (nameNorm) {
    const byExactNorm = catalogProducts.find((p) => normalizeProductName(p.name) === nameNorm);
    if (byExactNorm) return byExactNorm;
  }

  return undefined;
}

/**
 * Converte o custo cadastrado no produto do catálogo para CUSTO POR PEÇA (respeitando 1 dúzia = 12 peças).
 */
export function getCatalogCostPerPiece(product?: Partial<Product>): number | undefined {
  if (!product || product.costPrice === undefined || product.costPrice === null) return undefined;
  const cost = Number(product.costPrice);
  if (isNaN(cost) || cost <= 0) return undefined;

  const unitLower = (product.unit || '').toLowerCase().trim();
  const salesUnit = product.salesUnit;

  if (
    salesUnit === 'duzia' ||
    unitLower === 'duzia' ||
    unitLower === 'dúzia' ||
    unitLower === 'dz'
  ) {
    const pack = product.packQuantity && product.packQuantity > 0 ? Number(product.packQuantity) : 12;
    return cost / pack;
  }

  if (
    salesUnit === 'dezena' ||
    unitLower === 'dezena' ||
    unitLower === 'dez'
  ) {
    const pack = product.packQuantity && product.packQuantity > 0 ? Number(product.packQuantity) : 10;
    return cost / pack;
  }

  if (salesUnit === 'caixa' || salesUnit === 'pacote' || unitLower === 'caixa' || unitLower === 'cx') {
    const pack = product.packQuantity && product.packQuantity > 0 ? Number(product.packQuantity) : 1;
    return cost / pack;
  }

  // Unidade (por peça)
  return cost;
}

/**
 * Converte o custo do catálogo para a unidade específica de venda de um item (dúzia = 12, dezena = 10, unidade = 1, caixa).
 */
export function getCatalogCostInItemUnit(
  product: Partial<Product> | undefined,
  itemUnit?: string,
  itemPackQuantity?: number
): number | undefined {
  const perPiece = getCatalogCostPerPiece(product);
  if (perPiece === undefined) return undefined;

  const u = (itemUnit || 'duzia').toLowerCase().trim();
  if (u === 'unidade' || u === 'un' || u === 'peça' || u === 'peca') {
    return Number(perPiece.toFixed(4));
  }
  if (u === 'dezena' || u === 'dez') {
    const pack = itemPackQuantity && itemPackQuantity > 0 ? itemPackQuantity : 10;
    return Number((perPiece * pack).toFixed(4));
  }
  if (u === 'caixa' || u === 'cx') {
    const pack = itemPackQuantity && itemPackQuantity > 0 ? itemPackQuantity : (product?.packQuantity && product.packQuantity > 1 ? product.packQuantity : 600);
    return Number((perPiece * pack).toFixed(4));
  }
  // Dúzia (1 dúzia = 12 peças)
  const pack = itemPackQuantity && itemPackQuantity > 0 ? itemPackQuantity : 12;
  return Number((perPiece * pack).toFixed(4));
}

/**
 * Busca o preço de custo padrão cadastrado no catálogo de produtos para um item
 * (respeitando a unidade de venda do item: 1 dúzia = 12 peças, 1 dezena = 10 peças).
 */
export function getCatalogCostForProduct(
  code?: string,
  name?: string,
  productId?: string,
  catalogProducts?: Partial<Product>[],
  targetUnit: string = 'duzia',
  targetPackQuantity?: number
): number | undefined {
  const catalog = catalogProducts ?? CATALOG_PRODUCTS;
  const matched = findCatalogProductForItem({ productId, code, name }, catalog);
  if (!matched) return undefined;
  const costInUnit = getCatalogCostInItemUnit(matched, targetUnit, targetPackQuantity);
  return costInUnit !== undefined ? Number(costInUnit.toFixed(2)) : undefined;
}

/**
 * Determina a quantidade total de peças de um item do pedido (1 dúzia = 12 peças, 1 dezena = 10 peças)
 */
export function resolveItemTotalPieces(item: OrderItem, catalogProduct?: Partial<Product>): number {
  const qty = Number(item.quantity) || 0;
  if (qty <= 0) return 0;

  const u = (item.unit || 'duzia').toLowerCase().trim();
  if (u === 'unidade' || u === 'un' || u === 'peça' || u === 'peca') {
    return qty;
  }
  if (u === 'dezena' || u === 'dez') {
    const pack = item.packQuantity && item.packQuantity > 0 ? Number(item.packQuantity) : 10;
    return item.totalPieces && item.totalPieces > 0 ? Number(item.totalPieces) : qty * pack;
  }
  if (u === 'duzia' || u === 'dúzia' || u === 'dz') {
    return item.totalPieces && item.totalPieces > 0 ? Number(item.totalPieces) : qty * 12;
  }
  if (u === 'caixa' || u === 'cx') {
    const pack =
      item.packQuantity && item.packQuantity > 0
        ? Number(item.packQuantity)
        : catalogProduct?.packQuantity && catalogProduct.packQuantity > 1
        ? Number(catalogProduct.packQuantity)
        : 600;
    return item.totalPieces && item.totalPieces > 0 ? Number(item.totalPieces) : qty * pack;
  }
  return item.totalPieces && item.totalPieces > 0
    ? Number(item.totalPieces)
    : qty * (item.packQuantity || 1);
}

/**
 * Obtém o valor total de venda praticado naquele item específico do pedido
 * (SEMPRE respeitando o preço negociado naquele pedido, nunca substituindo pelo catálogo).
 */
export function resolveItemSaleAmount(item: OrderItem): number {
  if (typeof item.subtotal === 'number' && !isNaN(item.subtotal) && item.subtotal > 0) {
    return Number(item.subtotal.toFixed(2));
  }
  const qty = Number(item.quantity) || 0;
  const u = (item.unit || 'duzia').toLowerCase().trim();
  if (u === 'unidade' || u === 'un' || u === 'peça' || u === 'peca') {
    const p = Number(item.pricePerPiece ?? item.unitPrice ?? 0);
    return Number((qty * p).toFixed(2));
  }
  if (item.pricingBasis === 'piece' && item.pricePerPiece && item.pricePerPiece > 0) {
    const pieces = resolveItemTotalPieces(item);
    return Number((pieces * Number(item.pricePerPiece)).toFixed(2));
  }
  if (u === 'dezena' || u === 'dez' || item.pricingBasis === 'ten') {
    const pack = item.packQuantity && item.packQuantity > 0 ? Number(item.packQuantity) : 10;
    const tenPrice = Number(
      item.unitPrice && item.unitPrice > 0
        ? item.unitPrice
        : item.pricePerPiece
        ? Number(item.pricePerPiece) * pack
        : 0
    );
    return Number((qty * tenPrice).toFixed(2));
  }
  const dozenPrice = Number(item.pricePerDozen ?? item.unitPrice ?? 0);
  return Number((qty * dozenPrice).toFixed(2));
}

/**
 * Calcula o custo total de um item usando APENAS custo próprio informado manualmente no item.
 */
export function calculateItemTotalCost(item: OrderItem): number | undefined {
  if (item.totalCost !== undefined && item.totalCost > 0) {
    return Number(item.totalCost.toFixed(2));
  }
  if (item.costPrice !== undefined && item.costPrice > 0) {
    const qty = Number(item.quantity) || 1;
    const u = (item.unit || 'duzia').toLowerCase().trim();
    const extra = Number(item.extraUnits) || 0;
    if (extra !== 0 && (u === 'duzia' || u === 'dúzia' || u === 'dz' || u === 'dezena' || u === 'dez')) {
      const pack = item.packQuantity && item.packQuantity > 0 ? Number(item.packQuantity) : u.startsWith('dez') ? 10 : 12;
      const pieces = item.totalPieces && item.totalPieces > 0 ? Number(item.totalPieces) : Math.max(1, qty * pack + extra);
      return Number(((pieces / pack) * item.costPrice).toFixed(2));
    }
    return Number((item.costPrice * qty).toFixed(2));
  }
  return undefined;
}

/**
 * FÓRMULA PRINCIPAL ITEM A ITEM E REGRA DE SEGURANÇA:
 * - Por item: (Preço de Venda praticado no pedido - Custo unitário do item) × Quantidade.
 * - Ordem de prioridade do Custo:
 *   1º) Custo próprio informado manualmente no item (preservado por pedido).
 *   2º) Custo cadastrado no produto correspondente do catálogo vivo (com conversão exata 1 dúzia = 12 peças).
 *   3º) Sem custo (> 0) no item e no catálogo: NÃO assumir custo 0; item gera R$ 0,00 e entra na contagem de pendências.
 * - Desconta valores já recebidos (commissionReceived).
 */
export function calculateOrderReceivable(
  order: Order,
  catalogProducts?: Partial<Product>[]
): OrderReceivableCalculation {
  const isCancelled = order.orderStatus === 'cancelado' || order.status === 'cancelled';
  const itemsList = order.items || [];

  if (isCancelled) {
    return {
      hasCostConfigured: false,
      costStatus: 'nao_configurado',
      hasPartialCost: false,
      itemsCount: itemsList.length,
      configuredItemsCount: 0,
      unconfiguredItemsCount: 0,
      saleAmount: 0,
      costAmount: 0,
      receivableExpected: 0,
      receivedAmount: 0,
      receivablePending: 0,
      isCancelled: true,
      calculationType: order.commissionType || 'margin',
    };
  }

  const saleAmount =
    order.invoicedAmount && order.invoicedAmount > 0
      ? Number(order.invoicedAmount.toFixed(2))
      : Number((order.totalAmount || 0).toFixed(2));

  const receivedAmount = Number((order.commissionReceived || 0).toFixed(2));

  // 1. Suporte opcional a comissão percentual (%) escolhida manualmente
  if (order.commissionType === 'percentage' && typeof order.commissionRate === 'number' && order.commissionRate > 0) {
    const expected = Number(((saleAmount * order.commissionRate) / 100).toFixed(2));
    const pending = Math.max(0, Number((expected - receivedAmount).toFixed(2)));
    return {
      hasCostConfigured: true,
      costStatus: 'configurado',
      hasPartialCost: false,
      itemsCount: itemsList.length,
      configuredItemsCount: itemsList.length,
      unconfiguredItemsCount: 0,
      saleAmount,
      costAmount: Math.max(0, Number((saleAmount - expected).toFixed(2))),
      receivableExpected: expected,
      receivedAmount,
      receivablePending: pending,
      isCancelled: false,
      calculationType: 'percentage',
    };
  }

  // 2. Suporte opcional a comissão fixa (R$) escolhida manualmente
  if (order.commissionType === 'fixed' && typeof order.commissionFixedValue === 'number' && order.commissionFixedValue > 0) {
    const expected = Number(order.commissionFixedValue.toFixed(2));
    const pending = Math.max(0, Number((expected - receivedAmount).toFixed(2)));
    return {
      hasCostConfigured: true,
      costStatus: 'configurado',
      hasPartialCost: false,
      itemsCount: itemsList.length,
      configuredItemsCount: itemsList.length,
      unconfiguredItemsCount: 0,
      saleAmount,
      costAmount: Math.max(0, Number((saleAmount - expected).toFixed(2))),
      receivableExpected: expected,
      receivedAmount,
      receivablePending: pending,
      isCancelled: false,
      calculationType: 'fixed',
    };
  }

  // 3. PADRÃO PRINCIPAL: Venda - Custo (Item a Item com Fallback ao Catálogo Vivo)
  const catalog = catalogProducts ?? CATALOG_PRODUCTS;

  if (itemsList.length > 0) {
    const anyManualItemCost = itemsList.some((it) => calculateItemTotalCost(it) !== undefined);
    const hasManualOrderTotalCost =
      !anyManualItemCost &&
      order.totalCost !== undefined &&
      order.totalCost !== null &&
      order.totalCost > 0;

    // Caso especial: usuário configurou manualmente o custo total consolidado do pedido via modal financeiro
    if (hasManualOrderTotalCost) {
      const costAmount = Number(Number(order.totalCost).toFixed(2));
      const receivableExpected = Math.max(0, Number((saleAmount - costAmount).toFixed(2)));
      const receivablePending = Math.max(0, Number((receivableExpected - receivedAmount).toFixed(2)));
      return {
        hasCostConfigured: true,
        costStatus: 'configurado',
        hasPartialCost: false,
        itemsCount: itemsList.length,
        configuredItemsCount: itemsList.length,
        unconfiguredItemsCount: 0,
        saleAmount,
        costAmount,
        receivableExpected,
        receivedAmount,
        receivablePending,
        isCancelled: false,
        calculationType: 'margin',
      };
    }

    let configuredItemsCount = 0;
    let unconfiguredItemsCount = 0;
    let configuredCostSum = 0;
    let configuredSaleSum = 0;
    let configuredMarginSum = 0;

    for (const it of itemsList) {
      const itemSale = resolveItemSaleAmount(it);
      // 1º Prioridade: custo próprio informado no item
      const manualCost = calculateItemTotalCost(it);
      let resolvedItemCost: number | undefined = manualCost;

      // 2º Prioridade: custo cadastrado no produto correspondente no catálogo vivo (1 dz = 12 pcs)
      if (resolvedItemCost === undefined) {
        const matchedProd = findCatalogProductForItem(it, catalog);
        const costPerPiece = getCatalogCostPerPiece(matchedProd);
        if (costPerPiece !== undefined && costPerPiece > 0) {
          const itemPieces = resolveItemTotalPieces(it, matchedProd);
          if (itemPieces > 0) {
            resolvedItemCost = Number((costPerPiece * itemPieces).toFixed(2));
          }
        }
      }

      // 3º Prioridade: sem custo (> 0) no item e no catálogo -> R$ 0,00 de ganho para este item
      if (resolvedItemCost !== undefined && resolvedItemCost > 0) {
        configuredItemsCount += 1;
        configuredSaleSum += itemSale;
        configuredCostSum += resolvedItemCost;
        configuredMarginSum += itemSale - resolvedItemCost;
      } else {
        unconfiguredItemsCount += 1;
      }
    }

    // Se nenhum item tiver custo informado, regra de segurança obrigatória: R$ 0,00
    if (configuredItemsCount === 0) {
      return {
        hasCostConfigured: false,
        costStatus: 'nao_configurado',
        hasPartialCost: false,
        itemsCount: itemsList.length,
        configuredItemsCount: 0,
        unconfiguredItemsCount,
        saleAmount,
        costAmount: 0,
        receivableExpected: 0,
        receivedAmount,
        receivablePending: 0,
        isCancelled: false,
        calculationType: 'margin',
      };
    }

    // Ajuste eventual de faturamento divergente/desconto quando todos os itens estão configurados
    let orderAdjustment = 0;
    if (unconfiguredItemsCount === 0) {
      const rawItemsTotal = itemsList.reduce((acc, it) => acc + resolveItemSaleAmount(it), 0);
      if (order.invoicedAmount && order.invoicedAmount > 0 && rawItemsTotal > 0) {
        orderAdjustment = order.invoicedAmount - rawItemsTotal;
      } else if (order.discountAmount && order.discountAmount > 0) {
        orderAdjustment = -order.discountAmount;
      }
    }

    const costAmount = Number(configuredCostSum.toFixed(2));
    const receivableExpected = Math.max(0, Number((configuredMarginSum + orderAdjustment).toFixed(2)));
    const receivablePending = Math.max(0, Number((receivableExpected - receivedAmount).toFixed(2)));

    return {
      hasCostConfigured: true,
      costStatus: 'configurado',
      hasPartialCost: unconfiguredItemsCount > 0,
      itemsCount: itemsList.length,
      configuredItemsCount,
      unconfiguredItemsCount,
      saleAmount,
      costAmount,
      receivableExpected,
      receivedAmount,
      receivablePending,
      isCancelled: false,
      calculationType: 'margin',
    };
  }

  // Fallback para pedidos sem array de itens detalhados, mas com totalCost informado manualmente
  if (order.totalCost !== undefined && order.totalCost !== null && order.totalCost > 0) {
    const costAmount = Number(order.totalCost.toFixed(2));
    const receivableExpected = Math.max(0, Number((saleAmount - costAmount).toFixed(2)));
    const receivablePending = Math.max(0, Number((receivableExpected - receivedAmount).toFixed(2)));
    return {
      hasCostConfigured: true,
      costStatus: 'configurado',
      hasPartialCost: false,
      itemsCount: 0,
      configuredItemsCount: 1,
      unconfiguredItemsCount: 0,
      saleAmount,
      costAmount,
      receivableExpected,
      receivedAmount,
      receivablePending,
      isCancelled: false,
      calculationType: 'margin',
    };
  }

  return {
    hasCostConfigured: false,
    costStatus: 'nao_configurado',
    hasPartialCost: false,
    itemsCount: 0,
    configuredItemsCount: 0,
    unconfiguredItemsCount: 0,
    saleAmount,
    costAmount: 0,
    receivableExpected: 0,
    receivedAmount,
    receivablePending: 0,
    isCancelled: false,
    calculationType: 'margin',
  };
}

/**
 * Retorna a lista exata de itens de um pedido que não possuem preço de custo
 * (nem no próprio item do pedido, nem no produto correspondente do catálogo).
 */
export function getOrderUnconfiguredCostItems(
  order: Order,
  catalogProducts?: Partial<Product>[]
): UnconfiguredCostItemDetail[] {
  const isCancelled = order.orderStatus === 'cancelado' || order.status === 'cancelled';
  if (isCancelled) return [];

  if (order.commissionType === 'percentage' && typeof order.commissionRate === 'number' && order.commissionRate > 0) {
    return [];
  }
  if (order.commissionType === 'fixed' && typeof order.commissionFixedValue === 'number' && order.commissionFixedValue > 0) {
    return [];
  }

  const itemsList = order.items || [];
  if (itemsList.length === 0) return [];

  const anyManualItemCost = itemsList.some((it) => calculateItemTotalCost(it) !== undefined);
  const hasManualOrderTotalCost =
    !anyManualItemCost &&
    order.totalCost !== undefined &&
    order.totalCost !== null &&
    order.totalCost > 0;
  if (hasManualOrderTotalCost) return [];

  const catalog = catalogProducts ?? CATALOG_PRODUCTS;
  const unconfigured: UnconfiguredCostItemDetail[] = [];

  for (const it of itemsList) {
    const manualCost = calculateItemTotalCost(it);
    let resolvedItemCost: number | undefined = manualCost;
    const matchedProd = findCatalogProductForItem(it, catalog);

    if (resolvedItemCost === undefined) {
      const costPerPiece = getCatalogCostPerPiece(matchedProd);
      if (costPerPiece !== undefined && costPerPiece > 0) {
        const itemPieces = resolveItemTotalPieces(it, matchedProd);
        if (itemPieces > 0) {
          resolvedItemCost = Number((costPerPiece * itemPieces).toFixed(2));
        }
      }
    }

    if (!(resolvedItemCost !== undefined && resolvedItemCost > 0)) {
      unconfigured.push({
        orderId: order.id,
        orderNumber: order.orderNumber || '-',
        clientName: order.clientShortName || order.clientName || order.customerName || 'Cliente',
        orderDate: order.orderDate || order.createdAt,
        productId: it.productId,
        code: (it.code || matchedProd?.code || 'SEM-CÓDIGO').trim(),
        name: resolveOrderItemDisplayName(it, catalog) || 'Item sem nome',
        quantity: Number(it.quantity) || 0,
        unit: it.unit || 'duzia',
        inCatalog: Boolean(matchedProd),
        catalogProductId: matchedProd?.id,
        order,
      });
    }
  }

  return unconfigured;
}

/**
 * Verifica se uma data pertence ao intervalo [startDate, endDate] inclusive.
 */
function isDateInOptionalRange(
  dateVal: string | Date | null | undefined,
  startDate?: Date | null,
  endDate?: Date | null
): boolean {
  if (!startDate && !endDate) return true;
  const d = parseDateSafely(dateVal);
  if (!d) return false;
  const t = d.getTime();
  if (startDate && t < startOfDay(startDate).getTime()) return false;
  if (endDate && t > endOfDay(endDate).getTime()) return false;
  return true;
}

/**
 * Consolida todos os indicadores do Dashboard para o período selecionado.
 * Considera exclusivamente pedidos ativos (não cancelados) para vendas, peças e valor a receber.
 */
export function calculateDashboardPeriodSummary(
  orders: Order[],
  catalogProducts: Partial<Product>[],
  financialMovements: FinancialMovement[] = [],
  financialEntries: FinancialEntry[] = [],
  range?: { startDate?: Date | null; endDate?: Date | null }
): DashboardPeriodSummary {
  const start = range?.startDate || null;
  const end = range?.endDate || null;

  const periodOrders = orders.filter((o) => isDateInOptionalRange(o.orderDate || o.createdAt, start, end));
  const activeOrders = periodOrders.filter((o) => o.orderStatus !== 'cancelado' && o.status !== 'cancelled');
  const cancelledOrders = periodOrders.filter((o) => o.orderStatus === 'cancelado' || o.status === 'cancelled');

  const activeOrdersCount = activeOrders.length;
  const activeSalesTotal = Number(activeOrders.reduce((s, o) => s + (o.totalAmount || 0), 0).toFixed(2));
  const activeDozens = activeOrders.reduce((s, o) => s + (o.totalDozens || 0), 0);
  const activePieces = activeOrders.reduce((s, o) => s + (o.totalPieces || 0), 0);

  const cancelledOrdersCount = cancelledOrders.length;
  const cancelledSalesTotal = Number(cancelledOrders.reduce((s, o) => s + (o.totalAmount || 0), 0).toFixed(2));
  const cancelledPieces = cancelledOrders.reduce((s, o) => s + (o.totalPieces || 0), 0);

  let generatedMarginTotal = 0;
  let receivedFromPeriodOrders = 0;
  let itemsWithoutCostCount = 0;
  let ordersWithoutCostCount = 0;
  let ordersWithCostCount = 0;
  const unconfiguredCostItems: UnconfiguredCostItemDetail[] = [];

  for (const order of activeOrders) {
    const calc = calculateOrderReceivable(order, catalogProducts);
    generatedMarginTotal += calc.receivableExpected;
    receivedFromPeriodOrders += calc.receivedAmount;
    itemsWithoutCostCount += calc.unconfiguredItemsCount;
    if (calc.unconfiguredItemsCount > 0) {
      unconfiguredCostItems.push(...getOrderUnconfiguredCostItems(order, catalogProducts));
    }
    if (calc.unconfiguredItemsCount > 0 || !calc.hasCostConfigured) {
      ordersWithoutCostCount += 1;
    }
    if (calc.hasCostConfigured) {
      ordersWithCostCount += 1;
    }
  }

  generatedMarginTotal = Number(generatedMarginTotal.toFixed(2));
  receivedFromPeriodOrders = Number(receivedFromPeriodOrders.toFixed(2));
  const valorAReceber = Math.max(0, Number((generatedMarginTotal - receivedFromPeriodOrders).toFixed(2)));

  // Movimentações e lançamentos financeiros no período
  const periodMovements = financialMovements.filter((m) => isDateInOptionalRange(m.date || m.createdAt, start, end));
  const periodEntries = financialEntries.filter((e) =>
    isDateInOptionalRange(e.paymentDate || e.dueDate || e.createdAt, start, end)
  );

  const movementsExpenses = periodMovements
    .filter((m) => m.type === 'despesa_operacional')
    .reduce((s, m) => s + (m.amount || 0), 0);
  const entriesExpenses = periodEntries
    .filter((e) => e.type === 'expense')
    .reduce((s, e) => s + (e.amount || 0), 0);
  const expensesInPeriod = Number(Math.max(movementsExpenses, entriesExpenses).toFixed(2));

  const movementsReceived = periodMovements
    .filter((m) => m.type === 'recebimento_comissao')
    .reduce((s, m) => s + (m.amount || 0), 0);
  const entriesReceived = periodEntries
    .filter((e) => e.type === 'commission' && e.status === 'received')
    .reduce((s, e) => s + (e.amount || 0), 0);
  const commissionReceivedInPeriod = Number(
    Math.max(receivedFromPeriodOrders, movementsReceived, entriesReceived).toFixed(2)
  );

  const netRevenueInPeriod = Number((commissionReceivedInPeriod - expensesInPeriod).toFixed(2));

  const recentOrders = [...periodOrders]
    .sort((a, b) => {
      const da = parseDateSafely(a.orderDate || a.createdAt)?.getTime() || 0;
      const db = parseDateSafely(b.orderDate || b.createdAt)?.getTime() || 0;
      if (db !== da) return db - da;
      return parseInt(b.orderNumber || '0', 10) - parseInt(a.orderNumber || '0', 10);
    })
    .slice(0, 10);

  return {
    activeOrders,
    cancelledOrders,
    recentOrders,
    activeOrdersCount,
    activeSalesTotal,
    activeDozens,
    activePieces,
    cancelledOrdersCount,
    cancelledSalesTotal,
    cancelledPieces,
    generatedMarginTotal,
    receivedFromPeriodOrders,
    valorAReceber,
    itemsWithoutCostCount,
    ordersWithoutCostCount,
    ordersWithCostCount,
    unconfiguredCostItems,
    expensesInPeriod,
    commissionReceivedInPeriod,
    netRevenueInPeriod,
  };
}

/**
 * Retorna a quantidade de peças por unidade de venda do produto (padrão: 12 para dúzia, 1 para peça).
 */
export function getProductPackQuantity(product?: Partial<Product>): number {
  if (!product) return 12;
  const u = (product.unit || '').toLowerCase().trim();
  if (product.salesUnit === 'duzia' || u === 'duzia' || u === 'dúzia' || u === 'dz') {
    return product.packQuantity && product.packQuantity > 0 ? Number(product.packQuantity) : 12;
  }
  if (product.salesUnit === 'dezena' || u === 'dezena' || u === 'dez') {
    return product.packQuantity && product.packQuantity > 0 ? Number(product.packQuantity) : 10;
  }
  if (
    product.salesUnit === 'caixa' ||
    product.salesUnit === 'pacote' ||
    u === 'caixa' ||
    u === 'cx' ||
    u === 'pacote' ||
    u === 'pct'
  ) {
    return product.packQuantity && product.packQuantity > 0 ? Number(product.packQuantity) : 1;
  }
  return 1;
}

/**
 * Calcula o Preço Galpão padrão: Custo + R$ 0,50 por peça (convertido para a unidade do produto).
 */
export function getDefaultGalpaoPrice(costPrice?: number, packQuantity: number = 12): number | undefined {
  if (costPrice === undefined || costPrice === null || isNaN(Number(costPrice)) || Number(costPrice) <= 0) {
    return undefined;
  }
  const pack = packQuantity > 0 ? packQuantity : 1;
  return Number((Number(costPrice) + 0.5 * pack).toFixed(2));
}

/**
 * Obtém o preço de tabela do produto na unidade nativa do catálogo para a faixa selecionada ('lojista' | 'galpao').
 */
export function getCatalogTierPriceInProductUnit(product: Partial<Product>, tier: PriceTier): number {
  const lojista = Number(product.lojistaPrice ?? product.salePrice ?? 0);
  if (tier === 'lojista') return Number(lojista.toFixed(2));

  if (product.galpaoPrice !== undefined && product.galpaoPrice !== null && Number(product.galpaoPrice) > 0) {
    return Number(Number(product.galpaoPrice).toFixed(2));
  }
  const pack = getProductPackQuantity(product);
  const autoGalpao = getDefaultGalpaoPrice(product.costPrice, pack);
  if (autoGalpao !== undefined && autoGalpao > 0) {
    return autoGalpao;
  }
  return Number(lojista.toFixed(2));
}

/**
 * Obtém o preço do produto para uma faixa ('lojista' | 'galpao') na base de negociação do item ('dozen' | 'ten' | 'piece'),
 * respeitando estritamente 1 dúzia = 12 peças e 1 dezena = 10 peças.
 */
export function getProductTierPriceForBasis(
  product: Partial<Product>,
  tier: PriceTier,
  basis: PricingBasis
): number {
  const nativePrice = getCatalogTierPriceInProductUnit(product, tier);
  const pack = getProductPackQuantity(product);
  const perPiece = pack > 0 ? nativePrice / pack : nativePrice;
  if (basis === 'piece') {
    return Number(perPiece.toFixed(2));
  }
  if (basis === 'ten') {
    if (pack === 10) return Number(nativePrice.toFixed(2));
    return Number((perPiece * 10).toFixed(2));
  }
  if (pack === 12) {
    return Number(nativePrice.toFixed(2));
  }
  return Number((perPiece * 12).toFixed(2));
}

export function getItemPackSize(item: Partial<OrderItem>): number {
  const u = (item.unit || 'duzia').toLowerCase().trim();
  if (u === 'unidade' || u === 'un' || u === 'peça' || u === 'peca') return 1;
  if (u === 'dezena' || u === 'dez') return item.packQuantity && item.packQuantity > 0 ? Number(item.packQuantity) : 10;
  if (u === 'caixa' || u === 'cx') return item.packQuantity && item.packQuantity > 0 ? Number(item.packQuantity) : 600;
  return item.packQuantity && item.packQuantity > 0 ? Number(item.packQuantity) : 12;
}

export function getPriceTierLabel(tier?: PriceTier): string {
  if (tier === 'galpao') return 'Preço Galpão';
  if (tier === 'lojista') return 'Preço Lojista';
  return 'Preço Lojista (Padrão)';
}

/**
 * Calcula o rateio transparente em 4 partes iguais (25% cada):
 * Sócio 1 (25%), Sócio 2 (25%), Sócio 3 (25%), Caixa da Empresa (25% — Cobertura de Custos e Reserva).
 * Se o resultado líquido for negativo ou zero, não distribui dívida como saldo positivo (cotas disponíveis = R$ 0,00).
 * Preserva precisão exata em centavos (eventual centavo residual de divisão não exata vai para o Caixa da Empresa).
 */
export function calculateFourPartCashSplit(netResult: number): FourPartCashSplit {
  const baseNetResult = Number((Number(netResult) || 0).toFixed(2));
  if (baseNetResult <= 0) {
    return {
      baseNetResult,
      distributableAmount: 0,
      isPositive: false,
      socio1: 0,
      socio2: 0,
      socio3: 0,
      caixaEmpresa: 0,
    };
  }

  const totalCents = Math.round(baseNetResult * 100);
  const quarterCents = Math.floor(totalCents / 4);
  const remainderCents = totalCents - quarterCents * 4;

  return {
    baseNetResult,
    distributableAmount: baseNetResult,
    isPositive: true,
    socio1: Number((quarterCents / 100).toFixed(2)),
    socio2: Number((quarterCents / 100).toFixed(2)),
    socio3: Number((quarterCents / 100).toFixed(2)),
    caixaEmpresa: Number(((quarterCents + remainderCents) / 100).toFixed(2)),
  };
}

