import { DateRangeFilter, DateRangePreset } from '../types/reports';

/**
 * Converte com segurança strings de data (YYYY-MM-DD, ISO, DD/MM/YYYY) para objeto Date
 */
export const parseDateSafely = (val?: string | null | Date): Date | null => {
  if (!val) return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val;
  }

  const str = String(val).trim();
  if (!str) return null;

  // DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}/.test(str)) {
    const [d, m, y] = str.split('/');
    const date = new Date(Number(y), Number(m) - 1, Number(d));
    return isNaN(date.getTime()) ? null : date;
  }

  // YYYY-MM-DD or ISO
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const parts = str.slice(0, 10).split('-');
    const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return isNaN(date.getTime()) ? null : date;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
};

/**
 * Retorna início do dia (00:00:00.000)
 */
export const startOfDay = (date: Date): Date => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};

/**
 * Retorna fim do dia (23:59:59.999)
 */
export const endOfDay = (date: Date): Date => {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
};

/**
 * Calcula os limites de datas para cada preset
 */
export const computeDateRange = (
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  baseDate: Date = new Date()
): DateRangeFilter => {
  const today = baseDate;
  const year = today.getFullYear();
  const month = today.getMonth();

  let start: Date;
  let end: Date = endOfDay(today);
  let label = '';

  switch (preset) {
    case 'today':
      start = startOfDay(today);
      end = endOfDay(today);
      label = 'Hoje';
      break;

    case 'last_7_days': {
      start = startOfDay(new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000));
      end = endOfDay(today);
      label = 'Últimos 7 dias';
      break;
    }

    case 'last_30_days': {
      start = startOfDay(new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000));
      end = endOfDay(today);
      label = 'Últimos 30 dias';
      break;
    }

    case 'current_month': {
      start = startOfDay(new Date(year, month, 1));
      end = endOfDay(new Date(year, month + 1, 0));
      const mName = start.toLocaleDateString('pt-BR', { month: 'long' });
      label = `Mês Atual (${mName.charAt(0).toUpperCase() + mName.slice(1)}/${year})`;
      break;
    }

    case 'previous_month': {
      start = startOfDay(new Date(year, month - 1, 1));
      end = endOfDay(new Date(year, month, 0));
      const mName = start.toLocaleDateString('pt-BR', { month: 'long' });
      const mYear = start.getFullYear();
      label = `Mês Anterior (${mName.charAt(0).toUpperCase() + mName.slice(1)}/${mYear})`;
      break;
    }

    case 'last_3_months': {
      start = startOfDay(new Date(year, month - 2, 1));
      end = endOfDay(new Date(year, month + 1, 0));
      label = 'Últimos 3 meses';
      break;
    }

    case 'last_6_months': {
      start = startOfDay(new Date(year, month - 5, 1));
      end = endOfDay(new Date(year, month + 1, 0));
      label = 'Últimos 6 meses';
      break;
    }

    case 'current_year': {
      start = startOfDay(new Date(year, 0, 1));
      end = endOfDay(new Date(year, 11, 31));
      label = `Ano de ${year}`;
      break;
    }

    case 'custom': {
      const parsedStart = parseDateSafely(customStart);
      const parsedEnd = parseDateSafely(customEnd);
      start = parsedStart ? startOfDay(parsedStart) : startOfDay(new Date(2020, 0, 1));
      end = parsedEnd ? endOfDay(parsedEnd) : endOfDay(new Date(2035, 11, 31));
      if (parsedStart && parsedEnd) {
        label = `Personalizado (${start.toLocaleDateString('pt-BR')} a ${end.toLocaleDateString('pt-BR')})`;
      } else if (parsedStart) {
        label = `A partir de ${start.toLocaleDateString('pt-BR')}`;
      } else if (parsedEnd) {
        label = `Até ${end.toLocaleDateString('pt-BR')}`;
      } else {
        label = 'Todo o período';
      }
      break;
    }

    case 'all':
    default:
      // Início amplo para cobrir todos os registros históricos (desde 2020)
      start = startOfDay(new Date(2020, 0, 1));
      end = endOfDay(new Date(2035, 11, 31));
      label = 'Todo o período';
      break;
  }

  return {
    preset,
    startDate: start,
    endDate: end,
    customStartDate: customStart,
    customEndDate: customEnd,
    label,
  };
};

/**
 * Formata objeto Date para YYYY-MM-DD usando fuso local (sem deslocamento UTC)
 */
export const formatDateToISOLocal = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Calcula o período equivalente anterior para fins de comparação (deltas)
 */
export const computeEquivalentPreviousPeriod = (
  range: DateRangeFilter
): { prevStart: Date; prevEnd: Date; label: string } => {
  const durationMs = range.endDate.getTime() - range.startDate.getTime();

  if (range.preset === 'current_month') {
    const y = range.startDate.getFullYear();
    const m = range.startDate.getMonth();
    const prevStart = startOfDay(new Date(y, m - 1, 1));
    const prevEnd = endOfDay(new Date(y, m, 0));
    return { prevStart, prevEnd, label: 'Mês anterior' };
  }

  if (range.preset === 'previous_month') {
    const y = range.startDate.getFullYear();
    const m = range.startDate.getMonth();
    const prevStart = startOfDay(new Date(y, m - 1, 1));
    const prevEnd = endOfDay(new Date(y, m, 0));
    return { prevStart, prevEnd, label: 'Mês anterior àquele' };
  }

  if (range.preset === 'current_year') {
    const y = range.startDate.getFullYear();
    const prevStart = startOfDay(new Date(y - 1, 0, 1));
    const prevEnd = endOfDay(new Date(y - 1, 11, 31));
    return { prevStart, prevEnd, label: `Ano de ${y - 1}` };
  }

  // Intervalo equivalente com mesma duração imediatamente anterior
  const prevEnd = new Date(range.startDate.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - durationMs);

  return {
    prevStart: startOfDay(prevStart),
    prevEnd: endOfDay(prevEnd),
    label: 'Período anterior equivalente',
  };
};

/**
 * Verifica se uma data específica cai dentro do intervalo [start, end]
 */
export const isWithinDateRange = (
  dateVal: string | null | undefined | Date,
  start: Date,
  end: Date
): boolean => {
  const d = parseDateSafely(dateVal);
  if (!d) return false;
  const time = d.getTime();
  return time >= start.getTime() && time <= end.getTime();
};

/**
 * Formata data curta no padrão brasileiro DD/MM/AAAA
 */
export const formatDateBR = (val?: string | null | Date): string => {
  const d = parseDateSafely(val);
  if (!d) return '—';
  return d.toLocaleDateString('pt-BR');
};

/**
 * Nome do mês por extenso em português
 */
export const getMonthNameBR = (monthNumber: number): string => {
  const names = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  return names[monthNumber - 1] || `Mês ${monthNumber}`;
};
