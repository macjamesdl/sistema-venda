import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Download, Smartphone, Share, PlusSquare, X, WifiOff } from 'lucide-react';
import { usePWAInstall, useOnlineStatus } from '../../hooks/usePWAInstall';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'drawer';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS) {
    return null;
  }

  return (
    <>
      {variant === 'drawer' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-between p-3.5 rounded-[20px] bg-cyan-500/10 hover:bg-cyan-500/15 border border-cyan-500/25 text-[var(--text-primary)] text-left transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white shrink-0 shadow-sm">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">Instalar App no Celular</div>
              <div className="text-xs text-[var(--text-secondary)]">
                {isIOS
                  ? 'Adicionar à Tela de Início (iPhone/iPad)'
                  : 'Abrir em tela cheia como aplicativo'}
              </div>
            </div>
          </div>
          <Download className="w-4 h-4 text-cyan-500 shrink-0" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title="Instalar aplicativo na tela inicial"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-500 border border-cyan-500/25 transition-colors cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Instalar App</span>
          <span className="sm:hidden">App</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="w-full sm:max-w-sm rounded-t-[24px] sm:rounded-[24px] bg-[var(--bg-card)] p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl border border-[var(--border-hairline)] space-y-4 transition-colors duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center shadow-sm">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[var(--text-primary)]">Instalar no iPhone / iPad</h3>
                  <p className="text-xs text-[var(--text-muted)]">Acesso rápido em tela cheia</p>
                </div>
              </div>
              <button
                type="button"
                data-plain="true"
                onClick={() => setShowIOSGuide(false)}
                className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--bg-subtle)] cursor-pointer transition-colors"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-[var(--text-secondary)]">
              <div className="flex items-start gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="w-7 h-7 rounded-xl bg-cyan-500/15 text-cyan-500 flex items-center justify-center shrink-0 mt-0.5">
                  <Share className="w-4 h-4" />
                </div>
                <p className="leading-snug">
                  <strong className="text-[var(--text-primary)]">1.</strong> Toque no botão <strong className="text-[var(--text-primary)]">Compartilhar</strong> na barra inferior do Safari.
                </p>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="w-7 h-7 rounded-xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                  <PlusSquare className="w-4 h-4" />
                </div>
                <p className="leading-snug">
                  <strong className="text-[var(--text-primary)]">2.</strong> Role as opções e toque em <strong className="text-[var(--text-primary)]">Adicionar à Tela de Início</strong>, depois em <strong className="text-[var(--text-primary)]">Adicionar</strong>.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-sm font-bold shadow-sm transition-all cursor-pointer"
            >
              Entendi
            </button>
          </motion.div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-[max(5.25rem,calc(4.5rem+env(safe-area-inset-bottom)))] lg:bottom-4 left-3 right-3 sm:left-4 sm:right-auto z-50 flex items-center gap-2 rounded-full bg-amber-600/95 backdrop-blur-sm px-4 py-2 text-xs font-bold text-white shadow-lg border border-amber-500/40 print:hidden">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Sem internet — usando dados salvos neste aparelho.</span>
    </div>
  );
};
