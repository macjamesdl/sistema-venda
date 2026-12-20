import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  Order,
  OrderItem,
  Product,
  PublicStorefrontProduct,
  StorefrontBanner,
  StorefrontBannerPlacement,
  StorefrontConfig,
} from '../types';
import { auth, db, sanitizeFirestoreData, isFirestoreWritesPausedForQuota } from './firebase';
import { SHARED_VITRINE_ID, SHARED_WORKSPACE_ID } from './workspace';
import { formatCurrency } from './formatters';
import { CATALOG_PRODUCTS } from '../data/catalogProducts';
import { LEGACY_PRODUCT_CODE_ALIASES, LEGACY_PRODUCT_ID_ALIASES } from './orderCalculations';
import { migrateDataUrlToMediaUrl } from './mediaStorage';
import { normalizeWhatsAppNumber } from './storefrontClientStorage';

import bannerTopoImg from '../assets/images/banner_atacado_topo_1794848236186.webp';
import bannerColecaoImg from '../assets/images/banner_colecao_verao_1794848235944.webp';
import bannerRodapeImg from '../assets/images/banner_atendimento_rodape_1794848236694.webp';

export const STOREFRONT_WHATSAPP_NUMBER = '558184068230';
export const STOREFRONT_WHATSAPP_DISPLAY = '+55 81 8406-8230';
export const STOREFRONT_LOCAL_STORAGE_KEY = 'meu_controle_vendas_storefront_config_v1';
export const STOREFRONT_ORDERS_LOCAL_KEY = 'meu_controle_vendas_storefront_orders_v1';
export const DEFAULT_PUBLIC_STORE_ID = SHARED_VITRINE_ID;

export const BANNER_PLACEMENT_LABELS: Record<StorefrontBannerPlacement, string> = {
  top: 'Topo da Página (Principal)',
  after_promos: 'Entre Promoções e Categorias',
  after_categories: 'Entre Categorias e Novidades',
  after_new: 'Entre Novidades e Mais Vendidos',
  after_bestsellers: 'Entre Mais Vendidos e Catálogo',
  footer: 'Rodapé da Página',
};

export interface ExtendedStorefrontConfig extends StorefrontConfig {
  notices?: string[];
  publicProducts?: PublicStorefrontProduct[];
  userId?: string;
  workspaceId?: string;
}

export const DEFAULT_STOREFRONT_NOTICES: string[] = [
  'VENDAS NO ATACADO EM DÚZIAS, DEZENAS E UNIDADES SELECIONADAS.',
  'ENVIAMOS PARA CARUARU, TORITAMA, SANTA CRUZ E TODO O BRASIL.',
  'PEDIDO ENVIADO COM NOTA EM PDF E ALERTA DIRETO PARA O ATENDIMENTO.',
  'DÚVIDAS SOBRE GRADES, TAMANHOS OU ESTOQUE? FALE COM NOSSO ATENDENTE.',
];

export const DEFAULT_STOREFRONT_BANNERS: StorefrontBanner[] = [
  {
    id: 'bn_top_atacado',
    placement: 'top',
    title: 'Catálogo Oficial Atacado · Seu Fornecedor',
    subtitle: 'Escolha suas peças em dúzias, dezenas ou unidades e finalize o pedido em minutos direto pelo WhatsApp.',
    ctaText: 'Ver Promoções',
    ctaTarget: '#promocoes',
    imageUrl: bannerTopoImg,
    active: true,
    order: 1,
  },
  {
    id: 'bn_mid_verao',
    placement: 'after_categories',
    title: 'Coleção Verão & Linha Fitness Direto de Fábrica',
    subtitle: 'Tricô, Dry Fit Colmeia, Poliamida e Leggings com envio ágil e atendimento personalizado.',
    ctaText: 'Explorar Novidades',
    ctaTarget: '#novidades',
    imageUrl: bannerColecaoImg,
    active: true,
    order: 1,
  },
  {
    id: 'bn_footer_estoque',
    placement: 'footer',
    title: 'Atendimento Comercial Direto · Polo de Confecções',
    subtitle: 'Separação rápida para lojistas e atacadistas. Confira suas peças no PDF automático ao finalizar.',
    ctaText: 'Falar no WhatsApp',
    ctaTarget: 'whatsapp',
    imageUrl: bannerRodapeImg,
    active: true,
    order: 1,
  },
];

export function buildDefaultStorefrontConfig(): ExtendedStorefrontConfig {
  return {
    storeName: 'Seu Fornecedor',
    whatsappNumber: STOREFRONT_WHATSAPP_NUMBER,
    banners: DEFAULT_STOREFRONT_BANNERS,
    promoItems: [
      { productId: 'prd_nl8w11', promoPrice: 126.0 },
      { productId: 'prd_bd5k01', promoPrice: 126.0 },
      { productId: 'prd_d9508', promoPrice: 186.0 },
      { productId: 'prd_dw5319', promoPrice: 132.0 },
    ],
    newArrivalIds: [],
    bestSellerIds: [
      'prd_bd5k01',
      'prd_d9508',
      'prd_toalha01',
      'prd_nl8w11',
      'prd_camisa_30_1',
      'prd_dw5319',
      'prd_regata_poliamida',
      'prd_nl5k16',
    ],
    autoLatestArrivals: true,
    allowSingleUnit: true,
    minOrderPieces: 0,
    minOrderAmount: 0,
    notices: DEFAULT_STOREFRONT_NOTICES,
    updatedAt: new Date().toISOString(),
  };
}

export function loadLocalStorefrontConfig(): ExtendedStorefrontConfig {
  const defaults = buildDefaultStorefrontConfig();
  try {
    const raw = localStorage.getItem(STOREFRONT_LOCAL_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ExtendedStorefrontConfig>;
    return {
      ...defaults,
      ...parsed,
      whatsappNumber: normalizeWhatsAppNumber(parsed.whatsappNumber || defaults.whatsappNumber),
      banners: Array.isArray(parsed.banners) && parsed.banners.length > 0 ? parsed.banners : defaults.banners,
      promoItems: Array.isArray(parsed.promoItems) ? parsed.promoItems : defaults.promoItems,
      newArrivalIds: Array.isArray(parsed.newArrivalIds) ? parsed.newArrivalIds : defaults.newArrivalIds,
      bestSellerIds: Array.isArray(parsed.bestSellerIds) ? parsed.bestSellerIds : defaults.bestSellerIds,
      autoLatestArrivals: parsed.autoLatestArrivals !== false,
      allowSingleUnit: parsed.allowSingleUnit !== false,
      minOrderPieces: Math.max(0, Math.floor(Number(parsed.minOrderPieces) || 0)),
      minOrderAmount: Math.max(0, Number(parsed.minOrderAmount) || 0),
      notices: Array.isArray(parsed.notices) && parsed.notices.length > 0 ? parsed.notices : defaults.notices,
    };
  } catch {
    return defaults;
  }
}

export function saveLocalStorefrontConfig(config: ExtendedStorefrontConfig): void {
  try {
    localStorage.setItem(STOREFRONT_LOCAL_STORAGE_KEY, JSON.stringify(config));
  } catch (err) {
    console.warn('Could not save storefront config locally:', err);
  }
}

const CATALOG_BY_ID = new Map(CATALOG_PRODUCTS.map((p) => [p.id, p]));
const CATALOG_BY_CODE = new Map(
  CATALOG_PRODUCTS.map((p) => [(p.code || '').trim().toUpperCase(), p])
);

export function resolveStorefrontProductPhoto(product: {
  id?: string;
  code?: string;
  photoUrl?: string;
}): string | undefined {
  const current = product.photoUrl;
  if (
    current &&
    (current.startsWith('data:') ||
      current.startsWith('http') ||
      current.startsWith('/api/media/') ||
      current.startsWith('/assets/aistudio/'))
  ) {
    return current;
  }

  const rawId = (product.id || '').trim();
  const mappedId = LEGACY_PRODUCT_ID_ALIASES[rawId.toLowerCase()] || rawId;
  const rawCode = (product.code || '').trim().toUpperCase();
  const mappedCode = LEGACY_PRODUCT_CODE_ALIASES[rawCode] || rawCode;

  const seed =
    CATALOG_BY_ID.get(rawId) ||
    CATALOG_BY_ID.get(mappedId) ||
    CATALOG_BY_CODE.get(rawCode) ||
    CATALOG_BY_CODE.get(mappedCode);

  if (seed?.photoUrl && seed.photoUrl.startsWith('/assets/aistudio/')) {
    return seed.photoUrl;
  }

  return current || seed?.photoUrl || undefined;
}

/**
 * Sanitiza os produtos para exibição pública no site de vendas,
 * omitindo estritamente qualquer informação interna (custo, lucro, margem, comissão).
 */
export function sanitizeProductsForStorefront(products: Partial<Product>[]): PublicStorefrontProduct[] {
  return products
    .filter((p) => p && p.status !== 'inactive' && Number(p.lojistaPrice ?? p.salePrice ?? 0) > 0)
    .map((p) => ({
      id: p.id || `prd_${p.code || Math.random().toString(36).slice(2, 7)}`,
      code: (p.code || '').trim(),
      name: (p.name || 'Produto').trim(),
      description: p.description || '',
      category: (p.category || 'Geral').trim(),
      supplierName: (p.supplierName || 'Seu Fornecedor').trim(),
      salesUnit: p.salesUnit || 'duzia',
      packQuantity: Number(p.packQuantity) > 0 ? Number(p.packQuantity) : p.salesUnit === 'unidade' ? 1 : 12,
      unit: p.unit || 'dúzia',
      salePrice: Number(p.lojistaPrice ?? p.salePrice ?? 0),
      lojistaPrice: Number(p.lojistaPrice ?? p.salePrice ?? 0),
      photoUrl: resolveStorefrontProductPhoto(p),
      minOrderQty: Number(p.minOrderQty) > 0 ? Number(p.minOrderQty) : 1,
      isPromotion: Boolean(p.isPromotion),
      promoPrice: p.promoPrice && p.promoPrice > 0 ? Number(p.promoPrice) : undefined,
      isNewArrival: Boolean(p.isNewArrival),
      isBestSeller: Boolean(p.isBestSeller),
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : undefined,
      status: 'active',
    }));
}

export async function publishStorefrontToFirestore(
  userId: string,
  config: ExtendedStorefrontConfig,
  products: Product[]
): Promise<void> {
  if (!userId || isFirestoreWritesPausedForQuota()) return;
  const sanitizedProducts = sanitizeProductsForStorefront(products);

  // Migrar eventuais imagens Base64 residuais de banners e produtos para Storage / midias
  const migratedBanners = await Promise.all(
    config.banners.map(async (b) => {
      const migratedUrl = b.imageUrl.startsWith('data:')
        ? (await migrateDataUrlToMediaUrl(b.imageUrl, 'banners', b.id)) || ''
        : b.imageUrl;
      return {
        ...b,
        imageUrl:
          migratedUrl.startsWith('data:') && migratedUrl.length > 250_000 ? '' : migratedUrl,
      };
    })
  );

  const migratedProducts: PublicStorefrontProduct[] = [];
  const MIGRATION_CONCURRENCY = 4;
  for (let i = 0; i < sanitizedProducts.length; i += MIGRATION_CONCURRENCY) {
    const chunk = sanitizedProducts.slice(i, i + MIGRATION_CONCURRENCY);
    const resolvedChunk = await Promise.all(
      chunk.map(async (sp) => {
        if (sp.photoUrl && sp.photoUrl.startsWith('data:')) {
          const migrated = await migrateDataUrlToMediaUrl(sp.photoUrl, 'products', sp.id);
          return { ...sp, photoUrl: migrated || sp.photoUrl };
        }
        return sp;
      })
    );
    migratedProducts.push(...resolvedChunk);
  }

  let runningInlineBytes = migratedBanners.reduce(
    (sum, b) => sum + (b.imageUrl.startsWith('data:') ? b.imageUrl.length : 0),
    0
  );
  const MAX_TOTAL_INLINE_BYTES = 750_000;

  const packedProducts = migratedProducts.map((sp) => {
    if (sp.photoUrl && sp.photoUrl.startsWith('data:')) {
      if (sp.photoUrl.length <= 180_000 && runningInlineBytes + sp.photoUrl.length <= MAX_TOTAL_INLINE_BYTES) {
        runningInlineBytes += sp.photoUrl.length;
        return sp;
      }
      return { ...sp, photoUrl: undefined };
    }
    return sp;
  });

  const now = new Date().toISOString();
  const baseConfigPayload = sanitizeFirestoreData({
    userId,
    workspaceId: SHARED_WORKSPACE_ID,
    storeName: config.storeName || 'Seu Fornecedor',
    whatsappNumber: normalizeWhatsAppNumber(config.whatsappNumber || STOREFRONT_WHATSAPP_NUMBER),
    banners: migratedBanners,
    promoItems: config.promoItems || [],
    newArrivalIds: config.newArrivalIds || [],
    bestSellerIds: config.bestSellerIds || [],
    autoLatestArrivals: config.autoLatestArrivals !== false,
    allowSingleUnit: config.allowSingleUnit !== false,
    minOrderPieces: Math.max(0, Math.floor(Number(config.minOrderPieces) || 0)),
    minOrderAmount: Math.max(0, Number(config.minOrderAmount) || 0),
    notices: config.notices || DEFAULT_STOREFRONT_NOTICES,
    updatedAt: now,
  });

  const publicStorePayload = sanitizeFirestoreData({
    ...baseConfigPayload,
    publicProducts: packedProducts,
  });

  // Config leve em `configuracoes` (sem duplicar o catálogo inteiro) e vitrine pública única em `vitrine_publica`
  await setDoc(doc(db, 'configuracoes', `vitrine_${SHARED_WORKSPACE_ID}`), baseConfigPayload, { merge: true });
  await setDoc(doc(db, 'vitrine_publica', SHARED_VITRINE_ID), publicStorePayload, { merge: true });

  // Invalida o cache TTL no servidor Express para atualizar imediatamente os visitantes
  try {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    if (idToken) {
      void fetch('/api/storefront/cache/invalidate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ storeId: SHARED_VITRINE_ID }),
      }).catch(() => {});
    }
  } catch {
    // ignore cache invalidation error
  }
}

/**
 * Espelha automaticamente alterações do catálogo (novo produto, edição de preço/foto, inativação ou exclusão)
 * para o documento público `vitrine_publica/vitrine_principal` e invalida o cache do servidor.
 * Requer usuário admin autenticado; nunca bloqueia nem interrompe a edição do painel se falhar.
 */
export async function syncPublicStorefrontCatalog(
  userId: string,
  products: Product[]
): Promise<void> {
  if (!userId || isFirestoreWritesPausedForQuota()) return;

  try {
    const sanitized = sanitizeProductsForStorefront(products).slice(0, 500);

    let runningInlineBytes = 0;
    const MAX_TOTAL_INLINE_BYTES = 550_000;
    const packedProducts = sanitized.map((sp) => {
      if (sp.photoUrl && sp.photoUrl.startsWith('data:')) {
        if (sp.photoUrl.length <= 160_000 && runningInlineBytes + sp.photoUrl.length <= MAX_TOTAL_INLINE_BYTES) {
          runningInlineBytes += sp.photoUrl.length;
          return sp;
        }
        return { ...sp, photoUrl: undefined };
      }
      return sp;
    });

    const localCfg = loadLocalStorefrontConfig();
    const now = new Date().toISOString();
    const payload = sanitizeFirestoreData({
      userId,
      workspaceId: SHARED_WORKSPACE_ID,
      storeName: localCfg.storeName || 'Seu Fornecedor',
      publicProducts: packedProducts,
      updatedAt: now,
    });

    await setDoc(doc(db, 'vitrine_publica', SHARED_VITRINE_ID), payload, { merge: true });

    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : '';
    if (idToken) {
      void fetch('/api/storefront/cache/invalidate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ storeId: SHARED_VITRINE_ID }),
      }).catch(() => {});
    }
  } catch (err) {
    console.warn('Auto-sync do catálogo para vitrine pública ignorado:', err);
  }
}

export function subscribeSharedStorefront(
  onUpdate: (config: ExtendedStorefrontConfig) => void
): () => void {
  return onSnapshot(
    doc(db, 'vitrine_publica', SHARED_VITRINE_ID),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Partial<ExtendedStorefrontConfig>;
      onUpdate(hydratePublicStorefrontData(data));
    },
    (err) => {
      console.warn('Storefront real-time listener warning:', err);
    }
  );
}

function hydratePublicStorefrontData(data: Partial<ExtendedStorefrontConfig>): ExtendedStorefrontConfig {
  const defaults = buildDefaultStorefrontConfig();
  return {
    ...defaults,
    ...data,
    whatsappNumber: normalizeWhatsAppNumber(data.whatsappNumber || defaults.whatsappNumber),
    banners:
      Array.isArray(data.banners) && data.banners.length > 0
        ? data.banners.map((b, idx) => ({
            ...b,
            imageUrl: b.imageUrl || DEFAULT_STOREFRONT_BANNERS[idx % DEFAULT_STOREFRONT_BANNERS.length].imageUrl,
          }))
        : defaults.banners,
    promoItems: Array.isArray(data.promoItems) ? data.promoItems : defaults.promoItems,
    newArrivalIds: Array.isArray(data.newArrivalIds) ? data.newArrivalIds : defaults.newArrivalIds,
    bestSellerIds: Array.isArray(data.bestSellerIds) ? data.bestSellerIds : defaults.bestSellerIds,
    autoLatestArrivals: data.autoLatestArrivals !== false,
    allowSingleUnit: data.allowSingleUnit !== false,
    minOrderPieces: Math.max(0, Math.floor(Number(data.minOrderPieces) || 0)),
    minOrderAmount: Math.max(0, Number(data.minOrderAmount) || 0),
    notices: Array.isArray(data.notices) && data.notices.length > 0 ? data.notices : defaults.notices,
    publicProducts: Array.isArray(data.publicProducts)
      ? data.publicProducts.map((sp) => ({
          ...sp,
          photoUrl: resolveStorefrontProductPhoto(sp),
        }))
      : undefined,
  };
}

export async function fetchPublicStorefrontFromFirestore(
  storeId: string
): Promise<ExtendedStorefrontConfig | null> {
  if (!storeId || storeId === '1' || storeId === 'true') {
    return null;
  }

  // 1. Tenta primeiro o cache TTL em memória do servidor Express (economia máxima de leituras no Firestore)
  try {
    const res = await fetch(`/api/storefront/public/${encodeURIComponent(storeId)}`);
    if (res.ok) {
      const json = (await res.json()) as { success?: boolean; config?: Partial<ExtendedStorefrontConfig> };
      if (json?.success && json.config) {
        return hydratePublicStorefrontData(json.config);
      }
    }
  } catch {
    // Fallback para leitura direta do Firestore
  }

  // 2. Fallback direto no Firestore caso o proxy ainda não tenha a resposta
  try {
    const snap = await getDoc(doc(db, 'vitrine_publica', storeId));
    if (!snap.exists()) return null;
    return hydratePublicStorefrontData(snap.data() as Partial<ExtendedStorefrontConfig>);
  } catch (err) {
    console.warn('Could not load public storefront from Firestore:', err);
    return null;
  }
}

export function getDefaultPublicProducts(): PublicStorefrontProduct[] {
  return sanitizeProductsForStorefront(CATALOG_PRODUCTS);
}

export function buildStorefrontWhatsAppOrderAlert(
  order: Order,
  pdfFileName: string,
  customerInfo: {
    name: string;
    phone: string;
    city: string;
    deliveryAddress: string;
    paymentTerms: string;
    notes?: string;
  },
  whatsappNumber?: string
): string {
  const targetPhone = normalizeWhatsAppNumber(whatsappNumber || STOREFRONT_WHATSAPP_NUMBER);
  const itemsLines = (order.items || [])
    .map((it: OrderItem, idx: number) => {
      const unitLabel = it.unit === 'unidade' ? 'un' : it.unit === 'dezena' ? 'dez' : 'dz';
      return `${idx + 1}. *${it.code}* - ${it.name}\n   Qtd: ${it.quantity} ${unitLabel} (${it.totalPieces || 0} pçs) | Unit: ${formatCurrency(it.unitPrice)} | Sub: ${formatCurrency(it.subtotal)}`;
    })
    .join('\n');

  const msg = [
    `🛍️ *NOVO PEDIDO VIA SITE DE VENDAS — SEU FORNECEDOR*`,
    `📋 *Pedido:* #${order.orderNumber}`,
    `📅 *Data:* ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
    ``,
    `👤 *Cliente / Loja:* ${customerInfo.name}`,
    `📱 *WhatsApp do Cliente:* ${customerInfo.phone}`,
    `📍 *Cidade / Entrega:* ${customerInfo.city} — ${customerInfo.deliveryAddress}`,
    `💳 *Pagamento:* ${customerInfo.paymentTerms}`,
    ``,
    `📦 *ITENS DO PEDIDO:*`,
    itemsLines,
    ``,
    `📊 *Resumo:* ${order.itemsCount} produto(s) | ${order.totalDozens || 0} dz | ${order.totalPieces || 0} peças`,
    `💰 *VALOR TOTAL DO PEDIDO: ${formatCurrency(order.totalAmount)}*`,
    customerInfo.notes ? `📝 *Obs:* ${customerInfo.notes}` : '',
    ``,
    `📄 *PDF do Pedido gerado:* ${pdfFileName}`,
    `_(Estou enviando/anexando o arquivo PDF gerado junto a esta mensagem para conferência)_`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');

  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(msg)}`;
}

export function buildAttendeeWhatsAppUrl(customMessage?: string, whatsappNumber?: string): string {
  const targetPhone = normalizeWhatsAppNumber(whatsappNumber || STOREFRONT_WHATSAPP_NUMBER);
  const text =
    customMessage ||
    'Olá! Estou acessando o Catálogo Online da Seu Fornecedor e gostaria de falar com um atendente.';
  return `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}`;
}
