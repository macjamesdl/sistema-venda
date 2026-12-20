import React, { useEffect, useState } from 'react';
import { Camera, ShoppingBag, X, ZoomIn, ZoomOut } from 'lucide-react';
import { PublicStorefrontProduct } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { computeStorefrontUnitPrice } from '../../lib/storefrontPricing';

interface ProductLightboxModalProps {
  product: PublicStorefrontProduct;
  canUploadPhoto: boolean;
  isUploadingPhoto: boolean;
  onUploadPhoto: (e: React.ChangeEvent<HTMLInputElement>, productId: string) => void;
  onClose: () => void;
  onBuyNow: (product: PublicStorefrontProduct) => void;
}

export const ProductLightboxModal: React.FC<ProductLightboxModalProps> = ({
  product,
  canUploadPhoto,
  isUploadingPhoto,
  onUploadPhoto,
  onClose,
  onBuyNow,
}) => {
  const [zoom, setZoom] = useState<number>(1);

  useEffect(() => {
    setZoom(1);
  }, [product.id]);

  if (!product.photoUrl) return null;

  const hasPromo = Boolean(
    product.isPromotion && product.promoPrice && product.promoPrice < product.salePrice
  );
  const val = hasPromo && product.promoPrice ? product.promoPrice : product.salePrice;
  const pieceVal = computeStorefrontUnitPrice(product, val, 'unidade').unitPrice;
  const dozenVal = computeStorefrontUnitPrice(product, val, 'duzia').unitPrice;

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[22px] max-w-4xl w-full max-h-[94vh] flex flex-col overflow-hidden shadow-2xl border border-[var(--border-strong)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header do Lightbox (Anchor) */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-5 py-3.5 border-b border-cyan-400/15 text-white flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] text-slate-300/80 font-medium uppercase tracking-wider">
              <span className="font-mono font-semibold text-cyan-300">{product.code}</span>
              <span className="mx-1.5">·</span>
              <span>{product.category}</span>
            </div>
            <h3 className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
              {product.name}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-plain="true"
              onClick={() => setZoom((z) => (z > 1 ? 1 : 1.5))}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              title="Alternar zoom"
            >
              {zoom > 1 ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
              <span className="num-tabular">{zoom > 1 ? '1x' : '1.5x'}</span>
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={() => setZoom((z) => (z === 2.2 ? 1 : 2.2))}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all num-tabular ${
                zoom === 2.2
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent'
                  : 'bg-white/10 hover:bg-white/20 text-white border-white/15'
              }`}
              title="Zoom máximo de detalhes"
            >
              2.2x
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={onClose}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border border-white/15 cursor-pointer transition-colors"
              aria-label="Fechar visualização"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Área da Imagem */}
        <div className="flex-1 bg-white/95 p-4 sm:p-6 overflow-auto flex items-center justify-center min-h-[280px] max-h-[68vh]">
          <img
            src={product.photoUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onClick={() => setZoom((z) => (z === 1 ? 1.8 : 1))}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className="max-w-full max-h-[58vh] w-auto h-auto object-contain transition-transform duration-200 contrast-[1.03] saturate-[1.04] cursor-zoom-in select-none"
          />
        </div>

        {/* Rodapé do Lightbox */}
        <div className="px-4 sm:px-5 py-4 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            {product.description && (
              <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mb-1.5">
                {product.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg sm:text-xl font-bold text-[var(--text-primary)] num-tabular">
                  {formatCurrency(pieceVal)}
                </span>
                <span className="text-xs font-semibold text-[var(--text-secondary)]">/ pç</span>
              </div>
              <span className="inline-flex items-center rounded-full bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 px-2.5 py-0.5 text-xs font-semibold num-tabular">
                Dúzia (12 pçs): {formatCurrency(dozenVal)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canUploadPhoto && (
              <label className="px-4 py-2.5 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors">
                <Camera className="w-3.5 h-3.5 text-cyan-500" />
                <span>{isUploadingPhoto ? 'Otimizando...' : 'Trocar Foto HD'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onUploadPhoto(e, product.id)}
                />
              </label>
            )}
            <button
              type="button"
              data-plain="true"
              onClick={() => onBuyNow(product)}
              className="px-6 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs sm:text-sm flex items-center gap-2 cursor-pointer shadow-lg shadow-cyan-500/20 transition-all"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Comprar Agora</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
