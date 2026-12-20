import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Loader2, LogIn, LogOut, ShieldAlert, Store, Lock } from 'lucide-react';
import { AuthProvider, useAuth } from '../../context/AuthContext';
import { SalesProvider } from '../../context/SalesContext';
import { AppLayout } from './AppLayout';
import { testFirestoreConnection } from '../../lib/firebase';
import { BOOTSTRAP_ADMIN_EMAIL, SHARED_VITRINE_ID } from '../../lib/workspace';
import { EASE_OUT_EXPO } from '../../lib/motion';

const AuthenticatedWorkspaceGate: React.FC = () => {
  const { user, loading, accessStatus, signInWithGoogle, signOutUser } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const publicStorefrontUrl = `/?loja=${encodeURIComponent(SHARED_VITRINE_ID)}`;

  const handleTeamSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError('Não foi possível concluir o login com o Google. Tente novamente.');
      }
    } finally {
      setSigningIn(false);
    }
  };

  if (loading || (user && accessStatus === 'loading')) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 transition-colors duration-300">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
          className="bg-[var(--bg-card)] rounded-[24px] border border-[var(--border-hairline)] p-8 max-w-sm w-full text-center space-y-3 shadow-xl"
        >
          <Loader2 className="w-8 h-8 text-cyan-500 animate-spin mx-auto" />
          <h2 className="text-base font-black text-[var(--text-primary)]">
            Verificando acesso da equipe...
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            {user?.email ? (
              <>
                Validando permissões da conta{' '}
                <span className="font-semibold text-[var(--text-primary)]">{user.email}</span> no espaço compartilhado.
              </>
            ) : (
              'Verificando sua sessão de acesso ao painel administrativo.'
            )}
          </p>
        </motion.div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 transition-colors duration-300">
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
          className="bg-[var(--bg-card)] rounded-[24px] border border-[var(--border-hairline)] p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-3.5">
            <div
              className="w-12 h-12 rounded-2xl border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0 shadow-sm"
              style={{ background: 'var(--bg-anchor)' }}
            >
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-black text-[var(--text-primary)] tracking-tight">
                Painel Interno da Equipe
              </h1>
              <p className="text-xs text-[var(--text-muted)]">
                Meu Controle de Vendas · Acesso restrito
              </p>
            </div>
          </div>

          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            As informações de pedidos, clientes, financeiro e estoque são exclusivas para membros autorizados da equipe.
            Faça login com sua Conta Google autorizada para continuar.
          </p>

          {authError && (
            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-2.5 text-xs font-semibold text-rose-500">
              {authError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleTeamSignIn}
              disabled={signingIn}
              className="w-full py-3 px-5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-60 text-white font-bold text-xs sm:text-sm rounded-full flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
            >
              {signingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <LogIn className="w-4 h-4" />
              )}
              <span>{signingIn ? 'Entrando...' : 'Entrar com Conta Google (Equipe)'}</span>
            </button>

            <a
              href={publicStorefrontUrl}
              className="w-full py-2.5 px-5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold text-xs rounded-full flex items-center justify-center gap-2 transition-colors border border-[var(--border-hairline)] hover:border-cyan-500/40"
            >
              <Store className="w-4 h-4 text-cyan-500" />
              <span>Sou Cliente · Ir para o Site de Vendas</span>
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  if (accessStatus !== 'authorized') {
    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 transition-colors duration-300">
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
          className="bg-[var(--bg-card)] rounded-[24px] border border-[var(--border-hairline)] p-6 sm:p-8 max-w-md w-full space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black text-[var(--text-primary)] tracking-tight">
                Acesso Restrito à Equipe
              </h2>
              <p className="text-xs text-[var(--text-muted)]">Conta conectada ainda não autorizada</p>
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-2 text-xs text-[var(--text-secondary)]">
            <p>
              Você entrou com o e-mail:{' '}
              <span className="font-bold text-[var(--text-primary)] break-all">{user.email || 'Sem e-mail'}</span>
            </p>
            <p className="leading-relaxed">
              Para visualizar e editar os dados sincronizados da empresa, peça ao administrador (
              <span className="font-semibold text-[var(--text-primary)]">{BOOTSTRAP_ADMIN_EMAIL}</span>) para adicionar seu e-mail Google em{' '}
              <span className="font-semibold text-[var(--text-primary)]">Configurações &gt; Equipe &amp; Acesso Compartilhado</span>.
            </p>
          </div>

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="w-full py-2.5 px-5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs rounded-full flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Sair / Entrar com outra Conta Google</span>
            </button>

            <a
              href={publicStorefrontUrl}
              className="w-full py-2.5 px-5 bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] font-bold text-xs rounded-full flex items-center justify-center gap-2 transition-colors border border-[var(--border-hairline)] hover:border-cyan-500/40"
            >
              <Store className="w-4 h-4 text-cyan-500" />
              <span>Ir para o Site de Vendas (Catálogo do Cliente)</span>
            </a>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <SalesProvider>
      <AppLayout />
    </SalesProvider>
  );
};

export const AuthenticatedAppShell: React.FC = () => {
  useEffect(() => {
    testFirestoreConnection().then((connected) => {
      if (connected) {
        console.log('Firestore connection verified successfully.');
      }
    });
  }, []);

  return (
    <AuthProvider>
      <AuthenticatedWorkspaceGate />
    </AuthProvider>
  );
};
