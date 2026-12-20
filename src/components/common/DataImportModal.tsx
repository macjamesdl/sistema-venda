import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  Download,
  AlertTriangle,
  Database
} from 'lucide-react';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import {
  parseCsvText,
  validateClientsToImport,
  validateProductsToImport,
  generateClientTemplateCsv,
  generateProductTemplateCsv
} from '../../lib/importer';
import { ImportPreviewItem, ImportResult } from '../../types';
import { formatCurrency } from '../../lib/formatters';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface DataImportModalProps {
  isOpen: boolean;
  type: 'clients' | 'products';
  onClose: () => void;
  onSuccess: (count: number) => void;
}

export const DataImportModal: React.FC<DataImportModalProps> = ({
  isOpen,
  type,
  onClose,
  onSuccess,
}) => {
  const { customers, products, importBatchClients, importBatchProducts } = useSales();
  const { user, profile } = useAuth();
  const currentUserId = user?.uid || profile?.uid || 'vendedor-principal';

  const [fileName, setFileName] = useState('');
  const [previewItems, setPreviewItems] = useState<ImportPreviewItem<any>[]>([]);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const csvContent =
      type === 'clients' ? generateClientTemplateCsv() : generateProductTemplateCsv();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `modelo_${type === 'clients' ? 'clientes' : 'produtos'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setErrorMsg('');

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        let rows: Record<string, string>[] = [];

        if (file.name.endsWith('.json')) {
          const parsedJson = JSON.parse(text);
          rows = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
        } else {
          rows = parseCsvText(text);
        }

        if (rows.length === 0) {
          setErrorMsg('O arquivo enviado está vazio ou não possui cabeçalho válido.');
          return;
        }

        if (type === 'clients') {
          const { items, result } = validateClientsToImport(rows, customers, currentUserId);
          setPreviewItems(items);
          setImportResult(result);
        } else {
          const { items, result } = validateProductsToImport(rows, products, currentUserId);
          setPreviewItems(items);
          setImportResult(result);
        }
      } catch (err: any) {
        setErrorMsg('Erro ao ler arquivo: ' + (err.message || 'formato inválido.'));
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmImport = async () => {
    if (!importResult || importResult.validCount === 0) return;

    setIsProcessing(true);
    try {
      const validData = previewItems.filter((it) => it.valid).map((it) => it.data);
      let count = 0;
      if (type === 'clients') {
        count = await importBatchClients(validData);
      } else {
        count = await importBatchProducts(validData);
      }
      setIsProcessing(false);
      onSuccess(count);
      onClose();
    } catch (err: any) {
      setIsProcessing(false);
      setErrorMsg(err?.message || 'Erro ao importar registros.');
    }
  };

  const title = type === 'clients' ? 'Importação de Clientes' : 'Importação de Produtos';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] rounded-[24px] max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-hairline)] overflow-hidden transition-colors duration-300"
      >
        {/* Header Âncora */}
        <div
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-cyan-500/20"
          style={{ background: 'var(--bg-anchor)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 flex items-center justify-center font-bold shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">{title}</h2>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                Importe planilhas CSV ou arquivos JSON com validação de duplicidades
              </p>
            </div>
          </div>
          <button
            data-plain="true"
            onClick={onClose}
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5 flex-1">
          {errorMsg && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs rounded-2xl flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* File Upload Box */}
          <div className="border-2 border-dashed border-[var(--border-strong)] hover:border-cyan-500/60 rounded-[22px] p-5 sm:p-6 text-center transition-colors bg-[var(--bg-subtle)]">
            <input
              type="file"
              ref={fileInputRef}
              accept=".csv,.json"
              onChange={handleFileChange}
              className="hidden"
            />

            <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-500 mx-auto flex items-center justify-center mb-3">
              <Upload className="w-6 h-6" />
            </div>

            <h4 className="text-sm font-bold text-[var(--text-primary)]">
              {fileName ? fileName : 'Selecione ou arraste seu arquivo CSV ou JSON'}
            </h4>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              Separador por ponto e vírgula (;) ou vírgula (,)
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold rounded-full shadow-sm transition-all cursor-pointer"
              >
                Escolher Arquivo
              </button>

              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-4 py-2 bg-[var(--bg-card)] border border-[var(--border-hairline)] hover:border-cyan-500/40 text-[var(--text-primary)] text-xs font-semibold rounded-full flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-cyan-500" />
                <span>Baixar Modelo Exemplo (.csv)</span>
              </button>
            </div>
          </div>

          {/* Results Summary */}
          {importResult && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[var(--bg-subtle)] p-3 rounded-2xl border border-[var(--border-hairline)] text-center">
                <span className="text-[10px] uppercase font-bold text-[var(--text-muted)] block">Total de Linhas</span>
                <span className="text-lg font-black text-[var(--text-primary)] num-tabular">{importResult.totalRows}</span>
              </div>
              <div className="bg-emerald-500/10 p-3 rounded-2xl border border-emerald-500/20 text-center">
                <span className="text-[10px] uppercase font-bold text-emerald-500 block">Válidos p/ Importar</span>
                <span className="text-lg font-black text-emerald-500 num-tabular">{importResult.validCount}</span>
              </div>
              <div className="bg-amber-500/10 p-3 rounded-2xl border border-amber-500/20 text-center">
                <span className="text-[10px] uppercase font-bold text-amber-500 block">Duplicidades</span>
                <span className="text-lg font-black text-amber-500 num-tabular">{importResult.duplicateCount}</span>
              </div>
              <div className="bg-rose-500/10 p-3 rounded-2xl border border-rose-500/20 text-center">
                <span className="text-[10px] uppercase font-bold text-rose-500 block">Com Erros</span>
                <span className="text-lg font-black text-rose-500 num-tabular">{importResult.errorCount}</span>
              </div>
            </div>
          )}

          {/* Table Preview */}
          {previewItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text-secondary)] uppercase tracking-wider text-[11px]">
                  Prévia da Importação:
                </span>
                <span className="text-[var(--text-muted)] num-tabular">
                  {importResult?.validCount} itens serão gravados no banco
                </span>
              </div>

              <div className="max-h-60 overflow-auto border border-[var(--border-hairline)] rounded-2xl bg-[var(--bg-card)]">
                <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="bg-[var(--bg-subtle)] text-[var(--text-muted)] text-[10px] uppercase font-bold border-b border-[var(--border-hairline)] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">{type === 'clients' ? 'Cliente' : 'Produto / SKU'}</th>
                      <th className="py-2.5 px-3">{type === 'clients' ? 'Telefone / Cidade' : 'Preço Venda'}</th>
                      <th className="py-2.5 px-3">Validação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)]">
                    {previewItems.map((item, idx) => (
                      <tr key={idx} className={item.valid ? 'hover:bg-[var(--bg-card-hover)]' : 'bg-rose-500/5'}>
                        <td className="py-2 px-3">
                          {item.valid ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3" /> Válido
                            </span>
                          ) : item.isDuplicate ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-full">
                              <AlertTriangle className="w-3 h-3" /> Duplicado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-500 bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded-full">
                              <AlertCircle className="w-3 h-3" /> Inválido
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-3 font-semibold text-[var(--text-primary)]">
                          {type === 'clients' ? item.data.name : `${item.data.name} (${item.data.code})`}
                        </td>

                        <td className="py-2 px-3 text-[var(--text-secondary)] num-tabular">
                          {type === 'clients'
                            ? `${item.data.phone} ${item.data.addresses?.[0]?.city ? `• ${item.data.addresses[0].city}` : ''}`
                            : formatCurrency(item.data.salePrice)}
                        </td>

                        <td className="py-2 px-3 text-[11px]">
                          {item.errors.length > 0 ? (
                            <span className="text-rose-500">{item.errors.join('; ')}</span>
                          ) : (
                            <span className="text-emerald-500 font-medium">Pronto para gravar</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
          >
            Cancelar
          </button>

          <button
            type="button"
            disabled={!importResult || importResult.validCount === 0 || isProcessing}
            onClick={handleConfirmImport}
            className="w-full sm:w-auto px-5 py-2.5 rounded-full text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            <Database className="w-4 h-4" />
            <span>
              {isProcessing
                ? 'Gravando no Firestore...'
                : `Confirmar Importação (${importResult?.validCount || 0} Registros)`}
            </span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
