import { type Q, ONE, cmp, parseQ } from './rational';

export type Path =
  | { t: 'down' }
  | { t: 'seq'; a: Path; b: Path }
  | { t: 'union'; a: Path; b: Path }
  | { t: 'test'; f: Form };

export type Dia =
  | { t: 'dia'; a: Path; q: Q; qText: string }
  | { t: 'eq' | 'neq'; a: Path; b: Path; e: string; q: Q; qText: string };

export type Form =
  | { t: 'prop'; p: string }
  | { t: 'not'; f: Form }
  | { t: 'and'; a: Form; b: Form }
  | Dia;

export type FormulaResult = { ok: true; form: Form } | { ok: false; message: string; pos: number };

type Tok = { k: string; v: string; pos: number };

class SyntaxError_ extends Error {
  constructor(message: string, readonly pos: number) {
    super(message);
  }
}

const SYMBOLS: [string, string][] = [
  ['↓', 'down'], ['∪', 'union'], ['|', 'union'], ['¬', 'not'], ['~', 'not'],
  ['∧', 'and'], ['&', 'and'], ['⟨', 'lang'], ['<', 'lang'], ['⟩', 'rang'], ['>', 'rang'],
  ['[', '['], [']', ']'], ['(', '('], [')', ')'], ['{', '{'], ['}', '}'], ['_', '_'],
  ['≠', 'neq'], ['=', 'eq'],
];

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (src.startsWith('!=', i)) {
      out.push({ k: 'neq', v: '!=', pos: i });
      i += 2;
      continue;
    }
    if (c === '!') {
      out.push({ k: 'not', v: c, pos: i });
      i++;
      continue;
    }
    const sym = SYMBOLS.find(([s]) => s === c);
    if (sym) {
      out.push({ k: sym[1], v: c, pos: i });
      i++;
      continue;
    }
    let m = /^(\d+\/\d+|\d*\.\d+|\d+)/.exec(src.slice(i));
    if (m) {
      out.push({ k: 'num', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    m = /^[A-Za-z][A-Za-z0-9]*'*/.exec(src.slice(i));
    if (m) {
      out.push({ k: m[0] === 'down' ? 'down' : 'id', v: m[0], pos: i });
      i += m[0].length;
      continue;
    }
    throw new SyntaxError_(`The character ${c} is not part of the syntax.`, i);
  }
  out.push({ k: 'end', v: '', pos: src.length });
  return out;
}

export function parseFormula(src: string): FormulaResult {
  try {
    const toks = lex(src);
    let i = 0;
    const peek = () => toks[i];
    const fail = (message: string, pos = peek().pos): never => {
      throw new SyntaxError_(message, pos);
    };
    const eat = (k: string, what: string): Tok => {
      if (peek().k !== k) fail(`Expected ${what}.`);
      return toks[i++];
    };
    const subscript = (k: 'num' | 'id', what: string): Tok => {
      eat('_', `_ and ${what}`);
      if (peek().k === '{') {
        i++;
        const t = eat(k, what);
        eat('}', '}');
        return t;
      }
      return eat(k, what);
    };

    const form = (): Form => {
      let left = unary();
      while (peek().k === 'and') {
        i++;
        left = { t: 'and', a: left, b: unary() };
      }
      return left;
    };
    const unary = (): Form => {
      const t = peek();
      if (t.k === 'not') {
        i++;
        return { t: 'not', f: unary() };
      }
      if (t.k === 'id') {
        i++;
        return { t: 'prop', p: t.v };
      }
      if (t.k === '(') {
        i++;
        const f = form();
        eat(')', ')');
        return f;
      }
      if (t.k === 'lang') {
        i++;
        const a = path();
        let rel: 'eq' | 'neq' | null = null;
        let e = '';
        let b: Path | null = null;
        if (peek().k === 'eq' || peek().k === 'neq') {
          rel = toks[i++].k as 'eq' | 'neq';
          e = subscript('id', 'an attribute').v;
          b = path();
        }
        eat('rang', '⟩');
        const qTok = subscript('num', 'a threshold, as in ⟨↓⟩_0.5');
        const q = parseQ(qTok.v);
        if (!q || cmp(q, ONE) > 0) return fail('A threshold is a number between 0 and 1.', qTok.pos);
        if (rel && b) return { t: rel, a, b, e, q, qText: qTok.v };
        return { t: 'dia', a, q, qText: qTok.v };
      }
      return fail('Expected a node expression.');
    };
    const path = (): Path => {
      let left = seq();
      while (peek().k === 'union') {
        i++;
        left = { t: 'union', a: left, b: seq() };
      }
      return left;
    };
    const startsStep = () => ['down', '[', '('].includes(peek().k);
    const seq = (): Path => {
      if (!startsStep()) fail('Expected a path expression.');
      let left = step();
      while (startsStep()) left = { t: 'seq', a: left, b: step() };
      return left;
    };
    const step = (): Path => {
      const t = toks[i++];
      if (t.k === 'down') return { t: 'down' };
      if (t.k === '[') {
        const f = form();
        eat(']', ']');
        return { t: 'test', f };
      }
      const a = path();
      eat(')', ')');
      return a;
    };

    if (peek().k === 'end') fail('Write a node expression, for example ⟨↓⟩_0.5.');
    const f = form();
    if (peek().k !== 'end') fail(`${peek().v} is not expected here.`);
    return { ok: true, form: f };
  } catch (e) {
    if (e instanceof SyntaxError_) return { ok: false, message: e.message, pos: e.pos };
    throw e;
  }
}

export const isDia = (f: Form): f is Dia => f.t === 'dia' || f.t === 'eq' || f.t === 'neq';

export function topDiamonds(f: Form): Dia[] {
  if (isDia(f)) return [f];
  if (f.t === 'not') return topDiamonds(f.f);
  if (f.t === 'and') return [...topDiamonds(f.a), ...topDiamonds(f.b)];
  return [];
}

export function topProps(f: Form): string[] {
  if (f.t === 'prop') return [f.p];
  if (f.t === 'not') return topProps(f.f);
  if (f.t === 'and') return [...new Set([...topProps(f.a), ...topProps(f.b)])];
  return [];
}

const NAME_CHAR = /[A-Za-z0-9']/;
export function asTyped(s: string): string {
  const letters = s.replace(
    /↓(?=[A-Za-z0-9'])(?!(?:d|do|dow|down)(?![A-Za-z0-9']))/g,
    (_, at: number, all: string) => (at > 0 && NAME_CHAR.test(all[at - 1]) ? ' down' : 'down'),
  );
  return prettify(letters)
    .replace(/\s+/g, ' ')
    .replace(/ /g, (_, at: number, all: string) => {
      const name = at > 0 && NAME_CHAR.test(all[at - 1]);
      const next = all[at + 1];
      return name && (next === undefined || NAME_CHAR.test(next)) ? ' ' : '';
    });
}

export function prettify(s: string): string {
  return s
    .replace(/\bdown\b/g, '↓')
    .replace(/!=|¬=/g, '≠')
    .replace(/[!~]/g, '¬')
    .replace(/\|/g, '∪')
    .replace(/&/g, '∧')
    .replace(/</g, '⟨')
    .replace(/>/g, '⟩');
}
