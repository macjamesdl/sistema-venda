import React, { useState, useRef } from 'react';
import { motion } from 'motion/react';
import {
  X,
  Plus,
  Trash2,
  Image as ImageIcon,
  Upload,
  Tag,
  Sparkles,
  TrendingUp,
  Megaphone,
  Save,
  Search,
  Check,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Camera,
  Package,
} from 'lucide-react';
import {
  Product,
  StorefrontBanner,
  StorefrontBannerPlacement,
} from '../../types';
import {
  BANNER_PLACEMENT_LABELS,
  DEFAULT_STOREFRONT_BANNERS,
  ExtendedStorefrontConfig,
} from '../../lib/storefrontConfig';
import {
  formatWhatsAppDisplay,
  normalizeWhatsAppNumber,
} from '../../lib/storefrontClientStorage';
import { formatCurrency } from '../../lib/formatters';
import { uploadMediaAsset } from '../../lib/mediaStorage';
import { PILL_SPRING } from '../../lib/motion';

interface StorefrontManagerModalProps {
  isOpen: boolean;
  config: ExtendedStorefrontConfig;
  products: Product[];
  onClose: () => void;
  onSave: (nextConfig: ExtendedStorefrontConfig) => Promise<void> | void;
  onUpdateProductPhoto?: (productId: string, photoUrl: string) => Promise<void> | void;
}

type ManagerTab = 'banners' | 'photos' | 'promos' | 'new' | 'bestsellers' | 'notices';

export const StorefrontManagerModal: React.FC<StorefrontManagerModalProps> = ({
  isOpen,
  config,
  products,
  onClose,
  onSave,
  onUpdateProductPhoto,
}) => {
  const [activeTab, setActiveTab] = useState<ManagerTab>('banners');
  const [draft, setDraft] = useState<ExtendedStorefrontConfig>(() => ({
    ...config,
    banners: [...(config.banners || [])],
    promoItems: [...(config.promoItems || [])],
    newArrivalIds: [...(config.newArrivalIds || [])],
    bestSellerIds: [...(config.bestSellerIds || [])],
    notices: [...(config.notices || [])],
    autoLatestArrivals: config.autoLatestArrivals !== false,
    allowSingleUnit: config.allowSingleUnit !== false,
    minOrderPieces: Math.max(0, Math.floor(Number(config.minOrderPieces) || 0)),
    minOrderAmount: Math.max(0, Number(config.minOrderAmount) || 0),
  }));
  const [searchTerm, setSearchTerm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [photoStatusMsg, setPhotoStatusMsg] = useState<string | null>(null);
  const [uploadingProductId, setUploadingProductId] = useState<string | null>(null);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);

  // Form para novo banner
  const [newPlacement, setNewPlacement] = useState<StorefrontBannerPlacement>('top');
  const [newTitle, setNewTitle] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newCtaText, setNewCtaText] = useState('Ver Ofertas');
  const [newCtaTarget, setNewCtaTarget] = useState('#promocoes');
  const [newImageUrl, setNewImageUrl] = useState(DEFAULT_STOREFRONT_BANNERS[0].imageUrl);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const activeProducts = products.filter(
    (p) => p.status !== 'inactive' && Number(p.lojistaPrice ?? p.salePrice ?? 0) > 0
  );

  const filteredCatalog = activeProducts.filter((p) => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.code.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  const handleUploadBannerFile = async (e: React.ChangeEvent<HTMLInputElement>, targetBannerId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingBanner(true);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'banners',
        itemId: targetBannerId || 'banner',
        preset: 'banner',
      });
      if (targetBannerId) {
        setDraft((prev) => ({
          ...prev,
          banners: prev.banners.map((b) =>
            b.id === targetBannerId ? { ...b, imageUrl: uploaded.url } : b
          ),
        }));
      } else {
        setNewImageUrl(uploaded.url);
      }
    } catch (err: any) {
      setPhotoStatusMsg(err?.message || 'Erro ao enviar imagem do banner.');
    } finally {
      setIsUploadingBanner(false);
      e.target.value = '';
    }
  };

  const handleUploadProductPhoto = async (e: React.ChangeEvent<HTMLInputElement>, prodId: string) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateProductPhoto) return;
    setUploadingProductId(prodId);
    setPhotoStatusMsg(null);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'products',
        itemId: prodId,
        preset: 'product',
      });
      await onUpdateProductPhoto(prodId, uploaded.url);
      const dimsLabel =
        uploaded.width && uploaded.height ? ` (${uploaded.width}×${uploaded.height}px)` : '';
      setPhotoStatusMsg(`Foto em alta definição${dimsLabel} enviada com sucesso!`);
      setTimeout(() => setPhotoStatusMsg(null), 4000);
    } catch (err: any) {
      setPhotoStatusMsg(err?.message || 'Não foi possível enviar a foto.');
    } finally {
      setUploadingProductId(null);
      e.target.value = '';
    }
  };

  const handleAddBanner = () => {
    if (!newTitle.trim() && !newImageUrl.trim()) return;
    const banner: StorefrontBanner = {
      id: `bn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      placement: newPlacement,
      title: newTitle.trim() || 'Banner Promocional',
      subtitle: newSubtitle.trim() || undefined,
      ctaText: newCtaText.trim() || undefined,
      ctaTarget: newCtaTarget || '#catalogo',
      imageUrl: newImageUrl.trim() || DEFAULT_STOREFRONT_BANNERS[0].imageUrl,
      active: true,
      order: draft.banners.filter((b) => b.placement === newPlacement).length + 1,
    };
    setDraft((prev) => ({
      ...prev,
      banners: [...prev.banners, banner],
    }));
    setNewTitle('');
    setNewSubtitle('');
  };

  const handleToggleBannerActive = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      banners: prev.banners.map((b) => (b.id === id ? { ...b, active: !b.active } : b)),
    }));
  };

  const handleDeleteBanner = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      banners: prev.banners.filter((b) => b.id !== id),
    }));
  };

  const handleMoveBanner = (id: string, dir: -1 | 1) => {
    setDraft((prev) => {
      const idx = prev.banners.findIndex((b) => b.id === id);
      if (idx < 0) return prev;
      const targetIdx = idx + dir;
      if (targetIdx < 0 || targetIdx >= prev.banners.length) return prev;
      const next = [...prev.banners];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return {
        ...prev,
        banners: next.map((b, i) => ({ ...b, order: i + 1 })),
      };
    });
  };

  const togglePromoProduct = (prod: Product) => {
    setDraft((prev) => {
      const exists = prev.promoItems.find((pi) => pi.productId === prod.id);
      if (exists) {
        return {
          ...prev,
          promoItems: prev.promoItems.filter((pi) => pi.productId !== prod.id),
        };
      }
      const base = Number(prod.lojistaPrice ?? prod.salePrice ?? 0);
      const suggested = Number((base * 0.9).toFixed(2));
      return {
        ...prev,
        promoItems: [...prev.promoItems, { productId: prod.id, promoPrice: suggested }],
      };
    });
  };

  const updatePromoPrice = (productId: string, numericPrice: number) => {
    const safeVal = Number.isFinite(numericPrice) && numericPrice >= 0 ? Number(numericPrice.toFixed(2)) : 0;
    setDraft((prev) => ({
      ...prev,
      promoItems: prev.promoItems.map((pi) =>
        pi.productId === productId ? { ...pi, promoPrice: safeVal } : pi
      ),
    }));
  };

  const toggleListId = (field: 'newArrivalIds' | 'bestSellerIds', productId: string) => {
    setDraft((prev) => {
      const arr = prev[field] || [];
      const exists = arr.includes(productId);
      return {
        ...prev,
        [field]: exists ? arr.filter((id) => id !== productId) : [...arr, productId],
      };
    });
  };

  const handleSaveAll = async () => {
    setIsSaving(true);
    try {
      await onSave({
        ...draft,
        whatsappNumber: normalizeWhatsAppNumber(draft.whatsappNumber),
        autoLatestArrivals: draft.autoLatestArrivals !== false,
        allowSingleUnit: draft.allowSingleUnit !== false,
        minOrderPieces: Math.max(0, Math.floor(Number(draft.minOrderPieces) || 0)),
        minOrderAmount: Math.max(0, Number(draft.minOrderAmount) || 0),
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  const fieldClass =
    'bento-input w-full rounded-xl px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none';

  const tabs: { id: ManagerTab; label: string; icon: React.ElementType }[] = [
    { id: 'banners', label: `Banners (${draft.banners.length})`, icon: ImageIcon },
    { id: 'photos', label: `Fotos HD (${activeProducts.length})`, icon: Camera },
    { id: 'promos', label: `Promoções (${draft.promoItems.length})`, icon: Tag },
    {
      id: 'new',
      label:
        draft.autoLatestArrivals !== false
          ? `Novidades (Auto${draft.newArrivalIds.length > 0 ? ` + ${draft.newArrivalIds.length}` : ''})`
          : `Novidades (${draft.newArrivalIds.length})`,
      icon: Sparkles,
    },
    { id: 'bestsellers', label: `Mais Vendidos (${draft.bestSellerIds.length})`, icon: TrendingUp },
    { id: 'notices', label: 'Loja & Regras', icon: Megaphone },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] text-[var(--text-primary)] rounded-[22px] max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-strong)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Anchor) */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="p-4 sm:p-5 border-b border-cyan-400/15 flex items-center justify-between gap-3 text-white"
        >
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Gerenciar Site de Vendas (Banners & Seções)
            </h2>
            <p className="text-xs text-slate-300/80 mt-0.5">
              Personalize banners no topo, entre as seções e rodapé, promoções, novidades e mais vendidos
            </p>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar gerenciador"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--border-hairline)] flex items-center gap-1.5 overflow-x-auto no-scrollbar bg-[var(--bg-subtle)]">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-plain="true"
                onClick={() => setActiveTab(t.id)}
                className={`relative px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="storefront-manager-tab"
                    transition={PILL_SPRING}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-sm shadow-cyan-500/20"
                  />
                )}
                <Icon className="w-3.5 h-3.5 relative z-10" />
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {activeTab === 'banners' && (
            <div className="space-y-6">
              {/* Adicionar Novo Banner */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3.5">
                <h3 className="text-sm font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Plus className="w-4 h-4 text-cyan-500" />
                  <span>Adicionar Novo Banner</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      Posição do Banner na Página *
                    </label>
                    <select
                      value={newPlacement}
                      onChange={(e) => setNewPlacement(e.target.value as StorefrontBannerPlacement)}
                      className={fieldClass}
                    >
                      {Object.entries(BANNER_PLACEMENT_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      Título de Destaque *
                    </label>
                    <input
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Ex: Queima de Estoque Semana do Lojista"
                      className={fieldClass}
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      Subtítulo / Chamada
                    </label>
                    <input
                      type="text"
                      value={newSubtitle}
                      onChange={(e) => setNewSubtitle(e.target.value)}
                      placeholder="Ex: Condições especiais acima de 5 dúzias"
                      className={fieldClass}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                        Texto do Botão
                      </label>
                      <input
                        type="text"
                        value={newCtaText}
                        onChange={(e) => setNewCtaText(e.target.value)}
                        placeholder="Ver Ofertas"
                        className={fieldClass}
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                        Destino do Clique
                      </label>
                      <select
                        value={newCtaTarget}
                        onChange={(e) => setNewCtaTarget(e.target.value)}
                        className={fieldClass}
                      >
                        <option value="#promocoes">Seção Promoções</option>
                        <option value="#categorias">Seção Categorias</option>
                        <option value="#novidades">Seção Novidades</option>
                        <option value="#mais-vendidos">Seção Mais Vendidos</option>
                        <option value="#catalogo">Catálogo Completo</option>
                        <option value="whatsapp">WhatsApp Atendimento</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
                  <div className="flex-1">
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      Imagem do Banner (URL ou Upload)
                    </label>
                    <input
                      type="text"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="Cole o link da imagem ou faça upload ao lado"
                      className={fieldClass}
                    />
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadBannerFile(e)}
                  />
                  <button
                    type="button"
                    data-plain="true"
                    disabled={isUploadingBanner}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5 text-cyan-500" />
                    <span>{isUploadingBanner ? 'Enviando...' : 'Enviar Foto'}</span>
                  </button>
                  <button
                    type="button"
                    data-plain="true"
                    onClick={handleAddBanner}
                    className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-sm shadow-cyan-500/20"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Banner</span>
                  </button>
                </div>
              </div>

              {/* Banners Cadastrados */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-[var(--text-primary)]">
                  Banners Configurados ({draft.banners.length})
                </h3>
                {draft.banners.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] py-4 text-center">
                    Nenhum banner cadastrado. Use o formulário acima para inserir no topo, entre seções ou no rodapé.
                  </p>
                ) : (
                  draft.banners.map((b, idx) => (
                    <div
                      key={b.id}
                      className={`rounded-2xl border p-3.5 flex flex-col sm:flex-row gap-3.5 ${
                        b.active
                          ? 'bg-[var(--bg-subtle)] border-[var(--border-hairline)]'
                          : 'bg-[var(--bg-subtle)]/50 border-[var(--border-hairline)] opacity-65'
                      }`}
                    >
                      <div className="w-full sm:w-44 aspect-video rounded-xl overflow-hidden bg-[#0B192C] border border-[var(--border-hairline)] shrink-0">
                        <img
                          src={b.imageUrl}
                          alt={b.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <select
                            value={b.placement}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                banners: prev.banners.map((item) =>
                                  item.id === b.id
                                    ? { ...item, placement: e.target.value as StorefrontBannerPlacement }
                                    : item
                                ),
                              }))
                            }
                            className={fieldClass}
                          >
                            {Object.entries(BANNER_PLACEMENT_LABELS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={b.title}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                banners: prev.banners.map((item) =>
                                  item.id === b.id ? { ...item, title: e.target.value } : item
                                ),
                              }))
                            }
                            className={`${fieldClass} font-semibold`}
                            placeholder="Título do banner"
                          />
                        </div>

                        <input
                          type="text"
                          value={b.subtitle || ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              banners: prev.banners.map((item) =>
                                item.id === b.id ? { ...item, subtitle: e.target.value } : item
                              ),
                            }))
                          }
                          className={fieldClass}
                          placeholder="Subtítulo opcional"
                        />

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => handleToggleBannerActive(b.id)}
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer border ${
                                b.active
                                  ? 'bg-cyan-500/12 text-cyan-500 border-cyan-500/30'
                                  : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                              }`}
                            >
                              {b.active ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                              <span>{b.active ? 'Ativo' : 'Oculto'}</span>
                            </button>
                            <button
                              type="button"
                              data-plain="true"
                              disabled={idx === 0}
                              onClick={() => handleMoveBanner(b.id, -1)}
                              className="p-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                              title="Subir ordem"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              data-plain="true"
                              disabled={idx === draft.banners.length - 1}
                              onClick={() => handleMoveBanner(b.id, 1)}
                              className="p-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                              title="Descer ordem"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => handleDeleteBanner(b.id)}
                            className="px-3 py-1 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remover</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'photos' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-3.5 text-xs text-[var(--text-primary)] leading-relaxed">
                <strong className="text-cyan-500">Fotos em Alta Definição (HD):</strong> envie fotos direto do celular ou computador (até 15MB). O sistema otimiza automaticamente para até 1200px mantendo a nitidez do tecido e detalhes para o cliente.
              </div>

              {photoStatusMsg && (
                <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/15 px-3.5 py-2.5 text-xs font-semibold text-cyan-500">
                  {photoStatusMsg}
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar produto por código ou nome para trocar a foto..."
                  className="bento-input w-full pl-10 pr-4 py-2.5 rounded-full text-xs bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden bg-[var(--bg-subtle)]">
                {filteredCatalog.map((prod) => {
                  const isCustomHd = Boolean(
                    prod.photoUrl &&
                      (prod.photoUrl.startsWith('data:') ||
                        prod.photoUrl.startsWith('http') ||
                        prod.photoUrl.startsWith('/api/media/') ||
                        prod.photoUrl.startsWith('/assets/aistudio/'))
                  );
                  const isLegacyThumb = Boolean(
                    prod.photoUrl && prod.photoUrl.startsWith('/assets/products/prd_')
                  );
                  const isBusy = uploadingProductId === prod.id;
                  return (
                    <div
                      key={prod.id}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-20 aspect-[3/2] rounded-xl border border-[var(--border-hairline)] bg-white/95 p-1 shrink-0 flex items-center justify-center overflow-hidden">
                          {prod.photoUrl ? (
                            <img
                              src={prod.photoUrl}
                              alt={prod.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Package className="w-5 h-5 text-slate-400" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                            {prod.name}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="font-mono font-semibold text-[var(--text-primary)] opacity-80">
                              {prod.code}
                            </span>
                            <span>·</span>
                            {isCustomHd ? (
                              <span className="px-2 py-0.5 rounded-full bg-cyan-500/12 border border-cyan-500/25 text-cyan-500 font-semibold text-[10px]">
                                Foto HD
                              </span>
                            ) : isLegacyThumb ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-500/25 text-amber-500 font-semibold text-[10px]">
                                Miniatura antiga
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-muted)] font-semibold text-[10px]">
                                Sem foto
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {onUpdateProductPhoto && (
                        <label className="px-4 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 shadow-sm shadow-cyan-500/20">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isBusy ? 'Otimizando...' : prod.photoUrl ? 'Trocar Foto HD' : 'Enviar Foto HD'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isBusy}
                            className="hidden"
                            onChange={(e) => handleUploadProductPhoto(e, prod.id)}
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(activeTab === 'promos' || activeTab === 'new' || activeTab === 'bestsellers') && (
            <div className="space-y-4">
              {activeTab === 'new' && (
                <label className="rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-3.5 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.autoLatestArrivals !== false}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, autoLatestArrivals: e.target.checked }))
                    }
                    className="mt-0.5 w-4 h-4 accent-cyan-500 rounded cursor-pointer shrink-0"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-[var(--text-primary)]">
                      Incluir lançamentos recentes automaticamente
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      Quando ativado, produtos recém-cadastrados no catálogo entram automaticamente no topo de <strong>Novidades</strong>. Você também pode marcar produtos abaixo para fixá-los junto.
                    </p>
                  </div>
                </label>
              )}

              {activeTab === 'promos' && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                  <strong className="text-[var(--text-primary)]">Dica:</strong> você pode digitar o preço promocional{' '}
                  <strong className="text-[var(--text-primary)]">por peça</strong> ou{' '}
                  <strong className="text-[var(--text-primary)]">por dúzia</strong> — os dois campos são sincronizados automaticamente para evitar erro de cadastro.
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Filtrar produto por nome, código ou categoria..."
                  className="bento-input w-full pl-10 pr-4 py-2.5 rounded-full text-xs bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
              </div>

              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden bg-[var(--bg-subtle)]">
                {filteredCatalog.map((prod) => {
                  const basePrice = Number(prod.lojistaPrice ?? prod.salePrice ?? 0);
                  const packQty =
                    prod.salesUnit === 'unidade'
                      ? 1
                      : prod.salesUnit === 'dezena'
                      ? Number(prod.packQuantity) || 10
                      : Number(prod.packQuantity) || 12;
                  const packLabel =
                    packQty === 1 ? 'Peça' : packQty === 10 ? 'Dezena' : 'Dúzia';
                  const normalPerPiece =
                    packQty > 0 ? Number((basePrice / packQty).toFixed(2)) : basePrice;

                  const promoEntry = draft.promoItems.find((pi) => pi.productId === prod.id);
                  const promoPackVal = promoEntry ? Number(promoEntry.promoPrice || 0) : 0;
                  const promoPieceVal =
                    packQty > 0 ? Number((promoPackVal / packQty).toFixed(2)) : promoPackVal;
                  const discountPct =
                    promoPackVal > 0 && basePrice > 0 && promoPackVal < basePrice
                      ? Math.round(((basePrice - promoPackVal) / basePrice) * 100)
                      : 0;
                  const isPromoTooHigh = Boolean(promoEntry && promoPackVal >= basePrice);
                  const isPromoSuspiciouslyLow = Boolean(
                    promoEntry && packQty >= 10 && promoPackVal > 0 && promoPackVal < basePrice * 0.25
                  );

                  const isNew = draft.newArrivalIds.includes(prod.id);
                  const isBest = draft.bestSellerIds.includes(prod.id);

                  const isChecked =
                    activeTab === 'promos'
                      ? Boolean(promoEntry)
                      : activeTab === 'new'
                      ? isNew
                      : isBest;

                  return (
                    <div
                      key={prod.id}
                      className={`p-3 flex flex-col gap-2.5 transition-colors ${
                        isChecked ? 'bg-cyan-500/8' : ''
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => {
                              if (activeTab === 'promos') togglePromoProduct(prod);
                              else if (activeTab === 'new') toggleListId('newArrivalIds', prod.id);
                              else toggleListId('bestSellerIds', prod.id);
                            }}
                            className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 cursor-pointer transition-all ${
                              isChecked
                                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 border-transparent text-white'
                                : 'bg-[var(--bg-card)] border-[var(--border-strong)] text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                              {prod.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-mono font-semibold text-[var(--text-primary)] opacity-80">
                                {prod.code}
                              </span>
                              <span>·</span>
                              <span>{prod.category}</span>
                              <span>·</span>
                              <span className="num-tabular font-semibold text-[var(--text-primary)]">
                                Normal: {formatCurrency(normalPerPiece)}/pç
                                {packQty > 1
                                  ? ` (${formatCurrency(basePrice)}/${packQty === 10 ? 'dez' : 'dz'})`
                                  : ''}
                              </span>
                            </div>
                          </div>
                        </div>

                        {activeTab === 'promos' && promoEntry && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0 pl-9 sm:pl-0">
                            {packQty > 1 && (
                              <div className="flex flex-col">
                                <label className="text-[10px] font-semibold text-cyan-500 mb-0.5">
                                  Promo / Peça (R$)
                                </label>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  value={promoPieceVal || ''}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    updatePromoPrice(
                                      prod.id,
                                      Number.isFinite(parsed) ? parsed * packQty : 0
                                    );
                                  }}
                                  className="bento-input w-24 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[var(--text-primary)] bg-[var(--bg-input)] border border-cyan-500/40 num-tabular outline-none"
                                />
                              </div>
                            )}
                            <div className="flex flex-col">
                              <label className="text-[10px] font-semibold text-cyan-500 mb-0.5">
                                Promo / {packLabel} (R$)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={promoPackVal || ''}
                                onChange={(e) => {
                                  const parsed = parseFloat(e.target.value);
                                  updatePromoPrice(prod.id, Number.isFinite(parsed) ? parsed : 0);
                                }}
                                className="bento-input w-28 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[var(--text-primary)] bg-[var(--bg-input)] border border-cyan-500/40 num-tabular outline-none"
                              />
                            </div>
                            {discountPct > 0 && (
                              <span className="mt-4 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-bold text-cyan-500 num-tabular">
                                -{discountPct}%
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {activeTab === 'promos' && promoEntry && isPromoTooHigh && (
                        <div className="pl-9 text-[11px] font-semibold text-amber-500">
                          Atenção: o valor promocional precisa ser menor que o preço normal (
                          {formatCurrency(basePrice)}) para aparecer na seção de Promoções.
                        </div>
                      )}

                      {activeTab === 'promos' && promoEntry && isPromoSuspiciouslyLow && (
                        <div className="pl-9 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-amber-500">
                          <span>
                            Atenção: {formatCurrency(promoPackVal)} na {packLabel.toLowerCase()} equivale a{' '}
                            <strong>{formatCurrency(promoPieceVal)}/pç</strong>.
                          </span>
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => updatePromoPrice(prod.id, promoPackVal * packQty)}
                            className="px-2.5 py-0.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-500 font-bold cursor-pointer num-tabular"
                          >
                            Multiplicar ×{packQty} ({formatCurrency(promoPackVal * packQty)})
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'notices' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1.5">
                    Nome da Loja no Cabeçalho
                  </label>
                  <input
                    type="text"
                    value={draft.storeName}
                    onChange={(e) => setDraft((prev) => ({ ...prev, storeName: e.target.value }))}
                    className={`${fieldClass} font-semibold`}
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1.5">
                    WhatsApp de Atendimento (com DDD)
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={draft.whatsappNumber || ''}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        whatsappNumber: e.target.value.replace(/[^\d+\s()-]/g, ''),
                      }))
                    }
                    placeholder="558184068230"
                    className={`${fieldClass} font-semibold num-tabular`}
                  />
                  <div className="text-[11px] text-[var(--text-secondary)] mt-1 num-tabular">
                    Exibição na loja:{' '}
                    <strong className="text-[var(--text-primary)]">
                      {formatWhatsAppDisplay(draft.whatsappNumber)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Regras Comerciais de Atacado */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 space-y-3.5">
                <div>
                  <h3 className="text-xs font-bold text-[var(--text-primary)]">
                    Regras Comerciais de Atacado
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                    Controle se clientes podem comprar peças avulsas e defina um pedido mínimo opcional.
                  </p>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.allowSingleUnit !== false}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, allowSingleUnit: e.target.checked }))
                    }
                    className="mt-0.5 w-4 h-4 accent-cyan-500 rounded cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-[var(--text-primary)] leading-snug">
                    <strong>Permitir compra por Unidade (1 pç)</strong> — desmarque para exibir apenas{' '}
                    <em>Dúzia (12 pçs)</em> e <em>Dezena (10 pçs)</em> nos produtos de atacado.
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      Pedido Mínimo em Peças (0 = sem mínimo)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={draft.minOrderPieces || 0}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          minOrderPieces: Math.max(0, parseInt(e.target.value, 10) || 0),
                        }))
                      }
                      className={`${fieldClass} font-semibold num-tabular`}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                      Pedido Mínimo em Valor R$ (0 = sem mínimo)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={draft.minOrderAmount || 0}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          minOrderAmount: Math.max(0, parseFloat(e.target.value) || 0),
                        }))
                      }
                      className={`${fieldClass} font-semibold num-tabular`}
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1.5">
                  Avisos / Regras de Compra (1 linha por item no topo do site)
                </label>
                <textarea
                  rows={5}
                  value={(draft.notices || []).join('\n')}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      notices: e.target.value.split('\n').filter((line) => line.trim() !== ''),
                    }))
                  }
                  className={`${fieldClass} leading-relaxed`}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            className="px-5 py-2 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-plain="true"
            disabled={isSaving}
            onClick={handleSaveAll}
            className="px-6 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-lg shadow-cyan-500/20 transition-all"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSaving ? 'Salvando...' : 'Salvar Vitrine'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
