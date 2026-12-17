import { expect, it } from 'vitest';
import { addToken, readTokens, removeToken } from '../client/tokens';

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

it('starts empty, adds in order without duplicates', () => {
  const s = memoryStorage();
  expect(readTokens(s)).toEqual([]);
  addToken(s, 'a'); addToken(s, 'b'); addToken(s, 'a');
  expect(readTokens(s)).toEqual(['a', 'b']);
});

it('removes a token', () => {
  const s = memoryStorage();
  addToken(s, 'a'); addToken(s, 'b');
  removeToken(s, 'a');
  expect(readTokens(s)).toEqual(['b']);
});

it('treats corrupted storage as empty', () => {
  const s = memoryStorage();
  s.setItem('navetta.tokens', '{oops');
  expect(readTokens(s)).toEqual([]);
  s.setItem('navetta.tokens', '{"a":1}');
  expect(readTokens(s)).toEqual([]);
});
