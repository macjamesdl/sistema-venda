import React, { useState } from 'react';
import {
  X,
  Share2,
  Printer,
  Copy,
  CheckCircle2,
  Clock,
  Truck,
  Building2,
  User,
  AlertTriangle,
  Send,
  Edit2,
  Trash2,
  FileText,
  Calendar,
  History,
  Ban,
  Save,
  Plus,
  Minus,
  Search,
  DollarSign,
  Percent,
  CreditCard,
  ShieldCheck,
  FileSpreadsheet,
  Receipt,
  MessageCircle,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';
import { Order, OrderStatus, OrderItem, PricingBasis } from '../../types';
import { formatCurrency, formatPhone } from '../../lib/formatters';
import { useSales, getOrderStatusLabel } from '../../context/SalesContext';
import { useAuth } from '../../context/AuthContext';
import {
  calculateOrderReceivable,
  findCatalogProductForItem,
  getCatalogCostInItemUnit,
  getPriceTierLabel,
  getProductTierPriceForBasis,
  resolveOrderItemDisplayName,
} from '../../lib/orderCalculations';
import {
  generateOrderNotePdfFile,
  generateSupplierOrderNotePdfFile,
  shareOrDownloadPdfFile,
} from '../../lib/orderNotePdf';
import { ClientPaymentModal } from '../financial/ClientPaymentModal';
import { CommissionModal } from '../financial/CommissionModal';
import { ProtectedReceiptLink } from '../common/ProtectedReceiptLink';
import { ClientOrderWhatsAppModal } from './ClientOrderWhatsAppModal';
import { ActionPopover, ActionPopoverItem } from './ActionPopover';

interface OrderDetailsModalProps {
  order: Order | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenEdit?: (order: Order) => void;
}

export const OrderDetailsModal: React.FC<OrderDetailsModalProps> = ({
  order: orderProp,
  isOpen,
  onClose,
}) => {
  const {
    orders,
    updateOrder,
    updateOrderStatus,
    duplicateOrder,
    cancelOrder,
    deleteOrder,
    generateSupplierOrderText,
    products,
    customers,
    financialMovements,
    addExpense,
    deleteFinancialMovement,
    updateOrderCosts,
    fillOrderCostsFromCatalog,
  } = useSales();
  const { profile } = useAuth();

  const order = orderProp ? orders.find((o) => o.id === orderProp.id) || orderProp : null;

  const [copied, setCopied] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState('');
  const [statusFeedback, setStatusFeedback] = useState('');
  const [statusIsError, setStatusIsError] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [newStatusNote, setNewStatusNote] = useState('');
  const [costActionFeedback, setCostActionFeedback] = useState('');
  const [costActionIsError, setCostActionIsError] = useState(false);

  // Financial modals state
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isCommissionModalOpen, setIsCommissionModalOpen] = useState(false);
  const [commissionModalMode, setCommissionModalMode] = useState<'configure' | 'receive'>('configure');
  const [isClientWhatsAppOpen, setIsClientWhatsAppOpen] = useState(false);

  // Editable fields state
  const [editDeliveryAddress, setEditDeliveryAddress] = useState('');
  const [editReferencePoint, setEditReferencePoint] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editPaymentMethod, setEditPaymentMethod] = useState('');
  const [editPaymentTerms, setEditPaymentTerms] = useState('');
  const [editItems, setEditItems] = useState<OrderItem[]>([]);

  // Inline product add state during Edit Mode
  const [editAddOpen, setEditAddOpen] = useState(false);
  const [editProductSearch, setEditProductSearch] = useState('');
  const [editAddProductId, setEditAddProductId] = useState('');
  const [editAddUnit, setEditAddUnit] = useState<'duzia' | 'dezena' | 'unidade'>('duzia');
  const [editAddQty, setEditAddQty] = useState(1);
  const [editAddExtraUnits, setEditAddExtraUnits] = useState(0);
  const [editNotice, setEditNotice] = useState('');

  // Inline cost editing inside Order Note Edit Mode (isolated per order, never mutates catalog)
  const [editCostDrafts, setEditCostDrafts] = useState<Record<number, string>>({});
  const [editCostBasis, setEditCostBasis] = useState<Record<number, 'piece' | 'pack'>>({});
  const [didEditItemCosts, setDidEditItemCosts] = useState(false);

  // Cost editing state (preserves historical cost per order)
  const [isEditingCosts, setIsEditingCosts] = useState(false);
  const [itemCostDrafts, setItemCostDrafts] = useState<Record<number, string>>({});
  const [orderCostDraft, setOrderCostDraft] = useState<string>('');
  const [isSavingCosts, setIsSavingCosts] = useState(false);

  // Operational cost state (freight, motoboy, packaging — internal only)
  const [showAddOpCost, setShowAddOpCost] = useState(false);
  const [opCategory, setOpCategory] = useState('Frete / Envio');
  const [opAmount, setOpAmount] = useState<string>('');
  const [opDescription, setOpDescription] = useState('');
  const [opPaymentMethod, setOpPaymentMethod] = useState('Cartão de Débito / PIX');
  const [opDate, setOpDate] = useState(new Date().toISOString().split('T')[0]);
  const [isSavingOpCost, setIsSavingOpCost] = useState(false);

  React.useEffect(() => {
    setIsEditing(false);
    setEditNotice('');
    setIsSavingEdit(false);
    setDidEditItemCosts(false);
    setEditCostDrafts({});
    setEditCostBasis({});
    setShowDeleteConfirm(false);
    setShowCancelConfirm(false);
  }, [orderProp?.id, isOpen]);

  if (!isOpen || !order) return null;

  const previewHasItemCosts = editItems.some(
    (it) => (it.totalCost !== undefined && it.totalCost > 0) || (it.costPrice !== undefined && it.costPrice > 0)
  );
  const previewOrderForCalc: Order = isEditing
    ? {
        ...order,
        items: editItems,
        totalAmount: Number(editItems.reduce((s, it) => s + it.subtotal, 0).toFixed(2)),
        ...(didEditItemCosts || previewHasItemCosts
          ? {
              totalCost: previewHasItemCosts
                ? Number(editItems.reduce((s, it) => s + (it.totalCost || 0), 0).toFixed(2))
                : 0,
            }
          : {}),
      }
    : order;
  const calc = calculateOrderReceivable(previewOrderForCalc, products);
  const isCancelled = order.orderStatus === 'cancelado' || order.status === 'cancelled';

  const orderOperationalMovements = financialMovements.filter(
    (m) =>
      m.type === 'despesa_operacional' &&
      (m.orderId === order.id || (order.orderNumber && m.orderNumber === order.orderNumber))
  );
  const orderOperationalTotal = Number(
    orderOperationalMovements.reduce((sum, m) => sum + (Number(m.amount) || 0), 0).toFixed(2)
  );

  const handleSaveOperationalCost = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(opAmount);
    if (!val || val <= 0 || isNaN(val)) return;

    setIsSavingOpCost(true);
    try {
      const clientShortLabel = order.clientShortName || order.clientName || 'Cliente';
      await addExpense({
        category: opCategory,
        description:
          opDescription.trim() || `${opCategory} — Pedido #${order.orderNumber} (${clientShortLabel})`,
        amount: val,
        date: opDate || new Date().toISOString().split('T')[0],
        paymentMethod: opPaymentMethod,
        orderId: order.id,
        orderNumber: order.orderNumber,
        clientId: order.clientId || order.customerId,
        clientName: clientShortLabel,
        notes: `Custo operacional lançado no Pedido #${order.orderNumber}`,
      });
      setOpAmount('');
      setOpDescription('');
      setShowAddOpCost(false);
      setCostActionFeedback(`Custo operacional (${opCategory}: ${formatCurrency(val)}) registrado na Área D!`);
      setTimeout(() => setCostActionFeedback(''), 4000);
    } finally {
      setIsSavingOpCost(false);
    }
  };

  const handleStartEditCosts = () => {
    const drafts: Record<number, string> = {};
    (order.items || []).forEach((it, idx) => {
      drafts[idx] = it.costPrice !== undefined && it.costPrice > 0 ? String(it.costPrice) : '';
    });
    setItemCostDrafts(drafts);
    setOrderCostDraft(order.totalCost !== undefined && order.totalCost > 0 ? String(order.totalCost) : '');
    setIsEditingCosts(true);
  };

  const handleSaveCosts = async () => {
    setIsSavingCosts(true);
    try {
      const parsedItemCosts: { index: number; costPrice: number }[] = [];
      let sumItemsCost = 0;
      let anyItemEntered = false;

      (order.items || []).forEach((it, idx) => {
        const raw = itemCostDrafts[idx];
        const cp = raw !== undefined && raw.trim() !== '' ? Number(raw) : 0;
        if (cp > 0) {
          anyItemEntered = true;
          const u = it.unit || 'duzia';
          const pack = it.packQuantity || (u === 'dezena' ? 10 : u === 'unidade' ? 1 : u === 'caixa' ? 600 : 12);
          const extra = u === 'duzia' || u === 'dezena' ? Number(it.extraUnits) || 0 : 0;
          const qty = Number(it.quantity) || 1;
          const pcs = it.totalPieces || Math.max(1, qty * pack + extra);
          sumItemsCost +=
            extra !== 0 && (u === 'duzia' || u === 'dezena')
              ? (pcs / pack) * cp
              : cp * qty;
          parsedItemCosts.push({ index: idx, costPrice: cp });
        } else if (it.costPrice && it.costPrice > 0 && raw === '') {
          parsedItemCosts.push({ index: idx, costPrice: 0 });
        }
      });

      const manualTotal = orderCostDraft.trim() !== '' ? Number(orderCostDraft) : undefined;
      const finalTotal = anyItemEntered
        ? Number(sumItemsCost.toFixed(2))
        : manualTotal !== undefined
        ? Number(manualTotal.toFixed(2))
        : 0;

      await updateOrderCosts(order.id, parsedItemCosts, finalTotal);
      setIsEditingCosts(false);
      setCostActionIsError(false);
      setCostActionFeedback(
        finalTotal > 0
          ? 'Custos do pedido salvos. Valor a receber (Venda - Custo) atualizado!'
          : 'Custo zerado/não informado: Valor a receber mantido em R$ 0,00 pela regra de segurança.'
      );
      setTimeout(() => setCostActionFeedback(''), 4000);
    } catch (err: any) {
      setCostActionIsError(true);
      setCostActionFeedback(err?.message || 'Erro ao salvar custos do pedido.');
    } finally {
      setIsSavingCosts(false);
    }
  };

  const handleFillCatalogCosts = async () => {
    setIsSavingCosts(true);
    try {
      await fillOrderCostsFromCatalog(order.id);
      setCostActionIsError(false);
      setCostActionFeedback('Custos preenchidos com base no catálogo para este pedido (histórico preservado).');
      setTimeout(() => setCostActionFeedback(''), 4000);
    } catch (err: any) {
      setCostActionIsError(true);
      setCostActionFeedback(err?.message || 'Erro ao preencher custos pelo catálogo.');
    } finally {
      setIsSavingCosts(false);
    }
  };

  // Initialize edit fields when edit mode opened
  const handleStartEdit = () => {
    setEditDeliveryAddress(order.deliveryAddress || '');
    setEditReferencePoint(order.referencePoint || '');
    setEditNotes(order.notes || '');
    setEditPaymentMethod(order.paymentMethod || 'A combinar');
    setEditPaymentTerms(order.paymentTerms || '28 dias');
    const initialCostDrafts: Record<number, string> = {};
    const initialCostBasis: Record<number, 'piece' | 'pack'> = {};
    const mappedItems = order.items.map((it, idx) => {
      const u = it.unit || 'duzia';
      const pack = it.packQuantity || (u === 'dezena' ? 10 : u === 'caixa' ? 600 : u === 'unidade' ? 1 : 12);
      const qty = Number(it.quantity) || 0;
      const extra = u === 'duzia' || u === 'dezena' ? Number(it.extraUnits) || 0 : 0;
      const pieces = it.totalPieces || Math.max(1, qty * pack + extra);
      const basis: PricingBasis = it.pricingBasis || (u === 'unidade' ? 'piece' : u === 'dezena' ? 'ten' : 'dozen');
      const pPiece =
        it.pricePerPiece && it.pricePerPiece > 0
          ? it.pricePerPiece
          : Number(((it.unitPrice || 0) / pack).toFixed(2));
      const pDozen =
        it.pricePerDozen && it.pricePerDozen > 0
          ? it.pricePerDozen
          : Number((pPiece * 12).toFixed(2));

      const defaultCostBasis: 'piece' | 'pack' = basis === 'piece' || u === 'unidade' ? 'piece' : 'pack';
      initialCostBasis[idx] = defaultCostBasis;
      if (it.costPrice !== undefined && it.costPrice > 0) {
        initialCostDrafts[idx] =
          defaultCostBasis === 'piece' && u !== 'unidade'
            ? String(Number((it.costPrice / pack).toFixed(2)))
            : String(Number(it.costPrice.toFixed(2)));
      } else {
        initialCostDrafts[idx] = '';
      }

      return {
        ...it,
        unit: u,
        packQuantity: pack,
        quantity: qty,
        ...(extra !== 0 ? { extraUnits: extra } : {}),
        totalPieces: pieces,
        pricingBasis: basis,
        pricePerPiece: pPiece,
        pricePerDozen: pDozen,
      };
    });
    setEditItems(mappedItems);
    setEditCostDrafts(initialCostDrafts);
    setEditCostBasis(initialCostBasis);
    setDidEditItemCosts(false);
    setEditAddOpen(false);
    setEditProductSearch('');
    setEditAddProductId('');
    setEditAddUnit('duzia');
    setEditAddQty(1);
    setEditAddExtraUnits(0);
    setEditNotice('');
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (editItems.length === 0) {
      setEditNotice('O pedido precisa conter pelo menos 1 item.');
      return;
    }

    const totalDozens = editItems.reduce(
      (sum, it) =>
        sum +
        (it.unit === 'duzia' || !it.unit
          ? Number(it.quantity) || 0
          : it.unit === 'caixa'
          ? Math.round((it.totalPieces || 0) / 12)
          : 0),
      0
    );
    const totalPieces = editItems.reduce((sum, it) => {
      const pack =
        it.packQuantity ||
        (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : it.unit === 'caixa' ? 600 : 12);
      const extra = it.unit === 'duzia' || it.unit === 'dezena' || !it.unit ? Number(it.extraUnits) || 0 : 0;
      return sum + (it.totalPieces || Math.max(1, (Number(it.quantity) || 0) * pack + extra));
    }, 0);
    const totalAmount = Number(editItems.reduce((sum, it) => sum + it.subtotal, 0).toFixed(2));

    const hasItemLevelCost = editItems.some(
      (it) => (it.totalCost !== undefined && it.totalCost > 0) || (it.costPrice !== undefined && it.costPrice > 0)
    );
    const computedTotalCost = hasItemLevelCost
      ? Number(
          editItems
            .reduce((sum, it) => {
              const pack =
                it.packQuantity ||
                (it.unit === 'dezena' ? 10 : it.unit === 'unidade' ? 1 : it.unit === 'caixa' ? 600 : 12);
              const extra =
                it.unit === 'duzia' || it.unit === 'dezena' || !it.unit ? Number(it.extraUnits) || 0 : 0;
              const pcs = it.totalPieces || Math.max(1, (Number(it.quantity) || 0) * pack + extra);
              if (it.totalCost !== undefined && it.totalCost > 0) return sum + it.totalCost;
              if (it.costPrice && it.costPrice > 0) {
                return (
                  sum +
                  (extra !== 0 && (it.unit === 'duzia' || it.unit === 'dezena')
                    ? (pcs / pack) * it.costPrice
                    : it.costPrice * (Number(it.quantity) || 0))
                );
              }
              return sum;
            }, 0)
            .toFixed(2)
        )
      : undefined;

    setIsSavingEdit(true);
    try {
      await updateOrder(order.id, {
        deliveryAddress: editDeliveryAddress,
        referencePoint: editReferencePoint,
        notes: editNotes,
        paymentMethod: editPaymentMethod,
        paymentTerms: editPaymentTerms,
        items: editItems,
        itemsCount: editItems.length,
        totalDozens,
        totalPieces,
        subtotalAmount: totalAmount,
        totalAmount,
        ...(computedTotalCost !== undefined
          ? { totalCost: computedTotalCost }
          : didEditItemCosts
          ? { totalCost: 0 }
          : {}),
      });

      setEditNotice('');
      setDidEditItemCosts(false);
      setIsEditing(false);
      setPdfFeedback('Alterações do pedido salvas! Já pode exportar a Nota em PDF atualizada.');
      setTimeout(() => setPdfFeedback(''), 5000);
    } catch (err: any) {
      setEditNotice(err?.message || 'Erro ao salvar alterações do pedido. Tente novamente.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const recalcEditItemTotals = (it: OrderItem, qty: number, nextExtra: number): OrderItem => {
    const u = it.unit || 'duzia';
    const pack =
      it.packQuantity || (u === 'dezena' ? 10 : u === 'caixa' ? 600 : u === 'unidade' ? 1 : 12);
    const clampedExtra =
      u === 'duzia' || u === 'dezena' ? Math.max(-(qty * pack - 1), nextExtra) : 0;
    const pieces = u === 'unidade' ? qty : Math.max(1, qty * pack + clampedExtra);
    const isPiece = it.pricingBasis === 'piece' || u === 'unidade';
    const piecePrice =
      it.pricePerPiece && it.pricePerPiece > 0
        ? it.pricePerPiece
        : Number(((it.unitPrice || 0) / pack).toFixed(2));
    const packPrice =
      u === 'dezena' || u === 'unidade'
        ? it.unitPrice
        : it.pricePerDozen && it.pricePerDozen > 0
        ? it.pricePerDozen
        : it.unitPrice;

    const subtotal = isPiece
      ? Number((pieces * piecePrice).toFixed(2))
      : clampedExtra !== 0
      ? Number(((pieces / pack) * packPrice).toFixed(2))
      : Number((qty * packPrice).toFixed(2));

    const totalCost =
      it.costPrice && it.costPrice > 0
        ? clampedExtra !== 0 && (u === 'duzia' || u === 'dezena')
          ? Number(((pieces / pack) * it.costPrice).toFixed(2))
          : Number((it.costPrice * qty).toFixed(2))
        : it.totalCost;

    const nextItem: OrderItem = {
      ...it,
      quantity: qty,
      totalPieces: pieces,
      subtotal,
      ...(totalCost !== undefined ? { totalCost } : {}),
    };
    if (clampedExtra !== 0) {
      nextItem.extraUnits = clampedExtra;
    } else {
      delete nextItem.extraUnits;
    }
    return nextItem;
  };

  const handleItemQtyChange = (index: number, newQty: number) => {
    const updated = [...editItems];
    const it = { ...updated[index] };
    const qty = Math.max(1, Number.isNaN(newQty) ? 1 : newQty);
    const currentExtra = it.unit === 'duzia' || it.unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
    updated[index] = recalcEditItemTotals(it, qty, currentExtra);
    setEditItems(updated);
  };

  const handleItemExtraUnitsChange = (index: number, delta: number) => {
    const updated = [...editItems];
    const it = { ...updated[index] };
    if (it.unit !== 'duzia' && it.unit !== 'dezena') return;
    const currentExtra = Number(it.extraUnits) || 0;
    updated[index] = recalcEditItemTotals(it, Math.max(1, Number(it.quantity) || 1), currentExtra + delta);
    setEditItems(updated);
  };

  const handleItemUnitChange = (index: number, newUnit: 'duzia' | 'dezena' | 'unidade') => {
    const updated = [...editItems];
    const it = { ...updated[index] };
    if (it.unit === newUnit) return;
    const oldUnit = it.unit || 'duzia';
    const oldPack =
      it.packQuantity || (oldUnit === 'dezena' ? 10 : oldUnit === 'unidade' ? 1 : 12);
    const oldExtra = oldUnit === 'duzia' || oldUnit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
    const oldPieces = it.totalPieces || Math.max(1, it.quantity * oldPack + oldExtra);

    const newPack = newUnit === 'unidade' ? 1 : newUnit === 'dezena' ? 10 : 12;
    let pieceVal =
      it.pricePerPiece && it.pricePerPiece > 0
        ? it.pricePerPiece
        : Number(((it.unitPrice || 0) / oldPack).toFixed(2));
    if (pieceVal <= 0) {
      const catalogProd = products.find((p) => p.id === it.productId || p.code === it.code);
      if (catalogProd) {
        pieceVal = getProductTierPriceForBasis(catalogProd, order.priceTier || 'lojista', 'piece');
      }
    }
    const newPackPrice = newUnit === 'unidade' ? pieceVal : Number((pieceVal * newPack).toFixed(2));

    let nextQty = it.quantity;
    let nextExtra = oldExtra;
    if (newUnit === 'unidade') {
      nextQty = Math.max(1, oldPieces);
      nextExtra = 0;
    } else if (oldUnit === 'unidade') {
      nextQty = Math.max(1, Math.floor(oldPieces / newPack));
      nextExtra = oldPieces - nextQty * newPack;
    } else {
      nextExtra = Math.max(-(nextQty * newPack - 1), oldExtra);
    }

    it.unit = newUnit;
    it.packQuantity = newPack;
    if (newUnit === 'unidade') {
      it.pricingBasis = 'piece';
    } else if (it.pricingBasis !== 'piece') {
      it.pricingBasis = newUnit === 'dezena' ? 'ten' : 'dozen';
    }
    it.pricePerPiece = pieceVal;
    it.pricePerDozen = Number((pieceVal * 12).toFixed(2));
    it.unitPrice = newPackPrice;

    if (it.costPrice && it.costPrice > 0) {
      const costPerPiece = it.costPrice / oldPack;
      it.costPrice = Number((costPerPiece * newPack).toFixed(2));
    }

    const updatedItem = recalcEditItemTotals(it, nextQty, nextExtra);
    updated[index] = updatedItem;
    setEditItems(updated);

    const nextCostBasis: 'piece' | 'pack' =
      newUnit === 'unidade' ? 'piece' : editCostBasis[index] || 'pack';
    setEditCostBasis((prev) => ({ ...prev, [index]: nextCostBasis }));
    if (updatedItem.costPrice && updatedItem.costPrice > 0) {
      setEditCostDrafts((prev) => ({
        ...prev,
        [index]:
          nextCostBasis === 'piece' && newUnit !== 'unidade'
            ? String(Number((updatedItem.costPrice! / newPack).toFixed(2)))
            : String(Number(updatedItem.costPrice!.toFixed(2))),
      }));
    }
  };

  const handleItemCostChange = (index: number, rawValue: string) => {
    setEditCostDrafts((prev) => ({ ...prev, [index]: rawValue }));
    setDidEditItemCosts(true);

    const updated = [...editItems];
    const it = { ...updated[index] };
    const u = it.unit || 'duzia';
    const pack =
      it.packQuantity || (u === 'dezena' ? 10 : u === 'caixa' ? 600 : u === 'unidade' ? 1 : 12);
    const extra = u === 'duzia' || u === 'dezena' ? Number(it.extraUnits) || 0 : 0;
    const qty = Math.max(1, Number(it.quantity) || 1);
    const pieces = u === 'unidade' ? qty : Math.max(1, qty * pack + extra);
    const basis = editCostBasis[index] || (it.pricingBasis === 'piece' || u === 'unidade' ? 'piece' : 'pack');

    const normalizedStr = rawValue.replace(',', '.').trim();
    const parsed = normalizedStr === '' ? 0 : parseFloat(normalizedStr);

    if (!normalizedStr || Number.isNaN(parsed) || parsed <= 0) {
      delete it.costPrice;
      delete it.totalCost;
    } else {
      const packCost =
        basis === 'piece' && u !== 'unidade'
          ? Number((parsed * pack).toFixed(2))
          : Number(parsed.toFixed(2));
      const totalCost =
        extra !== 0 && (u === 'duzia' || u === 'dezena')
          ? Number(((pieces / pack) * packCost).toFixed(2))
          : Number((packCost * qty).toFixed(2));
      it.costPrice = packCost;
      it.totalCost = totalCost;
    }

    updated[index] = it;
    setEditItems(updated);
  };

  const handleToggleEditCostBasis = (index: number) => {
    const it = editItems[index];
    if (!it || it.unit === 'unidade') return;
    const u = it.unit || 'duzia';
    const pack = it.packQuantity || (u === 'dezena' ? 10 : u === 'caixa' ? 600 : 12);
    const currentBasis = editCostBasis[index] || (it.pricingBasis === 'piece' ? 'piece' : 'pack');
    const nextBasis: 'piece' | 'pack' = currentBasis === 'piece' ? 'pack' : 'piece';

    setEditCostBasis((prev) => ({ ...prev, [index]: nextBasis }));

    if (it.costPrice && it.costPrice > 0) {
      const nextVal =
        nextBasis === 'piece'
          ? Number((it.costPrice / pack).toFixed(2))
          : Number(it.costPrice.toFixed(2));
      setEditCostDrafts((prev) => ({ ...prev, [index]: String(nextVal) }));
    } else {
      const currentRaw = (editCostDrafts[index] || '').replace(',', '.').trim();
      const parsed = parseFloat(currentRaw);
      if (currentRaw && !Number.isNaN(parsed) && parsed > 0) {
        const converted =
          nextBasis === 'piece' ? Number((parsed / pack).toFixed(2)) : Number((parsed * pack).toFixed(2));
        setEditCostDrafts((prev) => ({ ...prev, [index]: String(converted) }));
      }
    }
  };

  const handleItemPriceChange = (index: number, newPrice: number) => {
    const updated = [...editItems];
    const it = { ...updated[index] };
    const price = Math.max(0, Number.isNaN(newPrice) ? 0 : newPrice);
    const pack =
      it.packQuantity ||
      (it.unit === 'dezena' ? 10 : it.unit === 'caixa' ? 600 : it.unit === 'unidade' ? 1 : 12);
    const extra = it.unit === 'duzia' || it.unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
    const pieces =
      it.unit === 'unidade' ? it.quantity : Math.max(1, it.quantity * pack + extra);

    it.isManualPrice = true;
    if (it.pricingBasis === 'piece' || it.unit === 'unidade') {
      it.pricePerPiece = price;
      it.pricePerDozen = Number((price * 12).toFixed(2));
      it.unitPrice = it.unit === 'unidade' ? price : Number((price * pack).toFixed(2));
      it.subtotal = Number((pieces * price).toFixed(2));
    } else if (it.unit === 'dezena') {
      it.unitPrice = price;
      it.pricePerPiece = Number((price / pack).toFixed(2));
      it.pricePerDozen = Number((it.pricePerPiece * 12).toFixed(2));
      it.subtotal =
        extra !== 0
          ? Number(((pieces / pack) * price).toFixed(2))
          : Number((it.quantity * price).toFixed(2));
    } else {
      if (it.unit !== 'caixa') {
        it.pricePerDozen = price;
      }
      it.pricePerPiece = Number((price / pack).toFixed(2));
      it.unitPrice = price;
      it.subtotal =
        extra !== 0
          ? Number(((pieces / pack) * price).toFixed(2))
          : Number((it.quantity * price).toFixed(2));
    }
    updated[index] = it;
    setEditItems(updated);
  };

  const handleItemBasisChange = (index: number, newBasis: PricingBasis) => {
    const updated = [...editItems];
    const it = { ...updated[index] };
    if (it.pricingBasis === newBasis || it.unit === 'unidade') return;
    const pack = it.packQuantity || (it.unit === 'dezena' ? 10 : 12);
    const extra = it.unit === 'duzia' || it.unit === 'dezena' ? Number(it.extraUnits) || 0 : 0;
    const pieces = Math.max(1, it.quantity * pack + extra);
    it.pricingBasis = newBasis;
    if (newBasis === 'piece') {
      const pieceVal = it.pricePerPiece || Number((it.unitPrice / pack).toFixed(2));
      it.pricePerPiece = pieceVal;
      it.pricePerDozen = Number((pieceVal * 12).toFixed(2));
      it.unitPrice = Number((pieceVal * pack).toFixed(2));
      it.subtotal = Number((pieces * pieceVal).toFixed(2));
    } else {
      const packVal = it.unit === 'dezena' ? it.unitPrice : it.pricePerDozen || it.unitPrice;
      it.pricePerPiece = Number((packVal / pack).toFixed(2));
      it.pricePerDozen = Number((it.pricePerPiece * 12).toFixed(2));
      it.unitPrice = packVal;
      it.subtotal =
        extra !== 0
          ? Number(((pieces / pack) * packVal).toFixed(2))
          : Number((it.quantity * packVal).toFixed(2));
    }
    updated[index] = it;
    setEditItems(updated);
  };

  const handleRemoveEditItem = (index: number) => {
    if (editItems.length <= 1) {
      setEditNotice('O pedido deve manter pelo menos 1 produto. Para cancelar, use "Cancelar Pedido".');
      return;
    }
    setEditNotice('');
    setEditItems((prev) => prev.filter((_, i) => i !== index));
    setEditCostDrafts((prev) => {
      const next: Record<number, string> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const idx = Number(k);
        if (idx < index) next[idx] = v;
        else if (idx > index) next[idx - 1] = v;
      });
      return next;
    });
    setEditCostBasis((prev) => {
      const next: Record<number, 'piece' | 'pack'> = {};
      Object.entries(prev).forEach(([k, v]) => {
        const idx = Number(k);
        if (idx < index) next[idx] = v;
        else if (idx > index) next[idx - 1] = v;
      });
      return next;
    });
  };

  const handleAddEditItem = () => {
    const product = products.find((p) => p.id === editAddProductId);
    if (!product) {
      setEditNotice('Selecione um produto pelo código ou nome para adicionar.');
      return;
    }
    const tier = order.priceTier || 'lojista';
    const pack = editAddUnit === 'unidade' ? 1 : editAddUnit === 'dezena' ? 10 : 12;
    const baseDozenPrice = getProductTierPriceForBasis(product, tier, 'dozen');
    const piecePrice = getProductTierPriceForBasis(product, tier, 'piece');
    const packPrice =
      editAddUnit === 'unidade'
        ? piecePrice
        : editAddUnit === 'dezena'
        ? getProductTierPriceForBasis(product, tier, 'ten')
        : baseDozenPrice;

    const qty = Math.max(1, editAddQty || 1);
    const clampedExtra =
      editAddUnit === 'unidade' ? 0 : Math.max(-(qty * pack - 1), editAddExtraUnits || 0);
    const totalPcs = editAddUnit === 'unidade' ? qty : Math.max(1, qty * pack + clampedExtra);
    const subtotal =
      editAddUnit === 'unidade'
        ? Number((totalPcs * piecePrice).toFixed(2))
        : clampedExtra !== 0
        ? Number(((totalPcs / pack) * packPrice).toFixed(2))
        : Number((qty * packPrice).toFixed(2));

    const rawUnitCost = getCatalogCostInItemUnit(product, editAddUnit, pack);
    const unitCost = rawUnitCost !== undefined && rawUnitCost > 0 ? Number(rawUnitCost.toFixed(2)) : undefined;
    const itemTotalCost =
      unitCost !== undefined
        ? clampedExtra !== 0 && (editAddUnit === 'duzia' || editAddUnit === 'dezena')
          ? Number(((totalPcs / pack) * unitCost).toFixed(2))
          : Number((unitCost * qty).toFixed(2))
        : undefined;

    const newItem: OrderItem = {
      productId: product.id,
      code: product.code || '',
      name: product.name,
      quantity: qty,
      ...(clampedExtra !== 0 ? { extraUnits: clampedExtra } : {}),
      unit: editAddUnit,
      packQuantity: pack,
      totalPieces: totalPcs,
      unitPrice: packPrice,
      pricePerDozen: Number((piecePrice * 12).toFixed(2)),
      pricePerPiece: piecePrice,
      pricingBasis: editAddUnit === 'unidade' ? 'piece' : editAddUnit === 'dezena' ? 'ten' : 'dozen',
      priceTier: tier,
      isManualPrice: false,
      subtotal,
      ...(unitCost !== undefined ? { costPrice: unitCost } : {}),
      ...(itemTotalCost !== undefined ? { totalCost: itemTotalCost } : {}),
    };

    const nextIdx = editItems.length;
    setEditItems((prev) => [...prev, newItem]);
    setEditCostBasis((prev) => ({ ...prev, [nextIdx]: editAddUnit === 'unidade' ? 'piece' : 'pack' }));
    setEditCostDrafts((prev) => ({
      ...prev,
      [nextIdx]: unitCost !== undefined ? String(unitCost) : '',
    }));
    setEditAddOpen(false);
    setEditProductSearch('');
    setEditAddProductId('');
    setEditAddQty(1);
    setEditAddExtraUnits(0);
    setEditNotice('');
  };

  const handleDuplicate = async () => {
    if (confirm(`Deseja duplicar o pedido #${order.orderNumber}? Um novo pedido será gerado com o próximo número sequencial.`)) {
      try {
        await duplicateOrder(order.id);
        onClose();
      } catch (err: any) {
        setStatusIsError(true);
        setStatusFeedback(err?.message || 'Erro ao duplicar pedido.');
      }
    }
  };

  const handleConfirmCancel = async () => {
    try {
      await cancelOrder(order.id, cancelReason.trim() || 'Cancelamento solicitado pelo usuário.');
      setShowCancelConfirm(false);
      setStatusIsError(false);
      setStatusFeedback(`Pedido #${order.orderNumber} cancelado.`);
      setTimeout(() => setStatusFeedback(''), 4000);
    } catch (err: any) {
      setShowCancelConfirm(false);
      setStatusIsError(true);
      setStatusFeedback(err?.message || 'Erro ao cancelar pedido.');
    }
  };

  const normalizeOrderStatusValue = (st?: OrderStatus): OrderStatus => {
    switch (st) {
      case 'sent_to_supplier':
        return 'enviado_ao_fornecedor';
      case 'confirmed':
        return 'confirmado';
      case 'dispatched':
        return 'em_transporte';
      case 'delivered':
        return 'entregue';
      case 'cancelled':
        return 'cancelado';
      default:
        return st || 'registrado';
    }
  };

  const currentNormalizedStatus = normalizeOrderStatusValue(order.orderStatus || order.status);

  const handleStatusChange = async (newStatus: OrderStatus) => {
    if (newStatus === currentNormalizedStatus) return;
    try {
      await updateOrderStatus(order.id, newStatus, newStatusNote.trim() || undefined);
      setNewStatusNote('');
      setIsUpdatingStatus(false);
      setStatusIsError(false);
      setStatusFeedback(`Status do pedido #${order.orderNumber} salvo como "${getOrderStatusLabel(newStatus)}".`);
      setTimeout(() => setStatusFeedback(''), 4000);
    } catch (err: any) {
      setStatusIsError(true);
      setStatusFeedback(err?.message || 'Erro ao atualizar status.');
    }
  };

  const handleCopyText = () => {
    const text = generateSupplierOrderText(order);
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadNotePdf = async () => {
    const customer = customers.find((c) => c.id === order.clientId || c.id === order.customerId);
    const { fileName, blob } = generateOrderNotePdfFile(
      order,
      customer,
      orderOperationalMovements,
      false,
      products
    );
    const result = await shareOrDownloadPdfFile({
      blob,
      fileName,
      title: `Nota do Pedido #${order.orderNumber}`,
      text: `Nota do pedido #${order.orderNumber} — ${order.clientShortName || order.clientName || order.customerName}`,
    });
    if (result !== 'cancelled') {
      setPdfFeedback(
        result === 'shared'
          ? `Nota do pedido compartilhada: ${fileName}`
          : `Nota do pedido gerada para o cliente: ${fileName}`
      );
      setTimeout(() => setPdfFeedback(''), 4000);
    }
  };

  const handleDownloadSupplierNotePdf = async () => {
    const customer = customers.find((c) => c.id === order.clientId || c.id === order.customerId);
    const { fileName, blob } = generateSupplierOrderNotePdfFile(order, customer, products, false);
    const result = await shareOrDownloadPdfFile({
      blob,
      fileName,
      title: `Nota Fornecedor — Pedido #${order.orderNumber}`,
      text: `Nota de separação do pedido #${order.orderNumber} — ${order.clientShortName || order.clientName || order.customerName}`,
    });
    if (result !== 'cancelled') {
      setPdfFeedback(
        result === 'shared'
          ? `Nota PDF Fornecedor compartilhada: ${fileName}`
          : `Nota PDF Fornecedor gerada (separação e conferência de custo): ${fileName}`
      );
      setTimeout(() => setPdfFeedback(''), 4000);
    }
  };

  const handleSendToSupplierWhatsApp = () => {
    const text = generateSupplierOrderText(order);
    const supplierPhone = profile?.supplierWhatsapp || '';
    const cleanPhone = supplierPhone.replace(/\D/g, '');
    const waUrl = cleanPhone
      ? `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank');

    if (order.orderStatus === 'registrado' || order.status === 'draft') {
      updateOrderStatus(order.id, 'enviado_ao_fornecedor', 'Encaminhado ao WhatsApp do fornecedor.').catch(
        (err: any) => {
          setStatusIsError(true);
          setStatusFeedback(
            err?.message || 'Status do pedido já foi alterado por outro membro da equipe.'
          );
        }
      );
    }
  };

  const repCompany = order.representativeCompany || 'Seu Fornecedor';
  const supplierName =
    !order.supplierName || /global\s*imports/i.test(order.supplierName)
      ? 'Importador'
      : order.supplierName;
  const commercialContact =
    order.commercialContact && !/hewerton/i.test(order.commercialContact)
      ? order.commercialContact.trim()
      : '';
  const clientDisplayName = order.clientName || order.customerName || 'Cliente';
  const clientShort = order.clientShortName ? ` (${order.clientShortName})` : '';
  const deliveryAddress = order.deliveryAddress || 'Local a combinar no polo comercial';

  // Calculate items summary for display
  const activeItems = isEditing ? editItems : order.items;
  const filteredEditProducts = products.filter((p) => {
    const q = editProductSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (p.code || '').toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      (p.category || '').toLowerCase().includes(q)
    );
  });

  const totalDozens = activeItems.reduce(
    (sum, it) =>
      sum +
      (it.unit === 'duzia' || !it.unit
        ? it.quantity
        : it.unit === 'caixa'
        ? Math.round((it.totalPieces || it.quantity * (it.packQuantity || 600)) / 12)
        : 0),
    0
  );
  const totalDezenas = activeItems.reduce((sum, it) => sum + (it.unit === 'dezena' ? it.quantity : 0), 0);
  const totalLooseUnits = activeItems.reduce((sum, it) => {
    if (it.unit === 'unidade') return sum + (Number(it.quantity) || 0);
    if (it.unit === 'duzia' || it.unit === 'dezena' || !it.unit) return sum + (Number(it.extraUnits) || 0);
    return sum;
  }, 0);
  const totalPieces = activeItems.reduce((sum, it) => {
    if (it.totalPieces) return sum + it.totalPieces;
    const pack =
      it.packQuantity || (it.unit === 'dezena' ? 10 : it.unit === 'duzia' ? 12 : it.unit === 'caixa' ? 600 : 1);
    const extra = it.unit === 'duzia' || it.unit === 'dezena' || !it.unit ? Number(it.extraUnits) || 0 : 0;
    return sum + Math.max(1, it.quantity * pack + extra);
  }, 0);
  const looseSummary =
    totalLooseUnits > 0
      ? `${totalLooseUnits} ${totalLooseUnits === 1 ? 'un' : 'uns'}`
      : totalLooseUnits < 0
      ? `-${Math.abs(totalLooseUnits)} un`
      : '';
  const volumeSummaryLabel =
    [
      totalDozens > 0 ? `${totalDozens} ${totalDozens === 1 ? 'dúzia' : 'dúzias'}` : '',
      totalDezenas > 0 ? `${totalDezenas} ${totalDezenas === 1 ? 'dezena' : 'dezenas'}` : '',
      looseSummary,
    ]
      .filter(Boolean)
      .join(' + ') || '0 peças';

  const getBadgeInfo = (st?: OrderStatus) => {
    switch (st) {
      case 'draft':
        return { label: 'Rascunho', color: 'bg-white/10 text-slate-200 border-white/15' };
      case 'registrado':
        return { label: 'Registrado', color: 'bg-sky-400/15 text-sky-200 border-sky-400/25' };
      case 'enviado_ao_fornecedor':
      case 'sent_to_supplier':
        return { label: 'No Fornecedor', color: 'bg-indigo-400/15 text-indigo-200 border-indigo-400/25' };
      case 'confirmado':
      case 'confirmed':
        return { label: 'Confirmado Fornecedor', color: 'bg-amber-400/15 text-amber-200 border-amber-400/25' };
      case 'em_transporte':
      case 'dispatched':
        return { label: 'Em Transporte', color: 'bg-purple-400/15 text-purple-200 border-purple-400/25' };
      case 'entregue':
      case 'delivered':
        return { label: 'Entregue', color: 'bg-emerald-400/15 text-emerald-200 border-emerald-400/25' };
      case 'cancelado':
      case 'cancelled':
        return { label: 'Cancelado', color: 'bg-rose-400/15 text-rose-200 border-rose-400/25' };
      default:
        return { label: 'Registrado', color: 'bg-white/10 text-slate-200 border-white/15' };
    }
  };

  const badge = getBadgeInfo(order.orderStatus || order.status);
  const formattedOrderDate = (() => {
    const raw = (order.orderDate || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split('-');
      return `${d}/${m}/${y}`;
    }
    return raw || new Date(order.createdAt).toLocaleDateString('pt-BR');
  })();
  const financialStatusLabel =
    order.financialStatus === 'a_conferir'
      ? 'A conferir'
      : order.financialStatus === 'parcialmente_pago'
      ? 'Parcial'
      : order.financialStatus === 'pago' || order.financialStatus === 'paid'
      ? 'Pago'
      : order.financialStatus === 'pendente' || order.financialStatus === 'pending'
      ? 'Pendente'
      : order.financialStatus;
  const footerProductsTotal = isEditing
    ? editItems.reduce((s, it) => s + it.subtotal, 0)
    : order.totalAmount;
  const footerEffectiveOp =
    orderOperationalTotal > 0 ? orderOperationalTotal : Number(order.operationalCost || 0);
  const footerGrandTotal = Number((footerProductsTotal + footerEffectiveOp).toFixed(2));

  const pdfSupplierMenuItems: ActionPopoverItem[] = [
    {
      id: 'pdf-client',
      label: 'Tirar Nota PDF Cliente',
      description: 'Planilha de venda e total (sem custos)',
      icon: <FileSpreadsheet className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />,
      onClick: () => handleDownloadNotePdf(),
    },
    {
      id: 'pdf-supplier',
      label: 'Nota PDF Fornecedor',
      description: 'Separação, quantidades e custos',
      icon: <FileText className="w-4 h-4 text-blue-500 dark:text-blue-400" />,
      onClick: () => handleDownloadSupplierNotePdf(),
    },
    {
      id: 'wa-supplier',
      label: 'WhatsApp Fornecedor',
      description: 'Encaminhar pedido formatado',
      icon: <Share2 className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />,
      dividerBefore: true,
      onClick: () => handleSendToSupplierWhatsApp(),
    },
  ];

  const moreActionsMenuItems: ActionPopoverItem[] = [
    {
      id: 'copy',
      label: copied ? 'Ficha Copiada!' : 'Copiar Ficha',
      description: 'Texto formatado para envio rápido',
      icon: copied ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
      ) : (
        <Copy className="w-4 h-4 text-[var(--text-secondary)]" />
      ),
      onClick: () => handleCopyText(),
    },
    ...(!isEditing && order.orderStatus !== 'cancelado'
      ? [
          {
            id: 'edit',
            label: 'Editar Pedido',
            description: 'Ajustar itens, quantidades e preços',
            icon: <Edit2 className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />,
            onClick: () => handleStartEdit(),
          } as ActionPopoverItem,
        ]
      : []),
    {
      id: 'duplicate',
      label: 'Duplicar Pedido',
      description: 'Clonar com novo número sequencial',
      icon: <Copy className="w-4 h-4 text-blue-500 dark:text-blue-400" />,
      onClick: () => handleDuplicate(),
    },
    {
      id: 'history',
      label: showHistory ? 'Ocultar Histórico' : 'Histórico',
      description: 'Linha do tempo de alterações',
      icon: <History className="w-4 h-4 text-[var(--text-secondary)]" />,
      badge: String(order.statusHistory?.length || 1),
      onClick: () => setShowHistory((prev) => !prev),
    },
    order.orderStatus !== 'cancelado' && order.status !== 'cancelled'
      ? {
          id: 'cancel',
          label: 'Cancelar Pedido',
          description: 'Preserva no histórico como cancelado',
          icon: <Ban className="w-4 h-4" />,
          tone: 'danger',
          dividerBefore: true,
          onClick: () => setShowCancelConfirm(true),
        }
      : {
          id: 'delete',
          label: 'Excluir do Histórico',
          description: 'Remove permanentemente este registro',
          icon: <Trash2 className="w-4 h-4" />,
          tone: 'danger',
          dividerBefore: true,
          onClick: () => setShowDeleteConfirm(true),
        },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[3px] flex justify-end overflow-hidden animate-in fade-in print:static print:bg-white print:block print:overflow-visible"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[var(--bg-canvas)] w-full max-w-3xl h-[100dvh] flex flex-col shadow-2xl border-l border-[var(--border-strong)] overflow-hidden animate-in slide-in-from-right duration-200 print:bg-white print:h-auto print:max-h-none print:max-w-none print:shadow-none print:border-none"
      >
        {/* Modal Top Header (Deep Navy Anchor, Sticky, Hidden on Print) */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-3 sm:py-4 text-white flex items-center justify-between gap-2 shrink-0 border-b border-white/10 print:hidden"
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/25 items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-sm sm:text-base font-bold tracking-tight num-tabular">
                  Pedido #{order.orderNumber}
                </h2>
                <span className={`text-[10px] font-medium px-2.5 py-0.5 rounded-full border ${badge.color}`}>
                  {badge.label}
                </span>
                <span className="hidden sm:inline-flex text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/25">
                  {financialStatusLabel}
                </span>
                <span className="hidden sm:inline-flex text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 border border-white/15">
                  {getPriceTierLabel(order.priceTier)}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300/80 mt-0.5 truncate num-tabular">
                <span>{formattedOrderDate}</span>
                <span className="sm:hidden"> • {financialStatusLabel} • {getPriceTierLabel(order.priceTier)}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-plain="true"
              onClick={handleDownloadNotePdf}
              className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              title="Tirar Nota do Pedido (PDF para Cliente — sem custos)"
            >
              <Printer className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              data-plain="true"
              onClick={onClose}
              aria-label="Fechar pedido"
              className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Unified Scrollable Area */}
        <div className="flex-1 overflow-y-auto overscroll-contain print:overflow-visible">
          {/* Structured 1-Line Action Bar (Primary CTA + PDFs & Fornecedor Dropdown + Mais ações Menu) */}
          <div className="px-4 sm:px-6 py-3 bg-[var(--bg-card)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 print:hidden">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
              {/* 1. Primary CTA */}
              <button
                type="button"
                data-plain="true"
                onClick={() => setIsClientWhatsAppOpen(true)}
                className="flex-1 sm:flex-none px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-[0_6px_18px_-6px_rgba(6,182,212,0.5)] transition-all cursor-pointer whitespace-nowrap"
                title="Enviar Nota em PDF e valor a pagar direto no WhatsApp do Cliente"
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Enviar Nota (WhatsApp)</span>
              </button>

              {/* 2. Secondary Dropdown: PDFs & Fornecedor */}
              <ActionPopover
                headerLabel="Documentos & Envio"
                items={pdfSupplierMenuItems}
                align="left"
                widthClassName="w-64"
                trigger={({ isOpen, onClick, buttonRef }) => (
                  <button
                    ref={buttonRef}
                    type="button"
                    data-plain="true"
                    onClick={onClick}
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    className={`px-3.5 py-2 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isOpen
                        ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                        : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 text-cyan-500 dark:text-cyan-400 shrink-0" />
                    <span>PDFs & Fornecedor</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                )}
              />
            </div>

            {/* 3. Menu Mais ações (...) */}
            <div className="flex items-center gap-2 shrink-0">
              {copied && (
                <span className="text-[11px] font-medium text-emerald-500 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Copiado</span>
                </span>
              )}
              <ActionPopover
                headerLabel="Mais ações"
                items={moreActionsMenuItems}
                align="right"
                widthClassName="w-60"
                trigger={({ isOpen, onClick, buttonRef }) => (
                  <button
                    ref={buttonRef}
                    type="button"
                    data-plain="true"
                    onClick={onClick}
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    title="Mais ações do pedido"
                    className={`px-3.5 py-2 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isOpen
                        ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-600 dark:text-cyan-300'
                        : 'bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border-[var(--border-hairline)] text-[var(--text-primary)]'
                    }`}
                  >
                    <MoreHorizontal className="w-4 h-4" />
                    <span className="hidden sm:inline">Mais ações</span>
                  </button>
                )}
              />
            </div>
          </div>

          {/* PDF Feedback Banner */}
          {pdfFeedback && (
            <div className="px-4 sm:px-6 py-2.5 bg-emerald-500/10 border-b border-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2 animate-in fade-in print:hidden">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{pdfFeedback}</span>
            </div>
          )}

          {/* Cancel Confirmation Banner */}
          {showCancelConfirm && (
            <div className="p-4 bg-rose-500/10 border-b border-rose-500/25 text-xs space-y-2 animate-in fade-in print:hidden">
              <div className="flex items-center gap-2 font-bold text-rose-600 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="num-tabular">Deseja realmente cancelar o pedido #{order.orderNumber}?</span>
              </div>
              <p className="text-[var(--text-secondary)]">
                O cancelamento preservará o registro no histórico, mas removerá o valor do somatório de vendas do vendedor.
              </p>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Motivo do cancelamento (opcional)..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="bento-input w-full sm:flex-1 p-2.5 sm:p-2 bg-[var(--bg-input)] border border-rose-500/30 rounded-xl text-xs text-[var(--text-primary)]"
                />
                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => setShowCancelConfirm(false)}
                    className="px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    data-plain="true"
                    onClick={handleConfirmCancel}
                    className="px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs cursor-pointer"
                  >
                    Confirmar Cancelamento
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Delete Cancelled Order Confirmation Banner */}
          {showDeleteConfirm && isCancelled && (
            <div className="p-4 bg-rose-500/10 border-b border-rose-500/25 text-xs space-y-2 animate-in fade-in print:hidden">
              <div className="flex items-center gap-2 font-bold text-rose-600 dark:text-rose-300">
                <Trash2 className="w-4 h-4 shrink-0" />
                <span className="num-tabular">Deseja excluir o pedido cancelado #{order.orderNumber} do histórico?</span>
              </div>
              <p className="text-[var(--text-secondary)]">
                Esta ação remove permanentemente o pedido cancelado do histórico da ferramenta e não pode ser desfeita.
              </p>
              <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 pt-1">
                <button
                  type="button"
                  data-plain="true"
                  disabled={isDeletingOrder}
                  onClick={() => setShowDeleteConfirm(false)}
                  className="w-full sm:w-auto px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  data-plain="true"
                  disabled={isDeletingOrder}
                  onClick={async () => {
                    setIsDeletingOrder(true);
                    try {
                      await deleteOrder(order.id);
                      setShowDeleteConfirm(false);
                      onClose();
                    } finally {
                      setIsDeletingOrder(false);
                    }
                  }}
                  className="w-full sm:w-auto px-4 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeletingOrder ? 'Excluindo...' : 'Confirmar Exclusão'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Status Lifecycle Update Bar (Hidden on Print) */}
          <div className="px-4 sm:px-6 py-2.5 bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="font-semibold text-[var(--text-secondary)] shrink-0">Status:</span>
              <select
                value={currentNormalizedStatus}
                onChange={(e) => handleStatusChange(e.target.value as OrderStatus)}
                className="bento-input flex-1 sm:flex-none px-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl font-semibold text-[var(--text-primary)] text-xs cursor-pointer outline-none"
              >
                <option value="draft">Rascunho</option>
                <option value="registrado">Registrado</option>
                <option value="enviado_ao_fornecedor">Enviado ao Fornecedor</option>
                <option value="confirmado">Confirmado pelo Fornecedor</option>
                <option value="em_transporte">Em Transporte</option>
                <option value="entregue">Entregue</option>
                <option value="cancelado">Cancelado</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-[var(--text-muted)] text-[11px] num-tabular">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Atualizado: {new Date(order.updatedAt || order.createdAt).toLocaleString('pt-BR')}</span>
            </div>
          </div>

          {statusFeedback && (
            <div
              className={`px-4 sm:px-6 py-2 border-b text-xs font-semibold flex items-center gap-2 animate-in fade-in print:hidden ${
                statusIsError
                  ? 'bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-300'
                  : 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-300'
              }`}
            >
              {statusIsError ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{statusFeedback}</span>
            </div>
          )}

          {/* Modal Body Content */}
          <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 text-[var(--text-primary)] print:p-0 print:bg-white print:text-black print:overflow-visible">
            {/* Status Timeline History Drawer */}
            {showHistory && (
              <div className="p-4 bg-[var(--bg-card)] rounded-[18px] border border-[var(--border-hairline)] space-y-3 animate-in fade-in print:hidden">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-2">
                  <History className="w-4 h-4 text-cyan-500 dark:text-cyan-400" />
                  Histórico de Alterações do Pedido
                </h4>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {(order.statusHistory || [
                    {
                      status: order.orderStatus || 'registrado',
                      label: getOrderStatusLabel(order.orderStatus || 'registrado'),
                      timestamp: order.createdAt,
                      notes: 'Pedido emitido e cadastrado.',
                    },
                  ]).map((h, i) => (
                    <div
                      key={i}
                      className="p-2.5 bg-[var(--bg-subtle)] rounded-xl border border-[var(--border-hairline)] text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-1"
                    >
                      <div>
                        <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-cyan-400" />
                          <span>{h.label || h.status}</span>
                        </div>
                        {h.notes && (
                          <p className="text-[var(--text-secondary)] text-[11px] mt-0.5">{h.notes}</p>
                        )}
                      </div>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0 num-tabular">
                        {new Date(h.timestamp).toLocaleString('pt-BR')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ======================================================== */}
            {/* NOTINHA COMERCIAL PROFISSIONAL (Visual e Impressão)       */}
            {/* ======================================================== */}
            <div className="space-y-4 sm:space-y-5 print:space-y-4 print:text-black">
              {/* Cabeçalho Oficial da Notinha (Representação) */}
              <div className="p-4 sm:p-5 rounded-[18px] bg-[var(--bg-card)] border border-[var(--border-hairline)] print:bg-white print:border-b-2 print:border-black print:rounded-none">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-3.5 border-b border-[var(--border-hairline)] print:border-slate-300">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400 print:text-black">
                      EMPRESA DE REPRESENTAÇÃO COMERCIAL
                    </span>
                    <div className="text-lg sm:text-xl font-bold text-[var(--text-primary)] tracking-tight print:text-black">
                      {repCompany}
                    </div>
                    <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] print:text-slate-700">
                      Controle de Vendas Externas • Polo de Confecções
                    </p>
                  </div>

                  <div className="sm:text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] print:text-slate-600">
                      FORNECEDOR (ENTREGA & FATURAMENTO)
                    </span>
                    <div className="text-base sm:text-lg font-bold text-[var(--text-primary)] print:text-black">
                      {supplierName}
                    </div>
                    {commercialContact && (
                      <p className="text-xs text-cyan-600 dark:text-cyan-400 print:text-black font-semibold">
                        Contato Comercial: {commercialContact}
                      </p>
                    )}
                  </div>
                </div>

                {/* Order identifier bar */}
                <div className="pt-3 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-2.5 text-xs">
                  <div>
                    <span className="text-[11px] text-[var(--text-secondary)] block sm:inline sm:mr-1 print:text-slate-500">
                      Pedido Nº:
                    </span>
                    <strong className="text-[var(--text-primary)] text-sm font-bold num-tabular print:text-black">
                      #{order.orderNumber}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--text-secondary)] block sm:inline sm:mr-1 print:text-slate-500">
                      Data da Venda:
                    </span>
                    <strong className="text-[var(--text-primary)] num-tabular print:text-black">
                      {formattedOrderDate}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--text-secondary)] block sm:inline sm:mr-1 print:text-slate-500">
                      Tabela:
                    </span>
                    <strong className="text-[var(--text-primary)] bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-2.5 py-0.5 rounded-full inline-block mt-0.5 sm:mt-0 print:bg-slate-100 print:text-black">
                      {getPriceTierLabel(order.priceTier)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--text-secondary)] block sm:inline sm:mr-1 print:text-slate-500">
                      Situação:
                    </span>
                    <strong className="text-amber-600 dark:text-amber-300 bg-amber-500/12 px-2.5 py-0.5 rounded-full border border-amber-500/20 inline-block mt-0.5 sm:mt-0 print:bg-amber-50 print:text-amber-900">
                      {financialStatusLabel}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Dados do Comprador / Cliente */}
              <div className="p-4 sm:p-5 rounded-[18px] bg-[var(--bg-card)] border border-[var(--border-hairline)] print:bg-white print:border print:border-slate-300 space-y-2.5">
                <h4 className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider print:text-slate-500">
                  Dados do Cliente & Local de Entrega
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[var(--text-muted)] block print:text-slate-500">
                      Razão Social / Nome:
                    </span>
                    <span className="font-bold text-[var(--text-primary)] text-sm print:text-black">
                      {clientDisplayName}{clientShort}
                    </span>
                    {order.clientCnpj && (
                      <span className="text-[var(--text-secondary)] block text-[11px] font-mono mt-0.5 num-tabular print:text-slate-600">
                        CNPJ/CPF: {order.clientCnpj}
                      </span>
                    )}
                  </div>

                  <div>
                    <span className="text-[var(--text-muted)] block print:text-slate-500">
                      Cidade / Praça Comercial:
                    </span>
                    <span className="font-semibold text-[var(--text-primary)] print:text-black">
                      {order.clientCity || 'Caruaru - PE'}
                    </span>
                    {order.clientPhone && (
                      <span className="text-[var(--text-secondary)] block text-[11px] mt-0.5 num-tabular print:text-slate-600">
                        Telefone/WhatsApp: {order.clientPhone}
                      </span>
                    )}
                  </div>

                  <div className="sm:col-span-2 pt-2.5 border-t border-[var(--border-hairline)] print:border-slate-200">
                    <span className="text-[var(--text-muted)] block print:text-slate-500">
                      Local de Entrega:
                    </span>
                    {isEditing ? (
                      <input
                        type="text"
                        value={editDeliveryAddress}
                        onChange={(e) => setEditDeliveryAddress(e.target.value)}
                        className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl text-xs font-semibold mt-1 text-[var(--text-primary)]"
                      />
                    ) : (
                      <span className="font-bold text-[var(--text-primary)] print:text-black">
                        {deliveryAddress}
                      </span>
                    )}

                    {(order.referencePoint || isEditing) && (
                      <div className="mt-1.5">
                        <span className="text-[var(--text-muted)] text-[11px] mr-1 print:text-slate-500">
                          Ponto de Referência:
                        </span>
                        {isEditing ? (
                          <input
                            type="text"
                            value={editReferencePoint}
                            onChange={(e) => setEditReferencePoint(e.target.value)}
                            className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl text-xs mt-1 text-[var(--text-primary)]"
                          />
                        ) : (
                          <strong className="text-[var(--text-primary)] text-[11px] print:text-black">
                            {order.referencePoint}
                          </strong>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Tabela de Produtos */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <h4 className="font-bold text-[var(--text-secondary)] uppercase tracking-wider text-[11px] print:text-slate-700">
                    Itens do Pedido & Quantidades Negociadas
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--text-secondary)] num-tabular print:text-slate-600">
                      {activeItems.length} produto(s) • Total:{' '}
                      <strong className="text-[var(--text-primary)] print:text-black">
                        {volumeSummaryLabel} ({totalPieces} peças)
                      </strong>
                    </span>
                    {isEditing && (
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => {
                          setEditAddOpen((prev) => !prev);
                          setEditNotice('');
                        }}
                        className="px-3 py-1 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{editAddOpen ? 'Fechar busca' : 'Adicionar Produto'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {isEditing && editNotice && (
                  <div className="p-2.5 rounded-xl bg-amber-500/12 border border-amber-500/25 text-amber-600 dark:text-amber-300 text-[11px] font-semibold">
                    {editNotice}
                  </div>
                )}

                {isEditing && editAddOpen && (
                  <div className="p-3.5 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-[18px] space-y-2.5 text-xs animate-in fade-in">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-5">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-1 text-[11px]">
                          Buscar Produto por Código ou Nome
                        </label>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={editProductSearch}
                            onChange={(e) => setEditProductSearch(e.target.value)}
                            placeholder="Digite código (ex: BD5K01) ou nome..."
                            className="bento-input w-full pl-8 pr-2.5 py-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs text-[var(--text-primary)]"
                          />
                        </div>
                        <select
                          value={editAddProductId}
                          onChange={(e) => setEditAddProductId(e.target.value)}
                          className="bento-input w-full mt-1.5 p-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs font-medium text-[var(--text-primary)]"
                        >
                          <option value="">
                            {filteredEditProducts.length > 0
                              ? `Selecione (${filteredEditProducts.length} encontrado${filteredEditProducts.length > 1 ? 's' : ''})...`
                              : 'Nenhum produto encontrado'}
                          </option>
                          {filteredEditProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              [{p.code}] {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-1 text-[11px]">
                          Unidade
                        </label>
                        <div className="grid grid-cols-3 rounded-lg p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[10px] font-bold">
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => {
                              setEditAddUnit('duzia');
                              setEditAddExtraUnits(0);
                            }}
                            className={`py-1.5 rounded-md cursor-pointer transition-colors ${
                              editAddUnit === 'duzia'
                                ? 'bg-cyan-500 text-slate-950'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            Dúzia
                          </button>
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => {
                              setEditAddUnit('dezena');
                              setEditAddExtraUnits(0);
                            }}
                            className={`py-1.5 rounded-md cursor-pointer transition-colors ${
                              editAddUnit === 'dezena'
                                ? 'bg-blue-500 text-white'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            Dezena
                          </button>
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => {
                              setEditAddUnit('unidade');
                              setEditAddExtraUnits(0);
                            }}
                            className={`py-1.5 rounded-md cursor-pointer transition-colors ${
                              editAddUnit === 'unidade'
                                ? 'bg-indigo-500 text-white'
                                : 'text-[var(--text-secondary)]'
                            }`}
                          >
                            Unidade
                          </button>
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-1 text-[11px]">
                          Quantidade
                        </label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => setEditAddQty((q) => Math.max(1, q - 1))}
                            className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={editAddQty}
                            onChange={(e) => setEditAddQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                            className="bento-input w-12 p-1 text-center font-bold bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs text-[var(--text-primary)] num-tabular"
                          />
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => setEditAddQty((q) => q + 1)}
                            className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        {editAddUnit !== 'unidade' && (
                          <div className="flex items-center justify-between gap-1 mt-1">
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => {
                                const pSize = editAddUnit === 'dezena' ? 10 : 12;
                                setEditAddExtraUnits((e) => Math.max(-(editAddQty * pSize - 1), e - 1));
                              }}
                              className="px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-500 dark:text-rose-300 text-[10px] font-bold cursor-pointer"
                            >
                              -1 un
                            </button>
                            <span className="text-[10px] font-bold text-[var(--text-secondary)] num-tabular">
                              {editAddExtraUnits === 0
                                ? '0 un'
                                : editAddExtraUnits > 0
                                ? `+${editAddExtraUnits} un`
                                : `${editAddExtraUnits} un`}
                            </span>
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => setEditAddExtraUnits((e) => e + 1)}
                              className="px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                            >
                              +1 un
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="button"
                          data-plain="true"
                          onClick={handleAddEditItem}
                          className="w-full py-2 px-3 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold text-xs cursor-pointer"
                        >
                          Inserir
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              {/* Mobile Items Cards (hidden on desktop and print) */}
              <div className="md:hidden print:hidden space-y-2.5">
                {(isEditing ? editItems : order.items).map((it, idx) => {
                  const itemIsDezena = it.unit === 'dezena';
                  const itemIsUnidade = it.unit === 'unidade';
                  const itemPack =
                    it.packQuantity ||
                    (itemIsDezena ? 10 : it.unit === 'caixa' ? 600 : itemIsUnidade ? 1 : 12);
                  const extra =
                    it.unit === 'duzia' || it.unit === 'dezena' || !it.unit
                      ? Number(it.extraUnits) || 0
                      : 0;
                  const pieces = it.totalPieces || Math.max(1, it.quantity * itemPack + extra);
                  const isPiece = it.pricingBasis === 'piece' || itemIsUnidade;
                  const unitShort =
                    itemIsUnidade
                      ? 'un'
                      : it.unit === 'caixa'
                      ? 'cx'
                      : itemIsDezena
                      ? 'dez'
                      : 'dz';
                  const extraSuffix =
                    extra > 0 ? ` + ${extra} un` : extra < 0 ? ` - ${Math.abs(extra)} un` : '';
                  const qtyLabel =
                    itemIsUnidade
                      ? `${it.quantity} ${it.quantity === 1 ? 'unidade' : 'unidades'}`
                      : it.unit === 'caixa'
                      ? `${it.quantity} cx`
                      : itemIsDezena
                      ? `${it.quantity} ${it.quantity === 1 ? 'dezena' : 'dezenas'}${extraSuffix}`
                      : `${it.quantity} ${it.quantity === 1 ? 'dúzia' : 'dúzias'}${extraSuffix}`;
                  const packPrice =
                    itemIsDezena || itemIsUnidade ? it.unitPrice : it.pricePerDozen || it.unitPrice;
                  const draftVal = itemCostDrafts[idx] ?? '';
                  const itemTotalCostPreview = isEditingCosts
                    ? extra !== 0 && (it.unit === 'duzia' || it.unit === 'dezena')
                      ? Number(((pieces / itemPack) * (Number(draftVal) || 0)).toFixed(2))
                      : Number(((Number(draftVal) || 0) * (Number(it.quantity) || 1)).toFixed(2))
                    : it.totalCost ||
                      (it.costPrice
                        ? extra !== 0 && (it.unit === 'duzia' || it.unit === 'dezena')
                          ? Number(((pieces / itemPack) * it.costPrice).toFixed(2))
                          : Number((it.costPrice * (Number(it.quantity) || 1)).toFixed(2))
                        : 0);

                  const costBasisMode: 'piece' | 'pack' =
                    itemIsUnidade ? 'piece' : editCostBasis[idx] || (isPiece ? 'piece' : 'pack');
                  const matchedCatalogProd = findCatalogProductForItem(it, products);
                  const catalogCostUnit = getCatalogCostInItemUnit(
                    matchedCatalogProd,
                    costBasisMode === 'piece' ? 'unidade' : it.unit || 'duzia',
                    itemPack
                  );
                  const catalogCostPack = getCatalogCostInItemUnit(
                    matchedCatalogProd,
                    it.unit || 'duzia',
                    itemPack
                  );
                  const isCustomCostDifferentFromCatalog =
                    Boolean(it.costPrice && it.costPrice > 0) &&
                    Boolean(catalogCostPack && catalogCostPack > 0) &&
                    Math.abs((it.costPrice || 0) - (catalogCostPack || 0)) > 0.01;
                  const editCostInputVal = editCostDrafts[idx] ?? '';

                  return (
                    <div key={idx} className="p-3.5 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-card)] space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <span className="font-bold text-[var(--text-primary)] block leading-snug">
                            {resolveOrderItemDisplayName(it, products)}
                          </span>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className="text-[10px] text-[var(--text-muted)] font-mono">Cód: {it.code}</span>
                            {itemIsDezena && (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 border border-indigo-500/20">
                                Dezena (10 pçs)
                              </span>
                            )}
                            {itemIsUnidade && (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20">
                                Unidade (1 pç)
                              </span>
                            )}
                            {it.isManualPrice && (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/20">
                                Manual
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-bold text-sm text-[var(--text-primary)] num-tabular">
                            {formatCurrency(it.subtotal)}
                          </span>
                          {isEditing && (
                            <button
                              type="button"
                              data-plain="true"
                              onClick={() => handleRemoveEditItem(idx)}
                              disabled={editItems.length <= 1}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 bg-rose-500/10 disabled:opacity-30 cursor-pointer"
                              title="Remover produto do pedido"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                data-plain="true"
                                onClick={() => handleItemQtyChange(idx, (Number(it.quantity) || 1) - 1)}
                                disabled={it.quantity <= 1}
                                className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min="1"
                                value={it.quantity}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => handleItemQtyChange(idx, parseInt(e.target.value, 10))}
                                className="bento-input w-14 p-1.5 text-center font-bold bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs text-[var(--text-primary)] num-tabular"
                              />
                              <button
                                type="button"
                                data-plain="true"
                                onClick={() => handleItemQtyChange(idx, (Number(it.quantity) || 1) + 1)}
                                className="w-7 h-7 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {it.unit !== 'caixa' && (
                              <div className="inline-flex rounded-lg p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[11px] font-bold">
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleItemUnitChange(idx, 'duzia')}
                                  className={`px-2 py-1 rounded-md cursor-pointer ${
                                    !itemIsDezena && !itemIsUnidade
                                      ? 'bg-cyan-500 text-slate-950'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  dz
                                </button>
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleItemUnitChange(idx, 'dezena')}
                                  className={`px-2 py-1 rounded-md cursor-pointer ${
                                    itemIsDezena
                                      ? 'bg-blue-500 text-white'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  dez
                                </button>
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleItemUnitChange(idx, 'unidade')}
                                  className={`px-2 py-1 rounded-md cursor-pointer ${
                                    itemIsUnidade
                                      ? 'bg-indigo-500 text-white'
                                      : 'text-[var(--text-secondary)]'
                                  }`}
                                >
                                  un
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {(it.unit === 'duzia' || it.unit === 'dezena' || !it.unit) && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleItemExtraUnitsChange(idx, -1)}
                                  disabled={pieces <= 1}
                                  className="px-2 py-1 rounded-lg bg-rose-500/12 text-rose-500 dark:text-rose-300 text-[10px] font-bold disabled:opacity-35 cursor-pointer"
                                >
                                  -1 un
                                </button>
                                {extra !== 0 && (
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full num-tabular ${
                                      extra > 0
                                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                                        : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                                    }`}
                                  >
                                    {extra > 0 ? `+${extra}` : extra}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() => handleItemExtraUnitsChange(idx, 1)}
                                  className="px-2 py-1 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                                >
                                  +1 un
                                </button>
                                <span className="text-[11px] text-[var(--text-muted)] ml-1 num-tabular">({pieces} pçs)</span>
                              </div>
                            )}

                            <div className="flex items-center gap-1 ml-auto">
                              <input
                                type="number"
                                step="0.01"
                                value={isPiece ? it.pricePerPiece : packPrice}
                                onFocus={(e) => e.target.select()}
                                onChange={(e) => handleItemPriceChange(idx, parseFloat(e.target.value))}
                                className="bento-input w-20 p-1.5 text-right font-bold bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs text-[var(--text-primary)] num-tabular"
                              />
                              {!itemIsUnidade ? (
                                <button
                                  type="button"
                                  data-plain="true"
                                  onClick={() =>
                                    handleItemBasisChange(idx, isPiece ? (itemIsDezena ? 'ten' : 'dozen') : 'piece')
                                  }
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                    isPiece
                                      ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                                      : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                                  }`}
                                >
                                  {isPiece ? '/ peça' : `/ ${unitShort}`}
                                </button>
                              ) : (
                                <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                                  / peça
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Custo Isolado do Produto Neste Pedido (Mobile Edit Mode) */}
                          <div className="pt-2 border-t border-amber-500/20 bg-amber-500/8 p-2.5 rounded-xl space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
                                Custo deste pedido:
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder={
                                    catalogCostUnit && catalogCostUnit > 0
                                      ? catalogCostUnit.toFixed(2)
                                      : '0.00'
                                  }
                                  value={editCostInputVal}
                                  onFocus={(e) => e.target.select()}
                                  onChange={(e) => handleItemCostChange(idx, e.target.value)}
                                  className="bento-input w-20 p-1.5 text-right font-bold bg-[var(--bg-input)] border border-amber-500/35 rounded-lg text-xs text-[var(--text-primary)] num-tabular"
                                />
                                {!itemIsUnidade ? (
                                  <button
                                    type="button"
                                    data-plain="true"
                                    onClick={() => handleToggleEditCostBasis(idx)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                                      costBasisMode === 'piece'
                                        ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                    }`}
                                    title="Alternar custo por peça ou por pacote"
                                  >
                                    {costBasisMode === 'piece' ? '/ peça' : `/ ${unitShort}`}
                                  </button>
                                ) : (
                                  <span className="px-2 py-1 rounded-lg text-[10px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                                    / peça
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              {it.costPrice && it.costPrice > 0 ? (
                                <>
                                  <span className="text-amber-600 dark:text-amber-300 font-medium num-tabular">
                                    {!itemIsUnidade && (
                                      <>
                                        {costBasisMode === 'piece'
                                          ? `Equiv: ${formatCurrency(it.costPrice)}/${unitShort} • `
                                          : `Equiv: ${formatCurrency(it.costPrice / itemPack)}/pç • `}
                                      </>
                                    )}
                                    Total: <strong>{formatCurrency(itemTotalCostPreview)}</strong>
                                  </span>
                                  <button
                                    type="button"
                                    data-plain="true"
                                    onClick={() => handleItemCostChange(idx, '')}
                                    className="text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer shrink-0"
                                  >
                                    Limpar
                                  </button>
                                </>
                              ) : catalogCostUnit && catalogCostUnit > 0 ? (
                                <span className="text-[var(--text-secondary)] num-tabular">
                                  Catálogo fixo: {formatCurrency(catalogCostUnit)}/
                                  {costBasisMode === 'piece' ? 'pç' : unitShort} (digite para alterar só aqui)
                                </span>
                              ) : (
                                <span className="text-[var(--text-muted)]">
                                  Opcional • Válido apenas para este pedido
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--border-hairline)] text-[11px]">
                          <div>
                            <span className="text-[var(--text-muted)] block">Quantidade:</span>
                            <strong className="text-[var(--text-primary)] num-tabular">{qtyLabel}</strong>
                            <span className="text-[var(--text-secondary)] block num-tabular">
                              ({pieces} {pieces === 1 ? 'peça' : 'peças'})
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="text-[var(--text-muted)] block">Valor Compra:</span>
                            {isPiece ? (
                              <strong className="text-cyan-600 dark:text-cyan-400 num-tabular">
                                {formatCurrency(it.pricePerPiece || (itemIsUnidade ? it.unitPrice : it.unitPrice / itemPack))} / peça
                              </strong>
                            ) : (
                              <strong className="text-[var(--text-primary)] num-tabular">
                                {formatCurrency(packPrice)} / {unitShort}
                              </strong>
                            )}
                          </div>
                        </div>
                      )}

                      {!isEditing && isEditingCosts && (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-500/20 bg-amber-500/8 p-2 rounded-xl">
                          <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                            Custo /{unitShort}:
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={draftVal}
                              onChange={(e) =>
                                setItemCostDrafts({ ...itemCostDrafts, [idx]: e.target.value })
                              }
                              className="bento-input w-24 p-1.5 text-right font-bold bg-[var(--bg-input)] border border-amber-500/35 rounded-lg text-xs text-[var(--text-primary)] num-tabular"
                            />
                            <span className="text-[10px] text-[var(--text-secondary)] num-tabular">
                              ({formatCurrency(itemTotalCostPreview)})
                            </span>
                          </div>
                        </div>
                      )}

                      {!isEditing && !isEditingCosts && (
                        <div className="flex items-center justify-between pt-1.5 border-t border-[var(--border-hairline)] text-[11px]">
                          <span className="text-[var(--text-muted)]">Custo Informado:</span>
                          {it.costPrice && it.costPrice > 0 ? (
                            <div className="text-right">
                              <span className="font-semibold text-[var(--text-primary)] num-tabular">
                                {isPiece && !itemIsUnidade
                                  ? `${formatCurrency(it.costPrice / itemPack)}/pç`
                                  : `${formatCurrency(it.costPrice)}/${unitShort}`}{' '}
                                ({formatCurrency(itemTotalCostPreview)})
                              </span>
                              {isCustomCostDifferentFromCatalog && (
                                <span className="ml-1.5 text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/20">
                                  Negociado
                                </span>
                              )}
                            </div>
                          ) : !isCancelled ? (
                            <button
                              type="button"
                              data-plain="true"
                              onClick={handleStartEditCosts}
                              className="text-[10px] font-semibold text-amber-600 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/20 cursor-pointer"
                            >
                              Não informado • Editar
                            </button>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-300 bg-amber-500/12 px-2 py-0.5 rounded-full">
                              Não informado
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop & Print Table */}
              <div className="hidden md:block print:block border border-[var(--border-hairline)] rounded-[18px] overflow-hidden bg-[var(--bg-card)] print:bg-white print:border print:border-slate-300">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)] uppercase font-semibold text-[10px] tracking-wider border-b border-[var(--border-hairline)] print:bg-slate-200 print:text-slate-700 print:border-slate-300">
                    <tr>
                      <th className="py-2.5 px-3.5">Item / Código</th>
                      <th className="py-2.5 px-3 text-center">Quantidade</th>
                      <th className="py-2.5 px-3 text-center">Total de Peças</th>
                      <th className="py-2.5 px-3 text-right">Valor Compra</th>
                      <th className="py-2.5 px-3 text-right print:hidden">Custo Informado</th>
                      <th className="py-2.5 px-3.5 text-right">Total Item</th>
                      {isEditing && <th className="py-2.5 px-2 text-center print:hidden">Ação</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hairline)] print:divide-slate-200">
                    {(isEditing ? editItems : order.items).map((it, idx) => {
                      const itemIsDezena = it.unit === 'dezena';
                      const itemIsUnidade = it.unit === 'unidade';
                      const itemPack =
                        it.packQuantity ||
                        (itemIsDezena ? 10 : it.unit === 'caixa' ? 600 : itemIsUnidade ? 1 : 12);
                      const extra =
                        it.unit === 'duzia' || it.unit === 'dezena' || !it.unit
                          ? Number(it.extraUnits) || 0
                          : 0;
                      const pieces = it.totalPieces || Math.max(1, it.quantity * itemPack + extra);
                      const isPiece = it.pricingBasis === 'piece' || itemIsUnidade;
                      const unitShort =
                        itemIsUnidade
                          ? 'un'
                          : it.unit === 'caixa'
                          ? 'cx'
                          : itemIsDezena
                          ? 'dez'
                          : 'dz';
                      const extraSuffix =
                        extra > 0 ? ` + ${extra} un` : extra < 0 ? ` - ${Math.abs(extra)} un` : '';
                      const qtyLabel =
                        itemIsUnidade
                          ? `${it.quantity} ${it.quantity === 1 ? 'unidade' : 'unidades'}`
                          : it.unit === 'caixa'
                          ? `${it.quantity} cx`
                          : itemIsDezena
                          ? `${it.quantity} ${it.quantity === 1 ? 'dezena' : 'dezenas'}${extraSuffix}`
                          : `${it.quantity} ${it.quantity === 1 ? 'dúzia' : 'dúzias'}${extraSuffix}`;
                      const packPrice =
                        itemIsDezena || itemIsUnidade ? it.unitPrice : it.pricePerDozen || it.unitPrice;
                      const draftVal = itemCostDrafts[idx] ?? '';
                      const itemTotalCostPreview = isEditingCosts
                        ? extra !== 0 && (it.unit === 'duzia' || it.unit === 'dezena')
                          ? Number(((pieces / itemPack) * (Number(draftVal) || 0)).toFixed(2))
                          : Number(((Number(draftVal) || 0) * (Number(it.quantity) || 1)).toFixed(2))
                        : it.totalCost ||
                          (it.costPrice
                            ? extra !== 0 && (it.unit === 'duzia' || it.unit === 'dezena')
                              ? Number(((pieces / itemPack) * it.costPrice).toFixed(2))
                              : Number((it.costPrice * (Number(it.quantity) || 1)).toFixed(2))
                            : 0);

                      const costBasisMode: 'piece' | 'pack' =
                        itemIsUnidade ? 'piece' : editCostBasis[idx] || (isPiece ? 'piece' : 'pack');
                      const matchedCatalogProd = findCatalogProductForItem(it, products);
                      const catalogCostUnit = getCatalogCostInItemUnit(
                        matchedCatalogProd,
                        costBasisMode === 'piece' ? 'unidade' : it.unit || 'duzia',
                        itemPack
                      );
                      const catalogCostPack = getCatalogCostInItemUnit(
                        matchedCatalogProd,
                        it.unit || 'duzia',
                        itemPack
                      );
                      const isCustomCostDifferentFromCatalog =
                        Boolean(it.costPrice && it.costPrice > 0) &&
                        Boolean(catalogCostPack && catalogCostPack > 0) &&
                        Math.abs((it.costPrice || 0) - (catalogCostPack || 0)) > 0.01;
                      const editCostInputVal = editCostDrafts[idx] ?? '';

                      return (
                        <tr key={idx} className="hover:bg-[var(--bg-card-hover)] print:hover:bg-transparent">
                          <td className="py-2.5 px-3.5">
                            <span className="font-bold text-[var(--text-primary)] block print:text-black">
                              {resolveOrderItemDisplayName(it, products)}
                            </span>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                              <span className="text-[10px] text-[var(--text-muted)] font-mono print:text-slate-500">
                                Cód: {it.code}
                              </span>
                              {itemIsDezena && (
                                <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-300 print:bg-indigo-100 print:text-indigo-800">
                                  Dezena (10 pçs)
                                </span>
                              )}
                              {itemIsUnidade && (
                                <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 print:bg-emerald-100 print:text-emerald-800">
                                  Unidade (1 pç)
                                </span>
                              )}
                              {it.isManualPrice && (
                                <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 print:bg-amber-100 print:text-amber-800">
                                  Manual
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            {isEditing ? (
                              <div className="flex flex-col items-center gap-1.5">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    data-plain="true"
                                    onClick={() => handleItemQtyChange(idx, (Number(it.quantity) || 1) - 1)}
                                    disabled={it.quantity <= 1}
                                    className="w-6 h-6 rounded-md bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center disabled:opacity-35 cursor-pointer"
                                    title={`Retirar 1 ${unitShort}`}
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <input
                                    type="number"
                                    min="1"
                                    value={it.quantity}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => handleItemQtyChange(idx, parseInt(e.target.value, 10))}
                                    className="bento-input w-14 p-1 text-center font-bold bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-md text-[var(--text-primary)] num-tabular"
                                  />
                                  <button
                                    type="button"
                                    data-plain="true"
                                    onClick={() => handleItemQtyChange(idx, (Number(it.quantity) || 1) + 1)}
                                    className="w-6 h-6 rounded-md bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] flex items-center justify-center cursor-pointer"
                                    title={`Adicionar 1 ${unitShort}`}
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                                {it.unit !== 'caixa' && (
                                  <div className="inline-flex rounded-md p-0.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[10px] font-bold">
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleItemUnitChange(idx, 'duzia')}
                                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                                        !itemIsDezena && !itemIsUnidade
                                          ? 'bg-cyan-500 text-slate-950'
                                          : 'text-[var(--text-secondary)]'
                                      }`}
                                      title="Dúzia (12 peças)"
                                    >
                                      dz
                                    </button>
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleItemUnitChange(idx, 'dezena')}
                                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                                        itemIsDezena
                                          ? 'bg-blue-500 text-white'
                                          : 'text-[var(--text-secondary)]'
                                      }`}
                                      title="Dezena (10 peças)"
                                    >
                                      dez
                                    </button>
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleItemUnitChange(idx, 'unidade')}
                                      className={`px-1.5 py-0.5 rounded cursor-pointer ${
                                        itemIsUnidade
                                          ? 'bg-indigo-500 text-white'
                                          : 'text-[var(--text-secondary)]'
                                      }`}
                                      title="Unidade avulsa (1 peça)"
                                    >
                                      un
                                    </button>
                                  </div>
                                )}
                                {(it.unit === 'duzia' || it.unit === 'dezena' || !it.unit) && (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleItemExtraUnitsChange(idx, -1)}
                                      disabled={pieces <= 1}
                                      className="px-1.5 py-0.5 rounded bg-rose-500/12 hover:bg-rose-500/20 text-rose-500 dark:text-rose-300 text-[10px] font-bold disabled:opacity-35 cursor-pointer"
                                      title="Retirar 1 unidade (peça)"
                                    >
                                      -1 un
                                    </button>
                                    {extra !== 0 && (
                                      <span
                                        className={`text-[10px] font-bold px-1 rounded num-tabular ${
                                          extra > 0
                                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                                            : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                                        }`}
                                      >
                                        {extra > 0 ? `+${extra}` : extra}
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleItemExtraUnitsChange(idx, 1)}
                                      className="px-1.5 py-0.5 rounded bg-emerald-500/12 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold cursor-pointer"
                                      title="Adicionar 1 unidade (peça)"
                                    >
                                      +1 un
                                    </button>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="font-bold text-[var(--text-primary)] num-tabular print:text-black">
                                {qtyLabel}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center font-medium text-[var(--text-secondary)] num-tabular print:text-slate-700">
                            {pieces} {pieces === 1 ? 'peça' : 'peças'}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {isEditing ? (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.01"
                                    value={isPiece ? it.pricePerPiece : packPrice}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => handleItemPriceChange(idx, parseFloat(e.target.value))}
                                    className="bento-input w-20 p-1 text-right font-bold bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-md text-xs text-[var(--text-primary)] num-tabular"
                                  />
                                  {!itemIsUnidade ? (
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() =>
                                        handleItemBasisChange(idx, isPiece ? (itemIsDezena ? 'ten' : 'dozen') : 'piece')
                                      }
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                        isPiece
                                          ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                                      }`}
                                    >
                                      {isPiece ? '/ peça' : `/ ${unitShort}`}
                                    </button>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                                      / peça
                                    </span>
                                  )}
                                </div>
                                {!itemIsUnidade && (
                                  <span className="text-[9px] text-[var(--text-muted)] num-tabular">
                                    {isPiece
                                      ? `Equiv: ${formatCurrency(it.unitPrice)}/${unitShort}`
                                      : `Equiv: ${formatCurrency(it.unitPrice / itemPack)}/peça`}
                                  </span>
                                )}
                              </div>
                            ) : isPiece ? (
                              <div className="num-tabular">
                                <span className="font-bold text-cyan-600 dark:text-cyan-400 print:text-black block">
                                  {formatCurrency(it.pricePerPiece || (itemIsUnidade ? it.unitPrice : it.unitPrice / itemPack))} / peça
                                </span>
                                {!itemIsUnidade && (
                                  <span className="text-[10px] text-[var(--text-muted)] print:text-slate-500 block">
                                    equiv. {formatCurrency(packPrice)} / {unitShort}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="num-tabular">
                                <span className="font-bold text-[var(--text-primary)] print:text-black block">
                                  {formatCurrency(packPrice)} / {unitShort}
                                </span>
                                {(it.unit === 'duzia' || it.unit === 'dezena' || !it.unit) && (
                                  <span className="text-[10px] text-[var(--text-muted)] print:text-slate-500 block">
                                    equiv. {formatCurrency(packPrice / itemPack)} / peça
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right print:hidden">
                            {isEditing ? (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder={
                                      catalogCostUnit && catalogCostUnit > 0
                                        ? catalogCostUnit.toFixed(2)
                                        : '0.00'
                                    }
                                    value={editCostInputVal}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => handleItemCostChange(idx, e.target.value)}
                                    className="bento-input w-20 p-1 text-right font-bold bg-[var(--bg-input)] border border-amber-500/35 rounded-md text-xs text-[var(--text-primary)] num-tabular"
                                    title="Editar custo isolado somente neste pedido (não altera o catálogo)"
                                  />
                                  {!itemIsUnidade ? (
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleToggleEditCostBasis(idx)}
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                        costBasisMode === 'piece'
                                          ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                                      }`}
                                      title="Alternar custo por peça ou por pacote"
                                    >
                                      {costBasisMode === 'piece' ? '/ peça' : `/ ${unitShort}`}
                                    </button>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500/15 text-cyan-600 dark:text-cyan-300">
                                      / peça
                                    </span>
                                  )}
                                </div>
                                {it.costPrice && it.costPrice > 0 ? (
                                  <div className="flex items-center justify-end gap-1.5 text-[9px]">
                                    <span className="text-[var(--text-secondary)] num-tabular">
                                      {!itemIsUnidade &&
                                        (costBasisMode === 'piece'
                                          ? `Equiv: ${formatCurrency(it.costPrice)}/${unitShort} • `
                                          : `Equiv: ${formatCurrency(it.costPrice / itemPack)}/pç • `)}
                                      Total: {formatCurrency(itemTotalCostPreview)}
                                    </span>
                                    <button
                                      type="button"
                                      data-plain="true"
                                      onClick={() => handleItemCostChange(idx, '')}
                                      className="text-rose-500 dark:text-rose-400 font-bold hover:underline cursor-pointer"
                                      title="Limpar custo negociado deste item"
                                    >
                                      Limpar
                                    </button>
                                  </div>
                                ) : catalogCostUnit && catalogCostUnit > 0 ? (
                                  <span className="text-[9px] text-[var(--text-muted)] num-tabular">
                                    Catálogo: {formatCurrency(catalogCostUnit)}/
                                    {costBasisMode === 'piece' ? 'pç' : unitShort}
                                  </span>
                                ) : (
                                  <span className="text-[9px] text-[var(--text-muted)]">
                                    Só neste pedido
                                  </span>
                                )}
                              </div>
                            ) : isEditingCosts ? (
                              <div className="flex flex-col items-end gap-0.5">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={draftVal}
                                    onChange={(e) =>
                                      setItemCostDrafts({ ...itemCostDrafts, [idx]: e.target.value })
                                    }
                                    className="bento-input w-20 p-1 text-right font-bold bg-[var(--bg-input)] border border-amber-500/35 rounded-md text-xs text-[var(--text-primary)] num-tabular"
                                  />
                                  <span className="text-[10px] text-[var(--text-secondary)]">/{unitShort}</span>
                                </div>
                                <span className="text-[9px] text-[var(--text-muted)] num-tabular">
                                  Total: {formatCurrency(itemTotalCostPreview)}
                                </span>
                              </div>
                            ) : it.costPrice && it.costPrice > 0 ? (
                              <div className="num-tabular">
                                <div className="flex items-center justify-end gap-1">
                                  {isCustomCostDifferentFromCatalog && (
                                    <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/20">
                                      Negociado
                                    </span>
                                  )}
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    {isPiece && !itemIsUnidade
                                      ? `${formatCurrency(it.costPrice / itemPack)} / peça`
                                      : `${formatCurrency(it.costPrice)} / ${unitShort}`}
                                  </span>
                                </div>
                                {!itemIsUnidade && isPiece && (
                                  <span className="text-[10px] text-[var(--text-muted)] block">
                                    equiv. {formatCurrency(it.costPrice)} / {unitShort}
                                  </span>
                                )}
                                <span className="text-[10px] text-[var(--text-muted)] block">
                                  Total: {formatCurrency(itemTotalCostPreview)}
                                </span>
                              </div>
                            ) : !isCancelled ? (
                              <button
                                type="button"
                                data-plain="true"
                                onClick={handleStartEditCosts}
                                title="Clique para informar o custo deste item neste pedido"
                                className="text-[10px] font-semibold text-amber-600 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/20 px-2 py-0.5 rounded-full border border-amber-500/20 cursor-pointer"
                              >
                                Não informado
                              </button>
                            ) : (
                              <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-300 bg-amber-500/12 px-2 py-0.5 rounded-full">
                                Não informado
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-bold text-[var(--text-primary)] num-tabular print:text-black">
                            {formatCurrency(it.subtotal)}
                          </td>
                          {isEditing && (
                            <td className="py-2.5 px-2 text-center print:hidden">
                              <button
                                type="button"
                                data-plain="true"
                                onClick={() => handleRemoveEditItem(idx)}
                                disabled={editItems.length <= 1}
                                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/12 disabled:opacity-30 cursor-pointer"
                                title="Remover produto do pedido"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Painel Financeiro & Valor a Receber (Venda - Custo) - Hidden on Print */}
            <div className="p-4 sm:p-5 rounded-[18px] bg-[var(--bg-card)] border border-[var(--border-hairline)] print:hidden space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-cyan-500 dark:text-cyan-400 shrink-0" />
                  <h4 className="text-xs font-bold text-[var(--text-primary)] uppercase tracking-wider">
                    Controle Financeiro & Valor a Receber (Venda - Custo)
                  </h4>
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Representação: <strong className="text-[var(--text-primary)]">Seu Fornecedor</strong> • Fornecedor:{' '}
                  <strong className="text-[var(--text-primary)]">{supplierName}</strong>
                </span>
              </div>

              {costActionFeedback && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-2 ${
                    costActionIsError
                      ? 'bg-rose-500/10 border-rose-500/25 text-rose-600 dark:text-rose-300'
                      : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-300'
                  }`}
                >
                  {costActionIsError && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
                  <span>{costActionFeedback}</span>
                </div>
              )}

              {/* Inline Cost Editing Bar */}
              {isEditingCosts && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/25 rounded-2xl space-y-2.5 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <strong className="text-[var(--text-primary)] block num-tabular">
                        Edição de Custo Histórico do Pedido #{order.orderNumber}
                      </strong>
                      <span className="text-[11px] text-[var(--text-secondary)]">
                        Informe o custo por item acima ou defina o Valor de Custo Total do pedido abaixo (sem alterar outros pedidos).
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-300 shrink-0">
                        Custo Total (R$):
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Ex: 1100.00"
                        value={orderCostDraft}
                        onChange={(e) => setOrderCostDraft(e.target.value)}
                        className="bento-input w-28 p-1.5 bg-[var(--bg-input)] border border-amber-500/35 rounded-lg text-xs font-bold text-right text-[var(--text-primary)] num-tabular"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                    <button
                      type="button"
                      data-plain="true"
                      onClick={() => setIsEditingCosts(false)}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-[11px] font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      data-plain="true"
                      disabled={isSavingCosts}
                      onClick={handleSaveCosts}
                      className="px-4 py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isSavingCosts ? 'Salvando...' : 'Salvar Custos deste Pedido'}
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {/* 1. Liquidação do Cliente */}
                <div className="p-3.5 bg-[var(--bg-subtle)] rounded-2xl border border-[var(--border-hairline)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      1. Cobrança do Cliente (Fornecedor ➔ Cliente)
                    </span>
                    <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-hairline)]">
                      {order.clientPaymentStatus === 'pago_ao_fornecedor'
                        ? 'Pago ao Fornecedor'
                        : order.clientPaymentStatus === 'pagamento_parcial'
                        ? 'Parcial'
                        : order.clientPaymentStatus === 'em_atraso'
                        ? 'Em Atraso'
                        : order.clientPaymentStatus === 'aguardando_pagamento'
                        ? 'Aguardando Pagamento'
                        : 'A Conferir'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                    <div>
                      <span className="text-[var(--text-muted)] block">Venda Faturada:</span>
                      <strong className="text-[var(--text-primary)] num-tabular">
                        {formatCurrency(order.totalAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Recebido Fornecedor:</span>
                      <strong
                        className={`num-tabular ${
                          order.supplierReceivedAmount
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {order.supplierReceivedAmount ? formatCurrency(order.supplierReceivedAmount) : '-'}
                      </strong>
                      {order.supplierReceivedDate && (
                        <span className="text-[10px] text-[var(--text-muted)] block num-tabular">
                          em {new Date(order.supplierReceivedDate + 'T12:00:00').toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </div>
                    {(order.clientPaymentStatus === 'pagamento_parcial' ||
                      ((order.supplierReceivedAmount || 0) > 0 &&
                        (order.supplierReceivedAmount || 0) < order.totalAmount)) && (
                      <div className="col-span-2 sm:col-span-1">
                        <span className="text-amber-600 dark:text-amber-300 font-semibold block">
                          Falta Pagar:
                        </span>
                        <strong className="text-amber-600 dark:text-amber-300 font-bold num-tabular">
                          {formatCurrency(
                            Math.max(0, Number((order.totalAmount - (order.supplierReceivedAmount || 0)).toFixed(2)))
                          )}
                        </strong>
                      </div>
                    )}
                  </div>

                  {(order.proofDocumentUrl || order.clientPaymentNotes) && (
                    <div className="p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[10px] space-y-1">
                      {order.proofDocumentUrl && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--text-secondary)]">Comprovante:</span>
                          {/^(?:https?:\/\/|\/api\/media\/)/i.test(order.proofDocumentUrl) ? (
                            <ProtectedReceiptLink
                              url={order.proofDocumentUrl}
                              label={
                                /infinitepay/i.test(order.proofDocumentUrl)
                                  ? 'Abrir Recibo InfinitePay'
                                  : 'Abrir Comprovante'
                              }
                            />
                          ) : (
                            <span className="font-semibold text-[var(--text-primary)]">
                              {order.proofDocumentUrl}
                            </span>
                          )}
                        </div>
                      )}
                      {order.clientPaymentNotes && (
                        <p className="text-[var(--text-secondary)] leading-snug">
                          {order.clientPaymentNotes}
                        </p>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    data-plain="true"
                    onClick={() => setIsPaymentModalOpen(true)}
                    className="w-full py-2 sm:py-1.5 px-3 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold transition-colors cursor-pointer text-center"
                  >
                    Atualizar Situação do Cliente
                  </button>
                </div>

                {/* 2. Valor a Receber (Venda - Custo) da Representação */}
                <div className="p-3.5 bg-[var(--bg-subtle)] rounded-2xl border border-[var(--border-hairline)] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      2. A Receber (Seu Fornecedor)
                    </span>
                    {isCancelled ? (
                      <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-300 border border-rose-500/20">
                        Pedido Cancelado
                      </span>
                    ) : !calc.hasCostConfigured ? (
                      <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/25">
                        Custo a configurar
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium px-2.5 py-0.5 rounded-full bg-cyan-500/12 text-cyan-600 dark:text-cyan-300 border border-cyan-500/20">
                        {calc.calculationType === 'margin'
                          ? 'Venda - Custo'
                          : calc.calculationType === 'percentage'
                          ? `${order.commissionRate}% sobre venda`
                          : 'Valor Fixo'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5 text-[11px]">
                    <div>
                      <span className="text-[var(--text-muted)] block">Custo:</span>
                      <strong
                        className={`num-tabular ${
                          calc.hasCostConfigured
                            ? 'text-[var(--text-primary)]'
                            : 'text-amber-600 dark:text-amber-300'
                        }`}
                      >
                        {calc.hasCostConfigured ? formatCurrency(calc.costAmount) : 'Não inf.'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">A Receber:</span>
                      <strong
                        className={`num-tabular ${
                          calc.hasCostConfigured
                            ? 'text-cyan-600 dark:text-cyan-400'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {formatCurrency(calc.receivableExpected)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Recebido:</span>
                      <strong className="text-emerald-600 dark:text-emerald-400 num-tabular">
                        {calc.receivedAmount > 0 ? formatCurrency(calc.receivedAmount) : 'R$ 0,00'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] block">Saldo:</span>
                      <strong className="text-blue-600 dark:text-blue-400 num-tabular">
                        {formatCurrency(calc.receivablePending)}
                      </strong>
                    </div>
                  </div>

                  {!isCancelled && (
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        data-plain="true"
                        onClick={handleStartEditCosts}
                        className="flex-1 py-2 sm:py-1.5 px-2.5 rounded-full bg-amber-500/12 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/25 text-[11px] font-semibold transition-colors cursor-pointer text-center"
                      >
                        Editar Custos
                      </button>
                      {!calc.hasCostConfigured && (
                        <button
                          type="button"
                          data-plain="true"
                          disabled={isSavingCosts}
                          onClick={handleFillCatalogCosts}
                          className="flex-1 py-2 sm:py-1.5 px-2.5 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[11px] font-semibold transition-colors cursor-pointer text-center disabled:opacity-50"
                        >
                          Puxar do Catálogo
                        </button>
                      )}
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => {
                          setCommissionModalMode('configure');
                          setIsCommissionModalOpen(true);
                        }}
                        className="py-2 sm:py-1.5 px-2.5 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-[11px] font-semibold transition-colors cursor-pointer text-center"
                        title="Configurar Custo / Regra de Comissão"
                      >
                        Regra
                      </button>
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => {
                          setCommissionModalMode('receive');
                          setIsCommissionModalOpen(true);
                        }}
                        className="flex-1 py-2 sm:py-1.5 px-2.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-[11px] font-semibold transition-all cursor-pointer text-center"
                      >
                        Receber Repasse
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. Custos Operacionais do Pedido (Frete, Entrega, Embalagem - Uso Interno) */}
              <div className="p-3.5 bg-[var(--bg-subtle)] rounded-2xl border border-[var(--border-hairline)] space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Receipt className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
                    <div>
                      <span className="text-[11px] font-semibold text-[var(--text-primary)] block">
                        3. Custos Operacionais do Pedido (Frete / Entrega / Outros)
                      </span>
                      <span className="text-[10px] text-[var(--text-secondary)] block">
                        Exibido destacado no rodapé da Nota PDF (ex.: Frete) e deduzido apenas do resultado líquido na Área D.
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {orderOperationalTotal > 0 && (
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-300 border border-rose-500/20 num-tabular">
                        Total: {formatCurrency(orderOperationalTotal)}
                      </span>
                    )}
                    {!isCancelled && (
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => setShowAddOpCost((prev) => !prev)}
                        className="px-3 py-1.5 rounded-full bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{showAddOpCost ? 'Fechar' : 'Adicionar Frete / Custo'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {orderOperationalMovements.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {orderOperationalMovements.map((mov) => (
                      <div
                        key={mov.id}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 bg-[var(--bg-card)] border border-[var(--border-hairline)] rounded-xl text-[11px]"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {mov.category || 'Despesa'}
                          </span>
                          <span className="text-[var(--text-secondary)] ml-1.5 break-words">
                            • {mov.description}
                          </span>
                          <span className="text-[10px] text-[var(--text-muted)] ml-1.5 num-tabular">
                            ({new Date((mov.date || '').slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR')} •{' '}
                            {mov.paymentMethod || 'PIX'})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <strong className="text-rose-500 dark:text-rose-400 num-tabular">
                            {formatCurrency(mov.amount)}
                          </strong>
                          <button
                            type="button"
                            data-plain="true"
                            onClick={() => deleteFinancialMovement(mov.id)}
                            className="p-1 text-[var(--text-muted)] hover:text-rose-500 rounded cursor-pointer"
                            title="Remover custo operacional"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {showAddOpCost && (
                  <form
                    onSubmit={handleSaveOperationalCost}
                    className="p-3 bg-[var(--bg-card)] border border-[var(--border-strong)] rounded-xl space-y-2.5 animate-in fade-in"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 text-[11px]">
                      <div className="sm:col-span-3">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-0.5">
                          Tipo de Gasto
                        </label>
                        <select
                          value={opCategory}
                          onChange={(e) => setOpCategory(e.target.value)}
                          className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg font-medium text-[var(--text-primary)]"
                        >
                          <option value="Frete / Envio">Frete / Envio</option>
                          <option value="Motoboy / Entrega">Motoboy / Entrega</option>
                          <option value="Embalagem / Operacional">Embalagem / Operacional</option>
                          <option value="Combustível">Combustível</option>
                          <option value="Pedágio">Pedágio</option>
                          <option value="Outras despesas">Outras despesas</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-0.5">
                          Valor (R$) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          placeholder="0,00"
                          value={opAmount}
                          onChange={(e) => setOpAmount(e.target.value)}
                          className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg font-bold text-[var(--text-primary)] num-tabular"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-0.5">
                          Data
                        </label>
                        <input
                          type="date"
                          value={opDate}
                          onChange={(e) => setOpDate(e.target.value)}
                          className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-[var(--text-primary)] num-tabular"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-0.5">
                          Pagamento
                        </label>
                        <select
                          value={opPaymentMethod}
                          onChange={(e) => setOpPaymentMethod(e.target.value)}
                          className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-[var(--text-primary)]"
                        >
                          <option value="Cartão de Débito / PIX">PIX / Débito</option>
                          <option value="Dinheiro">Dinheiro</option>
                          <option value="Cartão de Crédito Corporativo">Cartão Corporativo</option>
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="font-semibold text-[var(--text-secondary)] block mb-0.5">
                          Descrição (opcional)
                        </label>
                        <input
                          type="text"
                          placeholder="Ex: Frete transportadora..."
                          value={opDescription}
                          onChange={(e) => setOpDescription(e.target.value)}
                          className="bento-input w-full p-2 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-[var(--text-primary)]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                      <button
                        type="button"
                        data-plain="true"
                        onClick={() => setShowAddOpCost(false)}
                        className="px-3.5 py-2 sm:py-1.5 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--text-secondary)] text-[11px] font-semibold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        data-plain="true"
                        disabled={isSavingOpCost}
                        className="px-4 py-2 sm:py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isSavingOpCost ? 'Salvando...' : 'Salvar Custo Operacional'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>

            {/* Totalizadores e Fechamento */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 sm:p-5 rounded-[18px] bg-[var(--bg-card)] border border-[var(--border-hairline)] text-xs space-y-2.5 print:bg-white print:border-slate-300">
                <div>
                  <span className="text-[var(--text-muted)] block text-[11px] print:text-slate-500">
                    Forma de Pagamento:
                  </span>
                  {isEditing ? (
                    <input
                      type="text"
                      value={editPaymentMethod}
                      onChange={(e) => setEditPaymentMethod(e.target.value)}
                      className="bento-input w-full p-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs mt-1 text-[var(--text-primary)]"
                    />
                  ) : (
                    <strong className="text-[var(--text-primary)] print:text-black">
                      {order.paymentMethod || 'A combinar com fornecedor'}
                    </strong>
                  )}
                </div>

                <div>
                  <span className="text-[var(--text-muted)] block text-[11px] print:text-slate-500">
                    Prazo de Pagamento:
                  </span>
                  {isEditing ? (
                    <input
                      type="text"
                      value={editPaymentTerms}
                      onChange={(e) => setEditPaymentTerms(e.target.value)}
                      className="bento-input w-full p-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs mt-1 text-[var(--text-primary)]"
                    />
                  ) : (
                    <strong className="text-[var(--text-primary)] print:text-black">
                      {order.paymentTerms || '28 dias'}
                    </strong>
                  )}
                </div>

                <div>
                  <span className="text-[var(--text-muted)] block text-[11px] print:text-slate-500">
                    Observações:
                  </span>
                  {isEditing ? (
                    <textarea
                      rows={2}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      className="bento-input w-full p-1.5 bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg text-xs mt-1 text-[var(--text-primary)]"
                    />
                  ) : (
                    <span className="text-[var(--text-secondary)] italic block print:text-slate-700">
                      {order.notes || 'Sem observações adicionais.'}
                    </span>
                  )}
                </div>
              </div>

              {(() => {
                const productsTotalValue = isEditing
                  ? editItems.reduce((s, it) => s + it.subtotal, 0)
                  : order.totalAmount;
                const effectiveOpTotal =
                  orderOperationalTotal > 0
                    ? orderOperationalTotal
                    : Number(order.operationalCost || 0);
                const opHighlights =
                  orderOperationalMovements.length > 0
                    ? orderOperationalMovements.map((m) => ({
                        category: m.category || 'Custo Operacional',
                        description: m.description,
                        amount: Number(m.amount) || 0,
                      }))
                    : effectiveOpTotal > 0
                    ? [
                        {
                          category: order.operationalCostCategory || 'Frete / Envio',
                          description: order.operationalCostNotes || '',
                          amount: effectiveOpTotal,
                        },
                      ]
                    : [];
                const grandTotalValue = Number((productsTotalValue + effectiveOpTotal).toFixed(2));

                return (
                  <div
                    style={{ background: 'var(--bg-anchor)' }}
                    className="p-4 sm:p-5 rounded-[18px] border border-cyan-400/20 text-white flex flex-col justify-between print:bg-none print:bg-white print:text-black print:border print:border-slate-300"
                  >
                    <div className="space-y-1.5 text-xs pb-3 border-b border-white/10 print:border-slate-300">
                      {totalDozens > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-300/80 print:text-slate-600">Total em Dúzias:</span>
                          <strong className="font-semibold num-tabular">
                            {totalDozens} {totalDozens === 1 ? 'dúzia' : 'dúzias'}
                          </strong>
                        </div>
                      )}
                      {totalDezenas > 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-300/80 print:text-slate-600">Total em Dezenas:</span>
                          <strong className="font-semibold text-indigo-300 print:text-black num-tabular">
                            {totalDezenas} {totalDezenas === 1 ? 'dezena' : 'dezenas'}
                          </strong>
                        </div>
                      )}
                      {totalLooseUnits !== 0 && (
                        <div className="flex justify-between">
                          <span className="text-slate-300/80 print:text-slate-600">Unidades Avulsas / Ajuste:</span>
                          <strong className="font-semibold text-amber-300 print:text-black num-tabular">
                            {totalLooseUnits > 0 ? `+${totalLooseUnits}` : totalLooseUnits} un
                          </strong>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-300/80 print:text-slate-600">Total em Peças:</span>
                        <strong className="font-semibold text-cyan-300 print:text-black num-tabular">
                          {totalPieces} peças
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-300/80 print:text-slate-600">Compra dos Produtos:</span>
                        <strong className="font-semibold text-white print:text-black num-tabular">
                          {formatCurrency(productsTotalValue)}
                        </strong>
                      </div>
                      {opHighlights.length > 0 && (
                        <div className="mt-1.5 p-2 rounded-xl bg-amber-400/15 border border-amber-400/30 print:bg-amber-50 print:border-amber-400 space-y-1">
                          {opHighlights.map((op, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-semibold text-amber-200 print:text-amber-900">
                                Custo Operacional{' '}
                                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-100 print:bg-amber-200 print:text-amber-950 uppercase text-[10px]">
                                  {op.category}
                                </span>
                                {op.description &&
                                op.description.toLowerCase() !== op.category.toLowerCase() &&
                                !new RegExp(`^${op.category.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}\\s*[—-]\\s*Pedido`, 'i').test(op.description)
                                  ? ` (${op.description})`
                                  : ''}
                              </span>
                              <strong className="font-bold text-amber-200 print:text-amber-900 shrink-0 num-tabular">
                                + {formatCurrency(op.amount)}
                              </strong>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex justify-between print:hidden">
                        <span className="text-slate-300/80">Custo do Pedido:</span>
                        <strong
                          className={`num-tabular ${
                            calc.hasCostConfigured ? 'font-semibold text-slate-200' : 'font-semibold text-amber-300'
                          }`}
                        >
                          {calc.hasCostConfigured ? formatCurrency(calc.costAmount) : 'Custo não informado'}
                        </strong>
                      </div>
                      <div className="flex justify-between print:hidden">
                        <span className="text-slate-300/80">A Receber (Venda - Custo):</span>
                        <strong
                          className={`num-tabular ${
                            calc.hasCostConfigured ? 'font-semibold text-cyan-300' : 'font-semibold text-slate-400'
                          }`}
                        >
                          {calc.hasCostConfigured ? formatCurrency(calc.receivableExpected) : 'R$ 0,00 (A configurar)'}
                        </strong>
                      </div>
                    </div>

                    <div className="pt-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] sm:text-xs uppercase font-bold tracking-wider text-cyan-300 print:text-black">
                        {effectiveOpTotal > 0 ? 'Valor Total Geral (Produtos + Operacional):' : 'Valor Total da Compra:'}
                      </span>
                      <div className="text-xl sm:text-2xl font-bold text-white print:text-black num-tabular shrink-0">
                        {formatCurrency(grandTotalValue)}
                      </div>
                    </div>

                    {(order.clientPaymentStatus === 'pagamento_parcial' ||
                      order.clientPaymentStatus === 'pago_ao_fornecedor' ||
                      (order.supplierReceivedAmount || 0) > 0) && (() => {
                      const rawPaid = Number(order.supplierReceivedAmount || 0);
                      const isFull = order.clientPaymentStatus === 'pago_ao_fornecedor';
                      const paidVal = isFull && rawPaid <= 0 ? grandTotalValue : Math.max(0, Number(rawPaid.toFixed(2)));
                      const remainingVal = Math.max(0, Number((grandTotalValue - paidVal).toFixed(2)));
                      const paidDateLabel = order.supplierReceivedDate
                        ? ` (em ${new Date(order.supplierReceivedDate + 'T12:00:00').toLocaleDateString('pt-BR')})`
                        : '';
                      return (
                        <div className="mt-2 pt-2.5 border-t border-white/15 print:border-slate-300 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-emerald-300 print:text-emerald-800 font-semibold">
                              (-) Valor {isFull ? 'Pago' : 'Parcial Pago'}{paidDateLabel}:
                            </span>
                            <strong className="text-emerald-300 print:text-emerald-800 font-bold num-tabular">
                              - {formatCurrency(paidVal)}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-amber-300 print:text-black font-bold uppercase text-[11px]">
                              (=) Saldo Restante a Pagar (Falta Pagar):
                            </span>
                            <strong className="text-amber-300 print:text-black text-base font-bold num-tabular">
                              {formatCurrency(remainingVal)}
                            </strong>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}
            </div>

            {/* Edit actions bottom bar */}
            {isEditing && (
              <div className="p-4 bg-cyan-500/10 border border-cyan-500/25 rounded-[18px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
                <div className="text-xs text-[var(--text-primary)] font-semibold">
                  <span>Modo de edição ativo. Clique em salvar para atualizar as quantidades e valores.</span>
                  {editNotice && (
                    <span className="block mt-1 text-rose-500 dark:text-rose-400 font-bold">{editNotice}</span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    data-plain="true"
                    disabled={isSavingEdit}
                    onClick={() => {
                      setEditNotice('');
                      setIsEditing(false);
                    }}
                    className="px-4 py-2 sm:py-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--border-hairline)] text-[var(--text-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    data-plain="true"
                    disabled={isSavingEdit}
                    onClick={handleSaveEdit}
                    className="px-4 py-2 sm:py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingEdit ? 'Salvando...' : 'Salvar Alterações'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>

        {/* Modal Bottom Footer (Sticky, Responsive, Hidden on Print) */}
        <div className="px-4 sm:px-6 py-3 bg-[var(--bg-card)] border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] shrink-0 print:hidden">
          {isEditing ? (
            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between gap-2 w-full">
              <span className="hidden sm:inline text-cyan-600 dark:text-cyan-400 font-semibold">
                Modo de edição ativo — Total:{' '}
                <strong className="num-tabular text-[var(--text-primary)]">{formatCurrency(footerGrandTotal)}</strong>
              </span>
              <div className="col-span-2 grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  type="button"
                  data-plain="true"
                  disabled={isSavingEdit}
                  onClick={() => {
                    setEditNotice('');
                    setIsEditing(false);
                  }}
                  className="px-4 py-2.5 sm:py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-plain="true"
                  disabled={isSavingEdit}
                  onClick={handleSaveEdit}
                  className="px-5 py-2.5 sm:py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{isSavingEdit ? 'Salvando...' : 'Salvar'}</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="sm:hidden min-w-0">
                <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--text-muted)] block leading-none">
                  Total do Pedido
                </span>
                <span className="text-base font-bold text-[var(--text-primary)] num-tabular">
                  {formatCurrency(footerGrandTotal)}
                </span>
              </div>
              <span className="hidden sm:inline truncate">
                Representação Comercial: <strong className="text-[var(--text-primary)]">Seu Fornecedor</strong>
              </span>
              <button
                type="button"
                data-plain="true"
                onClick={onClose}
                className="px-5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-primary)] font-semibold transition-colors cursor-pointer shrink-0"
              >
                Fechar
              </button>
            </>
          )}
        </div>
      </div>

      {/* Submodals for Financial Management */}
      <ClientPaymentModal
        order={order}
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
      />

      <CommissionModal
        order={order}
        isOpen={isCommissionModalOpen}
        initialMode={commissionModalMode}
        onClose={() => setIsCommissionModalOpen(false)}
      />

      <ClientOrderWhatsAppModal
        isOpen={isClientWhatsAppOpen}
        mode="resend"
        order={order}
        customer={customers.find((c) => c.id === order.clientId || c.id === order.customerId)}
        operationalMovements={orderOperationalMovements}
        products={products}
        onClose={() => setIsClientWhatsAppOpen(false)}
      />
    </div>
  );
};
