import React from 'react';
import { motion } from 'motion/react';
import {
  LayoutDashboard,
  ClipboardList,
  Users,
  Package,
  CircleDollarSign,
  BarChart3,
  Settings,
  Truck,
  ChevronLeft,
  ChevronRight,
  Building2,
  Store,
} from 'lucide-react';
import { NavigationTab } from '../../types';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { PILL_SPRING } from '../../lib/motion';

interface SidebarProps {
  currentTab: NavigationTab;
  onNavigate: (tab: NavigationTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onNavigate,
  collapsed,
  onToggleCollapse,
}) => {
  const { metrics, customers, products } = useSales();
  const { profile } = useAuth();
  const { theme } = useTheme();

  // In Dark and Hybrid themes, the sidebar remains deep dark navy.
  // In Light theme, it adapts to crisp white with subtle hairline borders.
  const isDarkSidebar = theme === 'dark' || theme === 'hybrid';

  const navItems = [
    {
      id: 'dashboard' as NavigationTab,
      label: 'Dashboard',
      icon: LayoutDashboard,
      count: null as number | null,
      highlight: false,
    },
    {
      id: 'orders' as NavigationTab,
      label: 'Pedidos',
      icon: ClipboardList,
      count: metrics.ordersPendingSupplier > 0 ? metrics.ordersPendingSupplier : null,
      highlight: metrics.ordersPendingSupplier > 0,
    },
    {
      id: 'customers' as NavigationTab,
      label: 'Clientes',
      icon: Users,
      count: customers.length > 0 ? customers.length : null,
      highlight: false,
    },
    {
      id: 'products' as NavigationTab,
      label: 'Produtos',
      icon: Package,
      count: products.length > 0 ? products.length : null,
      highlight: false,
    },
    {
      id: 'suppliers' as NavigationTab,
      label: 'Fornecedores',
      icon: Building2,
      count: null,
      highlight: false,
    },
    {
      id: 'financial' as NavigationTab,
      label: 'Financeiro',
      icon: CircleDollarSign,
      count: null,
      highlight: false,
    },
    {
      id: 'reports' as NavigationTab,
      label: 'Relatórios',
      icon: BarChart3,
      count: null,
      highlight: false,
    },
    {
      id: 'storefront' as NavigationTab,
      label: 'Site de Vendas',
      icon: Store,
      count: null,
      highlight: false,
    },
    {
      id: 'settings' as NavigationTab,
      label: 'Configurações',
      icon: Settings,
      count: null,
      highlight: false,
    },
  ];

  return (
    <aside
      style={isDarkSidebar ? { background: 'var(--bg-anchor)' } : undefined}
      className={`hidden lg:flex flex-col m-3 rounded-[24px] border border-[var(--border-hairline)] sticky top-3 h-[calc(100dvh-1.5rem)] transition-all duration-300 relative select-none shrink-0 overflow-hidden print:hidden ${
        isDarkSidebar
          ? 'text-slate-200 border-white/[0.08]'
          : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
      } ${collapsed ? 'w-[76px]' : 'w-[244px]'}`}
    >
      {/* Brand Header */}
      <div
        className={`h-[68px] flex items-center justify-between px-4 border-b shrink-0 ${
          isDarkSidebar ? 'border-white/[0.07]' : 'border-[var(--border-hairline)]'
        }`}
      >
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]">
            <Truck className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <div className="flex flex-col truncate">
              <span
                className={`font-extrabold text-sm tracking-tight leading-tight ${
                  isDarkSidebar ? 'text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                Meu Controle
              </span>
              <span className="text-[10px] font-bold text-cyan-400 tracking-wider">
                De Vendas
              </span>
            </div>
          )}
        </div>

        {/* Collapse toggle */}
        <button
          type="button"
          data-plain="true"
          onClick={onToggleCollapse}
          className={`p-1.5 rounded-full border transition-colors cursor-pointer shrink-0 ${
            isDarkSidebar
              ? 'bg-white/[0.05] text-slate-300 hover:text-white hover:bg-white/[0.1] border-white/[0.08]'
              : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] border-[var(--border-hairline)]'
          }`}
          title={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
          aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto no-scrollbar">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-plain="true"
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-full font-medium text-xs lg:text-[13px] transition-colors text-left relative cursor-pointer ${
                collapsed ? 'justify-center px-0' : ''
              } ${
                isActive
                  ? isDarkSidebar
                    ? 'text-cyan-400 font-semibold'
                    : 'text-cyan-700 font-semibold'
                  : isDarkSidebar
                  ? 'text-slate-300/85 hover:text-white hover:bg-white/[0.05]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
              }`}
              title={collapsed ? item.label : undefined}
            >
              {isActive && (
                <motion.span
                  layoutId="sidebarActivePill"
                  transition={PILL_SPRING}
                  className={`absolute inset-0 rounded-full pointer-events-none ${
                    isDarkSidebar
                      ? 'bg-cyan-500/15 border border-cyan-400/25'
                      : 'bg-cyan-500/12 border border-cyan-500/30'
                  }`}
                />
              )}

              <Icon
                className={`w-4 h-4 shrink-0 relative z-10 transition-colors ${
                  isActive
                    ? isDarkSidebar
                      ? 'text-cyan-400'
                      : 'text-cyan-600'
                    : isDarkSidebar
                    ? 'text-slate-400'
                    : 'text-[var(--text-secondary)]'
                }`}
              />

              {!collapsed && (
                <span className="flex-1 truncate relative z-10 whitespace-nowrap">
                  {item.label}
                </span>
              )}

              {!collapsed && item.count !== null && (
                <span
                  className={`text-[11px] font-bold shrink-0 num-tabular relative z-10 ${
                    isActive
                      ? isDarkSidebar
                        ? 'text-cyan-300'
                        : 'text-cyan-700'
                      : item.highlight
                      ? 'text-amber-400'
                      : isDarkSidebar
                      ? 'text-slate-500'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {item.count}
                </span>
              )}

              {collapsed && item.highlight && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 absolute top-2 right-2.5 z-10" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer Profile Info */}
      <div
        className={`p-3 border-t shrink-0 ${
          isDarkSidebar
            ? 'border-white/[0.07] bg-black/15'
            : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]/60'
        }`}
      >
        {!collapsed ? (
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-full border flex items-center justify-center font-bold text-sm shrink-0 ${
                isDarkSidebar
                  ? 'bg-cyan-500/15 border-cyan-400/25 text-cyan-300'
                  : 'bg-cyan-500/10 border-cyan-500/25 text-cyan-700'
              }`}
            >
              {(profile?.displayName || 'V')[0].toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div
                className={`text-xs font-semibold truncate ${
                  isDarkSidebar ? 'text-white' : 'text-[var(--text-primary)]'
                }`}
              >
                {profile?.displayName || 'Vendedor Externo'}
              </div>
              <div
                className={`text-[11px] truncate ${
                  isDarkSidebar ? 'text-slate-400' : 'text-[var(--text-secondary)]'
                }`}
              >
                {profile?.salesRegion || 'Vendas em Campo'}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex justify-center">
            <div
              className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-bold ${
                isDarkSidebar
                  ? 'bg-cyan-500/15 border-cyan-400/25 text-cyan-300'
                  : 'bg-cyan-500/10 border-cyan-500/25 text-cyan-700'
              }`}
              title={profile?.displayName}
            >
              {(profile?.displayName || 'V')[0].toUpperCase()}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
