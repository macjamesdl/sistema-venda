export type NavigationTab =
  | 'dashboard'
  | 'orders'
  | 'customers'
  | 'products'
  | 'suppliers'
  | 'financial'
  | 'reports'
  | 'storefront'
  | 'settings';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  representativeCompany: string; // "Seu Fornecedor" (empresa representante do usuário)
  salesRegion?: string;
  defaultCommission?: number;
  orderNotesTemplate?: string;
  supplierName?: string;
  supplierWhatsapp?: string;
  supplierContact?: string;
  pixKey?: string;
  pixBeneficiary?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type SalesUnit = 'unidade' | 'duzia' | 'dezena' | 'pacote' | 'caixa';

export interface Fornecedor {
  id: string;
  userId: string;
  name: string; // Ex: Importador
  cnpj?: string; // Ex: 12.345.678/0001-90
  contactName: string; // Contato comercial (opcional)
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  notes?: string;
  status: 'active' | 'inactive';
  workspaceId?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export type Supplier = Fornecedor;

export type DeliveryAddressType = 'endereco' | 'excursao';
export type ExcursionVehicleType = 'onibus' | 'van' | 'excursao';

export interface ClientAddress {
  id: string;
  deliveryType?: DeliveryAddressType;
  label?: string;
  cep?: string;
  state: string;
  city: string;
  neighborhood?: string;
  street: string;
  number: string;
  complement?: string;
  referencePoint?: string;
  excursionVehicleType?: ExcursionVehicleType;
  excursionName?: string;
  excursionSector?: string;
  excursionSpot?: string;
  excursionLocation?: string;
  excursionContact?: string;
  excursionSchedule?: string;
  isDefault?: boolean;
}

export interface Cliente {
  id: string;
  userId: string;
  shortName: string; // Nome de identificação (ex: Bira, Israel, Sandra, Adriano, Adelson)
  name: string; // Razão social ou nome completo (ex: Bira Confecções & Distribuição Ltda)
  tradeName?: string; // Nome fantasia
  document?: string; // CPF ou CNPJ
  cpf?: string; // alias
  phone?: string;
  whatsapp?: string;
  email?: string;
  city: string; // Ex: Caruaru, Santa Cruz do Capibaribe, Toritama
  state: string; // Ex: PE
  address?: string;
  addresses?: ClientAddress[];
  deliveryLocation?: string; // Ex: Rua 4, Banca 12 / Galpão 2, Box 45
  referencePoint?: string; // Ex: Feira de Caruaru / Sulanca - FUNDAC
  notes?: string;
  status: 'active' | 'inactive';
  workspaceId?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export type Client = Cliente;
export type Customer = Cliente;

export interface Produto {
  id: string;
  userId: string;
  code: string; // Código do produto / SKU (ex: BD5K01, TOALHA01, DW5319, DW5312, D9508)
  name: string;
  description?: string;
  category: string;
  supplierId?: string;
  supplierName: string; // Ex: Importador
  salesUnit: SalesUnit; // 'unidade' | 'duzia' | 'pacote' | 'caixa'
  packQuantity: number; // Ex: 12 peças por dúzia
  unit?: string; // display unit
  costPrice?: number; // Preço de custo (não inventar se não informado)
  salePrice: number; // Preço de venda (padrão / Preço Lojista)
  lojistaPrice?: number; // Preço padrão de venda para lojistas
  galpaoPrice?: number; // Preço diferenciado para galpão/atacado rápido (padrão: Custo + R$ 0,50/peça)
  unitProfit?: number; // Calculado somente se houver custo
  profitMargin?: number; // Calculado somente se houver custo
  commissionRate?: number; // % comissão do vendedor (não inventar se não informado)
  photoUrl?: string;
  minOrderQty?: number;
  notes?: string;
  isPromotion?: boolean;
  promoPrice?: number;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  status: 'active' | 'inactive';
  workspaceId?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export type Product = Produto;

export type PricingBasis = 'piece' | 'dozen' | 'ten';
export type PriceTier = 'lojista' | 'galpao';

export interface OrderItem {
  productId: string;
  code: string;
  name: string;
  unit: SalesUnit | string;
  packQuantity?: number; // e.g. 12 peças por dúzia ou 10 peças por dezena
  quantity: number; // quantidade comercial (dúzias, dezenas ou unidades)
  extraUnits?: number; // ajuste fino de unidades/peças (+ adiciona, - retira) em dúzias ou dezenas
  totalPieces?: number; // quantidade * packQuantity + (extraUnits || 0)
  pricingBasis?: PricingBasis; // 'piece' (por peça), 'dozen' (por dúzia) ou 'ten' (por dezena)
  pricePerPiece?: number; // Preço negociado por peça (R$)
  pricePerDozen?: number; // Preço equivalente por dúzia (R$)
  unitPrice: number; // Preço efetivo na unidade do item (por dúzia, por dezena ou por unidade)
  subtotal: number; // subtotal do item
  priceTier?: PriceTier; // Tabela aplicada ao item ('lojista' | 'galpao')
  isManualPrice?: boolean; // Ajuste manual pontual de preço (preservado ao alternar faixa)
  costPrice?: number;
  totalCost?: number;
  commissionRate?: number;
  totalCommission?: number;
}

export type OrderStatus =
  | 'draft'                    // Rascunho
  | 'registrado'               // Registrado
  | 'enviado_ao_fornecedor'    // Enviado ao fornecedor
  | 'confirmado'               // Confirmado pelo fornecedor
  | 'em_transporte'            // Em transporte
  | 'entregue'                 // Entregue
  | 'cancelado'                // Cancelado
  | 'sent_to_supplier'
  | 'confirmed'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export interface StatusHistoryEntry {
  status: OrderStatus;
  label: string;
  timestamp: string;
  notes?: string;
  userName?: string;
}

export type FinancialStatus =
  | 'a_conferir'               // A conferir
  | 'pendente'                 // Pendente
  | 'pending'
  | 'received'
  | 'parcialmente_pago'        // Parcialmente pago
  | 'pago'                     // Pago
  | 'paid';

export type ClientPaymentStatus =
  | 'a_conferir'               // A conferir (status inicial dos pedidos históricos)
  | 'aguardando_pagamento'     // Aguardando pagamento pelo cliente ao fornecedor
  | 'pagamento_parcial'        // Pagamento parcial
  | 'pago_ao_fornecedor'       // Pago ao fornecedor (cliente quitou com o fornecedor)
  | 'em_atraso';               // Em atraso

export type CommissionType = 'margin' | 'percentage' | 'fixed';

export type CommissionStatus =
  | 'nao_configurada'          // Não configurada (padrão dos pedidos históricos)
  | 'aguardando_confirmacao'   // Aguardando confirmação do faturamento/pedido
  | 'a_receber'                // A receber da fornecedora
  | 'parcialmente_recebida'    // Parcialmente recebida
  | 'recebida'                 // Totalmente recebida
  | 'cancelada';               // Cancelada

export type ReconciliationStatus =
  | 'pendente'                 // Pendente de conferência
  | 'conferido'                // Conferido e conciliado
  | 'divergencia';             // Com divergência de valores/itens

export type FinancialMovementType =
  | 'recebimento_comissao'           // Recebimento de comissão pelo representante
  | 'pagamento_cliente_fornecedor'  // Registro de pagamento feito pelo cliente ao fornecedor
  | 'conferencia_faturamento'        // Conciliação / faturamento pelo fornecedor
  | 'despesa_operacional'            // Despesa de campo (combustível, refeição, hospedagem)
  | 'ajuste_comissao';               // Ajuste manual de comissão

export interface FinancialMovement {
  id: string;
  userId: string;
  orderId?: string;
  orderNumber?: string;
  clientId?: string;
  clientName?: string;
  supplierId?: string;
  supplierName?: string;
  type: FinancialMovementType;
  category?: string;
  description: string;
  amount: number;
  date: string;
  paymentMethod?: string;
  responsiblePerson?: string;
  proofUrl?: string;
  notes?: string;
  workspaceId?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  createdAt: string;
}

export type FinancialType = 'commission' | 'expense' | 'payment';

export interface Pedido {
  id: string;
  userId: string;
  orderNumber: string; // Ex: 1001, 1002, 1003, 1004, 1005, 1006...
  orderDate?: string; // Data da venda (ex: 15/10/2026 ou 2026-10-15)
  clientId?: string;
  clientShortName?: string; // Nome curto do cliente (ex: Bira)
  clientName?: string; // Razão social do cliente
  clientCnpj?: string;
  clientPhone?: string;
  clientCity?: string;
  representativeCompany?: string; // Sempre: "Seu Fornecedor"
  supplierId?: string;
  supplierName?: string; // Sempre: "Importador" (ou fornecedora selecionada)
  commercialContact?: string; // Contato comercial (opcional)
  deliveryAddress?: string; // Local de entrega
  deliveryAddressId?: string;
  deliveryAddressText?: string;
  referencePoint?: string; // Ponto de referência
  items: OrderItem[];
  itemsCount: number;
  totalDozens?: number;
  totalPieces?: number;
  subtotalAmount?: number;
  discountAmount?: number;
  totalAmount: number;
  priceTier?: PriceTier; // Faixa de preço utilizada na emissão do pedido ('lojista' | 'galpao')
  orderStatus?: OrderStatus;
  financialStatus?: FinancialStatus;
  statusHistory?: StatusHistoryEntry[];
  paymentMethod?: string;
  paymentTerms?: string;
  sentToSupplierAt?: string;
  deliveryNotes?: string;
  notes?: string;
  version?: number;
  createdAt: string;
  updatedAt: string;

  // Etapa 04: Controle de Vendas e Recebimentos dos Clientes pelo Fornecedor
  clientPaymentStatus?: ClientPaymentStatus;
  paymentDueDate?: string;            // Vencimento da duplicata/fatura do cliente
  supplierReceivedDate?: string;      // Data em que o fornecedor confirmou o recebimento
  supplierReceivedAmount?: number;    // Valor recebido pelo fornecedor
  clientPaymentNotes?: string;        // Observações sobre o pagamento do cliente
  proofDocumentUrl?: string;          // Comprovante ou referência do documento

  // Etapa 04: Controle de Comissões da Representação (Seu Fornecedor)
  commissionType?: CommissionType;    // 'percentage' (%) ou 'fixed' (R$)
  commissionRate?: number;            // Ex: 5 (%)
  commissionFixedValue?: number;      // Ex: 50.00 (R$)
  commissionExpected?: number;        // Valor previsto da comissão
  commissionReceived?: number;        // Valor já recebido pela Seu Fornecedor
  commissionPending?: number;         // Saldo a receber (expected - received)
  commissionDueDate?: string;         // Data prevista para repasse da comissão
  commissionStatus?: CommissionStatus;// Status da comissão da representação

  // Etapa 04: Prestação de Contas & Conferência Fornecedor ↔ Representação
  invoicedAmount?: number;            // Valor faturado pelo fornecedor
  invoicedDivergenceReason?: string;  // Justificativa caso faturamento difira da venda (falta estoque, etc.)
  reconciliationStatus?: ReconciliationStatus; // 'pendente' | 'conferido' | 'divergencia'
  reconciliationDate?: string;        // Data da conferência
  reconciliationNotes?: string;       // Notas da conciliação

  // Compatibilidade com telas e hooks
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerCity?: string;
  status?: any;
  totalCost?: number;
  totalCommission?: number;
  operationalCost?: number;
  operationalCostCategory?: string;
  operationalCostNotes?: string;
  workspaceId?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  source?: 'panel' | 'vitrine' | string;
  storefrontSubmissionId?: string;
}

export type Order = Pedido;

export interface FinancialEntry {
  id: string;
  userId: string;
  type: FinancialType;
  category: string;
  description: string;
  amount: number;
  dueDate: string;
  paymentDate?: string;
  status: FinancialStatus;
  orderId?: string;
  customerName?: string;
  notes?: string;
  workspaceId?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardMetrics {
  totalSalesMonth: number; // Vendas exclusivamente do mês e ano atuais
  totalSalesHistorical: number; // Vendas históricas acumuladas (R$ 7.830,00 nos 5 pedidos iniciais)
  totalOrders: number;
  totalCustomers: number;
  activeProducts: number;
  totalToReceive?: number; // Valores a receber
  totalToVerify: number; // Valores a conferir (pedidos marcados como 'a_conferir', R$ 7.830,00 nos 5 pedidos iniciais)
  totalCommissionsToReceive?: number; // Comissões a receber
  ordersPendingSupplier: number; // Pedidos aguardando fornecedor
  recentOrders: Pedido[];
  totalCommissionMonth?: number;
  totalCommissionPending?: number;

  // Etapa 04 Metrics:
  totalCommissionExpected: number;
  totalCommissionToReceive: number;
  totalCommissionReceived: number;
  totalCommissionOverdue: number;
  totalExpenses: number;
  netRevenue: number;
  ordersPendingClientPayment: number;
  ordersAwaitingFinancialConfirmation: number;

  // Auditoria e Venda - Custo:
  totalActiveOrders: number;
  totalCancelledOrders: number;
  totalActiveSales: number;
  totalCancelledSales: number;
  totalActivePieces: number;
  totalCancelledPieces: number;
  totalCostConfiguredOrders: number;
  totalCostUnconfiguredOrders: number;
}

export interface ImportPreviewItem<T = any> {
  data: T;
  valid: boolean;
  errors: string[];
  isDuplicate?: boolean;
}

export interface ImportResult {
  totalRows: number;
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  importedCount?: number;
}

export type StorefrontBannerPlacement =
  | 'top'
  | 'after_promos'
  | 'after_categories'
  | 'after_new'
  | 'after_bestsellers'
  | 'footer';

export interface StorefrontBanner {
  id: string;
  placement: StorefrontBannerPlacement;
  title: string;
  subtitle?: string;
  ctaText?: string;
  ctaTarget?: string;
  imageUrl: string;
  active: boolean;
  order: number;
}

export interface StorefrontPromoOverride {
  productId: string;
  promoPrice: number;
}

export interface PublicStorefrontProduct {
  id: string;
  code: string;
  name: string;
  description?: string;
  category: string;
  supplierName: string;
  salesUnit: SalesUnit;
  packQuantity: number;
  unit?: string;
  salePrice: number;
  lojistaPrice?: number;
  photoUrl?: string;
  minOrderQty?: number;
  isPromotion?: boolean;
  promoPrice?: number;
  isNewArrival?: boolean;
  isBestSeller?: boolean;
  createdAt?: string;
  status: 'active' | 'inactive';
}

export interface StorefrontConfig {
  storeName: string;
  whatsappNumber: string;
  banners: StorefrontBanner[];
  promoItems: StorefrontPromoOverride[];
  newArrivalIds: string[];
  bestSellerIds: string[];
  autoLatestArrivals?: boolean;
  allowSingleUnit?: boolean;
  minOrderPieces?: number;
  minOrderAmount?: number;
  updatedAt: string;
}

