import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User
} from 'firebase/auth';
import { getStorage } from 'firebase/storage';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  doc,
  getDocFromServer,
  disableNetwork
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
const app = initializeApp(firebaseConfig);

// Initialize Firestore with memoryLocalCache to avoid IndexedDB primary lease contention
// ("Failed to obtain primary lease for action 'Backfill Indexes' / 'Collect garbage'")
// across multiple tabs, preview iframes, and backgrounded mobile sessions.
function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();

// Initialize Firebase Storage
export const storage = getStorage(app);

// Initialize Firebase Auth
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export { signInWithPopup, signOut, onAuthStateChanged };
export type { User };

// Firestore Error handling enum & helper strictly adhering to skill requirements
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Sanitize object for Firestore to recursively remove any undefined fields
export function sanitizeFirestoreData<T>(data: T): T {
  if (data === null || data === undefined) {
    return data;
  }
  if (Array.isArray(data)) {
    return data
      .filter((item) => item !== undefined)
      .map((item) => sanitizeFirestoreData(item)) as unknown as T;
  }
  if (typeof data === 'object' && !(data instanceof Date)) {
    const cleaned: Record<string, any> = {};
    for (const [key, value] of Object.entries(data as Record<string, any>)) {
      if (value !== undefined) {
        cleaned[key] = sanitizeFirestoreData(value);
      }
    }
    return cleaned as T;
  }
  return data;
}

// Validation of Firestore Connection on Boot
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore offline or connectivity issue:', error.message);
      return false;
    }
    // Permissions error or non-existing document is expected and indicates server connectivity
    return true;
  }
}

const FIRESTORE_QUOTA_PAUSED_DATE_KEY = 'meu_controle_vendas_fs_quota_paused_date_v1';
const quotaStateListeners = new Set<(paused: boolean) => void>();
const quotaAbortResolvers = new Set<() => void>();
let networkPausedForQuota = false;

function getQuotaDayKey(): string {
  try {
    // Firestore daily free tier quotas reset at midnight Pacific Time
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function notifyQuotaListeners(paused: boolean): void {
  quotaStateListeners.forEach((cb) => {
    try {
      cb(paused);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function isFirestoreQuotaError(error: unknown): boolean {
  const code = (error as any)?.code;
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'resource-exhausted' ||
    /resource-exhausted|quota\s*limit\s*exceeded|free\s*daily\s*write\s*units/i.test(msg)
  );
}

export function isFirestoreWritesPausedForQuota(): boolean {
  try {
    const pausedDate = localStorage.getItem(FIRESTORE_QUOTA_PAUSED_DATE_KEY);
    if (!pausedDate) return false;
    return pausedDate === getQuotaDayKey();
  } catch {
    return false;
  }
}

export function markFirestoreQuotaExhausted(): void {
  try {
    localStorage.setItem(FIRESTORE_QUOTA_PAUSED_DATE_KEY, getQuotaDayKey());
  } catch {
    // ignore storage errors
  }

  // Immediately abort any waiting Promise.race write wrappers
  quotaAbortResolvers.forEach((resolve) => {
    try {
      resolve();
    } catch {
      // ignore
    }
  });
  quotaAbortResolvers.clear();

  // Halt Firestore WriteStream background backoff retries for this session
  if (!networkPausedForQuota) {
    networkPausedForQuota = true;
    disableNetwork(db).catch(() => {});
  }

  notifyQuotaListeners(true);
}

export function clearFirestoreQuotaPaused(): void {
  try {
    localStorage.removeItem(FIRESTORE_QUOTA_PAUSED_DATE_KEY);
  } catch {
    // ignore storage errors
  }
  notifyQuotaListeners(false);
}

export function subscribeFirestoreQuotaState(listener: (paused: boolean) => void): () => void {
  quotaStateListeners.add(listener);
  return () => {
    quotaStateListeners.delete(listener);
  };
}

export function createFirestoreQuotaAbortWaiter(): { promise: Promise<void>; cancel: () => void } {
  let resolver: (() => void) | null = null;
  const promise = new Promise<void>((resolve) => {
    if (isFirestoreWritesPausedForQuota()) {
      resolve();
      return;
    }
    resolver = resolve;
    quotaAbortResolvers.add(resolve);
  });
  return {
    promise,
    cancel: () => {
      if (resolver) {
        quotaAbortResolvers.delete(resolver);
        resolver = null;
      }
    },
  };
}

// Intercept Firestore internal WriteStream resource-exhausted/backoff logs so quota exhaustion is caught immediately
let consoleGuardInstalled = false;
function installFirestoreQuotaConsoleGuard(): void {
  if (consoleGuardInstalled || typeof window === 'undefined' || typeof console === 'undefined') return;
  consoleGuardInstalled = true;
  const originalConsoleError = console.error.bind(console);
  console.error = (...args: any[]) => {
    const text = args
      .map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : String(a ?? '')))
      .join(' ');
    if (
      /@firebase\/firestore/i.test(text) &&
      (/resource-exhausted/i.test(text) ||
        /quota\s*limit\s*exceeded/i.test(text) ||
        /free\s*daily\s*write\s*units/i.test(text) ||
        /using\s*maximum\s*backoff\s*delay/i.test(text))
    ) {
      markFirestoreQuotaExhausted();
      console.warn('[Firestore Quota Guard — modo local ativado hoje]', ...args);
      return;
    }
    originalConsoleError(...args);
  };
}

installFirestoreQuotaConsoleGuard();
