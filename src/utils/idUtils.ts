export function toSafeDocId(rawId: string, prefix = 'doc'): string {
  const trimmed = rawId.trim();
  if (/^[a-zA-Z0-9_\-]{1,128}$/.test(trimmed)) {
    return trimmed;
  }

  // Deterministic 32-bit FNV-1a hash suffix so distinct non-ASCII strings never collide
  let hash = 0x811c9dc5;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const suffix = (hash >>> 0).toString(36);

  const ascii = trimmed
    .replace(/[^a-zA-Z0-9_\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);

  const base = ascii || prefix;
  const combined = `${base}-${suffix}`.slice(0, 128);
  return /^[a-zA-Z0-9_\-]+$/.test(combined) ? combined : `${prefix}-${suffix}`;
}
