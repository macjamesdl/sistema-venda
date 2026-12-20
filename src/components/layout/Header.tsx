import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Search,
  PlusCircle,
  LogIn,
  LogOut,
  AlertTriangle,
  X,
  Moon,
  Contrast,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSales } from '../../context/SalesContext';
import { AppTheme, useTheme } from '../../context/ThemeContext';
import { NavigationTab } from '../../types';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { PILL_SPRING } from '../../lib/motion';

interface HeaderProps {
  currentTab: NavigationTab;
  onNavigate: (tab: NavigationTab) => void;
  onOpenNewOrder: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

const THEME_OPTIONS: { id: AppTheme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'hybrid', label: 'Hybrid', icon: Contrast },
  { id: 'light', label: 'Light', icon: Sun },
];

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onNavigate,
  onOpenNewOrder,
  searchQuery,
  onSearchChange,
}) => {
  const { user, profile, signInWithGoogle, signOutUser } = useAuth();
  const { pendingSyncCount } = useSales();
  const { theme, setTheme } = useTheme();
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const getPageTitle = (tab: NavigationTab) => {
    switch (tab) {
      case 'dashboard':
        return 'Painel de Controle';
      case 'orders':
        return 'Gestão de Pedidos';
      case 'customers':
        return 'Carteira de Clientes';
      case 'products':
        return 'Catálogo de Produtos';
      case 'suppliers':
        return 'Empresas Fornecedoras';
      case 'financial':
        return 'Financeiro & Comissões';
      case 'reports':
        return 'Relatórios de Vendas';
      case 'storefront':
        return 'Site de Vendas (Loja Online)';
      case 'settings':
        return 'Configurações do Sistema';
      default:
        return 'Meu Controle de Vendas';
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 bg-[var(--bg-canvas)]/85 backdrop-blur-md px-3 sm:px-4 lg:px-8 pt-3 pb-2.5 sm:py-3.5 transition-colors duration-300 print:hidden">
        <div className="flex items-center justify-between gap-2 sm:gap-3 max-w-7xl mx-auto">
          {/* Left Section: Page title & Mobile brand */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="lg:hidden flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center font-extrabold text-xs shadow-[0_4px_12px_-2px_rgba(6,182,212,0.5)]">
                MV
              </div>
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg lg:text-xl font-extrabold text-[var(--text-primary)] tracking-tight truncate">
                {getPageTitle(currentTab)}
              </h1>
            </div>
          </div>

          {/* Center: Pill Search input */}
          <div className="flex-1 max-w-sm xl:max-w-md hidden md:block">
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-editable-plain="true"
                placeholder="Buscar pedidos, clientes, produtos..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="w-full bg-[var(--bg-card)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] rounded-full pl-10 pr-9 py-2 border border-[var(--border-hairline)] focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/20 outline-none transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => onSearchChange('')}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-full cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right Section: Theme Switcher Pill, PWA Install, Pending Sync Alert, Quick Order CTA, User info */}
          <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-2.5 shrink-0">
            {/* Segmented Pill Theme Switcher: Dark | Hybrid | Light */}
            <div
              role="group"
              aria-label="Selecionar tema da interface"
              className="inline-flex items-center p-1 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] shrink-0"
            >
              {THEME_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const isSelected = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-plain="true"
                    onClick={() => setTheme(opt.id)}
                    aria-pressed={isSelected}
                    title={`Tema ${opt.label}`}
                    className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? theme === 'dark'
                          ? 'text-cyan-300'
                          : 'text-cyan-700'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="headerThemePill"
                        transition={PILL_SPRING}
                        className={`absolute inset-0 rounded-full pointer-events-none ${
                          theme === 'dark'
                            ? 'bg-cyan-500/18 border border-cyan-400/30'
                            : 'bg-cyan-500/12 border border-cyan-500/25'
                        }`}
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
                    <span className="hidden sm:inline relative z-10">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <PWAInstallButton variant="compact" />

            {pendingSyncCount > 0 && (
              <button
                type="button"
                data-plain="true"
                onClick={() => onNavigate('settings')}
                title="Há alterações salvas apenas neste aparelho aguardando envio para a nuvem. Toque para diagnosticar."
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-400/30 cursor-pointer shrink-0 num-tabular"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden md:inline">
                  {pendingSyncCount} {pendingSyncCount === 1 ? 'pendência local' : 'pendências locais'}
                </span>
                <span className="md:hidden">{pendingSyncCount} local</span>
              </button>
            )}

            {/* Quick Action: New Order (Desktop only — mobile has central + Novo button in MobileNav) */}
            <button
              type="button"
              data-plain="true"
              onClick={onOpenNewOrder}
              className="hidden lg:flex items-center gap-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs xl:text-sm font-bold px-4 py-2 rounded-full cursor-pointer whitespace-nowrap shrink-0 transition-all shadow-[0_8px_20px_-6px_rgba(6,182,212,0.45)]"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Novo Pedido</span>
            </button>

            {/* User Auth Info / Login */}
            {user ? (
              <div className="flex items-center gap-1 sm:gap-1.5 pl-1.5 sm:pl-2 border-l border-[var(--border-hairline)] ml-0.5">
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => onNavigate('settings')}
                  className="flex items-center gap-2 cursor-pointer p-1 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 justify-center rounded-full hover:bg-[var(--bg-card)] transition-colors"
                  title="Configurações da conta"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Vendedor'}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full border border-[var(--border-hairline)] object-cover"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan-500/25 to-blue-600/25 text-cyan-400 flex items-center justify-center text-xs font-bold border border-cyan-400/30">
                      {(user.displayName || profile?.displayName || 'V')[0].toUpperCase()}
                    </div>
                  )}
                  <span className="hidden xl:block text-xs font-semibold text-[var(--text-primary)] max-w-[130px] truncate pr-1">
                    {user.displayName || profile?.displayName}
                  </span>
                </button>
                {/* Logout button on desktop (with confirmation); on mobile it lives safely inside MobileNav > Mais */}
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => setConfirmLogoutOpen(true)}
                  title="Sair da conta"
                  aria-label="Sair da conta"
                  className="hidden lg:flex p-2 items-center justify-center bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-400/30 rounded-full cursor-pointer transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-plain="true"
                onClick={signInWithGoogle}
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] px-3 min-h-[40px] sm:min-h-0 py-2 rounded-full cursor-pointer transition-colors"
                title="Entrar com Conta Google para backup na nuvem"
              >
                <LogIn className="w-4 h-4 text-cyan-400 shrink-0" />
                <span className="hidden md:inline">Entrar com Google</span>
                <span className="md:hidden">Entrar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Safe Logout Confirmation Modal */}
      {confirmLogoutOpen && (
        <div
          className="fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
          onClick={() => setConfirmLogoutOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[24px] border border-[var(--border-hairline)] shadow-2xl max-w-sm w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-400/25 text-rose-400 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[var(--text-primary)]">Sair da conta?</h3>
                <p className="text-xs text-[var(--text-secondary)]">Você precisará entrar com o Google novamente.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-plain="true"
                onClick={() => setConfirmLogoutOpen(false)}
                className="py-2.5 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-sm font-bold cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={() => {
                  setConfirmLogoutOpen(false);
                  void signOutUser();
                }}
                className="py-2.5 px-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer transition-colors"
              >
                Sim, Sair
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
