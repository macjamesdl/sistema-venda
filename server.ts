import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { analyzeReceiptWithGemini } from './src/server/receiptAnalyzer';
import { CATALOG_PRODUCTS } from './src/data/catalogProducts';
import {
  buildStorefrontHtmlMeta,
  computeStorefrontUnitPrice,
  injectStorefrontOpenGraphTags,
} from './src/lib/storefrontPricing';
import {
  EXCURSION_OPERATIONAL_FEE,
  EXCURSION_OPERATIONAL_FEE_CATEGORY,
  EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
  isExcursionDeliveryLocation,
} from './src/lib/customerDelivery';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SHARED_WORKSPACE_ID = 'ws_seu_fornecedor';
const SHARED_VITRINE_ID = 'vitrine_principal';
const BOOTSTRAP_ADMIN_EMAIL = 'travassost06@gmail.com';

interface FirebaseWebConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseWebConfig(): FirebaseWebConfig {
  try {
    const configPath = path.join(__dirname, 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      projectId: String(parsed?.projectId || '').trim(),
      apiKey: String(parsed?.apiKey || '').trim(),
      firestoreDatabaseId: String(parsed?.firestoreDatabaseId || '(default)').trim(),
    };
  } catch {
    return {
      projectId: String(process.env.FIREBASE_PROJECT_ID || '').trim(),
      apiKey: String(process.env.FIREBASE_API_KEY || '').trim(),
      firestoreDatabaseId: '(default)',
    };
  }
}

const firebaseWebConfig = loadFirebaseWebConfig();
const firebaseProjectId = firebaseWebConfig.projectId;
const adminApp =
  getAdminApps()[0] ??
  initializeAdminApp(firebaseProjectId ? { projectId: firebaseProjectId } : undefined);
const adminAuth = getAdminAuth(adminApp);

const MEDIA_CACHE_MAX_ITEMS = 80;
const mediaMemoryCache = new Map<string, { buffer: Buffer; mimeType: string; isPrivate: boolean }>();

function cacheMediaItem(
  mediaId: string,
  item: { buffer: Buffer; mimeType: string; isPrivate: boolean }
) {
  if (mediaMemoryCache.size >= MEDIA_CACHE_MAX_ITEMS) {
    const oldestKey = mediaMemoryCache.keys().next().value;
    if (oldestKey) mediaMemoryCache.delete(oldestKey);
  }
  mediaMemoryCache.set(mediaId, item);
}

const STOREFRONT_CACHE_TTL_MS = 120_000;
const STOREFRONT_CACHE_MAX_ITEMS = 10;
const storefrontMemoryCache = new Map<
  string,
  { data: Record<string, any>; cachedAt: number }
>();

const TEAM_MEMBER_CACHE_TTL_MS = 60_000;
const TEAM_MEMBER_CACHE_MAX_ITEMS = 100;
const teamMemberMemoryCache = new Map<
  string,
  { active: boolean; cachedAt: number }
>();

function invalidateStorefrontCache(storeId?: string) {
  if (storeId) {
    storefrontMemoryCache.delete(storeId);
  } else {
    storefrontMemoryCache.clear();
  }
}

// ============================================================
// FIRESTORE REST HELPERS (sem necessidade de credenciais ADC)
// ============================================================
function getFirestoreRestBaseUrl(): string {
  const dbId = encodeURIComponent(firebaseWebConfig.firestoreDatabaseId || '(default)');
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseWebConfig.projectId
  )}/databases/${dbId}/documents`;
}

function toFirestoreValue(val: unknown): Record<string, any> | undefined {
  if (val === undefined) return undefined;
  if (val === null) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    const values = val
      .map((item) => toFirestoreValue(item))
      .filter((v): v is Record<string, any> => v !== undefined);
    return { arrayValue: { values } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      const converted = toFirestoreValue(v);
      if (converted !== undefined) fields[k] = converted;
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v: any): any {
  if (!v || typeof v !== 'object') return undefined;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return String(v.stringValue);
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const arr = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return arr.map((item: any) => fromFirestoreValue(item));
  }
  if ('mapValue' in v) {
    const out: Record<string, any> = {};
    const fields = v.mapValue?.fields || {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(fv);
    }
    return out;
  }
  return undefined;
}

function fromFirestoreDocFields(fields: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields) return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

async function firestoreGetDocRest(
  collectionPath: string,
  docId: string,
  bearerToken?: string
): Promise<Record<string, any> | null> {
  if (!firebaseWebConfig.projectId || !firebaseWebConfig.apiKey) return null;
  const url = `${getFirestoreRestBaseUrl()}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(
    docId
  )}?key=${encodeURIComponent(firebaseWebConfig.apiKey)}`;
  const headers: Record<string, string> = {};
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  const res = await fetch(url, { headers });
  if (!res.ok) return null;
  const json = (await res.json()) as { fields?: Record<string, any> };
  return fromFirestoreDocFields(json.fields);
}

async function firestoreCreateDocRest(
  collectionPath: string,
  docId: string,
  data: Record<string, any>,
  bearerToken?: string
): Promise<{ ok: boolean; status: number; errorText?: string }> {
  if (!firebaseWebConfig.projectId || !firebaseWebConfig.apiKey) {
    return { ok: false, status: 503, errorText: 'Firestore unconfigured' };
  }
  const url = `${getFirestoreRestBaseUrl()}/${encodeURIComponent(
    collectionPath
  )}?documentId=${encodeURIComponent(docId)}&key=${encodeURIComponent(firebaseWebConfig.apiKey)}`;
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(data)) {
    const fv = toFirestoreValue(v);
    if (fv !== undefined) fields[k] = fv;
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    const errorText = await res.text().catch(() => '');
    return { ok: false, status: res.status, errorText };
  }
  return { ok: true, status: res.status };
}

async function firestorePatchDocRest(
  collectionPath: string,
  docId: string,
  patch: Record<string, any>,
  bearerToken: string
): Promise<boolean> {
  if (!firebaseWebConfig.projectId || !firebaseWebConfig.apiKey) return false;
  const fieldPaths = Object.keys(patch)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&');
  const url = `${getFirestoreRestBaseUrl()}/${encodeURIComponent(collectionPath)}/${encodeURIComponent(
    docId
  )}?${fieldPaths}&key=${encodeURIComponent(firebaseWebConfig.apiKey)}`;
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(patch)) {
    const fv = toFirestoreValue(v);
    if (fv !== undefined) fields[k] = fv;
  }
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bearerToken}`,
    },
    body: JSON.stringify({ fields }),
  });
  return res.ok;
}

function getFirestoreDocResourceName(collectionPath: string, docId: string): string {
  const dbId = firebaseWebConfig.firestoreDatabaseId || '(default)';
  return `projects/${firebaseWebConfig.projectId}/databases/${dbId}/documents/${collectionPath}/${docId}`;
}

async function firestoreReserveNextOrderNumberRest(
  bearerToken: string,
  nowIso: string
): Promise<number | null> {
  if (!firebaseWebConfig.projectId || !firebaseWebConfig.apiKey) return null;
  const baseUrl = getFirestoreRestBaseUrl();
  const apiKeyParam = `key=${encodeURIComponent(firebaseWebConfig.apiKey)}`;
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${bearerToken}`,
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const beginRes = await fetch(`${baseUrl}:beginTransaction?${apiKeyParam}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ options: { readWrite: {} } }),
      });
      if (!beginRes.ok) break;
      const beginJson = (await beginRes.json()) as { transaction?: string };
      const transaction = beginJson?.transaction;
      if (!transaction) break;

      const metaUrl = `${baseUrl}/workspace_meta/${encodeURIComponent(
        SHARED_WORKSPACE_ID
      )}?transaction=${encodeURIComponent(transaction)}&${apiKeyParam}`;
      const metaRes = await fetch(metaUrl, {
        headers: { Authorization: `Bearer ${bearerToken}` },
      });

      let currentLast = 1000;
      if (metaRes.ok) {
        const metaJson = (await metaRes.json()) as { fields?: Record<string, any> };
        const fields = fromFirestoreDocFields(metaJson.fields);
        currentLast = Math.max(1000, Number(fields?.lastOrderNumber || 1000));
      } else if (metaRes.status !== 404) {
        break;
      }

      const nextOrderNum = currentLast + 1;
      const commitRes = await fetch(`${baseUrl}:commit?${apiKeyParam}`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          transaction,
          writes: [
            {
              update: {
                name: getFirestoreDocResourceName('workspace_meta', SHARED_WORKSPACE_ID),
                fields: {
                  workspaceId: toFirestoreValue(SHARED_WORKSPACE_ID),
                  lastOrderNumber: toFirestoreValue(nextOrderNum),
                  updatedAt: toFirestoreValue(nowIso),
                },
              },
              updateMask: {
                fieldPaths: ['workspaceId', 'lastOrderNumber', 'updatedAt'],
              },
            },
          ],
        }),
      });

      if (commitRes.ok) {
        return nextOrderNum;
      }
      if (commitRes.status !== 409) {
        break;
      }
    } catch {
      break;
    }
  }
  return null;
}

interface CatalogPriceProduct {
  id: string;
  code: string;
  name: string;
  salesUnit: string;
  packQuantity: number;
  salePrice: number;
  lojistaPrice?: number;
  isPromotion?: boolean;
  promoPrice?: number;
  status: string;
}

async function getCachedStorefrontDoc(storeId: string): Promise<Record<string, any> | null> {
  const existing = storefrontMemoryCache.get(storeId);
  if (existing && Date.now() - existing.cachedAt < STOREFRONT_CACHE_TTL_MS) {
    return existing.data;
  }
  const fresh = await firestoreGetDocRest('vitrine_publica', storeId);
  if (fresh) {
    if (storefrontMemoryCache.size >= STOREFRONT_CACHE_MAX_ITEMS) {
      const oldestKey = storefrontMemoryCache.keys().next().value;
      if (oldestKey) storefrontMemoryCache.delete(oldestKey);
    }
    storefrontMemoryCache.set(storeId, { data: fresh, cachedAt: Date.now() });
  }
  return fresh;
}

async function renderStorefrontHtmlWithMeta(
  req: express.Request,
  rawHtml: string
): Promise<string> {
  const rawLoja = typeof req.query.loja === 'string' ? req.query.loja.trim() : '';
  if (!rawLoja) return rawHtml;

  const targetStoreId =
    rawLoja === '1' || rawLoja === 'true'
      ? SHARED_VITRINE_ID
      : /^[a-zA-Z0-9_-]{3,128}$/.test(rawLoja)
      ? rawLoja
      : SHARED_VITRINE_ID;

  let storeName = 'Seu Fornecedor';
  let imageUrl: string | undefined;

  try {
    const storeDoc = await Promise.race([
      getCachedStorefrontDoc(targetStoreId),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ]);
    if (storeDoc) {
      if (typeof storeDoc.storeName === 'string' && storeDoc.storeName.trim()) {
        storeName = storeDoc.storeName.trim();
      }
      if (Array.isArray(storeDoc.banners)) {
        const heroBanner = storeDoc.banners
          .filter(
            (b: any) =>
              b?.active && b?.placement === 'hero' && typeof b?.imageUrl === 'string'
          )
          .sort((a: any, b: any) => (Number(a?.order) || 0) - (Number(b?.order) || 0))[0];
        const rawImg = String(heroBanner?.imageUrl || '').trim();
        const host = req.get('host');
        if (rawImg.startsWith('https://') || rawImg.startsWith('http://')) {
          imageUrl = rawImg;
        } else if (rawImg.startsWith('/') && host) {
          imageUrl = `${req.protocol}://${host}${rawImg}`;
        }
      }
    }
  } catch {
    // Fallback gracefully to default store metadata
  }

  const host = req.get('host');
  const storeUrl = host ? `${req.protocol}://${host}${req.originalUrl}` : undefined;
  const meta = buildStorefrontHtmlMeta({ storeName, storeUrl, imageUrl });
  return injectStorefrontOpenGraphTags(rawHtml, meta);
}

async function resolveStoreCatalogMap(storeId: string): Promise<Map<string, CatalogPriceProduct>> {
  const map = new Map<string, CatalogPriceProduct>();
  for (const p of CATALOG_PRODUCTS) {
    if (p.status !== 'active') continue;
    map.set(p.id, {
      id: p.id,
      code: p.code,
      name: p.name,
      salesUnit: p.salesUnit,
      packQuantity: p.packQuantity || 12,
      salePrice: Number(p.salePrice || 0),
      lojistaPrice: p.lojistaPrice !== undefined ? Number(p.lojistaPrice) : undefined,
      isPromotion: p.isPromotion,
      promoPrice: p.promoPrice !== undefined ? Number(p.promoPrice) : undefined,
      status: p.status,
    });
  }

  try {
    const storeDoc = await getCachedStorefrontDoc(storeId);
    if (storeDoc) {
      const promoMap = new Map<string, number>();
      if (Array.isArray(storeDoc.promoItems)) {
        for (const pi of storeDoc.promoItems) {
          if (pi?.productId && Number(pi.promoPrice) > 0) {
            promoMap.set(String(pi.productId), Number(pi.promoPrice));
          }
        }
      }
      if (Array.isArray(storeDoc.publicProducts)) {
        for (const pp of storeDoc.publicProducts) {
          if (!pp?.id || pp.status !== 'active') continue;
          const overridePromo = promoMap.get(String(pp.id));
          map.set(String(pp.id), {
            id: String(pp.id),
            code: String(pp.code || ''),
            name: String(pp.name || ''),
            salesUnit: String(pp.salesUnit || 'duzia'),
            packQuantity: Number(pp.packQuantity || 12),
            salePrice: Number(pp.salePrice || 0),
            lojistaPrice: pp.lojistaPrice !== undefined ? Number(pp.lojistaPrice) : undefined,
            isPromotion: Boolean(overridePromo || pp.isPromotion),
            promoPrice: overridePromo ?? (pp.promoPrice !== undefined ? Number(pp.promoPrice) : undefined),
            status: 'active',
          });
        }
      }
    }
  } catch {
    // Fallback gracefully to bundled CATALOG_PRODUCTS if Firestore REST is temporarily unreachable
  }

  return map;
}

async function verifyTeamMemberBearer(
  authHeaderRaw: string | undefined
): Promise<
  | { ok: true; idToken: string; email: string; uid: string }
  | { ok: false; status: number; code: string; message: string }
> {
  const match = String(authHeaderRaw || '').match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Autenticação obrigatória. Faça login com sua conta Google autorizada para acessar este recurso.',
    };
  }
  const idToken = match[1].trim();
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const email = String(decoded.email || '').trim().toLowerCase();
    if (decoded.email_verified === false || !email) {
      return {
        ok: false,
        status: 403,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Sua conta precisa estar com o e-mail verificado para acessar este recurso.',
      };
    }

    let isTeam = email === BOOTSTRAP_ADMIN_EMAIL;
    if (!isTeam) {
      const cachedMember = teamMemberMemoryCache.get(email);
      if (cachedMember && Date.now() - cachedMember.cachedAt < TEAM_MEMBER_CACHE_TTL_MS) {
        isTeam = cachedMember.active;
      } else {
        const memberDoc = await firestoreGetDocRest('equipe_membros', email, idToken);
        isTeam = Boolean(memberDoc?.active === true);
        if (teamMemberMemoryCache.size >= TEAM_MEMBER_CACHE_MAX_ITEMS) {
          const oldestKey = teamMemberMemoryCache.keys().next().value;
          if (oldestKey) teamMemberMemoryCache.delete(oldestKey);
        }
        teamMemberMemoryCache.set(email, { active: isTeam, cachedAt: Date.now() });
      }
    }

    if (!isTeam) {
      return {
        ok: false,
        status: 403,
        code: 'NOT_TEAM_MEMBER',
        message: 'Acesso restrito aos membros autorizados da equipe.',
      };
    }

    return { ok: true, idToken, email, uid: decoded.uid };
  } catch {
    return {
      ok: false,
      status: 401,
      code: 'INVALID_TOKEN',
      message: 'Sessão expirada ou token inválido. Atualize a página e entre novamente.',
    };
  }
}

async function requireFirebaseAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authCheck = await verifyTeamMemberBearer(req.headers.authorization);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({
      success: false,
      code: authCheck.code,
      error: authCheck.message,
    });
  }

  (req as express.Request & { firebaseUser?: { uid: string; email: string } }).firebaseUser = {
    uid: authCheck.uid,
    email: authCheck.email,
  };
  return next();
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT || 3000;

  app.set('trust proxy', 1);
  app.use(compression());

  const defaultJsonParser = express.json({ limit: '1mb' });
  const receiptJsonParser = express.json({ limit: '15mb' });
  app.use((req, res, next) => {
    // A rota de comprovantes aplica autenticação e rate-limit antes de ler payloads até 15 MB
    if (req.path === '/api/receipts/analyze') {
      return next();
    }
    return defaultJsonParser(req, res, next);
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Muitas requisições em sequência. Aguarde alguns instantes e tente novamente.',
    },
  });

  const mediaLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 240,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Muitas requisições de mídia em sequência. Aguarde alguns instantes.',
    },
  });

  const aiReceiptLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Limite temporário de leitura de comprovantes atingido. Aguarde alguns minutos.',
    },
  });

  const storefrontOrderLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      code: 'RATE_LIMITED',
      error: 'Muitos pedidos enviados em sequência. Aguarde alguns minutos e tente novamente.',
    },
  });

  // Cache público com TTL para reduzir leituras repetidas da vitrine no Firestore
  app.get('/api/storefront/public/:storeId', apiLimiter, async (req, res) => {
    try {
      const storeId = String(req.params.storeId || '').trim();
      if (!/^[a-zA-Z0-9_-]{3,128}$/.test(storeId)) {
        return res.status(400).json({ success: false, error: 'Invalid store ID' });
      }
      const storeDoc = await getCachedStorefrontDoc(storeId);
      if (!storeDoc) {
        return res.status(404).json({ success: false, error: 'Storefront not found' });
      }
      const { userId: _omitUserId, workspaceId: _omitWorkspaceId, ...publicStoreConfig } = storeDoc as Record<string, unknown>;
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
      return res.json({ success: true, config: publicStoreConfig });
    } catch (err) {
      console.error('[GET /api/storefront/public/:storeId] Error:', err);
      return res.status(500).json({ success: false, error: 'Failed to load storefront' });
    }
  });

  app.post('/api/storefront/cache/invalidate', apiLimiter, requireFirebaseAuth, (req, res) => {
    const storeIdRaw = String(req.body?.storeId || '').trim();
    const storeId = /^[a-zA-Z0-9_-]{3,128}$/.test(storeIdRaw) ? storeIdRaw : SHARED_VITRINE_ID;
    invalidateStorefrontCache(storeId);
    return res.json({ success: true });
  });

  // Media proxy: produtos e banners públicos em cache; comprovantes (receipts) protegidos por RBAC da equipe
  app.get('/api/media/:mediaId', mediaLimiter, async (req, res) => {
    try {
      const mediaId = String(req.params.mediaId || '').trim();
      if (!/^[a-zA-Z0-9_-]{6,128}$/.test(mediaId)) {
        return res.status(400).send('Invalid media ID');
      }

      const cached = mediaMemoryCache.get(mediaId);
      if (cached) {
        if (cached.isPrivate) {
          const authCheck = await verifyTeamMemberBearer(req.headers.authorization);
          if (!authCheck.ok) {
            return res.status(authCheck.status).send(authCheck.message);
          }
          res.setHeader('Content-Type', cached.mimeType);
          res.setHeader('Cache-Control', 'private, no-store');
          return res.send(cached.buffer);
        }
        res.setHeader('Content-Type', cached.mimeType);
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return res.send(cached.buffer);
      }

      if (!firebaseWebConfig.projectId || !firebaseWebConfig.apiKey) {
        return res.status(503).send('Media service unconfigured');
      }

      const dbId = encodeURIComponent(firebaseWebConfig.firestoreDatabaseId || '(default)');
      const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseWebConfig.projectId
      )}/databases/${dbId}/documents/midias/${encodeURIComponent(mediaId)}?key=${encodeURIComponent(
        firebaseWebConfig.apiKey
      )}`;

      let fsRes = await fetch(docUrl);
      let fetchedPrivately = false;

      if (fsRes.status === 401 || fsRes.status === 403) {
        const authCheck = await verifyTeamMemberBearer(req.headers.authorization);
        if (!authCheck.ok) {
          return res.status(authCheck.status).send(authCheck.message);
        }
        fetchedPrivately = true;
        fsRes = await fetch(docUrl, {
          headers: { Authorization: `Bearer ${authCheck.idToken}` },
        });
      }

      if (!fsRes.ok) {
        return res.status(fsRes.status === 404 ? 404 : 502).send('Media not found');
      }

      const json = (await fsRes.json()) as {
        fields?: {
          dataBase64?: { stringValue?: string };
          mimeType?: { stringValue?: string };
          folder?: { stringValue?: string };
        };
      };
      const folder = json?.fields?.folder?.stringValue || '';
      const isPrivate = fetchedPrivately || folder === 'receipts';
      if (isPrivate && !fetchedPrivately) {
        const authCheck = await verifyTeamMemberBearer(req.headers.authorization);
        if (!authCheck.ok) {
          return res.status(authCheck.status).send(authCheck.message);
        }
      }

      const base64Str = json?.fields?.dataBase64?.stringValue;
      const mimeType = json?.fields?.mimeType?.stringValue || 'image/webp';
      if (!base64Str) {
        return res.status(404).send('Media payload missing');
      }

      const buffer = Buffer.from(base64Str, 'base64');
      cacheMediaItem(mediaId, { buffer, mimeType, isPrivate });
      res.setHeader('Content-Type', mimeType);
      res.setHeader(
        'Cache-Control',
        isPrivate ? 'private, no-store' : 'public, max-age=31536000, immutable'
      );
      return res.send(buffer);
    } catch (err) {
      console.error('[GET /api/media/:mediaId] Error:', err);
      return res.status(500).send('Failed to load media');
    }
  });

  // Backend Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'online',
      service: 'Meu Controle de Vendas - Backend API',
      timestamp: new Date().toISOString(),
      version: '1.1.0',
      authProtected: Boolean(firebaseProjectId),
      aiConfigured: Boolean(
        (process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.GOOGLE_API_KEY || '').trim()
      ),
    });
  });

  // Multimodal receipt reading endpoint powered by Gemini Pro (protected by Firebase ID Token + rate limit)
  app.post(
    '/api/receipts/analyze',
    aiReceiptLimiter,
    requireFirebaseAuth,
    receiptJsonParser,
    async (req, res) => {
    try {
      const { fileBase64, mimeType, fileName, userPrompt, ordersSummary, previousExtraction } =
        req.body || {};

      if (!fileBase64 || !mimeType) {
        return res.status(400).json({
          success: false,
          error: 'Envie o arquivo do comprovante (PNG, JPG, WebP ou PDF) para análise.',
        });
      }

      const boundedUserPrompt =
        typeof userPrompt === 'string' ? userPrompt.trim().slice(0, 1500) : undefined;
      const boundedOrdersSummary = Array.isArray(ordersSummary)
        ? ordersSummary.slice(0, 40)
        : undefined;

      const result = await analyzeReceiptWithGemini({
        fileBase64,
        mimeType,
        fileName: typeof fileName === 'string' ? fileName.slice(0, 160) : undefined,
        userPrompt: boundedUserPrompt,
        ordersSummary: boundedOrdersSummary,
        previousExtraction,
      });

      return res.json({
        success: true,
        model: result.model,
        extraction: result.extraction,
      });
    } catch (err: any) {
      const rawMessage = err?.message || 'Falha ao analisar comprovante com a IA.';
      const apiStatus = err?.statusCode || err?.status;

      if (apiStatus === 413 || err?.code === 'FILE_TOO_LARGE') {
        return res.status(413).json({
          success: false,
          code: 'FILE_TOO_LARGE',
          error: rawMessage,
        });
      }

      if (apiStatus === 504 || err?.code === 'AI_TIMEOUT') {
        return res.status(504).json({
          success: false,
          code: 'AI_TIMEOUT',
          error: rawMessage,
        });
      }

      if (err?.code === 'MISSING_API_KEY') {
        return res.status(503).json({
          success: false,
          code: 'MISSING_API_KEY',
          error: rawMessage,
        });
      }

      if (apiStatus === 503 || /UNAVAILABLE|high demand|overloaded/i.test(rawMessage)) {
        return res.status(503).json({
          success: false,
          code: 'MODEL_UNAVAILABLE',
          error:
            'O serviço Gemini está com alta demanda temporária. Tente enviar o comprovante novamente em alguns segundos.',
          details: rawMessage,
        });
      }

      if (
        apiStatus === 400 ||
        apiStatus === 403 ||
        /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage)
      ) {
        return res.status(apiStatus === 403 ? 403 : 400).json({
          success: false,
          code: 'API_KEY_ERROR',
          error:
            'Não foi possível autenticar no Gemini Pro. Verifique a chave de API selecionada no painel Settings > Secrets.',
          details: rawMessage,
        });
      }

      if (apiStatus === 429 || /RESOURCE_EXHAUSTED|quota/i.test(rawMessage)) {
        return res.status(429).json({
          success: false,
          code: 'QUOTA_EXCEEDED',
          error:
            'Limite de requisições atingido no Gemini Pro. Verifique o plano/faturamento da chave no painel Settings > Secrets.',
          details: rawMessage,
        });
      }

      console.error('[POST /api/receipts/analyze] Error:', err);
      return res.status(500).json({
        success: false,
        error: `Erro ao processar comprovante: ${rawMessage}`,
      });
    }
  });

  // Backend order dispatch formatting route (protected by Firebase ID Token + rate limit)
  app.post('/api/supplier/format-order', apiLimiter, requireFirebaseAuth, (req, res) => {
    try {
      const { order, customer, supplier } = req.body;
      if (!order) {
        return res.status(400).json({ error: 'Dados do pedido ausentes' });
      }

      const formatted =
        `📦 *PEDIDO #${order.orderNumber}*\n` +
        `👤 *Cliente:* ${customer?.name || order.customerName}\n` +
        `🏢 *Para Fornecedor:* ${supplier?.name || order.supplierName || 'Distribuidora'}\n` +
        `💰 *Valor Total:* R$ ${Number(order.totalAmount || 0).toFixed(2)}\n` +
        `📋 *Itens:* ${order.itemsCount || 0} produto(s)\n` +
        `💳 *Condição:* ${order.paymentTerms || 'A combinar'}`;

      res.json({ success: true, formattedText: formatted });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Storefront checkout intake endpoint (calcula preços no servidor e encaminha para pedidos ou pedidos_vitrine)
  app.post('/api/storefront/orders', storefrontOrderLimiter, async (req, res) => {
    try {
      const body = req.body || {};
      const storeIdRaw = String(body.storeId || SHARED_VITRINE_ID).trim();
      const storeId = /^[a-zA-Z0-9_-]{3,128}$/.test(storeIdRaw) ? storeIdRaw : SHARED_VITRINE_ID;

      const customer = body.customer || {};
      const clientName = String(customer.name || '').trim().slice(0, 120);
      const clientPhone = String(customer.phone || '').trim().slice(0, 30);
      const clientCity = String(customer.city || '').trim().slice(0, 100);
      const deliveryAddress = String(customer.deliveryAddress || '').trim().slice(0, 200);
      const paymentTerms = String(customer.paymentTerms || 'A combinar com fornecedor')
        .trim()
        .slice(0, 80);
      const customerNotes = String(customer.notes || '').trim().slice(0, 600);

      if (!clientName || !clientPhone || !clientCity || !deliveryAddress) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_CUSTOMER',
          error: 'Informe nome, WhatsApp, cidade e local de entrega para concluir o pedido.',
        });
      }

      const rawItems = Array.isArray(body.items) ? body.items : [];
      if (rawItems.length === 0 || rawItems.length > 100) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_ITEMS',
          error: 'O pedido deve conter entre 1 e 100 itens válidos.',
        });
      }

      const catalogMap = await resolveStoreCatalogMap(storeId);
      const verifiedItems: any[] = [];
      let totalPieces = 0;
      let totalDozens = 0;
      let totalAmount = 0;

      for (const rawItem of rawItems) {
        const productId = String(rawItem?.productId || '').trim();
        const quantity = Number(rawItem?.quantity);
        if (!productId || !Number.isFinite(quantity) || quantity <= 0 || quantity > 5000) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_ITEM_QUANTITY',
            error: 'Quantidade ou produto inválido no carrinho.',
          });
        }

        const product = catalogMap.get(productId);
        if (!product || product.status !== 'active') {
          return res.status(400).json({
            success: false,
            code: 'PRODUCT_NOT_FOUND',
            error: `Produto "${productId}" não está disponível no catálogo atual.`,
          });
        }

        const requestedUnitRaw = String(rawItem?.unit || product.salesUnit || 'duzia').trim();
        const targetUnit =
          requestedUnitRaw === 'unidade' ||
          requestedUnitRaw === 'dezena' ||
          requestedUnitRaw === 'duzia'
            ? requestedUnitRaw
            : product.salesUnit === 'unidade' || product.salesUnit === 'dezena'
            ? product.salesUnit
            : 'duzia';

        const basePrice =
          product.isPromotion && product.promoPrice && product.promoPrice > 0
            ? Number(product.promoPrice)
            : Number(product.lojistaPrice ?? product.salePrice ?? 0);

        if (!Number.isFinite(basePrice) || basePrice <= 0) {
          return res.status(400).json({
            success: false,
            code: 'INVALID_PRODUCT_PRICE',
            error: `Produto "${product.name}" está sem preço ativo na vitrine.`,
          });
        }

        const { unitPrice, packQuantity, pricingBasis } = computeStorefrontUnitPrice(
          product,
          basePrice,
          targetUnit
        );
        const pieces = Math.round(quantity * packQuantity);
        const subtotal = Number((quantity * unitPrice).toFixed(2));
        const pricePerPiece =
          packQuantity > 0 ? Number((unitPrice / packQuantity).toFixed(2)) : unitPrice;
        const pricePerDozen = Number((pricePerPiece * 12).toFixed(2));

        verifiedItems.push({
          productId: product.id,
          code: product.code,
          name: product.name,
          unit: targetUnit,
          packQuantity,
          quantity,
          totalPieces: pieces,
          pricingBasis,
          pricePerPiece,
          pricePerDozen,
          unitPrice,
          subtotal,
          priceTier: 'lojista',
        });

        totalPieces += pieces;
        if (targetUnit === 'duzia') {
          totalDozens += quantity;
        }
        totalAmount = Number((totalAmount + subtotal).toFixed(2));
      }

      if (totalAmount <= 0 || totalAmount > 1000000) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_TOTAL',
          error: 'Valor total do pedido fora dos limites permitidos.',
        });
      }

      const nowIso = new Date().toISOString();
      const todayIso = nowIso.slice(0, 10);
      const submissionId = `vit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const combinedNotes = [
        'Pedido realizado pelo cliente no Site de Vendas.',
        customerNotes ? `Obs: ${customerNotes}` : '',
      ]
        .filter(Boolean)
        .join(' ')
        .slice(0, 800);

      // Tenta gravar diretamente em `pedidos` se o chamador for membro autenticado da equipe
      const authHeader = String(req.headers.authorization || '');
      const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
      if (bearerMatch && bearerMatch[1]) {
        const idToken = bearerMatch[1].trim();
        try {
          const decoded = await adminAuth.verifyIdToken(idToken);
          const email = String(decoded.email || '').trim().toLowerCase();
          if (decoded.email_verified !== false && email) {
            let isTeam = email === BOOTSTRAP_ADMIN_EMAIL;
            if (!isTeam) {
              const memberDoc = await firestoreGetDocRest('equipe_membros', email, idToken);
              isTeam = Boolean(memberDoc?.active === true);
            }
            if (isTeam) {
              const reservedNum = await firestoreReserveNextOrderNumberRest(idToken, nowIso);
              let nextOrderNum = reservedNum;
              const usedAtomicReservation = reservedNum !== null;
              if (nextOrderNum === null) {
                const metaDoc = await firestoreGetDocRest(
                  'workspace_meta',
                  SHARED_WORKSPACE_ID,
                  idToken
                );
                nextOrderNum = Math.max(1000, Number(metaDoc?.lastOrderNumber || 1000)) + 1;
              }
              const orderId = `ped_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
              const isExcursionDelivery = isExcursionDeliveryLocation(deliveryAddress);
              const directOrder = {
                id: orderId,
                userId: decoded.uid,
                workspaceId: SHARED_WORKSPACE_ID,
                updatedByUid: decoded.uid,
                updatedByEmail: email,
                updatedByName: String(decoded.name || email),
                source: 'vitrine',
                storefrontSubmissionId: submissionId,
                orderNumber: String(nextOrderNum),
                orderDate: todayIso,
                clientShortName: clientName,
                clientName,
                clientPhone,
                clientCity,
                representativeCompany: 'Seu Fornecedor',
                supplierName: 'Importador',
                deliveryAddress,
                deliveryAddressText: `${deliveryAddress} - ${clientCity}`,
                items: verifiedItems,
                itemsCount: verifiedItems.length,
                totalDozens,
                totalPieces,
                subtotalAmount: totalAmount,
                totalAmount,
                ...(isExcursionDelivery
                  ? {
                      operationalCost: EXCURSION_OPERATIONAL_FEE,
                      operationalCostCategory: EXCURSION_OPERATIONAL_FEE_CATEGORY,
                      operationalCostNotes: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
                    }
                  : {}),
                priceTier: 'lojista',
                orderStatus: 'registrado',
                status: 'draft',
                financialStatus: 'a_conferir',
                clientPaymentStatus: 'a_conferir',
                commissionType: 'margin',
                commissionStatus: 'nao_configurada',
                reconciliationStatus: 'pendente',
                paymentTerms,
                notes: combinedNotes,
                statusHistory: [
                  {
                    status: 'registrado',
                    label: 'Registrado',
                    timestamp: nowIso,
                    notes: 'Pedido recebido pelo Site de Vendas.',
                    userName: String(decoded.name || 'Site de Vendas'),
                  },
                ],
                createdAt: nowIso,
                updatedAt: nowIso,
              };

              const createdDirect = await firestoreCreateDocRest(
                'pedidos',
                orderId,
                directOrder,
                idToken
              );
              if (createdDirect.ok) {
                if (!usedAtomicReservation) {
                  await firestorePatchDocRest(
                    'workspace_meta',
                    SHARED_WORKSPACE_ID,
                    {
                      workspaceId: SHARED_WORKSPACE_ID,
                      lastOrderNumber: nextOrderNum,
                      updatedAt: nowIso,
                    },
                    idToken
                  ).catch(() => {});
                }

                return res.status(201).json({
                  success: true,
                  mode: 'direct_panel',
                  submissionId,
                  order: directOrder,
                });
              }
            }
          }
        } catch {
          // Segue para fila pública `pedidos_vitrine` se o token falhar ou expirar
        }
      }

      // Fluxo público (cliente sem login): valida e grava na fila `pedidos_vitrine`
      const intakePayload = {
        id: submissionId,
        workspaceId: SHARED_WORKSPACE_ID,
        storeId,
        status: 'pendente',
        clientName,
        clientPhone,
        clientCity,
        deliveryAddress,
        paymentTerms,
        notes: combinedNotes,
        items: verifiedItems,
        totalPieces,
        totalDozens,
        totalAmount,
        createdAt: nowIso,
      };

      const intakeRes = await firestoreCreateDocRest('pedidos_vitrine', submissionId, intakePayload);
      if (!intakeRes.ok) {
        console.error('[POST /api/storefront/orders] Firestore intake failed:', intakeRes.status, intakeRes.errorText);
        return res.status(intakeRes.status === 429 ? 429 : 502).json({
          success: false,
          code: intakeRes.status === 429 ? 'QUOTA_EXCEEDED' : 'INTAKE_FAILED',
          error:
            intakeRes.status === 429
              ? 'Limite temporário do banco de dados atingido. Finalize o envio pelo WhatsApp.'
              : 'Não foi possível registrar o pedido no servidor. Tente novamente ou envie pelo WhatsApp.',
        });
      }

      const isExcursionDelivery = isExcursionDeliveryLocation(deliveryAddress);
      const previewOrder = {
        id: submissionId,
        userId: 'cliente_vitrine',
        workspaceId: SHARED_WORKSPACE_ID,
        source: 'vitrine',
        storefrontSubmissionId: submissionId,
        orderNumber: `VIT-${submissionId.slice(-5).toUpperCase()}`,
        orderDate: todayIso,
        clientShortName: clientName,
        clientName,
        clientPhone,
        clientCity,
        representativeCompany: 'Seu Fornecedor',
        supplierName: 'Importador',
        deliveryAddress,
        deliveryAddressText: `${deliveryAddress} - ${clientCity}`,
        items: verifiedItems,
        itemsCount: verifiedItems.length,
        totalDozens,
        totalPieces,
        subtotalAmount: totalAmount,
        totalAmount,
        ...(isExcursionDelivery
          ? {
              operationalCost: EXCURSION_OPERATIONAL_FEE,
              operationalCostCategory: EXCURSION_OPERATIONAL_FEE_CATEGORY,
              operationalCostNotes: EXCURSION_OPERATIONAL_FEE_DESCRIPTION,
            }
          : {}),
        priceTier: 'lojista',
        orderStatus: 'registrado',
        financialStatus: 'a_conferir',
        paymentTerms,
        notes: combinedNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      return res.status(201).json({
        success: true,
        mode: 'queued_for_panel',
        submissionId,
        order: previewOrder,
      });
    } catch (err: any) {
      console.error('[POST /api/storefront/orders] Error:', err);
      return res.status(500).json({
        success: false,
        error: err?.message || 'Erro interno ao processar pedido da vitrine.',
      });
    }
  });

  // Fallback if OS Share Target hits Express before Service Worker claims the client
  app.post('/share-target', (_req, res) => {
    return res.redirect(303, '/?shared_receipt=sw_fallback');
  });

  const httpServer = http.createServer(app);

  // In production, serve the built Vite app with long-lived immutable cache for hashed assets; in dev, mount Vite middleware
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    const cachedDistIndexHtml = fs.existsSync(distIndexPath)
      ? fs.readFileSync(distIndexPath, 'utf8')
      : '';
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: '1h',
        index: false,
      })
    );
    app.get('*', async (req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      if (cachedDistIndexHtml) {
        const html = await renderStorefrontHtmlWithMeta(req, cachedDistIndexHtml);
        return res.type('html').send(html);
      }
      return res.sendFile(distIndexPath);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.get('/', async (req, res, next) => {
      const rawLoja = typeof req.query.loja === 'string' ? req.query.loja.trim() : '';
      if (!rawLoja) return next();
      try {
        const indexPath = path.join(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const withMeta = await renderStorefrontHtmlWithMeta(req, transformed);
        res.setHeader('Cache-Control', 'no-cache');
        return res.status(200).type('html').send(withMeta);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        return next(err);
      }
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`[Meu Controle de Vendas] Servidor rodando em http://0.0.0.0:${PORT}`);
  });
}

startServer();
