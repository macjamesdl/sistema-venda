/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { SHARED_VITRINE_ID } from './lib/workspace';
import { ThemeProvider } from './context/ThemeContext';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstErr) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        return await importer();
      } catch (secondErr) {
        if (typeof window !== 'undefined') {
          const reloadKey = 'mcv_chunk_retry_once';
          const alreadyRetried = window.sessionStorage.getItem(reloadKey);
          if (!alreadyRetried) {
            window.sessionStorage.setItem(reloadKey, '1');
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
          window.sessionStorage.removeItem(reloadKey);
        }
        throw secondErr ?? firstErr;
      }
    }
  });
}

const StandaloneStorefront = lazyWithRetry(() =>
  import('./pages/StorefrontView').then((m) => ({ default: m.StorefrontView }))
);

const AuthenticatedAppShell = lazyWithRetry(() =>
  import('./components/layout/AuthenticatedAppShell').then((m) => ({
    default: m.AuthenticatedAppShell,
  }))
);

function resolveStandaloneStoreIdFromLocation(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const loja = params.get('loja')?.trim();
    if (loja) {
      return loja === '1' || loja === 'true' ? SHARED_VITRINE_ID : loja;
    }
    if (window.location.hash === '#loja') {
      return SHARED_VITRINE_ID;
    }
  } catch {
    // ignore URL parsing errors
  }
  return null;
}

const FullScreenLoader: React.FC<{ label: string }> = ({ label }) => (
  <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-4 transition-colors duration-300">
    <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] px-8 py-7 max-w-xs w-full text-center space-y-3">
      <Loader2 className="w-7 h-7 text-cyan-400 animate-spin mx-auto" />
      <p className="text-xs font-bold text-[var(--text-secondary)]">{label}</p>
    </div>
  </div>
);

export default function App() {
  const [standaloneStoreId, setStandaloneStoreId] = useState<string | null>(() =>
    resolveStandaloneStoreIdFromLocation()
  );

  useEffect(() => {
    const syncFromUrl = () => {
      setStandaloneStoreId(resolveStandaloneStoreIdFromLocation());
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, []);

  // Modo estritamente isolado para o link do cliente (?loja=...):
  // carrega somente o chunk leve da vitrine, sem baixar painel, SalesContext ou PDF/Excel.
  if (standaloneStoreId) {
    return (
      <ThemeProvider>
        <Suspense fallback={<FullScreenLoader label="Carregando catálogo..." />}>
          <StandaloneStorefront
            isStandaloneClientMode
            publicStoreId={standaloneStoreId}
          />
        </Suspense>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <Suspense fallback={<FullScreenLoader label="Carregando sistema..." />}>
        <AuthenticatedAppShell />
      </Suspense>
    </ThemeProvider>
  );
}
