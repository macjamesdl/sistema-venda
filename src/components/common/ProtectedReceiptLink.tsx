import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Download, ExternalLink, FileText, Loader2, X } from 'lucide-react';
import { fetchProtectedMediaBlobUrl } from '../../lib/mediaStorage';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface ProtectedReceiptLinkProps {
  url: string;
  label?: string;
  className?: string;
}

export const ProtectedReceiptLink: React.FC<ProtectedReceiptLinkProps> = ({
  url,
  label,
  className,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<{
    objectUrl: string;
    mimeType: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewData?.objectUrl) {
        URL.revokeObjectURL(previewData.objectUrl);
      }
    };
  }, [previewData]);

  const isInternalProtectedMedia = url.startsWith('/api/media/');

  const defaultLinkClass =
    'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-500 border border-cyan-500/25 text-[10px] font-bold hover:bg-cyan-500/20 transition-colors cursor-pointer';

  if (!isInternalProtectedMedia) {
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={className || defaultLinkClass}
      >
        <ExternalLink className="w-3 h-3" />
        <span>
          {label || (/infinitepay/i.test(url) ? 'Recibo InfinitePay' : 'Abrir Comprovante')}
        </span>
      </a>
    );
  }

  const handleOpenProtected = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await fetchProtectedMediaBlobUrl(url);
      setPreviewData(result);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erro ao carregar comprovante.');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (previewData?.objectUrl) {
      URL.revokeObjectURL(previewData.objectUrl);
    }
    setPreviewData(null);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpenProtected}
        disabled={loading}
        className={className || defaultLinkClass}
      >
        {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <ExternalLink className="w-3 h-3" />}
        <span>{label || 'Abrir Comprovante'}</span>
      </button>

      {errorMsg && (
        <span className="block mt-1 text-[10px] font-semibold text-rose-500">{errorMsg}</span>
      )}

      {previewData && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="bg-[var(--bg-card)] rounded-[24px] shadow-2xl border border-[var(--border-hairline)] max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden transition-colors duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-cyan-500/20 text-white"
              style={{ background: 'var(--bg-anchor)' }}
            >
              <div className="flex items-center gap-2 text-sm font-bold">
                <FileText className="w-4 h-4 text-cyan-400" />
                <span>Comprovante Protegido</span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewData.objectUrl}
                  download={`comprovante.${previewData.mimeType.includes('pdf') ? 'pdf' : 'webp'}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold transition-all"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Baixar</span>
                </a>
                <button
                  type="button"
                  onClick={handleClose}
                  className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-[var(--bg-subtle)]">
              {previewData.mimeType.includes('pdf') ? (
                <iframe
                  src={previewData.objectUrl}
                  title="Comprovante PDF"
                  className="w-full h-[70vh] rounded-2xl border border-[var(--border-hairline)] bg-white"
                />
              ) : (
                <img
                  src={previewData.objectUrl}
                  alt="Comprovante financeiro"
                  className="max-w-full max-h-[72vh] object-contain rounded-2xl shadow-sm"
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
};
