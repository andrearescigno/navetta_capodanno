import { expect, it } from 'vitest';
import { tripStates } from '../src/lib/trips';
import { newToken } from '../src/lib/token';

const states = (c: number[]) => tripStates(c).map((t) => t.state);

it('marks full, first open and locked trips', () => {
  expect(states([6, 2, 0, 0])).toEqual(['full', 'open', 'locked', 'locked']);
  expect(states([0, 0])).toEqual(['open', 'locked']);
});

it('marks non-first, non-empty trips as partial (holes after deletions)', () => {
  expect(states([5, 6, 3, 0])).toEqual(['open', 'full', 'partial', 'locked']);
});

it('all full', () => {
  expect(states([6, 6])).toEqual(['full', 'full']);
});

it('reports number, taken and free seats', () => {
  expect(tripStates([6, 2])[1]).toMatchObject({ n: 2, taken: 2, free: 4 });
});

it('newToken is url-safe and unique', () => {
  const a = newToken(), b = newToken();
  expect(a).toMatch(/^[A-Za-z0-9_-]{22}$/);
  expect(a).not.toBe(b);
});
