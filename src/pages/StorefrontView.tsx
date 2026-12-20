import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { PILL_SPRING } from '../lib/motion';
import {
  ShoppingBag,
  Search,
  MessageCircle,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Trash2,
  X,
  FileText,
  Share2,
  CheckCircle2,
  Settings2,
  Copy,
  Check,
  ExternalLink,
  Package,
  ArrowLeft,
  Send,
  ZoomIn,
  Camera,
  LayoutGrid,
  ClipboardList,
  Bus,
  MapPin,
  ChevronDown,
  ChevronUp,
  AlertCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DeliveryAddressType,
  ExcursionVehicleType,
  Order,
  OrderItem,
  PricingBasis,
  Product,
  PublicStorefrontProduct,
  SalesUnit,
  StorefrontBanner,
  StorefrontBannerPlacement,
} from '../types';
import { formatCurrency, formatPhone } from '../lib/formatters';
import {
  buildAttendeeWhatsAppUrl,
  buildDefaultStorefrontConfig,
  buildStorefrontWhatsAppOrderAlert,
  ExtendedStorefrontConfig,
  fetchPublicStorefrontFromFirestore,
  getDefaultPublicProducts,
  loadLocalStorefrontConfig,
  publishStorefrontToFirestore,
  sanitizeProductsForStorefront,
  saveLocalStorefrontConfig,
  subscribeSharedStorefront,
} from '../lib/storefrontConfig';
import {
  checkStorefrontMinimumOrder,
  formatStorefrontDeliveryAddress,
  formatWhatsAppDisplay,
  loadSavedStorefrontCart,
  loadSavedStorefrontCustomer,
  loadSavedStorefrontOrders,
  resolveNewArrivalProducts,
  saveStorefrontCart,
  saveStorefrontCustomer,
  saveStorefrontOrderToHistory,
  validateStorefrontCheckout,
} from '../lib/storefrontClientStorage';
import { SHARED_VITRINE_ID } from '../lib/workspace';
import { uploadMediaAsset } from '../lib/mediaStorage';
import { computeStorefrontUnitPrice } from '../lib/storefrontPricing';
import {
  EXCURSION_OPERATIONAL_FEE,
  EXCURSION_OPERATIONAL_FEE_CATEGORY,
  EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
} from '../lib/customerDelivery';
import { QuickBuyModal } from '../components/storefront/QuickBuyModal';
import { ProductLightboxModal } from '../components/storefront/ProductLightboxModal';

const LazyStorefrontManagerModal = lazy(() =>
  import('../components/storefront/StorefrontManagerModal').then((m) => ({
    default: m.StorefrontManagerModal,
  }))
);

const LazyMyOrdersModal = lazy(() =>
  import('../components/storefront/MyOrdersModal').then((m) => ({
    default: m.MyOrdersModal,
  }))
);

export interface StorefrontAdminContext {
  products: Product[];
  orders: Order[];
  user: User | null;
  isAdmin: boolean;
  updateProduct: (id: string, data: Partial<Product>) => Promise<void>;
  reserveNextOrderNumber: () => Promise<string>;
  getNextOrderNumber: () => string;
  addOrder: (order: Omit<Order, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
}

interface StorefrontViewProps {
  isStandaloneClientMode?: boolean;
  publicStoreId?: string | null;
  adminContext?: StorefrontAdminContext;
}

interface CartItem {
  key: string;
  product: PublicStorefrontProduct;
  unit: SalesUnit;
  packQuantity: number;
  quantity: number;
  unitPrice: number;
  effectiveUnitPrice: number;
}

type SortOption = 'relevance' | 'price_asc' | 'price_desc' | 'name_asc';

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  isStandaloneClientMode = false,
  publicStoreId = null,
  adminContext,
}) => {
  const sales = isStandaloneClientMode ? undefined : adminContext;

  const products = useMemo(
    () => (isStandaloneClientMode ? [] : adminContext?.products || []),
    [isStandaloneClientMode, adminContext?.products]
  );
  const orders = useMemo(
    () => (isStandaloneClientMode ? [] : adminContext?.orders || []),
    [isStandaloneClientMode, adminContext?.orders]
  );
  const user = isStandaloneClientMode ? null : adminContext?.user || null;
  const isAdmin = !isStandaloneClientMode && Boolean(adminContext?.isAdmin);

  const [config, setConfig] = useState<ExtendedStorefrontConfig>(() =>
    isStandaloneClientMode ? buildDefaultStorefrontConfig() : loadLocalStorefrontConfig()
  );
  const [remotePublicProducts, setRemotePublicProducts] = useState<PublicStorefrontProduct[] | null>(null);
  const [isLoadingPublicStorefront, setIsLoadingPublicStorefront] = useState<boolean>(() =>
    Boolean(isStandaloneClientMode || publicStoreId)
  );

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortOption>('relevance');

  // Manager / preview states (admin only)
  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [previewAsClient, setPreviewAsClient] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);

  // Cart & Checkout states (restaurados automaticamente do navegador)
  const [cart, setCart] = useState<CartItem[]>(() => {
    const saved = loadSavedStorefrontCart();
    return saved.map((entry) => {
      const prod = entry.productSnapshot;
      const baseEffective = prod.isPromotion && prod.promoPrice ? prod.promoPrice : prod.salePrice;
      const regularComputed = computeStorefrontUnitPrice(prod, prod.salePrice, entry.unit);
      const effectiveComputed = computeStorefrontUnitPrice(prod, baseEffective, entry.unit);
      return {
        key: `${prod.id}__${entry.unit}`,
        product: prod,
        unit: entry.unit,
        packQuantity: effectiveComputed.packQuantity,
        quantity: entry.quantity,
        unitPrice: regularComputed.unitPrice,
        effectiveUnitPrice: effectiveComputed.unitPrice,
      };
    });
  });
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [savedOrders, setSavedOrders] = useState<Order[]>(() => loadSavedStorefrontOrders());
  const [isMyOrdersOpen, setIsMyOrdersOpen] = useState(false);
  const [quickBuyProduct, setQuickBuyProduct] = useState<PublicStorefrontProduct | null>(null);
  const [lightboxProduct, setLightboxProduct] = useState<PublicStorefrontProduct | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [cartToastMessage, setCartToastMessage] = useState<string | null>(null);
  const [noticesExpanded, setNoticesExpanded] = useState(false);

  // Checkout customer fields (lembrados entre visitas)
  const initialCustomer = useMemo(() => loadSavedStorefrontCustomer(), []);
  const [custName, setCustName] = useState(initialCustomer.name);
  const [custPhone, setCustPhone] = useState(initialCustomer.phone);
  const [custCity, setCustCity] = useState(initialCustomer.city);
  const [custDeliveryType, setCustDeliveryType] = useState<DeliveryAddressType>(
    initialCustomer.deliveryType
  );
  const [custAddress, setCustAddress] = useState(initialCustomer.address);
  const [custExcursionVehicleType, setCustExcursionVehicleType] = useState<ExcursionVehicleType>(
    initialCustomer.excursionVehicleType
  );
  const [custExcursionName, setCustExcursionName] = useState(initialCustomer.excursionName);
  const [custExcursionSector, setCustExcursionSector] = useState(initialCustomer.excursionSector);
  const [custExcursionSpot, setCustExcursionSpot] = useState(initialCustomer.excursionSpot);
  const [custPayment, setCustPayment] = useState(initialCustomer.paymentTerms);
  const [custNotes, setCustNotes] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);

  // Post-order confirmation state
  const [completedOrderInfo, setCompletedOrderInfo] = useState<{
    order: Order;
    pdfFileName: string;
    pdfBlob: Blob;
    whatsappUrl: string;
  } | null>(null);

  const promoScrollRef = useRef<HTMLDivElement | null>(null);
  const newScrollRef = useRef<HTMLDivElement | null>(null);
  const bestScrollRef = useRef<HTMLDivElement | null>(null);
  const catScrollRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isClientView = isStandaloneClientMode || previewAsClient;
  const isSearchActive = searchTerm.trim().length > 0;

  // Atualiza o título da aba no navegador do cliente com o nome comercial da loja
  useEffect(() => {
    if (!isClientView) return;
    const previousTitle = document.title;
    const storeLabel = (config.storeName || '').trim() || 'Seu Fornecedor';
    document.title = `${storeLabel} — Catálogo Atacado Online`;
    return () => {
      document.title = previousTitle;
    };
  }, [isClientView, config.storeName]);

  // Carregar vitrine pública caso cliente acesse via ?loja=<storeId> ou sincronizar em tempo real com a equipe
  useEffect(() => {
    if (isStandaloneClientMode || publicStoreId) {
      let active = true;
      setIsLoadingPublicStorefront(true);
      const targetId =
        !publicStoreId || publicStoreId === '1' || publicStoreId === 'true'
          ? SHARED_VITRINE_ID
          : publicStoreId;
      fetchPublicStorefrontFromFirestore(targetId)
        .then((remote) => {
          if (!active || !remote) return;
          setConfig(remote);
          if (remote.publicProducts && remote.publicProducts.length > 0) {
            setRemotePublicProducts(remote.publicProducts);
          }
        })
        .finally(() => {
          if (active) setIsLoadingPublicStorefront(false);
        });
      return () => {
        active = false;
      };
    }

    setIsLoadingPublicStorefront(false);
    if (user) {
      const unsub = subscribeSharedStorefront((remote) => {
        setConfig(remote);
        saveLocalStorefrontConfig(remote);
      });
      return () => unsub();
    }
  }, [isStandaloneClientMode, publicStoreId, user]);

  // Persistir sacola automaticamente no navegador
  useEffect(() => {
    saveStorefrontCart(
      cart.map((item) => ({
        key: item.key,
        productId: item.product.id,
        unit: item.unit,
        quantity: item.quantity,
        productSnapshot: item.product,
      }))
    );
  }, [cart]);

  // Persistir dados de entrega do cliente entre visitas
  useEffect(() => {
    saveStorefrontCustomer({
      name: custName,
      phone: custPhone,
      city: custCity,
      deliveryType: custDeliveryType,
      address: custAddress,
      excursionVehicleType: custExcursionVehicleType,
      excursionName: custExcursionName,
      excursionSector: custExcursionSector,
      excursionSpot: custExcursionSpot,
      paymentTerms: custPayment,
    });
  }, [
    custName,
    custPhone,
    custCity,
    custDeliveryType,
    custAddress,
    custExcursionVehicleType,
    custExcursionName,
    custExcursionSector,
    custExcursionSpot,
    custPayment,
  ]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Lista sanitizada de produtos (sem custos, lucros ou margens)
  const storefrontProducts = useMemo<PublicStorefrontProduct[]>(() => {
    const baseList = isStandaloneClientMode
      ? remotePublicProducts && remotePublicProducts.length > 0
        ? remotePublicProducts
        : getDefaultPublicProducts()
      : products.length > 0
      ? sanitizeProductsForStorefront(products)
      : getDefaultPublicProducts();

    const promoMap = new Map((config.promoItems || []).map((pi) => [pi.productId, pi.promoPrice]));
    const newSet = new Set(config.newArrivalIds || []);
    const bestSet = new Set(config.bestSellerIds || []);

    return baseList.map((p) => {
      const promoVal = promoMap.get(p.id) ?? p.promoPrice;
      const isPromo = Boolean(promoMap.has(p.id) || (p.isPromotion && promoVal && promoVal > 0));
      return {
        ...p,
        isPromotion: isPromo && Boolean(promoVal && promoVal > 0 && promoVal < p.salePrice),
        promoPrice: promoVal && promoVal > 0 ? promoVal : undefined,
        isNewArrival: p.isNewArrival || newSet.has(p.id),
        isBestSeller: p.isBestSeller || bestSet.has(p.id),
      };
    });
  }, [isStandaloneClientMode, remotePublicProducts, products, config]);

  // Mantém preços e fotos dos itens salvos na sacola sincronizados com o catálogo atualizado
  useEffect(() => {
    if (isLoadingPublicStorefront || storefrontProducts.length === 0) return;
    const productMap = new Map(storefrontProducts.map((p) => [p.id, p]));
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next = prev.map((item) => {
        const fresh = productMap.get(item.product.id);
        if (!fresh) return item;
        const baseEffective = fresh.isPromotion && fresh.promoPrice ? fresh.promoPrice : fresh.salePrice;
        const regularComputed = computeStorefrontUnitPrice(fresh, fresh.salePrice, item.unit);
        const effectiveComputed = computeStorefrontUnitPrice(fresh, baseEffective, item.unit);
        if (
          item.effectiveUnitPrice === effectiveComputed.unitPrice &&
          item.unitPrice === regularComputed.unitPrice &&
          item.product.photoUrl === fresh.photoUrl &&
          item.product.name === fresh.name
        ) {
          return item;
        }
        changed = true;
        return {
          ...item,
          product: fresh,
          packQuantity: effectiveComputed.packQuantity,
          unitPrice: regularComputed.unitPrice,
          effectiveUnitPrice: effectiveComputed.unitPrice,
        };
      });
      return changed ? next : prev;
    });
  }, [storefrontProducts, isLoadingPublicStorefront]);

  // Seções dedicadas
  const promoProducts = useMemo(
    () => storefrontProducts.filter((p) => p.isPromotion && p.promoPrice && p.promoPrice < p.salePrice),
    [storefrontProducts]
  );

  const newProducts = useMemo(
    () =>
      resolveNewArrivalProducts(
        storefrontProducts,
        config.newArrivalIds || [],
        config.autoLatestArrivals !== false
      ),
    [storefrontProducts, config.newArrivalIds, config.autoLatestArrivals]
  );

  const whatsappDisplay = useMemo(
    () => formatWhatsAppDisplay(config.whatsappNumber),
    [config.whatsappNumber]
  );

  const bestSellerProducts = useMemo(() => {
    const marked = storefrontProducts.filter((p) => p.isBestSeller);
    if (marked.length > 0) return marked;
    if (isStandaloneClientMode) {
      return storefrontProducts.slice(0, 8);
    }
    // Fallback dinâmico baseado em contagem nos pedidos existentes (apenas no painel interno)
    const counts = new Map<string, number>();
    for (const o of orders) {
      if (o.orderStatus === 'cancelado' || o.status === 'cancelled') continue;
      for (const it of o.items || []) {
        if (it.productId) counts.set(it.productId, (counts.get(it.productId) || 0) + (Number(it.quantity) || 1));
      }
    }
    return [...storefrontProducts]
      .sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0))
      .slice(0, 8);
  }, [isStandaloneClientMode, storefrontProducts, orders]);

  // Categorias com imagem representativa e contagem
  const categories = useMemo(() => {
    const map = new Map<string, { name: string; count: number; photoUrl?: string }>();
    for (const p of storefrontProducts) {
      const cat = p.category || 'Geral';
      const cur = map.get(cat);
      if (!cur) {
        map.set(cat, { name: cat, count: 1, photoUrl: p.photoUrl });
      } else {
        cur.count += 1;
        if (!cur.photoUrl && p.photoUrl) cur.photoUrl = p.photoUrl;
      }
    }
    return Array.from(map.values());
  }, [storefrontProducts]);

  // Catálogo contínuo completo (página corrida até o último produto, sem paginação!)
  const continuousCatalogProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = storefrontProducts.filter((p) => {
      const matchesCat = selectedCategory === 'all' || p.category === selectedCategory;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => {
        const pa = computeStorefrontUnitPrice(a, a.isPromotion && a.promoPrice ? a.promoPrice : a.salePrice, 'unidade').unitPrice;
        const pb = computeStorefrontUnitPrice(b, b.isPromotion && b.promoPrice ? b.promoPrice : b.salePrice, 'unidade').unitPrice;
        return pa - pb;
      });
    }
    if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => {
        const pa = computeStorefrontUnitPrice(a, a.isPromotion && a.promoPrice ? a.promoPrice : a.salePrice, 'unidade').unitPrice;
        const pb = computeStorefrontUnitPrice(b, b.isPromotion && b.promoPrice ? b.promoPrice : b.salePrice, 'unidade').unitPrice;
        return pb - pa;
      });
    }
    if (sortBy === 'name_asc') {
      return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    }
    return list;
  }, [storefrontProducts, selectedCategory, searchTerm, sortBy]);

  const cartStats = useMemo(() => {
    let totalItems = 0;
    let totalPieces = 0;
    let totalDozens = 0;
    let totalAmount = 0;
    for (const item of cart) {
      totalItems += item.quantity;
      const pcs = item.quantity * item.packQuantity;
      totalPieces += pcs;
      if (item.unit === 'duzia') totalDozens += item.quantity;
      totalAmount += item.quantity * item.effectiveUnitPrice;
    }
    return {
      linesCount: cart.length,
      totalItems,
      totalPieces,
      totalDozens,
      totalAmount: Number(totalAmount.toFixed(2)),
    };
  }, [cart]);

  const minOrderCheck = useMemo(
    () =>
      checkStorefrontMinimumOrder({
        totalPieces: cartStats.totalPieces,
        totalAmount: cartStats.totalAmount,
        minOrderPieces: config.minOrderPieces,
        minOrderAmount: config.minOrderAmount,
      }),
    [cartStats.totalPieces, cartStats.totalAmount, config.minOrderPieces, config.minOrderAmount]
  );

  const getBannersForPlacement = (placement: StorefrontBannerPlacement): StorefrontBanner[] => {
    return (config.banners || [])
      .filter((b) => b.active && b.placement === placement)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  };

  const handleOpenQuickBuy = (prod: PublicStorefrontProduct) => {
    setQuickBuyProduct(prod);
  };

  const handleAddToCart = (
    prod: PublicStorefrontProduct,
    unit: SalesUnit,
    quantity: number
  ) => {
    const baseEffective = prod.isPromotion && prod.promoPrice ? prod.promoPrice : prod.salePrice;
    const regularComputed = computeStorefrontUnitPrice(prod, prod.salePrice, unit);
    const effectiveComputed = computeStorefrontUnitPrice(prod, baseEffective, unit);

    const key = `${prod.id}__${unit}`;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) =>
          c.key === key ? { ...c, quantity: c.quantity + quantity } : c
        );
      }
      return [
        ...prev,
        {
          key,
          product: prod,
          unit,
          packQuantity: effectiveComputed.packQuantity,
          quantity,
          unitPrice: regularComputed.unitPrice,
          effectiveUnitPrice: effectiveComputed.unitPrice,
        },
      ];
    });
    setJustAddedId(prod.id);
    setTimeout(() => setJustAddedId((cur) => (cur === prod.id ? null : cur)), 1400);
  };

  const showCartToast = (message: string) => {
    setCartToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setCartToastMessage(null);
    }, 2400);
  };

  const handleRepeatOrder = (order: Order) => {
    const productMap = new Map(storefrontProducts.map((p) => [p.id, p]));
    let addedCount = 0;
    for (const item of order.items || []) {
      const matched =
        (item.productId && productMap.get(item.productId)) ||
        storefrontProducts.find((p) => p.code.toLowerCase() === String(item.code || '').toLowerCase());
      if (!matched) continue;
      const unit: SalesUnit =
        item.unit === 'unidade' || item.unit === 'dezena' || item.unit === 'duzia'
          ? item.unit
          : matched.salesUnit === 'unidade'
          ? 'unidade'
          : 'duzia';
      const qty = Math.max(1, Number(item.quantity) || 1);
      handleAddToCart(matched, unit, qty);
      addedCount += 1;
    }
    if (addedCount > 0) {
      setCompletedOrderInfo(null);
      setIsCartOpen(true);
    } else {
      showCartToast('Os produtos deste pedido não estão mais ativos no catálogo.');
    }
  };

  const handleUpdateCartQty = (key: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.key !== key));
      return;
    }
    setCart((prev) => prev.map((c) => (c.key === key ? { ...c, quantity: nextQty } : c)));
  };

  const handleSaveConfig = async (nextConfig: ExtendedStorefrontConfig) => {
    if (isStandaloneClientMode) return;
    setConfig(nextConfig);
    saveLocalStorefrontConfig(nextConfig);
    if (user) {
      try {
        await publishStorefrontToFirestore(user.uid, nextConfig, products);
      } catch (err) {
        console.warn('Could not sync storefront to Firestore:', err);
      }
    }
  };

  const handleUpdateProductPhoto = async (productId: string, photoUrl: string) => {
    if (isStandaloneClientMode || !sales?.updateProduct) return;
    // sales.updateProduct já sincroniza o catálogo da vitrine pública no Firestore automaticamente
    await sales.updateProduct(productId, { photoUrl });
    setLightboxProduct((cur) => (cur && cur.id === productId ? { ...cur, photoUrl } : cur));
    setQuickBuyProduct((cur) => (cur && cur.id === productId ? { ...cur, photoUrl } : cur));
  };

  const handleCardQuickPhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    productId: string
  ) => {
    if (isStandaloneClientMode) return;
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId(productId);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'products',
        itemId: productId,
        preset: 'product',
      });
      await handleUpdateProductPhoto(productId, uploaded.url);
    } catch (err) {
      console.warn('Could not upload product image:', err);
    } finally {
      setUploadingPhotoId(null);
      e.target.value = '';
    }
  };

  const handleCopyClientLink = () => {
    const url = `${window.location.origin}/?loja=${encodeURIComponent(SHARED_VITRINE_ID)}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    });
  };

  const handleScrollCarousel = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
    if (!ref.current) return;
    ref.current.scrollBy({ left: dir * 340, behavior: 'smooth' });
  };

  const handleSelectCategory = (catName: string) => {
    setSelectedCategory(catName);
    const el = document.getElementById('catalogo');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openExternalLink = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleBannerAction = (target?: string) => {
    if (!target) return;
    if (target === 'whatsapp') {
      openExternalLink(buildAttendeeWhatsAppUrl(undefined, config.whatsappNumber));
      return;
    }
    if (target.startsWith('#')) {
      const el = document.getElementById(target.slice(1));
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleFinishOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) {
      setCheckoutError('Sua sacola está vazia. Adicione ao menos 1 produto.');
      return;
    }
    if (!minOrderCheck.isMet && minOrderCheck.message) {
      setCheckoutError(minOrderCheck.message);
      return;
    }
    const validationError = validateStorefrontCheckout({
      name: custName,
      phone: custPhone,
      city: custCity,
      deliveryType: custDeliveryType,
      address: custAddress,
      excursionVehicleType: custExcursionVehicleType,
      excursionName: custExcursionName,
    });
    if (validationError) {
      setCheckoutError(validationError);
      return;
    }

    const formattedDeliveryAddress = formatStorefrontDeliveryAddress({
      deliveryType: custDeliveryType,
      address: custAddress,
      excursionVehicleType: custExcursionVehicleType,
      excursionName: custExcursionName,
      excursionSector: custExcursionSector,
      excursionSpot: custExcursionSpot,
    });

    setIsSubmittingOrder(true);
    setCheckoutError('');

    try {
      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const targetStoreId = publicStoreId && publicStoreId !== '1' ? publicStoreId : SHARED_VITRINE_ID;

      const buildFallbackOrderPayload = async (): Promise<Omit<Order, 'id' | 'userId' | 'createdAt' | 'updatedAt'>> => {
        const nextNum =
          !isStandaloneClientMode && user && sales?.reserveNextOrderNumber
            ? await sales.reserveNextOrderNumber()
            : !isStandaloneClientMode && typeof sales?.getNextOrderNumber === 'function' && orders.length > 0
            ? sales.getNextOrderNumber()
            : String(Math.floor(2000 + (Date.now() % 7999)));

        const orderItems: OrderItem[] = cart.map((c) => {
          const pieces = c.quantity * c.packQuantity;
          const pricingBasis: PricingBasis =
            c.unit === 'unidade' ? 'piece' : c.unit === 'dezena' ? 'ten' : 'dozen';
          const pricePerPiece =
            c.packQuantity > 0 ? Number((c.effectiveUnitPrice / c.packQuantity).toFixed(2)) : c.effectiveUnitPrice;
          const pricePerDozen = Number((pricePerPiece * 12).toFixed(2));
          return {
            productId: c.product.id,
            code: c.product.code,
            name: c.product.name,
            unit: c.unit,
            packQuantity: c.packQuantity,
            quantity: c.quantity,
            totalPieces: pieces,
            pricingBasis,
            pricePerPiece,
            pricePerDozen,
            unitPrice: c.effectiveUnitPrice,
            subtotal: Number((c.quantity * c.effectiveUnitPrice).toFixed(2)),
            priceTier: 'lojista',
          };
        });

        return {
          source: 'vitrine',
          orderNumber: nextNum,
          orderDate: todayIso,
          clientShortName: custName.trim(),
          clientName: custName.trim(),
          clientPhone: custPhone.trim(),
          clientCity: custCity.trim(),
          representativeCompany: 'Seu Fornecedor',
          supplierName: 'Importador',
          deliveryAddress: formattedDeliveryAddress,
          deliveryAddressText: `${formattedDeliveryAddress} - ${custCity.trim()}`,
          items: orderItems,
          itemsCount: orderItems.length,
          totalDozens: cartStats.totalDozens,
          totalPieces: cartStats.totalPieces,
          subtotalAmount: cartStats.totalAmount,
          totalAmount: cartStats.totalAmount,
          ...(custDeliveryType === 'excursao'
            ? {
                operationalCost: EXCURSION_OPERATIONAL_FEE,
                operationalCostCategory: EXCURSION_OPERATIONAL_FEE_CATEGORY,
                operationalCostNotes: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
              }
            : {}),
          priceTier: 'lojista',
          orderStatus: 'registrado',
          financialStatus: 'a_conferir',
          paymentTerms: custPayment,
          notes: [
            'Pedido realizado pelo cliente no Site de Vendas.',
            custNotes.trim() ? `Obs: ${custNotes.trim()}` : '',
          ]
            .filter(Boolean)
            .join(' '),
        };
      };

      let fullOrder: Order | null = null;

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (!isStandaloneClientMode && user) {
          const token = await user.getIdToken().catch(() => null);
          if (token) {
            headers.Authorization = `Bearer ${token}`;
          }
        }

        const apiRes = await fetch('/api/storefront/orders', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            storeId: targetStoreId,
            customer: {
              name: custName.trim(),
              phone: custPhone.trim(),
              city: custCity.trim(),
              deliveryAddress: formattedDeliveryAddress,
              paymentTerms: custPayment,
              notes: custNotes.trim(),
            },
            items: cart.map((c) => ({
              productId: c.product.id,
              unit: c.unit,
              quantity: c.quantity,
            })),
          }),
        });

        if (apiRes.ok) {
          const apiData = (await apiRes.json()) as {
            success?: boolean;
            mode?: 'direct_panel' | 'queued_for_panel';
            order?: Order;
          };
          if (apiData?.success && apiData.order) {
            fullOrder = apiData.order;
          }
        } else if (apiRes.status === 400) {
          const errJson = (await apiRes.json().catch(() => ({}))) as { error?: string };
          if (errJson?.error) {
            setCheckoutError(errJson.error);
            return;
          }
        }
      } catch {
        // Fallback offline/resiliência: segue abaixo para gravação local/WhatsApp
      }

      if (!fullOrder) {
        const orderPayload = await buildFallbackOrderPayload();
        let createdId = `vitrine_${Date.now()}`;
        if (!isStandaloneClientMode && user && sales?.addOrder) {
          try {
            createdId = await sales.addOrder(orderPayload);
          } catch (err) {
            console.warn('Could not save storefront order to SalesContext:', err);
          }
        }
        fullOrder = {
          ...orderPayload,
          id: createdId,
          userId: (!isStandaloneClientMode && user?.uid) || 'cliente_vitrine',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      }

      // Salva histórico local do cliente (visível em "Meus Pedidos")
      const nextSavedOrders = saveStorefrontOrderToHistory(fullOrder);
      setSavedOrders(nextSavedOrders);

      // Gera e baixa automaticamente o PDF do Pedido (carregando o gerador sob demanda)
      const { generateOrderNotePdfFile } = await import('../lib/orderNotePdf');
      const { fileName, blob } = generateOrderNotePdfFile(fullOrder, undefined, undefined, true);

      // Monta o alerta do WhatsApp para o número configurado da loja
      const whatsappUrl = buildStorefrontWhatsAppOrderAlert(
        fullOrder,
        fileName,
        {
          name: custName.trim(),
          phone: custPhone.trim(),
          city: custCity.trim(),
          deliveryAddress: formattedDeliveryAddress,
          paymentTerms: custPayment,
          notes: custNotes.trim(),
        },
        config.whatsappNumber
      );

      setCompletedOrderInfo({
        order: fullOrder,
        pdfFileName: fileName,
        pdfBlob: blob,
        whatsappUrl,
      });
      setCart([]);
      setCustNotes('');
    } catch (err: any) {
      setCheckoutError(err?.message || 'Erro ao finalizar pedido. Tente novamente.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleSharePdfWithWhatsApp = async () => {
    if (!completedOrderInfo) return;
    const pdfFile = new File([completedOrderInfo.pdfBlob], completedOrderInfo.pdfFileName, {
      type: 'application/pdf',
    });
    const navAny = navigator as any;
    if (navAny.share && navAny.canShare && navAny.canShare({ files: [pdfFile] })) {
      try {
        await navAny.share({
          title: `Pedido #${completedOrderInfo.order.orderNumber} - Seu Fornecedor`,
          text: `Pedido #${completedOrderInfo.order.orderNumber} finalizado no catálogo online. Total: ${formatCurrency(completedOrderInfo.order.totalAmount)}`,
          files: [pdfFile],
        });
        return;
      } catch {
        // fallback to wa.me below if cancelled/unsupported
      }
    }
    openExternalLink(completedOrderInfo.whatsappUrl);
  };

  const renderBannerSlot = (placement: StorefrontBannerPlacement) => {
    const slotBanners = getBannersForPlacement(placement);
    if (slotBanners.length === 0) return null;

    return (
      <section className="space-y-4">
        {slotBanners.map((b) => (
          <div
            key={b.id}
            className="relative w-full rounded-[24px] overflow-hidden border border-[var(--border-hairline)] bg-[#0B192C] shadow-lg min-h-[195px] sm:min-h-[270px] lg:min-h-[320px] flex items-end sm:items-center"
          >
            <img
              src={b.imageUrl}
              alt={b.title}
              referrerPolicy="no-referrer"
              loading={placement === 'top' ? 'eager' : 'lazy'}
              decoding="async"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t sm:bg-gradient-to-r from-[#0B192C]/92 via-[#0B192C]/62 to-[#0B192C]/20" />
            <div className="relative z-10 p-5 sm:p-8 lg:p-12 max-w-2xl space-y-3 text-white">
              <h2 className="text-xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-balance leading-tight">
                {b.title}
              </h2>
              {b.subtitle && (
                <p className="text-xs sm:text-sm text-slate-200/90 leading-relaxed max-w-xl">
                  {b.subtitle}
                </p>
              )}
              {b.ctaText && (
                <div className="pt-1.5">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => handleBannerAction(b.ctaTarget)}
                    className="px-6 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs sm:text-sm shadow-lg shadow-cyan-500/25 transition-all cursor-pointer whitespace-nowrap active:scale-[0.98]"
                  >
                    {b.ctaText}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
      </section>
    );
  };

  const renderProductCard = (prod: PublicStorefrontProduct, compactOverlayButton = false) => {
    const basePrice = prod.salePrice;
    const isPromo = Boolean(prod.isPromotion && prod.promoPrice && prod.promoPrice < basePrice);
    const activePrice = isPromo && prod.promoPrice ? prod.promoPrice : basePrice;
    const piecePriceInfo = computeStorefrontUnitPrice(prod, activePrice, 'unidade');
    const dozenPriceInfo = computeStorefrontUnitPrice(prod, activePrice, 'duzia');
    const basePiecePriceInfo = computeStorefrontUnitPrice(prod, basePrice, 'unidade');
    const inCartQty = cart
      .filter((c) => c.product.id === prod.id)
      .reduce((s, c) => s + c.quantity, 0);

    return (
      <motion.article
        key={prod.id}
        whileHover={{ y: -4 }}
        transition={{ duration: 0.2 }}
        className="group relative w-full min-w-0 rounded-[20px] sm:rounded-[24px] overflow-hidden bg-white border border-[var(--border-hairline)] hover:border-cyan-400/50 shadow-sm hover:shadow-xl hover:shadow-cyan-500/10 transition-all aspect-[3/4.9] sm:aspect-[3/4.35] flex flex-col justify-end"
      >
        {/* Foto em formato vertical ocupando praticamente o card inteiro */}
        <div
          className={`absolute inset-0 bg-white overflow-hidden ${
            prod.photoUrl ? 'cursor-zoom-in' : ''
          }`}
          onClick={() => {
            if (prod.photoUrl) {
              setLightboxProduct(prod);
            }
          }}
        >
          {prod.photoUrl ? (
            <img
              src={prod.photoUrl}
              alt={prod.name}
              referrerPolicy="no-referrer"
              loading="lazy"
              className="block w-full h-full object-contain object-top contrast-[1.03] saturate-[1.05] transition-transform duration-500 ease-out group-hover:scale-[1.04]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-b from-slate-100 to-slate-200 flex flex-col items-center justify-center pb-24 p-4 text-slate-400 gap-1.5">
              <Package className="w-9 h-9 sm:w-10 sm:h-10 text-slate-400" />
              <span className="font-mono text-xs font-bold text-slate-500">{prod.code}</span>
            </div>
          )}
        </div>

        {/* Controles Flutuantes no Topo (Promoção, Foto HD admin e Zoom) */}
        <div className="pointer-events-none absolute top-2 inset-x-2 sm:top-2.5 sm:inset-x-2.5 z-20 flex items-start justify-between gap-1.5">
          <div className="flex flex-col items-start gap-1 min-w-0">
            {isPromo && (
              <span className="pointer-events-auto px-2 sm:px-2.5 py-0.5 rounded-full bg-[#0B192C]/85 backdrop-blur-md text-cyan-300 border border-cyan-400/35 text-[9px] sm:text-[10px] font-semibold tracking-wider uppercase shadow-sm">
                Promoção
              </span>
            )}
            {!isClientView && user && (
              <label
                onClick={(e) => e.stopPropagation()}
                title="Enviar foto em Alta Definição (HD)"
                className="pointer-events-auto px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-[#0B192C]/85 hover:bg-[#0B192C] backdrop-blur-md text-white border border-cyan-400/30 text-[9px] sm:text-[10px] font-semibold flex items-center gap-1 shadow-sm opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <Camera className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-cyan-300 shrink-0" />
                <span className="truncate">{uploadingPhotoId === prod.id ? 'Enviando...' : 'Foto HD'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleCardQuickPhotoUpload(e, prod.id)}
                />
              </label>
            )}
          </div>

          {prod.photoUrl && (
            <button
              type="button"
              data-plain="true"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxProduct(prod);
              }}
              title="Ampliar foto do produto"
              aria-label={`Ampliar foto de ${prod.name}`}
              className="pointer-events-auto w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#0B192C]/75 hover:bg-[#0B192C] backdrop-blur-md text-white border border-white/20 shadow-sm flex items-center justify-center opacity-85 group-hover:opacity-100 transition-all cursor-zoom-in shrink-0"
            >
              <ZoomIn className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>
          )}
        </div>

        {/* Overlay Inferior Translúcido sobrepondo suavemente a base da foto */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full min-w-0 mt-auto pt-9 px-2 pb-2 sm:pt-12 sm:px-3.5 sm:pb-3.5 bg-gradient-to-t from-[#07111F]/96 via-[#0B192C]/88 via-70% to-transparent"
        >
          <div className="space-y-1.5 sm:space-y-2 min-w-0">
            <div className="space-y-0.5 min-w-0">
              <div className="text-[9px] sm:text-[10px] uppercase tracking-wider text-cyan-200/85 font-medium truncate">
                <span className="font-mono font-semibold text-white/95">{prod.code}</span>
                <span className="mx-1 opacity-60" aria-hidden="true">·</span>
                <span>{prod.category}</span>
              </div>
              <h3 className="text-[11px] sm:text-[13px] font-bold text-white uppercase leading-tight line-clamp-2 drop-shadow-xs">
                {prod.name}
              </h3>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end sm:justify-between gap-1 min-w-0">
              <div className="leading-none min-w-0">
                {isPromo && (
                  <div className="text-[9px] sm:text-[10px] text-slate-300/80 line-through num-tabular mb-0.5">
                    De {formatCurrency(basePiecePriceInfo.unitPrice)}
                  </div>
                )}
                <div className="flex items-baseline gap-1">
                  <span className="text-sm sm:text-lg font-bold text-white num-tabular tracking-tight">
                    {formatCurrency(piecePriceInfo.unitPrice)}
                  </span>
                  <span className="text-[10px] sm:text-[11px] font-medium text-slate-300">/pç</span>
                </div>
              </div>

              <span className="self-start sm:self-auto inline-flex items-center max-w-full rounded-full bg-cyan-400/18 backdrop-blur-sm border border-cyan-400/35 text-cyan-200 px-2 py-0.5 text-[9.5px] sm:text-[11px] font-semibold num-tabular truncate">
                Dz: {formatCurrency(dozenPriceInfo.unitPrice)}
              </span>
            </div>

            {!compactOverlayButton ? (
              <button
                type="button"
                data-plain="true"
                onClick={() => handleOpenQuickBuy(prod)}
                className={`w-full py-1.5 sm:py-2.5 px-2.5 sm:px-3 rounded-full font-semibold text-[11px] sm:text-xs transition-all cursor-pointer truncate active:scale-[0.98] ${
                  justAddedId === prod.id
                    ? 'bg-white text-slate-900 shadow-md'
                    : inCartQty > 0
                    ? 'bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-200 border border-cyan-400/45 backdrop-blur-md'
                    : 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-md shadow-cyan-500/25'
                }`}
              >
                {justAddedId === prod.id
                  ? 'Adicionado ✓'
                  : inCartQty > 0
                  ? `Na Sacola (${inCartQty}) · +`
                  : 'Comprar'}
              </button>
            ) : (
              <button
                type="button"
                data-plain="true"
                onClick={() => handleOpenQuickBuy(prod)}
                className="w-full py-1.5 sm:py-2 px-2.5 sm:px-3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-[11px] sm:text-xs shadow-md cursor-pointer truncate"
              >
                {justAddedId === prod.id ? 'Adicionado ✓' : 'Comprar'}
              </button>
            )}
          </div>
        </div>
      </motion.article>
    );
  };

  const checkoutInputClass =
    'bento-input w-full rounded-xl px-3 py-2 text-xs bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none';

  return (
    <div
      className={
        isClientView
          ? 'min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col'
          : 'max-w-7xl mx-auto overflow-x-clip space-y-5 pb-12 text-[var(--text-primary)]'
      }
    >
      {/* Barra Administrativa (visível apenas para o vendedor no painel) */}
      {!isStandaloneClientMode && (
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="text-white rounded-[22px] p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border border-cyan-400/20 shadow-lg shadow-slate-950/20"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {previewAsClient && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setPreviewAsClient(false)}
                className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar ao Painel</span>
              </button>
            )}
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-white truncate">
                Site de Vendas & Catálogo do Cliente
              </div>
              <div className="text-[11px] text-slate-300/80 truncate num-tabular">
                Pedidos enviados automaticamente com PDF para WhatsApp {whatsappDisplay}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsManagerOpen(true)}
                className="px-4 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-md shadow-cyan-500/20 transition-all"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Configurar Banners e Destaques</span>
              </button>
            )}

            <button
              type="button"
              data-plain="true"
              onClick={handleCopyClientLink}
              className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-cyan-300" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-cyan-300" />
              )}
              <span>{copiedLink ? 'Link Copiado!' : 'Copiar Link do Cliente'}</span>
            </button>

            {!previewAsClient && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setPreviewAsClient(true)}
                className="px-3.5 py-1.5 rounded-full bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Ver como Cliente</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Cabeçalho da Loja (Contrato limpo de 3 zonas) */}
      <header className="sticky top-0 z-30 bg-[var(--bg-card)]/90 backdrop-blur-md border-b sm:border border-[var(--border-hairline)] px-3 sm:px-6 py-3 rounded-none sm:rounded-[22px] shadow-xs">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 lg:gap-8">
          {/* Zona 1: Marca */}
          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="#promocoes"
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
            >
              <span className="w-9 h-9 rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-bold text-sm flex items-center justify-center shadow-sm shadow-cyan-500/25">
                SF
              </span>
              <span className="text-base sm:text-lg font-bold tracking-tight text-[var(--text-primary)] truncate max-w-[140px] sm:max-w-none">
                {config.storeName || 'Seu Fornecedor'}
              </span>
            </a>
          </div>

          {/* Zona 2: Links concisos de seção */}
          <nav className="hidden lg:flex items-center gap-5 text-xs font-semibold text-[var(--text-secondary)]">
            <a href="#promocoes" className="hover:text-cyan-500 transition-colors whitespace-nowrap shrink-0">
              Promoções
            </a>
            <a href="#categorias" className="hover:text-cyan-500 transition-colors whitespace-nowrap shrink-0">
              Categorias
            </a>
            <a href="#novidades" className="hover:text-cyan-500 transition-colors whitespace-nowrap shrink-0">
              Novidades
            </a>
            <a href="#mais-vendidos" className="hover:text-cyan-500 transition-colors whitespace-nowrap shrink-0">
              Mais Vendidos
            </a>
            <a href="#catalogo" className="hover:text-cyan-500 transition-colors whitespace-nowrap shrink-0">
              Catálogo
            </a>
          </nav>

          {/* Zona 3: Busca rápida + Meus Pedidos + Sacola */}
          <div className="flex items-center gap-2 flex-1 md:flex-initial justify-end">
            <div className="relative flex-1 max-w-[240px] hidden sm:block">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setSearchTerm('');
                }}
                placeholder="Buscar produto ou código..."
                className="bento-input w-full rounded-full pl-9 pr-8 py-1.5 text-xs border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
              {isSearchActive && (
                <button
                  type="button"
                  data-plain="true"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {savedOrders.length > 0 && (
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsMyOrdersOpen(true)}
                title="Ver meus pedidos salvos"
                aria-label={`Meus Pedidos (${savedOrders.length})`}
                className="px-3 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
              >
                <ClipboardList className="w-4 h-4 text-cyan-500" />
                <span className="hidden md:inline">Meus Pedidos</span>
                <span className="num-tabular text-cyan-500 font-bold">({savedOrders.length})</span>
              </button>
            )}

            <button
              type="button"
              data-plain="true"
              onClick={() => setIsCartOpen(true)}
              className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 shadow-md shadow-cyan-500/20 transition-all active:scale-[0.98]"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="num-tabular">Sacola ({cartStats.totalItems})</span>
              {cartStats.totalAmount > 0 && (
                <span className="hidden sm:inline num-tabular border-l border-white/25 pl-2">
                  {formatCurrency(cartStats.totalAmount)}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Busca Mobile compacta */}
        <div className="mt-2.5 sm:hidden relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchTerm('');
              } else if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              }
            }}
            placeholder="Buscar produto, código ou categoria..."
            className="bento-input w-full rounded-full pl-9 pr-9 py-2 text-xs border border-[var(--border-hairline)] bg-[var(--bg-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          {isSearchActive && (
            <button
              type="button"
              data-plain="true"
              onClick={() => setSearchTerm('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Corpo Principal da Vitrine */}
      <div
        className={`max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-10 flex-1 ${
          cart.length > 0 ? 'pb-24 sm:pb-6' : ''
        }`}
      >
        {isLoadingPublicStorefront ? (
          <div className="space-y-8 animate-pulse" aria-label="Carregando catálogo da loja">
            <div className="w-full rounded-[24px] bg-[var(--bg-card)] border border-[var(--border-hairline)] h-[200px] sm:h-[280px]" />
            <div className="space-y-4">
              <div className="h-6 w-48 rounded-full bg-[var(--bg-card)]" />
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="w-full min-w-0 rounded-[20px] sm:rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-card)] aspect-[3/4.9] sm:aspect-[3/4.35] p-3 flex flex-col justify-end gap-2"
                  >
                    <div className="h-3 w-20 rounded-full bg-[var(--bg-subtle)]" />
                    <div className="h-4 w-full rounded-full bg-[var(--bg-subtle)]" />
                    <div className="h-5 w-24 rounded-full bg-[var(--bg-subtle)]" />
                    <div className="h-8 w-full rounded-full bg-[var(--bg-subtle)]" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {!isSearchActive && (
              <>
                {/* Faixa compacta de avisos no topo */}
                {config.notices && config.notices.length > 0 && (
                  <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] px-4 py-2.5 text-[11px] text-[var(--text-secondary)]">
                    {/* Mobile */}
                    <div className="sm:hidden space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-[var(--text-primary)] truncate">
                          {config.notices[0]}
                        </p>
                        {config.notices.length > 1 && (
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => setNoticesExpanded((v) => !v)}
                            className="text-[11px] font-semibold text-cyan-500 flex items-center gap-0.5 shrink-0 cursor-pointer whitespace-nowrap"
                          >
                            <span>
                              {noticesExpanded ? 'Ocultar' : `Avisos (${config.notices.length})`}
                            </span>
                            {noticesExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                      {noticesExpanded && (
                        <ul className="space-y-1 pt-1.5 border-t border-[var(--border-hairline)] list-disc list-inside text-[var(--text-secondary)] leading-relaxed">
                          {config.notices.map((notice, i) => (
                            <li key={i}>{notice}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {/* Desktop */}
                    <div className="hidden sm:flex flex-wrap items-center gap-x-2.5 gap-y-1 font-medium text-[var(--text-secondary)] leading-relaxed">
                      {config.notices.map((notice, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && (
                            <span className="text-[var(--text-muted)]" aria-hidden="true">
                              ·
                            </span>
                          )}
                          <span>{notice}</span>
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                )}

                {/* BANNERS DO TOPO */}
                {renderBannerSlot('top')}

                {/* 1. SEÇÃO DE PROMOÇÕES */}
                <section id="promocoes" className="space-y-4 scroll-mt-24">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight">
                        Promoções em Destaque
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Ofertas especiais no atacado · Condições válidas enquanto durar o estoque
                      </p>
                    </div>
                    {promoProducts.length > 0 && (
                      <div className="hidden sm:flex items-center gap-1.5">
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => handleScrollCarousel(promoScrollRef, -1)}
                          aria-label="Rolar promoções para esquerda"
                          className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => handleScrollCarousel(promoScrollRef, 1)}
                          aria-label="Rolar promoções para direita"
                          className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {promoProducts.length === 0 ? (
                    <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-6 text-center text-xs text-[var(--text-secondary)]">
                      Nenhuma promoção cadastrada no momento. Confira o catálogo completo abaixo.
                    </div>
                  ) : (
                    <div
                      ref={promoScrollRef}
                      className="grid grid-flow-col auto-cols-[64%] sm:auto-cols-[44%] md:auto-cols-[31%] lg:auto-cols-[24%] gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x no-scrollbar"
                    >
                      {promoProducts.map((prod) => (
                        <div key={prod.id} className="snap-start min-w-0">
                          {renderProductCard(prod)}
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* BANNER ENTRE PROMOÇÕES E CATEGORIAS */}
                {renderBannerSlot('after_promos')}

                {/* 2. SEÇÃO DE CATEGORIAS (FILEIRA ÚNICA HORIZONTAL COM INDICADOR DESLIZANTE) */}
                <section id="categorias" className="space-y-3.5 scroll-mt-24">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight">
                        Categorias
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Navegue por departamento
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="num-tabular">
                          {categories.length} {categories.length === 1 ? 'linha' : 'linhas'}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {selectedCategory !== 'all' && (
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => handleSelectCategory('all')}
                          className="text-xs font-semibold text-cyan-500 hover:underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                        >
                          Ver todo o catálogo
                        </button>
                      )}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => handleScrollCarousel(catScrollRef, -1)}
                          aria-label="Rolar categorias para esquerda"
                          className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => handleScrollCarousel(catScrollRef, 1)}
                          aria-label="Rolar categorias para direita"
                          className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div
                    ref={catScrollRef}
                    className="flex items-stretch gap-3 overflow-x-auto py-1 pb-2 no-scrollbar snap-x scroll-smooth"
                  >
                    {/* Seletor Todo Catálogo */}
                    <button
                      type="button"
                      data-plain="true"
                      aria-pressed={selectedCategory === 'all'}
                      onClick={() => handleSelectCategory('all')}
                      className={`relative group shrink-0 snap-start w-[216px] sm:w-[232px] min-h-[60px] sm:min-h-[64px] rounded-full p-1.5 pr-4 flex items-center gap-3 text-left cursor-pointer border transition-colors ${
                        selectedCategory === 'all'
                          ? 'text-white border-cyan-400/35'
                          : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-cyan-400/40'
                      }`}
                    >
                      {selectedCategory === 'all' && (
                        <motion.span
                          layoutId="storefront-category-pill"
                          transition={PILL_SPRING}
                          style={{ background: 'var(--bg-anchor)' }}
                          className="absolute inset-0 rounded-full shadow-md shadow-cyan-500/15"
                        />
                      )}
                      <div
                        className={`relative z-10 w-11 h-11 sm:w-12 sm:h-12 rounded-full shrink-0 flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
                          selectedCategory === 'all'
                            ? 'bg-gradient-to-br from-cyan-500 to-blue-600 text-white'
                            : 'bg-cyan-500/12 text-cyan-500 border border-cyan-500/20'
                        }`}
                      >
                        <LayoutGrid className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <div className="relative z-10 min-w-0 flex-1">
                        <span
                          className={`text-xs sm:text-[13px] font-bold block leading-tight truncate ${
                            selectedCategory === 'all'
                              ? 'text-white'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          Todo Catálogo
                        </span>
                        <span
                          className={`text-[11px] font-medium block num-tabular mt-0.5 ${
                            selectedCategory === 'all'
                              ? 'text-cyan-300'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {storefrontProducts.length}{' '}
                          {storefrontProducts.length === 1 ? 'item' : 'itens'}
                        </span>
                      </div>
                    </button>

                    {categories.map((cat) => {
                      const isSelected = selectedCategory === cat.name;
                      return (
                        <button
                          key={cat.name}
                          type="button"
                          data-plain="true"
                          aria-pressed={isSelected}
                          onClick={() => handleSelectCategory(cat.name)}
                          className={`relative group shrink-0 snap-start w-[216px] sm:w-[232px] min-h-[60px] sm:min-h-[64px] rounded-full p-1.5 pr-4 flex items-center gap-3 text-left cursor-pointer border transition-colors ${
                            isSelected
                              ? 'text-white border-cyan-400/35'
                              : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[var(--border-hairline)] hover:border-cyan-400/40'
                          }`}
                        >
                          {isSelected && (
                            <motion.span
                              layoutId="storefront-category-pill"
                              transition={PILL_SPRING}
                              style={{ background: 'var(--bg-anchor)' }}
                              className="absolute inset-0 rounded-full shadow-md shadow-cyan-500/15"
                            />
                          )}
                          <div
                            className={`relative z-10 w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden shrink-0 flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
                              isSelected
                                ? 'bg-white ring-2 ring-cyan-400'
                                : 'bg-white/95 ring-1 ring-[var(--border-hairline)] group-hover:ring-cyan-400/60'
                            }`}
                          >
                            {cat.photoUrl ? (
                              <img
                                src={cat.photoUrl}
                                alt={cat.name}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="w-full h-full bg-gradient-to-br from-cyan-500 to-blue-600 text-white font-bold text-[11px] flex items-center justify-center">
                                {cat.name.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                          </div>
                          <div className="relative z-10 min-w-0 flex-1">
                            <span
                              className={`text-xs sm:text-[13px] font-bold block leading-tight truncate ${
                                isSelected ? 'text-white' : 'text-[var(--text-primary)]'
                              }`}
                            >
                              {cat.name}
                            </span>
                            <span
                              className={`text-[11px] font-medium block num-tabular mt-0.5 ${
                                isSelected ? 'text-cyan-300' : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {cat.count} {cat.count === 1 ? 'item' : 'itens'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* BANNER ENTRE CATEGORIAS E NOVIDADES */}
                {renderBannerSlot('after_categories')}

                {/* 3. SEÇÃO DE NOVIDADES */}
                <section id="novidades" className="space-y-4 scroll-mt-24">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight">
                        Novidades
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Lançamentos recentes adicionados ao catálogo
                      </p>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => handleScrollCarousel(newScrollRef, -1)}
                        aria-label="Rolar novidades para esquerda"
                        className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => handleScrollCarousel(newScrollRef, 1)}
                        aria-label="Rolar novidades para direita"
                        className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={newScrollRef}
                    className="grid grid-flow-col auto-cols-[64%] sm:auto-cols-[44%] md:auto-cols-[31%] lg:auto-cols-[24%] gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x no-scrollbar"
                  >
                    {newProducts.map((prod) => (
                      <div key={prod.id} className="snap-start min-w-0">
                        {renderProductCard(prod)}
                      </div>
                    ))}
                  </div>
                </section>

                {/* BANNER ENTRE NOVIDADES E MAIS VENDIDOS */}
                {renderBannerSlot('after_new')}

                {/* 4. SEÇÃO DE MAIS VENDIDOS */}
                <section id="mais-vendidos" className="space-y-4 scroll-mt-24">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight">
                        Mais Vendidos
                      </h2>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        Os campeões de giro escolhidos pelos nossos clientes
                      </p>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5">
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => handleScrollCarousel(bestScrollRef, -1)}
                        aria-label="Rolar mais vendidos para esquerda"
                        className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => handleScrollCarousel(bestScrollRef, 1)}
                        aria-label="Rolar mais vendidos para direita"
                        className="w-9 h-9 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-400/40 flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={bestScrollRef}
                    className="grid grid-flow-col auto-cols-[64%] sm:auto-cols-[44%] md:auto-cols-[31%] lg:auto-cols-[24%] gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x no-scrollbar"
                  >
                    {bestSellerProducts.map((prod) => (
                      <div key={prod.id} className="snap-start min-w-0">
                        {renderProductCard(prod)}
                      </div>
                    ))}
                  </div>
                </section>

                {/* BANNER ANTES DO CATÁLOGO CONTÍNUO */}
                {renderBannerSlot('after_bestsellers')}
              </>
            )}

            {/* 5. CATÁLOGO COMPLETO EM PÁGINA CORRIDA */}
            <section id="catalogo" className="space-y-5 scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight">
                    {isSearchActive ? `Resultados para "${searchTerm.trim()}"` : 'Produtos'}
                  </h2>
                  <span className="text-xs text-[var(--text-secondary)] num-tabular">
                    {continuousCatalogProducts.length}{' '}
                    {continuousCatalogProducts.length === 1
                      ? 'produto encontrado'
                      : 'produtos disponíveis'}
                  </span>
                  {isSearchActive && (
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setSearchTerm('')}
                      style={{ background: 'var(--bg-anchor)' }}
                      className="px-3 py-1 rounded-full text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer border border-cyan-400/25"
                    >
                      <span>Limpar busca</span>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                  {selectedCategory !== 'all' && (
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setSelectedCategory('all')}
                      className="px-3 py-1 rounded-full bg-cyan-500/12 text-cyan-500 border border-cyan-500/25 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <span>{selectedCategory}</span>
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="store-sort" className="text-xs font-medium text-[var(--text-secondary)]">
                    Ordenar:
                  </label>
                  <select
                    id="store-sort"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="bento-input rounded-full px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] border border-[var(--border-hairline)] bg-[var(--bg-card)] cursor-pointer outline-none"
                  >
                    <option value="relevance">Padrão do Catálogo</option>
                    <option value="price_asc">Menor Preço</option>
                    <option value="price_desc">Maior Preço</option>
                    <option value="name_asc">Ordem Alfabética (A-Z)</option>
                  </select>
                </div>
              </div>

              {continuousCatalogProducts.length === 0 ? (
                <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-10 text-center space-y-3">
                  <p className="text-sm font-bold text-[var(--text-primary)]">
                    Nenhum produto encontrado para o filtro atual.
                  </p>
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => {
                      setSearchTerm('');
                      setSelectedCategory('all');
                    }}
                    className="px-5 py-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold cursor-pointer shadow-md shadow-cyan-500/20"
                  >
                    Mostrar Todos os Produtos
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                  {continuousCatalogProducts.map((prod) => renderProductCard(prod))}
                </div>
              )}
            </section>

            {/* BANNERS DO RODAPÉ */}
            {!isSearchActive && renderBannerSlot('footer')}

            {/* CARD ÂNCORA DE ATENDIMENTO NO FINAL DA PÁGINA */}
            <section
              style={{ background: 'var(--bg-anchor)' }}
              className="rounded-[24px] border border-cyan-400/20 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5 shadow-xl shadow-slate-950/20 text-white"
            >
              <div className="space-y-1.5 max-w-xl">
                <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
                  Precisa de ajuda com seu pedido ou quer falar com nossa equipe?
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Nosso atendimento comercial está pronto para tirar dúvidas sobre grades, cores, estoque e prazos de envio pelo WhatsApp{' '}
                  <span className="text-cyan-300 font-semibold num-tabular">{whatsappDisplay}</span>.
                </p>
              </div>
              <a
                href={buildAttendeeWhatsAppUrl(undefined, config.whatsappNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2.5 shrink-0 shadow-lg shadow-cyan-500/25 transition-all whitespace-nowrap"
              >
                <MessageCircle className="w-5 h-5" />
                <span>Falar com o Atendente</span>
              </a>
            </section>
          </>
        )}
      </div>

      {/* Rodapé da Vitrine no modo cliente */}
      {isClientView && (
        <footer
          className={`mt-auto border-t border-[var(--border-hairline)] bg-[var(--bg-card)] px-4 sm:px-6 py-5 ${
            cart.length > 0 ? 'pb-20 sm:pb-5' : ''
          }`}
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--text-secondary)]">
            <div>
              <strong className="text-[var(--text-primary)]">
                {config.storeName || 'Seu Fornecedor'}
              </strong>
              <span className="mx-2" aria-hidden="true">·</span>
              <span className="num-tabular">Atendimento WhatsApp: {whatsappDisplay}</span>
            </div>
            <button
              type="button"
              data-plain="true"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="px-4 py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowUp className="w-3.5 h-3.5 text-cyan-500" />
              <span>Voltar ao topo</span>
            </button>
          </div>
        </footer>
      )}

      {/* Toast discreto de confirmação ao adicionar item */}
      {cartToastMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{ background: 'var(--bg-anchor)' }}
          className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-full text-white text-xs font-semibold shadow-xl border border-cyan-400/30 flex items-center gap-2 whitespace-nowrap animate-in fade-in"
        >
          <CheckCircle2 className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>{cartToastMessage}</span>
        </div>
      )}

      {/* Barra fixa discreta de sacola no celular */}
      {cart.length > 0 && !isCartOpen && !quickBuyProduct && !lightboxProduct && !isMyOrdersOpen && (
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="sm:hidden fixed bottom-0 inset-x-0 z-40 text-white border-t border-cyan-400/20 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] text-slate-300 font-medium num-tabular truncate">
                {cartStats.totalItems} {cartStats.totalItems === 1 ? 'item' : 'itens'} ·{' '}
                {cartStats.totalPieces} peças
                {custDeliveryType === 'excursao'
                  ? ` · +${formatCurrency(EXCURSION_OPERATIONAL_FEE)} excursão`
                  : ''}
              </div>
              <div className="text-sm font-bold text-white num-tabular">
                {formatCurrency(
                  cartStats.totalAmount +
                    (custDeliveryType === 'excursao' ? EXCURSION_OPERATIONAL_FEE : 0)
                )}
              </div>
            </div>
            <button
              type="button"
              data-plain="true"
              onClick={() => setIsCartOpen(true)}
              className="px-5 py-2.5 min-h-[44px] rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer shadow-md shadow-cyan-500/25 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Ver Sacola</span>
            </button>
          </div>
        </div>
      )}

      {/* Botão flutuante discreto do WhatsApp no modo cliente */}
      {isClientView && (
        <a
          href={buildAttendeeWhatsAppUrl(undefined, config.whatsappNumber)}
          target="_blank"
          rel="noopener noreferrer"
          title={`Falar com o atendente (${whatsappDisplay})`}
          aria-label="Falar com o atendente no WhatsApp"
          className={`fixed right-4 z-40 w-12 h-12 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/30 flex items-center justify-center transition-transform hover:scale-105 ${
            cart.length > 0 && !isCartOpen && !quickBuyProduct && !lightboxProduct && !isMyOrdersOpen
              ? 'bottom-20 sm:bottom-4'
              : 'bottom-4'
          }`}
        >
          <MessageCircle className="w-6 h-6" />
        </a>
      )}

      {/* Modal Rápido de Escolha de Unidade / Quantidade */}
      {quickBuyProduct && (
        <QuickBuyModal
          product={quickBuyProduct}
          allowSingleUnit={config.allowSingleUnit !== false}
          onClose={() => setQuickBuyProduct(null)}
          onOpenLightbox={(prod) => setLightboxProduct(prod)}
          onAddAndContinue={(prod, unit, qty) => {
            handleAddToCart(prod, unit, qty);
            setQuickBuyProduct(null);
            showCartToast(`"${prod.name}" adicionado à sacola`);
          }}
          onAddAndOpenCart={(prod, unit, qty) => {
            handleAddToCart(prod, unit, qty);
            setQuickBuyProduct(null);
            setIsCartOpen(true);
          }}
        />
      )}

      {/* Drawer Lateral da Sacola e Finalização do Pedido */}
      {isCartOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex justify-end animate-in fade-in"
          onClick={() => setIsCartOpen(false)}
        >
          <div
            className="bg-[var(--bg-card)] text-[var(--text-primary)] w-full max-w-lg h-[100dvh] flex flex-col shadow-2xl border-l border-[var(--border-strong)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header da Sacola (Anchor) */}
            <div
              style={{ background: 'var(--bg-anchor)' }}
              className="p-4 sm:p-5 border-b border-cyan-400/15 flex items-center justify-between gap-3 shrink-0 text-white"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold truncate">
                    {completedOrderInfo
                      ? `Pedido #${completedOrderInfo.order.orderNumber} Finalizado`
                      : 'Sua Sacola de Pedido'}
                  </h2>
                  <p className="text-xs text-slate-300/80 num-tabular truncate">
                    {completedOrderInfo
                      ? 'Nota em PDF gerada para envio ao atendimento'
                      : `${cartStats.totalItems} item(ns) · ${cartStats.totalPieces} peças`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                data-plain="true"
                onClick={() => {
                  setIsCartOpen(false);
                  setCompletedOrderInfo(null);
                }}
                aria-label="Fechar sacola"
                className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {completedOrderInfo ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-cyan-500/12 border border-cyan-500/25 space-y-2">
                    <div className="flex items-center gap-2 text-cyan-500 font-bold text-sm">
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                      <span>
                        Pedido #{completedOrderInfo.order.orderNumber} registrado com sucesso!
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      O PDF do pedido (<strong className="text-[var(--text-primary)]">{completedOrderInfo.pdfFileName}</strong>) foi baixado automaticamente. Clique abaixo para enviar o alerta e o PDF diretamente para o WhatsApp de atendimento da{' '}
                      <strong className="text-[var(--text-primary)]">
                        {config.storeName || 'Seu Fornecedor'} ({whatsappDisplay})
                      </strong>.
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Cliente / Loja</span>
                      <span className="font-bold text-[var(--text-primary)]">
                        {completedOrderInfo.order.clientName}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--text-secondary)]">Total de Peças</span>
                      <span className="font-bold text-[var(--text-primary)] num-tabular">
                        {completedOrderInfo.order.totalPieces} pçs
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-[var(--border-hairline)]">
                      <span className="font-bold text-[var(--text-secondary)]">Valor Total</span>
                      <span className="font-bold text-base text-cyan-500 num-tabular">
                        {formatCurrency(completedOrderInfo.order.totalAmount)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <a
                      href={completedOrderInfo.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-cyan-500/20 transition-all"
                    >
                      <Send className="w-4 h-4" />
                      <span>Enviar Alerta no WhatsApp ({whatsappDisplay})</span>
                    </a>

                    <button
                      type="button"
                      data-plain="true"
                      onClick={handleSharePdfWithWhatsApp}
                      style={{ background: 'var(--bg-anchor)' }}
                      className="w-full py-3 px-4 rounded-full text-white border border-cyan-400/20 hover:brightness-115 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <Share2 className="w-4 h-4 text-cyan-300" />
                      <span>Compartilhar Arquivo PDF do Pedido</span>
                    </button>

                    <button
                      type="button"
                      data-plain="true"
                      onClick={async () => {
                        const { generateOrderNotePdfFile } = await import('../lib/orderNotePdf');
                        generateOrderNotePdfFile(completedOrderInfo.order, undefined, undefined, true);
                      }}
                      className="w-full py-2.5 px-4 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      <FileText className="w-4 h-4 text-cyan-500" />
                      <span>Baixar PDF Novamente</span>
                    </button>
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 mx-auto flex items-center justify-center">
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">Sua sacola está vazia</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Escolha os produtos no catálogo e clique em Comprar para montar seu pedido.
                  </p>
                  {savedOrders.length > 0 && (
                    <div className="pt-2">
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => {
                          setIsCartOpen(false);
                          setIsMyOrdersOpen(true);
                        }}
                        style={{ background: 'var(--bg-anchor)' }}
                        className="px-5 py-2.5 rounded-full text-white border border-cyan-400/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardList className="w-4 h-4 text-cyan-300" />
                        <span>Ver Meus Pedidos ({savedOrders.length})</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {/* Itens da Sacola */}
                  <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden bg-[var(--bg-subtle)]">
                    {cart.map((item) => {
                      const unitShort =
                        item.unit === 'unidade' ? 'un' : item.unit === 'dezena' ? 'dez' : 'dz';
                      const subtotal = Number((item.quantity * item.effectiveUnitPrice).toFixed(2));
                      return (
                        <div key={item.key} className="p-3 flex items-center gap-3">
                          <div className="w-14 h-14 rounded-xl bg-white/95 border border-[var(--border-hairline)] overflow-hidden shrink-0 p-1">
                            {item.product.photoUrl ? (
                              <img
                                src={item.product.photoUrl}
                                alt={item.product.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400">
                                <Package className="w-5 h-5" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                              {item.product.name}
                            </div>
                            <div className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1.5">
                              <span className="font-mono">{item.product.code}</span>
                              <span>·</span>
                              <span className="num-tabular">
                                {formatCurrency(item.effectiveUnitPrice)} / {unitShort}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 pt-1">
                              <div className="inline-flex items-center border border-[var(--border-hairline)] rounded-full overflow-hidden bg-[var(--bg-card)]">
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleUpdateCartQty(item.key, item.quantity - 1)}
                                  aria-label="Diminuir quantidade"
                                  className="min-w-[34px] min-h-[34px] px-2 text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] flex items-center justify-center cursor-pointer"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="px-2.5 text-xs font-bold num-tabular text-[var(--text-primary)]">
                                  {item.quantity} {unitShort}
                                </span>
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleUpdateCartQty(item.key, item.quantity + 1)}
                                  aria-label="Aumentar quantidade"
                                  className="min-w-[34px] min-h-[34px] px-2 text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] flex items-center justify-center cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <span className="text-xs font-bold text-[var(--text-primary)] num-tabular ml-auto">
                                {formatCurrency(subtotal)}
                              </span>
                              <button
                                type="button"
                                data-plain="true"
                                onClick={() => handleUpdateCartQty(item.key, 0)}
                                className="min-w-[36px] min-h-[36px] p-2 flex items-center justify-center text-rose-500 bg-rose-500/10 hover:bg-rose-500/20 rounded-full cursor-pointer transition-colors"
                                title="Remover item"
                                aria-label="Remover item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Formulário do Cliente para Finalização */}
                  <form id="storefront-checkout-form" onSubmit={handleFinishOrder} className="space-y-3">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">
                      Seus Dados para Entrega
                    </h3>

                    {checkoutError && (
                      <div className="p-3 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-xs font-semibold text-rose-500">
                        {checkoutError}
                      </div>
                    )}

                    <div>
                      <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                        Seu Nome ou Nome da Loja *
                      </label>
                      <input
                        type="text"
                        required
                        value={custName}
                        onChange={(e) => setCustName(e.target.value)}
                        placeholder="Ex: Maria Confecções / João Silva"
                        className={checkoutInputClass}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                          WhatsApp para Contato *
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          maxLength={15}
                          required
                          value={custPhone}
                          onChange={(e) => setCustPhone(formatPhone(e.target.value))}
                          placeholder="(81) 99999-9999"
                          className={`${checkoutInputClass} num-tabular`}
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                          Cidade / UF *
                        </label>
                        <input
                          type="text"
                          required
                          value={custCity}
                          onChange={(e) => setCustCity(e.target.value)}
                          placeholder="Ex: Caruaru - PE"
                          className={checkoutInputClass}
                        />
                      </div>
                    </div>

                    {/* Tipo de Entrega: Endereço vs Excursão / Van */}
                    <div className="space-y-2">
                      <label className="text-[11px] font-semibold text-[var(--text-secondary)] block">
                        Como será a entrega? *
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-full">
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => setCustDeliveryType('endereco')}
                          className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            custDeliveryType === 'endereco'
                              ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-sm'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>Endereço / Box</span>
                        </button>
                        <button
                          type="button"
                          data-plain="true"
                          onClick={() => setCustDeliveryType('excursao')}
                          className={`py-2 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            custDeliveryType === 'excursao'
                              ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-sm'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <Bus className="w-3.5 h-3.5" />
                          <span>Excursão / Van</span>
                        </button>
                      </div>

                      {custDeliveryType === 'endereco' ? (
                        <div>
                          <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                            Local de Entrega (Banca, Box, Transportadora ou Endereço) *
                          </label>
                          <input
                            type="text"
                            required
                            value={custAddress}
                            onChange={(e) => setCustAddress(e.target.value)}
                            placeholder="Ex: Moda Center Setor Azul Box 28 / Rua..."
                            className={checkoutInputClass}
                          />
                        </div>
                      ) : (
                        <div className="space-y-2.5 p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-cyan-500/25">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                              Veículo da Excursão:
                            </span>
                            <div className="inline-flex gap-1.5">
                              {(['onibus', 'van'] as const).map((vType) => {
                                const isSelected =
                                  vType === 'van'
                                    ? custExcursionVehicleType === 'van'
                                    : custExcursionVehicleType !== 'van';
                                return (
                                  <button
                                    key={vType}
                                    type="button"
                                    data-plain="true"
                                    onClick={() => setCustExcursionVehicleType(vType)}
                                    className={`px-3.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                                      isSelected
                                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent'
                                        : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {vType === 'van' ? 'Van' : 'Ônibus'}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div>
                            <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                              Nome da Excursão ({custExcursionVehicleType === 'van' ? 'Van' : 'Ônibus'}) *
                            </label>
                            <input
                              type="text"
                              required
                              value={custExcursionName}
                              onChange={(e) => setCustExcursionName(e.target.value)}
                              placeholder={
                                custExcursionVehicleType === 'van'
                                  ? 'Ex: Van Express do Carlos'
                                  : 'Ex: Excursão São José / Ônibus do João'
                              }
                              className={checkoutInputClass}
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                                Setor
                              </label>
                              <input
                                type="text"
                                value={custExcursionSector}
                                onChange={(e) => setCustExcursionSector(e.target.value)}
                                placeholder="Ex: Amarelo / Branco"
                                className={checkoutInputClass}
                              />
                            </div>
                            <div>
                              <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                                Vaga
                              </label>
                              <input
                                type="text"
                                value={custExcursionSpot}
                                onChange={(e) => setCustExcursionSpot(e.target.value)}
                                placeholder="Ex: Vaga 14"
                                className={checkoutInputClass}
                              />
                            </div>
                          </div>

                          <p className="text-[10px] font-semibold text-cyan-500 bg-cyan-500/10 border border-cyan-500/20 rounded-xl px-3 py-1.5 num-tabular">
                            Cobrança operacional automática de {formatCurrency(EXCURSION_OPERATIONAL_FEE)} aplicada para entrega em excursão.
                          </p>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                        Forma de Pagamento
                      </label>
                      <select
                        value={custPayment}
                        onChange={(e) => setCustPayment(e.target.value)}
                        className={`${checkoutInputClass} font-semibold`}
                      >
                        <option value="PIX / Transferência">PIX / Transferência</option>
                        <option value="Dinheiro na Retirada">Dinheiro na Retirada</option>
                        <option value="Link de Pagamento / Cartão">Link de Pagamento / Cartão</option>
                        <option value="A combinar com Atendente">A combinar com Atendente</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-[var(--text-secondary)] block mb-1">
                        Observações / Cores / Tamanhos (Opcional)
                      </label>
                      <textarea
                        rows={2}
                        value={custNotes}
                        onChange={(e) => setCustNotes(e.target.value)}
                        placeholder="Ex: Enviar cores variadas P, M e G..."
                        className={checkoutInputClass}
                      />
                    </div>
                  </form>
                </>
              )}
            </div>

            {/* Footer da Sacola */}
            {!completedOrderInfo && cart.length > 0 && (
              <div className="p-4 sm:p-5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-3 shrink-0">
                {!minOrderCheck.isMet && minOrderCheck.message && (
                  <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/25 text-[11px] font-semibold text-amber-500 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{minOrderCheck.message}</span>
                  </div>
                )}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] num-tabular">
                    <span>Produtos ({cartStats.totalPieces} peças)</span>
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatCurrency(cartStats.totalAmount)}
                    </span>
                  </div>
                  {custDeliveryType === 'excursao' && (
                    <div className="flex items-center justify-between text-xs text-cyan-500 num-tabular">
                      <span className="font-semibold">Taxa Operacional (Excursão)</span>
                      <span className="font-bold">+ {formatCurrency(EXCURSION_OPERATIONAL_FEE)}</span>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between pt-1.5 border-t border-[var(--border-hairline)]">
                    <span className="text-xs font-bold text-[var(--text-secondary)]">Total Geral</span>
                    <span className="text-base font-bold text-[var(--text-primary)] num-tabular">
                      {formatCurrency(
                        cartStats.totalAmount +
                          (custDeliveryType === 'excursao' ? EXCURSION_OPERATIONAL_FEE : 0)
                      )}
                    </span>
                  </div>
                </div>
                <button
                  type="submit"
                  data-plain="true"
                  form="storefront-checkout-form"
                  disabled={isSubmittingOrder || !minOrderCheck.isMet}
                  className="w-full py-3.5 px-4 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-cyan-500/25 transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>
                    {isSubmittingOrder
                      ? 'Gerando PDF e Pedido...'
                      : 'Finalizar Pedido (Gerar PDF + WhatsApp)'}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox de Visualização Ampliada do Produto */}
      {lightboxProduct && lightboxProduct.photoUrl && (
        <ProductLightboxModal
          product={lightboxProduct}
          canUploadPhoto={!isClientView && Boolean(user)}
          isUploadingPhoto={uploadingPhotoId === lightboxProduct.id}
          onUploadPhoto={handleCardQuickPhotoUpload}
          onClose={() => setLightboxProduct(null)}
          onBuyNow={(target) => {
            setLightboxProduct(null);
            handleOpenQuickBuy(target);
          }}
        />
      )}

      {/* Drawer de Meus Pedidos do Cliente */}
      {isMyOrdersOpen && (
        <Suspense fallback={null}>
          <LazyMyOrdersModal
            isOpen={isMyOrdersOpen}
            orders={savedOrders}
            whatsappNumber={config.whatsappNumber}
            onClose={() => setIsMyOrdersOpen(false)}
            onRepeatOrder={handleRepeatOrder}
          />
        </Suspense>
      )}

      {/* Modal Gerenciador da Loja */}
      {!isStandaloneClientMode && isAdmin && isManagerOpen && (
        <Suspense fallback={null}>
          <LazyStorefrontManagerModal
            isOpen={isManagerOpen}
            config={config}
            products={products}
            onClose={() => setIsManagerOpen(false)}
            onSave={handleSaveConfig}
            onUpdateProductPhoto={handleUpdateProductPhoto}
          />
        </Suspense>
      )}
    </div>
  );
};
