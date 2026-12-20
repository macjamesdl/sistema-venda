import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Package,
  Plus,
  Search,
  ShoppingBag,
  Store,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useSales } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import {
  Client,
  DeliveryAddressType,
  FinancialMovement,
  Order,
  OrderItem,
  PriceTier,
  PricingBasis,
  Product,
} from '../../types';
import { formatCurrency } from '../../lib/formatters';
import {
  getCatalogCostInItemUnit,
  getProductTierPriceForBasis,
} from '../../lib/orderCalculations';
import {
  EXCURSION_OPERATIONAL_FEE,
  EXCURSION_OPERATIONAL_FEE_CATEGORY,
  EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
  formatPrimaryDeliveryLocation,
  isClientExcursionDelivery,
  resolveAddressDeliveryType,
} from '../../lib/customerDelivery';
import { PdvClientPickerModal } from './pdv/PdvClientPickerModal';
import { PdvItemConfigModal } from './pdv/PdvItemConfigModal';
import { OperationalCostDraft, PdvCartSidebar } from './pdv/PdvCartSidebar';
import { ClientOrderWhatsAppModal } from './ClientOrderWhatsAppModal';
import { buildWhatsAppChatUrl, openWhatsAppUrl } from '../../lib/whatsappBridge';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOrderCreated?: (orderId: string) => void;
  preselectedCustomerId?: string;
  onOpenCustomerModal?: () => void;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const NewOrderModal: React.FC<NewOrderModalProps> = ({
  isOpen,
  onClose,
  onOrderCreated,
  preselectedCustomerId,
}) => {
  const {
    customers,
    products,
    suppliers,
    addOrder,
    addCustomer,
    addExpense,
    getNextOrderNumber,
    reserveNextOrderNumber,
    generateSupplierOrderText,
  } = useSales();
  const { profile } = useAuth();

  // Client & Supplier (default supplier auto-selected silently in background)
  const [selectedCustomerId, setSelectedCustomerId] = useState(preselectedCustomerId || '');
  const [selectedSupplierId, setSelectedSupplierId] = useState('');

  // Catalog Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos');

  // Cart & Sidebar Mode
  const [items, setItems] = useState<OrderItem[]>([]);
  const [sidebarMode, setSidebarMode] = useState<'cart' | 'checkout'>('cart');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);

  // Overlays
  const [isClientPickerOpen, setIsClientPickerOpen] = useState(false);
  const [configProduct, setConfigProduct] = useState<Product | null>(null);
  const [editingItemIndex, setEditingItemIndex] = useState<number | null>(null);
  const [lightboxProduct, setLightboxProduct] = useState<Product | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1);

  // Checkout Details
  const [orderDeliveryType, setOrderDeliveryType] = useState<DeliveryAddressType>('endereco');
  const [paymentMethod, setPaymentMethod] = useState('A combinar');
  const [paymentTerms, setPaymentTerms] = useState('28 dias');
  const [deliveryAddressOverride, setDeliveryAddressOverride] = useState('');
  const [referencePointOverride, setReferencePointOverride] = useState('');
  const [orderNotes, setOrderNotes] = useState(profile?.orderNotesTemplate || '');
  const [operationalCosts, setOperationalCosts] = useState<OperationalCostDraft[]>([]);
  const [draftOpCategory, setDraftOpCategory] = useState('Frete / Envio');
  const [draftOpAmount, setDraftOpAmount] = useState<number | ''>('');
  const [draftOpDescription, setDraftOpDescription] = useState('');
  const [draftOpPaymentMethod, setDraftOpPaymentMethod] = useState('Cartão de Débito / PIX');

  // Feedback & Submission
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [completedOrderContext, setCompletedOrderContext] = useState<{
    order: Order;
    customer: Client;
    operationalMovements: FinancialMovement[];
    supplierPhone: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Silently ensure default supplier is selected
  useEffect(() => {
    if (suppliers.length > 0 && !selectedSupplierId) {
      const globalSupplier =
        suppliers.find((s) => s.name.toLowerCase().includes('global')) || suppliers[0];
      setSelectedSupplierId(globalSupplier.id);
    }
  }, [suppliers, selectedSupplierId]);

  useEffect(() => {
    if (preselectedCustomerId) {
      setSelectedCustomerId(preselectedCustomerId);
    }
  }, [preselectedCustomerId]);

  const syncExcursionFeeInOperationalCosts = (isExcursion: boolean) => {
    setOperationalCosts((prev) => {
      const withoutAuto = prev.filter((c) => !c.isAutoExcursionFee);
      if (!isExcursion) return withoutAuto;
      return [
        {
          category: EXCURSION_OPERATIONAL_FEE_CATEGORY,
          description: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
          amount: EXCURSION_OPERATIONAL_FEE,
          paymentMethod: 'Cartão de Débito / PIX',
          isAutoExcursionFee: true,
        },
        ...withoutAuto,
      ];
    });
  };

  // Auto-detect excursion delivery & apply R$ 10 operational fee whenever the selected customer changes
  useEffect(() => {
    const customer = customers.find((c) => c.id === selectedCustomerId);
    const isExcursion = isClientExcursionDelivery(customer);
    setOrderDeliveryType(isExcursion ? 'excursao' : 'endereco');
    setDeliveryAddressOverride('');
    setReferencePointOverride('');
    syncExcursionFeeInOperationalCosts(isExcursion);
  }, [selectedCustomerId, customers]);

  const handleChangeOrderDeliveryType = (nextType: DeliveryAddressType) => {
    setOrderDeliveryType(nextType);
    syncExcursionFeeInOperationalCosts(nextType === 'excursao');

    const customer = customers.find((c) => c.id === selectedCustomerId);
    if (customer?.addresses && customer.addresses.length > 0) {
      const matchingAddr = customer.addresses.find(
        (addr) => resolveAddressDeliveryType(addr) === nextType
      );
      if (matchingAddr) {
        setDeliveryAddressOverride(formatPrimaryDeliveryLocation(matchingAddr));
        setReferencePointOverride(matchingAddr.referencePoint || '');
      }
    }
  };

  // Reset lightbox zoom whenever a new photo opens
  useEffect(() => {
    setLightboxZoom(1);
  }, [lightboxProduct?.id]);

  // Close topmost overlay with Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lightboxProduct) {
        setLightboxProduct(null);
      } else if (configProduct) {
        setConfigProduct(null);
        setEditingItemIndex(null);
      } else if (isClientPickerOpen) {
        setIsClientPickerOpen(false);
      } else if (isMobileCartOpen) {
        setIsMobileCartOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, lightboxProduct, configProduct, isClientPickerOpen, isMobileCartOpen, onClose]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2200);
  };

  // Active catalog products
  const activeProducts = useMemo(
    () => products.filter((p) => p.status !== 'inactive'),
    [products]
  );

  // Category chips
  const categories = useMemo(() => {
    const set = new Set<string>();
    activeProducts.forEach((p) => {
      if (p.category && p.category.trim()) set.add(p.category.trim());
    });
    return ['Todos', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))];
  }, [activeProducts]);

  // Identify imported suppliers (Importador / Global Imports)
  const importedSupplierIds = useMemo(() => {
    const ids = new Set<string>(['forn_global_imports']);
    suppliers.forEach((s) => {
      const norm = normalizeText(s.name || '');
      if (norm.includes('importad') || norm.includes('import')) {
        ids.add(s.id);
      }
    });
    return ids;
  }, [suppliers]);

  // Filtered & prioritized products:
  // 1) Search relevance (when searching)
  // 2) Imported products first (Importador)
  // 3) Registration order from last to first (createdAt desc, reverse catalog index tie-breaker)
  const filteredProducts = useMemo(() => {
    const query = normalizeText(searchQuery);
    const terms = query ? query.split(/\s+/).filter(Boolean) : [];

    const isImportedProduct = (p: Product): boolean => {
      if (p.supplierId && importedSupplierIds.has(p.supplierId)) return true;
      const supNorm = normalizeText(p.supplierName || '');
      return supNorm.includes('importad') || supNorm.includes('import');
    };

    const matches = activeProducts
      .map((product, idx) => ({ product, idx }))
      .filter(({ product: p }) => {
        if (selectedCategory !== 'Todos' && (p.category || '').trim() !== selectedCategory) {
          return false;
        }
        if (terms.length === 0) return true;
        const combined = normalizeText(
          `${p.code || ''} ${p.name || ''} ${p.category || ''} ${p.supplierName || ''}`
        );
        return terms.every((t) => combined.includes(t));
      })
      .map(({ product: p, idx }) => {
        let score = 0;
        if (query) {
          const codeNorm = normalizeText(p.code || '');
          const nameNorm = normalizeText(p.name || '');
          if (codeNorm === query) score += 1000;
          else if (codeNorm.startsWith(query)) score += 600;
          else if (codeNorm.includes(query)) score += 400;
          if (nameNorm.startsWith(query)) score += 250;
          else if (nameNorm.includes(query)) score += 150;
        }
        const createdTs = p.createdAt ? Date.parse(p.createdAt) : Number.NaN;
        return {
          product: p,
          idx,
          score,
          isImported: isImportedProduct(p),
          createdTs,
        };
      });

    matches.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isImported !== b.isImported) return a.isImported ? -1 : 1;
      const aHasTs = Number.isFinite(a.createdTs);
      const bHasTs = Number.isFinite(b.createdTs);
      if (aHasTs && bHasTs && b.createdTs !== a.createdTs) {
        return b.createdTs - a.createdTs;
      }
      if (aHasTs !== bHasTs) return aHasTs ? -1 : 1;
      return b.idx - a.idx;
    });

    return matches.map((m) => m.product);
  }, [activeProducts, importedSupplierIds, searchQuery, selectedCategory]);

  // Map productId -> summary in cart (pieces + pack label)
  const cartSummaryByProduct = useMemo(() => {
    const map = new Map<string, { pieces: number; lines: number }>();
    items.forEach((it) => {
      const prev = map.get(it.productId) || { pieces: 0, lines: 0 };
      map.set(it.productId, {
        pieces: prev.pieces + (it.totalPieces || 0),
        lines: prev.lines + 1,
      });
    });
    return map;
  }, [items]);

  if (!isOpen) return null;

  const selectedCustomer = customers.find((c) => c.id === selectedCustomerId);
  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId) || suppliers[0];

  // Order Totals
  const totalDozens = items.reduce(
    (sum, it) => sum + (it.unit === 'duzia' || !it.unit ? Number(it.quantity) || 0 : 0),
    0
  );
  const totalPieces = items.reduce((sum, it) => {
    const p = it.packQuantity || (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : 12);
    const ex =
      it.unit === 'duzia' || it.unit === 'dezena' || !it.unit ? Number(it.extraUnits) || 0 : 0;
    return sum + (it.totalPieces || Math.max(1, (Number(it.quantity) || 0) * p + ex));
  }, 0);
  const totalAmount = Number(items.reduce((acc, it) => acc + it.subtotal, 0).toFixed(2));
  const pendingOpTotal =
    operationalCosts.reduce((sum, c) => sum + c.amount, 0) +
    (draftOpAmount !== '' && Number(draftOpAmount) > 0 ? Number(draftOpAmount) : 0);
  const grandTotal = Number((totalAmount + pendingOpTotal).toFixed(2));

  // Quick 1-tap add (+1 pack in default unit using Lojista price)
  const handleQuickAddProduct = (product: Product) => {
    const defaultUnit: 'duzia' | 'dezena' | 'unidade' =
      product.salesUnit === 'dezena'
        ? 'dezena'
        : product.salesUnit === 'unidade'
        ? 'unidade'
        : 'duzia';
    const packSize = defaultUnit === 'unidade' ? 1 : defaultUnit === 'dezena' ? 10 : 12;
    const basis: PricingBasis =
      defaultUnit === 'unidade' ? 'piece' : defaultUnit === 'dezena' ? 'ten' : 'dozen';

    const existingIdx = items.findIndex(
      (it) =>
        it.productId === product.id &&
        (it.unit || 'duzia') === defaultUnit &&
        (it.priceTier || 'lojista') === 'lojista' &&
        !it.isManualPrice &&
        !(it.extraUnits && it.extraUnits !== 0)
    );

    const unitShort = defaultUnit === 'dezena' ? 'dez' : defaultUnit === 'unidade' ? 'un' : 'dz';

    if (existingIdx >= 0) {
      handleStepItemQty(existingIdx, 1);
      showToast(`+1 ${unitShort} · ${product.code}`);
      setErrorMsg('');
      return;
    }

    const packPrice = getProductTierPriceForBasis(product, 'lojista', basis);
    const pricePerPiece = getProductTierPriceForBasis(product, 'lojista', 'piece');
    const pricePerDozen = getProductTierPriceForBasis(product, 'lojista', 'dozen');
    const unitCost = getCatalogCostInItemUnit(product, defaultUnit);
    const hasCost = unitCost !== undefined && unitCost > 0;

    const newItem: OrderItem = {
      productId: product.id,
      code: product.code,
      name: product.name,
      unit: defaultUnit,
      packQuantity: packSize,
      quantity: 1,
      totalPieces: packSize,
      pricingBasis: basis,
      priceTier: 'lojista',
      isManualPrice: false,
      pricePerPiece: Number(pricePerPiece.toFixed(2)),
      pricePerDozen: Number(pricePerDozen.toFixed(2)),
      unitPrice: Number(packPrice.toFixed(2)),
      subtotal: Number(packPrice.toFixed(2)),
      ...(hasCost
        ? {
            costPrice: Number(unitCost.toFixed(2)),
            totalCost: Number(unitCost.toFixed(2)),
          }
        : {}),
    };

    setItems((prev) => [...prev, newItem]);
    setErrorMsg('');
    showToast(`Adicionado: ${product.code} (+1 ${unitShort})`);
  };

  // Step quantity inline from cart sidebar
  const handleStepItemQty = (index: number, deltaQty: number) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== index) return it;
        const unit = it.unit || 'duzia';
        const itemPack =
          it.packQuantity || (unit === 'dezena' ? 10 : unit === 'unidade' ? 1 : 12);
        const nextQty = Math.max(1, (Number(it.quantity) || 1) + deltaQty);
        const rawExtra =
          unit === 'duzia' || unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
        const minExtra = -(nextQty * itemPack - 1);
        const nextExtra = unit === 'duzia' || unit === 'dezena' ? Math.max(minExtra, rawExtra) : 0;
        const nextPieces =
          unit === 'unidade' ? nextQty : Math.max(1, nextQty * itemPack + nextExtra);

        const isPiece = unit === 'unidade' || it.pricingBasis === 'piece';
        const piecePrice =
          it.pricePerPiece ?? Number(((it.unitPrice || 0) / itemPack).toFixed(2));
        const packPrice = unit === 'dezena' ? it.unitPrice : it.pricePerDozen || it.unitPrice;
        const nextSubtotal = isPiece
          ? Number((nextPieces * piecePrice).toFixed(2))
          : nextExtra !== 0
          ? Number(((nextPieces / itemPack) * packPrice).toFixed(2))
          : Number((nextQty * packPrice).toFixed(2));

        const nextTotalCost =
          it.costPrice && it.costPrice > 0
            ? nextExtra !== 0 && (unit === 'duzia' || unit === 'dezena')
              ? Number(((nextPieces / itemPack) * it.costPrice).toFixed(2))
              : Number((nextQty * it.costPrice).toFixed(2))
            : it.totalCost;

        const updated: OrderItem = {
          ...it,
          quantity: nextQty,
          totalPieces: nextPieces,
          subtotal: nextSubtotal,
          ...(nextTotalCost !== undefined ? { totalCost: nextTotalCost } : {}),
        };
        if (nextExtra !== 0) {
          updated.extraUnits = nextExtra;
        } else {
          delete updated.extraUnits;
        }
        return updated;
      })
    );
  };

  // Open Item Config Modal for an existing cart item
  const handleEditCartItem = (index: number) => {
    const item = items[index];
    if (!item) return;
    const fallbackSalesUnit: Product['salesUnit'] =
      item.unit === 'dezena' ? 'dezena' : item.unit === 'unidade' ? 'unidade' : 'duzia';
    const matchedProduct: Product =
      products.find((p) => p.id === item.productId || p.code === item.code) || {
        id: item.productId,
        userId: '',
        code: item.code,
        name: item.name,
        category: '',
        unit: fallbackSalesUnit,
        salesUnit: fallbackSalesUnit,
        packQuantity: item.packQuantity || 12,
        salePrice: item.unitPrice,
        lojistaPrice: item.unitPrice,
        costPrice: item.costPrice,
        supplierName: selectedSupplier?.name || 'Importador',
        status: 'active',
        createdAt: '',
        updatedAt: '',
      };
    setEditingItemIndex(index);
    setConfigProduct(matchedProduct);
  };

  // Confirm adding or editing an item from PdvItemConfigModal
  const handleConfirmConfiguredItem = (configuredItem: OrderItem) => {
    if (editingItemIndex !== null) {
      setItems((prev) => prev.map((it, idx) => (idx === editingItemIndex ? configuredItem : it)));
      showToast(`Item atualizado: ${configuredItem.code}`);
    } else {
      setItems((prev) => [...prev, configuredItem]);
      showToast(`Adicionado: ${configuredItem.code} (${configuredItem.totalPieces} pçs)`);
    }
    setConfigProduct(null);
    setEditingItemIndex(null);
    setErrorMsg('');
  };

  const handleRemoveCartItem = (index: number) => {
    setItems((prev) => prev.filter((_, idx) => idx !== index));
    if (editingItemIndex === index) {
      setEditingItemIndex(null);
      setConfigProduct(null);
    }
  };

  // Final Order Submission (Preserves 100% of business logic)
  const handleSaveOrder = async (sendImmediatelyWhatsApp: boolean = false) => {
    if (!selectedCustomerId || !selectedCustomer) {
      setErrorMsg('Selecione ou cadastre um cliente antes de finalizar o pedido.');
      setIsClientPickerOpen(true);
      return;
    }
    if (items.length === 0) {
      setErrorMsg('Adicione pelo menos um produto à sacola.');
      setSidebarMode('cart');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');

    try {
      const nextSeqNumber = await reserveNextOrderNumber();
      const finalAddress =
        deliveryAddressOverride ||
        selectedCustomer.deliveryLocation ||
        selectedCustomer.address ||
        `${selectedCustomer.city} - ${selectedCustomer.state}`;

      const finalReference = referencePointOverride || selectedCustomer.referencePoint || '';

      const allItemsHaveCost = items.every((it) => it.totalCost !== undefined && it.totalCost > 0);
      const computedTotalCost = allItemsHaveCost
        ? Number(items.reduce((sum, it) => sum + (it.totalCost || 0), 0).toFixed(2))
        : undefined;

      const orderDateStr = new Date().toISOString().split('T')[0];
      const clientShortLabel = selectedCustomer.shortName || selectedCustomer.name.split(' ')[0];

      const pendingOpCosts = [...operationalCosts];
      const draftOpVal = draftOpAmount !== '' ? Number(draftOpAmount) : 0;
      if (draftOpVal > 0 && !isNaN(draftOpVal)) {
        pendingOpCosts.push({
          category: draftOpCategory,
          description:
            draftOpDescription.trim() ||
            `${draftOpCategory} — Pedido #${nextSeqNumber} (${clientShortLabel})`,
          amount: Number(draftOpVal.toFixed(2)),
          paymentMethod: draftOpPaymentMethod,
        });
      }
      const totalOpCost = Number(
        pendingOpCosts.reduce((sum, item) => sum + (Number(item.amount) || 0), 0).toFixed(2)
      );

      // Derive predominant order price tier from added items
      const derivedOrderTier: PriceTier =
        items.length > 0 && items.every((it) => it.priceTier === 'galpao') ? 'galpao' : 'lojista';

      const orderData: Omit<Order, 'id' | 'userId' | 'createdAt' | 'updatedAt'> = {
        orderNumber: nextSeqNumber,
        orderDate: orderDateStr,
        clientId: selectedCustomer.id,
        clientShortName: clientShortLabel,
        clientName: selectedCustomer.name,
        clientCnpj: selectedCustomer.document || selectedCustomer.cpf,
        clientPhone: selectedCustomer.phone || selectedCustomer.whatsapp,
        clientCity: `${selectedCustomer.city} - ${selectedCustomer.state}`,
        representativeCompany: 'Seu Fornecedor',
        supplierId: selectedSupplier?.id,
        supplierName:
          selectedSupplier?.name && !/global\s*imports/i.test(selectedSupplier.name)
            ? selectedSupplier.name
            : 'Importador',
        commercialContact:
          selectedSupplier?.contactName && !/hewerton/i.test(selectedSupplier.contactName)
            ? selectedSupplier.contactName
            : '',
        deliveryAddress: finalAddress,
        referencePoint: finalReference,
        items,
        itemsCount: items.length,
        totalDozens,
        totalPieces,
        subtotalAmount: totalAmount,
        discountAmount: 0,
        totalAmount,
        ...(computedTotalCost !== undefined ? { totalCost: computedTotalCost } : {}),
        ...(totalOpCost > 0
          ? {
              operationalCost: totalOpCost,
              operationalCostCategory: pendingOpCosts[0]?.category,
              operationalCostNotes: pendingOpCosts.map((c) => c.description).join(' | '),
            }
          : {}),
        paymentMethod,
        paymentTerms,
        priceTier: derivedOrderTier,
        deliveryNotes: orderNotes,
        notes: orderNotes,
        orderStatus: sendImmediatelyWhatsApp ? 'enviado_ao_fornecedor' : 'registrado',
        financialStatus: 'a_conferir',
        clientPaymentStatus: 'a_conferir',
        commissionType: 'margin',
        commissionStatus: computedTotalCost !== undefined ? 'a_receber' : 'nao_configurada',
        commissionReceived: 0,
        reconciliationStatus: 'pendente',
      };

      const orderId = await addOrder(orderData);

      for (const op of pendingOpCosts) {
        await addExpense({
          category: op.category,
          description: op.description,
          amount: op.amount,
          date: orderDateStr,
          paymentMethod: op.paymentMethod,
          orderId,
          orderNumber: nextSeqNumber,
          clientId: selectedCustomer.id,
          clientName: clientShortLabel,
          notes: `Custo operacional lançado na finalização do Pedido #${nextSeqNumber}`,
        });
      }

      const createdAtIso = new Date().toISOString();
      const fullOrder: Order = {
        ...orderData,
        id: orderId,
        userId: '',
        createdAt: createdAtIso,
        updatedAt: createdAtIso,
      };

      const createdOperationalMovements: FinancialMovement[] = pendingOpCosts.map((op, idx) => ({
        id: `op_${orderId}_${idx}`,
        userId: '',
        type: 'despesa_operacional',
        category: op.category,
        description: op.description,
        amount: op.amount,
        date: orderDateStr,
        paymentMethod: op.paymentMethod,
        orderId,
        orderNumber: nextSeqNumber,
        clientId: selectedCustomer.id,
        clientName: clientShortLabel,
        createdAt: createdAtIso,
      }));

      const supplierPhone =
        selectedSupplier?.whatsapp || selectedSupplier?.phone || profile?.supplierWhatsapp || '';

      if (sendImmediatelyWhatsApp) {
        const text = generateSupplierOrderText(fullOrder);
        openWhatsAppUrl(buildWhatsAppChatUrl(supplierPhone, text));
      }

      // Reset PDV state cleanly & open Post-Order Client WhatsApp PDF Modal
      setItems([]);
      setSearchQuery('');
      setSelectedCategory('Todos');
      setSidebarMode('cart');
      setIsMobileCartOpen(false);
      setOrderDeliveryType('endereco');
      setOperationalCosts([]);
      setDraftOpCategory('Frete / Envio');
      setDraftOpAmount('');
      setDraftOpDescription('');
      setDraftOpPaymentMethod('Cartão de Débito / PIX');
      setDeliveryAddressOverride('');
      setReferencePointOverride('');
      setOrderNotes(profile?.orderNotesTemplate || '');
      setIsSubmitting(false);
      setCompletedOrderContext({
        order: fullOrder,
        customer: selectedCustomer,
        operationalMovements: createdOperationalMovements,
        supplierPhone,
      });
    } catch (err: any) {
      setIsSubmitting(false);
      setErrorMsg(err?.message || 'Erro ao emitir pedido.');
    }
  };

  const sidebarProps = {
    items,
    products,
    selectedCustomer,
    totalPieces,
    totalAmount,
    mode: sidebarMode,
    onModeChange: setSidebarMode,
    onOpenClientPicker: () => setIsClientPickerOpen(true),
    onStepItemQty: handleStepItemQty,
    onEditItem: handleEditCartItem,
    onRemoveItem: handleRemoveCartItem,
    orderDeliveryType,
    onChangeOrderDeliveryType: handleChangeOrderDeliveryType,
    deliveryAddressOverride,
    onChangeDeliveryAddress: setDeliveryAddressOverride,
    referencePointOverride,
    onChangeReferencePoint: setReferencePointOverride,
    paymentMethod,
    onChangePaymentMethod: setPaymentMethod,
    paymentTerms,
    onChangePaymentTerms: setPaymentTerms,
    orderNotes,
    onChangeOrderNotes: setOrderNotes,
    operationalCosts,
    onAddOperationalCost: (cost: OperationalCostDraft) =>
      setOperationalCosts((prev) => [...prev, cost]),
    onRemoveOperationalCost: (idx: number) =>
      setOperationalCosts((prev) => prev.filter((_, i) => i !== idx)),
    draftOpCategory,
    onChangeDraftOpCategory: setDraftOpCategory,
    draftOpAmount,
    onChangeDraftOpAmount: setDraftOpAmount,
    draftOpDescription,
    onChangeDraftOpDescription: setDraftOpDescription,
    draftOpPaymentMethod,
    onChangeDraftOpPaymentMethod: setDraftOpPaymentMethod,
    isSubmitting,
    errorMsg,
    onSaveOrder: handleSaveOrder,
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 sm:p-3 lg:p-4 animate-in fade-in">
      <div className="w-full max-w-[1440px] h-[100dvh] sm:h-[94vh] bg-[var(--bg-canvas)] text-[var(--text-primary)] sm:rounded-[24px] shadow-2xl border border-[var(--border-strong)] overflow-hidden flex flex-col">
        {/* Top PDV Anchor Bar */}
        <header
          style={{ background: 'var(--bg-anchor)' }}
          className="px-3.5 sm:px-5 py-2.5 sm:py-3 text-white border-b border-cyan-400/15 space-y-2 sm:space-y-0 shrink-0"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-400/15 text-cyan-300 border border-cyan-300/25 flex items-center justify-center shrink-0">
                <Store className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-extrabold tracking-tight truncate">
                    PDV · Novo Pedido
                  </h2>
                  <span className="text-xs font-mono font-semibold text-cyan-300/90 shrink-0 num-tabular">
                    #{getNextOrderNumber()}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300/80 hidden sm:block truncate">
                  Selecione os produtos no catálogo visual e finalize o pedido na sacola ao lado.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Desktop/Tablet Client Quick Selector */}
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsClientPickerOpen(true)}
                className={`hidden sm:flex px-3.5 py-2 rounded-full border text-xs font-bold items-center gap-1.5 transition-colors cursor-pointer max-w-[260px] ${
                  selectedCustomer
                    ? 'bg-cyan-400/15 border-cyan-300/35 text-cyan-100 hover:bg-cyan-400/25'
                    : 'bg-white/10 border-white/15 text-slate-100 hover:bg-white/15'
                }`}
              >
                <User className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
                <span className="truncate">
                  {selectedCustomer
                    ? selectedCustomer.shortName || selectedCustomer.name
                    : 'Selecionar Cliente'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
              </button>

              {/* Mobile Sacola Trigger */}
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsMobileCartOpen(true)}
                className="lg:hidden px-3.5 min-h-[40px] py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer whitespace-nowrap num-tabular shadow-md shadow-cyan-500/20"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{items.length}</span>
              </button>

              {/* Close PDV */}
              <button
                type="button"
                data-plain="true"
                onClick={onClose}
                aria-label="Fechar PDV"
                className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Dedicated full-width mobile Client Quick Selector (prevents squeezing on 360px-390px) */}
          <button
            type="button"
            data-plain="true"
            onClick={() => setIsClientPickerOpen(true)}
            className={`sm:hidden w-full px-3.5 py-2 min-h-[40px] rounded-full border text-xs font-bold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              selectedCustomer
                ? 'bg-cyan-400/15 border-cyan-300/35 text-cyan-100'
                : 'bg-white/10 border-white/15 text-slate-100'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <User className="w-4 h-4 shrink-0 text-cyan-300" />
              <span className="truncate">
                {selectedCustomer
                  ? `Cliente: ${selectedCustomer.shortName || selectedCustomer.name}`
                  : 'Selecionar ou Cadastrar Cliente'}
              </span>
            </span>
            <ChevronDown className="w-4 h-4 shrink-0 opacity-75" />
          </button>
        </header>

        {/* Main Split: Storefront-Style Visual Catalog + Always-Live Right Cart Sidebar */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Visual Catalog */}
          <section className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--bg-canvas)]">
            {/* Sticky Search + Categories Bar */}
            <div className="px-3.5 sm:px-5 py-3 bg-[var(--bg-card)] border-b border-[var(--border-hairline)] space-y-2.5 shrink-0">
              <div className="flex items-center gap-3">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar produto por código, nome ou categoria..."
                    className="bento-input w-full pl-10 pr-9 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-input)] text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="hidden sm:block text-xs font-semibold text-[var(--text-secondary)] whitespace-nowrap num-tabular">
                  {filteredProducts.length}{' '}
                  {filteredProducts.length === 1 ? 'produto' : 'produtos'}
                </div>
              </div>

              {/* Horizontal Category Strip */}
              {categories.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {categories.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        data-plain="true"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                          active
                            ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-transparent shadow-sm'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:bg-[var(--bg-card-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Visual Storefront Product Grid */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-5 pb-24 lg:pb-6">
              {filteredProducts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-16 px-4 space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-muted)] flex items-center justify-center">
                    <Package className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-bold text-[var(--text-primary)]">Nenhum produto encontrado</p>
                  <p className="text-xs text-[var(--text-secondary)] max-w-xs">
                    Tente ajustar o termo de busca ou selecione outra categoria para visualizar o catálogo.
                  </p>
                  {(searchQuery || selectedCategory !== 'Todos') && (
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('Todos');
                      }}
                      className="mt-2 px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-bold hover:from-cyan-400 hover:to-blue-500 cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                  {filteredProducts.map((product) => {
                    const lojistaPiece = getProductTierPriceForBasis(product, 'lojista', 'piece');
                    const lojistaDozen = getProductTierPriceForBasis(product, 'lojista', 'dozen');
                    const galpaoPiece = getProductTierPriceForBasis(product, 'galpao', 'piece');
                    const showGalpaoRef = Math.abs(galpaoPiece - lojistaPiece) > 0.009;
                    const inCart = cartSummaryByProduct.get(product.id);
                    const defaultUnitShort =
                      product.salesUnit === 'dezena'
                        ? 'dez'
                        : product.salesUnit === 'unidade'
                        ? 'un'
                        : 'dz';

                    return (
                      <article
                        key={product.id}
                        className={`bg-[var(--bg-card)] rounded-[20px] border overflow-hidden flex flex-col transition-all hover:shadow-lg ${
                          inCart
                            ? 'border-cyan-500/70 ring-1 ring-cyan-500/25'
                            : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        {/* Product Photo Stage (kept crisp white for clean product studio cutouts) */}
                        <div className="relative aspect-[3/2] bg-white border-b border-[var(--border-hairline)] p-2 flex items-center justify-center overflow-hidden group">
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => {
                              setEditingItemIndex(null);
                              setConfigProduct(product);
                            }}
                            aria-label={`Selecionar ${product.name}`}
                            className="w-full h-full flex items-center justify-center cursor-pointer"
                          >
                            {product.photoUrl ? (
                              <img
                                src={product.photoUrl}
                                alt={product.name}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain contrast-[1.03] saturate-[1.04] transition-transform duration-200 group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="w-full h-full rounded-xl bg-slate-100 flex flex-col items-center justify-center text-slate-400 gap-1">
                                <Package className="w-7 h-7" />
                                <span className="font-mono text-[11px] font-bold text-slate-500">
                                  {product.code}
                                </span>
                              </div>
                            )}
                          </button>

                          {product.photoUrl && (
                            <button
                              type="button"
                              data-plain="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxProduct(product);
                              }}
                              title="Ampliar foto do produto"
                              aria-label={`Ampliar foto de ${product.name}`}
                              className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white transition-opacity cursor-zoom-in"
                            >
                              <ZoomIn className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {/* Product Details & Controls */}
                        <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <div className="text-[11px] text-[var(--text-muted)] font-medium truncate">
                              <span className="font-mono font-bold text-[var(--text-secondary)]">
                                {product.code}
                              </span>
                              {product.category && (
                                <>
                                  <span className="mx-1">·</span>
                                  <span>{product.category}</span>
                                </>
                              )}
                            </div>

                            <h3 className="text-xs sm:text-[13px] font-bold text-[var(--text-primary)] line-clamp-2 leading-snug mt-0.5 min-h-[2.35rem]">
                              {product.name}
                            </h3>

                            {/* Wholesale Prices (Tabular Numerals) */}
                            <div className="mt-1.5 space-y-0.5 num-tabular">
                              <div className="flex items-baseline gap-1">
                                <span className="text-sm sm:text-base font-black text-[var(--text-primary)]">
                                  {formatCurrency(lojistaPiece)}
                                </span>
                                <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                                  / pç
                                </span>
                              </div>
                              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                                Dúzia:{' '}
                                <strong className="text-[var(--text-primary)]">
                                  {formatCurrency(lojistaDozen)}
                                </strong>
                                {showGalpaoRef && (
                                  <span className="text-amber-500 font-semibold">
                                    {' '}
                                    · Galpão {formatCurrency(galpaoPiece)}
                                  </span>
                                )}
                              </div>
                            </div>

                            {inCart && (
                              <div className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-cyan-500 num-tabular">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  Na sacola: {inCart.pieces.toLocaleString('pt-BR')} pçs
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Card Actions */}
                          <div className="flex items-center gap-1.5 pt-1">
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => {
                                setEditingItemIndex(null);
                                setConfigProduct(product);
                              }}
                              className="flex-1 py-2 px-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-sm"
                            >
                              Selecionar
                            </button>
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => handleQuickAddProduct(product)}
                              title={`Adicionar +1 ${defaultUnitShort} rapidamente`}
                              aria-label={`Adicionar 1 ${defaultUnitShort} de ${product.name}`}
                              className="px-2.5 py-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500 hover:text-white hover:border-cyan-500 text-cyan-500 text-xs font-extrabold transition-colors cursor-pointer shrink-0 flex items-center gap-0.5 num-tabular"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>1</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Desktop Always-Live Right Cart / Checkout Sidebar */}
          <aside className="hidden lg:flex w-[390px] xl:w-[420px] border-l border-[var(--border-hairline)] shrink-0 flex-col overflow-hidden">
            <PdvCartSidebar {...sidebarProps} />
          </aside>
        </div>

        {/* Mobile Sticky Bottom Cart Bar (<= 15% viewport height) */}
        {items.length > 0 && !isMobileCartOpen && (
          <div
            style={{ background: 'var(--bg-anchor)' }}
            className="lg:hidden px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] text-white border-t border-cyan-400/20 flex items-center justify-between gap-3 shrink-0"
          >
            <div className="min-w-0 num-tabular">
              <div className="text-[11px] text-slate-300">
                {items.length} {items.length === 1 ? 'item' : 'itens'} ·{' '}
                {totalPieces.toLocaleString('pt-BR')} peças
              </div>
              <div className="text-base font-black text-white leading-tight">
                {formatCurrency(grandTotal)}
              </div>
            </div>
            <button
              type="button"
              data-plain="true"
              onClick={() => setIsMobileCartOpen(true)}
              className="px-4 py-2.5 min-h-[44px] rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-md shadow-cyan-500/25"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Abrir Sacola</span>
            </button>
          </div>
        )}
      </div>

      {/* Mobile Slide-Over Cart Drawer */}
      {isMobileCartOpen && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/65 backdrop-blur-sm flex justify-end lg:hidden animate-in fade-in"
          onClick={() => setIsMobileCartOpen(false)}
        >
          <div
            className="w-full max-w-md h-[100dvh] bg-[var(--bg-card)] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <PdvCartSidebar
              {...sidebarProps}
              onCloseMobileDrawer={() => setIsMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Client Picker Modal */}
      <PdvClientPickerModal
        isOpen={isClientPickerOpen}
        customers={customers}
        selectedCustomerId={selectedCustomerId}
        onSelectCustomer={(id) => {
          setSelectedCustomerId(id);
          setErrorMsg('');
        }}
        onCreateCustomer={addCustomer}
        onClose={() => setIsClientPickerOpen(false)}
      />

      {/* Product Configurator Modal */}
      {configProduct && (
        <PdvItemConfigModal
          product={configProduct}
          initialItem={editingItemIndex !== null ? items[editingItemIndex] : null}
          onClose={() => {
            setConfigProduct(null);
            setEditingItemIndex(null);
          }}
          onOpenLightbox={(prod) => setLightboxProduct(prod)}
          onConfirm={handleConfirmConfiguredItem}
        />
      )}

      {/* Product Photo Zoom Lightbox */}
      {lightboxProduct && lightboxProduct.photoUrl && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/92 backdrop-blur-md flex flex-col animate-in fade-in"
          onClick={() => setLightboxProduct(null)}
        >
          <div
            className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 text-white border-b border-white/10 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-xs font-mono text-cyan-300 font-bold">
                {lightboxProduct.code}
              </div>
              <div className="text-sm sm:text-base font-bold truncate">
                {lightboxProduct.name}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-plain="true"
                onClick={() =>
                  setLightboxZoom((z) => (z >= 2.2 ? 1 : z >= 1.5 ? 2.2 : 1.5))
                }
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer num-tabular"
              >
                {lightboxZoom > 1 ? (
                  <ZoomOut className="w-3.5 h-3.5" />
                ) : (
                  <ZoomIn className="w-3.5 h-3.5" />
                )}
                <span>{lightboxZoom}x</span>
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={() => {
                  const prod = lightboxProduct;
                  setLightboxProduct(null);
                  if (!configProduct || configProduct.id !== prod.id) {
                    setEditingItemIndex(null);
                    setConfigProduct(prod);
                  }
                }}
                className="px-4 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                Selecionar Produto
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={() => setLightboxProduct(null)}
                aria-label="Fechar ampliação"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 overflow-auto flex items-center justify-center p-4 sm:p-8"
            onClick={() => setLightboxProduct(null)}
          >
            <img
              src={lightboxProduct.photoUrl}
              alt={lightboxProduct.name}
              referrerPolicy="no-referrer"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxZoom((z) => (z >= 2.2 ? 1 : z >= 1.5 ? 2.2 : 1.5));
              }}
              style={{ transform: `scale(${lightboxZoom})` }}
              className="max-h-[78vh] max-w-full object-contain rounded-2xl bg-white p-2 shadow-2xl transition-transform duration-200 cursor-zoom-in"
            />
          </div>
        </div>
      )}

      {/* Non-blocking Quick-Add Toast */}
      {toastMessage && (
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[75] px-4 py-2.5 rounded-full text-white text-xs font-bold shadow-xl border border-cyan-400/25 flex items-center gap-2 pointer-events-none animate-in fade-in"
        >
          <CheckCircle2 className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Post-Order Client PDF Note WhatsApp Dispatch Modal */}
      {completedOrderContext && (
        <ClientOrderWhatsAppModal
          isOpen={true}
          mode="post_order"
          order={completedOrderContext.order}
          customer={completedOrderContext.customer}
          operationalMovements={completedOrderContext.operationalMovements}
          products={products}
          onClose={() => {
            const createdId = completedOrderContext.order.id;
            setCompletedOrderContext(null);
            onClose();
            if (onOrderCreated) onOrderCreated(createdId);
          }}
          onStartNewOrder={() => {
            setCompletedOrderContext(null);
          }}
          onSendToSupplierWhatsApp={() => {
            const text = generateSupplierOrderText(completedOrderContext.order);
            openWhatsAppUrl(buildWhatsAppChatUrl(completedOrderContext.supplierPhone, text));
          }}
        />
      )}
    </div>
  );
};
