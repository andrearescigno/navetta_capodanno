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

/**
 * Returns the browser storage when it can be read and written; otherwise (cookies blocked,
 * sandboxed webviews) an in-memory stand-in, so booking still works for this visit.
 */
export function openStorage(get: () => Storage): Storage {
  try {
    const s = get();
    const probe = '__navetta_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return memoryStorage();
  }
}
