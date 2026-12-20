import React, { useEffect, useState } from 'react';
import { Minus, Package, Plus, ShoppingBag, X, ZoomIn } from 'lucide-react';
import { PublicStorefrontProduct, SalesUnit } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { computeStorefrontUnitPrice } from '../../lib/storefrontPricing';

interface QuickBuyModalProps {
  product: PublicStorefrontProduct;
  allowSingleUnit: boolean;
  onClose: () => void;
  onOpenLightbox: (product: PublicStorefrontProduct) => void;
  onAddAndContinue: (product: PublicStorefrontProduct, unit: SalesUnit, quantity: number) => void;
  onAddAndOpenCart: (product: PublicStorefrontProduct, unit: SalesUnit, quantity: number) => void;
}

export const QuickBuyModal: React.FC<QuickBuyModalProps> = ({
  product,
  allowSingleUnit,
  onClose,
  onOpenLightbox,
  onAddAndContinue,
  onAddAndOpenCart,
}) => {
  const canBuyUnit = allowSingleUnit || product.salesUnit === 'unidade';
  const [unit, setUnit] = useState<SalesUnit>(
    product.salesUnit === 'unidade' && canBuyUnit ? 'unidade' : 'duzia'
  );
  const [qty, setQty] = useState<number>(product.minOrderQty || 1);

  useEffect(() => {
    const nextCanBuyUnit = allowSingleUnit || product.salesUnit === 'unidade';
    setUnit(product.salesUnit === 'unidade' && nextCanBuyUnit ? 'unidade' : 'duzia');
    setQty(product.minOrderQty || 1);
  }, [product, allowSingleUnit]);

  const effectiveBase =
    product.isPromotion && product.promoPrice ? product.promoPrice : product.salePrice;
  const pieceVal = computeStorefrontUnitPrice(product, effectiveBase, 'unidade').unitPrice;
  const dozenVal = computeStorefrontUnitPrice(product, effectiveBase, 'duzia').unitPrice;
  const calc = computeStorefrontUnitPrice(product, effectiveBase, unit);
  const subtotal = Number((calc.unitPrice * qty).toFixed(2));
  const totalPcs = qty * calc.packQuantity;

  const unitOptions: { id: SalesUnit; label: string }[] = canBuyUnit
    ? [
        { id: 'duzia', label: 'Dúzia (12 pçs)' },
        { id: 'dezena', label: 'Dezena (10 pçs)' },
        { id: 'unidade', label: 'Unidade (1 pç)' },
      ]
    : [
        { id: 'duzia', label: 'Dúzia (12 pçs)' },
        { id: 'dezena', label: 'Dezena (10 pçs)' },
      ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[22px] max-w-md w-full overflow-hidden shadow-2xl border border-[var(--border-strong)] p-3.5 sm:p-4 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Image stage */}
        <div className="relative aspect-[3/2] rounded-[16px] bg-white/95 border border-[var(--border-hairline)] p-2 overflow-hidden">
          {product.photoUrl ? (
            <img
              src={product.photoUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onClick={() => onOpenLightbox(product)}
              className="w-full h-full object-contain contrast-[1.03] saturate-[1.04] cursor-zoom-in"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400 bg-slate-100 rounded-xl">
              <Package className="w-12 h-12" />
            </div>
          )}
          {product.photoUrl && (
            <button
              type="button"
              data-plain="true"
              onClick={() => onOpenLightbox(product)}
              className="absolute bottom-2.5 left-2.5 px-3 py-1 rounded-full bg-[#0B192C]/85 hover:bg-[#0B192C] backdrop-blur-md text-white border border-cyan-400/25 text-[11px] font-semibold flex items-center gap-1.5 shadow-sm cursor-zoom-in transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5 text-cyan-300" />
              <span>Ampliar Foto</span>
            </button>
          )}
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute top-2.5 right-2.5 p-2 rounded-full bg-[#0B192C]/80 hover:bg-[#0B192C] backdrop-blur-md border border-white/20 text-white shadow-sm cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-1 pb-1 space-y-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)] font-medium">
              <span className="font-mono font-semibold text-[var(--text-primary)] opacity-85">
                {product.code}
              </span>
              <span className="mx-1.5">·</span>
              <span>{product.category}</span>
            </div>
            <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5 leading-snug">
              {product.name}
            </h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-[var(--text-primary)] num-tabular">
                {formatCurrency(pieceVal)}{' '}
                <span className="text-xs font-semibold text-[var(--text-secondary)]">/ pç</span>
              </span>
              <span className="inline-flex items-center rounded-full bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 px-2.5 py-0.5 text-xs font-semibold num-tabular">
                Dúzia: {formatCurrency(dozenVal)}
              </span>
            </div>
            {product.description && (
              <p className="text-xs text-[var(--text-secondary)] mt-2 leading-relaxed">
                {product.description}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--text-secondary)] block">
              Escolha como deseja comprar:
            </label>
            <div className={`grid gap-2 ${canBuyUnit ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {unitOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-plain="true"
                  onClick={() => setUnit(opt.id)}
                  className={`py-2 px-2.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                    unit === opt.id
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent shadow-sm shadow-cyan-500/20'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-cyan-400/40'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Anchor Subtotal Box */}
          <div
            style={{ background: 'var(--bg-anchor)' }}
            className="p-4 rounded-2xl border border-cyan-400/20 text-white flex items-center justify-between gap-3 shadow-md"
          >
            <div>
              <div className="text-[11px] text-slate-300 num-tabular">
                {formatCurrency(calc.unitPrice)} /{' '}
                {unit === 'unidade' ? 'pç' : unit === 'dezena' ? 'dez' : 'dz'}
              </div>
              <div className="text-xl font-bold text-white num-tabular tracking-tight">
                {formatCurrency(subtotal)}
              </div>
              <div className="text-[11px] font-semibold text-cyan-300 num-tabular">
                Total: {totalPcs} peças
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-plain="true"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Diminuir quantidade"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-14 h-9 rounded-full text-center text-sm font-bold text-white bg-white/10 border border-white/20 outline-none focus:border-cyan-400 num-tabular"
              />
              <button
                type="button"
                data-plain="true"
                onClick={() => setQty((q) => q + 1)}
                aria-label="Aumentar quantidade"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              data-plain="true"
              onClick={() => onAddAndContinue(product, unit, qty)}
              className="w-full py-3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 cursor-pointer transition-all active:scale-[0.98]"
            >
              <Plus className="w-4 h-4" />
              <span>Adicionar e Continuar Comprando</span>
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={() => onAddAndOpenCart(product, unit, qty)}
              className="w-full py-2.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-cyan-500" />
              <span>Adicionar e Ir para a Sacola</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
