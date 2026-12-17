const TTL_MS = 30 * 24 * 3600 * 1000;
const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

const b64url = (b: Uint8Array) => {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function equal(a: Uint8Array | string, b: Uint8Array | string): boolean {
  const x = typeof a === 'string' ? enc.encode(a) : a;
  const y = typeof b === 'string' ? enc.encode(b) : b;
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Cookie value `${exp}.${signature}`, valid for 30 days from `now`. */
export async function createSession(secret: string, now: number): Promise<string> {
  const exp = String(now + TTL_MS);
  return `${exp}.${b64url(await hmac(secret, exp))}`;
}

export async function verifySession(value: string | undefined, secret: string, now: number): Promise<boolean> {
  if (!value) return false;
  const [exp, sig] = value.split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) <= now) return false;
  return equal(sig, b64url(await hmac(secret, exp)));
}

/** Compares a submitted password without leaking timing on the plain strings. */
export async function passwordMatches(given: string, expected: string, secret: string): Promise<boolean> {
  if (!expected) return false;
  return equal(await hmac(secret, given), await hmac(secret, expected));
}
