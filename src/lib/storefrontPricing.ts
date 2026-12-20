import type { PricingBasis, SalesUnit } from '../types';

export interface UnitPriceProductInput {
  salesUnit: SalesUnit | string;
  packQuantity?: number;
}

export interface ComputedUnitPrice {
  unitPrice: number;
  packQuantity: number;
  pricingBasis: PricingBasis;
}

/**
 * Fonte única de verdade para conversão de preços por peça, dezena e dúzia
 * compartilhada entre a vitrine (client) e o validador de pedidos no servidor.
 */
export function computeStorefrontUnitPrice(
  product: UnitPriceProductInput,
  basePriceInProductUnit: number,
  targetUnit: SalesUnit | string
): ComputedUnitPrice {
  const safeBase = Number.isFinite(basePriceInProductUnit) && basePriceInProductUnit >= 0
    ? basePriceInProductUnit
    : 0;

  const prodPack =
    product.salesUnit === 'duzia'
      ? product.packQuantity || 12
      : product.salesUnit === 'dezena'
      ? product.packQuantity || 10
      : product.salesUnit === 'unidade'
      ? 1
      : product.packQuantity || 12;

  const perPiece = prodPack > 0 ? safeBase / prodPack : safeBase;

  if (targetUnit === 'unidade') {
    return {
      unitPrice: Number(perPiece.toFixed(2)),
      packQuantity: 1,
      pricingBasis: 'piece',
    };
  }
  if (targetUnit === 'dezena') {
    return {
      unitPrice: Number((perPiece * 10).toFixed(2)),
      packQuantity: 10,
      pricingBasis: 'ten',
    };
  }
  return {
    unitPrice: Number((perPiece * 12).toFixed(2)),
    packQuantity: 12,
    pricingBasis: 'dozen',
  };
}

export interface StorefrontHtmlMetaInput {
  storeName?: string;
  storeUrl?: string;
  imageUrl?: string;
}

export interface StorefrontHtmlMeta {
  title: string;
  description: string;
  siteName: string;
  url?: string;
  imageUrl?: string;
}

export function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStorefrontHtmlMeta(input: StorefrontHtmlMetaInput): StorefrontHtmlMeta {
  const cleanName = String(input.storeName || '').trim() || 'Seu Fornecedor';
  const title = `${cleanName} — Catálogo Atacado Online`;
  const description = `Confira o catálogo atacado da ${cleanName} com preços por peça e dúzia, promoções atualizadas e pedido rápido direto no WhatsApp.`;
  const cleanUrl = String(input.storeUrl || '').trim();
  const cleanImage = String(input.imageUrl || '').trim();

  return {
    title,
    description,
    siteName: cleanName,
    url: cleanUrl || undefined,
    imageUrl: cleanImage || undefined,
  };
}

/**
 * Injeta metadados Open Graph / Twitter / Title da loja comercial no HTML
 * servido para links públicos (`/?loja=...`), melhorando a prévia no WhatsApp.
 */
export function injectStorefrontOpenGraphTags(html: string, meta: StorefrontHtmlMeta): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeSiteName = escapeHtmlAttr(meta.siteName);

  let output = html;

  if (/<title>[\s\S]*?<\/title>/i.test(output)) {
    output = output.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${safeTitle}</title>`);
  }

  output = output.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta name="description" content="${safeDesc}" />`
  );
  output = output.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:title" content="${safeTitle}" />`
  );
  output = output.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    () => `<meta property="og:description" content="${safeDesc}" />`
  );

  const extraTags: string[] = [
    `    <meta property="og:site_name" content="${safeSiteName}" />`,
    `    <meta property="og:locale" content="pt_BR" />`,
    `    <meta name="twitter:title" content="${safeTitle}" />`,
    `    <meta name="twitter:description" content="${safeDesc}" />`,
  ];

  if (meta.url) {
    const safeUrl = escapeHtmlAttr(meta.url);
    extraTags.push(`    <meta property="og:url" content="${safeUrl}" />`);
  }
  if (meta.imageUrl) {
    const safeImg = escapeHtmlAttr(meta.imageUrl);
    extraTags.push(`    <meta property="og:image" content="${safeImg}" />`);
    extraTags.push(`    <meta name="twitter:image" content="${safeImg}" />`);
  }

  if (/<\/head>/i.test(output)) {
    output = output.replace(/<\/head>/i, () => `${extraTags.join('\n')}\n  </head>`);
  }

  return output;
}
