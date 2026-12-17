import { expect, it } from 'vitest';
import { createSession, verifySession } from '../src/lib/session';

const NOW = 1_800_000_000_000;

it('accepts a fresh session', async () => {
  const v = await createSession('s3cret', NOW);
  expect(await verifySession(v, 's3cret', NOW + 1000)).toBe(true);
});

it('rejects an expired session (30 days)', async () => {
  const v = await createSession('s3cret', NOW);
  expect(await verifySession(v, 's3cret', NOW + 31 * 24 * 3600 * 1000)).toBe(false);
});

it('rejects a tampered or foreign session', async () => {
  const v = await createSession('s3cret', NOW);
  const [exp, sig] = v.split('.');
  expect(await verifySession(`${Number(exp) + 999999}.${sig}`, 's3cret', NOW)).toBe(false);
  expect(await verifySession(v, 'other', NOW)).toBe(false);
  expect(await verifySession(undefined, 's3cret', NOW)).toBe(false);
  expect(await verifySession('garbage', 's3cret', NOW)).toBe(false);
});
