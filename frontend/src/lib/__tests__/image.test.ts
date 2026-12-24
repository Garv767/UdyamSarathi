import { describe, expect, it } from 'vitest';
import {
  ImagePreparationError,
  MAX_IMAGE_UPLOAD_BYTES,
  prepareReceiptImage,
} from '../image';

describe('prepareReceiptImage', () => {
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

  it('throws ImagePreparationError when >= 4 MB image cannot be compressed in environment without canvas decoder', async () => {
    const bigBytes = new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 1024);
    const large = new File([bigBytes], 'huge.jpg', { type: 'image/jpeg' });
    await expect(prepareReceiptImage(large)).rejects.toBeInstanceOf(
      ImagePreparationError
    );
  });
});
