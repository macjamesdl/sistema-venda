import React, { useState, useRef, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Sparkles,
  Upload,
  Camera,
  FileText,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
  DollarSign,
  Building2,
  Calendar,
  Tag,
  Code2,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { Order } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { auth } from '../../lib/firebase';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { computeOrderPaymentSettlement } from '../../lib/whatsappBridge';
import { ExpenseInitialData } from './ExpenseModal';
import { CommissionReceiptInitialData } from './CommissionModal';
import { ClientPaymentInitialData } from './ClientPaymentModal';
import { EASE_OUT_EXPO } from '../../lib/motion';

export interface ReceiptExtractionPayload {
  date: string;
  amount: number;
  merchant: string;
  description: string;
  suggestedCategory: string;
  movementType: 'despesa_operacional' | 'recebimento_comissao' | 'pagamento_cliente_fornecedor';
  paymentMethod: string;
  orderNumber: string;
  notes: string;
  confidence: 'alta' | 'media' | 'baixa';
  assistantMessage: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  fileName?: string;
  fileMimeType?: string;
  filePreviewUrl?: string;
  extraction?: ReceiptExtractionPayload;
  modelUsed?: string;
}

interface ReceiptChatAssistantProps {
  variant?: 'modal' | 'embedded';
  isOpen?: boolean;
  onClose?: () => void;
  orders: Order[];
  onFillExpenseForm: (data: ExpenseInitialData) => void;
  onFillCommissionReceiveForm: (order: Order, data: CommissionReceiptInitialData) => void;
  onFillClientPaymentForm: (order: Order, data: ClientPaymentInitialData) => void;
}

const ACCEPTED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'application/pdf',
]);

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ReceiptChatAssistant: React.FC<ReceiptChatAssistantProps> = ({
  variant = 'modal',
  isOpen = true,
  onClose,
  orders,
  onFillExpenseForm,
  onFillCommissionReceiveForm,
  onFillClientPaymentForm,
}) => {
  const isEmbedded = variant === 'embedded';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [selectedFileMime, setSelectedFileMime] = useState('');
  const [selectedFileBase64, setSelectedFileBase64] = useState('');
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState('');
  const [selectedFileSizeKb, setSelectedFileSizeKb] = useState(0);

  const [promptInput, setPromptInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isUploadingOnConfirm, setIsUploadingOnConfirm] = useState(false);
  const [latestExtraction, setLatestExtraction] = useState<ReceiptExtractionPayload | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [showRawJson, setShowRawJson] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Olá! Envie a foto ou PDF de um comprovante (posto de combustível, pedágio, refeição, hospedagem ou transferência PIX) que eu faço a leitura automática dos dados para você revisar e confirmar com 1 clique.',
    },
  ]);

  // Only active (non-cancelled) orders can be linked — sorted newest-first so AI always sees recent orders
  const activeOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled' && o.orderStatus !== 'cancelado')
        .sort((a, b) => {
          const numA = parseInt((a.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
          const numB = parseInt((b.orderNumber || '').replace(/[^\d]/g, ''), 10) || 0;
          if (numB !== numA) return numB - numA;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        }),
    [orders]
  );

  if (!isEmbedded && !isOpen) return null;

  const resetCurrentReceipt = () => {
    setSelectedFile(null);
    setSelectedFileName('');
    setSelectedFileMime('');
    setSelectedFileBase64('');
    setSelectedPreviewUrl('');
    setSelectedFileSizeKb(0);
    setLatestExtraction(null);
    setSelectedOrderId('');
    setPromptInput('');
  };

  const readFileAndAnalyze = (file: File, customPrompt?: string) => {
    const mime = (file.type || '').toLowerCase();
    const isPdfByExt = file.name.toLowerCase().endsWith('.pdf');
    const effectiveMime = mime || (isPdfByExt ? 'application/pdf' : '');

    if (!ACCEPTED_MIME_TYPES.has(effectiveMime)) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'error',
          text: `Formato não suportado (${file.name}). Envie imagens PNG, JPG, WebP ou arquivo PDF.`,
        },
      ]);
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'error',
          text: `Arquivo muito grande (${(file.size / (1024 * 1024)).toFixed(1)} MB). O limite máximo é 10 MB.`,
        },
      ]);
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

      setSelectedFile(file);
      setSelectedFileName(file.name);
      setSelectedFileMime(effectiveMime);
      setSelectedFileBase64(base64);
      setSelectedPreviewUrl(effectiveMime === 'application/pdf' ? '' : dataUrl);
      setSelectedFileSizeKb(Math.max(1, Math.round(file.size / 1024)));

      await runAnalysis({
        fileBase64: base64,
        mimeType: effectiveMime,
        fileName: file.name,
        previewUrl: effectiveMime === 'application/pdf' ? '' : dataUrl,
        userPrompt: customPrompt ?? promptInput,
        previousExtraction: null,
      });
    };
    reader.readAsDataURL(file);
  };

  const runAnalysis = async (params: {
    fileBase64: string;
    mimeType: string;
    fileName: string;
    previewUrl: string;
    userPrompt: string;
    previousExtraction: ReceiptExtractionPayload | null;
  }) => {
    const cleanPrompt = params.userPrompt.trim();
    const userMsgId = `usr_${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: 'user',
        text:
          cleanPrompt ||
          `Comprovante enviado para leitura automática: ${params.fileName}`,
        fileName: params.fileName,
        fileMimeType: params.mimeType,
        filePreviewUrl: params.previewUrl || undefined,
      },
    ]);

    setPromptInput('');
    setIsAnalyzing(true);

    try {
      const ordersSummary = activeOrders.slice(0, 40).map((o) => ({
        orderNumber: o.orderNumber,
        clientName: o.clientShortName || o.clientName,
        totalAmount: o.totalAmount,
        receivableExpected: o.commissionExpected || 0,
      }));

      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Faça login com sua conta Google autorizada para analisar comprovantes com a IA.');
      }
      const idToken = await currentUser.getIdToken();

      const res = await fetch('/api/receipts/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileBase64: params.fileBase64,
          mimeType: params.mimeType,
          fileName: params.fileName,
          userPrompt: cleanPrompt,
          ordersSummary,
          previousExtraction: params.previousExtraction,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data?.success || !data?.extraction) {
        throw new Error(
          data?.error || 'Não foi possível ler o comprovante neste momento.'
        );
      }

      const extraction = data.extraction as ReceiptExtractionPayload;
      setLatestExtraction(extraction);

      if (extraction.orderNumber) {
        const matched = activeOrders.find(
          (o) => o.orderNumber.replace(/[^\d]/g, '') === extraction.orderNumber.replace(/[^\d]/g, '')
        );
        if (matched) {
          setSelectedOrderId(matched.id);
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `ast_${Date.now()}`,
          role: 'assistant',
          text: extraction.assistantMessage,
          extraction,
          modelUsed: data.model,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'error',
          text: err?.message || 'Erro de comunicação ao analisar o comprovante.',
        },
      ]);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      readFileAndAnalyze(file);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promptInput.trim() || isAnalyzing) return;

    if (!selectedFileBase64) {
      setMessages((prev) => [
        ...prev,
        {
          id: `hint_${Date.now()}`,
          role: 'error',
          text: 'Anexe primeiro uma imagem (PNG/JPG) ou PDF do comprovante acima para eu analisar junto com sua instrução.',
        },
      ]);
      return;
    }

    await runAnalysis({
      fileBase64: selectedFileBase64,
      mimeType: selectedFileMime,
      fileName: selectedFileName,
      previewUrl: selectedPreviewUrl,
      userPrompt: promptInput,
      previousExtraction: latestExtraction,
    });
  };

  const handleConfirmFillForm = async () => {
    if (!latestExtraction || isUploadingOnConfirm) return;

    const targetOrder =
      latestExtraction.movementType !== 'despesa_operacional'
        ? activeOrders.find((o) => o.id === selectedOrderId) || activeOrders[0]
        : undefined;

    if (latestExtraction.movementType !== 'despesa_operacional' && !targetOrder) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'error',
          text: 'Nenhum pedido ativo disponível para vincular este recebimento.',
        },
      ]);
      return;
    }

    let uploadedProofUrl: string | undefined;
    if (selectedFile) {
      setIsUploadingOnConfirm(true);
      try {
        const uploaded = await uploadMediaAsset(selectedFile, {
          folder: 'receipts',
          itemId: targetOrder?.orderNumber || targetOrder?.id || `rec_${Date.now()}`,
          preset: 'receipt',
        });
        uploadedProofUrl = uploaded.url;
      } catch (err) {
        console.warn('Não foi possível fazer upload automático do comprovante da IA:', err);
      } finally {
        setIsUploadingOnConfirm(false);
      }
    }

    if (latestExtraction.movementType === 'despesa_operacional') {
      const notesPieces = [
        latestExtraction.merchant ? `Estabelecimento: ${latestExtraction.merchant}` : '',
        latestExtraction.notes || '',
        !uploadedProofUrl && selectedFileName ? `Comprovante: ${selectedFileName}` : '',
      ].filter(Boolean);

      if (!isEmbedded && onClose) onClose();
      onFillExpenseForm({
        category: latestExtraction.suggestedCategory || 'Combustível',
        description: latestExtraction.description || latestExtraction.merchant || 'Despesa de Campo',
        amount: latestExtraction.amount > 0 ? latestExtraction.amount : undefined,
        date: latestExtraction.date || new Date().toISOString().split('T')[0],
        paymentMethod: latestExtraction.paymentMethod || 'Cartão de Débito / PIX',
        proofUrl: uploadedProofUrl,
        notes: notesPieces.join(' • '),
      });
      return;
    }

    if (latestExtraction.movementType === 'recebimento_comissao' && targetOrder) {
      if (!isEmbedded && onClose) onClose();
      onFillCommissionReceiveForm(targetOrder, {
        amount: latestExtraction.amount > 0 ? latestExtraction.amount : undefined,
        date: latestExtraction.date || new Date().toISOString().split('T')[0],
        method: latestExtraction.paymentMethod || 'PIX',
        proofUrl: uploadedProofUrl,
        notes: [latestExtraction.merchant, latestExtraction.notes, !uploadedProofUrl ? selectedFileName : '']
          .filter(Boolean)
          .join(' • '),
      });
      return;
    }

    if (targetOrder) {
      if (!isEmbedded && onClose) onClose();
      const paidNow = latestExtraction.amount > 0 ? latestExtraction.amount : targetOrder.totalAmount;
      const settlement = computeOrderPaymentSettlement(targetOrder, paidNow);
      onFillClientPaymentForm(targetOrder, {
        amount: settlement.newTotalPaid,
        date: latestExtraction.date || new Date().toISOString().split('T')[0],
        status: settlement.nextStatus,
        proofUrl: uploadedProofUrl || selectedFileName || latestExtraction.merchant || 'Comprovante IA',
        notes: [latestExtraction.description, latestExtraction.notes]
          .filter(Boolean)
          .join(' • '),
      });
    }
  };

  const getMovementLabel = (type: ReceiptExtractionPayload['movementType']) => {
    switch (type) {
      case 'recebimento_comissao':
        return 'Repasse de Comissão (Seu Fornecedor)';
      case 'pagamento_cliente_fornecedor':
        return 'Pagamento Cliente → Fornecedor';
      case 'despesa_operacional':
      default:
        return 'Despesa Operacional / Rota';
    }
  };

  const cardContent = (
    <motion.div
      initial={isEmbedded ? undefined : { opacity: 0, y: 18, scale: 0.98 }}
      animate={isEmbedded ? undefined : { opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
      className={
        isEmbedded
          ? 'bg-[var(--bg-card)] rounded-[22px] w-full shadow-sm border border-[var(--border-hairline)] overflow-hidden flex flex-col transition-colors duration-300'
          : 'bg-[var(--bg-card)] rounded-none sm:rounded-[24px] max-w-3xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] shadow-2xl border-0 sm:border border-[var(--border-hairline)] overflow-hidden flex flex-col transition-colors duration-300'
      }
    >
      {/* Anchor Header */}
      <div
        style={{ background: 'var(--bg-anchor)' }}
        className="px-4 sm:px-5 py-3.5 sm:py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-white/10"
      >
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 truncate">
              {isEmbedded
                ? 'Assistente de Campo IA • Leitura Direta'
                : 'Leitor Inteligente via Chat com IA'}
            </div>
            <h3 className="text-sm sm:text-base font-extrabold truncate">
              Leitura Automática de Comprovantes (Gemini Pro)
            </h3>
          </div>
        </div>
        {!isEmbedded && onClose ? (
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar leitor de comprovantes"
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-[11px] font-bold text-cyan-200 shrink-0">
            <span>PNG • JPG • PDF</span>
          </span>
        )}
      </div>

      {/* Safety / Review Notice */}
      <div className="px-4 sm:px-5 py-2.5 bg-cyan-500/10 border-b border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span>
          <strong className="text-cyan-500">Revisão Obrigatória:</strong> A IA extrai data, valor, estabelecimento e categoria, mas <strong className="text-[var(--text-primary)]">nada é gravado sem sua confirmação</strong> no formulário.
        </span>
        {selectedFileName && (
          <button
            type="button"
            onClick={resetCurrentReceipt}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-500 hover:text-cyan-400 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Novo Comprovante</span>
          </button>
        )}
      </div>

      {/* Main Scrollable Content */}
      <div
        className={`flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4 bg-[var(--bg-subtle)] ${
          isEmbedded ? 'max-h-[420px]' : ''
        }`}
      >
        {/* Drag & Drop / Upload Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-4 transition-all bg-[var(--bg-card)] ${
            isDragging
              ? 'border-cyan-500 bg-cyan-500/10 scale-[1.01]'
              : 'border-[var(--border-strong)] hover:border-cyan-500/50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) readFileAndAnalyze(file);
              e.target.value = '';
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) readFileAndAnalyze(file);
              e.target.value = '';
            }}
          />

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-center sm:text-left">
              {selectedFileName ? (
                selectedPreviewUrl ? (
                  <img
                    src={selectedPreviewUrl}
                    alt={selectedFileName}
                    className="w-14 h-14 rounded-xl object-cover border border-[var(--border-hairline)] shrink-0 shadow-2xs"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 flex flex-col items-center justify-center shrink-0">
                    <FileText className="w-6 h-6" />
                    <span className="text-[9px] font-black uppercase">PDF</span>
                  </div>
                )
              ) : (
                <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
              )}

              <div>
                <div className="text-xs font-bold text-[var(--text-primary)]">
                  {selectedFileName
                    ? `${selectedFileName} (${selectedFileSizeKb} KB)`
                    : 'Arraste e solte o comprovante aqui'}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                  Suporta <strong className="text-[var(--text-secondary)]">PNG, JPG, WebP ou PDF</strong> (combustível, pedágio, refeição, PIX) até 10 MB
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto justify-center">
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2.5 sm:py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 shrink-0 text-cyan-500" />
                <span>Escolher Arquivo</span>
              </button>
              <button
                type="button"
                disabled={isAnalyzing}
                onClick={() => cameraInputRef.current?.click()}
                className="px-3.5 py-2.5 sm:py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" />
                <span>Câmera</span>
              </button>
            </div>
          </div>
        </div>

        {/* Chat Thread */}
        <div className="space-y-3">
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div
                    style={{ background: 'var(--bg-anchor)' }}
                    className="max-w-[92%] sm:max-w-[85%] text-white rounded-2xl rounded-tr-xs px-3.5 sm:px-4 py-3 text-xs shadow-sm border border-white/10 space-y-2"
                  >
                    {msg.filePreviewUrl && (
                      <img
                        src={msg.filePreviewUrl}
                        alt={msg.fileName || 'Comprovante'}
                        className="max-h-44 rounded-xl border border-white/15 object-contain bg-black/20"
                      />
                    )}
                    {!msg.filePreviewUrl && msg.fileName && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 text-[11px] font-semibold">
                        <FileText className="w-3.5 h-3.5 text-cyan-300" />
                        <span>{msg.fileName}</span>
                      </div>
                    )}
                    <p className="leading-relaxed">{msg.text}</p>
                  </div>
                </div>
              );
            }

            if (msg.role === 'error') {
              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[90%] bg-rose-500/10 border border-rose-500/30 text-rose-500 rounded-2xl rounded-tl-xs px-4 py-3 text-xs flex flex-col gap-2">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{msg.text}</span>
                    </div>
                    {selectedFileBase64 && !isAnalyzing && (
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            runAnalysis({
                              fileBase64: selectedFileBase64,
                              mimeType: selectedFileMime,
                              fileName: selectedFileName,
                              previewUrl: selectedPreviewUrl,
                              userPrompt: promptInput,
                              previousExtraction: latestExtraction,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Tentar novamente</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="max-w-full sm:max-w-[95%] w-full sm:w-auto bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-2xl rounded-tl-xs px-3.5 sm:px-4 py-3 text-xs text-[var(--text-primary)] shadow-2xs space-y-3 min-w-0">
                  <div className="flex items-start gap-2.5">
                    <div className="w-6 h-6 rounded-lg bg-cyan-500/15 text-cyan-500 flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <div className="space-y-1 flex-1">
                      <p className="leading-relaxed font-medium text-[var(--text-primary)]">{msg.text}</p>
                      {msg.modelUsed && (
                        <span className="inline-block text-[10px] font-bold text-[var(--text-muted)]">
                          Processado por {msg.modelUsed}
                        </span>
                      )}
                    </div>
                  </div>

                  {msg.extraction && (
                    <div className="bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-2xl p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-[var(--text-primary)]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-cyan-500" />
                          <span>Dados Extraídos para Revisão</span>
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            msg.extraction.confidence === 'alta'
                              ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                              : msg.extraction.confidence === 'media'
                              ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                              : 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                          }`}
                        >
                          Confiança: {msg.extraction.confidence}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <div className="bg-[var(--bg-card)] p-2.5 rounded-xl border border-[var(--border-hairline)]">
                          <span className="text-[10px] font-bold text-[var(--text-muted)] flex items-center gap-1 uppercase">
                            <Calendar className="w-3 h-3" /> Data
                          </span>
                          <strong className="text-[var(--text-primary)] font-bold num-tabular block mt-0.5">
                            {msg.extraction.date
                              ? new Date(msg.extraction.date + 'T12:00:00').toLocaleDateString('pt-BR')
                              : '-'}
                          </strong>
                        </div>

                        <div className="bg-[var(--bg-card)] p-2.5 rounded-xl border border-[var(--border-hairline)]">
                          <span className="text-[10px] font-bold text-[var(--text-muted)] flex items-center gap-1 uppercase">
                            <DollarSign className="w-3 h-3" /> Valor
                          </span>
                          <strong className="text-cyan-500 font-black num-tabular block mt-0.5">
                            {formatCurrency(msg.extraction.amount || 0)}
                          </strong>
                        </div>

                        <div className="bg-[var(--bg-card)] p-2.5 rounded-xl border border-[var(--border-hairline)]">
                          <span className="text-[10px] font-bold text-[var(--text-muted)] flex items-center gap-1 uppercase">
                            <Building2 className="w-3 h-3" /> Favorecido
                          </span>
                          <strong
                            className="text-[var(--text-primary)] font-bold block mt-0.5 truncate"
                            title={msg.extraction.merchant}
                          >
                            {msg.extraction.merchant}
                          </strong>
                        </div>

                        <div className="bg-[var(--bg-card)] p-2.5 rounded-xl border border-[var(--border-hairline)]">
                          <span className="text-[10px] font-bold text-[var(--text-muted)] flex items-center gap-1 uppercase">
                            <Tag className="w-3 h-3" /> Categoria
                          </span>
                          <strong
                            className="text-[var(--text-primary)] font-bold block mt-0.5 truncate"
                            title={msg.extraction.suggestedCategory}
                          >
                            {msg.extraction.suggestedCategory}
                          </strong>
                        </div>
                      </div>

                      <div className="text-[11px] text-[var(--text-secondary)] space-y-1 bg-[var(--bg-card)] p-2.5 rounded-xl border border-[var(--border-hairline)]">
                        <div>
                          <strong className="text-[var(--text-primary)]">Tipo:</strong>{' '}
                          {getMovementLabel(msg.extraction.movementType)}
                        </div>
                        <div>
                          <strong className="text-[var(--text-primary)]">Descrição sugerida:</strong>{' '}
                          {msg.extraction.description}
                        </div>
                        <div>
                          <strong className="text-[var(--text-primary)]">Meio de pagamento:</strong>{' '}
                          {msg.extraction.paymentMethod}
                        </div>
                        {msg.extraction.notes && (
                          <div>
                            <strong className="text-[var(--text-primary)]">Detalhes extraídos:</strong>{' '}
                            {msg.extraction.notes}
                          </div>
                        )}
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => setShowRawJson((v) => !v)}
                          className="text-[11px] font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          <span>{showRawJson ? 'Ocultar JSON extraído' : 'Ver JSON extraído pela IA'}</span>
                        </button>

                        {showRawJson && (
                          <pre className="mt-1.5 p-3 rounded-xl bg-slate-950 text-cyan-300 border border-white/10 text-[11px] font-mono max-w-full overflow-x-auto leading-relaxed">
                            {JSON.stringify(
                              {
                                date: msg.extraction.date,
                                amount: msg.extraction.amount,
                                merchant: msg.extraction.merchant,
                                description: msg.extraction.description,
                                suggestedCategory: msg.extraction.suggestedCategory,
                                movementType: msg.extraction.movementType,
                                paymentMethod: msg.extraction.paymentMethod,
                                orderNumber: msg.extraction.orderNumber || null,
                                notes: msg.extraction.notes || null,
                              },
                              null,
                              2
                            )}
                          </pre>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {isAnalyzing && (
            <div className="flex justify-start">
              <div className="bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-2xl px-4 py-3 text-xs text-[var(--text-secondary)] flex items-center gap-2.5 shadow-2xs">
                <Loader2 className="w-4 h-4 text-cyan-500 animate-spin" />
                <span>Lendo comprovante com Gemini Pro e estruturando os campos...</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Order Selector & 1-Click Auto-Fill Footer when extraction is ready */}
      {latestExtraction && (
        <div className="px-4 sm:px-5 py-3 bg-[var(--bg-card)] border-t border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
          {latestExtraction.movementType !== 'despesa_operacional' ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
              <span className="text-[11px] font-bold text-[var(--text-secondary)] shrink-0">
                Vincular ao Pedido:
              </span>
              <select
                value={selectedOrderId}
                onChange={(e) => setSelectedOrderId(e.target.value)}
                className="w-full sm:flex-1 min-w-0 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-2xl px-3 py-2 sm:py-1.5 text-xs text-[var(--text-primary)] font-semibold focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none"
              >
                <option value="">Selecione um pedido ativo...</option>
                {activeOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.orderNumber} — {o.clientShortName || o.clientName} ({formatCurrency(o.totalAmount)})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Receipt className="w-4 h-4 text-rose-500 shrink-0" />
              <span>
                Pronto para preencher <strong className="text-[var(--text-primary)]">Despesa de Rota / Campo</strong> com{' '}
                <strong className="text-[var(--text-primary)] num-tabular">
                  {formatCurrency(latestExtraction.amount)}
                </strong>
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={isUploadingOnConfirm}
            onClick={handleConfirmFillForm}
            className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-cyan-500/20 transition-all cursor-pointer shrink-0 disabled:opacity-60"
          >
            {isUploadingOnConfirm ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Anexando comprovante...</span>
              </>
            ) : (
              <>
                <span>
                  {latestExtraction.movementType === 'despesa_operacional'
                    ? 'Revisar e Preencher Despesa'
                    : latestExtraction.movementType === 'recebimento_comissao'
                    ? 'Revisar Baixa de Comissão'
                    : 'Revisar Pagamento ao Fornecedor'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      )}

      {/* Chat Input Bar */}
      <form
        onSubmit={handleSendChat}
        className="px-3.5 sm:px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          placeholder={
            selectedFileBase64
              ? 'Adicione contexto ou corrija algo (ex: "Foi pedágio na BR-232" ou "Repasse pedido #1015")...'
              : 'Opcional: escreva uma observação antes de enviar o comprovante...'
          }
          disabled={isAnalyzing}
          className="flex-1 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full px-4 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 outline-none transition-colors duration-200"
        />
        <button
          type="submit"
          disabled={isAnalyzing || !promptInput.trim()}
          className="px-4 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white rounded-full text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-cyan-500/20 transition-all cursor-pointer disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Enviar</span>
        </button>
      </form>
    </motion.div>
  );

  if (isEmbedded) {
    return cardContent;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-5 overflow-y-auto"
    >
      {cardContent}
    </motion.div>
  );
};
