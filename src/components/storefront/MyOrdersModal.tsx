import React, { useState } from 'react';
import {
  X,
  FileText,
  Send,
  Share2,
  RotateCcw,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  MapPin,
} from 'lucide-react';
import type { Order } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { buildStorefrontWhatsAppOrderAlert } from '../../lib/storefrontConfig';

interface MyOrdersModalProps {
  isOpen: boolean;
  orders: Order[];
  whatsappNumber?: string;
  onClose: () => void;
  onRepeatOrder: (order: Order) => void;
}

function formatOrderDate(order: Order): string {
  const iso = order.createdAt || order.orderDate;
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    }
  } catch {
    // ignore
  }
  return order.orderDate || '';
}

export const MyOrdersModal: React.FC<MyOrdersModalProps> = ({
  isOpen,
  orders,
  whatsappNumber,
  onClose,
  onRepeatOrder,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(orders[0]?.id || null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  if (!isOpen) return null;

  const openExternalLink = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const getWhatsAppUrlForOrder = (order: Order) => {
    const fileName = `Pedido_${order.orderNumber}_SeuFornecedor.pdf`;
    return buildStorefrontWhatsAppOrderAlert(
      order,
      fileName,
      {
        name: order.clientName || order.clientShortName || 'Cliente',
        phone: order.clientPhone || '',
        city: order.clientCity || '',
        deliveryAddress: order.deliveryAddress || order.deliveryAddressText || '',
        paymentTerms: order.paymentTerms || 'A combinar',
        notes: order.notes || '',
      },
      whatsappNumber
    );
  };

  const handleDownloadPdf = async (order: Order) => {
    setBusyOrderId(order.id);
    try {
      const { generateOrderNotePdfFile } = await import('../../lib/orderNotePdf');
      generateOrderNotePdfFile(order, undefined, undefined, true);
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSharePdf = async (order: Order) => {
    setBusyOrderId(order.id);
    try {
      const { generateOrderNotePdfFile } = await import('../../lib/orderNotePdf');
      const { fileName, blob } = generateOrderNotePdfFile(order, undefined, undefined, false);
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
      const navAny = navigator as any;
      if (navAny.share && navAny.canShare && navAny.canShare({ files: [pdfFile] })) {
        try {
          await navAny.share({
            title: `Pedido #${order.orderNumber} - Seu Fornecedor`,
            text: `Pedido #${order.orderNumber} · Total: ${formatCurrency(order.totalAmount)}`,
            files: [pdfFile],
          });
          return;
        } catch {
          // fallback below if cancelled/unsupported
        }
      }
      openExternalLink(getWhatsAppUrlForOrder(order));
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex justify-end animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] text-[var(--text-primary)] w-full max-w-lg h-full flex flex-col shadow-2xl border-l border-[var(--border-strong)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Anchor) */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="p-4 sm:p-5 border-b border-cyan-400/15 text-white flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Meus Pedidos</h2>
              <p className="text-xs text-slate-300/80 num-tabular">
                Pedidos salvos neste aparelho · {orders.length}{' '}
                {orders.length === 1 ? 'pedido' : 'pedidos'}
              </p>
            </div>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar Meus Pedidos"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {orders.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 mx-auto flex items-center justify-center">
                <ClipboardList className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[var(--text-primary)]">
                Nenhum pedido registrado aqui ainda
              </p>
              <p className="text-xs text-[var(--text-secondary)] max-w-xs mx-auto">
                Assim que você finalizar seu primeiro pedido na vitrine, ele ficará salvo aqui para baixar o PDF ou reenviar no WhatsApp quando precisar.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const isExpanded = expandedId === order.id;
              const isBusy = busyOrderId === order.id;
              const dateLabel = formatOrderDate(order);

              return (
                <article
                  key={order.id || order.orderNumber}
                  className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] overflow-hidden"
                >
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => setExpandedId(isExpanded ? null : order.id)}
                    className="w-full p-4 text-left flex items-start justify-between gap-3 hover:bg-[var(--bg-card-hover)] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="text-sm font-bold text-[var(--text-primary)] num-tabular">
                          Pedido #{order.orderNumber}
                        </span>
                        {dateLabel && (
                          <>
                            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                            <span className="text-xs text-[var(--text-secondary)] num-tabular">
                              {dateLabel}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-secondary)] num-tabular">
                        {order.itemsCount || order.items.length}{' '}
                        {(order.itemsCount || order.items.length) === 1 ? 'modelo' : 'modelos'}
                        <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                        {order.totalPieces || 0} peças
                      </div>
                      {(order.deliveryAddress || order.clientCity) && (
                        <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1 truncate">
                          <MapPin className="w-3 h-3 shrink-0 text-cyan-500" />
                          <span className="truncate">
                            {[order.deliveryAddress, order.clientCity].filter(Boolean).join(' - ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-sm font-bold text-cyan-500 num-tabular">
                        {formatCurrency(order.totalAmount)}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </span>
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-4 pb-4 pt-3 border-t border-[var(--border-hairline)] space-y-3 bg-[var(--bg-card)]/60">
                      <div className="divide-y divide-[var(--border-hairline)] bg-[var(--bg-card)] rounded-xl border border-[var(--border-hairline)]">
                        {order.items.map((item, idx) => {
                          const unitShort =
                            item.unit === 'unidade'
                              ? 'un'
                              : item.unit === 'dezena'
                              ? 'dez'
                              : 'dz';
                          return (
                            <div
                              key={`${item.productId || item.code}-${idx}`}
                              className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[var(--text-primary)] truncate">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-[var(--text-secondary)] num-tabular">
                                  <span className="font-mono">{item.code}</span>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  {item.quantity} {unitShort} ({item.totalPieces || 0} pçs)
                                </div>
                              </div>
                              <span className="font-bold text-[var(--text-primary)] num-tabular shrink-0">
                                {formatCurrency(item.subtotal)}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={getWhatsAppUrlForOrder(order)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="col-span-2 py-2.5 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-cyan-500/20 transition-all"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Reenviar no WhatsApp</span>
                        </a>

                        <button
                          type="button"
                          data-plain="true"
                          disabled={isBusy}
                          onClick={() => handleDownloadPdf(order)}
                          className="py-2.5 px-3 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <FileText className="w-3.5 h-3.5 text-cyan-500" />
                          <span>{isBusy ? 'Gerando...' : 'Baixar PDF'}</span>
                        </button>

                        <button
                          type="button"
                          data-plain="true"
                          disabled={isBusy}
                          onClick={() => handleSharePdf(order)}
                          className="py-2.5 px-3 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                        >
                          <Share2 className="w-3.5 h-3.5 text-cyan-500" />
                          <span>Compartilhar</span>
                        </button>

                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => {
                            onRepeatOrder(order);
                            onClose();
                          }}
                          style={{ background: 'var(--bg-anchor)' }}
                          className="col-span-2 py-2.5 px-4 rounded-full text-white border border-cyan-400/20 hover:brightness-115 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-cyan-300" />
                          <span>Repetir Itens na Sacola</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
