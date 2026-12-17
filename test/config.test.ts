import { expect, it } from 'vitest';
import { paypalUrl } from '../src/config';

it('builds the PayPal.me link with 20 EUR', () => {
  expect(paypalUrl('amico')).toBe('https://paypal.me/amico/20EUR');
});

it('returns no link when the PayPal user is missing or malformed', () => {
  expect(paypalUrl(undefined)).toBe('');
  expect(paypalUrl('')).toBe('');
  expect(paypalUrl('  ')).toBe('');
  expect(paypalUrl('a/b')).toBe('');
});
