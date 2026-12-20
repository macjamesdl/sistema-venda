import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { EASE_OUT_EXPO } from '../../lib/motion';

export interface ActionPopoverItem {
  id: string;
  label: string;
  description?: string;
  icon: React.ReactNode;
  onClick: (e: React.MouseEvent) => void;
  tone?: 'default' | 'accent' | 'danger';
  badge?: string;
  dividerBefore?: boolean;
  disabled?: boolean;
}

interface ActionPopoverProps {
  trigger: (props: {
    isOpen: boolean;
    onClick: (e: React.MouseEvent) => void;
    buttonRef: React.RefObject<HTMLButtonElement | null>;
  }) => React.ReactNode;
  items: ActionPopoverItem[];
  align?: 'left' | 'right';
  widthClassName?: string;
  headerLabel?: string;
}

interface MenuPosition {
  top: number;
  left: number;
  openUpward: boolean;
}

export const ActionPopover: React.FC<ActionPopoverProps> = ({
  trigger,
  items,
  align = 'right',
  widthClassName = 'w-56',
  headerLabel,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [pos, setPos] = useState<MenuPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const computePosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = menuRef.current?.offsetWidth || 228;
    const estimatedHeight =
      menuRef.current?.offsetHeight ||
      Math.min(360, items.length * 46 + (headerLabel ? 32 : 16));

    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const rawTop = openUpward
      ? Math.max(12, rect.top - estimatedHeight - 6)
      : Math.min(window.innerHeight - estimatedHeight - 12, rect.bottom + 6);

    const rawLeft = align === 'right' ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(
      12,
      Math.min(rawLeft, window.innerWidth - menuWidth - 12)
    );

    setPos({ top: rawTop, left: clampedLeft, openUpward });
  }, [align, headerLabel, items.length]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    computePosition();
    const raf = window.requestAnimationFrame(computePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen, computePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handleScrollOrResize = (event: Event) => {
      if (event.type === 'scroll' && event.target instanceof Node && menuRef.current?.contains(event.target)) {
        return;
      }
      setIsOpen(false);
    };

    document.addEventListener('mousedown', handlePointerDown, true);
    document.addEventListener('touchstart', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      document.removeEventListener('touchstart', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsOpen((prev) => !prev);
  };

  return (
    <>
      {trigger({ isOpen, onClick: handleToggle, buttonRef })}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isOpen && pos && (
              <motion.div
                ref={menuRef}
                role="menu"
                initial={{ opacity: 0, y: pos.openUpward ? 6 : -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: pos.openUpward ? 4 : -4, scale: 0.97 }}
                transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
                style={{
                  position: 'fixed',
                  top: pos.top,
                  left: pos.left,
                  zIndex: 120,
                  backgroundColor: 'var(--bg-card)',
                }}
                onClick={(e) => e.stopPropagation()}
                className={`${widthClassName} max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-[var(--border-strong)] shadow-[0_18px_48px_-12px_rgba(2,6,23,0.48)] backdrop-blur-xl p-1.5 ring-1 ring-cyan-500/10`}
              >
                {headerLabel && (
                  <div className="px-2.5 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {headerLabel}
                  </div>
                )}
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const toneClasses =
                      item.tone === 'danger'
                        ? 'text-rose-500 dark:text-rose-400 hover:bg-rose-500/10'
                        : item.tone === 'accent'
                        ? 'text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)]';

                    return (
                      <React.Fragment key={item.id}>
                        {item.dividerBefore && (
                          <div className="my-1 border-t border-[var(--border-hairline)]" />
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          data-plain="true"
                          disabled={item.disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsOpen(false);
                            item.onClick(e);
                          }}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${toneClasses}`}
                        >
                          <span className="shrink-0 opacity-90">{item.icon}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate leading-tight">{item.label}</span>
                            {item.description && (
                              <span className="block text-[10px] font-normal text-[var(--text-secondary)] truncate mt-0.5">
                                {item.description}
                              </span>
                            )}
                          </span>
                          {item.badge && (
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] num-tabular shrink-0">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
