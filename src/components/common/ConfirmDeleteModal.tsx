import React from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { EASE_OUT_EXPO } from '../../lib/motion';

interface ConfirmDeleteModalProps {
  isOpen: boolean;
  title: string;
  itemName?: string;
  itemDetails?: string;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
  isDeleting?: boolean;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  isOpen,
  title,
  itemName,
  itemDetails,
  onConfirm,
  onCancel,
  isDeleting = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
        className="bg-[var(--bg-card)] rounded-[24px] max-w-md w-full p-5 sm:p-6 shadow-2xl border border-[var(--border-hairline)] space-y-4 transition-colors duration-300"
      >
        <div className="flex items-start justify-between">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <button
            data-plain="true"
            onClick={onCancel}
            disabled={isDeleting}
            className="p-2 sm:p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">{title}</h3>
          {itemName && (
            <div className="mt-2.5 p-3 bg-[var(--bg-subtle)] rounded-2xl border border-[var(--border-hairline)]">
              <span className="text-xs font-bold text-[var(--text-primary)] block truncate">
                {itemName}
              </span>
              {itemDetails && (
                <span className="text-[11px] text-[var(--text-muted)] block truncate mt-0.5">
                  {itemDetails}
                </span>
              )}
            </div>
          )}
          <p className="text-xs text-[var(--text-secondary)] mt-2.5 leading-relaxed">
            Esta ação é definitiva e removerá o registro do banco de dados. Deseja continuar?
          </p>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-full text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <Trash2 className="w-4 h-4" />
            <span>{isDeleting ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
};
