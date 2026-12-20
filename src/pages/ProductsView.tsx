import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Package,
  Search,
  PlusCircle,
  Upload,
  Edit2,
  Trash2,
  Power,
  CheckCircle2,
  Building2,
  TrendingUp,
  ZoomIn,
  X,
} from 'lucide-react';
import { useSales } from '../context/SalesContext';
import { Product } from '../types';
import { formatCurrency, formatPercentage } from '../lib/formatters';
import { getCatalogTierPriceInProductUnit } from '../lib/orderCalculations';
import {
  EASE_OUT_EXPO,
  PILL_SPRING,
  bentoContainerVariants,
  bentoItemVariants,
} from '../lib/motion';
import { ConfirmDeleteModal } from '../components/common/ConfirmDeleteModal';
import { DataImportModal } from '../components/common/DataImportModal';
import { ProductDetailsModal } from '../components/products/ProductDetailsModal';

interface ProductsViewProps {
  onOpenProductModal: (product?: Product) => void;
  searchQuery: string;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  onOpenProductModal,
  searchQuery,
}) => {
  const { products, suppliers, deleteProduct, toggleProductStatus } = useSales();
  const [localSearch, setLocalSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSupplier, setSelectedSupplier] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');

  // Modal states
  const [detailsProduct, setDetailsProduct] = useState<Product | null>(null);
  const [zoomPhotoProduct, setZoomPhotoProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const activeSearch = searchQuery || localSearch;

  const categories = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
  const knownSupplierIds = new Set(suppliers.map((s) => s.id));

  const filteredProducts = products.filter((prod) => {
    const q = activeSearch.toLowerCase().trim();
    const matchesSearch =
      !q ||
      prod.name.toLowerCase().includes(q) ||
      prod.code.toLowerCase().includes(q) ||
      prod.category.toLowerCase().includes(q) ||
      (prod.supplierName && prod.supplierName.toLowerCase().includes(q));

    const matchesCategory = selectedCategory === 'all' || prod.category === selectedCategory;
    const matchesStatus = selectedStatus === 'all' || prod.status === selectedStatus;
    const matchesSupplier = (() => {
      if (selectedSupplier === 'all') return true;
      const targetSup = suppliers.find((s) => s.id === selectedSupplier);
      if (!targetSup) return true;
      if (prod.supplierId && knownSupplierIds.has(prod.supplierId)) {
        return prod.supplierId === targetSup.id;
      }
      return (prod.supplierName || '').trim().toLowerCase() === targetSup.name.trim().toLowerCase();
    })();

    return matchesSearch && matchesCategory && matchesStatus && matchesSupplier;
  });

  const kpiStats = useMemo(() => {
    const activeList = products.filter((p) => p.status === 'active');
    const withMargin = activeList.filter((p) => typeof p.profitMargin === 'number' && p.profitMargin > 0);
    const avgMargin =
      withMargin.length > 0
        ? withMargin.reduce((acc, p) => acc + (p.profitMargin || 0), 0) / withMargin.length
        : 0;
    return {
      total: products.length,
      active: activeList.length,
      inactive: products.length - activeList.length,
      avgMargin,
      categoriesCount: categories.length,
    };
  }, [products, categories.length]);

  const confirmDelete = async () => {
    if (!deletingProduct) return;
    await deleteProduct(deletingProduct.id);
    setDeletingProduct(null);
    setSuccessBanner(`Produto "${deletingProduct.name}" excluído com sucesso.`);
    setTimeout(() => setSuccessBanner(null), 3000);
  };

  const statusTabs = [
    { id: 'all', label: `Todos (${kpiStats.total})` },
    { id: 'active', label: `Ativos (${kpiStats.active})` },
    { id: 'inactive', label: `Inativos (${kpiStats.inactive})` },
  ];

  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 max-w-7xl mx-auto pb-12 text-[var(--text-primary)] transition-colors duration-300"
    >
      {/* Success Toast */}
      {successBanner && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
          className="p-3.5 bg-cyan-500/10 border border-cyan-500/25 text-[var(--text-primary)] text-xs rounded-[18px] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-cyan-500 shrink-0" />
          <span className="font-semibold">{successBanner}</span>
        </motion.div>
      )}

      {/* Header */}
      <motion.div
        variants={bentoItemVariants}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            Catálogo de Produtos & Tabela de Preços
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Itens representados, custos de fábrica, lucro unitário e margem percentual
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className="px-4 py-2.5 bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] font-semibold text-xs lg:text-sm rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            title="Importar catálogo por planilha CSV ou JSON"
          >
            <Upload className="w-4 h-4 text-cyan-500 shrink-0" />
            <span className="hidden sm:inline">Importar Catálogo</span>
            <span className="sm:hidden">Importar</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenProductModal()}
            className="px-4 sm:px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs lg:text-sm rounded-full shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Cadastrar Produto</span>
          </button>
        </div>
      </motion.div>

      {/* Bento Mini-KPIs */}
      <motion.div
        variants={bentoItemVariants}
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex items-center justify-between transition-colors duration-300">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Catálogo Total
            </span>
            <div className="text-2xl font-bold text-[var(--text-primary)] num-tabular mt-1">
              {kpiStats.total}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 num-tabular">
              {kpiStats.categoriesCount} {kpiStats.categoriesCount === 1 ? 'categoria' : 'categorias'}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex items-center justify-between transition-colors duration-300">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Itens Ativos
            </span>
            <div className="text-2xl font-bold text-[var(--text-primary)] num-tabular mt-1">
              {kpiStats.active}
            </div>
            <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 num-tabular">
              {kpiStats.inactive} pausado(s) no catálogo
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-blue-500/12 border border-blue-500/20 text-blue-500 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        {/* Anchor Card */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="rounded-[22px] border border-cyan-400/20 p-4 sm:p-5 flex items-center justify-between text-white shadow-lg shadow-slate-950/15"
        >
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300/85">
              Margem Média Lojista
            </span>
            <div className="text-2xl font-bold text-white num-tabular mt-1">
              {formatPercentage(kpiStats.avgMargin)}
            </div>
            <p className="text-[11px] text-slate-300/80 mt-0.5">
              Sobre produtos ativos com custo definido
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>
      </motion.div>

      {/* Filters and Search Bar */}
      <motion.div
        variants={bentoItemVariants}
        className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3.5 sm:p-4 space-y-3 transition-colors duration-300"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Animated Status Pills */}
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] overflow-x-auto no-scrollbar max-w-full">
            {statusTabs.map((tab) => {
              const active = selectedStatus === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedStatus(tab.id)}
                  className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="products-status-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-sm shadow-cyan-500/25"
                    />
                  )}
                  <span className="relative z-10 num-tabular">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-auto md:min-w-[290px]">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Pesquisar por nome, SKU, categoria..."
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              className="bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full pl-9 pr-9 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none transition-colors duration-300"
            />
            {localSearch && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setLocalSearch('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Categories Filter Pills */}
        {categories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5 border-t border-[var(--border-hairline)] text-xs">
            <span className="text-[var(--text-muted)] font-semibold text-[11px] shrink-0 mr-1">
              Categoria:
            </span>
            {['all', ...categories].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`relative px-3 py-1 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-cyan-400 font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="products-category-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-cyan-500/12 border border-cyan-500/30"
                    />
                  )}
                  <span className="relative z-10">{cat === 'all' ? 'Todas' : cat}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Supplier Filter */}
        {suppliers.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2.5 border-t border-[var(--border-hairline)] text-xs">
            <span className="text-[var(--text-muted)] font-semibold text-[11px] shrink-0 mr-1">
              Fornecedor:
            </span>
            <button
              type="button"
              onClick={() => setSelectedSupplier('all')}
              className={`relative px-3 py-1 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                selectedSupplier === 'all'
                  ? 'text-cyan-400 font-semibold'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {selectedSupplier === 'all' && (
                <motion.span
                  layoutId="products-supplier-pill"
                  transition={PILL_SPRING}
                  className="absolute inset-0 rounded-full bg-cyan-500/12 border border-cyan-500/30"
                />
              )}
              <span className="relative z-10">Todos</span>
            </button>
            {suppliers.map((sup) => {
              const active = selectedSupplier === sup.id;
              return (
                <button
                  key={sup.id}
                  type="button"
                  onClick={() => setSelectedSupplier(sup.id)}
                  className={`relative px-3 py-1 rounded-full text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-cyan-400 font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="products-supplier-pill"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-full bg-cyan-500/12 border border-cyan-500/30"
                    />
                  )}
                  <span className="relative z-10">{sup.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </motion.div>

      {/* Products Grid */}
      {filteredProducts.length === 0 ? (
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-12 text-center space-y-3 transition-colors duration-300"
        >
          <div className="w-12 h-12 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)] mx-auto flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Nenhum produto encontrado
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
            {products.length === 0
              ? 'Adicione os produtos comercializados por você ou importe sua tabela de preços.'
              : 'Nenhum produto atende aos filtros de busca aplicados.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenProductModal()}
              className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-full text-xs font-semibold shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
            >
              Cadastrar Primeiro Produto
            </button>
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="px-4 py-2.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] rounded-full text-xs font-semibold transition-all cursor-pointer"
            >
              Importar Catálogo
            </button>
          </div>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map((prod) => {
            const isInactive = prod.status === 'inactive';
            const lojistaBase = getCatalogTierPriceInProductUnit(prod, 'lojista');
            const galpaoBase = getCatalogTierPriceInProductUnit(prod, 'galpao');
            const packQty =
              prod.packQuantity && prod.packQuantity > 0
                ? prod.packQuantity
                : prod.salesUnit === 'duzia'
                ? 12
                : prod.salesUnit === 'dezena'
                ? 10
                : 1;
            const lojistaPiece = lojistaBase / packQty;
            const lojistaDozen = prod.salesUnit === 'duzia' ? lojistaBase : lojistaPiece * 12;
            const galpaoPiece = galpaoBase / packQty;
            const galpaoDozen = prod.salesUnit === 'duzia' ? galpaoBase : galpaoPiece * 12;

            return (
              <motion.article
                key={prod.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                onClick={() => setDetailsProduct(prod)}
                className={`rounded-[22px] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 p-4 sm:p-5 transition-colors duration-300 flex flex-col justify-between space-y-4 group cursor-pointer ${
                  isInactive ? 'opacity-65' : ''
                }`}
              >
                <div>
                  {/* Top Bar: SKU, Category & Clean Action Icons */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-hairline)] shrink-0">
                        {prod.code}
                      </span>
                      <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate max-w-[130px]">
                        · {prod.category}
                      </span>
                      {isInactive && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-hairline)]">
                          Inativo
                        </span>
                      )}
                    </div>

                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleProductStatus(prod.id)}
                        className={`w-8 h-8 flex items-center justify-center rounded-full border border-transparent transition-colors cursor-pointer ${
                          prod.status === 'active'
                            ? 'text-cyan-500 hover:bg-cyan-500/12 hover:border-cyan-500/25'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                        }`}
                        title={prod.status === 'active' ? 'Desativar produto' : 'Ativar produto'}
                        aria-label={prod.status === 'active' ? 'Desativar produto' : 'Ativar produto'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenProductModal(prod)}
                        className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-full transition-colors cursor-pointer"
                        title="Editar produto"
                        aria-label="Editar produto"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingProduct(prod)}
                        className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10 rounded-full transition-colors cursor-pointer"
                        title="Excluir produto"
                        aria-label="Excluir produto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Product Photo */}
                  <div className="mt-3 space-y-2.5">
                    {prod.photoUrl ? (
                      <div
                        className="relative w-full aspect-[3/2] rounded-2xl border border-[var(--border-hairline)] bg-white p-1.5 overflow-hidden group/img"
                        onClick={(e) => {
                          e.stopPropagation();
                          setZoomPhotoProduct(prod);
                        }}
                      >
                        <img
                          src={prod.photoUrl}
                          alt={prod.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-contain contrast-[1.03] saturate-[1.04] transition-transform duration-300 group-hover/img:scale-[1.03]"
                        />
                        <button
                          type="button"
                          data-plain="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            setZoomPhotoProduct(prod);
                          }}
                          className="absolute bottom-2 right-2 px-2.5 py-1 rounded-full bg-[#0B192C]/80 hover:bg-[#0B192C] backdrop-blur-md text-white border border-white/15 text-[10px] font-semibold flex items-center gap-1 opacity-85 group-hover/img:opacity-100 cursor-zoom-in transition-opacity"
                          title="Ampliar imagem"
                        >
                          <ZoomIn className="w-3 h-3" />
                          <span>Ampliar</span>
                        </button>
                      </div>
                    ) : (
                      <div className="w-full aspect-[3/2] rounded-2xl bg-[var(--bg-subtle)] border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center text-[var(--text-muted)] gap-1">
                        <Package className="w-7 h-7" />
                        <span className="text-[10px] font-medium">Sem foto cadastrada</span>
                      </div>
                    )}

                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-[var(--text-primary)] group-hover:text-cyan-500 transition-colors leading-snug">
                        {prod.name}
                      </h4>
                      {prod.supplierName && (
                        <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5 mt-0.5 truncate">
                          <Building2 className="w-3 h-3 text-cyan-500 shrink-0" />
                          <span className="truncate">{prod.supplierName}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Pricing & Automatic Margins */}
                <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
                  <div className="flex items-center justify-between gap-2 bg-[var(--bg-subtle)] px-3 py-2.5 rounded-2xl border border-[var(--border-hairline)] text-xs">
                    <div>
                      <span className="text-[10px] text-[var(--text-muted)] uppercase font-semibold block">
                        Custo Fornecedor
                      </span>
                      <span className="font-semibold text-[var(--text-primary)] num-tabular">
                        {formatCurrency(prod.costPrice)}
                        {prod.salesUnit === 'duzia' && prod.costPrice ? (
                          <span className="text-[10px] text-[var(--text-secondary)] font-normal block num-tabular">
                            ({formatCurrency(prod.costPrice / 12)}/un)
                          </span>
                        ) : null}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="inline-flex items-center rounded-full bg-cyan-500/12 border border-cyan-500/25 text-cyan-500 px-2.5 py-0.5 text-[11px] font-bold num-tabular">
                        Margem {formatPercentage(prod.profitMargin)}
                      </span>
                      {prod.salesUnit === 'duzia' && prod.unitProfit ? (
                        <span className="text-[10px] text-emerald-500 font-semibold block mt-0.5 num-tabular">
                          +{formatCurrency(prod.unitProfit / 12)}/un
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:flex sm:items-end sm:justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-semibold truncate">
                        Lojista
                      </span>
                      <div className="flex items-baseline gap-0.5">
                        <span className="text-sm sm:text-base font-bold text-[var(--text-primary)] num-tabular">
                          {formatCurrency(lojistaPiece)}
                        </span>
                        <span className="text-[10px] text-[var(--text-secondary)]">/pç</span>
                      </div>
                      <span className="inline-flex mt-1 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 px-2 py-0.5 text-[10px] font-semibold num-tabular">
                        Dz {formatCurrency(lojistaDozen)}
                      </span>
                    </div>

                    <div className="text-center px-2 py-1.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 min-w-0">
                      <span className="text-[9px] text-amber-500 block uppercase font-semibold truncate">
                        Galpão
                      </span>
                      <span className="text-[11px] sm:text-xs font-bold text-[var(--text-primary)] block num-tabular">
                        {formatCurrency(galpaoPiece)}/pç
                      </span>
                      <span className="text-[9px] sm:text-[10px] text-[var(--text-secondary)] block num-tabular">
                        Dz {formatCurrency(galpaoDozen)}
                      </span>
                    </div>

                    <div className="text-right min-w-0">
                      <span className="text-[10px] text-[var(--text-muted)] block uppercase font-semibold truncate">
                        Lucro Unit.
                      </span>
                      <span className="text-xs font-bold text-emerald-500 block num-tabular mt-0.5">
                        +{formatCurrency(prod.unitProfit)}
                      </span>
                      {prod.salesUnit === 'duzia' && prod.unitProfit ? (
                        <span className="text-[10px] text-emerald-500/80 block font-medium num-tabular">
                          +{formatCurrency(prod.unitProfit / 12)}/un
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Details Modal */}
      <ProductDetailsModal
        product={detailsProduct}
        isOpen={!!detailsProduct}
        onClose={() => setDetailsProduct(null)}
        onEdit={(p) => {
          setDetailsProduct(null);
          onOpenProductModal(p);
        }}
        onToggleStatus={(id) => toggleProductStatus(id)}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmDeleteModal
        isOpen={!!deletingProduct}
        title="Excluir Produto do Catálogo"
        itemName={deletingProduct ? `${deletingProduct.name} (${deletingProduct.code})` : undefined}
        itemDetails={deletingProduct ? `Preço de Venda: ${formatCurrency(deletingProduct.salePrice)}` : undefined}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingProduct(null)}
      />

      {/* Import Modal */}
      <DataImportModal
        isOpen={isImportModalOpen}
        type="products"
        onClose={() => setIsImportModalOpen(false)}
        onSuccess={(count) => {
          setSuccessBanner(`${count} produto(s) importados com sucesso para o banco de dados!`);
          setTimeout(() => setSuccessBanner(null), 4000);
        }}
      />

      {/* Lightbox de Foto Ampliada no Catálogo Interno */}
      {zoomPhotoProduct && zoomPhotoProduct.photoUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setZoomPhotoProduct(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="bg-[var(--bg-card)] rounded-[24px] max-w-3xl w-full max-h-[92vh] overflow-hidden shadow-2xl border border-[var(--border-hairline)] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{ background: 'var(--bg-anchor)' }}
              className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 text-white"
            >
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-mono text-xs font-bold text-cyan-300 shrink-0">
                  {zoomPhotoProduct.code}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-white truncate">
                  {zoomPhotoProduct.name}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = zoomPhotoProduct;
                    setZoomPhotoProduct(null);
                    onOpenProductModal(target);
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Trocar Foto
                </button>
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => setZoomPhotoProduct(null)}
                  className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 sm:p-6 bg-white flex items-center justify-center overflow-auto max-h-[78vh]">
              <img
                src={zoomPhotoProduct.photoUrl}
                alt={zoomPhotoProduct.name}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[70vh] w-auto h-auto object-contain rounded-xl contrast-[1.03] saturate-[1.04]"
              />
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
};
