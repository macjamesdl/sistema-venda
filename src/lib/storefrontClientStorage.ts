import type {
  DeliveryAddressType,
  ExcursionVehicleType,
  Order,
  PublicStorefrontProduct,
  SalesUnit,
} from '../types';
export const STOREFRONT_ORDERS_LOCAL_KEY = 'meu_controle_vendas_storefront_orders_v1';
export const STOREFRONT_CART_LOCAL_KEY = 'seu_fornecedor_storefront_cart_v1';
export const STOREFRONT_CUSTOMER_LOCAL_KEY = 'seu_fornecedor_storefront_customer_v1';

export interface StoredCartEntry {
  key: string;
  productId: string;
  unit: SalesUnit;
  quantity: number;
  productSnapshot: PublicStorefrontProduct;
}

export interface StorefrontCustomerProfile {
  name: string;
  phone: string;
  city: string;
  deliveryType: DeliveryAddressType;
  address: string;
  excursionVehicleType: ExcursionVehicleType;
  excursionName: string;
  excursionSector: string;
  excursionSpot: string;
  paymentTerms: string;
}

export const DEFAULT_STOREFRONT_CUSTOMER_PROFILE: StorefrontCustomerProfile = {
  name: '',
  phone: '',
  city: '',
  deliveryType: 'endereco',
  address: '',
  excursionVehicleType: 'onibus',
  excursionName: '',
  excursionSector: '',
  excursionSpot: '',
  paymentTerms: 'PIX / Transferência',
};

export function loadSavedStorefrontCart(): StoredCartEntry[] {
  try {
    const raw = localStorage.getItem(STOREFRONT_CART_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredCartEntry =>
        Boolean(item) &&
        typeof item.productId === 'string' &&
        (item.unit === 'duzia' || item.unit === 'dezena' || item.unit === 'unidade') &&
        typeof item.quantity === 'number' &&
        Number.isFinite(item.quantity) &&
        item.quantity > 0 &&
        Boolean(item.productSnapshot) &&
        typeof item.productSnapshot.id === 'string'
    );
  } catch {
    return [];
  }
}

export function saveStorefrontCart(entries: StoredCartEntry[]): void {
  try {
    if (entries.length === 0) {
      localStorage.removeItem(STOREFRONT_CART_LOCAL_KEY);
      return;
    }
    localStorage.setItem(STOREFRONT_CART_LOCAL_KEY, JSON.stringify(entries.slice(0, 100)));
  } catch {
    // Ignore quota/storage errors
  }
}

export function loadSavedStorefrontCustomer(): StorefrontCustomerProfile {
  try {
    const raw = localStorage.getItem(STOREFRONT_CUSTOMER_LOCAL_KEY);
    if (!raw) return { ...DEFAULT_STOREFRONT_CUSTOMER_PROFILE };
    const parsed = JSON.parse(raw) as Partial<StorefrontCustomerProfile>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_STOREFRONT_CUSTOMER_PROFILE };
    }
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      city: typeof parsed.city === 'string' ? parsed.city : '',
      deliveryType: parsed.deliveryType === 'excursao' ? 'excursao' : 'endereco',
      address: typeof parsed.address === 'string' ? parsed.address : '',
      excursionVehicleType: parsed.excursionVehicleType === 'van' ? 'van' : 'onibus',
      excursionName: typeof parsed.excursionName === 'string' ? parsed.excursionName : '',
      excursionSector: typeof parsed.excursionSector === 'string' ? parsed.excursionSector : '',
      excursionSpot: typeof parsed.excursionSpot === 'string' ? parsed.excursionSpot : '',
      paymentTerms:
        typeof parsed.paymentTerms === 'string' && parsed.paymentTerms.trim()
          ? parsed.paymentTerms
          : DEFAULT_STOREFRONT_CUSTOMER_PROFILE.paymentTerms,
    };
  } catch {
    return { ...DEFAULT_STOREFRONT_CUSTOMER_PROFILE };
  }
}

export function saveStorefrontCustomer(profile: StorefrontCustomerProfile): void {
  try {
    localStorage.setItem(STOREFRONT_CUSTOMER_LOCAL_KEY, JSON.stringify(profile));
  } catch {
    // Ignore quota/storage errors
  }
}

export function loadSavedStorefrontOrders(): Order[] {
  try {
    const raw = localStorage.getItem(STOREFRONT_ORDERS_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (order): order is Order =>
        Boolean(order) &&
        typeof order === 'object' &&
        typeof order.orderNumber === 'string' &&
        Array.isArray(order.items)
    );
  } catch {
    return [];
  }
}

export function saveStorefrontOrderToHistory(order: Order): Order[] {
  const existing = loadSavedStorefrontOrders().filter(
    (item) => item.id !== order.id && item.orderNumber !== order.orderNumber
  );
  const next = [order, ...existing].slice(0, 20);
  try {
    localStorage.setItem(STOREFRONT_ORDERS_LOCAL_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota/storage errors
  }
  return next;
}

export function formatStorefrontDeliveryAddress(profile: {
  deliveryType: DeliveryAddressType;
  address: string;
  excursionVehicleType: ExcursionVehicleType;
  excursionName: string;
  excursionSector: string;
  excursionSpot: string;
}): string {
  if (profile.deliveryType === 'excursao') {
    const vehicleLabel = profile.excursionVehicleType === 'van' ? 'Van' : 'Ônibus';
    const name = profile.excursionName.trim();
    const sector = profile.excursionSector.trim();
    const spot = profile.excursionSpot.trim();
    if (!name) return '';
    return [
      `Excursão (${vehicleLabel}): ${name}`,
      sector ? `Setor: ${sector}` : '',
      spot ? `Vaga: ${spot}` : '',
    ]
      .filter(Boolean)
      .join(' • ');
  }
  return profile.address.trim();
}

export function validateStorefrontCheckout(profile: {
  name: string;
  phone: string;
  city: string;
  deliveryType: DeliveryAddressType;
  address: string;
  excursionVehicleType: ExcursionVehicleType;
  excursionName: string;
}): string | null {
  if (!profile.name.trim()) {
    return 'Informe seu nome ou nome da loja.';
  }
  const phoneDigits = profile.phone.replace(/\D/g, '');
  if (phoneDigits.length < 10) {
    return 'Informe um número de WhatsApp válido com DDD (ex: (81) 99999-9999).';
  }
  if (!profile.city.trim()) {
    return 'Informe sua cidade e UF.';
  }
  if (profile.deliveryType === 'excursao') {
    if (!profile.excursionName.trim()) {
      const label = profile.excursionVehicleType === 'van' ? 'Van' : 'Ônibus';
      return `Informe o nome da Excursão (${label}) para entrega.`;
    }
  } else if (!profile.address.trim()) {
    return 'Informe o local de entrega (banca, box, transportadora ou endereço).';
  }
  return null;
}

export const DEFAULT_WHATSAPP_NUMBER = '558184068230';

export function normalizeWhatsAppNumber(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 10) return DEFAULT_WHATSAPP_NUMBER;
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits.slice(0, 15);
}

export function formatWhatsAppDisplay(raw?: string | null): string {
  const digits = normalizeWhatsAppNumber(raw);
  if (digits.startsWith('55') && digits.length === 12) {
    const ddd = digits.slice(2, 4);
    const p1 = digits.slice(4, 8);
    const p2 = digits.slice(8, 12);
    return `+55 ${ddd} ${p1}-${p2}`;
  }
  if (digits.startsWith('55') && digits.length === 13) {
    const ddd = digits.slice(2, 4);
    const p1 = digits.slice(4, 9);
    const p2 = digits.slice(9, 13);
    return `+55 ${ddd} ${p1}-${p2}`;
  }
  return `+${digits}`;
}

export interface MinimumOrderCheckResult {
  isMet: boolean;
  missingPieces: number;
  missingAmount: number;
  message: string | null;
}

export function checkStorefrontMinimumOrder(params: {
  totalPieces: number;
  totalAmount: number;
  minOrderPieces?: number;
  minOrderAmount?: number;
}): MinimumOrderCheckResult {
  const minPieces = Math.max(0, Math.floor(Number(params.minOrderPieces) || 0));
  const minAmount = Math.max(0, Number(params.minOrderAmount) || 0);
  const missingPieces = minPieces > 0 ? Math.max(0, minPieces - params.totalPieces) : 0;
  const missingAmount =
    minAmount > 0 ? Math.max(0, Number((minAmount - params.totalAmount).toFixed(2))) : 0;

  if (missingPieces === 0 && missingAmount === 0) {
    return { isMet: true, missingPieces: 0, missingAmount: 0, message: null };
  }

  const parts: string[] = [];
  if (missingPieces > 0) {
    parts.push(
      `faltam ${missingPieces} ${missingPieces === 1 ? 'peça' : 'peças'} (mínimo: ${minPieces} pçs)`
    );
  }
  if (missingAmount > 0) {
    const formattedMissing = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(missingAmount);
    const formattedMin = new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(minAmount);
    parts.push(`faltam ${formattedMissing} (mínimo: ${formattedMin})`);
  }

  const joined = parts.join(' e ');
  return {
    isMet: false,
    missingPieces,
    missingAmount,
    message: `Pedido mínimo de atacado não atingido: ${joined}.`,
  };
}

export function resolveNewArrivalProducts(
  products: PublicStorefrontProduct[],
  pinnedIds: string[],
  autoLatestArrivals = true,
  maxItems = 12
): PublicStorefrontProduct[] {
  if (products.length === 0) return [];
  const pinnedSet = new Set(pinnedIds || []);
  const pinned = products.filter((p) => p.isNewArrival || pinnedSet.has(p.id));

  if (!autoLatestArrivals) {
    return (pinned.length > 0 ? pinned : products.slice(-8).reverse()).slice(0, maxItems);
  }

  // Produtos recém-cadastrados primeiro (por createdAt desc quando disponível, senão ordem mais recente do catálogo)
  const indexed = products.map((p, idx) => ({
    product: p,
    idx,
    ts: p.createdAt ? Date.parse(p.createdAt) : Number.NaN,
  }));
  const latest = [...indexed]
    .sort((a, b) => {
      const aHasTs = Number.isFinite(a.ts);
      const bHasTs = Number.isFinite(b.ts);
      if (aHasTs && bHasTs && a.ts !== b.ts) return b.ts - a.ts;
      if (aHasTs !== bHasTs) return aHasTs ? -1 : 1;
      return b.idx - a.idx;
    })
    .slice(0, 8)
    .map((entry) => entry.product);

  const seen = new Set<string>();
  const merged: PublicStorefrontProduct[] = [];
  for (const item of [...latest, ...pinned]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
    if (merged.length >= maxItems) break;
  }
  return merged;
}
