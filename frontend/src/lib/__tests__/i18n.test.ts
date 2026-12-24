import { describe, expect, it } from 'vitest';
import { COPY } from '../i18n';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('i18n key parity', () => {
  it('keeps identical nested keys across en, hi, and ta', () => {
    const enKeys = collectKeys(COPY.en as unknown as Record<string, unknown>);
    const hiKeys = collectKeys(COPY.hi as unknown as Record<string, unknown>);
    const taKeys = collectKeys(COPY.ta as unknown as Record<string, unknown>);

    expect(hiKeys).toEqual(enKeys);
    expect(taKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(40);
  });
});
