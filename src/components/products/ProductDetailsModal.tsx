import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Package,
  Building2,
  Edit2,
  ZoomIn,
} from 'lucide-react';
import { Product } from '../../types';
import { formatCurrency, formatPercentage } from '../../lib/formatters';
import { getCatalogTierPriceInProductUnit } from '../../lib/orderCalculations';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface ProductDetailsModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (product: Product) => void;
  onToggleStatus: (id: string) => void;
}

export const ProductDetailsModal: React.FC<ProductDetailsModalProps> = ({
  product,
  isOpen,
  onClose,
  onEdit,
  onToggleStatus,
}) => {
  const [zoomed, setZoomed] = useState(false);
  if (!isOpen || !product) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.26, ease: EASE_OUT_EXPO }}
        onClick={(e) => e.stopPropagation()}
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[24px] max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300"
      >
        {/* Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30 flex items-center justify-center shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-white/10 text-cyan-300 border border-white/10">
                  {product.code}
                </span>
                <span
                  className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ${
                    product.status === 'active'
                      ? 'bg-cyan-400/15 text-cyan-200 border-cyan-400/30'
                      : 'bg-white/10 text-slate-300 border-white/15'
                  }`}
                >
                  {product.status === 'active' ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              <h2 className="text-sm sm:text-base font-bold text-white mt-1 truncate">
                {product.name}
              </h2>
            </div>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
          {/* Photo and General Info */}
          <div className="flex flex-col sm:flex-row items-center gap-4 bg-[var(--bg-subtle)] p-4 rounded-2xl border border-[var(--border-hairline)]">
            {product.photoUrl ? (
              <button
                type="button"
                onClick={() => setZoomed(true)}
                className="relative w-full sm:w-52 aspect-[3/2] rounded-2xl border border-[var(--border-hairline)] shrink-0 bg-white p-1.5 overflow-hidden group cursor-zoom-in"
                title="Ampliar foto do produto"
              >
                <img
                  src={product.photoUrl}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain contrast-[1.03] saturate-[1.04]"
                />
                <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-full bg-[#0B192C]/80 backdrop-blur-md text-white text-[10px] font-semibold flex items-center gap-1 opacity-85 group-hover:opacity-100">
                  <ZoomIn className="w-3 h-3" />
                  <span>Ampliar</span>
                </span>
              </button>
            ) : (
              <div className="w-full sm:w-52 aspect-[3/2] rounded-2xl bg-[var(--bg-card)] border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center text-[var(--text-muted)] shrink-0">
                <Package className="w-8 h-8 mb-1" />
                <span className="text-[10px]">Sem foto</span>
              </div>
            )}

            <div className="space-y-2 flex-1 min-w-0 text-center sm:text-left">
              <div className="text-xs text-[var(--text-secondary)] font-medium">
                <span>{product.category}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>Unidade: {product.unit}</span>
              </div>

              {product.supplierName && (
                <div className="text-xs text-[var(--text-secondary)] flex items-center justify-center sm:justify-start gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                  <span>
                    Fornecedor: <strong className="text-[var(--text-primary)]">{product.supplierName}</strong>
                  </span>
                </div>
              )}

              {product.minOrderQty && product.minOrderQty > 1 && (
                <div className="text-xs text-[var(--text-muted)] num-tabular">
                  Pedido mínimo: {product.minOrderQty} {product.unit}
                </div>
              )}
            </div>
          </div>

          {/* Description */}
          {product.description && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Descrição Detalhada
              </span>
              <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] p-3.5 rounded-2xl border border-[var(--border-hairline)] leading-relaxed">
                {product.description}
              </p>
            </div>
          )}

          {/* Financial Breakdown Anchor Card */}
          <div
            style={{ background: 'var(--bg-anchor)' }}
            className="rounded-[22px] p-4 sm:p-5 text-white border border-cyan-400/20 space-y-4 shadow-lg shadow-slate-950/15"
          >
            <span className="text-xs font-bold uppercase tracking-wider text-cyan-300 block border-b border-white/10 pb-2">
              Precificação & Margens Unitárias
            </span>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              <div className="bg-white/6 p-2.5 rounded-2xl border border-white/10">
                <span className="text-[10px] text-slate-300/80 uppercase font-semibold block">
                  Custo
                </span>
                <span className="text-sm font-bold text-slate-100 mt-1 block num-tabular">
                  {formatCurrency(product.costPrice)}
                </span>
                {product.salesUnit === 'duzia' && product.costPrice ? (
                  <span className="text-[10px] text-slate-300/75 block mt-0.5 num-tabular">
                    ({formatCurrency(product.costPrice / 12)}/un)
                  </span>
                ) : null}
              </div>

              <div className="bg-white/6 p-2.5 rounded-2xl border border-white/10">
                <span className="text-[10px] text-slate-300/80 uppercase font-semibold block">
                  Lojista
                </span>
                <span className="text-sm font-bold text-white mt-1 block num-tabular">
                  {formatCurrency(getCatalogTierPriceInProductUnit(product, 'lojista'))}
                </span>
                {product.salesUnit === 'duzia' ? (
                  <span className="text-[10px] text-slate-300/75 block mt-0.5 num-tabular">
                    ({formatCurrency(getCatalogTierPriceInProductUnit(product, 'lojista') / 12)}/un)
                  </span>
                ) : null}
              </div>

              <div className="bg-white/6 p-2.5 rounded-2xl border border-amber-400/25">
                <span className="text-[10px] text-amber-300 uppercase font-semibold block">
                  Galpão
                </span>
                <span className="text-sm font-bold text-amber-300 mt-1 block num-tabular">
                  {formatCurrency(getCatalogTierPriceInProductUnit(product, 'galpao'))}
                </span>
                {product.salesUnit === 'duzia' ? (
                  <span className="text-[10px] text-amber-200/80 block mt-0.5 num-tabular">
                    ({formatCurrency(getCatalogTierPriceInProductUnit(product, 'galpao') / 12)}/un)
                  </span>
                ) : null}
              </div>

              <div className="bg-white/6 p-2.5 rounded-2xl border border-white/10">
                <span className="text-[10px] text-emerald-300 uppercase font-semibold block">
                  Lucro
                </span>
                <span className="text-sm font-bold text-emerald-400 mt-1 block num-tabular">
                  {formatCurrency(product.unitProfit)}
                </span>
                {product.salesUnit === 'duzia' && product.unitProfit ? (
                  <span className="text-[10px] text-emerald-300/80 block mt-0.5 num-tabular">
                    (+{formatCurrency(product.unitProfit / 12)}/un)
                  </span>
                ) : null}
              </div>

              <div className="bg-white/6 p-2.5 rounded-2xl border border-cyan-400/25 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-cyan-300 uppercase font-semibold block">
                  Margem
                </span>
                <span className="text-sm font-bold text-cyan-300 mt-1 block num-tabular">
                  {formatPercentage(product.profitMargin)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-2 border-t border-white/10">
              <span className="text-slate-300">
                Comissão do Vendedor ({product.commissionRate || 5}%):
              </span>
              <span className="font-bold text-cyan-300 text-sm num-tabular">
                {formatCurrency((product.salePrice * (product.commissionRate || 5)) / 100)} / {product.unit}
              </span>
            </div>
          </div>

          {/* Anotações */}
          {product.notes && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
                Anotações
              </span>
              <p className="text-xs text-[var(--text-secondary)] bg-[var(--bg-subtle)] p-3.5 rounded-2xl border border-[var(--border-hairline)]">
                {product.notes}
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleStatus(product.id)}
            className={`w-full sm:w-auto px-4 py-2 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
              product.status === 'active'
                ? 'bg-amber-500/10 text-amber-500 border-amber-500/30 hover:bg-amber-500/20'
                : 'bg-cyan-500/10 text-cyan-500 border-cyan-500/30 hover:bg-cyan-500/20'
            }`}
          >
            {product.status === 'active' ? 'Pausar / Desativar' : 'Reativar Produto'}
          </button>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(product);
              }}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-full text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </motion.div>

      {/* Lightbox de Zoom da Foto */}
      {zoomed && product.photoUrl && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setZoomed(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="bg-[var(--bg-card)] rounded-[24px] max-w-3xl w-full max-h-[92vh] overflow-hidden shadow-2xl border border-[var(--border-hairline)] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{ background: 'var(--bg-anchor)' }}
              className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 text-white"
            >
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-cyan-300 shrink-0">{product.code}</span>
                <span className="text-xs sm:text-sm font-semibold text-white truncate">{product.name}</span>
              </div>
              <button
                type="button"
                data-plain="true"
                onClick={() => setZoomed(false)}
                className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-6 bg-white flex items-center justify-center overflow-auto max-h-[78vh]">
              <img
                src={product.photoUrl}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[70vh] w-auto h-auto object-contain rounded-xl contrast-[1.03] saturate-[1.04]"
              />
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
};
