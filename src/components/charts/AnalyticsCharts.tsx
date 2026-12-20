import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { BarChart3, PieChart as PieChartIcon } from 'lucide-react';
import { formatCurrency } from '../../lib/formatters';
import {
  CashflowSeries,
  DonutBreakdownData,
  SalesTimelineSeries,
} from '../../lib/analyticsCharts';
import { PILL_SPRING } from '../../lib/motion';

function formatCompactCurrency(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}R$ ${(abs / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}R$ ${(k >= 10 ? k.toFixed(0) : k.toFixed(1)).replace('.', ',')}k`;
  }
  return `${sign}R$ ${Math.round(abs)}`;
}

function niceAxisCeiling(maxValue: number): number {
  if (maxValue <= 0) return 100;
  const magnitude = Math.pow(10, Math.floor(Math.log10(maxValue)));
  const normalized = maxValue / magnitude;
  if (normalized <= 1.2) return 1.2 * magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 2.5) return 2.5 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

/**
 * Fintech palette mapping for client payment statuses in DonutBreakdownChart:
 * Pago (ciano), Parcial (azul royal), Aguardando (ardósia), Atraso (ardósia suave / alerta discreto).
 */
const FINTECH_PAYMENT_COLORS: Record<string, string> = {
  pago: '#06B6D4',
  parcial: '#2563EB',
  aguardando: '#64748B',
  atraso: '#94A3B8',
};

interface SalesEvolutionChartProps {
  series: SalesTimelineSeries;
  periodLabel: string;
}

export const SalesEvolutionChart: React.FC<SalesEvolutionChartProps> = ({
  series,
  periodLabel,
}) => {
  const [mode, setMode] = useState<'both' | 'sales' | 'margin'>('both');
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const activeIndex = useMemo(
    () => series.points.findIndex((p) => p.key === activeKey),
    [series.points, activeKey]
  );

  const activePoint = activeIndex >= 0 ? series.points[activeIndex] : null;

  const peakKey = useMemo(() => {
    if (series.points.length === 0) return null;
    let best = series.points[0];
    const scoreOf = (p: (typeof series.points)[number]) =>
      mode === 'margin' ? p.margin : p.sales;
    for (const pt of series.points) {
      if (scoreOf(pt) > scoreOf(best)) {
        best = pt;
      }
    }
    return scoreOf(best) > 0 ? best.key : null;
  }, [series.points, mode]);

  const rawMax = series.points.reduce((acc, p) => {
    if (mode === 'sales') return Math.max(acc, p.sales);
    if (mode === 'margin') return Math.max(acc, p.margin);
    return Math.max(acc, p.sales, p.margin);
  }, 0);

  const ceiling = niceAxisCeiling(rawMax);
  const yTicks = [ceiling, ceiling * 0.66, ceiling * 0.33, 0];

  const chartHeight = 204;
  const chartTop = 16;
  const chartBottom = 30;
  const plotHeight = chartHeight - chartTop - chartBottom;
  const viewWidth = Math.max(440, series.points.length * 68);
  const leftPad = 58;
  const rightPad = 14;
  const plotWidth = viewWidth - leftPad - rightPad;
  const slotWidth = series.points.length > 0 ? plotWidth / series.points.length : plotWidth;

  const tooltipLeftPercent = useMemo(() => {
    if (activeIndex < 0 || series.points.length === 0) return 50;
    const centerX = leftPad + activeIndex * slotWidth + slotWidth / 2;
    const rawPct = (centerX / viewWidth) * 100;
    return Math.max(16, Math.min(84, rawPct));
  }, [activeIndex, series.points.length, slotWidth, viewWidth]);

  return (
    <div className="h-full rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex flex-col justify-between transition-colors duration-300">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight">
              Evolução de Vendas e Margem
            </h3>
            <span className="text-[11px] font-medium text-[var(--text-secondary)]">
              · {series.granularity === 'day' ? 'Por dia' : 'Por mês'}
            </span>
          </div>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
            {periodLabel} · Passe o mouse ou toque em uma coluna para detalhar
          </p>
        </div>

        {/* Clean segmented pill toggle */}
        <div className="inline-flex items-center bg-[var(--bg-subtle)] p-1 rounded-full border border-[var(--border-hairline)] self-start shrink-0">
          {(
            [
              { id: 'both', label: 'Ambos' },
              { id: 'sales', label: 'Vendas' },
              { id: 'margin', label: 'Margem' },
            ] as const
          ).map((item) => {
            const isSelected = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-plain="true"
                onClick={() => setMode(item.id)}
                className={`relative px-3 py-1 rounded-full text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'text-cyan-400'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="salesChartModePill"
                    transition={PILL_SPRING}
                    className="absolute inset-0 rounded-full bg-cyan-500/15 border border-cyan-400/25 pointer-events-none"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Chart Canvas with Dark Glassmorphism Tooltip */}
      {series.points.length === 0 ? (
        <div className="py-12 text-center space-y-2 border border-dashed border-[var(--border-hairline)] rounded-2xl bg-[var(--bg-subtle)]">
          <BarChart3 className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Sem vendas ativas no período selecionado
          </p>
          <p className="text-[11px] text-[var(--text-secondary)]">
            O gráfico de evolução aparecerá assim que houver pedidos ativos.
          </p>
        </div>
      ) : (
        <div className="relative w-full">
          {/* Dark Glassmorphism Tooltip */}
          {activePoint && (
            <div
              style={{ left: `${tooltipLeftPercent}%` }}
              className="pointer-events-none absolute -top-1 z-20 -translate-x-1/2 rounded-2xl bg-[#0B192C]/92 backdrop-blur-md border border-cyan-400/25 px-3.5 py-2.5 text-slate-50 shadow-[0_14px_32px_-8px_rgba(2,6,23,0.65)] min-w-[185px] transition-all duration-150"
            >
              <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-white/10">
                <span className="text-[11px] font-bold text-white whitespace-nowrap">
                  {activePoint.fullLabel}
                </span>
                <span className="text-[10px] font-semibold text-cyan-300 num-tabular whitespace-nowrap">
                  {activePoint.ordersCount}{' '}
                  {activePoint.ordersCount === 1 ? 'pedido' : 'pedidos'}
                </span>
              </div>
              <div className="space-y-1 text-[11px] num-tabular">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    Vendas
                  </span>
                  <strong className="font-bold text-white">
                    {formatCurrency(activePoint.sales)}
                  </strong>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-blue-400" />
                    Margem
                  </span>
                  <strong className="font-bold text-cyan-300">
                    {formatCurrency(activePoint.margin)}
                  </strong>
                </div>
              </div>
            </div>
          )}

          <div className="w-full overflow-x-auto no-scrollbar">
            <svg
              viewBox={`0 0 ${viewWidth} ${chartHeight}`}
              className="w-full h-[204px] sm:h-[220px] select-none"
              role="img"
              aria-label="Gráfico de evolução de vendas e margem"
              onMouseLeave={() => setActiveKey(null)}
            >
              <defs>
                <linearGradient id="salesCyanPeakGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22D3EE" />
                  <stop offset="100%" stopColor="#0284C7" />
                </linearGradient>
                <linearGradient id="marginBluePeakGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#60A5FA" />
                  <stop offset="100%" stopColor="#2563EB" />
                </linearGradient>
              </defs>

              {/* Horizontal grid lines + Y-axis labels */}
              {yTicks.map((tick, idx) => {
                const ratio = ceiling > 0 ? tick / ceiling : 0;
                const y = chartTop + plotHeight * (1 - ratio);
                return (
                  <g key={idx}>
                    <line
                      x1={leftPad}
                      x2={viewWidth - rightPad}
                      y1={y}
                      y2={y}
                      stroke={idx === yTicks.length - 1 ? 'var(--chart-axis)' : 'var(--chart-grid)'}
                      strokeWidth={1}
                    />
                    <text
                      x={leftPad - 8}
                      y={y + 3.5}
                      textAnchor="end"
                      fontSize={10}
                      fill="var(--text-secondary)"
                      className="num-tabular font-medium"
                    >
                      {formatCompactCurrency(tick)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {series.points.map((pt, idx) => {
                const slotX = leftPad + idx * slotWidth;
                const centerX = slotX + slotWidth / 2;
                const isSelected = activeKey === pt.key;
                const isHighlighted = isSelected || (activeKey === null && pt.key === peakKey);
                const isDimmed = activeKey !== null && !isSelected;

                const maxBarWidth =
                  mode === 'both'
                    ? Math.min(22, slotWidth * 0.34)
                    : Math.min(34, slotWidth * 0.52);
                const gap = 5;

                const salesH =
                  ceiling > 0
                    ? Math.max(pt.sales > 0 ? 6 : 0, (pt.sales / ceiling) * plotHeight)
                    : 0;
                const marginH =
                  ceiling > 0
                    ? Math.max(pt.margin > 0 ? 6 : 0, (pt.margin / ceiling) * plotHeight)
                    : 0;

                const baseY = chartTop + plotHeight;

                return (
                  <g
                    key={pt.key}
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveKey(pt.key)}
                    onClick={() => setActiveKey((prev) => (prev === pt.key ? null : pt.key))}
                  >
                    {/* Full column hit-target */}
                    <rect
                      x={slotX + 2}
                      y={chartTop}
                      width={Math.max(12, slotWidth - 4)}
                      height={plotHeight + chartBottom}
                      fill={isSelected ? 'var(--chart-hover-band)' : 'transparent'}
                      rx={10}
                    />

                    {mode === 'both' ? (
                      <>
                        <rect
                          x={centerX - maxBarWidth - gap / 2}
                          y={baseY - salesH}
                          width={maxBarWidth}
                          height={salesH}
                          rx={6}
                          fill={isHighlighted ? 'url(#salesCyanPeakGrad)' : 'var(--chart-bar-muted)'}
                          opacity={isDimmed ? 0.35 : 1}
                          className="transition-all duration-200"
                        />
                        <rect
                          x={centerX + gap / 2}
                          y={baseY - marginH}
                          width={maxBarWidth}
                          height={marginH}
                          rx={6}
                          fill={
                            isHighlighted
                              ? 'url(#marginBluePeakGrad)'
                              : 'var(--chart-bar-secondary-muted)'
                          }
                          opacity={isDimmed ? 0.35 : 0.92}
                          className="transition-all duration-200"
                        />
                      </>
                    ) : mode === 'sales' ? (
                      <rect
                        x={centerX - maxBarWidth / 2}
                        y={baseY - salesH}
                        width={maxBarWidth}
                        height={salesH}
                        rx={6}
                        fill={isHighlighted ? 'url(#salesCyanPeakGrad)' : 'var(--chart-bar-muted)'}
                        opacity={isDimmed ? 0.35 : 1}
                        className="transition-all duration-200"
                      />
                    ) : (
                      <rect
                        x={centerX - maxBarWidth / 2}
                        y={baseY - marginH}
                        width={maxBarWidth}
                        height={marginH}
                        rx={6}
                        fill={isHighlighted ? 'url(#salesCyanPeakGrad)' : 'var(--chart-bar-muted)'}
                        opacity={isDimmed ? 0.35 : 1}
                        className="transition-all duration-200"
                      />
                    )}

                    {/* X-axis label */}
                    <text
                      x={centerX}
                      y={chartHeight - 8}
                      textAnchor="middle"
                      fontSize={10.5}
                      fontWeight={isHighlighted ? 700 : 500}
                      fill={isHighlighted ? 'var(--accent-primary)' : 'var(--text-secondary)'}
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* Minimal Legend Footer */}
      {series.points.length > 0 && (
        <div className="mt-3 pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-4">
            {(mode === 'both' || mode === 'sales') && (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-gradient-to-b from-cyan-400 to-sky-600 inline-block" />
                Vendas (destaque no pico)
              </span>
            )}
            {(mode === 'both' || mode === 'margin') && (
              <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
                Margem
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] num-tabular font-semibold">
            {series.totalSales > 0
              ? `Margem média: ${((series.totalMargin / series.totalSales) * 100)
                  .toFixed(1)
                  .replace('.', ',')}%`
              : 'Sem margem registrada'}
          </div>
        </div>
      )}
    </div>
  );
};

interface DonutBreakdownChartProps {
  title: string;
  subtitle?: string;
  data: DonutBreakdownData;
  countUnitSingular: string;
  countUnitPlural: string;
  emptyMessage?: string;
  headerRight?: React.ReactNode;
}

export const DonutBreakdownChart: React.FC<DonutBreakdownChartProps> = ({
  title,
  subtitle,
  data,
  countUnitSingular,
  countUnitPlural,
  emptyMessage = 'Sem dados registrados neste período.',
  headerRight,
}) => {
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const styledSegments = useMemo(
    () =>
      data.segments.map((seg) => ({
        ...seg,
        displayColor: FINTECH_PAYMENT_COLORS[seg.key] || seg.color,
      })),
    [data.segments]
  );

  const activeSegment =
    styledSegments.find((s) => s.key === activeKey) || null;

  const size = 158;
  const strokeWidth = 12;
  const radius = (size - strokeWidth - 6) / 2;
  const circumference = 2 * Math.PI * radius;

  let accumulatedPercent = 0;

  return (
    <div className="h-full rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex flex-col justify-between transition-colors duration-300">
      <div className="flex items-start justify-between gap-2 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">{subtitle}</p>
          )}
        </div>
        {headerRight}
      </div>

      {styledSegments.length === 0 || data.totalAmount <= 0 ? (
        <div className="py-10 text-center space-y-2 border border-dashed border-[var(--border-hairline)] rounded-2xl bg-[var(--bg-subtle)] my-auto">
          <PieChartIcon className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
          <p className="text-xs font-medium text-[var(--text-secondary)] px-3">{emptyMessage}</p>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-5 my-auto">
          {/* Sleek Thin SVG Ring */}
          <div className="relative w-[158px] h-[158px] shrink-0">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full h-full -rotate-90 select-none"
              role="img"
              aria-label={title}
              onMouseLeave={() => setActiveKey(null)}
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="var(--chart-ring-track)"
                strokeWidth={strokeWidth}
              />
              {styledSegments.map((seg) => {
                const fraction = data.totalAmount > 0 ? seg.amount / data.totalAmount : 0;
                const dashLength = Math.max(3, fraction * circumference);
                const gapLength = styledSegments.length > 1 ? 4 : 0;
                const dashOffset = -accumulatedPercent * circumference;
                accumulatedPercent += fraction;

                const isSelected = activeKey === seg.key;
                const isDimmed = activeKey !== null && !isSelected;

                return (
                  <circle
                    key={seg.key}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.displayColor}
                    strokeWidth={isSelected ? strokeWidth + 3 : strokeWidth}
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(1, dashLength - gapLength)} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    opacity={isDimmed ? 0.3 : 1}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setActiveKey(seg.key)}
                    onClick={() => setActiveKey((prev) => (prev === seg.key ? null : seg.key))}
                  />
                );
              })}
            </svg>

            {/* Centered Total Readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pointer-events-none">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)] truncate max-w-full">
                {activeSegment ? activeSegment.label.split(' / ')[0] : 'Total'}
              </span>
              <span className="text-base font-extrabold text-[var(--text-primary)] num-tabular leading-tight mt-0.5">
                {formatCompactCurrency(activeSegment ? activeSegment.amount : data.totalAmount)}
              </span>
              <span className="text-[11px] font-semibold text-cyan-400 num-tabular mt-0.5">
                {activeSegment
                  ? `${activeSegment.percentage.toFixed(0)}%`
                  : `${data.totalCount} ${
                      data.totalCount === 1 ? countUnitSingular : countUnitPlural
                    }`}
              </span>
            </div>
          </div>

          {/* Clean 2-Column Borderless Legend */}
          <div className="w-full grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2 border-t border-[var(--border-hairline)]">
            {styledSegments.map((seg) => {
              const isSelected = activeKey === seg.key;
              const shortLabel = seg.label.split(' / ')[0];
              return (
                <button
                  key={seg.key}
                  type="button"
                  data-plain="true"
                  onMouseEnter={() => setActiveKey(seg.key)}
                  onMouseLeave={() => setActiveKey(null)}
                  onClick={() => setActiveKey((prev) => (prev === seg.key ? null : seg.key))}
                  className={`flex flex-col items-start gap-0.5 py-1.5 px-2 -mx-2 rounded-xl text-left transition-colors cursor-pointer ${
                    isSelected ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/60'
                  }`}
                >
                  <div className="flex items-center gap-1.5 w-full min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.displayColor }}
                    />
                    <span className="text-[11px] font-semibold text-[var(--text-secondary)] truncate">
                      {shortLabel}
                    </span>
                    <span className="text-[10px] font-bold text-[var(--text-muted)] num-tabular ml-auto shrink-0">
                      {seg.percentage.toFixed(0)}%
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[var(--text-primary)] num-tabular pl-3.5 truncate max-w-full">
                    {formatCurrency(seg.amount)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface FinancialCashflowChartProps {
  series: CashflowSeries;
  periodLabel: string;
}

export const FinancialCashflowChart: React.FC<FinancialCashflowChartProps> = ({
  series,
  periodLabel,
}) => {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const activePoint = series.points.find((p) => p.key === activeKey) || null;

  const ceiling = niceAxisCeiling(series.maxValue);
  const yTicks = [ceiling, ceiling * 0.5, 0];

  const chartHeight = 188;
  const chartTop = 14;
  const chartBottom = 26;
  const plotHeight = chartHeight - chartTop - chartBottom;
  const viewWidth = Math.max(400, series.points.length * 68);
  const leftPad = 58;
  const rightPad = 12;
  const plotWidth = viewWidth - leftPad - rightPad;
  const slotWidth = series.points.length > 0 ? plotWidth / series.points.length : plotWidth;

  return (
    <div className="rounded-[22px] bg-[var(--bg-card)] border border-[var(--border-hairline)] p-4 sm:p-5 flex flex-col justify-between transition-colors duration-300">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight">
            Entradas vs. Despesas por Mês
          </h3>
          {activePoint ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs num-tabular">
              <span className="font-bold text-[var(--text-primary)]">{activePoint.fullLabel}</span>
              <span className="text-cyan-400">
                Recebido: <strong>{formatCurrency(activePoint.received)}</strong>
              </span>
              <span className="text-rose-400">
                Despesas: <strong>{formatCurrency(activePoint.expenses)}</strong>
              </span>
              <span
                className={
                  activePoint.net >= 0
                    ? 'text-[var(--text-primary)] font-bold'
                    : 'text-rose-400 font-bold'
                }
              >
                Líquido: {formatCurrency(activePoint.net)}
              </span>
            </div>
          ) : (
            <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
              {periodLabel} · Comissões recebidas comparadas às despesas de campo
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 text-[11px] font-semibold shrink-0 num-tabular">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-500 inline-block" />
            Recebido
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
            Despesas
          </span>
        </div>
      </div>

      {series.points.length === 0 ? (
        <div className="py-10 text-center space-y-2 border border-dashed border-[var(--border-hairline)] rounded-2xl bg-[var(--bg-subtle)]">
          <BarChart3 className="w-6 h-6 text-[var(--text-muted)] mx-auto" />
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Nenhuma entrada de comissão ou despesa registrada neste período.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-x-auto no-scrollbar">
          <svg
            viewBox={`0 0 ${viewWidth} ${chartHeight}`}
            className="w-full h-[188px] sm:h-[200px] select-none"
            role="img"
            aria-label="Gráfico mensal de entradas e despesas"
            onMouseLeave={() => setActiveKey(null)}
          >
            <defs>
              <linearGradient id="cashflowInGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22D3EE" />
                <stop offset="100%" stopColor="#0284C7" />
              </linearGradient>
            </defs>

            {yTicks.map((tick, idx) => {
              const ratio = ceiling > 0 ? tick / ceiling : 0;
              const y = chartTop + plotHeight * (1 - ratio);
              return (
                <g key={idx}>
                  <line
                    x1={leftPad}
                    x2={viewWidth - rightPad}
                    y1={y}
                    y2={y}
                    stroke={idx === yTicks.length - 1 ? 'var(--chart-axis)' : 'var(--chart-grid)'}
                    strokeWidth={1}
                  />
                  <text
                    x={leftPad - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    fontSize={10}
                    fill="var(--text-secondary)"
                    className="num-tabular font-medium"
                  >
                    {formatCompactCurrency(tick)}
                  </text>
                </g>
              );
            })}

            {series.points.map((pt, idx) => {
              const slotX = leftPad + idx * slotWidth;
              const centerX = slotX + slotWidth / 2;
              const isSelected = activeKey === pt.key;
              const isDimmed = activeKey !== null && !isSelected;

              const barWidth = Math.min(20, slotWidth * 0.3);
              const gap = 4;
              const baseY = chartTop + plotHeight;

              const recH =
                ceiling > 0
                  ? Math.max(pt.received > 0 ? 5 : 0, (pt.received / ceiling) * plotHeight)
                  : 0;
              const expH =
                ceiling > 0
                  ? Math.max(pt.expenses > 0 ? 5 : 0, (pt.expenses / ceiling) * plotHeight)
                  : 0;

              return (
                <g
                  key={pt.key}
                  className="cursor-pointer"
                  onMouseEnter={() => setActiveKey(pt.key)}
                  onClick={() => setActiveKey((prev) => (prev === pt.key ? null : pt.key))}
                >
                  <rect
                    x={slotX + 2}
                    y={chartTop}
                    width={Math.max(10, slotWidth - 4)}
                    height={plotHeight + chartBottom}
                    fill={isSelected ? 'var(--chart-hover-band)' : 'transparent'}
                    rx={8}
                  />
                  <rect
                    x={centerX - barWidth - gap / 2}
                    y={baseY - recH}
                    width={barWidth}
                    height={recH}
                    rx={6}
                    fill="url(#cashflowInGrad)"
                    opacity={isDimmed ? 0.35 : 0.96}
                    className="transition-opacity duration-150"
                  />
                  <rect
                    x={centerX + gap / 2}
                    y={baseY - expH}
                    width={barWidth}
                    height={expH}
                    rx={6}
                    fill="#f43f5e"
                    opacity={isDimmed ? 0.35 : 0.88}
                    className="transition-opacity duration-150"
                  />
                  <text
                    x={centerX}
                    y={chartHeight - 7}
                    textAnchor="middle"
                    fontSize={10.5}
                    fontWeight={isSelected ? 700 : 500}
                    fill={isSelected ? 'var(--accent-primary)' : 'var(--text-secondary)'}
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
};
