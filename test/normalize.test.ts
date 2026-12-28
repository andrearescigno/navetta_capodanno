import { describe, expect, it } from 'vitest';
import { cleanName, nameKey, normalizePhone, cleanAddress } from '../src/lib/normalize';

describe('normalizePhone', () => {
  it('adds +39 to bare Italian numbers', () => {
    expect(normalizePhone('338 123 4567')).toBe('+393381234567');
  });
  it('strips dashes, dots, parentheses and spaces', () => {
    expect(normalizePhone('+39 338-123-4567')).toBe('+393381234567');
    expect(normalizePhone('0039 (338) 123.4567')).toBe('+393381234567');
  });
  it('does not repeat the 39 prefix written without +', () => {
    expect(normalizePhone('39 338 123 4567')).toBe('+393381234567');
    expect(normalizePhone('393 123 4567')).toBe('+393931234567'); // 393 is also a mobile prefix
  });
  it('wants exactly 10 digits for Italian numbers, however they are written', () => {
    for (const p of ['12345678', '338 123 456', '338 123 45678', '+39 338 123 456', '0039 338 123 45678', '39 338 123 456']) {
      expect(normalizePhone(p), p).toBeNull();
    }
  });
  it('keeps foreign numbers', () => {
    expect(normalizePhone('+41 79 123 45 67')).toBe('+41791234567');
  });
  it('rejects too short or non-numeric input', () => {
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('ciao')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('+39 338 abc 4567')).toBeNull();
  });
});

describe('cleanName / nameKey', () => {
  it('trims and collapses spaces', () => {
    expect(cleanName('  Marco   Rossi ')).toBe('Marco Rossi');
  });
  it('rejects blank and too long names', () => {
    expect(cleanName(' ')).toBeNull();
    expect(cleanName('a')).toBeNull();
    expect(cleanName('a'.repeat(61))).toBeNull();
    expect(cleanName('a'.repeat(60))).toBe('a'.repeat(60));
  });
  it('compares names ignoring case and spacing, keeping accents', () => {
    expect(nameKey("Lucia D'Angelo")).toBe(nameKey("  lucia   d'angelo"));
    expect(nameKey('Niccolò')).toBe('niccolò');
  });
});

it('cleanAddress collapses spaces and wants 5 to 120 characters', () => {
  expect(cleanAddress('  Via  Roma 12,  Prova ')).toBe('Via Roma 12, Prova');
  expect(cleanAddress('Via')).toBeNull();
  expect(cleanAddress('x'.repeat(120))).toHaveLength(120);
  expect(cleanAddress('x'.repeat(121))).toBeNull();
});
