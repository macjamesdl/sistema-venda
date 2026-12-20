import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  Plus,
  Menu,
  Package,
  CircleDollarSign,
  BarChart3,
  Settings,
  X,
  Truck,
  Building2,
  ChevronRight,
  Store,
  LogOut,
  Moon,
  Contrast,
  Sun,
} from 'lucide-react';
import { NavigationTab } from '../../types';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { AppTheme, useTheme } from '../../context/ThemeContext';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface MobileNavProps {
  currentTab: NavigationTab;
  onNavigate: (tab: NavigationTab) => void;
  onOpenNewOrder: () => void;
}

const MOBILE_THEMES: { id: AppTheme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'hybrid', label: 'Hybrid', icon: Contrast },
  { id: 'light', label: 'Light', icon: Sun },
];

export const MobileNav: React.FC<MobileNavProps> = ({
  currentTab,
  onNavigate,
  onOpenNewOrder,
}) => {
  const { metrics, orders, products, suppliers } = useSales();
  const { user, profile, signOutUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);

  const rawSup = suppliers[0]?.name || profile?.supplierName || '';
  const defaultSupplier = !rawSup || /global\s*imports/i.test(rawSup) ? 'Importador' : rawSup;

  const isDark = theme === 'dark';
  const activeTabColor = isDark ? 'text-cyan-400 font-bold' : 'text-cyan-600 font-bold';
  const inactiveTabColor = 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]';

  const hasFinancialPending = useMemo(() => {
    return orders.some(
      (o) =>
        o.status !== 'cancelado' &&
        ((o.commissionPending ?? 0) > 0.01 ||
          (o.clientPaymentStatus && o.clientPaymentStatus !== 'pago_ao_fornecedor'))
    );
  }, [orders]);

  const handleSelectTab = (tab: NavigationTab) => {
    onNavigate(tab);
    setDrawerOpen(false);
  };

  const moreItems = [
    {
      id: 'products' as NavigationTab,
      label: 'Catálogo de Produtos',
      description: `${products.length} itens cadastrados`,
      icon: Package,
      hasBadge: false,
    },
    {
      id: 'suppliers' as NavigationTab,
      label: 'Empresas Fornecedoras',
      description: `${suppliers.length} fornecedores (${defaultSupplier})`,
      icon: Building2,
      hasBadge: false,
    },
    {
      id: 'financial' as NavigationTab,
      label: 'Financeiro & Comissões',
      description: 'Extrato, comissões e valores a conferir',
      icon: CircleDollarSign,
      hasBadge: hasFinancialPending,
    },
    {
      id: 'reports' as NavigationTab,
      label: 'Relatórios de Vendas',
      description: 'Estatísticas e curva de vendas',
      icon: BarChart3,
      hasBadge: false,
    },
    {
      id: 'storefront' as NavigationTab,
      label: 'Site de Vendas (Loja)',
      description: 'Vitrine para clientes tirarem pedidos',
      icon: Store,
      hasBadge: false,
    },
    {
      id: 'settings' as NavigationTab,
      label: 'Configurações',
      description: 'Perfil e representação comercial',
      icon: Settings,
      hasBadge: false,
    },
  ];

  return (
    <>
      {/* Mobile Drawer Backdrop & Sheet */}
      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex flex-col justify-end transition-opacity animate-in fade-in print:hidden"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-t-[26px] max-h-[88dvh] overflow-y-auto overscroll-contain p-4 sm:p-5 pb-[max(2rem,env(safe-area-inset-bottom))] border-t border-[var(--border-hairline)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-[var(--border-strong)] rounded-full mx-auto mb-3" />

            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center font-bold">
                  <Truck className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-[var(--text-primary)] text-base">Mais Módulos</h3>
                  <p className="text-xs text-[var(--text-secondary)]">Recursos do Meu Controle de Vendas</p>
                </div>
              </div>
              <button
                type="button"
                data-plain="true"
                onClick={() => setDrawerOpen(false)}
                className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-full hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Theme Picker */}
            <div className="mt-4 grid grid-cols-3 gap-1.5 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
              {MOBILE_THEMES.map((opt) => {
                const Icon = opt.icon;
                const active = theme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-plain="true"
                    onClick={() => setTheme(opt.id)}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? isDark
                          ? 'bg-cyan-500/18 text-cyan-300 border border-cyan-400/30'
                          : 'bg-cyan-500/12 text-cyan-700 border border-cyan-500/25'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Fornecedor Quick Badge */}
            <div className="mt-3 p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center gap-3">
              <div className="p-2 bg-cyan-500/15 text-cyan-400 rounded-xl shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold text-[var(--text-secondary)]">Fornecedor Vinculado</div>
                <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  {defaultSupplier}
                </div>
              </div>
            </div>

            {/* Menu Items */}
            <div className="mt-4 space-y-2">
              {moreItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-plain="true"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center justify-between p-3.5 rounded-2xl text-left transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-cyan-500/12 border-cyan-400/30 text-[var(--text-primary)] font-semibold'
                        : 'bg-[var(--bg-subtle)]/50 hover:bg-[var(--bg-card-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`relative p-2.5 rounded-xl border shrink-0 ${
                          isActive
                            ? 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white border-cyan-400/30'
                            : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                        }`}
                      >
                        <Icon className="w-5 h-5" />
                        {item.hasBadge && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border-2 border-[var(--bg-card)]" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold flex items-center gap-1.5">
                          <span className="truncate">{item.label}</span>
                          {item.hasBadge && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-400/25 shrink-0">
                              Pendências
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate">{item.description}</div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  </button>
                );
              })}

              {/* PWA Install CTA inside mobile drawer */}
              <PWAInstallButton variant="drawer" />

              {/* Safe Logout Action inside mobile drawer */}
              {user && (
                <div className="pt-2 border-t border-[var(--border-hairline)]">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => {
                      setDrawerOpen(false);
                      setConfirmLogoutOpen(true);
                    }}
                    className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-400/25 text-rose-400 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-400/25 shrink-0">
                        <LogOut className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold">Sair da Conta</div>
                        <div className="text-xs opacity-80 truncate max-w-[200px]">
                          {user.email || user.displayName || 'Encerrar sessão neste aparelho'}
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 opacity-70 shrink-0" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Safe Logout Confirmation Modal */}
      {confirmLogoutOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 print:hidden"
          onClick={() => setConfirmLogoutOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-t-[26px] sm:rounded-[26px] border border-[var(--border-hairline)] w-full sm:max-w-sm p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-500/15 border border-rose-400/25 text-rose-400 flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[var(--text-primary)]">Deseja sair da conta?</h3>
                <p className="text-xs text-[var(--text-secondary)]">Para entrar novamente, use sua conta Google.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-plain="true"
                onClick={() => setConfirmLogoutOpen(false)}
                className="py-3 px-3 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-sm font-bold cursor-pointer"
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
                className="py-3 px-3 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold cursor-pointer"
              >
                Sim, Sair
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bg-card)]/95 backdrop-blur-lg border-t border-[var(--border-hairline)] px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] transition-colors duration-300 print:hidden">
        <div className="grid grid-cols-5 items-center justify-items-center max-w-md mx-auto">
          {/* 1. Dashboard */}
          <button
            type="button"
            data-plain="true"
            onClick={() => onNavigate('dashboard')}
            className={`w-full min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl transition-colors cursor-pointer ${
              currentTab === 'dashboard' ? activeTabColor : inactiveTabColor
            }`}
          >
            <LayoutDashboard className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-tight">Início</span>
          </button>

          {/* 2. Pedidos */}
          <button
            type="button"
            data-plain="true"
            onClick={() => onNavigate('orders')}
            className={`w-full min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl transition-colors relative cursor-pointer ${
              currentTab === 'orders' ? activeTabColor : inactiveTabColor
            }`}
          >
            <div className="relative">
              <ClipboardList className="w-5 h-5 mb-0.5" />
              {metrics.ordersPendingSupplier > 0 && (
                <span className="absolute -top-1 -right-2 bg-amber-500 text-slate-950 text-[9px] font-extrabold w-4 h-4 rounded-full flex items-center justify-center num-tabular">
                  {metrics.ordersPendingSupplier}
                </span>
              )}
            </div>
            <span className="text-[10px] tracking-tight">Pedidos</span>
          </button>

          {/* 3. CENTER ACTION: Novo Pedido */}
          <div className="flex flex-col items-center justify-center -mt-5">
            <button
              type="button"
              data-plain="true"
              onClick={onOpenNewOrder}
              className="w-13 h-13 rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white flex items-center justify-center cursor-pointer border-2 border-[var(--bg-canvas)] shadow-[0_8px_20px_-4px_rgba(6,182,212,0.55)] transition-all"
              title="Criar Novo Pedido de Venda"
              aria-label="Criar Novo Pedido de Venda"
            >
              <Plus className="w-6 h-6 stroke-[2.5]" />
            </button>
            <span className={`text-[10px] font-bold mt-0.5 ${isDark ? 'text-cyan-400' : 'text-cyan-600'}`}>
              Novo
            </span>
          </div>

          {/* 4. Clientes */}
          <button
            type="button"
            data-plain="true"
            onClick={() => onNavigate('customers')}
            className={`w-full min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl transition-colors cursor-pointer ${
              currentTab === 'customers' ? activeTabColor : inactiveTabColor
            }`}
          >
            <Users className="w-5 h-5 mb-0.5" />
            <span className="text-[10px] tracking-tight">Clientes</span>
          </button>

          {/* 5. Mais */}
          <button
            type="button"
            data-plain="true"
            onClick={() => setDrawerOpen(true)}
            className={`w-full min-h-[44px] flex flex-col items-center justify-center py-1 px-1.5 rounded-xl transition-colors cursor-pointer ${
              ['products', 'suppliers', 'financial', 'reports', 'storefront', 'settings'].includes(currentTab)
                ? activeTabColor
                : inactiveTabColor
            }`}
          >
            <div className="relative">
              <Menu className="w-5 h-5 mb-0.5" />
              {hasFinancialPending && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-amber-400 border border-[var(--bg-card)]" />
              )}
            </div>
            <span className="text-[10px] tracking-tight">Mais</span>
          </button>
        </div>
      </nav>
    </>
  );
};
