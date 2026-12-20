import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  DollarSign,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageCircle,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { auth } from '../../lib/firebase';
import { formatCurrency } from '../../lib/formatters';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { resolveOrderClientDebt } from '../../lib/clientDebts';
import {
  buildClientPaymentReceiptReplyMessage,
  buildWhatsAppChatUrl,
  computeOrderPaymentSettlement,
  openWhatsAppUrl,
  rankCandidateOrdersForReceipt,
} from '../../lib/whatsappBridge';
import { Order } from '../../types';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface WhatsAppReceiptShareModalProps {
  isOpen: boolean;
  initialFile?: File | null;
  initialShareText?: string;
  shareNotice?: string;
  onClose: () => void;
  onSettled?: (order: Order, message: string) => void;
}

interface ExtractedReceiptInfo {
  date?: string;
  amount?: number;
  merchant?: string;
  description?: string;
  paymentMethod?: string;
  orderNumber?: string;
  notes?: string;
  assistantMessage?: string;
}

interface SettlementSuccessState {
  order: Order;
  paidNow: number;
  totalPaid: number;
  remainingDebt: number;
  isPaidInFull: boolean;
  paymentDate: string;
  clientPhone?: string;
}

export const WhatsAppReceiptShareModal: React.FC<WhatsAppReceiptShareModalProps> = ({
  isOpen,
  initialFile,
  initialShareText = '',
  shareNotice = '',
  onClose,
  onSettled,
}) => {
  const { orders, customers, recordClientPaymentToSupplier } = useSales();
  const { profile } = useAuth();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastAnalyzedFileRef = useRef<File | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [shareText, setShareText] = useState<string>('');

  // AI extraction state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [extracted, setExtracted] = useState<ExtractedReceiptInfo | null>(null);

  // User selection & payment form state
  const [payerSearch, setPayerSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [showSettledOrders, setShowSettledOrders] = useState(false);
  const [paidNowInput, setPaidNowInput] = useState<string>('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentNotes, setPaymentNotes] = useState('');
  const [autoReleaseCommission, setAutoReleaseCommission] = useState(true);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [successState, setSuccessState] = useState<SettlementSuccessState | null>(null);

  const isStandalonePwa = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  }, []);

  // Reset modal whenever opened with new initial props
  useEffect(() => {
    if (!isOpen) return;
    setSuccessState(null);
    setSubmitError('');
    setAiError('');
    setExtracted(null);
    setShareText(initialShareText || '');
    setPayerSearch(initialShareText || '');
    setPaymentDate(new Date().toISOString().split('T')[0]);
    setPaymentNotes(initialShareText ? `WhatsApp: ${initialShareText}` : '');
    setPaidNowInput('');
    setSelectedOrderId('');
    setAutoReleaseCommission(true);
    lastAnalyzedFileRef.current = null;

    if (initialFile) {
      setFile(initialFile);
    } else {
      setFile(null);
    }
  }, [isOpen, initialFile, initialShareText]);

  // Manage object URL preview cleanly
  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Allow Ctrl+V / Cmd+V paste of WhatsApp Web receipt screenshots
  useEffect(() => {
    if (!isOpen || successState) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const pastedFile = item.getAsFile();
          if (
            pastedFile &&
            (pastedFile.type.startsWith('image/') || pastedFile.type === 'application/pdf')
          ) {
            e.preventDefault();
            setFile(pastedFile);
            setSubmitError('');
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, successState]);

  const activeOrders = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled' && o.orderStatus !== 'cancelado'),
    [orders]
  );

  // Trigger AI receipt extraction automatically whenever a new file is loaded
  useEffect(() => {
    if (!isOpen || !file || lastAnalyzedFileRef.current === file) return;
    lastAnalyzedFileRef.current = file;

    let cancelled = false;

    const analyzeSharedReceipt = async () => {
      setIsAnalyzing(true);
      setAiError('');
      try {
        const currentUser = auth.currentUser;
        if (!currentUser) {
          throw new Error('Sessão expirada. Faça login novamente para leitura automática por IA.');
        }

        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const raw = String(reader.result || '');
            resolve(raw.includes(',') ? raw.split(',')[1] : raw);
          };
          reader.onerror = () => reject(new Error('Falha ao ler arquivo do comprovante.'));
          reader.readAsDataURL(file);
        });

        const idToken = await currentUser.getIdToken();

        // Prioritize open orders so Gemini gets the most relevant orders first
        const prioritizedOrders = [...activeOrders]
          .sort((a, b) => {
            const openA = resolveOrderClientDebt(a).isInDebt ? 1 : 0;
            const openB = resolveOrderClientDebt(b).isInDebt ? 1 : 0;
            if (openB !== openA) return openB - openA;
            return (b.orderDate || b.createdAt || '').localeCompare(a.orderDate || a.createdAt || '');
          })
          .slice(0, 60)
          .map((o) => {
            const debt = resolveOrderClientDebt(o);
            return {
              orderNumber: o.orderNumber,
              clientName: `${o.clientShortName || o.clientName}${debt.isInDebt ? ` (em aberto: R$ ${debt.debtAmount.toFixed(2)})` : ' (quitado)'}`,
              totalAmount: o.totalAmount,
              receivableExpected: o.commissionExpected || 0,
            };
          });

        const promptParts = [
          'Este comprovante foi compartilhado do WhatsApp por um cliente para dar baixa no pedido.',
          'Extraia com precisão o valor exato pago, a data do pagamento, o nome de quem pagou (pagador/remetente) e tente identificar o número do pedido correspondente.',
          shareText ? `Informação enviada junto no WhatsApp: "${shareText}".` : '',
        ].filter(Boolean);

        const res = await fetch('/api/receipts/analyze', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            fileBase64: base64,
            mimeType: file.type || 'image/jpeg',
            fileName: file.name || 'comprovante-whatsapp.jpg',
            userPrompt: promptParts.join(' '),
            ordersSummary: prioritizedOrders,
          }),
        });

        const data = await res.json();
        if (cancelled) return;

        if (!res.ok || !data?.success || !data?.extraction) {
          throw new Error(data?.error || 'Não foi possível ler automaticamente o comprovante.');
        }

        const ext = data.extraction as ExtractedReceiptInfo;
        setExtracted(ext);

        if (typeof ext.amount === 'number' && ext.amount > 0) {
          setPaidNowInput(String(Number(ext.amount.toFixed(2))));
        }
        if (ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date)) {
          setPaymentDate(ext.date);
        }

        const autoNotes = [
          ext.merchant ? `Pagador/Origem: ${ext.merchant}` : '',
          ext.paymentMethod ? `Meio: ${ext.paymentMethod}` : '',
          shareText ? `WhatsApp: ${shareText}` : '',
          ext.notes || '',
        ]
          .filter(Boolean)
          .join(' • ');
        if (autoNotes) {
          setPaymentNotes(autoNotes);
        }

        // Auto-select best matching open order
        const combinedHint = [
          shareText,
          ext.orderNumber ? `#${ext.orderNumber}` : '',
          ext.merchant || '',
          ext.description || '',
          ext.notes || '',
        ]
          .filter(Boolean)
          .join(' ');

        const ranked = rankCandidateOrdersForReceipt(activeOrders, combinedHint, ext.amount);
        const bestOpen = ranked.find((c) => c.debtAmount > 0 && c.score >= 85);
        if (bestOpen) {
          setSelectedOrderId(bestOpen.order.id);
        } else if (ranked.length === 1 && ranked[0].debtAmount > 0) {
          setSelectedOrderId(ranked[0].order.id);
        }
      } catch (err: any) {
        if (!cancelled) {
          setAiError(
            err?.message ||
              'Leitura automática indisponível agora — você pode selecionar o cliente e informar o valor manualmente.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsAnalyzing(false);
        }
      }
    };

    void analyzeSharedReceipt();
    return () => {
      cancelled = true;
    };
  }, [isOpen, file, activeOrders, shareText]);

  const parsedPaidNow = useMemo(() => {
    const normalized = paidNowInput.replace(',', '.').trim();
    const val = Number(normalized);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  }, [paidNowInput]);

  // Rank & filter candidate orders by search query + AI hints + extracted amount
  const candidateOrders = useMemo(() => {
    const hintParts = [
      payerSearch,
      extracted?.orderNumber ? `#${extracted.orderNumber}` : '',
      extracted?.merchant || '',
      shareText,
    ]
      .filter(Boolean)
      .join(' ');

    const ranked = rankCandidateOrdersForReceipt(
      activeOrders,
      hintParts,
      parsedPaidNow > 0 ? parsedPaidNow : extracted?.amount
    );

    const searchNorm = payerSearch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

    return ranked.filter((item) => {
      if (!showSettledOrders && item.debtAmount <= 0) {
        return false;
      }
      if (!searchNorm) return true;
      const orderText = [
        item.order.orderNumber,
        item.order.clientShortName,
        item.order.clientName,
        item.order.customerName,
        item.order.clientCity,
        item.order.clientPhone,
      ]
        .filter(Boolean)
        .join(' ')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return searchNorm.split(/\s+/).every((term) => orderText.includes(term));
    });
  }, [activeOrders, payerSearch, extracted, shareText, parsedPaidNow, showSettledOrders]);

  const selectedOrder = useMemo(
    () => activeOrders.find((o) => o.id === selectedOrderId) || null,
    [activeOrders, selectedOrderId]
  );

  const settlementPreview = useMemo(() => {
    if (!selectedOrder) return null;
    return computeOrderPaymentSettlement(selectedOrder, parsedPaidNow);
  }, [selectedOrder, parsedPaidNow]);

  if (!isOpen) return null;

  const handleFilePicked = (picked?: File | null) => {
    if (!picked) return;
    if (!picked.type.startsWith('image/') && picked.type !== 'application/pdf') {
      setSubmitError('Envie uma imagem (JPG, PNG, WebP) ou PDF do comprovante.');
      return;
    }
    setSubmitError('');
    setFile(picked);
  };

  const handleConfirmSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) {
      setSubmitError('Selecione de qual cliente/pedido é este pagamento.');
      return;
    }
    if (parsedPaidNow <= 0) {
      setSubmitError('Informe o valor pago no comprovante (maior que R$ 0,00).');
      return;
    }

    const settlement = computeOrderPaymentSettlement(selectedOrder, parsedPaidNow);
    setIsSubmitting(true);
    setSubmitError('');

    try {
      let proofUrl = selectedOrder.proofDocumentUrl || '';
      if (file) {
        try {
          const uploaded = await uploadMediaAsset(file, {
            folder: 'receipts',
            itemId: selectedOrder.orderNumber || selectedOrder.id,
            preset: 'receipt',
          });
          proofUrl = uploaded.url;
        } catch (uploadErr) {
          console.warn('[WhatsAppReceiptShareModal] Upload de comprovante falhou, mantendo registro:', uploadErr);
        }
      }

      const historyNoteParts = [
        selectedOrder.clientPaymentNotes && settlement.priorPaid > 0
          ? selectedOrder.clientPaymentNotes
          : '',
        `[Baixa WhatsApp ${paymentDate}: +${formatCurrency(settlement.paidNow)}${
          paymentNotes.trim() ? ` — ${paymentNotes.trim()}` : ''
        }]`,
      ].filter(Boolean);

      await recordClientPaymentToSupplier(selectedOrder.id, {
        amount: settlement.newTotalPaid,
        date: paymentDate || new Date().toISOString().split('T')[0],
        status: settlement.nextStatus,
        proofUrl: proofUrl || undefined,
        notes: historyNoteParts.join(' | '),
        responsiblePerson: profile?.displayName || 'Vendedor',
        autoReleaseCommission,
      });

      const matchedCustomer = customers.find(
        (c) => c.id === selectedOrder.clientId || c.id === selectedOrder.customerId
      );
      const clientPhone =
        selectedOrder.clientPhone || matchedCustomer?.whatsapp || matchedCustomer?.phone || '';

      const successSummary = settlement.isPaidInFull
        ? `Pedido #${selectedOrder.orderNumber} quitado integralmente (${formatCurrency(settlement.newTotalPaid)}).`
        : `Baixa parcial de ${formatCurrency(settlement.paidNow)} registrada no Pedido #${selectedOrder.orderNumber}. Saldo restante: ${formatCurrency(settlement.remainingDebt)}.`;

      setSuccessState({
        order: selectedOrder,
        paidNow: settlement.paidNow,
        totalPaid: settlement.newTotalPaid,
        remainingDebt: settlement.remainingDebt,
        isPaidInFull: settlement.isPaidInFull,
        paymentDate,
        clientPhone,
      });

      onSettled?.(selectedOrder, successSummary);
    } catch (err: any) {
      setSubmitError(err?.message || 'Erro ao dar baixa no pedido. Tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendWhatsAppReplyToClient = () => {
    if (!successState) return;
    const msg = buildClientPaymentReceiptReplyMessage({
      order: successState.order,
      paidNow: successState.paidNow,
      totalPaid: successState.totalPaid,
      remainingDebt: successState.remainingDebt,
      isPaidInFull: successState.isPaidInFull,
      paymentDate: successState.paymentDate,
    });
    openWhatsAppUrl(buildWhatsAppChatUrl(successState.clientPhone, msg));
  };

  const handleResetForAnother = () => {
    setSuccessState(null);
    setFile(null);
    setExtracted(null);
    setPaidNowInput('');
    setSelectedOrderId('');
    setPayerSearch('');
    setPaymentNotes('');
    setAiError('');
    setSubmitError('');
    lastAnalyzedFileRef.current = null;
  };

  const inputClass =
    'w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-colors duration-200';

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
      className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] rounded-none sm:rounded-[24px] max-w-2xl w-full h-[100dvh] sm:h-auto sm:max-h-[93vh] shadow-2xl border-0 sm:border border-[var(--border-hairline)] overflow-hidden flex flex-col transition-colors duration-300"
      >
        {/* Anchor Header */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 truncate">
                WhatsApp → Baixa Automática de Pagamento
              </div>
              <h3 className="text-sm sm:text-base font-black truncate">
                {successState ? 'Baixa Registrada com Sucesso!' : 'Dar Baixa com Comprovante do Cliente'}
              </h3>
            </div>
          </div>

          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar janela de comprovante"
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {successState ? (
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="rounded-[22px] bg-emerald-500/10 border border-emerald-500/30 p-5 text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-cyan-500/25">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-lg font-black text-[var(--text-primary)]">
                  {successState.isPaidInFull
                    ? `Pedido #${successState.order.orderNumber} Quitado!`
                    : `Baixa Parcial Registrada no #${successState.order.orderNumber}`}
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-1">
                  Cliente:{' '}
                  <strong className="text-[var(--text-primary)]">
                    {successState.order.clientShortName || successState.order.clientName}
                  </strong>
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 text-left">
                <div className="bg-[var(--bg-card)] rounded-2xl p-3 border border-[var(--border-hairline)]">
                  <div className="text-[10px] font-bold text-[var(--text-muted)] uppercase">Pago Agora</div>
                  <div className="text-sm font-black text-emerald-500 num-tabular mt-0.5">
                    {formatCurrency(successState.paidNow)}
                  </div>
                </div>
                <div className="bg-[var(--bg-card)] rounded-2xl p-3 border border-[var(--border-hairline)]">
                  <div className="text-[10px] font-bold text-[var(--text-muted)] uppercase">Total Pago</div>
                  <div className="text-sm font-black text-[var(--text-primary)] num-tabular mt-0.5">
                    {formatCurrency(successState.totalPaid)}
                  </div>
                </div>
                <div className="bg-[var(--bg-card)] rounded-2xl p-3 border border-[var(--border-hairline)]">
                  <div className="text-[10px] font-bold text-[var(--text-muted)] uppercase">Restante</div>
                  <div
                    className={`text-sm font-black num-tabular mt-0.5 ${
                      successState.remainingDebt > 0 ? 'text-amber-500' : 'text-emerald-500'
                    }`}
                  >
                    {formatCurrency(successState.remainingDebt)}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleSendWhatsAppReplyToClient}
                className="w-full py-3.5 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Enviar Confirmação no WhatsApp do Cliente</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleResetForAnother}
                  className="py-3 px-4 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-bold text-xs transition-colors cursor-pointer"
                >
                  Lançar Outro Comprovante
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-3 px-4 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-bold text-xs transition-colors cursor-pointer"
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirmSettlement} className="flex-1 min-h-0 flex flex-col">
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {shareNotice && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{shareNotice}</span>
                </div>
              )}

              {/* Step 1: Receipt Attachment / Preview */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-[var(--text-primary)] uppercase tracking-wide flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[11px] font-black flex items-center justify-center">
                      1
                    </span>
                    <span>Comprovante Recebido</span>
                  </label>
                  {file && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-bold text-cyan-500 hover:underline cursor-pointer"
                    >
                      Trocar arquivo
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleFilePicked(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />

                {!file ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleFilePicked(e.dataTransfer.files?.[0]);
                    }}
                    className="border-2 border-dashed border-cyan-500/40 bg-cyan-500/5 hover:bg-cyan-500/10 rounded-2xl p-5 text-center cursor-pointer transition-colors space-y-2"
                  >
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center mx-auto shadow-md shadow-cyan-500/20">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
                      Toque para selecionar o comprovante (Print, Foto ou PDF)
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] flex items-center justify-center gap-1.5 flex-wrap">
                      <ClipboardPaste className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                      <span>No PC você também pode colar com Ctrl+V direto do WhatsApp Web</span>
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 flex items-center gap-3">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Comprovante recebido"
                        className="w-16 h-16 rounded-xl object-cover border border-[var(--border-hairline)] bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 flex flex-col items-center justify-center shrink-0">
                        <FileText className="w-6 h-6" />
                        <span className="text-[9px] font-black uppercase mt-0.5">PDF</span>
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate flex items-center gap-1.5">
                        {file.type.startsWith('image/') ? (
                          <ImageIcon className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        )}
                        <span className="truncate">{file.name}</span>
                      </div>

                      {isAnalyzing ? (
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-500">
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>Lendo valor, data e pagador com IA...</span>
                        </div>
                      ) : extracted ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-500 border border-cyan-500/30 font-bold">
                            <Sparkles className="w-3 h-3" />
                            <span className="num-tabular">
                              IA leu:{' '}
                              {extracted.amount && extracted.amount > 0
                                ? formatCurrency(extracted.amount)
                                : 'confira o valor'}
                            </span>
                          </span>
                          {extracted.merchant && (
                            <span className="text-[var(--text-secondary)] font-medium truncate">
                              Pagador: <strong className="text-[var(--text-primary)]">{extracted.merchant}</strong>
                            </span>
                          )}
                        </div>
                      ) : aiError ? (
                        <p className="text-[11px] text-amber-500 font-medium">{aiError}</p>
                      ) : null}
                    </div>
                  </div>
                )}

                {!isStandalonePwa && (
                  <div className="px-3 py-2 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] flex items-start gap-2">
                    <Smartphone className="w-3.5 h-3.5 text-cyan-500 shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-[var(--text-primary)]">Atalho direto do WhatsApp (Android):</strong> instale o app clicando em{' '}
                      <strong className="text-[var(--text-primary)]">Instalar App</strong> no topo — assim o <strong className="text-[var(--text-primary)]">Meu Controle</strong>{' '}
                      aparece direto no menu <strong className="text-[var(--text-primary)]">Compartilhar</strong> do WhatsApp!
                    </span>
                  </div>
                )}
              </div>

              {/* Step 2: Identify Client & Order */}
              <div className="space-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-[var(--text-primary)] uppercase tracking-wide flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[11px] font-black flex items-center justify-center">
                      2
                    </span>
                    <span>De quem é este pagamento? (Cliente / Pedido)</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showSettledOrders}
                      onChange={(e) => setShowSettledOrders(e.target.checked)}
                      className="rounded border-[var(--border-hairline)] accent-cyan-500"
                    />
                    <span>Mostrar quitados</span>
                  </label>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={payerSearch}
                    onChange={(e) => setPayerSearch(e.target.value)}
                    placeholder="Buscar cliente por nome, apelido, telefone ou nº do pedido..."
                    className={`${inputClass} pl-10 pr-9`}
                  />
                  {payerSearch && (
                    <button
                      type="button"
                      onClick={() => setPayerSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Candidate Orders List */}
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                  {candidateOrders.length === 0 ? (
                    <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-center text-xs text-[var(--text-muted)]">
                      Nenhum pedido em aberto encontrado com este filtro.
                    </div>
                  ) : (
                    candidateOrders.slice(0, 20).map((cand) => {
                      const isSelected = cand.order.id === selectedOrderId;
                      return (
                        <button
                          key={cand.order.id}
                          type="button"
                          onClick={() => {
                            setSelectedOrderId(cand.order.id);
                            setSubmitError('');
                            if (!paidNowInput && cand.debtAmount > 0) {
                              setPaidNowInput(String(cand.debtAmount));
                            }
                          }}
                          className={`w-full text-left p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                            isSelected
                              ? 'bg-cyan-500/15 border-cyan-500/60 ring-2 ring-cyan-500/20'
                              : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] hover:border-cyan-500/40 hover:bg-[var(--bg-card-hover)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-black text-xs text-cyan-500">
                                #{cand.order.orderNumber}
                              </span>
                              <span className="font-extrabold text-xs sm:text-sm text-[var(--text-primary)] truncate">
                                {cand.order.clientShortName || cand.order.clientName}
                              </span>
                              {cand.matchReasons.length > 0 && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-500 border border-cyan-500/30">
                                  {cand.matchReasons[0]}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate num-tabular">
                              {cand.order.orderDate || ''}
                              {cand.alreadyPaid > 0
                                ? ` · Já pago: ${formatCurrency(cand.alreadyPaid)} de ${formatCurrency(cand.orderTotal)}`
                                : ` · Total: ${formatCurrency(cand.orderTotal)}`}
                            </div>
                          </div>

                          <div className="text-right shrink-0 num-tabular">
                            <div className="text-[10px] font-bold uppercase text-[var(--text-muted)]">
                              {cand.debtAmount > 0 ? 'Em aberto' : 'Quitado'}
                            </div>
                            <div
                              className={`text-xs sm:text-sm font-black ${
                                cand.debtAmount > 0 ? 'text-amber-500' : 'text-emerald-500'
                              }`}
                            >
                              {formatCurrency(cand.debtAmount)}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Step 3: Amount, Date & Automatic Settlement Simulation */}
              <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
                <label className="text-xs font-extrabold text-[var(--text-primary)] uppercase tracking-wide flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[11px] font-black flex items-center justify-center">
                    3
                  </span>
                  <span>Valor Pago e Baixa Automática</span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1.5">
                      Valor deste Comprovante (R$) *
                    </label>
                    <div className="relative">
                      <DollarSign className="w-4 h-4 text-cyan-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0.01"
                        required
                        value={paidNowInput}
                        onChange={(e) => setPaidNowInput(e.target.value)}
                        placeholder="0,00"
                        className={`${inputClass} pl-9 font-black num-tabular`}
                      />
                    </div>
                    {selectedOrder && resolveOrderClientDebt(selectedOrder).debtAmount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPaidNowInput(String(resolveOrderClientDebt(selectedOrder).debtAmount))
                        }
                        className="mt-1.5 text-[11px] font-bold text-cyan-500 hover:underline cursor-pointer num-tabular"
                      >
                        Usar saldo em aberto ({formatCurrency(resolveOrderClientDebt(selectedOrder).debtAmount)})
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1.5">
                      Data do Pagamento
                    </label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className={`${inputClass} font-bold`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1.5">
                    Observação / Quem pagou (opcional)
                  </label>
                  <input
                    type="text"
                    value={paymentNotes}
                    onChange={(e) => setPaymentNotes(e.target.value)}
                    placeholder="Ex: PIX enviado pelo cliente no WhatsApp, transferência Itaú..."
                    className={inputClass}
                  />
                </div>

                {/* Live Automatic Settlement Preview */}
                {selectedOrder && settlementPreview && parsedPaidNow > 0 && (
                  <div
                    className={`rounded-2xl p-3.5 border space-y-2 ${
                      settlementPreview.isPaidInFull
                        ? 'bg-emerald-500/10 border-emerald-500/30'
                        : 'bg-cyan-500/10 border-cyan-500/30'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-black">
                      <UserCheck
                        className={`w-4 h-4 shrink-0 ${
                          settlementPreview.isPaidInFull ? 'text-emerald-500' : 'text-cyan-500'
                        }`}
                      />
                      <span className="text-[var(--text-primary)]">
                        {settlementPreview.isPaidInFull
                          ? `Quitação Integral — Pedido #${selectedOrder.orderNumber} será marcado como Pago ao Fornecedor`
                          : `Baixa Parcial — Restará ${formatCurrency(settlementPreview.remainingDebt)} em aberto no Pedido #${selectedOrder.orderNumber}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] num-tabular">
                      <div className="bg-[var(--bg-card)] rounded-xl px-2.5 py-1.5 border border-[var(--border-hairline)]">
                        <span className="text-[var(--text-muted)] block">Total Pedido</span>
                        <strong className="text-[var(--text-primary)]">
                          {formatCurrency(settlementPreview.orderTotal)}
                        </strong>
                      </div>
                      <div className="bg-[var(--bg-card)] rounded-xl px-2.5 py-1.5 border border-[var(--border-hairline)]">
                        <span className="text-[var(--text-muted)] block">Já Pago Antes</span>
                        <strong className="text-[var(--text-primary)]">
                          {formatCurrency(settlementPreview.priorPaid)}
                        </strong>
                      </div>
                      <div className="bg-[var(--bg-card)] rounded-xl px-2.5 py-1.5 border border-[var(--border-hairline)]">
                        <span className="text-[var(--text-muted)] block">Novo Total Pago</span>
                        <strong className="text-emerald-500">
                          {formatCurrency(settlementPreview.newTotalPaid)}
                        </strong>
                      </div>
                      <div className="bg-[var(--bg-card)] rounded-xl px-2.5 py-1.5 border border-[var(--border-hairline)]">
                        <span className="text-[var(--text-muted)] block">Saldo Restante</span>
                        <strong
                          className={
                            settlementPreview.remainingDebt > 0
                              ? 'text-amber-500'
                              : 'text-emerald-500'
                          }
                        >
                          {formatCurrency(settlementPreview.remainingDebt)}
                        </strong>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 text-[11px] font-semibold text-[var(--text-secondary)] pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoReleaseCommission}
                        onChange={(e) => setAutoReleaseCommission(e.target.checked)}
                        className="rounded border-[var(--border-hairline)] accent-cyan-500"
                      />
                      <span>Liberar comissão proporcional automaticamente na baixa</span>
                    </label>
                  </div>
                )}

                {submitError && (
                  <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex items-center justify-between gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-bold cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedOrder || parsedPaidNow <= 0}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Registrando Baixa...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirmar Baixa no Pedido</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
};
