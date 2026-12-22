export const MAX_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export type ImagePreparationErrorCode = 'UNSUPPORTED_TYPE' | 'TOO_LARGE';

export class ImagePreparationError extends Error {
  readonly code: ImagePreparationErrorCode;

  constructor(code: ImagePreparationErrorCode, message: string) {
    super(message);
    this.name = 'ImagePreparationError';
    this.code = code;
  }
}

const COMPRESSION_ATTEMPTS: Array<{ maxDim: number; quality: number }> = [
  { maxDim: 1800, quality: 0.85 },
  { maxDim: 1800, quality: 0.72 },
  { maxDim: 1800, quality: 0.58 },
  { maxDim: 1280, quality: 0.65 },
  { maxDim: 1280, quality: 0.5 },
  { maxDim: 960, quality: 0.45 },
];

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode image'));
    };
    img.src = objectUrl;
  });
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

function toJpegFilename(originalName: string): string {
  const base = originalName.replace(/\.[^/.]+$/, '') || 'receipt';
  return `${base}.jpg`;
}

/**
 * Validate receipt image type and ensure size is strictly under 4 MB.
 * Files >= 4 MB are compressed client-side via canvas; if compression still
 * cannot bring the image under 4 MB, an ImagePreparationError('TOO_LARGE') is thrown.
 */
export async function prepareReceiptImage(file: File): Promise<File> {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new ImagePreparationError(
      'UNSUPPORTED_TYPE',
      'Unsupported file type. Please upload a JPEG, PNG, or WebP image.'
    );
  }

  if (file.size < MAX_IMAGE_UPLOAD_BYTES) {
    return file;
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageElement(file);
  } catch {
    throw new ImagePreparationError(
      'TOO_LARGE',
      'Image is 4 MB or larger and could not be compressed. Please choose a smaller photo.'
    );
  }

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;
  if (!naturalWidth || !naturalHeight) {
    throw new ImagePreparationError(
      'TOO_LARGE',
      'Image is 4 MB or larger and could not be compressed. Please choose a smaller photo.'
    );
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new ImagePreparationError(
      'TOO_LARGE',
      'Image is 4 MB or larger and could not be compressed in this browser. Please choose a smaller photo.'
    );
  }

  for (const { maxDim, quality } of COMPRESSION_ATTEMPTS) {
    const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    canvas.width = targetWidth;
    canvas.height = targetHeight;
    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await canvasToJpegBlob(canvas, quality);
    if (blob && blob.size > 0 && blob.size < MAX_IMAGE_UPLOAD_BYTES) {
      return new File([blob], toJpegFilename(file.name), {
        type: 'image/jpeg',
        lastModified: file.lastModified,
      });
    }
  }

  throw new ImagePreparationError(
    'TOO_LARGE',
    'Image could not be compressed below 4 MB. Please choose a smaller photo.'
  );
}
