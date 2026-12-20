import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientOrderWhatsAppMessage,
  buildClientPaymentReceiptReplyMessage,
  buildWhatsAppChatUrl,
  computeOrderPaymentSettlement,
  normalizeBrazilWhatsAppPhone,
  rankCandidateOrdersForReceipt,
} from '../src/lib/whatsappBridge';
import { Order } from '../src/types';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord_1',
    userId: 'u_1',
    orderNumber: '1042',
    orderDate: '2026-12-19',
    clientId: 'cli_1',
    clientShortName: 'Loja Centro',
    clientName: 'Maria Silva Moda LTDA',
    clientPhone: '(81) 99888-7766',
    items: [
      {
        productId: 'p_1',
        code: 'A10',
        name: 'Camisa Básica',
        unit: 'duzia',
        packQuantity: 12,
        quantity: 2,
        totalPieces: 24,
        unitPrice: 250,
        subtotal: 500,
      },
    ],
    itemsCount: 1,
    totalPieces: 24,
    subtotalAmount: 500,
    totalAmount: 500,
    orderStatus: 'registrado',
    financialStatus: 'a_conferir',
    clientPaymentStatus: 'aguardando_pagamento',
    paymentMethod: 'PIX',
    paymentTerms: 'À vista',
    createdAt: '2026-12-19T12:00:00.000Z',
    updatedAt: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

describe('whatsappBridge', () => {
  it('normalizes Brazilian WhatsApp numbers without duplicating DDI 55', () => {
    assert.equal(normalizeBrazilWhatsAppPhone('(81) 99888-7766'), '5581998887766');
    assert.equal(normalizeBrazilWhatsAppPhone('+55 81 99888-7766'), '5581998887766');
    assert.equal(normalizeBrazilWhatsAppPhone('081998887766'), '5581998887766');
    assert.equal(normalizeBrazilWhatsAppPhone(''), '');

    assert.equal(
      buildWhatsAppChatUrl('(81) 99888-7766', 'Olá'),
      'https://wa.me/5581998887766?text=Ol%C3%A1'
    );
    assert.equal(buildWhatsAppChatUrl('', 'Olá'), 'https://wa.me/?text=Ol%C3%A1');
  });

  it('computes integral and partial order settlements accumulating prior partial payments', () => {
    const order = makeOrder({ totalAmount: 500, clientPaymentStatus: 'aguardando_pagamento' });

    const partial = computeOrderPaymentSettlement(order, 200);
    assert.equal(partial.nextStatus, 'pagamento_parcial');
    assert.equal(partial.isPaidInFull, false);
    assert.equal(partial.newTotalPaid, 200);
    assert.equal(partial.remainingDebt, 300);

    const partiallyPaidOrder = makeOrder({
      totalAmount: 500,
      clientPaymentStatus: 'pagamento_parcial',
      supplierReceivedAmount: 200,
    });
    const finalPayment = computeOrderPaymentSettlement(partiallyPaidOrder, 300);
    assert.equal(finalPayment.nextStatus, 'pago_ao_fornecedor');
    assert.equal(finalPayment.isPaidInFull, true);
    assert.equal(finalPayment.priorPaid, 200);
    assert.equal(finalPayment.newTotalPaid, 500);
    assert.equal(finalPayment.remainingDebt, 0);
  });

  it('ranks candidate orders matching order number, client name, and exact debt amount first', () => {
    const orders = [
      makeOrder({ id: 'o1', orderNumber: '1040', clientShortName: 'João Modas', totalAmount: 900 }),
      makeOrder({
        id: 'o2',
        orderNumber: '1042',
        clientShortName: 'Maria Centro',
        clientName: 'Maria Silva',
        totalAmount: 500,
        clientPaymentStatus: 'pagamento_parcial',
        supplierReceivedAmount: 150,
      }),
      makeOrder({
        id: 'o3',
        orderNumber: '1041',
        clientShortName: 'Maria Centro',
        totalAmount: 350,
        clientPaymentStatus: 'pago_ao_fornecedor',
        supplierReceivedAmount: 350,
      }),
    ];

    const ranked = rankCandidateOrdersForReceipt(orders, 'PIX Maria Silva', 350);
    assert.equal(ranked[0].order.id, 'o2');
    assert.equal(ranked[0].debtAmount, 350);
    assert.ok(ranked[0].matchReasons.includes('Valor exato do saldo em aberto'));
  });

  it('formats client order WhatsApp summary and payment confirmation messages clearly', () => {
    const order = makeOrder({ operationalCost: 10, deliveryAddress: 'Excursão Setor Azul Vaga 4' });
    const msg = buildClientOrderWhatsAppMessage(order, undefined, {
      operationalTotal: 10,
      includeItemsList: true,
      pixKey: '12.345.678/0001-90',
      pixBeneficiary: 'Seu Fornecedor',
    });

    assert.ok(msg.includes('Pedido #1042'));
    assert.ok(msg.includes('Loja Centro'));
    assert.ok(msg.includes('510,00'));
    assert.ok(msg.includes('12.345.678/0001-90'));
    assert.ok(msg.includes('Seu Fornecedor'));
    assert.ok(msg.includes('PDF anexo'));

    const reply = buildClientPaymentReceiptReplyMessage({
      order,
      paidNow: 200,
      totalPaid: 200,
      remainingDebt: 300,
      isPaidInFull: false,
      paymentDate: '2026-12-19',
    });
    assert.ok(reply.includes('200,00'));
    assert.ok(reply.includes('300,00'));
    assert.ok(reply.includes('Pedido #1042'));
  });
});
