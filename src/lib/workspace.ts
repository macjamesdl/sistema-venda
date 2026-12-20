export const SHARED_WORKSPACE_ID = 'ws_seu_fornecedor';
export const SHARED_VITRINE_ID = 'vitrine_principal';
export const BOOTSTRAP_ADMIN_EMAIL = 'travassost06@gmail.com';

export type TeamRole = 'admin' | 'operador';
export type AccessStatus = 'loading' | 'local' | 'authorized' | 'unauthorized';

export interface TeamMember {
  email: string;
  name: string;
  role: TeamRole;
  active: boolean;
  uid?: string;
  addedBy?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
}

export interface WorkspaceMeta {
  id: string;
  workspaceId: string;
  lastOrderNumber?: number;
  seededInitialData?: boolean;
  etapa12Completed?: boolean;
  deletedOrderKeys?: string[];
  deletedClientIds?: string[];
  deletedProductIds?: string[];
  deletedSupplierIds?: string[];
  migratedOwnerUids?: string[];
  updatedAt: string;
  updatedByEmail?: string;
}

export function normalizeEmail(email?: string | null): string {
  return (email || '').trim().toLowerCase();
}
