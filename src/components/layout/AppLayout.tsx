import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AlertTriangle, X, ShieldAlert, LogOut, Loader2 } from 'lucide-react';
import { NavigationTab, Order, Customer, Product, FinancialEntry } from '../../types';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import { BOOTSTRAP_ADMIN_EMAIL } from '../../lib/workspace';
import {
  isFirestoreWritesPausedForQuota,
  subscribeFirestoreQuotaState,
} from '../../lib/firebase';
import { OfflineIndicator } from '../pwa/PWAInstallButton';
import {
  clearPendingSharedReceipt,
  readPendingSharedReceipt,
} from '../../lib/whatsappBridge';

const DashboardView = lazy(() =>
  import('../../pages/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const OrdersView = lazy(() =>
  import('../../pages/OrdersView').then((m) => ({ default: m.OrdersView }))
);
const CustomersView = lazy(() =>
  import('../../pages/CustomersView').then((m) => ({ default: m.CustomersView }))
);
const ProductsView = lazy(() =>
  import('../../pages/ProductsView').then((m) => ({ default: m.ProductsView }))
);
const SuppliersView = lazy(() =>
  import('../../pages/SuppliersView').then((m) => ({ default: m.SuppliersView }))
);
const FinancialView = lazy(() =>
  import('../../pages/FinancialView').then((m) => ({ default: m.FinancialView }))
);
const ReportsView = lazy(() =>
  import('../../pages/ReportsView').then((m) => ({ default: m.ReportsView }))
);
const AdminStorefrontView = lazy(() =>
  import('../../pages/AdminStorefrontView').then((m) => ({ default: m.AdminStorefrontView }))
);
const SettingsView = lazy(() =>
  import('../../pages/SettingsView').then((m) => ({ default: m.SettingsView }))
);

const NewOrderModal = lazy(() =>
  import('../orders/NewOrderModal').then((m) => ({ default: m.NewOrderModal }))
);
const OrderDetailsModal = lazy(() =>
  import('../orders/OrderDetailsModal').then((m) => ({ default: m.OrderDetailsModal }))
);
const CustomerModal = lazy(() =>
  import('../customers/CustomerModal').then((m) => ({ default: m.CustomerModal }))
);
const ProductModal = lazy(() =>
  import('../products/ProductModal').then((m) => ({ default: m.ProductModal }))
);
const FinancialModal = lazy(() =>
  import('../financial/FinancialModal').then((m) => ({ default: m.FinancialModal }))
);
const WhatsAppReceiptShareModal = lazy(() =>
  import('../financial/WhatsAppReceiptShareModal').then((m) => ({
    default: m.WhatsAppReceiptShareModal,
  }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="flex items-center justify-center py-20">
    <div className="flex items-center gap-2.5 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-[22px] px-4 py-3">
      <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
      <span className="text-xs font-semibold text-[var(--text-secondary)]">Carregando tela...</span>
    </div>
  </div>
);

export const AppLayout: React.FC = () => {
  const [currentTab, setCurrentTab] = useState<NavigationTab>('dashboard');
  const [financialInitialClientFilter, setFinancialInitialClientFilter] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isQuotaPaused, setIsQuotaPaused] = useState(() => isFirestoreWritesPausedForQuota());
  const [dismissedQuotaBanner, setDismissedQuotaBanner] = useState(false);

  const { user, accessStatus, signOutUser } = useAuth();
  const { orders } = useSales();

  useEffect(() => {
    return subscribeFirestoreQuotaState((paused) => {
      setIsQuotaPaused(paused);
      if (paused) setDismissedQuotaBanner(false);
    });
  }, []);

  // Modals state
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string | undefined>(undefined);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const liveSelectedOrder = selectedOrder
    ? orders.find((o) => o.id === selectedOrder.id) || selectedOrder
    : null;

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [financialModalOpen, setFinancialModalOpen] = useState(false);
  const [editingFinancial, setEditingFinancial] = useState<FinancialEntry | null>(null);

  // WhatsApp Shared Receipt Quick Settlement state
  const [whatsAppReceiptOpen, setWhatsAppReceiptOpen] = useState(false);
  const [sharedReceiptFile, setSharedReceiptFile] = useState<File | null>(null);
  const [sharedReceiptText, setSharedReceiptText] = useState('');
  const [sharedReceiptNotice, setSharedReceiptNotice] = useState('');

  useEffect(() => {
    if (!user || accessStatus !== 'authorized') return;
    let cancelled = false;

    const consumeIncomingSharedReceipt = async () => {
      const params = new URLSearchParams(window.location.search);
      const sharedFlag = params.get('shared_receipt');

      const pending = await readPendingSharedReceipt();
      if (cancelled) return;

      if (pending && (pending.file || pending.text || pending.title)) {
        await clearPendingSharedReceipt();
        if (cancelled) return;
        setSharedReceiptFile(pending.file);
        setSharedReceiptText([pending.title, pending.text].filter(Boolean).join(' ').trim());
        setSharedReceiptNotice('');
        setWhatsAppReceiptOpen(true);
      } else if (sharedFlag === 'sw_fallback' || sharedFlag === 'error') {
        setSharedReceiptFile(null);
        setSharedReceiptText('');
        setSharedReceiptNotice(
          'O compartilhamento chegou antes do app ativar o modo offline. Selecione o comprovante abaixo para dar baixa agora.'
        );
        setWhatsAppReceiptOpen(true);
      }

      if (sharedFlag) {
        params.delete('shared_receipt');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    };

    void consumeIncomingSharedReceipt();
    return () => {
      cancelled = true;
    };
  }, [user, accessStatus]);

  const handleOpenWhatsAppReceiptManual = () => {
    setSharedReceiptFile(null);
    setSharedReceiptText('');
    setSharedReceiptNotice('');
    setWhatsAppReceiptOpen(true);
  };

  const handleOpenCustomerModal = (customer?: Customer) => {
    setEditingCustomer(customer || null);
    setCustomerModalOpen(true);
  };

  const handleOpenProductModal = (product?: Product) => {
    setEditingProduct(product || null);
    setProductModalOpen(true);
  };

  const handleOpenFinancialModal = (entry?: FinancialEntry) => {
    setEditingFinancial(entry || null);
    setFinancialModalOpen(true);
  };

  const handleNewOrderForCustomer = (customer: Customer) => {
    setPreselectedCustomerId(customer.id);
    setIsNewOrderOpen(true);
  };

  const handleNavigate = (tab: NavigationTab) => {
    setCurrentTab(tab);
    setSearchQuery('');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const renderActiveView = () => {
    switch (currentTab) {
      case 'dashboard':
        return (
          <DashboardView
            onNavigate={handleNavigate}
            onOpenClientDebts={() => {
              setFinancialInitialClientFilter('clientes_em_debito');
              handleNavigate('financial');
            }}
            onOpenWhatsAppReceipt={handleOpenWhatsAppReceiptManual}
            onOpenNewOrder={() => {
              setPreselectedCustomerId(undefined);
              setIsNewOrderOpen(true);
            }}
            onOpenCustomerModal={() => handleOpenCustomerModal()}
            onOpenProductModal={() => handleOpenProductModal()}
            onSelectOrder={(order) => setSelectedOrder(order)}
          />
        );
      case 'orders':
        return (
          <OrdersView
            onOpenNewOrder={() => {
              setPreselectedCustomerId(undefined);
              setIsNewOrderOpen(true);
            }}
            onSelectOrder={(order) => setSelectedOrder(order)}
            searchQuery={searchQuery}
          />
        );
      case 'customers':
        return (
          <CustomersView
            onOpenCustomerModal={handleOpenCustomerModal}
            onNewOrderForCustomer={handleNewOrderForCustomer}
            searchQuery={searchQuery}
          />
        );
      case 'products':
        return (
          <ProductsView
            onOpenProductModal={handleOpenProductModal}
            searchQuery={searchQuery}
          />
        );
      case 'suppliers':
        return (
          <SuppliersView
            searchQuery={searchQuery}
          />
        );
      case 'financial':
        return (
          <FinancialView
            onOpenFinancialModal={handleOpenFinancialModal}
            initialClientPaymentFilter={financialInitialClientFilter}
            onConsumeInitialFilter={() => setFinancialInitialClientFilter(null)}
            onOpenWhatsAppReceipt={handleOpenWhatsAppReceiptManual}
          />
        );
      case 'reports':
        return <ReportsView />;
      case 'storefront':
        return <AdminStorefrontView />;
      case 'settings':
        return <SettingsView onOpenWhatsAppReceipt={handleOpenWhatsAppReceiptManual} />;
      default:
        return null;
    }
  };

  if (user && accessStatus === 'loading') {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-300 flex items-center justify-center p-4">
        <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-8 max-w-sm w-full text-center space-y-3">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto" />
          <h2 className="text-base font-extrabold text-[var(--text-primary)]">Verificando acesso da equipe...</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Validando permissões da conta <span className="font-semibold text-[var(--text-primary)]">{user.email}</span> no espaço compartilhado.
          </p>
        </div>
      </div>
    );
  }

  if (!user || accessStatus !== 'authorized') {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-300 flex items-center justify-center p-4">
        <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-6 sm:p-8 max-w-md w-full space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-400/25 text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-[var(--text-primary)]">Acesso Restrito à Equipe</h2>
              <p className="text-xs text-[var(--text-secondary)]">Conta conectada ainda não autorizada</p>
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2 text-xs text-[var(--text-secondary)]">
            <p>
              Você entrou com o e-mail:{' '}
              <span className="font-bold text-[var(--text-primary)] break-all">{user?.email || 'Sem e-mail'}</span>
            </p>
            <p className="leading-relaxed">
              Para visualizar e editar os dados sincronizados da empresa, peça ao administrador (
              <span className="font-semibold text-[var(--text-primary)]">{BOOTSTRAP_ADMIN_EMAIL}</span>) para adicionar seu e-mail Google em{' '}
              <span className="font-semibold text-[var(--text-primary)]">Configurações &gt; Equipe &amp; Acesso Compartilhado</span>.
            </p>
          </div>

          <button
            type="button"
            data-plain="true"
            onClick={() => void signOutUser()}
            className="w-full py-2.5 px-4 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair / Entrar com outra Conta Google</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] transition-colors duration-300 flex flex-col lg:flex-row antialiased selection:bg-cyan-500 selection:text-white print:block print:min-h-0 print:h-auto print:bg-white print:text-slate-900 print:overflow-visible">
      {/* Desktop Sidebar */}
      <Sidebar
        currentTab={currentTab}
        onNavigate={handleNavigate}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen print:block print:min-h-0 print:h-auto print:overflow-visible">
        {/* Sticky Header */}
        <Header
          currentTab={currentTab}
          onNavigate={handleNavigate}
          onOpenNewOrder={() => {
            setPreselectedCustomerId(undefined);
            setIsNewOrderOpen(true);
          }}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Dynamic Page View Body */}
        <main className="flex-1 p-3 sm:p-4 lg:p-8 pb-[max(6.25rem,calc(5.25rem+env(safe-area-inset-bottom)))] lg:pb-10 overflow-y-auto print:block print:overflow-visible print:p-0 print:m-0 print:pb-0">
          {isQuotaPaused && !dismissedQuotaBanner && (
            <div className="mb-4 rounded-2xl bg-amber-500/12 border border-amber-500/30 px-3.5 sm:px-4 py-3 text-[11px] sm:text-xs text-[var(--text-primary)] flex items-start justify-between gap-2.5 sm:gap-3 print:hidden">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    Cota diária gratuita de gravações na nuvem (Firestore) atingida hoje — Modo Local Seguro ativo
                  </p>
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    Suas edições de pedidos, notas em PDF e cadastros continuam sendo salvos normalmente neste navegador. A cota gratuita reinicia amanhã (
                    <a
                      href="https://firebase.google.com/pricing#cloud-firestore"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-semibold text-amber-500 hover:text-amber-400"
                    >
                      detalhes no plano Spark / Enterprise
                    </a>
                    ).
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-plain="true"
                onClick={() => setDismissedQuotaBanner(true)}
                className="p-1 text-amber-500 hover:text-[var(--text-primary)] rounded-full hover:bg-amber-500/15 cursor-pointer shrink-0 transition-colors"
                title="Fechar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <Suspense fallback={<ViewLoadingFallback />}>
            {renderActiveView()}
          </Suspense>
        </main>
      </div>

      {/* Offline Connectivity Banner */}
      <OfflineIndicator />

      {/* Mobile Bottom Navigation */}
      <MobileNav
        currentTab={currentTab}
        onNavigate={handleNavigate}
        onOpenNewOrder={() => {
          setPreselectedCustomerId(undefined);
          setIsNewOrderOpen(true);
        }}
      />

      {/* Application Dialogs & Modals (carregados sob demanda apenas quando abertos) */}
      {isNewOrderOpen && (
        <Suspense fallback={null}>
          <NewOrderModal
            isOpen={isNewOrderOpen}
            preselectedCustomerId={preselectedCustomerId}
            onClose={() => {
              setIsNewOrderOpen(false);
              setPreselectedCustomerId(undefined);
            }}
            onOpenCustomerModal={() => {
              setCustomerModalOpen(true);
            }}
            onOrderCreated={() => {
              setCurrentTab('orders');
            }}
          />
        </Suspense>
      )}

      {liveSelectedOrder && (
        <Suspense fallback={null}>
          <OrderDetailsModal
            isOpen={!!liveSelectedOrder}
            order={liveSelectedOrder}
            onClose={() => setSelectedOrder(null)}
          />
        </Suspense>
      )}

      {customerModalOpen && (
        <Suspense fallback={null}>
          <CustomerModal
            isOpen={customerModalOpen}
            customer={editingCustomer}
            onClose={() => {
              setCustomerModalOpen(false);
              setEditingCustomer(null);
            }}
            onSuccess={(newCustomerId) => {
              setCustomerModalOpen(false);
              setEditingCustomer(null);
              setPreselectedCustomerId(newCustomerId);
              setIsNewOrderOpen(true);
            }}
          />
        </Suspense>
      )}

      {productModalOpen && (
        <Suspense fallback={null}>
          <ProductModal
            isOpen={productModalOpen}
            product={editingProduct}
            onClose={() => {
              setProductModalOpen(false);
              setEditingProduct(null);
            }}
          />
        </Suspense>
      )}

      {financialModalOpen && (
        <Suspense fallback={null}>
          <FinancialModal
            isOpen={financialModalOpen}
            entry={editingFinancial}
            onClose={() => {
              setFinancialModalOpen(false);
              setEditingFinancial(null);
            }}
          />
        </Suspense>
      )}

      {whatsAppReceiptOpen && (
        <Suspense fallback={null}>
          <WhatsAppReceiptShareModal
            isOpen={whatsAppReceiptOpen}
            initialFile={sharedReceiptFile}
            initialShareText={sharedReceiptText}
            shareNotice={sharedReceiptNotice}
            onClose={() => {
              setWhatsAppReceiptOpen(false);
              setSharedReceiptFile(null);
              setSharedReceiptText('');
              setSharedReceiptNotice('');
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
