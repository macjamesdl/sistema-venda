import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Phone,
  PlusCircle,
  Send,
  Share2,
  Truck,
  X,
} from 'lucide-react';
import { Client, FinancialMovement, Order, Product } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency } from '../../lib/formatters';
import { generateOrderNotePdfFile, shareOrDownloadPdfFile } from '../../lib/orderNotePdf';
import {
  buildClientOrderWhatsAppMessage,
  buildWhatsAppChatUrl,
  normalizeBrazilWhatsAppPhone,
  openWhatsAppUrl,
} from '../../lib/whatsappBridge';

interface ClientOrderWhatsAppModalProps {
  isOpen: boolean;
  order: Order | null;
  customer?: Client;
  operationalMovements?: FinancialMovement[];
  products?: Partial<Product>[];
  mode?: 'post_order' | 'resend';
  onClose: () => void;
  onStartNewOrder?: () => void;
  onSendToSupplierWhatsApp?: () => void;
}

export const ClientOrderWhatsAppModal: React.FC<ClientOrderWhatsAppModalProps> = ({
  isOpen,
  order,
  customer,
  operationalMovements = [],
  products,
  mode = 'resend',
  onClose,
  onStartNewOrder,
  onSendToSupplierWhatsApp,
}) => {
  const { profile } = useAuth();
  const [phoneInput, setPhoneInput] = useState('');
  const [includeItemsInText, setIncludeItemsInText] = useState(true);
  const [includePixInText, setIncludePixInText] = useState(true);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [feedback, setFeedback] = useState<string>('');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  useEffect(() => {
    if (!isOpen || !order) return;
    const initialPhone = customer?.whatsapp || customer?.phone || order.clientPhone || '';
    setPhoneInput(initialPhone);
    setIncludeItemsInText((order.items?.length || 0) <= 6);
    setIncludePixInText(Boolean(profile?.pixKey?.trim()));
    setFeedback('');
    setCopiedMessage(false);
  }, [isOpen, order, customer, profile?.pixKey]);

  const operationalTotal = useMemo(() => {
    if (!order) return 0;
    const fromMovements = operationalMovements.reduce((sum, m) => sum + (Number(m.amount) || 0), 0);
    return fromMovements > 0 ? fromMovements : Number(order.operationalCost || 0);
  }, [order, operationalMovements]);

  const productsTotal = order ? Number(order.totalAmount || 0) : 0;
  const grandTotal = Number((productsTotal + operationalTotal).toFixed(2));

  const clientMessage = useMemo(() => {
    if (!order) return '';
    return buildClientOrderWhatsAppMessage(order, customer, {
      operationalTotal,
      includeItemsList: includeItemsInText,
      pixKey: includePixInText ? profile?.pixKey : undefined,
      pixBeneficiary: includePixInText ? profile?.pixBeneficiary : undefined,
    });
  }, [
    order,
    customer,
    operationalTotal,
    includeItemsInText,
    includePixInText,
    profile?.pixKey,
    profile?.pixBeneficiary,
  ]);

  if (!isOpen || !order) return null;

  const clientName =
    order.clientShortName || customer?.shortName || order.clientName || customer?.name || 'Cliente';
  const normalizedPhone = normalizeBrazilWhatsAppPhone(phoneInput);
  const totalPieces =
    order.totalPieces ||
    (order.items || []).reduce((sum, it) => sum + (Number(it.totalPieces) || 0), 0);

  const handleSendPdfToClientWhatsApp = async () => {
    setIsGeneratingPdf(true);
    setFeedback('');
    try {
      const { fileName, blob } = generateOrderNotePdfFile(
        order,
        customer,
        operationalMovements,
        false,
        products
      );
      const result = await shareOrDownloadPdfFile({
        blob,
        fileName,
        title: `Nota do Pedido #${order.orderNumber} — ${clientName}`,
        text: clientMessage,
      });

      if (result === 'shared') {
        setFeedback(`Nota PDF (${fileName}) compartilhada! Se quiser, você também pode abrir o chat direto abaixo.`);
      } else if (result === 'downloaded') {
        // On desktop, automatically open the client's WhatsApp chat with the formatted summary
        const waUrl = buildWhatsAppChatUrl(phoneInput, clientMessage);
        openWhatsAppUrl(waUrl);
        setFeedback(
          `PDF baixado (${fileName}) e WhatsApp de ${clientName} aberto — basta anexar o PDF na conversa!`
        );
      }
    } catch (err: any) {
      setFeedback(err?.message || 'Não foi possível gerar a nota em PDF agora.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleOpenClientWhatsAppChat = () => {
    const waUrl = buildWhatsAppChatUrl(phoneInput, clientMessage);
    openWhatsAppUrl(waUrl);
    setFeedback(`Conversa no WhatsApp aberta para ${clientName}.`);
  };

  const handleDirectDownloadPdf = () => {
    const { fileName, blob } = generateOrderNotePdfFile(
      order,
      customer,
      operationalMovements,
      false,
      products
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setFeedback(`Nota PDF salva no aparelho: ${fileName}`);
  };

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(clientMessage);
      setCopiedMessage(true);
      setTimeout(() => setCopiedMessage(false), 2200);
    } catch {
      setFeedback('Não foi possível copiar automaticamente neste navegador.');
    }
  };

  return (
    <div className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden animate-in fade-in">
      <div className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-none sm:rounded-[22px] max-w-lg w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] shadow-2xl border-0 sm:border border-[var(--border-strong)] overflow-hidden flex flex-col">
        {/* Anchor Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-cyan-400/15"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                mode === 'post_order'
                  ? 'bg-cyan-400/15 border-cyan-300/30 text-cyan-300'
                  : 'bg-emerald-400/15 border-emerald-300/30 text-emerald-300'
              }`}
            >
              {mode === 'post_order' ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <MessageCircle className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300/90 truncate">
                {mode === 'post_order'
                  ? 'Pedido Finalizado com Sucesso!'
                  : 'Envio da Nota ao Cliente (WhatsApp + PDF)'}
              </div>
              <h3 className="text-base font-black truncate num-tabular">
                Pedido #{order.orderNumber} · {clientName}
              </h3>
            </div>
          </div>

          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar janela de envio ao cliente"
            className="p-2 text-white/75 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Order Value Summary Bento Card */}
          <div className="rounded-[18px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-[var(--text-muted)] uppercase tracking-wider">
                  Total a Pagar pelo Cliente
                </div>
                <div className="text-2xl font-black text-[var(--text-primary)] num-tabular mt-0.5">
                  {formatCurrency(grandTotal)}
                </div>
              </div>
              <div className="text-right text-[11px] text-[var(--text-secondary)] num-tabular shrink-0">
                <div className="font-bold text-[var(--text-primary)]">
                  {order.items?.length || order.itemsCount || 0}{' '}
                  {(order.items?.length || order.itemsCount || 0) === 1 ? 'item' : 'itens'}
                </div>
                <div>{totalPieces.toLocaleString('pt-BR')} peças</div>
              </div>
            </div>

            {operationalTotal > 0 && (
              <div className="text-[11px] text-[var(--text-secondary)] flex items-center justify-between pt-2 border-t border-[var(--border-hairline)] num-tabular">
                <span>Produtos: {formatCurrency(productsTotal)}</span>
                <span>Taxa / Entrega: +{formatCurrency(operationalTotal)}</span>
              </div>
            )}

            <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-[var(--border-hairline)]">
              {order.paymentMethod && (
                <span>
                  Pagamento: <strong className="text-[var(--text-primary)]">{order.paymentMethod}</strong>
                </span>
              )}
              {order.paymentTerms && (
                <span>
                  Prazo: <strong className="text-[var(--text-primary)]">{order.paymentTerms}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Client WhatsApp Number */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-cyan-500" />
              <span>WhatsApp do Cliente</span>
            </label>
            <input
              type="tel"
              inputMode="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="(81) 99999-9999"
              className="bento-input w-full px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-sm font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)] num-tabular outline-none"
            />
            {!normalizedPhone && (
              <p className="text-[11px] text-amber-500 font-medium">
                Telefone não cadastrado para este cliente. Informe acima ou escolha o contato direto no WhatsApp.
              </p>
            )}
          </div>

          {/* Primary Action: Send PDF Note to Client on WhatsApp */}
          <div className="space-y-2.5">
            <button
              type="button"
              data-plain="true"
              disabled={isGeneratingPdf}
              onClick={handleSendPdfToClientWhatsApp}
              className="w-full py-3.5 px-5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition-all cursor-pointer"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>
                {isGeneratingPdf
                  ? 'Gerando Nota PDF...'
                  : 'Enviar Nota PDF no WhatsApp do Cliente'}
              </span>
            </button>

            <button
              type="button"
              data-plain="true"
              onClick={handleOpenClientWhatsAppChat}
              className="w-full py-2.5 px-4 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate">Abrir Conversa no WhatsApp de {clientName}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-plain="true"
                onClick={handleDirectDownloadPdf}
                className="py-2.5 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span>Baixar PDF</span>
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={handleCopyMessage}
                className="py-2.5 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedMessage ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="text-emerald-500">Mensagem Copiada!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                    <span>Copiar Mensagem</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Feedback */}
          {feedback && (
            <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-[var(--text-primary)] text-xs font-semibold flex items-start gap-2">
              <FileSpreadsheet className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Optional Supplier Dispatch (Post-Order Convenience) */}
          {onSendToSupplierWhatsApp && (
            <div className="pt-3 border-t border-[var(--border-hairline)]">
              <button
                type="button"
                data-plain="true"
                onClick={onSendToSupplierWhatsApp}
                className="w-full py-2.5 px-4 rounded-full bg-blue-500/10 hover:bg-blue-500/15 border border-blue-500/25 text-blue-500 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Truck className="w-4 h-4 shrink-0" />
                <span>Também Enviar Pedido ao Fornecedor (WhatsApp)</span>
              </button>
            </div>
          )}

          {/* Preview of Message */}
          <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Prévia da Mensagem ao Cliente
              </span>
              <div className="flex flex-wrap items-center gap-3">
                {profile?.pixKey?.trim() && (
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includePixInText}
                      onChange={(e) => setIncludePixInText(e.target.checked)}
                      className="rounded border-[var(--border-strong)] accent-cyan-500"
                    />
                    <span>Incluir Chave PIX</span>
                  </label>
                )}
                {(order.items?.length || 0) > 0 && (order.items?.length || 0) <= 8 && (
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeItemsInText}
                      onChange={(e) => setIncludeItemsInText(e.target.checked)}
                      className="rounded border-[var(--border-strong)] accent-cyan-500"
                    />
                    <span>Listar itens no texto</span>
                  </label>
                )}
              </div>
            </div>
            <pre className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] font-sans whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
              {clientMessage}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex items-center justify-between gap-2.5 shrink-0">
          {onStartNewOrder ? (
            <>
              <button
                type="button"
                data-plain="true"
                onClick={onStartNewOrder}
                className="px-4 py-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-strong)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5 text-cyan-500" />
                <span>Novo Pedido</span>
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={onClose}
                className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-extrabold transition-all cursor-pointer"
              >
                Ir para Pedidos
              </button>
            </>
          ) : (
            <button
              type="button"
              data-plain="true"
              onClick={onClose}
              className="w-full py-2.5 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-bold transition-colors cursor-pointer"
            >
              Fechar
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
