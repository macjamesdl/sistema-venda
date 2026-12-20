import { FinancialMovementType } from '../types';

export interface FinancialAuditEntry {
  id: string;
  timestamp: string;
  action: 'estorno_movimentacao' | 'exclusao_movimentacao' | 'baixa_em_lote';
  movementType?: FinancialMovementType;
  orderNumber?: string;
  description: string;
  amount: number;
  reason: string;
  userName: string;
  userEmail: string;
}

const AUDIT_STORAGE_KEY = 'mcv_financial_audit_log_v1';
const MAX_AUDIT_ENTRIES = 200;

export function loadFinancialAuditLog(): FinancialAuditEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FinancialAuditEntry =>
        Boolean(item) && typeof item.id === 'string' && typeof item.reason === 'string'
    );
  } catch {
    return [];
  }
}

export function appendFinancialAuditEntry(
  entry: Omit<FinancialAuditEntry, 'id' | 'timestamp'>
): FinancialAuditEntry[] {
  const newEntry: FinancialAuditEntry = {
    ...entry,
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  };

  const current = loadFinancialAuditLog();
  const next = [newEntry, ...current].slice(0, MAX_AUDIT_ENTRIES);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  return next;
}
