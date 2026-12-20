import React, { useMemo, useState } from 'react';
import {
  PieChart,
  Users,
  Building2,
  Info,
  SlidersHorizontal,
  RotateCcw,
  Check,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';

export interface CashSplitShareConfig {
  id: string;
  name: string;
  sublabel: string;
  percent: number;
  isCompany?: boolean;
}

const STORAGE_KEY = 'mcv_cash_split_config_v1';

const DEFAULT_SHARES: CashSplitShareConfig[] = [
  { id: 'socio1', name: 'Sócio 1', sublabel: 'Cota de distribuição', percent: 25 },
  { id: 'socio2', name: 'Sócio 2', sublabel: 'Cota de distribuição', percent: 25 },
  { id: 'socio3', name: 'Sócio 3', sublabel: 'Cota de distribuição', percent: 25 },
  {
    id: 'caixa',
    name: 'Caixa da Empresa',
    sublabel: 'Cobertura de Custos e Reserva',
    percent: 25,
    isCompany: true,
  },
];

function loadSavedShares(): CashSplitShareConfig[] {
  if (typeof window === 'undefined') return DEFAULT_SHARES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SHARES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length !== 4) return DEFAULT_SHARES;
    const normalized = parsed.map((item, idx) => {
      const fallback = DEFAULT_SHARES[idx];
      const pct = Number(item?.percent);
      return {
        id: String(item?.id || fallback.id),
        name: String(item?.name || fallback.name).trim() || fallback.name,
        sublabel: String(item?.sublabel || fallback.sublabel).trim() || fallback.sublabel,
        percent: Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : fallback.percent,
        isCompany: Boolean(item?.isCompany ?? fallback.isCompany),
      };
    });
    const sum = normalized.reduce((acc, s) => acc + s.percent, 0);
    if (Math.abs(sum - 100) > 0.05) return DEFAULT_SHARES;
    return normalized;
  } catch {
    return DEFAULT_SHARES;
  }
}

function calculateCustomCashSplit(netResult: number, shares: CashSplitShareConfig[]) {
  const safeBase = Number.isFinite(netResult) ? Number(netResult.toFixed(2)) : 0;
  if (safeBase <= 0) {
    return {
      baseNetResult: safeBase,
      isPositive: false,
      values: shares.map(() => 0),
    };
  }

  const totalCents = Math.round(safeBase * 100);
  const centsArr = shares.map((s) => Math.floor((totalCents * s.percent) / 100));
  const allocated = centsArr.reduce((acc, c) => acc + c, 0);
  const remainder = totalCents - allocated;

  const targetIdx = shares.length - 1;
  centsArr[targetIdx] = Math.max(0, centsArr[targetIdx] + remainder);

  return {
    baseNetResult: safeBase,
    isPositive: true,
    values: centsArr.map((c) => Number((c / 100).toFixed(2))),
  };
}

interface CashSplitCardProps {
  netResult: number;
  contextLabel?: string;
  sectionBadge?: string;
  title?: string;
  defaultCollapsed?: boolean;
}

export const CashSplitCard: React.FC<CashSplitCardProps> = ({
  netResult,
  contextLabel = 'Rateio configurável em 4 partes sobre o Resultado Líquido (Comissões Recebidas - Despesas)',
  sectionBadge,
  title = 'Divisão de Resultado e Caixa (Rateio 4 Partes)',
  defaultCollapsed = false,
}) => {
  const [shares, setShares] = useState<CashSplitShareConfig[]>(() => loadSavedShares());
  const [isExpanded, setIsExpanded] = useState(!defaultCollapsed);
  const [isEditing, setIsEditing] = useState(false);
  const [draftShares, setDraftShares] = useState<CashSplitShareConfig[]>(shares);
  const [configError, setConfigError] = useState('');

  const split = useMemo(() => calculateCustomCashSplit(netResult, shares), [netResult, shares]);

  const draftSum = useMemo(
    () => Number(draftShares.reduce((acc, s) => acc + (Number(s.percent) || 0), 0).toFixed(2)),
    [draftShares]
  );

  const openEditor = () => {
    setIsExpanded(true);
    setDraftShares(shares.map((s) => ({ ...s })));
    setConfigError('');
    setIsEditing(true);
  };

  const handleSaveConfig = () => {
    if (Math.abs(draftSum - 100) > 0.01) {
      setConfigError(`A soma dos percentuais deve ser exatamente 100% (atual: ${draftSum}%).`);
      return;
    }
    const sanitized = draftShares.map((item, idx) => ({
      ...item,
      name: item.name.trim() || DEFAULT_SHARES[idx].name,
      percent: Number((Number(item.percent) || 0).toFixed(2)),
    }));
    setShares(sanitized);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage quota error
    }
    setIsEditing(false);
    setConfigError('');
  };

  const handleResetDefault = () => {
    const fresh = DEFAULT_SHARES.map((s) => ({ ...s }));
    setDraftShares(fresh);
    setShares(fresh);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setConfigError('');
    setIsEditing(false);
  };

  if (defaultCollapsed && !isExpanded) {
    return (
      <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] px-4 py-3.5 print-avoid-break transition-colors duration-300">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 text-left min-w-0 cursor-pointer group"
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)] shrink-0">
              <PieChart className="w-3.5 h-3.5 text-cyan-500" />
              <span>Rateio (4 partes)</span>
            </span>
            <span className="text-[var(--border-strong)] hidden sm:inline">|</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-secondary)] num-tabular">
              {shares.map((share, idx) => (
                <span key={share.id} className="whitespace-nowrap">
                  <span className="text-[var(--text-muted)]">{share.name}:</span>{' '}
                  <strong className={split.isPositive ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}>
                    {formatCurrency(split.values[idx] || 0)}
                  </strong>
                </span>
              ))}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-500 hover:text-cyan-400 shrink-0 cursor-pointer self-end sm:self-center"
          >
            <span>Expandir</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 space-y-4 print-avoid-break transition-colors duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-hairline)]">
        <div className="flex items-center gap-2.5">
          {sectionBadge ? (
            <span
              style={{ background: 'var(--bg-anchor)' }}
              className="w-7 h-7 rounded-xl text-cyan-300 border border-cyan-400/25 font-bold text-xs flex items-center justify-center shrink-0"
            >
              {sectionBadge}
            </span>
          ) : (
            <div className="w-8 h-8 rounded-xl bg-cyan-500/12 border border-cyan-500/20 text-cyan-500 flex items-center justify-center shrink-0">
              <PieChart className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="font-bold text-xs sm:text-sm text-[var(--text-primary)]">
              {title}
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)] leading-snug">{contextLabel}</p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <div className="text-left sm:text-right">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] block">
              Base de Rateio
            </span>
            <span
              className={`text-sm sm:text-base font-bold num-tabular ${
                split.isPositive ? 'text-emerald-500' : 'text-rose-500'
              }`}
            >
              {formatCurrency(split.baseNetResult)}
            </span>
          </div>
          {!isEditing && (
            <button
              type="button"
              onClick={openEditor}
              title="Personalizar nomes e percentuais do rateio"
              className="print:hidden px-3 py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] hover:border-cyan-400/40 text-[var(--text-primary)] text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-500" />
              <span>Configurar</span>
            </button>
          )}
          {defaultCollapsed && (
            <button
              type="button"
              onClick={() => {
                setIsEditing(false);
                setIsExpanded(false);
              }}
              title="Recolher rateio"
              className="print:hidden p-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] text-[var(--text-secondary)] cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Rateio Configurator */}
      {isEditing && (
        <div className="print:hidden p-3.5 sm:p-4 rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text-primary)]">
              Personalizar Nomes e Percentuais do Rateio
            </span>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full num-tabular border ${
                Math.abs(draftSum - 100) <= 0.01
                  ? 'bg-cyan-500/12 text-cyan-500 border-cyan-500/25'
                  : 'bg-rose-500/12 text-rose-500 border-rose-500/25'
              }`}
            >
              Total: {draftSum}% {Math.abs(draftSum - 100) <= 0.01 ? '✓' : '(precisa ser 100%)'}
            </span>
          </div>

          {configError && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs font-medium">
              {configError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {draftShares.map((share, idx) => (
              <div key={share.id} className="bg-[var(--bg-card)] p-2.5 rounded-xl border border-[var(--border-hairline)] space-y-2">
                <input
                  type="text"
                  value={share.name}
                  onChange={(e) => {
                    const next = [...draftShares];
                    next[idx] = { ...next[idx], name: e.target.value };
                    setDraftShares(next);
                  }}
                  placeholder={DEFAULT_SHARES[idx].name}
                  className="bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none"
                />
                <div className="relative">
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="0"
                    max="100"
                    value={share.percent}
                    onChange={(e) => {
                      const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                      const next = [...draftShares];
                      next[idx] = { ...next[idx], percent: Number.isFinite(val) ? val : 0 };
                      setDraftShares(next);
                      setConfigError('');
                    }}
                    className="bento-input w-full bg-[var(--bg-input)] border border-[var(--border-hairline)] rounded-lg pl-2.5 pr-7 py-1.5 text-xs font-bold text-[var(--text-primary)] focus:ring-2 focus:ring-cyan-500/30 focus:border-cyan-500 outline-none num-tabular"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--text-muted)]">
                    %
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleResetDefault}
              className="px-3 py-1.5 rounded-full text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restaurar Padrão (25% × 4)</span>
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setConfigError('');
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-hairline)] flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
              <button
                type="button"
                onClick={handleSaveConfig}
                className="px-4 py-1.5 rounded-full text-xs font-semibold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white flex items-center gap-1.5 shadow-md shadow-cyan-500/20 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Salvar Rateio</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {!split.isPositive && (
        <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-500 flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {split.baseNetResult < 0
              ? `Resultado líquido negativo no período (${formatCurrency(split.baseNetResult)}). Nenhuma cota positiva disponível para rateio até que os recebimentos superem as despesas.`
              : 'Resultado líquido zerado no período (R$ 0,00). O rateio será calculado automaticamente conforme entradas de comissão líquidas.'}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
        {shares.map((share, idx) => {
          const isCompany = Boolean(share.isCompany);
          const Icon = isCompany ? Building2 : Users;

          return (
            <div
              key={share.id}
              style={isCompany ? { background: 'var(--bg-anchor)' } : undefined}
              className={`p-3.5 sm:p-4 rounded-2xl border min-w-0 transition-colors duration-300 ${
                isCompany
                  ? 'border-cyan-400/25 text-white'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 sm:gap-2 mb-1.5">
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold leading-tight truncate ${
                    isCompany ? 'text-cyan-300' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {share.name} ({share.percent}%)
                </span>
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    isCompany
                      ? 'bg-cyan-400/15 text-cyan-300 border border-cyan-400/25'
                      : 'bg-cyan-500/12 text-cyan-500 border border-cyan-500/20'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
              </div>
              <div
                className={`text-base sm:text-xl font-bold num-tabular truncate ${
                  split.isPositive
                    ? isCompany
                      ? 'text-white'
                      : 'text-[var(--text-primary)]'
                    : isCompany
                    ? 'text-slate-400'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {formatCurrency(split.values[idx] || 0)}
              </div>
              <span
                className={`text-[10px] font-medium block mt-1 leading-tight ${
                  isCompany ? 'text-slate-300/80' : 'text-[var(--text-muted)]'
                }`}
              >
                {share.sublabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
