import { expect, it } from 'vitest';
import { kindOf, paypalBase, PRICES } from '../src/config';

it('prices the three tickets', () => {
  expect(PRICES).toEqual({ out: 10, ret: 15, both: 20 });
});

it('tells the ticket kind from the assigned trips', () => {
  expect(kindOf({ outTrip: 1, retTrip: null })).toBe('out');
  expect(kindOf({ outTrip: null, retTrip: 2 })).toBe('ret');
  expect(kindOf({ outTrip: 1, retTrip: 2 })).toBe('both');
});

it('builds the PayPal.me address', () => {
  expect(paypalBase('amico')).toBe('https://paypal.me/amico');
});

it('returns no link when the PayPal user is missing or malformed', () => {
  expect(paypalBase(undefined)).toBe('');
  expect(paypalBase('')).toBe('');
  expect(paypalBase('  ')).toBe('');
  expect(paypalBase('a/b')).toBe('');
});
