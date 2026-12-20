import React from 'react';
import {
  X,
  MapPin,
  Phone,
  MessageCircle,
  ShoppingBag,
  Edit2,
} from 'lucide-react';
import { Client } from '../../types';
import { useSales } from '../../context/SalesContext';
import { formatPhone, formatCpfCnpj, formatCurrency } from '../../lib/formatters';

interface ClientDetailsModalProps {
  client: Client | null;
  isOpen: boolean;
  onClose: () => void;
  onEdit: (client: Client) => void;
  onNewOrder: (client: Client) => void;
}

export const ClientDetailsModal: React.FC<ClientDetailsModalProps> = ({
  client,
  isOpen,
  onClose,
  onEdit,
  onNewOrder,
}) => {
  const { orders } = useSales();

  if (!isOpen || !client) return null;

  const clientOrders = orders.filter((o) => o.customerId === client.id);
  const totalBought = clientOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const formattedPhone = formatPhone(client.phone).trim();
  const formattedWhatsapp = formatPhone(client.whatsapp || '').trim();

  const handleWhatsApp = () => {
    const phone = client.whatsapp || client.phone;
    if (!phone) return;
    const clean = phone.replace(/\D/g, '');
    if (!clean) return;
    const msg = `Olá ${client.name}, tudo bem? Aqui é do Meu Controle de Vendas. Gostaria de verificar seu pedido para esta semana.`;
    window.open(`https://wa.me/55${clean}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 overflow-y-auto animate-in fade-in">
      <div className="bg-[var(--bg-card)] rounded-[22px] max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[var(--border-strong)] overflow-hidden animate-in zoom-in-95">
        {/* Header (Anchor) */}
        <div
          style={{ background: 'var(--bg-anchor)' }}
          className="px-4 sm:px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0 border-b border-cyan-400/15"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-400/30 flex items-center justify-center font-bold text-sm sm:text-base shrink-0">
              {(client.name?.[0] || '?').toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold truncate">{client.name}</h2>
                <span
                  className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0 border ${
                    client.status === 'active'
                      ? 'bg-cyan-400/15 text-cyan-300 border-cyan-400/30'
                      : 'bg-white/10 text-slate-300 border-white/15'
                  }`}
                >
                  {client.status === 'active' ? 'Ativo' : 'Inativo'}
                </span>
              </div>
              {client.tradeName && (
                <p className="text-[11px] sm:text-xs text-slate-300/80 truncate mt-0.5">
                  Fantasia: {client.tradeName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1 text-[var(--text-primary)]">
          {/* Quick Action Banner */}
          <div className="p-4 bg-[var(--bg-subtle)] rounded-2xl border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] text-[var(--text-muted)] uppercase tracking-wider font-semibold block">
                Histórico de Compras
              </span>
              <div className="flex items-baseline gap-2 mt-0.5 flex-wrap">
                <span className="text-xl font-bold text-[var(--text-primary)] num-tabular">
                  {formatCurrency(totalBought)}
                </span>
                <span className="text-xs text-[var(--text-secondary)] num-tabular">
                  em {clientOrders.length} {clientOrders.length === 1 ? 'pedido' : 'pedidos'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                data-plain="true"
                onClick={handleWhatsApp}
                disabled={!formattedWhatsapp && !formattedPhone}
                className="px-4 py-2.5 sm:py-2 rounded-full bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <MessageCircle className="w-4 h-4 text-cyan-500 shrink-0" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                data-plain="true"
                onClick={() => {
                  onClose();
                  onNewOrder(client);
                }}
                className="px-4 py-2.5 sm:py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-semibold shadow-md shadow-cyan-500/20 flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span>+ Novo Pedido</span>
              </button>
            </div>
          </div>

          {/* Dados de Contato e Documento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div className="bg-[var(--bg-subtle)] p-4 rounded-2xl border border-[var(--border-hairline)] space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)] block">
                Contatos
              </span>
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                <span className="num-tabular">
                  Telefone: {formattedPhone || 'Não informado'}
                </span>
              </div>
              {formattedWhatsapp && formattedWhatsapp !== formattedPhone && (
                <div className="text-[var(--text-secondary)] flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                  <span className="num-tabular">WhatsApp: {formattedWhatsapp}</span>
                </div>
              )}
              {client.email && (
                <div className="text-[var(--text-secondary)] truncate">
                  <span>E-mail: {client.email}</span>
                </div>
              )}
            </div>

            <div className="bg-[var(--bg-subtle)] p-4 rounded-2xl border border-[var(--border-hairline)] space-y-1.5">
              <span className="text-[10px] uppercase tracking-wider font-semibold text-[var(--text-muted)] block">
                Identificação
              </span>
              {client.cpf ? (
                <div className="font-semibold text-[var(--text-primary)] font-mono num-tabular">
                  CPF/CNPJ: {formatCpfCnpj(client.cpf)}
                </div>
              ) : (
                <div className="text-[var(--text-muted)] italic">CPF/CNPJ não informado</div>
              )}
              <div className="text-[11px] text-[var(--text-secondary)] num-tabular">
                Cadastrado em: {new Date(client.createdAt).toLocaleDateString('pt-BR')}
              </div>
            </div>
          </div>

          {/* Múltiplos Endereços de Entrega */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-cyan-500" />
                Endereços de Entrega ({client.addresses?.length || 0})
              </h4>
            </div>

            {!client.addresses || client.addresses.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-2xl">
                Nenhum endereço cadastrado para este cliente.
              </div>
            ) : (
              <div className="space-y-2.5">
                {client.addresses.map((addr, idx) => {
                  const isExcursao =
                    addr.deliveryType === 'excursao' ||
                    (addr.label || '').toLowerCase().includes('excurs') ||
                    Boolean(addr.excursionName);

                  return (
                    <div
                      key={addr.id || idx}
                      className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`font-bold ${
                              isExcursao ? 'text-cyan-500' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {isExcursao
                              ? `Excursão (${addr.excursionVehicleType === 'van' ? 'Van' : 'Ônibus'})`
                              : addr.label || `Endereço ${idx + 1}`}
                          </span>
                          {addr.isDefault && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/12 border border-cyan-500/25 text-cyan-500">
                              Padrão
                            </span>
                          )}
                        </div>
                        {isExcursao ? (
                          <>
                            <div className="text-[var(--text-primary)] font-semibold">
                              {addr.excursionName || addr.street}
                            </div>
                            <div className="text-[var(--text-secondary)] text-[11px]">
                              {[
                                addr.excursionSector ? `Setor: ${addr.excursionSector}` : '',
                                addr.excursionSpot ? `Vaga: ${addr.excursionSpot}` : '',
                                !addr.excursionSector && !addr.excursionSpot
                                  ? addr.excursionLocation
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' • ') || `${addr.city}/${addr.state}`}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-[var(--text-primary)]">
                              {addr.street}, {addr.number}
                              {addr.complement ? ` - ${addr.complement}` : ''}
                            </div>
                            <div className="text-[var(--text-secondary)] text-[11px]">
                              {addr.neighborhood ? `${addr.neighborhood} • ` : ''}
                              {addr.city}/{addr.state}
                              {addr.cep ? ` • CEP: ${addr.cep}` : ''}
                            </div>
                          </>
                        )}
                        {addr.referencePoint && (
                          <div className="text-amber-500 bg-amber-500/12 border border-amber-500/25 px-2.5 py-1 rounded-xl text-[11px] inline-block mt-1">
                            Ponto de Referência: {addr.referencePoint}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Observações */}
          {client.notes && (
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">
                Observações do Cliente
              </span>
              <p className="text-xs text-[var(--text-primary)] bg-[var(--bg-subtle)] p-3.5 rounded-2xl border border-[var(--border-hairline)] leading-relaxed">
                {client.notes}
              </p>
            </div>
          )}

          {/* Histórico Recente de Pedidos */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Histórico de Vendas Recentes
            </h4>
            {clientOrders.length === 0 ? (
              <div className="p-4 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-2xl">
                Nenhum pedido emitido para este cliente ainda.
              </div>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] rounded-2xl overflow-hidden bg-[var(--bg-subtle)]">
                {clientOrders.slice(0, 4).map((order) => (
                  <div
                    key={order.id}
                    className="p-3.5 text-xs flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="font-bold text-[var(--text-primary)] block num-tabular">
                        {order.orderNumber}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)] num-tabular">
                        {new Date(order.createdAt).toLocaleDateString('pt-BR')} • {order.itemsCount}{' '}
                        itens
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-[var(--text-primary)] block num-tabular">
                        {formatCurrency(order.totalAmount)}
                      </span>
                      <span className="text-[11px] text-cyan-500 font-semibold num-tabular">
                        {order.financialStatus === 'a_conferir'
                          ? 'A conferir'
                          : `Comissão: ${formatCurrency(order.totalCommission || 0)}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-hairline)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <button
            type="button"
            data-plain="true"
            onClick={() => {
              onClose();
              onEdit(client);
            }}
            className="w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-primary)] px-4 py-2.5 sm:py-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] transition-colors cursor-pointer"
          >
            <Edit2 className="w-3.5 h-3.5 text-cyan-500" />
            <span>Editar Cadastro</span>
          </button>

          <button
            type="button"
            data-plain="true"
            onClick={onClose}
            style={{ background: 'var(--bg-anchor)' }}
            className="w-full sm:w-auto px-6 py-2.5 sm:py-2 rounded-full text-xs font-semibold text-white border border-cyan-400/20 hover:brightness-115 transition-all cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
