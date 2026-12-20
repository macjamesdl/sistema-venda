export type DateRangePreset =
  | 'today'
  | 'last_7_days'
  | 'last_30_days'
  | 'current_month'
  | 'previous_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'current_year'
  | 'custom'
  | 'all';

export interface DateRangeFilter {
  preset: DateRangePreset;
  startDate: Date;
  endDate: Date;
  customStartDate?: string; // YYYY-MM-DD
  customEndDate?: string;   // YYYY-MM-DD
  label: string;
}

export type ReportsTab =
  | 'vendas'
  | 'clientes'
  | 'produtos'
  | 'comissoes'
  | 'despesas'
  | 'resultado'
  | 'fechamento'
  | 'prestacao';

export type SalesGrouping = 'day' | 'week' | 'month' | 'client' | 'city' | 'supplier';

export type ClientRankingSort = 'volume' | 'orders' | 'ticket' | 'recent';

export type ProductRankingSort = 'volume' | 'quantity';

export interface ClientRankingItem {
  id: string;
  shortName: string;
  name: string;
  city: string;
  referencePoint?: string;
  ordersCount: number;
  totalVolume: number;
  totalDozens: number;
  totalPieces: number;
  avgTicket: number;
  lastPurchaseDate?: string;
  daysSinceLastPurchase?: number;
  classification: 'recorrente' | 'ativo' | 'sem_compras_recentes' | 'novo';
  classificationReason: string;
}

export interface ProductRankingItem {
  id: string;
  code: string;
  name: string;
  category: string;
  supplierName: string;
  ordersCount: number;
  totalDozens: number;
  totalPieces: number;
  totalVolume: number;
}

export interface SalesGroupedItem {
  key: string;
  label: string;
  subLabel?: string;
  ordersCount: number;
  totalVolume: number;
  totalDozens: number;
  totalPieces: number;
  avgTicket: number;
  sharePercent: number;
}

export interface FourPartCashSplit {
  baseNetResult: number;
  distributableAmount: number;
  isPositive: boolean;
  socio1: number;
  socio2: number;
  socio3: number;
  caixaEmpresa: number;
}

export interface MonthlyClosingData {
  month: number; // 1-12
  year: number;
  monthName: string;
  commercial: {
    ordersCount: number;
    totalVolume: number;
    clientsCount: number;
    productsCount: number;
    totalDozens: number;
    totalPieces: number;
    avgTicket: number;
  };
  financial: {
    commissionExpected: number;
    commissionReceived: number;
    commissionPending: number;
    operatingExpenses: number;
    netResult: number;
    commissionReceivedRate: number; // % recebida vs prevista
  };
  cashSplit?: FourPartCashSplit;
  pendencies: {
    ordersToVerifyCount: number;
    ordersToVerifyVolume: number;
    awaitingClientPaymentCount: number;
    awaitingClientPaymentVolume: number;
    awaitingCommissionCount: number;
    awaitingCommissionAmount: number;
    divergenceOrdersCount: number;
    divergenceOrdersVolume: number;
  };
  comparison: {
    prevMonthName: string;
    prevSalesVolume: number;
    salesVolumeDelta: number;
    salesVolumeDeltaPercent: number;
    prevCommissionReceived: number;
    commissionReceivedDelta: number;
    commissionReceivedDeltaPercent: number;
    prevExpenses: number;
    expensesDelta: number;
    expensesDeltaPercent: number;
    prevNetResult: number;
    netResultDelta: number;
    netResultDeltaPercent: number;
  };
}

export interface SupplierReconciliationItem {
  orderId: string;
  orderNumber: string;
  orderDate: string;
  clientId?: string;
  clientShortName: string;
  clientCity: string;
  supplierName: string;
  originalAmount: number;
  invoicedAmount?: number;
  clientPaidAmount?: number;
  clientPaymentStatus: string;
  divergenceReason?: string;
  commissionType?: string;
  commissionRate?: number;
  commissionFixedValue?: number;
  commissionExpected: number;
  commissionReceived: number;
  commissionPending: number;
  commissionStatus: string;
  reconciliationStatus: string;
}
