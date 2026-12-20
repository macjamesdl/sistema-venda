import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  User,
  Building2,
  Save,
  CheckCircle2,
  ShieldCheck,
  Database,
  Trash2,
  Sparkles,
  LogIn,
  LogOut,
  Info,
  RefreshCw,
  Users,
  UserPlus,
  UserCheck,
  UserX,
  Crown,
  CloudUpload,
  AlertCircle,
  AlertTriangle,
  Search,
  Download,
  History,
  MessageCircle,
  Smartphone,
  Share2,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSales } from '../context/SalesContext';
import { BOOTSTRAP_ADMIN_EMAIL, TeamRole } from '../lib/workspace';
import { formatCurrency } from '../lib/formatters';
import type { Order } from '../types';
import type { OutboxEntry } from '../lib/firestoreSync';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { bentoContainerVariants, bentoItemVariants } from '../lib/motion';

interface SettingsViewProps {
  onOpenWhatsAppReceipt?: () => void;
}

const INPUT_CLASS =
  'w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-xl px-3.5 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-colors';

const CARD_CLASS =
  'bg-[var(--bg-card)] rounded-[22px] p-5 sm:p-6 border border-[var(--border-hairline)] space-y-4 transition-colors duration-300';

export const SettingsView: React.FC<SettingsViewProps> = ({ onOpenWhatsAppReceipt }) => {
  const {
    user,
    profile,
    updateProfile,
    signInWithGoogle,
    signOutUser,
    workspaceId,
    memberRole,
    isAdmin,
    teamMembers,
    addTeamMember,
    updateTeamMember,
    removeTeamMember,
  } = useAuth();
  const {
    loadSampleDemoData,
    clearAllDemoData,
    syncWhatsAppReconciliationData,
    migrateWorkspaceData,
    exportWorkspaceBackupJson,
    historyScope,
    isLoadingFullHistory,
    loadFullHistory,
    pendingSyncCount,
    pendingOutboxEntries,
    flushOutbox,
    discardLocalOutboxItem,
    inspectCloudOrders,
    deleteSpecificCloudOrderDoc,
    unhideLocalDeletedOrderKey,
    forceCleanCloudResync,
    orders,
    customers,
    products,
  } = useSales();

  const [displayName, setDisplayName] = useState(profile?.displayName || 'Vendedor Externo');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [salesRegion, setSalesRegion] = useState(profile?.salesRegion || '');
  const [supplierName, setSupplierName] = useState(profile?.supplierName || '');
  const [supplierWhatsapp, setSupplierWhatsapp] = useState(profile?.supplierWhatsapp || '');
  const [supplierContact, setSupplierContact] = useState(profile?.supplierContact || '');
  const [defaultCommission, setDefaultCommission] = useState(profile?.defaultCommission ?? 7.5);
  const [orderNotesTemplate, setOrderNotesTemplate] = useState(profile?.orderNotesTemplate || '');
  const [pixKey, setPixKey] = useState(profile?.pixKey || '');
  const [pixBeneficiary, setPixBeneficiary] = useState(profile?.pixBeneficiary || '');

  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSyncingEtapa08, setIsSyncingEtapa08] = useState(false);
  const [syncEtapa08Status, setSyncEtapa08Status] = useState('');

  // Team management states
  const [inviteName, setInviteName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<TeamRole>('operador');
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [teamFeedback, setTeamFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isMigratingWorkspace, setIsMigratingWorkspace] = useState(false);
  const [backupExportStatus, setBackupExportStatus] = useState('');
  const [isFlushingOutbox, setIsFlushingOutbox] = useState(false);
  const [isResyncingCloud, setIsResyncingCloud] = useState(false);
  const [isInspectingCloud, setIsInspectingCloud] = useState(false);
  const [isRunningCloudAction, setIsRunningCloudAction] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<string | null>(null);
  const [syncDiagnosticMsg, setSyncDiagnosticMsg] = useState('');
  const [cloudSearchFilter, setCloudSearchFilter] = useState('');
  const [cloudDiagnostic, setCloudDiagnostic] = useState<{
    serverOrders: Order[];
    duplicateOrderNumbers: { orderNumber: string; orders: Order[] }[];
    hiddenByLocalStorageOnly: Order[];
    hiddenByWorkspaceMeta: Order[];
    localDeletedKeysOnly: string[];
    cloudDeletedKeys: string[];
    localOnlyOutboxOrders: OutboxEntry[];
  } | null>(null);

  const handleRunCloudDiagnostic = async () => {
    setIsInspectingCloud(true);
    setSyncDiagnosticMsg('');
    try {
      const report = await inspectCloudOrders();
      setCloudDiagnostic(report);
    } catch (err: any) {
      setSyncDiagnosticMsg(err?.message || 'Erro ao consultar pedidos direto do servidor.');
    } finally {
      setIsInspectingCloud(false);
    }
  };

  const handleExportBackupJson = () => {
    try {
      const jsonContent = exportWorkspaceBackupJson();
      const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const todayStr = new Date().toISOString().slice(0, 10);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `backup-seu-fornecedor-${todayStr}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupExportStatus(`Backup completo exportado com sucesso (backup-seu-fornecedor-${todayStr}.json).`);
      setTimeout(() => setBackupExportStatus(''), 5000);
    } catch (err) {
      console.error('Erro ao exportar backup JSON:', err);
      setBackupExportStatus('Não foi possível gerar o arquivo de backup.');
    }
  };

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName || 'Vendedor Externo');
    setPhone(profile.phone || '');
    setSalesRegion(profile.salesRegion || '');
    setSupplierName(profile.supplierName || '');
    setSupplierWhatsapp(profile.supplierWhatsapp || '');
    setSupplierContact(profile.supplierContact || '');
    setDefaultCommission(profile.defaultCommission ?? 7.5);
    setOrderNotesTemplate(profile.orderNotesTemplate || '');
    setPixKey(profile.pixKey || '');
    setPixBeneficiary(profile.pixBeneficiary || '');
  }, [profile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        phone: phone.trim(),
        salesRegion: salesRegion.trim(),
        supplierName: supplierName.trim(),
        supplierWhatsapp: supplierWhatsapp.trim(),
        supplierContact: supplierContact.trim(),
        defaultCommission: Number(defaultCommission) || 5,
        orderNotesTemplate: orderNotesTemplate.trim(),
        pixKey: pixKey.trim(),
        pixBeneficiary: pixBeneficiary.trim(),
      });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <motion.div
      variants={bentoContainerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6 max-w-4xl mx-auto pb-12"
    >
      {/* Header */}
      <motion.div variants={bentoItemVariants}>
        <h2 className="text-xl lg:text-2xl font-black text-[var(--text-primary)] tracking-tight">
          Configurações do Sistema
        </h2>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Personalize seus dados comerciais e as informações do fornecedor parceiro
        </p>
      </motion.div>

      {savedSuccess && (
        <motion.div
          variants={bentoItemVariants}
          className="p-4 bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs rounded-[20px] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span className="font-semibold">
            Configurações salvas e atualizadas com sucesso!
          </span>
        </motion.div>
      )}

      <form onSubmit={handleSaveProfile} className="space-y-6">
        {/* 1. Dados do Vendedor Externo */}
        <motion.div variants={bentoItemVariants} className={CARD_CLASS}>
          <div className="flex items-center gap-3 pb-3 border-b border-[var(--border-hairline)]">
            <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 rounded-2xl shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">
                Perfil do Vendedor / Representante
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Seus dados que serão impressos e enviados no cabeçalho dos pedidos
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Nome de Exibição / Representante *
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex: Carlos Representações"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                WhatsApp Comercial
              </label>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(00) 00000-0000"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Região / Praça de Atendimento
              </label>
              <input
                type="text"
                value={salesRegion}
                onChange={(e) => setSalesRegion(e.target.value)}
                placeholder="Ex: Vale do Paraíba, Interior SP, Zona Leste..."
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Comissão Padrão de Venda (%)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                value={defaultCommission}
                onChange={(e) => setDefaultCommission(parseFloat(e.target.value) || 0)}
                placeholder="7.5"
                className={`${INPUT_CLASS} num-tabular`}
              />
            </div>
          </div>
        </motion.div>

        {/* 2. Dados do Fornecedor / Distribuidora Parceira */}
        <motion.div variants={bentoItemVariants} className={CARD_CLASS}>
          <div className="flex items-center gap-3 pb-3 border-b border-[var(--border-hairline)]">
            <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-2xl shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">
                Fornecedor Responsável pela Entrega
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Empresa parceira que receberá seus pedidos, faturará e fará as entregas
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Nome do Fornecedor / Distribuidora
              </label>
              <input
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="Ex: Distribuidora Central de Peças Ltda"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                WhatsApp de Pedidos / Expedição *
              </label>
              <input
                type="text"
                value={supplierWhatsapp}
                onChange={(e) => setSupplierWhatsapp(e.target.value)}
                placeholder="(00) 00000-0000 (número para envio 1-clique)"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Contato na Fábrica / Expedição
              </label>
              <input
                type="text"
                value={supplierContact}
                onChange={(e) => setSupplierContact(e.target.value)}
                placeholder="Ex: Setor de Pedidos / Roberto"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                Instruções Padrão de Faturamento/Despacho
              </label>
              <input
                type="text"
                value={orderNotesTemplate}
                onChange={(e) => setOrderNotesTemplate(e.target.value)}
                placeholder="Ex: Faturar via transportadora parceira"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </motion.div>

        {/* 2.5 Conexão WhatsApp (Sem Custo) & Chave PIX para Nota do Cliente */}
        <motion.div variants={bentoItemVariants} className={`${CARD_CLASS} space-y-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 rounded-2xl shrink-0">
                <MessageCircle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-base text-[var(--text-primary)]">
                  Conexão WhatsApp (100% Sem Custo) & Chave PIX
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Receba comprovantes pelo Compartilhar do WhatsApp e envie a Nota PDF ao cliente sem taxas de API
                </p>
              </div>
            </div>

            {onOpenWhatsAppReceipt && (
              <button
                type="button"
                onClick={onOpenWhatsAppReceipt}
                className="px-4 py-2 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Abrir Baixa Comprovante</span>
              </button>
            )}
          </div>

          {/* Dois fluxos gratuitos explicados */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 space-y-1.5">
              <div className="font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-cyan-500 shrink-0" />
                <span>1. Comprovante WhatsApp → Baixa no Pedido</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                No Android, instale o app abaixo para o <strong className="text-[var(--text-primary)]">Meu Controle</strong> aparecer no menu{' '}
                <strong className="text-[var(--text-primary)]">Compartilhar</strong> do WhatsApp. Compartilhe o print/PDF do cliente, selecione quem pagou e dê baixa integral ou parcial em 1 toque. No iPhone/PC, use o botão <strong className="text-[var(--text-primary)]">Baixa Comprovante WhatsApp</strong> (ou cole com Ctrl+V).
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-1.5">
              <div className="font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>2. Nota PDF ao Cliente ao Finalizar Pedido</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Ao finalizar qualquer pedido no PDV (ou abrir um pedido existente), o sistema gera a{' '}
                <strong className="text-[var(--text-primary)]">Nota PDF do Cliente</strong> (sem custos internos) e envia direto pelo WhatsApp com o resumo, valor total a pagar e sua chave PIX abaixo.
              </p>
            </div>
          </div>

          {/* Botão de instalação PWA para ativar Share Target no Android */}
          <PWAInstallButton variant="drawer" />

          {/* Chave PIX Opcional incluída na mensagem ao cliente */}
          <div className="pt-3 border-t border-[var(--border-hairline)] space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <KeyRound className="w-3.5 h-3.5 text-cyan-500" />
              <span>Dados PIX para facilitar o pagamento do cliente (opcional)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                  Chave PIX (CNPJ, Celular, E-mail ou Aleatória)
                </label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  placeholder="Ex: 12.345.678/0001-90 ou (81) 99999-9999"
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-secondary)] block mb-1.5">
                  Titular / Banco do PIX
                </label>
                <input
                  type="text"
                  value={pixBeneficiary}
                  onChange={(e) => setPixBeneficiary(e.target.value)}
                  placeholder="Ex: Seu Fornecedor · Nubank / Itaú"
                  className={INPUT_CLASS}
                />
              </div>
            </div>
          </div>
        </motion.div>

        {/* Save CTA */}
        <motion.div variants={bentoItemVariants} className="flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs lg:text-sm rounded-full shadow-md flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Salvando...' : 'Salvar Alterações'}</span>
          </button>
        </motion.div>
      </form>

      {/* 3. Firebase & Sincronização em Nuvem — Card Âncora */}
      <motion.div
        variants={bentoItemVariants}
        className="rounded-[22px] p-5 sm:p-6 border border-cyan-500/25 shadow-lg space-y-4 text-white"
        style={{ background: 'var(--bg-anchor)' }}
      >
        <div className="flex items-center gap-3 pb-3 border-b border-white/10">
          <div className="p-2.5 bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 rounded-2xl shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-base text-white">
              Autenticação & Banco de Dados Firebase Firestore
            </h3>
            <p className="text-xs text-slate-300">
              Gerenciamento da conexão com o banco de dados em nuvem
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white/5 p-4 rounded-2xl border border-white/10">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${user ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span className="font-bold text-xs text-white">
                {user ? 'Usuário Conectado via Google Auth' : 'Modo Local / Armazenamento no Navegador'}
              </span>
            </div>
            <p className="text-xs text-slate-300">
              {user
                ? `Logado como: ${user.email} • Espaço Compartilhado: ${workspaceId} (${memberRole === 'admin' ? 'Administrador' : 'Operador / Vendedor'})`
                : 'Faça login com sua Conta Google para sincronizar seus pedidos entre celular, computador e equipe.'}
            </p>
          </div>

          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={signOutUser}
                className="px-4 py-2 bg-white/10 hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 border border-white/15 hover:border-rose-400/40 font-semibold text-xs rounded-full flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Desconectar Conta</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="px-5 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-full flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Entrar com Google</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>

      {/* 3.5. Equipe & Acesso Compartilhado (Sincronização Multiusuário) */}
      <motion.div variants={bentoItemVariants} className={CARD_CLASS}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 rounded-2xl shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">
                Equipe & Acesso Compartilhado (Multiusuário)
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Todos os membros autorizados visualizam e editam os mesmos pedidos, clientes e catálogo em tempo real
              </p>
            </div>
          </div>
          {user && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/25 text-cyan-500 text-[11px] font-bold self-start sm:self-auto">
              <Crown className="w-3.5 h-3.5" />
              {isAdmin ? 'Perfil: Administrador' : 'Perfil: Operador / Vendedor'}
            </span>
          )}
        </div>

        {!user ? (
          <div className="p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]">
            Conecte-se primeiro com sua Conta Google acima para gerenciar os membros da sua equipe ou sincronizar alterações com outros celulares e computadores.
          </div>
        ) : (
          <div className="space-y-4">
            {teamFeedback && (
              <div
                className={`p-3 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
                  teamFeedback.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
                }`}
              >
                {teamFeedback.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{teamFeedback.text}</span>
              </div>
            )}

            {isAdmin && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setTeamFeedback(null);
                  setIsAddingMember(true);
                  try {
                    await addTeamMember({
                      name: inviteName,
                      email: inviteEmail,
                      role: inviteRole,
                    });
                    setTeamFeedback({
                      type: 'ok',
                      text: `Acesso liberado para ${inviteEmail.trim().toLowerCase()}! Basta a pessoa entrar com essa Conta Google para receber tudo sincronizado.`,
                    });
                    setInviteName('');
                    setInviteEmail('');
                    setInviteRole('operador');
                  } catch (err: any) {
                    setTeamFeedback({
                      type: 'err',
                      text: err?.message || 'Não foi possível adicionar este membro.',
                    });
                  } finally {
                    setIsAddingMember(false);
                  }
                }}
                className="bg-[var(--bg-subtle)] border border-[var(--border-hairline)] rounded-2xl p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-cyan-500" />
                    <span>Autorizar Nova Pessoa na Ferramenta</span>
                  </p>
                  <span className="text-[11px] text-[var(--text-muted)]">Login via Conta Google</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    placeholder="Nome (ex: João Vendas)"
                    className={INPUT_CLASS}
                  />
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="E-mail Google da pessoa"
                    className={INPUT_CLASS}
                  />
                  <div className="flex gap-2">
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as TeamRole)}
                      className={`flex-1 ${INPUT_CLASS}`}
                    >
                      <option value="operador">Operador / Vendedor</option>
                      <option value="admin">Administrador</option>
                    </select>
                    <button
                      type="submit"
                      disabled={isAddingMember}
                      className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-full transition-all cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isAddingMember ? 'Salvando...' : 'Autorizar'}
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Lista de membros da equipe */}
            <div className="space-y-2">
              {teamMembers.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] italic px-1">
                  Carregando membros autorizados da equipe...
                </p>
              ) : (
                teamMembers.map((member) => {
                  const isMainAdmin = member.email === BOOTSTRAP_ADMIN_EMAIL;
                  return (
                    <div
                      key={member.email}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-xs text-[var(--text-primary)] truncate">
                            {member.name || member.email}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              member.role === 'admin'
                                ? 'bg-indigo-500/10 text-indigo-400 border-indigo-500/25'
                                : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-hairline)]'
                            }`}
                          >
                            {member.role === 'admin' ? 'Administrador' : 'Operador'}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                              member.active
                                ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25'
                                : 'bg-amber-500/10 text-amber-500 border-amber-500/25'
                            }`}
                          >
                            {member.active ? 'Ativo' : 'Pausado'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                          {member.email}
                          {member.lastLoginAt
                            ? ` • Último acesso: ${new Date(member.lastLoginAt).toLocaleDateString('pt-BR')}`
                            : ' • Aguardando primeiro login'}
                        </p>
                      </div>

                      {isAdmin && !isMainAdmin && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={member.role}
                            onChange={async (e) => {
                              try {
                                await updateTeamMember(member.email, {
                                  role: e.target.value as TeamRole,
                                });
                              } catch (err: any) {
                                setTeamFeedback({
                                  type: 'err',
                                  text: err?.message || 'Erro ao alterar perfil.',
                                });
                              }
                            }}
                            className="bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25"
                          >
                            <option value="operador">Operador</option>
                            <option value="admin">Admin</option>
                          </select>

                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await updateTeamMember(member.email, { active: !member.active });
                              } catch (err: any) {
                                setTeamFeedback({
                                  type: 'err',
                                  text: err?.message || 'Erro ao atualizar status.',
                                });
                              }
                            }}
                            className={`px-3 py-1 rounded-full border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                              member.active
                                ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25 text-amber-500'
                                : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/25 text-emerald-500'
                            }`}
                            title={member.active ? 'Pausar acesso' : 'Reativar acesso'}
                          >
                            {member.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" />
                                <span>Pausar</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Reativar</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              if (
                                confirm(
                                  `Remover o acesso de ${member.email} do espaço compartilhado?`
                                )
                              ) {
                                try {
                                  await removeTeamMember(member.email);
                                } catch (err: any) {
                                  setTeamFeedback({
                                    type: 'err',
                                    text: err?.message || 'Erro ao remover membro.',
                                  });
                                }
                              }
                            }}
                            className="p-1.5 rounded-full border border-rose-500/25 text-rose-500 hover:bg-rose-500/15 transition-colors cursor-pointer"
                            title="Remover membro"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-[var(--border-hairline)]">
              <p className="text-[11px] text-[var(--text-muted)]">
                Se algum colega ainda não tem e-mail Google, basta criar uma conta gratuita com esse e-mail e autorizar acima.
              </p>
              <button
                type="button"
                disabled={isMigratingWorkspace}
                onClick={async () => {
                  setIsMigratingWorkspace(true);
                  setTeamFeedback(null);
                  try {
                    const res = await migrateWorkspaceData(true);
                    setTeamFeedback({
                      type: 'ok',
                      text:
                        res.migratedCount > 0
                          ? `${res.migratedCount} registros antigos da sua conta foram sincronizados para o espaço compartilhado da equipe!`
                          : 'Todos os registros da sua conta já estão sincronizados no espaço compartilhado da equipe.',
                    });
                  } catch (err: any) {
                    setTeamFeedback({
                      type: 'err',
                      text: err?.message || 'Erro ao sincronizar registros com a equipe.',
                    });
                  } finally {
                    setIsMigratingWorkspace(false);
                  }
                }}
                className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-500/40 font-semibold text-xs rounded-full flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <CloudUpload className="w-3.5 h-3.5 text-cyan-500" />
                <span>{isMigratingWorkspace ? 'Migrando...' : 'Migrar Dados Antigos para Equipe'}</span>
              </button>
            </div>
          </div>
        )}
      </motion.div>

      {/* 3B. Sincronização entre Dispositivos & Diagnóstico */}
      <motion.div variants={bentoItemVariants} className={CARD_CLASS}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-cyan-500/10 border border-cyan-500/20 text-cyan-500 rounded-2xl shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">
                Sincronização entre Dispositivos & Diagnóstico
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Compare este aparelho com o servidor Firestore para detectar pedidos presos localmente ou duplicados
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!user || isInspectingCloud}
              onClick={() => void handleRunCloudDiagnostic()}
              className="px-4 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-full flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <Search className={`w-3.5 h-3.5 ${isInspectingCloud ? 'animate-pulse' : ''}`} />
              <span>{isInspectingCloud ? 'Consultando servidor...' : 'Verificar Pedidos Direto da Nuvem'}</span>
            </button>

            <button
              type="button"
              disabled={!user || isResyncingCloud}
              onClick={async () => {
                setIsResyncingCloud(true);
                setSyncDiagnosticMsg('');
                try {
                  const total = await forceCleanCloudResync();
                  setSyncDiagnosticMsg(`Cache local atualizado direto da nuvem: ${total} pedidos ativos sincronizados.`);
                  if (cloudDiagnostic) {
                    await handleRunCloudDiagnostic();
                  }
                } catch (err: any) {
                  setSyncDiagnosticMsg(err?.message || 'Não foi possível ressincronizar com a nuvem.');
                } finally {
                  setIsResyncingCloud(false);
                }
              }}
              className="px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-500/40 font-semibold text-xs rounded-full flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-500 ${isResyncingCloud ? 'animate-spin' : ''}`} />
              <span>{isResyncingCloud ? 'Ressincronizando...' : 'Ressincronizar Cache Local'}</span>
            </button>
          </div>
        </div>

        {/* Local Device Outbox Queue */}
        {pendingSyncCount > 0 ? (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2 text-xs">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-[var(--text-primary)]">
                    {pendingSyncCount} {pendingSyncCount === 1 ? 'alteração pendente' : 'alterações pendentes'} apenas no cache deste aparelho
                  </strong>
                  <span className="text-[11px] text-[var(--text-secondary)]">
                    Esses itens só aparecem neste dispositivo até serem enviados com sucesso ou descartados.
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={!user || isFlushingOutbox}
                onClick={async () => {
                  setIsFlushingOutbox(true);
                  setSyncDiagnosticMsg('');
                  try {
                    const flushed = await flushOutbox();
                    setSyncDiagnosticMsg(
                      flushed > 0
                        ? `${flushed} pendência(s) enviada(s) para a nuvem.`
                        : 'Nenhuma pendência pôde ser enviada. Verifique os erros abaixo ou descarte o item preso.'
                    );
                  } finally {
                    setIsFlushingOutbox(false);
                  }
                }}
                className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-full cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
              >
                {isFlushingOutbox ? 'Enviando...' : 'Tentar Enviar Agora'}
              </button>
            </div>

            <div className="space-y-2">
              {pendingOutboxEntries.map((entry) => {
                const orderData = entry.collectionName === 'pedidos' ? (entry.data as Partial<Order> | undefined) : undefined;
                return (
                  <div
                    key={entry.key}
                    className="p-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold text-[var(--text-primary)] flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-hairline)] text-[10px] font-mono">
                          {entry.collectionName} ({entry.operation})
                        </span>
                        {orderData?.orderNumber && <span>Pedido #{orderData.orderNumber}</span>}
                        {orderData?.clientName && <span className="text-[var(--text-secondary)]">• {orderData.clientName}</span>}
                        {typeof orderData?.totalAmount === 'number' && (
                          <span className="text-emerald-500 font-extrabold num-tabular">
                            • {formatCurrency(orderData.totalAmount)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono truncate">
                        ID: {entry.docId} • Tentativas: {entry.attempts}
                      </div>
                      {entry.lastError && (
                        <div className="text-[11px] text-rose-500 font-semibold">
                          Motivo da falha: {entry.lastError}
                        </div>
                      )}
                    </div>
                    {pendingConfirmAction === `outbox:${entry.key}` ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            discardLocalOutboxItem(entry.key);
                            setPendingConfirmAction(null);
                            setSyncDiagnosticMsg('Item local descartado da fila deste aparelho.');
                          }}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-full cursor-pointer"
                        >
                          Confirmar Descarte
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingConfirmAction(null)}
                          className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border border-[var(--border-hairline)] font-semibold text-xs rounded-full cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingConfirmAction(`outbox:${entry.key}`)}
                        className="px-3.5 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/25 font-bold text-xs rounded-full cursor-pointer shrink-0 transition-colors"
                      >
                        Descartar Local
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-500 flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Nenhuma alteração presa na fila local deste aparelho.</span>
          </div>
        )}

        {syncDiagnosticMsg && (
          <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--text-primary)]">
            {syncDiagnosticMsg}
          </div>
        )}

        {cloudDiagnostic && (
          <div className="space-y-3 pt-3 border-t border-[var(--border-hairline)] text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Na Nuvem (Firestore)</div>
                <div className="text-base font-black text-[var(--text-primary)] num-tabular">{cloudDiagnostic.serverOrders.length}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Visíveis Aqui</div>
                <div className="text-base font-black text-[var(--text-primary)] num-tabular">{orders.length}</div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Duplicados na Nuvem</div>
                <div className="text-base font-black text-amber-500 num-tabular">
                  {cloudDiagnostic.duplicateOrderNumbers.length}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)]">
                <div className="text-[10px] uppercase font-bold text-[var(--text-muted)]">Ocultos Só Aqui</div>
                <div className="text-base font-black text-rose-500 num-tabular">
                  {cloudDiagnostic.hiddenByLocalStorageOnly.length}
                </div>
              </div>
            </div>

            {cloudDiagnostic.duplicateOrderNumbers.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                <div className="font-bold text-[var(--text-primary)]">
                  Pedidos com numeração duplicada no servidor Firestore:
                </div>
                {cloudDiagnostic.duplicateOrderNumbers.map((dup) => (
                  <div key={dup.orderNumber} className="space-y-1.5">
                    <div className="font-bold text-xs text-amber-500">Pedido #{dup.orderNumber} ({dup.orders.length} documentos na nuvem):</div>
                    {dup.orders.map((ord) => (
                      <div
                        key={ord.id}
                        className="p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--text-primary)] num-tabular">
                            {ord.clientName || ord.customerName || 'Cliente'} • {formatCurrency(ord.totalAmount)} • {ord.orderDate}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                            Doc ID: {ord.id} • Atualizado: {ord.updatedAt}
                          </div>
                        </div>
                        {isAdmin && (
                          pendingConfirmAction === `dup:${ord.id}` ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isRunningCloudAction}
                                onClick={async () => {
                                  setIsRunningCloudAction(true);
                                  setSyncDiagnosticMsg('');
                                  try {
                                    await deleteSpecificCloudOrderDoc(ord.id);
                                    setPendingConfirmAction(null);
                                    await handleRunCloudDiagnostic();
                                    setSyncDiagnosticMsg(`Documento duplicado ${ord.id} excluído da nuvem com sucesso.`);
                                  } catch (err: any) {
                                    setSyncDiagnosticMsg(err?.message || 'Erro ao excluir documento duplicado da nuvem.');
                                  } finally {
                                    setIsRunningCloudAction(false);
                                  }
                                }}
                                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] rounded-full cursor-pointer disabled:opacity-50"
                              >
                                {isRunningCloudAction ? 'Excluindo...' : 'Confirmar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingConfirmAction(null)}
                                className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border border-[var(--border-hairline)] font-semibold text-[11px] rounded-full cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingConfirmAction(`dup:${ord.id}`)}
                              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] rounded-full cursor-pointer shrink-0"
                            >
                              Excluir Este Duplicado
                            </button>
                          )
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}

            {cloudDiagnostic.hiddenByLocalStorageOnly.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 space-y-2">
                <div className="font-bold text-[var(--text-primary)]">
                  Pedidos que existem na nuvem, mas estavam ocultos apenas no cache deste navegador:
                </div>
                {cloudDiagnostic.hiddenByLocalStorageOnly.map((ord) => (
                  <div
                    key={ord.id}
                    className="p-2.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--text-primary)] num-tabular">
                        #{ord.orderNumber} • {ord.clientName || ord.customerName} • {formatCurrency(ord.totalAmount)} • {ord.orderDate}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">Doc ID: {ord.id}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await unhideLocalDeletedOrderKey(ord.id);
                          if (ord.orderNumber) {
                            await unhideLocalDeletedOrderKey(ord.orderNumber);
                          }
                          await handleRunCloudDiagnostic();
                        }}
                        className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] font-bold text-[11px] rounded-full cursor-pointer"
                      >
                        Mostrar Aqui Novamente
                      </button>
                      {isAdmin && (
                        pendingConfirmAction === `hidden:${ord.id}` ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={isRunningCloudAction}
                              onClick={async () => {
                                setIsRunningCloudAction(true);
                                setSyncDiagnosticMsg('');
                                try {
                                  await deleteSpecificCloudOrderDoc(ord.id);
                                  setPendingConfirmAction(null);
                                  await handleRunCloudDiagnostic();
                                  setSyncDiagnosticMsg(`Pedido #${ord.orderNumber} excluído da nuvem para todos os aparelhos.`);
                                } catch (err: any) {
                                  setSyncDiagnosticMsg(err?.message || 'Erro ao excluir pedido da nuvem.');
                                } finally {
                                  setIsRunningCloudAction(false);
                                }
                              }}
                              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] rounded-full cursor-pointer disabled:opacity-50"
                            >
                              {isRunningCloudAction ? 'Excluindo...' : 'Confirmar'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingConfirmAction(null)}
                              className="px-3 py-1.5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border border-[var(--border-hairline)] font-semibold text-[11px] rounded-full cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingConfirmAction(`hidden:${ord.id}`)}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] rounded-full cursor-pointer"
                          >
                            Excluir da Nuvem Também
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-bold text-[var(--text-secondary)]">
                  Consultar documentos reais no servidor (ex: 1058 ou Kelma):
                </span>
                <input
                  type="text"
                  placeholder="Filtrar nº, cliente ou valor..."
                  value={cloudSearchFilter}
                  onChange={(e) => setCloudSearchFilter(e.target.value)}
                  className="bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-full px-3.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 sm:w-64 transition-colors"
                />
              </div>

              {cloudSearchFilter.trim() && (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {cloudDiagnostic.serverOrders
                    .filter((o) => {
                      const q = cloudSearchFilter.trim().toLowerCase();
                      return (
                        String(o.orderNumber || '').toLowerCase().includes(q) ||
                        String(o.clientName || o.customerName || '').toLowerCase().includes(q) ||
                        String(o.totalAmount || '').includes(q)
                      );
                    })
                    .slice(0, 20)
                    .map((ord) => (
                      <div
                        key={ord.id}
                        className="p-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--text-primary)] num-tabular">
                            #{ord.orderNumber} • {ord.clientShortName || ord.clientName || 'Cliente'} • {formatCurrency(ord.totalAmount)} ({ord.orderDate})
                          </div>
                          <div className="text-[10px] font-mono text-[var(--text-muted)] truncate">
                            Doc ID: {ord.id} • Status: {ord.orderStatus}
                          </div>
                        </div>
                        {isAdmin && (
                          pendingConfirmAction === `cloud:${ord.id}` ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isRunningCloudAction}
                                onClick={async () => {
                                  setIsRunningCloudAction(true);
                                  setSyncDiagnosticMsg('');
                                  try {
                                    await deleteSpecificCloudOrderDoc(ord.id);
                                    setPendingConfirmAction(null);
                                    await handleRunCloudDiagnostic();
                                    setSyncDiagnosticMsg(`Documento ${ord.id} (#${ord.orderNumber}) excluído diretamente da nuvem.`);
                                  } catch (err: any) {
                                    setSyncDiagnosticMsg(err?.message || 'Erro ao excluir documento da nuvem.');
                                  } finally {
                                    setIsRunningCloudAction(false);
                                  }
                                }}
                                className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px] rounded-full cursor-pointer disabled:opacity-50"
                              >
                                {isRunningCloudAction ? 'Excluindo...' : 'Confirmar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingConfirmAction(null)}
                                className="px-2.5 py-1 bg-[var(--bg-card)] hover:bg-[var(--bg-card-hover)] text-[var(--text-secondary)] border border-[var(--border-hairline)] font-semibold text-[11px] rounded-full cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setPendingConfirmAction(`cloud:${ord.id}`)}
                              className="px-3 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/25 font-bold text-[11px] rounded-full cursor-pointer shrink-0 transition-colors"
                            >
                              Excluir da Nuvem
                            </button>
                          )
                        )}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </motion.div>

      {/* 4. Gestão de Dados & Demonstração */}
      <motion.div variants={bentoItemVariants} className={CARD_CLASS}>
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--border-hairline)]">
          <div className="p-2.5 bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-cyan-500 rounded-2xl shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
            <div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">
                Gerenciamento de Dados
              </h3>
              <p className="text-xs text-[var(--text-muted)] num-tabular">
                {orders.length} pedidos ({historyScope === 'all' ? 'histórico completo' : 'últimos 90 dias'}), {customers.length} clientes e {products.length} produtos carregados
              </p>
            </div>
            {historyScope !== 'all' ? (
              <button
                type="button"
                disabled={isLoadingFullHistory}
                onClick={() => void loadFullHistory()}
                className="w-full sm:w-auto px-4 py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-500/40 font-semibold text-xs rounded-full flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              >
                <History className={`w-4 h-4 text-cyan-500 shrink-0 ${isLoadingFullHistory ? 'animate-spin' : ''}`} />
                <span>
                  {isLoadingFullHistory ? 'Carregando histórico...' : 'Carregar Histórico Completo'}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500 shrink-0">
                <CheckCircle2 className="w-4 h-4" />
                Histórico completo ativo
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 pt-1">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <button
              type="button"
              disabled={isSyncingEtapa08}
              onClick={async () => {
                setIsSyncingEtapa08(true);
                setSyncEtapa08Status('');
                try {
                  const res = await syncWhatsAppReconciliationData();
                  setSyncEtapa08Status(
                    `${res.updatedOrders} pedidos conciliados, R$ ${res.liberatedCommissionAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} em comissões liberadas (${res.cleanedLegacyMovements} liquidações removidas de Despesas)${res.syncedToFirebase ? ' no Firebase Firestore.' : ' localmente.'}`
                  );
                } finally {
                  setIsSyncingEtapa08(false);
                }
              }}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-full flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 shrink-0 ${isSyncingEtapa08 ? 'animate-spin' : ''}`} />
              <span>{isSyncingEtapa08 ? 'Sincronizando...' : 'Sincronizar Baixas & Comprovantes (Firebase)'}</span>
            </button>

            <button
              type="button"
              onClick={loadSampleDemoData}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-500/40 font-semibold text-xs rounded-full flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-cyan-500 shrink-0" />
              <span>Carregar Dados de Exemplo / Demonstração</span>
            </button>
          </div>

          {syncEtapa08Status && (
            <div className="w-full p-3 bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-semibold rounded-2xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{syncEtapa08Status}</span>
            </div>
          )}

          {isAdmin && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleExportBackupJson}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-cyan-500/40 font-semibold text-xs rounded-full flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 text-cyan-500 shrink-0" />
                <span>Exportar Backup Completo (.json)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (confirm('Atenção: deseja realmente limpar todos os pedidos, clientes e produtos cadastrados?')) {
                    clearAllDemoData();
                  }
                }}
                className="w-full sm:w-auto px-4 py-2.5 sm:py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 border border-rose-500/25 font-semibold text-xs rounded-full flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Limpar Todos os Dados</span>
              </button>
            </div>
          )}

          {backupExportStatus && (
            <div className="w-full p-3 bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-semibold rounded-2xl flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{backupExportStatus}</span>
            </div>
          )}
        </div>
      </motion.div>

      {/* 5. Informações do Sistema */}
      <motion.div variants={bentoItemVariants} className={`${CARD_CLASS} text-xs text-[var(--text-secondary)] space-y-2`}>
        <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
          <Info className="w-4 h-4 text-cyan-500" />
          <span>Meu Controle de Vendas — Sistema de Representação Comercial</span>
        </div>
        <p className="leading-relaxed">
          Ambiente integrado para controle de pedidos externos, carteira de clientes, catálogo por fornecedor, conferência financeira, leitura de comprovantes e relatórios gerenciais com exportação em Excel e PDF.
        </p>
      </motion.div>
    </motion.div>
  );
};
