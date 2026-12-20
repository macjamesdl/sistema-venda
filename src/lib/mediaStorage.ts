import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import {
  auth,
  db,
  storage,
  isFirestoreQuotaError,
  isFirestoreWritesPausedForQuota,
  markFirestoreQuotaExhausted,
  sanitizeFirestoreData,
} from './firebase';
import { dataUrlToBlob, ImageOptimizePreset, optimizeImageFile } from './imageOptimizer';
import { SHARED_WORKSPACE_ID } from './workspace';

export type MediaFolder = 'products' | 'banners' | 'receipts';

export interface MediaUploadResult {
  url: string;
  width?: number;
  height?: number;
  storageType: 'firebase_storage' | 'firestore_media' | 'inline';
}

const STORAGE_UPLOAD_TIMEOUT_MS = 6500;
const FIRESTORE_MEDIA_TIMEOUT_MS = 6500;
const MAX_FIRESTORE_BASE64_LENGTH = 700_000;

function sanitizeSlug(raw: string): string {
  return (raw || 'item')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 48);
}

function getExtFromMime(mimeType: string): string {
  const m = (mimeType || '').toLowerCase();
  if (m === 'image/webp') return 'webp';
  if (m === 'image/png') return 'png';
  if (m === 'application/pdf') return 'pdf';
  return 'jpg';
}

function extractRawBase64(dataUrl: string): string {
  const idx = dataUrl.indexOf(',');
  return idx >= 0 ? dataUrl.slice(idx + 1).trim() : dataUrl.trim();
}

function readRawFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo selecionado.'));
    reader.readAsDataURL(file);
  });
}

async function tryUploadToFirebaseStorage(
  blob: Blob,
  mimeType: string,
  folder: MediaFolder,
  objectName: string
): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    const storageRef = ref(storage, `workspaces/${SHARED_WORKSPACE_ID}/${folder}/${objectName}`);
    const uploadTask = uploadBytes(storageRef, blob, {
      contentType: mimeType,
      cacheControl: 'public,max-age=31536000',
    }).then(() => getDownloadURL(storageRef));

    const url = await Promise.race([
      uploadTask,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), STORAGE_UPLOAD_TIMEOUT_MS)),
    ]);
    return url || null;
  } catch {
    return null;
  }
}

async function trySaveToFirestoreMediaStore(
  dataUrl: string,
  mimeType: string,
  folder: MediaFolder,
  mediaId: string
): Promise<string | null> {
  if (!auth.currentUser || isFirestoreWritesPausedForQuota()) return null;

  const rawBase64 = extractRawBase64(dataUrl);
  if (!rawBase64 || rawBase64.length > MAX_FIRESTORE_BASE64_LENGTH) {
    return null;
  }

  try {
    const mediaPayload = sanitizeFirestoreData({
      id: mediaId,
      workspaceId: SHARED_WORKSPACE_ID,
      userId: auth.currentUser.uid,
      folder,
      mimeType,
      dataBase64: rawBase64,
      sizeBytes: rawBase64.length,
      createdAt: new Date().toISOString(),
    });

    let completed = false;
    await Promise.race([
      setDoc(doc(db, 'midias', mediaId), mediaPayload).then(() => {
        completed = true;
      }),
      new Promise<void>((resolve) => setTimeout(resolve, FIRESTORE_MEDIA_TIMEOUT_MS)),
    ]);

    return completed ? `/api/media/${mediaId}` : null;
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      markFirestoreQuotaExhausted();
    }
    return null;
  }
}

/**
 * Faz upload de imagens (produtos/banners/comprovantes) ou PDFs (comprovantes)
 * tentando primeiro o Firebase Storage CDN e usando fallback automático para
 * a coleção isolada `midias` servida via `/api/media/:id` — evitando Base64 nos documentos principais.
 */
export async function uploadMediaAsset(
  file: File,
  options: {
    folder: MediaFolder;
    itemId?: string;
    preset?: ImageOptimizePreset;
  }
): Promise<MediaUploadResult> {
  const isImage = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf';

  if (!isImage && !isPdf) {
    throw new Error('Formato não suportado. Envie imagem (JPG, PNG, WebP) ou PDF.');
  }

  let dataUrl = '';
  let blob: Blob;
  let mimeType = file.type;
  let width: number | undefined;
  let height: number | undefined;

  if (isImage) {
    const optimized = await optimizeImageFile(file, options.preset || 'product');
    dataUrl = optimized.dataUrl;
    blob = optimized.blob;
    mimeType = optimized.mimeType;
    width = optimized.width;
    height = optimized.height;
  } else {
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('O comprovante PDF deve ter no máximo 5 MB.');
    }
    blob = file;
    dataUrl = await readRawFileAsDataUrl(file);
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const slug = sanitizeSlug(options.itemId || options.folder);
  const ext = getExtFromMime(mimeType);
  const mediaId = `med_${slug}_${Date.now()}_${rand}`;
  const objectName = `${mediaId}.${ext}`;

  // 1. Tentativa primária: Firebase Storage CDN
  const storageUrl = await tryUploadToFirebaseStorage(blob, mimeType, options.folder, objectName);
  if (storageUrl) {
    return { url: storageUrl, width, height, storageType: 'firebase_storage' };
  }

  // 2. Fallback resiliente: documento dedicado em `midias/{mediaId}` servido por `/api/media/:id`
  if (isPdf && extractRawBase64(dataUrl).length > MAX_FIRESTORE_BASE64_LENGTH) {
    throw new Error(
      'Este PDF é muito grande para envio direto (limite ~500 KB sem Firebase Storage ativo). Envie uma foto/print do comprovante.'
    );
  }

  const proxyUrl = await trySaveToFirestoreMediaStore(dataUrl, mimeType, options.folder, mediaId);
  if (proxyUrl) {
    return { url: proxyUrl, width, height, storageType: 'firestore_media' };
  }

  // 3. Fallback offline: mantém dataUrl somente para não bloquear o trabalho sem internet
  return { url: dataUrl, width, height, storageType: 'inline' };
}

/**
 * Converte uma imagem Base64 (`data:...`) já existente para URL persistente
 * (Firebase Storage ou `/api/media/:id`), mantendo URLs já curtas intactas.
 */
export async function migrateDataUrlToMediaUrl(
  maybeDataUrl: string | undefined,
  folder: MediaFolder,
  itemId: string
): Promise<string | undefined> {
  if (!maybeDataUrl) return undefined;
  if (!maybeDataUrl.startsWith('data:')) return maybeDataUrl;
  if (!auth.currentUser || isFirestoreWritesPausedForQuota()) return maybeDataUrl;

  try {
    const { blob, mimeType } = dataUrlToBlob(maybeDataUrl);
    const rand = Math.random().toString(36).slice(2, 7);
    const slug = sanitizeSlug(itemId);
    const ext = getExtFromMime(mimeType);
    const mediaId = `med_${slug}_${Date.now()}_${rand}`;

    const storageUrl = await tryUploadToFirebaseStorage(blob, mimeType, folder, `${mediaId}.${ext}`);
    if (storageUrl) return storageUrl;

    const proxyUrl = await trySaveToFirestoreMediaStore(maybeDataUrl, mimeType, folder, mediaId);
    if (proxyUrl) return proxyUrl;
  } catch {
    // ignore migration error and preserve original
  }
  return maybeDataUrl;
}

export function extractMediaIdFromUrl(url?: string): string | null {
  if (!url) return null;
  const match = String(url).trim().match(/^\/api\/media\/([a-zA-Z0-9_-]{6,128})$/);
  return match ? match[1] : null;
}

/**
 * Remove mídia órfã em `midias/{mediaId}` ao substituir foto ou excluir registro,
 * preservando a cota gratuita de 1 GiB do Firestore.
 */
export async function deleteMediaByUrl(url?: string): Promise<void> {
  const mediaId = extractMediaIdFromUrl(url);
  if (!mediaId || !auth.currentUser || isFirestoreWritesPausedForQuota()) return;
  try {
    await deleteDoc(doc(db, 'midias', mediaId));
  } catch {
    // Best-effort cleanup; ignore permission/network errors
  }
}

/**
 * Carrega comprovante protegido via /api/media/:id enviando o Firebase ID Token.
 */
export async function fetchProtectedMediaBlobUrl(
  url: string
): Promise<{ objectUrl: string; mimeType: string }> {
  const headers: Record<string, string> = {};
  if (auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(
      res.status === 401 || res.status === 403
        ? 'Acesso restrito. Entre com uma conta da equipe para visualizar este comprovante.'
        : 'Não foi possível carregar o comprovante.'
    );
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  return { objectUrl, mimeType: blob.type || 'application/octet-stream' };
}
