import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ImagePreparationError,
  MAX_IMAGE_UPLOAD_BYTES,
  prepareReceiptImage,
} from '../image';

function setupCanvasMocks(blobSizesByAttempt: number[]) {
  const createObjectURL = vi.fn(() => 'blob:mock-url');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL,
    revokeObjectURL,
  });

  class MockImage {
    naturalWidth = 3200;
    naturalHeight = 2400;
    width = 3200;
    height = 2400;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  vi.stubGlobal('Image', MockImage);

  let attempt = 0;
  const ctx = {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '#ffffff',
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
    const size =
      blobSizesByAttempt[Math.min(attempt, blobSizesByAttempt.length - 1)] ?? 0;
    attempt += 1;
    cb(new Blob([new Uint8Array(size)], { type: 'image/jpeg' }));
  });

  return { createObjectURL, revokeObjectURL, getAttempts: () => attempt };
}

describe('prepareReceiptImage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects unsupported MIME types', async () => {
    const pdf = new File(['%PDF-1.4'], 'bill.pdf', { type: 'application/pdf' });
    await expect(prepareReceiptImage(pdf)).rejects.toMatchObject({
      name: 'ImagePreparationError',
      code: 'UNSUPPORTED_TYPE',
    });
  });

  it('passes through valid images already smaller than 4 MB', async () => {
    const small = new File([new Uint8Array(1024)], 'receipt.jpg', {
      type: 'image/jpeg',
    });
    const out = await prepareReceiptImage(small);
    expect(out).toBe(small);
  });

  it('compresses a >= 4 MB image via multi-step canvas JPEG attempts', async () => {
    const mocks = setupCanvasMocks([
      MAX_IMAGE_UPLOAD_BYTES + 200_000, // attempt 1 still >= 4 MB
      Math.floor(MAX_IMAGE_UPLOAD_BYTES * 0.5), // attempt 2 succeeds < 4 MB
    ]);

    const large = new File(
      [new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 512)],
      'receipt-photo.png',
      { type: 'image/png' }
    );
    const out = await prepareReceiptImage(large);

    expect(out.type).toBe('image/jpeg');
    expect(out.name).toBe('receipt-photo.jpg');
    expect(out.size).toBeLessThan(MAX_IMAGE_UPLOAD_BYTES);
    expect(mocks.getAttempts()).toBe(2);
    expect(mocks.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('throws TOO_LARGE when every canvas compression attempt remains >= 4 MB', async () => {
    const mocks = setupCanvasMocks([MAX_IMAGE_UPLOAD_BYTES + 1024]);
    const large = new File(
      [new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 2048)],
      'uncompressible.jpg',
      { type: 'image/jpeg' }
    );

    await expect(prepareReceiptImage(large)).rejects.toMatchObject({
      name: 'ImagePreparationError',
      code: 'TOO_LARGE',
    });
    expect(mocks.getAttempts()).toBeGreaterThan(1);
    expect(mocks.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('throws ImagePreparationError when image decoding fails', async () => {
    const large = new File(
      [new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 1024)],
      'broken.jpg',
      { type: 'image/jpeg' }
    );
    await expect(prepareReceiptImage(large)).rejects.toBeInstanceOf(
      ImagePreparationError
    );
  });
});
