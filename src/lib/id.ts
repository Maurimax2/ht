/**
 * Sortable, collision-resistant local IDs.
 *
 * The timestamp prefix means IDs sort chronologically, which keeps IndexedDB
 * index scans on primary keys naturally ordered by creation. `crypto` is used
 * when available and falls back to `Math.random` so the app still works in
 * older WebViews.
 */
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

function randomSuffix(length: number): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(length);
    cryptoObj.getRandomValues(bytes);
    let out = '';
    for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
    return out;
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return out;
}

export function newId(prefix = ''): string {
  const stamp = Date.now().toString(36).padStart(9, '0');
  return `${prefix}${stamp}${randomSuffix(8)}`;
}
