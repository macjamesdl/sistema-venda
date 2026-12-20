import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Building2,
  PlusCircle,
  Search,
  MessageCircle,
  Mail,
  MapPin,
  Edit2,
  Trash2,
  Power,
  Package,
  CheckCircle2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useSales } from '../context/SalesContext';
import { Fornecedor } from '../types';
import { formatPhone, formatCpfCnpj } from '../lib/formatters';
import {
  EASE_OUT_EXPO,
  bentoContainerVariants,
  bentoItemVariants,
} from '../lib/motion';
import { SupplierModal } from '../components/suppliers/SupplierModal';
import { ConfirmDeleteModal } from '../components/common/ConfirmDeleteModal';

interface SuppliersViewProps {
  searchQuery?: string;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({ searchQuery = '' }) => {
  const { suppliers, deleteSupplier, toggleSupplierStatus, products } = useSales();
  const [localSearch, setLocalSearch] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState<Fornecedor | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deletingSupplier, setDeletingSupplier] = useState<Fornecedor | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const activeSearch = searchQuery || localSearch;

  const filteredSuppliers = suppliers.filter((sup) => {
    const q = activeSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      sup.name.toLowerCase().includes(q) ||
      sup.contactName.toLowerCase().includes(q) ||
      (sup.cnpj && sup.cnpj.toLowerCase().includes(q)) ||
      (sup.email && sup.email.toLowerCase().includes(q))
    );
  });

  const handleOpenWhatsApp = (e: React.MouseEvent, phoneNum?: string, name?: string) => {
    e.stopPropagation();
    if (!phoneNum) return;
    const clean = phoneNum.replace(/\D/g, '');
    const msg = `Olá ${name || ''}, tudo bem? Aqui é da representação comercial Seu Fornecedor. Gostaria de verificar os pedidos em processamento.`;
    window.open(`https://wa.me/55${clean}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const confirmDelete = async () => {
    if (!deletingSupplier) return;
    await deleteSupplier(deletingSupplier.id);
    setDeletingSupplier(null);
    setSuccessBanner(`Fornecedor "${deletingSupplier.name}" excluído.`);
    setTimeout(() => setSuccessBanner(null), 3000);
  };

  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-5 max-w-7xl mx-auto pb-12 text-[var(--text-primary)] transition-colors duration-300"
    >
      {/* Toast */}
      {successBanner && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
          className="p-3.5 bg-cyan-500/10 border border-cyan-500/25 text-[var(--text-primary)] text-xs rounded-[18px] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-4 h-4 text-cyan-500 shrink-0" />
          <span className="font-semibold">{successBanner}</span>
        </motion.div>
      )}

      {/* Header */}
      <motion.div
        variants={bentoItemVariants}
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div>
          <h2 className="text-xl lg:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
            Empresas Fornecedoras Parceiras
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Empresas responsáveis pelo estoque, faturamento e logística de entrega aos clientes
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedSupplier(null);
            setIsModalOpen(true);
          }}
          className="w-full sm:w-auto px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-semibold text-xs lg:text-sm rounded-full shadow-lg shadow-cyan-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98] whitespace-nowrap"
        >
          <PlusCircle className="w-4 h-4 shrink-0" />
          <span>Cadastrar Empresa Fornecedora</span>
        </button>
      </motion.div>

      {/* Distinction Anchor Card: Seu Fornecedor vs Fornecedores Parceiros */}
      <motion.div
        variants={bentoItemVariants}
        style={{ background: 'var(--bg-anchor)' }}
        className="text-white p-5 sm:p-6 rounded-[22px] border border-cyan-400/20 shadow-lg shadow-slate-950/15 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Estrutura de Representação Comercial</span>
          </div>
          <h3 className="text-base sm:text-lg font-bold text-white">
            Sua Empresa Representante: <span className="text-cyan-300">Seu Fornecedor</span>
          </h3>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Você atua na prospecção de compradores e emissão de pedidos no Polo de Confecções (Caruaru, Toritama, Santa Cruz). Os fornecedores parceiros abaixo (como o <strong>Importador</strong>) realizam a emissão da nota fiscal e o despacho logístico.
          </p>
        </div>

        <div className="bg-white/8 backdrop-blur-sm p-3.5 rounded-2xl border border-white/12 text-xs shrink-0 space-y-0.5 min-w-[180px]">
          <div className="text-[10px] uppercase font-semibold tracking-wider text-slate-300/80">
            Fornecedor Principal Ativo
          </div>
          <div className="font-bold text-cyan-300 text-sm">Importador</div>
        </div>
      </motion.div>

      {/* Filter and Search */}
      <motion.div
        variants={bentoItemVariants}
        className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-300"
      >
        <div className="relative w-full sm:flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Pesquisar por fornecedor, CNPJ ou contato..."
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            className="bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full pl-9 pr-9 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none transition-colors duration-300"
          />
          {localSearch && (
            <button
              type="button"
              data-plain="true"
              onClick={() => setLocalSearch('')}
              aria-label="Limpar busca"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded-full cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="text-xs text-[var(--text-secondary)] font-medium num-tabular">
          {filteredSuppliers.length} empresa(s) cadastrada(s)
        </div>
      </motion.div>

      {/* Suppliers Grid */}
      {filteredSuppliers.length === 0 ? (
        <motion.div
          variants={bentoItemVariants}
          className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-12 text-center space-y-3 transition-colors duration-300"
        >
          <div className="w-12 h-12 rounded-2xl bg-[var(--bg-subtle)] text-[var(--text-muted)] mx-auto flex items-center justify-center">
            <Building2 className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Nenhum fornecedor encontrado
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
            Cadastre as empresas que fornecem os produtos aos seus clientes.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedSupplier(null);
              setIsModalOpen(true);
            }}
            className="px-5 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white rounded-full text-xs font-semibold shadow-md shadow-cyan-500/20 transition-all cursor-pointer"
          >
            Cadastrar Fornecedor
          </button>
        </motion.div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSuppliers.map((supplier) => {
            const isInactive = supplier.status === 'inactive';
            const knownSupplierIds = new Set(suppliers.map((s) => s.id));
            const linkedProducts = products.filter((p) => {
              if (p.supplierId && knownSupplierIds.has(p.supplierId)) {
                return p.supplierId === supplier.id;
              }
              return (p.supplierName || '').trim().toLowerCase() === supplier.name.trim().toLowerCase();
            });

            return (
              <motion.article
                key={supplier.id}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className={`rounded-[22px] bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 p-5 transition-colors duration-300 flex flex-col justify-between space-y-4 ${
                  isInactive ? 'opacity-65' : ''
                }`}
              >
                <div>
                  {/* Top Bar */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-cyan-500/12 text-cyan-500 border border-cyan-500/20 flex items-center justify-center shrink-0">
                        <Building2 className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-base text-[var(--text-primary)] leading-tight truncate">
                            {supplier.name}
                          </h4>
                          {isInactive && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-muted)] border border-[var(--border-hairline)] shrink-0">
                              Inativo
                            </span>
                          )}
                        </div>
                        {supplier.cnpj && (
                          <div className="text-xs text-[var(--text-secondary)] font-mono num-tabular mt-0.5">
                            CNPJ: {formatCpfCnpj(supplier.cnpj)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleSupplierStatus(supplier.id)}
                        className={`w-8 h-8 flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                          supplier.status === 'active'
                            ? 'text-cyan-500 hover:bg-cyan-500/12'
                            : 'text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]'
                        }`}
                        title={supplier.status === 'active' ? 'Desativar fornecedor' : 'Ativar fornecedor'}
                        aria-label={supplier.status === 'active' ? 'Desativar fornecedor' : 'Ativar fornecedor'}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSupplier(supplier);
                          setIsModalOpen(true);
                        }}
                        className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] rounded-full transition-colors cursor-pointer"
                        title="Editar fornecedor"
                        aria-label="Editar fornecedor"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeletingSupplier(supplier)}
                        className="w-8 h-8 flex items-center justify-center text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10 rounded-full transition-colors cursor-pointer"
                        title="Excluir fornecedor"
                        aria-label="Excluir fornecedor"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Contact Details */}
                  <div className="mt-4 bg-[var(--bg-subtle)] p-3.5 rounded-2xl border border-[var(--border-hairline)] space-y-2 text-xs">
                    {supplier.contactName ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[var(--text-muted)] text-[11px] font-semibold uppercase tracking-wider shrink-0">
                          Contato Comercial
                        </span>
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {supplier.contactName}
                        </span>
                      </div>
                    ) : null}

                    {supplier.whatsapp && (
                      <div className="flex items-center justify-between gap-2 text-[var(--text-primary)]">
                        <span className="flex items-center gap-1.5 text-[var(--text-secondary)] shrink-0">
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                          <span>WhatsApp:</span>
                        </span>
                        <span className="font-semibold num-tabular truncate">{formatPhone(supplier.whatsapp)}</span>
                      </div>
                    )}

                    {supplier.email && (
                      <div className="flex items-center justify-between gap-2 text-[var(--text-primary)]">
                        <span className="flex items-center gap-1.5 text-[var(--text-secondary)] shrink-0">
                          <Mail className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          <span>E-mail:</span>
                        </span>
                        <span className="font-semibold truncate max-w-[170px] sm:max-w-[210px]">{supplier.email}</span>
                      </div>
                    )}

                    {supplier.address && (
                      <div className="flex items-center justify-between gap-2 text-[var(--text-primary)]">
                        <span className="flex items-center gap-1.5 text-[var(--text-secondary)] shrink-0">
                          <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          <span>Endereço / Galpão:</span>
                        </span>
                        <span className="font-semibold truncate max-w-[160px] sm:max-w-[210px]">{supplier.address}</span>
                      </div>
                    )}

                    {supplier.notes && (
                      <div
                        className={`${
                          supplier.contactName || supplier.whatsapp || supplier.email || supplier.address
                            ? 'pt-2 border-t border-[var(--border-hairline)]'
                            : ''
                        } text-[11px] text-[var(--text-secondary)] italic`}
                      >
                        "{supplier.notes}"
                      </div>
                    )}

                    {!supplier.contactName && !supplier.whatsapp && !supplier.email && !supplier.address && !supplier.notes && (
                      <div className="text-[11px] text-[var(--text-muted)] italic">
                        Sem dados de contato adicionais — clique no lápis para editar.
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer: Products Count & WhatsApp Button */}
                <div className="pt-3 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] font-semibold num-tabular">
                    <Package className="w-4 h-4 text-cyan-500" />
                    <span>{linkedProducts.length} produtos vinculados</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {supplier.whatsapp && (
                      <button
                        type="button"
                        onClick={(e) => handleOpenWhatsApp(e, supplier.whatsapp, supplier.contactName)}
                        className="py-1.5 px-3.5 bg-[var(--bg-subtle)] hover:bg-emerald-500/12 text-[var(--text-primary)] hover:text-emerald-500 border border-[var(--border-hairline)] hover:border-emerald-500/30 font-semibold text-xs rounded-full flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Falar com {(supplier.contactName || supplier.name).split(' ')[0]}</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Modal */}
      <SupplierModal
        isOpen={isModalOpen}
        supplier={selectedSupplier}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedSupplier(null);
        }}
        onSuccess={() => {
          setSuccessBanner('Empresa fornecedora salva com sucesso!');
          setTimeout(() => setSuccessBanner(null), 3000);
        }}
      />

      {/* Delete Confirmation */}
      <ConfirmDeleteModal
        isOpen={!!deletingSupplier}
        title="Excluir Empresa Fornecedora"
        itemName={deletingSupplier?.name}
        itemDetails={deletingSupplier ? `Contato: ${deletingSupplier.contactName} • CNPJ: ${deletingSupplier.cnpj || 'Não informado'}` : undefined}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingSupplier(null)}
      />
    </motion.div>
  );
};
