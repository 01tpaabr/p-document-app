export interface Q {
  readonly n: bigint;
  readonly d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

export function mk(n: bigint, d: bigint = 1n): Q {
  if (d === 0n) throw new Error('zero denominator');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  return g === 1n ? { n, d } : { n: n / g, d: d / g };
}

export const ZERO = mk(0n);
export const ONE = mk(1n);

export const add = (a: Q, b: Q): Q => mk(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Q, b: Q): Q => mk(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Q, b: Q): Q => mk(a.n * b.n, a.d * b.d);
export const eq = (a: Q, b: Q): boolean => a.n === b.n && a.d === b.d;

export function cmp(a: Q, b: Q): number {
  const l = a.n * b.d;
  const r = b.n * a.d;
  return l < r ? -1 : l > r ? 1 : 0;
}

export function parseQ(s: string): Q | null {
  const t = s.trim();
  let m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) {
    const d = BigInt(m[2]);
    return d === 0n ? null : mk(BigInt(m[1]), d);
  }
  m = /^(\d*)(?:\.(\d+))?$/.exec(t);
  if (!m || (m[1] === '' && m[2] === undefined)) return null;
  const frac = m[2] ?? '';
  return mk(BigInt((m[1] || '0') + frac), 10n ** BigInt(frac.length));
}

function decimal(scaled: bigint, k: number): string {
  const s = scaled.toString().padStart(k + 1, '0');
  return k === 0 ? s : s.slice(0, -k) + '.' + s.slice(-k);
}

export function fmt(q: Q, digits = 6): { text: string; exact: boolean } {
  const neg = q.n < 0n;
  const n = neg ? -q.n : q.n;
  let d = q.d;
  let twos = 0;
  let fives = 0;
  while (d % 2n === 0n) {
    d /= 2n;
    twos++;
  }
  while (d % 5n === 0n) {
    d /= 5n;
    fives++;
  }
  const places = Math.max(twos, fives);
  const sign = neg ? '-' : '';
  if (d === 1n && places <= 8) {
    return { text: sign + decimal((n * 10n ** BigInt(places)) / q.d, places), exact: true };
  }
  const scaled = (n * 10n ** BigInt(digits) * 2n + q.d) / (2n * q.d);
  return { text: sign + decimal(scaled, digits), exact: false };
}
