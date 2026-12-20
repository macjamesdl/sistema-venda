import React, { useState } from 'react';
import {
  ArrowLeft,
  Bus,
  ChevronDown,
  ChevronUp,
  Edit2,
  MapPin,
  Minus,
  Package,
  Plus,
  Receipt,
  Save,
  Share2,
  ShoppingBag,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { Client, DeliveryAddressType, OrderItem, Product } from '../../../types';
import { formatCurrency } from '../../../lib/formatters';
import { getPriceTierLabel } from '../../../lib/orderCalculations';
import { EXCURSION_OPERATIONAL_FEE } from '../../../lib/customerDelivery';

export interface OperationalCostDraft {
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  isAutoExcursionFee?: boolean;
}

interface PdvCartSidebarProps {
  items: OrderItem[];
  products: Product[];
  selectedCustomer?: Client;
  totalPieces: number;
  totalAmount: number;
  mode: 'cart' | 'checkout';
  onModeChange: (mode: 'cart' | 'checkout') => void;
  onOpenClientPicker: () => void;
  onStepItemQty: (index: number, delta: number) => void;
  onEditItem: (index: number) => void;
  onRemoveItem: (index: number) => void;
  // Checkout fields
  orderDeliveryType: DeliveryAddressType;
  onChangeOrderDeliveryType: (val: DeliveryAddressType) => void;
  deliveryAddressOverride: string;
  onChangeDeliveryAddress: (val: string) => void;
  referencePointOverride: string;
  onChangeReferencePoint: (val: string) => void;
  paymentMethod: string;
  onChangePaymentMethod: (val: string) => void;
  paymentTerms: string;
  onChangePaymentTerms: (val: string) => void;
  orderNotes: string;
  onChangeOrderNotes: (val: string) => void;
  operationalCosts: OperationalCostDraft[];
  onAddOperationalCost: (cost: OperationalCostDraft) => void;
  onRemoveOperationalCost: (index: number) => void;
  draftOpCategory: string;
  onChangeDraftOpCategory: (val: string) => void;
  draftOpAmount: number | '';
  onChangeDraftOpAmount: (val: number | '') => void;
  draftOpDescription: string;
  onChangeDraftOpDescription: (val: string) => void;
  draftOpPaymentMethod: string;
  onChangeDraftOpPaymentMethod: (val: string) => void;
  isSubmitting: boolean;
  errorMsg: string;
  onSaveOrder: (sendWhatsApp: boolean) => void;
  onCloseMobileDrawer?: () => void;
}

export const PdvCartSidebar: React.FC<PdvCartSidebarProps> = ({
  items,
  products,
  selectedCustomer,
  totalPieces,
  totalAmount,
  mode,
  onModeChange,
  onOpenClientPicker,
  onStepItemQty,
  onEditItem,
  onRemoveItem,
  orderDeliveryType,
  onChangeOrderDeliveryType,
  deliveryAddressOverride,
  onChangeDeliveryAddress,
  referencePointOverride,
  onChangeReferencePoint,
  paymentMethod,
  onChangePaymentMethod,
  paymentTerms,
  onChangePaymentTerms,
  orderNotes,
  onChangeOrderNotes,
  operationalCosts,
  onAddOperationalCost,
  onRemoveOperationalCost,
  draftOpCategory,
  onChangeDraftOpCategory,
  draftOpAmount,
  onChangeDraftOpAmount,
  draftOpDescription,
  onChangeDraftOpDescription,
  draftOpPaymentMethod,
  onChangeDraftOpPaymentMethod,
  isSubmitting,
  errorMsg,
  onSaveOrder,
  onCloseMobileDrawer,
}) => {
  const [showOperationalCosts, setShowOperationalCosts] = useState(false);

  const pendingOpTotal =
    operationalCosts.reduce((sum, c) => sum + c.amount, 0) +
    (draftOpAmount !== '' && Number(draftOpAmount) > 0 ? Number(draftOpAmount) : 0);
  const grandTotal = Number((totalAmount + pendingOpTotal).toFixed(2));

  const getProductPhoto = (productId: string, code: string) =>
    products.find((p) => p.id === productId || p.code === code)?.photoUrl;

  return (
    <div className="flex flex-col h-full bg-[var(--bg-card)] text-[var(--text-primary)]">
      {/* Sidebar Header */}
      <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 shrink-0 bg-[var(--bg-subtle)]">
        {mode === 'checkout' ? (
          <button
            type="button"
            data-plain="true"
            onClick={() => onModeChange('cart')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar à Sacola</span>
          </button>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingBag className="w-4 h-4 text-cyan-500 shrink-0" />
            <span className="text-sm font-extrabold text-[var(--text-primary)] truncate">
              Sacola do Pedido
            </span>
            <span className="text-xs font-semibold text-[var(--text-muted)] num-tabular">
              · {items.length} {items.length === 1 ? 'item' : 'itens'}
            </span>
          </div>
        )}

        {onCloseMobileDrawer && (
          <button
            type="button"
            data-plain="true"
            onClick={onCloseMobileDrawer}
            aria-label="Fechar sacola"
            className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] cursor-pointer lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Customer Strip */}
      <div className="px-4 py-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-card)] shrink-0">
        {selectedCustomer ? (
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-bold">
                Cliente selecionado
              </div>
              <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                {selectedCustomer.shortName || selectedCustomer.name}
                {selectedCustomer.city ? ` · ${selectedCustomer.city}` : ''}
              </div>
            </div>
            <button
              type="button"
              data-plain="true"
              onClick={onOpenClientPicker}
              className="px-3 py-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[11px] font-bold text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
            >
              Trocar
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-plain="true"
            onClick={onOpenClientPicker}
            className="w-full py-2 px-3 rounded-full border border-dashed border-cyan-500/45 bg-cyan-500/8 hover:bg-cyan-500/15 text-cyan-500 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <User className="w-3.5 h-3.5" />
            <span>Selecionar ou Cadastrar Cliente</span>
          </button>
        )}
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div className="mx-4 mt-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs font-semibold shrink-0">
          {errorMsg}
        </div>
      )}

      {/* Body: Cart Items OR Checkout Form */}
      {mode === 'cart' ? (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-muted)] flex items-center justify-center">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[var(--text-primary)]">Sacola vazia</p>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Clique em qualquer produto no catálogo ao lado para definir quantidades e adicionar ao pedido.
              </p>
            </div>
          ) : (
            items.map((item, idx) => {
              const photo = getProductPhoto(item.productId, item.code);
              const unitShort =
                item.unit === 'dezena' ? 'dez' : item.unit === 'unidade' ? 'un' : 'dz';
              const extraLabel =
                item.extraUnits && item.extraUnits > 0
                  ? ` +${item.extraUnits}un`
                  : item.extraUnits && item.extraUnits < 0
                  ? ` ${item.extraUnits}un`
                  : '';

              return (
                <div
                  key={`${item.productId}-${idx}`}
                  className="p-3 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-12 h-12 rounded-xl bg-white border border-[var(--border-hairline)] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                      {photo ? (
                        <img
                          src={photo}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] text-[var(--text-muted)] font-medium truncate">
                        <span className="font-mono font-bold text-[var(--text-secondary)]">{item.code}</span>
                        <span className="mx-1">·</span>
                        <span>
                          {item.isManualPrice ? 'Manual' : getPriceTierLabel(item.priceTier)}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-[var(--text-primary)] line-clamp-2 leading-snug">
                        {item.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 num-tabular">
                        {formatCurrency(item.pricePerPiece ?? item.unitPrice / (item.packQuantity || 12))}/pç
                        <span className="mx-1">·</span>
                        <strong className="text-[var(--text-primary)]">
                          {(item.totalPieces || 0).toLocaleString('pt-BR')} pçs
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => onStepItemQty(idx, -1)}
                        disabled={item.quantity <= 1}
                        aria-label="Diminuir quantidade"
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl sm:rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-35 cursor-pointer"
                      >
                        <Minus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                      <span className="px-1.5 text-xs font-extrabold text-[var(--text-primary)] num-tabular whitespace-nowrap">
                        {item.quantity} {unitShort}
                        {extraLabel}
                      </span>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => onStepItemQty(idx, 1)}
                        aria-label="Aumentar quantidade"
                        className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl sm:rounded-lg bg-[var(--bg-card)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
                      >
                        <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-black text-[var(--text-primary)] num-tabular mr-0.5">
                        {formatCurrency(item.subtotal)}
                      </span>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => onEditItem(idx)}
                        title="Editar item, preço ou custo"
                        aria-label="Editar item"
                        className="min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-card-hover)] cursor-pointer"
                      >
                        <Edit2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => onRemoveItem(idx)}
                        title="Remover item"
                        aria-label="Remover item"
                        className="min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 p-2 sm:p-1.5 flex items-center justify-center rounded-xl sm:rounded-lg text-rose-500 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Entrega */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                {orderDeliveryType === 'excursao' ? (
                  <Bus className="w-3.5 h-3.5 text-blue-500" />
                ) : (
                  <MapPin className="w-3.5 h-3.5 text-cyan-500" />
                )}
                <span>Local de Entrega / Despacho</span>
              </div>
            </div>

            {/* Seletor de Tipo de Entrega do Pedido */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              <button
                type="button"
                data-plain="true"
                onClick={() => onChangeOrderDeliveryType('endereco')}
                className={`py-1.5 px-2.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  orderDeliveryType === 'endereco'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>Endereço</span>
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={() => onChangeOrderDeliveryType('excursao')}
                className={`py-1.5 px-2.5 rounded-full text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap num-tabular ${
                  orderDeliveryType === 'excursao'
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Bus className="w-3 h-3" />
                <span>Excursão (+R$ {EXCURSION_OPERATIONAL_FEE})</span>
              </button>
            </div>

            {orderDeliveryType === 'excursao' && (
              <div className="px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] text-[var(--text-primary)] font-medium num-tabular">
                Cobrança operacional automática de{' '}
                <strong className="text-cyan-500">{formatCurrency(EXCURSION_OPERATIONAL_FEE)}</strong> incluída para entrega em excursão.
              </div>
            )}

            <input
              type="text"
              value={deliveryAddressOverride || selectedCustomer?.deliveryLocation || ''}
              onChange={(e) => onChangeDeliveryAddress(e.target.value)}
              placeholder={
                orderDeliveryType === 'excursao'
                  ? 'Excursão (Ônibus/Van), Setor e Vaga'
                  : 'Endereço, Box, Banca ou Transportadora'
              }
              className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <input
              type="text"
              value={referencePointOverride || selectedCustomer?.referencePoint || ''}
              onChange={(e) => onChangeReferencePoint(e.target.value)}
              placeholder="Ponto de referência (opcional)"
              className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {/* Pagamento */}
          <div className="space-y-2 pt-3 border-t border-[var(--border-hairline)]">
            <div className="font-bold text-[var(--text-primary)]">Pagamento e Prazo</div>
            <div className="flex flex-wrap gap-1.5">
              {['A combinar', 'PIX', 'Boleto', 'Dinheiro'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  data-plain="true"
                  onClick={() => onChangePaymentMethod(preset)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition-all ${
                    paymentMethod === preset
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent'
                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={paymentMethod}
                onChange={(e) => onChangePaymentMethod(e.target.value)}
                placeholder="Forma de pagamento"
                className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={paymentTerms}
                onChange={(e) => onChangePaymentTerms(e.target.value)}
                placeholder="Prazo (ex: 28 dias)"
                className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
          </div>

          {/* Observações */}
          <div className="space-y-1.5 pt-3 border-t border-[var(--border-hairline)]">
            <label className="font-bold text-[var(--text-primary)] block">Observações do Pedido</label>
            <textarea
              rows={2}
              value={orderNotes}
              onChange={(e) => onChangeOrderNotes(e.target.value)}
              placeholder="Orientações de separação, cores ou despacho..."
              className="bento-input w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          {/* Custo Operacional (Expansível) */}
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-2.5">
            <button
              type="button"
              data-plain="true"
              onClick={() => setShowOperationalCosts((v) => !v)}
              className="w-full flex items-center justify-between text-left font-bold text-[var(--text-primary)] cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-rose-500" />
                <span>Custo Operacional / Frete</span>
                {pendingOpTotal > 0 && (
                  <span className="text-rose-500 num-tabular">
                    ({formatCurrency(pendingOpTotal)})
                  </span>
                )}
              </span>
              {showOperationalCosts ? (
                <ChevronUp className="w-4 h-4 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)]" />
              )}
            </button>

            {showOperationalCosts && (
              <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2.5">
                {operationalCosts.map((op, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-xl"
                  >
                    <div className="min-w-0 truncate">
                      <strong className="text-[var(--text-primary)]">{op.category}</strong>
                      <span className="text-[var(--text-secondary)]"> · {op.description}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-bold text-rose-500 num-tabular">
                        {formatCurrency(op.amount)}
                      </span>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => onRemoveOperationalCost(i)}
                        className="text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={draftOpCategory}
                    onChange={(e) => onChangeDraftOpCategory(e.target.value)}
                    className="bento-input w-full px-2.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)]"
                  >
                    <option value="Frete / Envio">Frete / Envio</option>
                    <option value="Motoboy / Entrega">Motoboy / Entrega</option>
                    <option value="Embalagem / Operacional">Embalagem</option>
                    <option value="Combustível">Combustível</option>
                    <option value="Outras despesas">Outras</option>
                  </select>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="Valor (R$)"
                    value={draftOpAmount}
                    onChange={(e) =>
                      onChangeDraftOpAmount(e.target.value === '' ? '' : parseFloat(e.target.value))
                    }
                    className="bento-input w-full px-2.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] num-tabular"
                  />
                </div>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Descrição (opcional)"
                    value={draftOpDescription}
                    onChange={(e) => onChangeDraftOpDescription(e.target.value)}
                    className="bento-input flex-1 px-2.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                  />
                  {draftOpAmount !== '' && Number(draftOpAmount) > 0 && (
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => {
                        const shortLabel =
                          selectedCustomer?.shortName ||
                          selectedCustomer?.name.split(' ')[0] ||
                          'Cliente';
                        onAddOperationalCost({
                          category: draftOpCategory,
                          description:
                            draftOpDescription.trim() || `${draftOpCategory} — ${shortLabel}`,
                          amount: Number(Number(draftOpAmount).toFixed(2)),
                          paymentMethod: draftOpPaymentMethod,
                        });
                        onChangeDraftOpAmount('');
                        onChangeDraftOpDescription('');
                      }}
                      className="px-3 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <select
                  value={draftOpPaymentMethod}
                  onChange={(e) => onChangeDraftOpPaymentMethod(e.target.value)}
                  className="bento-input w-full px-2.5 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-secondary)]"
                >
                  <option value="Cartão de Débito / PIX">Pago via PIX / Débito</option>
                  <option value="Dinheiro">Pago em Dinheiro</option>
                  <option value="Cartão de Crédito Corporativo">Cartão Corporativo</option>
                </select>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Anchored Footer Totals & CTAs */}
      <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-3 shrink-0">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] num-tabular">
            <span>Total de Peças</span>
            <strong className="text-[var(--text-primary)]">
              {totalPieces.toLocaleString('pt-BR')} peças
            </strong>
          </div>
          {pendingOpTotal > 0 && (
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] num-tabular">
              <span>Operacional / Frete</span>
              <strong className="text-rose-500">{formatCurrency(pendingOpTotal)}</strong>
            </div>
          )}
          <div className="flex items-baseline justify-between pt-1.5 border-t border-[var(--border-hairline)]">
            <span className="text-xs font-bold text-[var(--text-secondary)]">Total Geral</span>
            <span className="text-xl font-black text-[var(--text-primary)] num-tabular">
              {formatCurrency(grandTotal)}
            </span>
          </div>
        </div>

        {mode === 'cart' ? (
          <button
            type="button"
            data-plain="true"
            disabled={items.length === 0}
            onClick={() => {
              if (!selectedCustomer) {
                onOpenClientPicker();
                return;
              }
              onModeChange('checkout');
            }}
            className="w-full py-3 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-sm shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {selectedCustomer ? 'Ir para Fechamento →' : 'Escolher Cliente e Finalizar'}
          </button>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              data-plain="true"
              disabled={isSubmitting || items.length === 0}
              onClick={() => onSaveOrder(false)}
              className="w-full py-3 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              <Share2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Finalizando...' : 'Finalizar e Enviar Nota ao Cliente'}</span>
            </button>
            <button
              type="button"
              data-plain="true"
              disabled={isSubmitting || items.length === 0}
              onClick={() => onSaveOrder(true)}
              className="w-full py-2.5 px-4 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-cyan-500" />
              <span>{isSubmitting ? 'Salvando...' : 'Finalizar e Enviar ao Fornecedor'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
