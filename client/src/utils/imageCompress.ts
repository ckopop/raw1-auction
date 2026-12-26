export interface CompressedImageResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Resizes large phone photos to <= 1600px on the longest edge and encodes to crisp WebP
 * (with JPEG fallback) so multi-angle 1-of-1 uploads stay blazing fast over mobile networks.
 */
export async function compressDropImage(
  file: File,
  maxDimension = 1600
): Promise<CompressedImageResult> {
  const originalBytes = file.size;

  // Skip SVGs, animated GIFs, or already-tiny images
  if (
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif' ||
    originalBytes <= 110 * 1024
  ) {
    return { file, originalBytes, compressedBytes: originalBytes };
  }

  try {
    const img = await loadImageElement(file);
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return { file, originalBytes, compressedBytes: originalBytes };

    const scale = Math.min(1, maxDimension / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { file, originalBytes, compressedBytes: originalBytes };

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WebP for best quality/size; fallback to JPEG
    let blob = await canvasToBlob(canvas, 'image/webp', 0.82);
    let ext = 'webp';
    let mime = 'image/webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.84);
      ext = 'jpg';
      mime = 'image/jpeg';
    }

    if (!blob || blob.size >= originalBytes) {
      return { file, originalBytes, compressedBytes: originalBytes };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'piece';
    const compressedFile = new File([blob], `${baseName}.${ext}`, {
      type: mime,
      lastModified: Date.now(),
    });
    return {
      file: compressedFile,
      originalBytes,
      compressedBytes: compressedFile.size,
    };
  } catch {
    return { file, originalBytes, compressedBytes: originalBytes };
  }
}

export async function compressDropImages(files: File[]): Promise<{
  files: File[];
  originalTotal: number;
  compressedTotal: number;
}> {
  const results = await Promise.all(files.map((f) => compressDropImage(f)));
  return {
    files: results.map((r) => r.file),
    originalTotal: results.reduce((s, r) => s + r.originalBytes, 0),
    compressedTotal: results.reduce((s, r) => s + r.compressedBytes, 0),
  };
}
