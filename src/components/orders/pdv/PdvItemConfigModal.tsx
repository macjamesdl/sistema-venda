import React, { useEffect, useState } from 'react';
import { Minus, Package, Plus, ShoppingBag, X, ZoomIn } from 'lucide-react';
import { OrderItem, PricingBasis, PriceTier, Product } from '../../../types';
import { formatCurrency } from '../../../lib/formatters';
import {
  getCatalogCostInItemUnit,
  getProductTierPriceForBasis,
} from '../../../lib/orderCalculations';

interface PdvItemConfigModalProps {
  product: Product;
  initialItem?: OrderItem | null;
  onClose: () => void;
  onOpenLightbox: (product: Product) => void;
  onConfirm: (item: OrderItem) => void;
}

export const PdvItemConfigModal: React.FC<PdvItemConfigModalProps> = ({
  product,
  initialItem = null,
  onClose,
  onOpenLightbox,
  onConfirm,
}) => {
  const defaultUnit: 'duzia' | 'dezena' | 'unidade' = initialItem
    ? initialItem.unit === 'dezena'
      ? 'dezena'
      : initialItem.unit === 'unidade'
      ? 'unidade'
      : 'duzia'
    : product.salesUnit === 'dezena'
    ? 'dezena'
    : product.salesUnit === 'unidade'
    ? 'unidade'
    : 'duzia';

  const defaultBasis: PricingBasis = initialItem
    ? defaultUnit === 'unidade' || initialItem.pricingBasis === 'piece'
      ? 'piece'
      : defaultUnit === 'dezena'
      ? 'ten'
      : 'dozen'
    : defaultUnit === 'unidade'
    ? 'piece'
    : defaultUnit === 'dezena'
    ? 'ten'
    : 'dozen';

  const defaultTier: PriceTier = initialItem?.priceTier || 'lojista';

  const [packUnit, setPackUnit] = useState<'duzia' | 'dezena' | 'unidade'>(defaultUnit);
  const [pricingBasis, setPricingBasis] = useState<PricingBasis>(defaultBasis);
  const [priceTier, setPriceTier] = useState<PriceTier>(defaultTier);
  const [quantity, setQuantity] = useState<number | ''>(initialItem ? initialItem.quantity : 1);
  const [extraUnits, setExtraUnits] = useState<number>(
    initialItem && defaultUnit !== 'unidade' ? Number(initialItem.extraUnits) || 0 : 0
  );
  const [isManualPrice, setIsManualPrice] = useState<boolean>(Boolean(initialItem?.isManualPrice));
  const [negotiatedPrice, setNegotiatedPrice] = useState<number | ''>(() => {
    if (initialItem) {
      const itemPack =
        initialItem.packQuantity ||
        (defaultUnit === 'unidade' ? 1 : defaultUnit === 'dezena' ? 10 : 12);
      if (defaultBasis === 'piece') {
        return initialItem.pricePerPiece ?? Number((initialItem.unitPrice / itemPack).toFixed(2));
      }
      return defaultUnit === 'dezena'
        ? initialItem.unitPrice
        : initialItem.pricePerDozen ?? initialItem.unitPrice;
    }
    return getProductTierPriceForBasis(product, defaultTier, defaultBasis);
  });
  const [negotiatedCost, setNegotiatedCost] = useState<number | ''>(() => {
    if (initialItem) {
      const itemPack =
        initialItem.packQuantity ||
        (defaultUnit === 'unidade' ? 1 : defaultUnit === 'dezena' ? 10 : 12);
      if (initialItem.costPrice && initialItem.costPrice > 0) {
        return defaultBasis === 'piece'
          ? Number((initialItem.costPrice / itemPack).toFixed(2))
          : initialItem.costPrice;
      }
      return '';
    }
    const costUnit = defaultBasis === 'piece' ? 'unidade' : defaultUnit;
    const catCost = getCatalogCostInItemUnit(product, costUnit);
    return catCost && catCost > 0 ? Number(catCost.toFixed(2)) : '';
  });
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setErrorMsg('');
  }, [product.id]);

  const isDezena = packUnit === 'dezena';
  const isUnidade = packUnit === 'unidade';
  const packSize = isUnidade ? 1 : isDezena ? 10 : 12;
  const isPerPiece = isUnidade || pricingBasis === 'piece';
  const effectiveBasis: PricingBasis = isPerPiece ? 'piece' : isDezena ? 'ten' : 'dozen';

  const numericQty = Number(quantity) || 0;
  const effectiveExtraUnits = isUnidade ? 0 : extraUnits;
  const totalPieces = numericQty > 0 ? Math.max(1, numericQty * packSize + effectiveExtraUnits) : 0;
  const enteredPrice = negotiatedPrice !== '' ? Number(negotiatedPrice) : 0;
  const enteredCost = negotiatedCost !== '' ? Number(negotiatedCost) : 0;

  const subtotal =
    numericQty <= 0
      ? 0
      : isPerPiece
      ? totalPieces * enteredPrice
      : effectiveExtraUnits !== 0
      ? (totalPieces / packSize) * enteredPrice
      : numericQty * enteredPrice;

  const equivalentPricePerPack = isPerPiece ? enteredPrice * packSize : enteredPrice;
  const equivalentPricePerPiece = isPerPiece
    ? enteredPrice
    : enteredPrice > 0
    ? enteredPrice / packSize
    : 0;
  const equivalentPricePerDozen = Number((equivalentPricePerPiece * 12).toFixed(2));

  const hasEnteredCost = negotiatedCost !== '' && !isNaN(enteredCost) && enteredCost > 0;
  const equivalentCostPerPack = isPerPiece ? enteredCost * packSize : enteredCost;
  const totalCost =
    hasEnteredCost && numericQty > 0
      ? effectiveExtraUnits !== 0
        ? Number(((totalPieces / packSize) * equivalentCostPerPack).toFixed(2))
        : Number((equivalentCostPerPack * numericQty).toFixed(2))
      : undefined;

  const handleTogglePackUnit = (nextUnit: 'duzia' | 'dezena' | 'unidade') => {
    if (nextUnit === packUnit) return;
    const oldPack = packUnit === 'unidade' ? 1 : packUnit === 'dezena' ? 10 : 12;
    const newPack = nextUnit === 'unidade' ? 1 : nextUnit === 'dezena' ? 10 : 12;
    const nextBasis: PricingBasis =
      nextUnit === 'unidade'
        ? 'piece'
        : pricingBasis === 'piece'
        ? 'piece'
        : nextUnit === 'dezena'
        ? 'ten'
        : 'dozen';

    setPackUnit(nextUnit);
    setPricingBasis(nextBasis);
    if (nextUnit === 'unidade') {
      setExtraUnits(0);
    } else if (numericQty > 0) {
      const minExtra = -(numericQty * newPack - 1);
      if (extraUnits < minExtra) setExtraUnits(minExtra);
    }

    if (!isManualPrice) {
      setNegotiatedPrice(getProductTierPriceForBasis(product, priceTier, nextBasis));
    } else if (negotiatedPrice !== '' && !isNaN(Number(negotiatedPrice))) {
      const curVal = Number(negotiatedPrice);
      const perPiece = isPerPiece ? curVal : curVal / oldPack;
      setNegotiatedPrice(
        nextBasis === 'piece' ? Number(perPiece.toFixed(2)) : Number((perPiece * newPack).toFixed(2))
      );
    }

    if (negotiatedCost !== '' && !isNaN(Number(negotiatedCost))) {
      const curCost = Number(negotiatedCost);
      const costPerPiece = isPerPiece ? curCost : curCost / oldPack;
      setNegotiatedCost(
        nextBasis === 'piece'
          ? Number(costPerPiece.toFixed(2))
          : Number((costPerPiece * newPack).toFixed(2))
      );
    }
  };

  const handleTogglePricingBasis = (nextBasis: PricingBasis) => {
    if (nextBasis === pricingBasis || isUnidade) return;
    setPricingBasis(nextBasis);

    if (!isManualPrice) {
      setNegotiatedPrice(getProductTierPriceForBasis(product, priceTier, nextBasis));
    } else if (negotiatedPrice !== '' && !isNaN(Number(negotiatedPrice))) {
      const curVal = Number(negotiatedPrice);
      const converted = nextBasis === 'piece' ? curVal / packSize : curVal * packSize;
      setNegotiatedPrice(Number(converted.toFixed(2)));
    }

    if (negotiatedCost !== '' && !isNaN(Number(negotiatedCost))) {
      const curCost = Number(negotiatedCost);
      const converted = nextBasis === 'piece' ? curCost / packSize : curCost * packSize;
      setNegotiatedCost(Number(converted.toFixed(2)));
    }
  };

  const handleSelectTier = (nextTier: PriceTier) => {
    setPriceTier(nextTier);
    setIsManualPrice(false);
    setNegotiatedPrice(getProductTierPriceForBasis(product, nextTier, effectiveBasis));
  };

  const handleStepQty = (delta: number) => {
    const nextQty = Math.max(1, (Number(quantity) || 1) + delta);
    setQuantity(nextQty);
    if (!isUnidade) {
      const minExtra = -(nextQty * packSize - 1);
      if (extraUnits < minExtra) setExtraUnits(minExtra);
    }
  };

  const handleStepExtraUnits = (delta: number) => {
    if (isUnidade) return;
    const minExtra = -(Math.max(1, numericQty) * packSize - 1);
    setExtraUnits((prev) => Math.max(minExtra, prev + delta));
  };

  const handleConfirm = () => {
    if (numericQty <= 0) {
      setErrorMsg('Informe uma quantidade maior que zero.');
      return;
    }
    if (enteredPrice <= 0) {
      setErrorMsg('Informe um preço de venda válido.');
      return;
    }

    const catalogExpected = getProductTierPriceForBasis(product, priceTier, effectiveBasis);
    const manualOverride = isManualPrice && Math.abs(enteredPrice - catalogExpected) > 0.009;

    const item: OrderItem = {
      productId: product.id,
      code: product.code,
      name: product.name,
      unit: packUnit,
      packQuantity: packSize,
      quantity: numericQty,
      ...(effectiveExtraUnits !== 0 ? { extraUnits: effectiveExtraUnits } : {}),
      totalPieces,
      pricingBasis: effectiveBasis,
      priceTier,
      isManualPrice: manualOverride,
      pricePerPiece: Number(equivalentPricePerPiece.toFixed(2)),
      pricePerDozen: equivalentPricePerDozen,
      unitPrice: Number(equivalentPricePerPack.toFixed(2)),
      subtotal: Number(subtotal.toFixed(2)),
      ...(hasEnteredCost
        ? {
            costPrice: Number(equivalentCostPerPack.toFixed(2)),
            totalCost,
          }
        : {}),
    };

    onConfirm(item);
  };

  const catalogLojistaPiece = getProductTierPriceForBasis(product, 'lojista', 'piece');
  const catalogGalpaoPiece = getProductTierPriceForBasis(product, 'galpao', 'piece');

  return (
    <div
      className="fixed inset-0 z-[65] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-t-[24px] sm:rounded-[22px] max-w-lg w-full max-h-[94dvh] flex flex-col overflow-hidden shadow-2xl border border-[var(--border-strong)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Product Visual Header (Crisp white photo stage for studio cutouts) */}
        <div className="relative h-44 sm:h-48 bg-white border-b border-[var(--border-hairline)] p-3 shrink-0 flex items-center justify-center">
          {product.photoUrl ? (
            <img
              src={product.photoUrl}
              alt={product.name}
              referrerPolicy="no-referrer"
              onClick={() => onOpenLightbox(product)}
              className="w-full h-full object-contain contrast-[1.03] saturate-[1.04] cursor-zoom-in"
            />
          ) : (
            <div className="w-full h-full rounded-2xl bg-slate-100 flex flex-col items-center justify-center text-slate-400 gap-1">
              <Package className="w-10 h-10" />
              <span className="font-mono text-xs font-bold text-slate-500">{product.code}</span>
            </div>
          )}

          {product.photoUrl && (
            <button
              type="button"
              data-plain="true"
              onClick={() => onOpenLightbox(product)}
              className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-zoom-in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              <span>Ampliar Foto</span>
            </button>
          )}

          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar"
            className="absolute top-3 right-3 p-2 rounded-full bg-white/95 border border-slate-200 text-slate-700 hover:bg-slate-100 shadow-xs cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Config Body */}
        <div className="p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain space-y-4 text-xs">
          {/* Product Identity & Reference Prices */}
          <div>
            <div className="text-[11px] text-[var(--text-muted)] font-medium">
              <span className="font-mono font-bold text-[var(--text-secondary)]">{product.code}</span>
              <span className="mx-1.5">·</span>
              <span>{product.category || 'Catálogo'}</span>
            </div>
            <h3 className="text-base font-extrabold text-[var(--text-primary)] mt-0.5 leading-snug">
              {product.name}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-secondary)] num-tabular">
              <span>
                Lojista:{' '}
                <strong className="text-[var(--text-primary)]">
                  {formatCurrency(catalogLojistaPiece)}/pç
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Galpão:{' '}
                <strong className="text-amber-500">{formatCurrency(catalogGalpaoPiece)}/pç</strong>
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 font-semibold">
              {errorMsg}
            </div>
          )}

          {/* Unidade de Pacote */}
          <div className="space-y-1.5">
            <label className="font-bold text-[var(--text-secondary)] block">Unidade de Venda</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'duzia', shortLabel: 'Dúzia (12)', label: 'Dúzia (12 pçs)' },
                  { id: 'dezena', shortLabel: 'Dezena (10)', label: 'Dezena (10 pçs)' },
                  { id: 'unidade', shortLabel: 'Unid. (1)', label: 'Unidade (1 pç)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-plain="true"
                  onClick={() => handleTogglePackUnit(opt.id)}
                  className={`py-2.5 sm:py-2 px-1.5 sm:px-2 rounded-full text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap ${
                    packUnit === opt.id
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent shadow-sm'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Quantidade + Peças Avulsas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="font-bold text-[var(--text-secondary)] block">
                Qtd ({isUnidade ? 'Unidades' : isDezena ? 'Dezenas' : 'Dúzias'})
              </label>
              <div className="flex items-center border border-[var(--border-strong)] rounded-xl overflow-hidden bg-[var(--bg-input)]">
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => handleStepQty(-1)}
                  aria-label="Diminuir quantidade"
                  className="px-3.5 py-3 sm:py-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
                >
                  <Minus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={quantity}
                  onChange={(e) => {
                    const v = e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value, 10));
                    setQuantity(v);
                    if (typeof v === 'number' && !isUnidade) {
                      const minExtra = -(v * packSize - 1);
                      if (extraUnits < minExtra) setExtraUnits(minExtra);
                    }
                  }}
                  className="w-full py-2 text-center font-extrabold text-sm text-[var(--text-primary)] bg-[var(--bg-subtle)] border-x border-[var(--border-hairline)] num-tabular focus:outline-none"
                />
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => handleStepQty(1)}
                  aria-label="Aumentar quantidade"
                  className="px-3.5 py-3 sm:py-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
                >
                  <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                </button>
              </div>
            </div>

            {!isUnidade ? (
              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-secondary)] block">
                  Ajuste Avulso (+/- peças)
                </label>
                <div className="flex items-center justify-between border border-[var(--border-hairline)] rounded-xl p-1 bg-[var(--bg-subtle)] h-[42px]">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleStepExtraUnits(-1)}
                    disabled={totalPieces <= 1}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-hairline)] text-rose-500 font-bold hover:bg-rose-500/10 disabled:opacity-35 cursor-pointer"
                  >
                    -1 un
                  </button>
                  <span className="font-bold text-[var(--text-primary)] num-tabular">
                    {extraUnits > 0 ? `+${extraUnits} un` : extraUnits < 0 ? `${extraUnits} un` : '0 un'}
                  </span>
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleStepExtraUnits(1)}
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-card)] border border-[var(--border-hairline)] text-cyan-500 font-bold hover:bg-cyan-500/10 cursor-pointer"
                  >
                    +1 un
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="font-bold text-[var(--text-secondary)] block">Total em Peças</label>
                <div className="h-[42px] px-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center font-bold text-[var(--text-primary)] num-tabular">
                  {totalPieces} {totalPieces === 1 ? 'peça' : 'peças'}
                </div>
              </div>
            )}
          </div>

          {/* Preço de Venda (com Lojista/Galpão por produto) + Custo */}
          <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
            {!isUnidade && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-secondary)]">Digitar preço por:</span>
                <div className="inline-flex rounded-full p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleTogglePricingBasis(isDezena ? 'ten' : 'dozen')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                      !isPerPiece
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isDezena ? 'Dezena' : 'Dúzia'}
                  </button>
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleTogglePricingBasis('piece')}
                    className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                      isPerPiece
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Peça
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="font-bold text-[var(--text-secondary)]">
                    Venda / {isPerPiece ? 'Peça' : isDezena ? 'Dezena' : 'Dúzia'}
                  </label>
                  <div className="inline-flex rounded-full p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => handleSelectTier('lojista')}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                        priceTier === 'lojista' && !isManualPrice
                          ? 'bg-cyan-500 text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Lojista
                    </button>
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => handleSelectTier('galpao')}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer transition-colors ${
                        priceTier === 'galpao' && !isManualPrice
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Galpão
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  value={negotiatedPrice}
                  onChange={(e) => {
                    setIsManualPrice(true);
                    setNegotiatedPrice(e.target.value === '' ? '' : parseFloat(e.target.value));
                  }}
                  className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] font-bold text-sm text-[var(--text-primary)] num-tabular"
                />
              </div>

              <div>
                <label className="font-bold text-[var(--text-secondary)] block mb-1">
                  Custo / {isPerPiece ? 'Peça' : isDezena ? 'Dezena' : 'Dúzia'} (Opcional)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="A configurar"
                  value={negotiatedCost}
                  onChange={(e) =>
                    setNegotiatedCost(e.target.value === '' ? '' : parseFloat(e.target.value))
                  }
                  className="bento-input w-full px-3 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] font-semibold text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] num-tabular"
                />
              </div>
            </div>
          </div>

          {/* Live Subtotal Anchor Card */}
          <div
            style={{ background: 'var(--bg-anchor)' }}
            className="p-3.5 rounded-[18px] border border-cyan-400/20 text-white flex items-center justify-between gap-3 shadow-lg shadow-slate-950/20"
          >
            <div>
              <div className="text-[11px] text-slate-300 num-tabular">
                {formatCurrency(equivalentPricePerPiece)} / pç · {totalPieces.toLocaleString('pt-BR')} peças
              </div>
              <div className="text-lg font-black text-white num-tabular mt-0.5">
                {formatCurrency(subtotal)}
              </div>
            </div>
            <button
              type="button"
              data-plain="true"
              onClick={handleConfirm}
              className="px-4 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-xs sm:text-sm flex items-center gap-1.5 shadow-md shadow-cyan-500/25 transition-all cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{initialItem ? 'Salvar Item' : 'Adicionar ao Pedido'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
