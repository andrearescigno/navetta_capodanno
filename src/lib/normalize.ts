/** Trim and collapse internal whitespace; null unless 2–60 characters. */
export function cleanName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ');
  return name.length >= 2 && name.length <= 60 ? name : null;
}

/** Trim and collapse internal whitespace; null unless 5–120 characters. */
export function cleanAddress(raw: string): string | null {
  const address = raw.trim().replace(/\s+/g, ' ');
  return address.length >= 5 && address.length <= 120 ? address : null;
}

/** Key used to detect duplicates: cleaned, lower-cased, accents preserved. */
export function nameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Normalise a phone number to +<digits>. Bare numbers are Italian (+39).
 * Returns null unless Italian numbers have exactly 10 digits, foreign ones 8–15 with the prefix.
 */
export function normalizePhone(raw: string): string | null {
  let p = raw.replace(/[\s\-.()]/g, '');
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (!p.startsWith('+')) p = (/^39\d{10}$/.test(p) ? '+' : '+39') + p; // 12 digits: 39 is already the prefix
  return (p.startsWith('+39') ? /^\+39\d{10}$/ : /^\+\d{8,15}$/).test(p) ? p : null;
}
