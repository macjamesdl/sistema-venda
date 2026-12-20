import { Order } from '../types';

export class OrderConflictError extends Error {
  readonly code = 'ORDER_VERSION_CONFLICT';
  readonly orderId: string;
  readonly orderNumber: string;
  readonly expectedVersion: number;
  readonly actualVersion: number;
  readonly updatedByName?: string;
  readonly serverSnapshot?: Partial<Order>;

  constructor(params: {
    orderId: string;
    orderNumber: string;
    expectedVersion: number;
    actualVersion: number;
    updatedByName?: string;
    serverSnapshot?: Partial<Order>;
  }) {
    super(formatOrderConflictMessage(params.orderNumber, params.updatedByName));
    this.name = 'OrderConflictError';
    this.orderId = params.orderId;
    this.orderNumber = params.orderNumber;
    this.expectedVersion = params.expectedVersion;
    this.actualVersion = params.actualVersion;
    this.updatedByName = params.updatedByName;
    this.serverSnapshot = params.serverSnapshot;
  }
}

export function getOrderVersion(order?: Partial<Order> | null): number {
  const raw = order?.version;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return 0;
  }
  return Math.floor(raw);
}

export function formatOrderConflictMessage(orderNumber: string, updatedByName?: string): string {
  const author = updatedByName?.trim() || 'outro membro da equipe';
  return `Conflito de edição: o pedido #${orderNumber} foi atualizado recentemente por ${author}. Os dados mais recentes foram recarregados — revise antes de salvar novamente.`;
}

export function checkOrderVersionConflict(
  expectedVersion: number,
  serverOrder?: Partial<Order> | null
): { conflict: boolean; serverVersion: number; updatedByName?: string } {
  if (!serverOrder) {
    return { conflict: false, serverVersion: expectedVersion };
  }
  const serverVersion = getOrderVersion(serverOrder);
  if (serverVersion !== expectedVersion) {
    return {
      conflict: true,
      serverVersion,
      updatedByName: serverOrder.updatedByName || serverOrder.updatedByEmail,
    };
  }
  return { conflict: false, serverVersion };
}
