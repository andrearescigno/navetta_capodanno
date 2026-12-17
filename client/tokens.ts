const KEY = 'navetta.tokens';

export function readTokens(s: Storage): string[] {
  try {
    const v = JSON.parse(s.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function addToken(s: Storage, t: string): void {
  const list = readTokens(s);
  if (!list.includes(t)) s.setItem(KEY, JSON.stringify([...list, t]));
}

export function removeToken(s: Storage, t: string): void {
  s.setItem(KEY, JSON.stringify(readTokens(s).filter((x) => x !== t)));
}
