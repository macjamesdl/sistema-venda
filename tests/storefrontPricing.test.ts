import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStorefrontHtmlMeta,
  computeStorefrontUnitPrice,
  escapeHtmlAttr,
  injectStorefrontOpenGraphTags,
} from '../src/lib/storefrontPricing';

describe('storefrontPricing', () => {
  it('converts dozen-based product prices to piece, ten, and dozen accurately', () => {
    const product = { salesUnit: 'duzia', packQuantity: 12 };

    const piece = computeStorefrontUnitPrice(product, 120, 'unidade');
    assert.deepEqual(piece, { unitPrice: 10, packQuantity: 1, pricingBasis: 'piece' });

    const ten = computeStorefrontUnitPrice(product, 120, 'dezena');
    assert.deepEqual(ten, { unitPrice: 100, packQuantity: 10, pricingBasis: 'ten' });

    const dozen = computeStorefrontUnitPrice(product, 120, 'duzia');
    assert.deepEqual(dozen, { unitPrice: 120, packQuantity: 12, pricingBasis: 'dozen' });
  });

  it('converts unit-based and ten-based product prices cleanly with 2-decimal rounding', () => {
    const unitProduct = { salesUnit: 'unidade', packQuantity: 1 };
    assert.deepEqual(computeStorefrontUnitPrice(unitProduct, 14.5, 'duzia'), {
      unitPrice: 174,
      packQuantity: 12,
      pricingBasis: 'dozen',
    });

    const tenProduct = { salesUnit: 'dezena', packQuantity: 10 };
    assert.deepEqual(computeStorefrontUnitPrice(tenProduct, 33.33, 'unidade'), {
      unitPrice: 3.33,
      packQuantity: 1,
      pricingBasis: 'piece',
    });
  });

  it('injects customized WhatsApp Open Graph tags and escapes unsafe HTML characters', () => {
    const sampleHtml = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <title>Meu Controle de Vendas - Gestão de Vendas Externas</title>
    <meta name="description" content="Sistema interno de vendas." />
    <meta property="og:title" content="Meu Controle de Vendas - Gestão de Vendas Externas" />
    <meta property="og:description" content="Sistema interno de vendas." />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body></body>
</html>`;

    const meta = buildStorefrontHtmlMeta({
      storeName: 'Seu Fornecedor "Atacado" & <Cia>',
      storeUrl: 'https://loja.exemplo.com/?loja=vitrine_principal',
      imageUrl: 'https://loja.exemplo.com/api/media/hero123',
    });

    const injected = injectStorefrontOpenGraphTags(sampleHtml, meta);

    assert.equal(escapeHtmlAttr('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
    assert.match(
      injected,
      /<title>Seu Fornecedor &quot;Atacado&quot; &amp; &lt;Cia&gt; — Catálogo Atacado Online<\/title>/
    );
    assert.match(
      injected,
      /<meta property="og:title" content="Seu Fornecedor &quot;Atacado&quot; &amp; &lt;Cia&gt; — Catálogo Atacado Online" \/>/
    );
    assert.match(injected, /<meta property="og:site_name" content="Seu Fornecedor &quot;Atacado&quot; &amp; &lt;Cia&gt;" \/>/);
    assert.match(injected, /<meta property="og:url" content="https:\/\/loja\.exemplo\.com\/\?loja=vitrine_principal" \/>/);
    assert.match(injected, /<meta property="og:image" content="https:\/\/loja\.exemplo\.com\/api\/media\/hero123" \/>/);
    assert.match(injected, /<meta name="twitter:title" content="Seu Fornecedor &quot;Atacado&quot; &amp; &lt;Cia&gt; — Catálogo Atacado Online" \/>/);
    assert.ok(!injected.includes('Gestão de Vendas Externas'));
  });
});
