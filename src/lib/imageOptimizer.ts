/**
 * Utilitário de otimização de imagens para catálogo e vitrine.
 * Redimensiona progressivamente em alta nitidez (imageSmoothingQuality = 'high')
 * e converte para WebP/JPEG leve sem perda visual perceptível.
 */

export type ImageOptimizePreset = 'product' | 'banner' | 'receipt';

const PRESET_CONFIG: Record<
  ImageOptimizePreset,
  { maxWidth: number; maxHeight: number; quality: number; maxDataUrlChars: number }
> = {
  product: {
    maxWidth: 1200,
    maxHeight: 1200,
    quality: 0.88,
    maxDataUrlChars: 170_000,
  },
  banner: {
    maxWidth: 1600,
    maxHeight: 900,
    quality: 0.86,
    maxDataUrlChars: 240_000,
  },
  receipt: {
    maxWidth: 1600,
    maxHeight: 1600,
    quality: 0.86,
    maxDataUrlChars: 220_000,
  },
};

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao carregar o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Redimensiona uma imagem em degraus (step-down) quando a redução > 2x
 * para preservar máxima nitidez em tecidos, estampas e detalhes do produto.
 */
function renderHighQualityCanvas(
  img: HTMLImageElement,
  targetW: number,
  targetH: number
): HTMLCanvasElement {
  let curW = img.naturalWidth || img.width;
  let curH = img.naturalHeight || img.height;

  let canvas = document.createElement('canvas');
  canvas.width = curW;
  canvas.height = curH;
  const firstCtx = canvas.getContext('2d');
  if (!firstCtx) return canvas;
  firstCtx.imageSmoothingEnabled = true;
  firstCtx.imageSmoothingQuality = 'high';
  firstCtx.drawImage(img, 0, 0, curW, curH);

  // Step-down halving para evitar serrilhado e preservar nitidez
  while (curW * 0.5 > targetW * 1.25 && curH * 0.5 > targetH * 1.25) {
    const nextW = Math.max(targetW, Math.round(curW * 0.5));
    const nextH = Math.max(targetH, Math.round(curH * 0.5));
    const stepCanvas = document.createElement('canvas');
    stepCanvas.width = nextW;
    stepCanvas.height = nextH;
    const stepCtx = stepCanvas.getContext('2d');
    if (!stepCtx) break;
    stepCtx.imageSmoothingEnabled = true;
    stepCtx.imageSmoothingQuality = 'high';
    stepCtx.drawImage(canvas, 0, 0, curW, curH, 0, 0, nextW, nextH);
    canvas = stepCanvas;
    curW = nextW;
    curH = nextH;
  }

  if (curW === targetW && curH === targetH) return canvas;

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = targetW;
  finalCanvas.height = targetH;
  const finalCtx = finalCanvas.getContext('2d');
  if (finalCtx) {
    finalCtx.imageSmoothingEnabled = true;
    finalCtx.imageSmoothingQuality = 'high';
    finalCtx.drawImage(canvas, 0, 0, curW, curH, 0, 0, targetW, targetH);
  }
  return finalCanvas;
}

export function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string } {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const base64 = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binaryStr = atob(base64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
  };
}

export async function optimizeImageFile(
  file: File,
  preset: ImageOptimizePreset = 'product'
): Promise<{ dataUrl: string; blob: Blob; mimeType: string; width: number; height: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('A imagem deve ter no máximo 15MB.');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  const cfg = PRESET_CONFIG[preset];
  const scale = Math.min(1, cfg.maxWidth / Math.max(1, srcW), cfg.maxHeight / Math.max(1, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = renderHighQualityCanvas(img, targetW, targetH);

  // Tenta WebP primeiro (melhor nitidez por KB); fallback para JPEG
  const mimeCandidates = ['image/webp', 'image/jpeg'];
  for (const mime of mimeCandidates) {
    let quality = cfg.quality;
    while (quality >= 0.62) {
      const encoded = canvas.toDataURL(mime, quality);
      if (encoded.startsWith(`data:${mime}`) && encoded.length <= cfg.maxDataUrlChars) {
        const { blob, mimeType } = dataUrlToBlob(encoded);
        return { dataUrl: encoded, blob, mimeType, width: targetW, height: targetH };
      }
      quality -= 0.08;
    }
  }

  // Último fallback se ainda for grande: redimensiona um nível abaixo mantendo nitidez
  const fallbackCanvas = renderHighQualityCanvas(
    img,
    Math.round(targetW * 0.75),
    Math.round(targetH * 0.75)
  );
  const fallbackUrl = fallbackCanvas.toDataURL('image/jpeg', 0.8);
  const { blob, mimeType } = dataUrlToBlob(fallbackUrl);
  return {
    dataUrl: fallbackUrl,
    blob,
    mimeType,
    width: fallbackCanvas.width,
    height: fallbackCanvas.height,
  };
}
