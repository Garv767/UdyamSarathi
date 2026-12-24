const STORAGE_KEY = 'us_workspace_id';
const WORKSPACE_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{2,47}$/;

export function isValidWorkspaceId(value: string): boolean {
  return WORKSPACE_RE.test(value.trim());
}

export function generateShopCode(prefix = 'SHOP'): string {
  const cleanPrefix = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10) || 'SHOP';
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${cleanPrefix}-${suffix}`;
}

export function getOrCreateWorkspaceId(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    const existing = window.localStorage.getItem(STORAGE_KEY);
    if (existing && isValidWorkspaceId(existing)) {
      return existing.toUpperCase();
    }
    const created = generateShopCode('UDYAM');
    window.localStorage.setItem(STORAGE_KEY, created);
    return created;
  } catch {
    return 'default';
  }
}

export function setWorkspaceId(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (!isValidWorkspaceId(normalized)) {
    throw new Error(
      'Shop Code must be 3–48 characters using letters, numbers, hyphens, or underscores.'
    );
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}
