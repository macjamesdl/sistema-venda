import React from 'react';
import { motion } from 'motion/react';
import { Calendar, Filter, Printer, FileSpreadsheet } from 'lucide-react';
import { DateRangeFilter, DateRangePreset, ReportsTab } from '../../types/reports';
import { PILL_SPRING } from '../../lib/motion';

interface ReportsFilterBarProps {
  currentFilter: DateRangeFilter;
  onSelectPreset: (preset: DateRangePreset) => void;
  onCustomDateChange: (start: string, end: string) => void;
  activeTab: ReportsTab;
  onExportExcel: () => void;
  onPrintPdf: () => void;
}

export const ReportsFilterBar: React.FC<ReportsFilterBarProps> = ({
  currentFilter,
  onSelectPreset,
  onCustomDateChange,
  onExportExcel,
  onPrintPdf,
}) => {
  const presets: { id: DateRangePreset; label: string }[] = [
    { id: 'all', label: 'Todo Histórico' },
    { id: 'today', label: 'Hoje' },
    { id: 'last_7_days', label: 'Últimos 7 dias' },
    { id: 'last_30_days', label: 'Últimos 30 dias' },
    { id: 'current_month', label: 'Mês Atual' },
    { id: 'previous_month', label: 'Mês Anterior' },
    { id: 'last_3_months', label: 'Últimos 3 meses' },
    { id: 'last_6_months', label: 'Últimos 6 meses' },
    { id: 'current_year', label: 'Ano Atual' },
    { id: 'custom', label: 'Personalizado' },
  ];

  return (
    <div className="bg-[var(--bg-card)] rounded-[22px] border border-[var(--border-hairline)] p-4 space-y-3 print:hidden transition-colors duration-300">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Preset Selector */}
        <div className="flex items-center gap-1 overflow-x-auto pb-1 lg:pb-0 no-scrollbar">
          <div className="flex items-center gap-1 text-xs font-semibold text-[var(--text-muted)] mr-2 shrink-0">
            <Filter className="w-3.5 h-3.5 text-cyan-500" />
            <span>Período:</span>
          </div>

          {presets.map((p) => {
            const isActive = currentFilter.preset === p.id;
            return (
              <button
                key={p.id}
                onClick={() => onSelectPreset(p.id)}
                className={`relative px-3 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="reports-period-preset-pill"
                    transition={PILL_SPRING}
                    className="absolute inset-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 shadow-xs"
                  />
                )}
                <span className="relative z-10">{p.label}</span>
              </button>
            );
          })}
        </div>

        {/* Export Buttons */}
        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            onClick={onExportExcel}
            className="px-4 py-2 sm:py-1.5 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] text-[var(--text-primary)] border border-[var(--border-hairline)] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            title="Exportar dados atuais para planilha Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Exportar Excel</span>
          </button>

          <button
            onClick={onPrintPdf}
            className="px-4 py-2 sm:py-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:brightness-110 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs"
            title="Imprimir ou Salvar como PDF profissional"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Imprimir / PDF</span>
          </button>
        </div>
      </div>

      {/* Custom Date Pickers (only shown when 'custom' is selected) */}
      {currentFilter.preset === 'custom' && (
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 pt-3 border-t border-[var(--border-hairline)] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[var(--text-secondary)] font-semibold shrink-0">Data Inicial:</span>
            <input
              type="date"
              value={currentFilter.customStartDate || ''}
              onChange={(e) =>
                onCustomDateChange(e.target.value, currentFilter.customEndDate || '')
              }
              className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-all"
            />
          </div>

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[var(--text-secondary)] font-semibold shrink-0">Data Final:</span>
            <input
              type="date"
              value={currentFilter.customEndDate || ''}
              onChange={(e) =>
                onCustomDateChange(currentFilter.customStartDate || '', e.target.value)
              }
              className="flex-1 sm:flex-none min-w-0 px-3 py-1.5 rounded-xl bg-[var(--bg-input)] border border-[var(--border-hairline)] text-[var(--text-primary)] focus:outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/25 transition-all"
            />
          </div>

          <span className="text-[11px] text-[var(--text-muted)]">
            Filtra registros entre as datas selecionadas respeitando as datas efetivas de cada movimentação.
          </span>
        </div>
      )}

      {/* Active Filter Label Badge */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-hairline)]">
        <div className="flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-cyan-500" />
          <span>Filtro ativo:</span>
          <span className="font-bold text-[var(--text-primary)]">{currentFilter.label}</span>
          <span className="opacity-40">|</span>
          <span className="num-tabular">
            {currentFilter.startDate.toLocaleDateString('pt-BR')} até{' '}
            {currentFilter.endDate.toLocaleDateString('pt-BR')}
          </span>
        </div>
        <span className="text-[10px] text-[var(--text-muted)] hidden sm:inline">
          Formato monetário brasileiro (R$ 1.234,56)
        </span>
      </div>
    </div>
  );
};
