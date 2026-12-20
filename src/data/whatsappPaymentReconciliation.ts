import { ClientPaymentStatus, FinancialMovement, FinancialStatus, ReconciliationStatus } from '../types';

export interface OrderReconciliationPatch {
  orderNumber: string;
  orderId: string;
  clientShortName: string;
  clientPaymentStatus: ClientPaymentStatus;
  financialStatus: FinancialStatus;
  supplierReceivedAmount: number;
  supplierReceivedDate?: string;
  proofDocumentUrl?: string;
  clientPaymentNotes: string;
  reconciliationStatus: ReconciliationStatus;
  invoicedAmount: number;
  reconciliationDate: string;
  reconciliationNotes: string;
  liberatedCommissionAmount?: number;
  includeMovementRecord?: boolean;
  movementAmount?: number;
  movementDate?: string;
  movementDescription?: string;
  movementPaymentMethod?: string;
}

/**
 * IDs antigos gerados na Etapa 08 dentro de `movimentacoes_financeiras` (Área D) como `pagamento_cliente_fornecedor`.
 * Esses comprovantes pertencem aos pedidos na Área A (Recebimentos dos Clientes) e não devem poluir a lista de despesas/movimentações da Área D.
 */
export const LEGACY_CLIENT_PAYMENT_MOVEMENT_IDS: string[] = [
  'mov_etapa08_ped_1003',
  'mov_etapa08_ped_1007',
  'mov_etapa08_ped_1008',
  'mov_etapa08_ped_1009',
  'mov_etapa08_ped_1012',
  'mov_etapa08_ped_1013',
  'mov_etapa08_ped_1036',
];

/**
 * Conciliação oficial extraída dos comprovantes de pagamento do histórico de WhatsApp (Out/Nov 2026).
 * Preserva integralmente itens, quantidades e valores originais dos pedidos históricos (#1001 a #1043).
 * Regra de negócio: o pagamento do cliente ao fornecedor libera a respectiva comissão (`Venda - Custo`) da Seu Fornecedor no Resultado Líquido.
 */
export const WHATSAPP_RECONCILIATION_PATCHES: Record<string, OrderReconciliationPatch> = {
  // 1. Cleytão (#1007 - Venda R$ 6.000,00 | Custo R$ 5.700,00 | Comissão liberada R$ 300,00)
  '1007': {
    orderNumber: '1007',
    orderId: 'ped_1007',
    clientShortName: 'Cleytão Distribuidora Têxtil',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 6000,
    supplierReceivedDate: '2026-10-16',
    proofDocumentUrl: 'comprovante2026-10-16_092724.pdf (InfinitePay)',
    clientPaymentNotes:
      'Pagamento quitado ao fornecedor via InfinitePay. Comprovante comprovante2026-10-16_092724.pdf enviado em 16/10/2026 por Daniel.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 6000,
    reconciliationDate: '2026-10-16',
    reconciliationNotes:
      'Conciliado via WhatsApp com comprovante2026-10-16_092724.pdf (InfinitePay - 16/10/2026).',
    liberatedCommissionAmount: 300,
    includeMovementRecord: true,
    movementAmount: 300,
    movementDate: '2026-10-16',
    movementDescription:
      'Comissão liberada Pedido #1007 (Cleytão Distribuidora Têxtil) — Cliente quitou R$ 6.000,00 ao fornecedor',
    movementPaymentMethod: 'InfinitePay (Quitado ao Fornecedor)',
  },

  // 2a. Manoel (#1012 - Venda R$ 10.680,00 | Custo R$ 10.080,00 | Comissão liberada R$ 600,00)
  '1012': {
    orderNumber: '1012',
    orderId: 'ped_1012',
    clientShortName: 'Manuel Kiwi Atacado',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 10680,
    supplierReceivedDate: '2026-10-20',
    proofDocumentUrl: 'file.pdf (20/10/2026)',
    clientPaymentNotes:
      'Comprovantes enviados por Daniel em 16/10/2026 (Recibo InfinitePay) e 20/10/2026 (file.pdf). Faturamento conferido com Importador.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 10680,
    reconciliationDate: '2026-10-20',
    reconciliationNotes:
      'Conciliado com recibo InfinitePay (16/10/2026) e comprovante PDF file.pdf (20/10/2026).',
    liberatedCommissionAmount: 600,
    includeMovementRecord: true,
    movementAmount: 600,
    movementDate: '2026-10-20',
    movementDescription:
      'Comissão liberada Pedido #1012 (Manuel Kiwi Atacado) — Cliente quitou R$ 10.680,00 ao fornecedor',
    movementPaymentMethod: 'InfinitePay / PDF Bancário',
  },

  // 2b. Manoel (#1036 - Venda R$ 1.380,00 | Custo R$ 1.200,00 | Comissão liberada R$ 180,00)
  '1036': {
    orderNumber: '1036',
    orderId: 'ped_1036',
    clientShortName: 'Manuel Kiwi Atacado',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 1380,
    supplierReceivedDate: '2026-10-16',
    proofDocumentUrl:
      'https://recibo.infinitepay.io/statements/ZLtVe7veUBB_BXL6qiDpIJFxXUb0atMmcTRZUUipCMMREWSl-JmpPtCLb0c',
    clientPaymentNotes:
      'Comprovante InfinitePay enviado em 16/10/2026 (Manoel — NL8W11 10 dz originado em 14/10/2026).',
    reconciliationStatus: 'conferido',
    invoicedAmount: 1380,
    reconciliationDate: '2026-10-16',
    reconciliationNotes: 'Conciliado com link oficial de recibo InfinitePay enviado em 16/10/2026.',
    liberatedCommissionAmount: 180,
    includeMovementRecord: true,
    movementAmount: 180,
    movementDate: '2026-10-16',
    movementDescription:
      'Comissão liberada Pedido #1036 (Manuel Kiwi Atacado) — Cliente quitou R$ 1.380,00 ao fornecedor',
    movementPaymentMethod: 'InfinitePay (Quitado ao Fornecedor)',
  },

  // 2c. Manoel (#1037 - R$ 1.980,00 - 10 dz calça D9516): Citado explicitamente como "não pago" em 23/10/2026
  '1037': {
    orderNumber: '1037',
    orderId: 'ped_1037',
    clientShortName: 'Manuel Kiwi Atacado',
    clientPaymentStatus: 'aguardando_pagamento',
    financialStatus: 'pendente',
    supplierReceivedAmount: 0,
    clientPaymentNotes:
      'Em aberto junto ao fornecedor — citado expressamente como "Manoel 10 dz calça 15,5 não pago" na conferência de 23/10/2026.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 1980,
    reconciliationDate: '2026-10-23',
    reconciliationNotes: 'Conferência de 23/10/2026: faturamento confirmado, pagamento pendente pelo cliente.',
    liberatedCommissionAmount: 0,
    includeMovementRecord: false,
  },

  // 3. Raquel (#1013 - Venda R$ 2.520,00 | Custo R$ 2.352,00 | Comissão liberada R$ 168,00)
  '1013': {
    orderNumber: '1013',
    orderId: 'ped_1013',
    clientShortName: 'Raquel Confecções',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 2520,
    supplierReceivedDate: '2026-10-19',
    proofDocumentUrl: 'Comprovantes WhatsApp 16/10/2026 e 19/10/2026',
    clientPaymentNotes:
      'Quitação confirmada mediante comprovantes enviados via WhatsApp em 16/10/2026 e 19/10/2026.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 2520,
    reconciliationDate: '2026-10-19',
    reconciliationNotes:
      'Conciliado via WhatsApp com comprovantes bancários de 16/10/2026 e 19/10/2026.',
    liberatedCommissionAmount: 168,
    includeMovementRecord: true,
    movementAmount: 168,
    movementDate: '2026-10-19',
    movementDescription:
      'Comissão liberada Pedido #1013 (Raquel Confecções) — Cliente quitou R$ 2.520,00 ao fornecedor',
    movementPaymentMethod: 'Transferência / PIX',
  },

  // 4a. Diego (#1009 - Venda R$ 16.000,00 | Custo R$ 14.400,00 | Comissão liberada R$ 1.600,00)
  '1009': {
    orderNumber: '1009',
    orderId: 'ped_1009',
    clientShortName: 'Diego Atacado & Cuecas',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 16000,
    supplierReceivedDate: '2026-10-21',
    proofDocumentUrl: 'Comprovantes WhatsApp 16/10/2026 e 21/10/2026',
    clientPaymentNotes:
      'Pedido quitado integralmente ao fornecedor conforme comprovantes enviados em 16/10/2026 e 21/10/2026.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 16000,
    reconciliationDate: '2026-10-21',
    reconciliationNotes:
      'Conciliado com comprovantes de pagamento enviados em 16/10/2026 e 21/10/2026.',
    liberatedCommissionAmount: 1600,
    includeMovementRecord: true,
    movementAmount: 1600,
    movementDate: '2026-10-21',
    movementDescription:
      'Comissão liberada Pedido #1009 (Diego Atacado & Cuecas) — Cliente quitou R$ 16.000,00 ao fornecedor',
    movementPaymentMethod: 'Transferência / PIX',
  },

  // 4b. Diego (#1010 - R$ 4.200,00 - 150 dz cueca R$ 28): Explicitamente pendente ("não pago" em 23/10/2026)
  '1010': {
    orderNumber: '1010',
    orderId: 'ped_1010',
    clientShortName: 'Diego Atacado & Cuecas',
    clientPaymentStatus: 'aguardando_pagamento',
    financialStatus: 'pendente',
    supplierReceivedAmount: 0,
    clientPaymentNotes:
      'Em aberto junto ao fornecedor — 150 dz cueca R$ 28 (R$ 4.200,00) registrado como "não pago" na conferência de 23/10/2026.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 4200,
    reconciliationDate: '2026-10-23',
    reconciliationNotes:
      'Faturamento conferido em 23/10/2026; mantido em aberto (aguardando pagamento do cliente).',
    liberatedCommissionAmount: 0,
    includeMovementRecord: false,
  },

  // 5. Railton (#1008 - Venda R$ 1.436,00 | Custo R$ 1.302,00 | Comissão liberada R$ 134,00)
  '1008': {
    orderNumber: '1008',
    orderId: 'ped_1008',
    clientShortName: 'Railton Modas',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 1436,
    supplierReceivedDate: '2026-10-17',
    proofDocumentUrl: 'Comprovante WhatsApp 17/10/2026',
    clientPaymentNotes:
      'Pagamento em Toritama confirmado com comprovante enviado via WhatsApp em 17/10/2026.',
    reconciliationStatus: 'conferido',
    invoicedAmount: 1436,
    reconciliationDate: '2026-10-17',
    reconciliationNotes: 'Conciliado com comprovante de pagamento enviado em 17/10/2026.',
    liberatedCommissionAmount: 134,
    includeMovementRecord: true,
    movementAmount: 134,
    movementDate: '2026-10-17',
    movementDescription:
      'Comissão liberada Pedido #1008 (Railton Modas) — Cliente quitou R$ 1.436,00 ao fornecedor',
    movementPaymentMethod: 'Transferência / Toritama',
  },

  // 6. Sandra (#1003 - Venda R$ 1.380,00 | Custo R$ 1.176,00 | Comissão liberada R$ 204,00)
  '1003': {
    orderNumber: '1003',
    orderId: 'ped_1003',
    clientShortName: 'Sandra Modas Fitness',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 1380,
    supplierReceivedDate: '2026-10-14',
    proofDocumentUrl: 'Comprovante WhatsApp 14/10/2026 + Complemento em dinheiro',
    clientPaymentNotes:
      'Quitado no Moda Center em 14/10/2026: comprovante parcial via WhatsApp + complemento restante em dinheiro (com devolução de 1 dúzia registrada em 14/10/2026).',
    reconciliationStatus: 'conferido',
    invoicedAmount: 1380,
    reconciliationDate: '2026-10-14',
    reconciliationNotes:
      'Conciliado com registro de 14/10/2026 (comprovante + restante em dinheiro; observação histórica de devolução de 1 dúzia).',
    liberatedCommissionAmount: 204,
    includeMovementRecord: true,
    movementAmount: 204,
    movementDate: '2026-10-14',
    movementDescription:
      'Comissão liberada Pedido #1003 (Sandra Modas Fitness) — Cliente quitou R$ 1.380,00 ao fornecedor',
    movementPaymentMethod: 'Transferência + Dinheiro',
  },

  // 7. Zimar (#1031 - Venda R$ 1.872,00 | Custo R$ 1.680,00 | Comissão liberada R$ 192,00)
  '1031': {
    orderNumber: '1031',
    orderId: 'ped_1031',
    clientShortName: 'Zimar',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 1872,
    supplierReceivedDate: '2026-11-07',
    proofDocumentUrl: 'Comprovante-1BDF58EF-505E-4D61-BCDB-FF63C1A11BD5.pdf',
    clientPaymentNotes:
      'Comprovante Comprovante-1BDF58EF-505E-4D61-BCDB-FF63C1A11BD5.pdf enviado via WhatsApp em 07/11/2026 (16:00).',
    reconciliationStatus: 'conferido',
    invoicedAmount: 1872,
    reconciliationDate: '2026-11-07',
    reconciliationNotes:
      'Conciliado via WhatsApp com Comprovante-1BDF58EF-505E-4D61-BCDB-FF63C1A11BD5.pdf (07/11/2026).',
    liberatedCommissionAmount: 192,
    includeMovementRecord: true,
    movementAmount: 192,
    movementDate: '2026-11-07',
    movementDescription:
      'Comissão liberada Pedido #1031 (Zimar) — Cliente quitou R$ 1.872,00 ao fornecedor',
    movementPaymentMethod: 'Comprovante PDF (07/11/2026)',
  },

  // 8. Ademir (#1033 - Venda R$ 660,00 | Custo R$ 588,00 | Comissão liberada R$ 72,00)
  '1033': {
    orderNumber: '1033',
    orderId: 'ped_1033',
    clientShortName: 'Ademir',
    clientPaymentStatus: 'pago_ao_fornecedor',
    financialStatus: 'pago',
    supplierReceivedAmount: 660,
    supplierReceivedDate: '2026-11-07',
    proofDocumentUrl: 'Comprovante-ad488db1-948b-4161-b734-5e6e0ef37e79.pdf',
    clientPaymentNotes:
      'Comprovante Comprovante-ad488db1-948b-4161-b734-5e6e0ef37e79.pdf enviado por Daniel via WhatsApp em 07/11/2026 (19:20).',
    reconciliationStatus: 'conferido',
    invoicedAmount: 660,
    reconciliationDate: '2026-11-07',
    reconciliationNotes:
      'Conciliado via WhatsApp com Comprovante-ad488db1-948b-4161-b734-5e6e0ef37e79.pdf (07/11/2026).',
    liberatedCommissionAmount: 72,
    includeMovementRecord: true,
    movementAmount: 72,
    movementDate: '2026-11-07',
    movementDescription:
      'Comissão liberada Pedido #1033 (Ademir) — Cliente quitou R$ 660,00 ao fornecedor',
    movementPaymentMethod: 'Comprovante PDF (07/11/2026)',
  },
};

/**
 * Gera lançamentos determinísticos de `recebimento_comissao` correspondentes exclusivamente
 * às comissões já liberadas pela quitação comprovada dos clientes ao fornecedor (Total: R$ 3.222,00).
 * Os comprovantes de pagamento dos clientes permanecem vinculados diretamente nos Pedidos (Área A).
 */
export function buildWhatsAppCommissionMovements(userId: string): FinancialMovement[] {
  const now = '2026-10-25T12:00:00.000Z';
  return Object.values(WHATSAPP_RECONCILIATION_PATCHES)
    .filter((patch) => patch.includeMovementRecord && (patch.liberatedCommissionAmount || 0) > 0)
    .map((patch) => ({
      id: `mov_comissao_etapa08_ped_${patch.orderNumber}`,
      userId,
      orderId: patch.orderId,
      orderNumber: patch.orderNumber,
      clientName: patch.clientShortName,
      supplierId: 'forn_global_imports',
      supplierName: 'Importador',
      type: 'recebimento_comissao' as const,
      category: 'Comissão Liberada (Pagamento do Cliente)',
      description:
        patch.movementDescription ||
        `Comissão liberada Pedido #${patch.orderNumber} (${patch.clientShortName})`,
      amount: patch.liberatedCommissionAmount || 0,
      date: patch.movementDate || patch.supplierReceivedDate || '2026-10-20',
      paymentMethod: patch.movementPaymentMethod || 'Quitado ao Fornecedor',
      responsiblePerson: 'Daniel / Importador (Baixa Automática)',
      proofUrl: patch.proofDocumentUrl,
      notes: patch.clientPaymentNotes,
      createdAt: now,
    }));
}

/** @deprecated Mantido apenas para compatibilidade de assinatura; retorna vazio pois pagamentos dos clientes ficam na Área A. */
export function buildWhatsAppReconciliationMovements(_userId: string): FinancialMovement[] {
  return [];
}
