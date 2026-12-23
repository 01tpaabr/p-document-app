import { describe, expect, it } from 'vitest';
import katex from 'katex';
import { parseXml, serializeXml } from './xml';
import { indexTree, validate, type Doc, type TNode } from './pdoc';
import { asTyped, parseFormula, type Dia, type Form, type Path } from './formula';
import { Checker } from './mc';
import { explain, inDocument } from './explain';
import { type Chapter, type Trace, land, passedCalls, plain as plainQ, trace } from './trace';
import { type CallRun, callRun, toCalls, toLines } from './calls';
import { PSEUDOCODE } from './pseudocode';
import { Semantics, worlds } from './worlds';
import { PxSpace, agrees } from './pxspace';
import { candidates, readChoice, setText } from './fixed';
import { formTex, typedTex } from './tex';
import { fmt, mk, parseQ, eq, add, mul as mulQ, ZERO, ONE } from './rational';
import { CATALOGUE, EXAMPLES, LIBRARY, PAIRS, TARGETS } from './examples';
import { SUGGESTED, nextSuggested } from './suggested';

function doc(xml: string): Doc {
  const r = parseXml(xml);
  if (!r.ok) throw new Error(r.message);
  return indexTree(r.tree);
}
function form(src: string): Form {
  const r = parseFormula(src);
  if (!r.ok) throw new Error(`${src}: ${r.message}`);
  return r.form;
}
const at = (d: Doc, label: string) => d.nodes.find(n => n.kind === 'ord' && n.label === label)!.id;
const prob = (d: Doc, label: string, src: string) =>
  fmt(new Checker(d).diamond(at(d, label), form(src) as Dia).prob).text;

describe('rationals', () => {
  it('parses and prints decimals exactly', () => {
    expect(fmt(parseQ('0.72')!).text).toBe('0.72');
    expect(eq(add(parseQ('0.1')!, parseQ('0.2')!), parseQ('0.3')!)).toBe(true);
    expect(fmt(mk(1n, 3n))).toEqual({ text: '0.333333', exact: false });
    expect(parseQ('1.')).toBe(null);
  });
});

describe('XML', () => {
  it('reads Example 1 and writes it back', () => {
    const r = parseXml(CATALOGUE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(serializeXml(r.tree)).toBe(CATALOGUE);
    const d = indexTree(r.tree);
    expect(validate(d)).toEqual([]);
    expect(d.nodes.filter(n => n.kind === 'ord').map(n => `${n.num} ${n.label}`).sort()).toEqual(
      ['1 lib', '2 Hobbit', '3 Silm', '4 price', '5 p100', '6 p80']);
    expect(CATALOGUE.slice(...r.spans[at(d, 'p100')])).toBe('<p100 prob="0.6"/>');
  });
  it('reports what Definition 1 forbids', () => {
    expect(validate(doc('<r><mux><a prob="0.7"/><b prob="0.6"/></mux></r>')).length).toBe(1);
    expect(validate(doc('<r><ind/></r>')).length).toBe(1);
    expect(validate(doc('<r><ind><a/></ind></r>')).length).toBe(1);
    expect(validate(doc('<r><a prob="0.5"/></r>')).length).toBe(1);
    expect(parseXml('<r><a></r>').ok).toBe(false);
    expect(parseXml('<r><a title="1"/></r>').ok).toBe(false);
    expect(parseXml('<r><a data="title"/></r>').ok).toBe(false);
    const d = doc('<r><a data="title=1 year=1937"/></r>');
    expect([...d.nodes[1].data]).toEqual([['title', '1'], ['year', '1937']]);
  });
});

describe('the examples of the article', () => {
  it('Example 1 has 8 possible r-subtrees with total probability 1', () => {
    const ws = worlds(doc(CATALOGUE));
    expect(ws.length).toBe(8);
    expect(eq(ws.reduce((s, w) => add(s, w.p), ZERO), ONE)).toBe(true);
  });
  it('Example 2', () => {
    const d = doc(CATALOGUE);
    expect(prob(d, 'lib', '⟨↓[book]⟩_0.9')).toBe('0.9');
    expect(prob(d, 'lib', '⟨↓[book]↓↓⟩_0.5')).toBe('0.72');
    expect(prob(d, 'lib', '⟨↓ ≠_title ↓⟩_0.4')).toBe('0.4');
    expect(prob(d, 'lib', '⟨↓[⟨↓↓⟩_0.7]⟩_0.5')).toBe('0.8');
    expect(prob(d, 'Hobbit', '⟨↓↓⟩_0.7')).toBe('0.72');
    const c = new Checker(d);
    expect(c.check(at(d, 'lib'), form('<down[book]>_0.9'))).toBe(true);
    expect(c.check(at(d, 'lib'), form('<down[book]>_0.91'))).toBe(false);
    expect(c.check(at(d, 'Hobbit'), form('book & !<down>_{1}'))).toBe(true);
    expect(c.check(at(d, 'Hobbit'), form('<down>_{0.8}'))).toBe(true);
  });
  it('the example of at least one target gives 0.904', () => {
    expect(prob(doc(TARGETS), 'r', '⟨↓↓ ∪ ↓[p]⟩_0.9')).toBe('0.904');
  });
  it('the example of at least one pair gives 0.5375', () => {
    expect(prob(doc(PAIRS), 'r', '⟨↓ =_e ↓↓⟩_0.5')).toBe('0.5375');
  });
});

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomDoc(rand: () => number, maxNodes: number): TNode {
  let count = 1;
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const ord = (prob: string | null, depth: number): TNode => {
    const t: TNode = {
      kind: 'ord', label: `n${count}`, prob,
      props: ['p', 'q'].filter(() => rand() < 0.4),
      data: [['e', pick(['0', '1', '2'])]],
      children: [],
    };
    const k = depth >= 3 ? 0 : Math.floor(rand() * 3);
    for (let i = 0; i < k && count < maxNodes; i++) t.children.push(child(null, depth + 1));
    return t;
  };
  const dst = (prob: string | null, depth: number): TNode => {
    const kind = rand() < 0.5 ? 'ind' : 'mux';
    const t: TNode = { kind, label: '', prob, props: [], data: [], children: [] };
    const k = 1 + Math.floor(rand() * 3);
    const probs = kind === 'ind'
      ? Array.from({ length: k }, () => pick(['0', '0.2', '0.5', '0.7', '1']))
      : pick([['0.5'], ['1'], ['0.3', '0.3'], ['0.5', '0.5'], ['0.2', '0.3', '0.4'], ['0', '0.6']]);
    for (const p of probs) {
      count++;
      t.children.push(rand() < 0.2 && depth < 3 ? dst(p, depth + 1) : ord(p, depth + 1));
    }
    return t;
  };
  const child = (prob: string | null, depth: number): TNode => {
    count++;
    return rand() < 0.5 ? dst(prob, depth) : ord(prob, depth);
  };
  return ord(null, 0);
}

function randomPath(rand: () => number, depth: number): Path {
  const r = rand();
  if (depth <= 0 || r < 0.35) return { t: 'down' };
  if (r < 0.6) return { t: 'seq', a: randomPath(rand, depth - 1), b: randomPath(rand, depth - 1) };
  if (r < 0.8) return { t: 'union', a: randomPath(rand, depth - 1), b: randomPath(rand, depth - 1) };
  return { t: 'test', f: randomForm(rand, depth - 1) };
}
function randomDia(rand: () => number, depth: number): Dia {
  const qText = ['0', '0.1', '0.25', '0.5', '0.7', '1'][Math.floor(rand() * 6)];
  const q = parseQ(qText)!;
  const r = rand();
  const a = randomPath(rand, depth);
  if (r < 0.4) return { t: 'dia', a, q, qText };
  return { t: r < 0.7 ? 'eq' : 'neq', a, b: randomPath(rand, depth), e: 'e', q, qText };
}
function randomForm(rand: () => number, depth: number): Form {
  const r = rand();
  if (depth <= 0 || r < 0.25) return { t: 'prop', p: rand() < 0.5 ? 'p' : 'q' };
  if (r < 0.4) return { t: 'not', f: randomForm(rand, depth - 1) };
  if (r < 0.5) return { t: 'and', a: randomForm(rand, depth - 1), b: randomForm(rand, depth - 1) };
  return randomDia(rand, depth - 1);
}

describe('the procedures against the enumeration of the px-space', () => {
  it('agree on random p-documents and formulas', () => {
    const rand = rng(20261204);
    const DOCS = 400;
    const FORMULAS = 12;
    let compared = 0;
    let maxWorlds = 0;
    let maxNodes = 0;
    for (let i = 0; i < DOCS; i++) {
      const tree = randomDoc(rand, 12);
      const d = indexTree(tree);
      if (validate(d).length) throw new Error('the generator made an invalid p-document');
      const sem = new Semantics(d);
      maxWorlds = Math.max(maxWorlds, sem.ws.length);
      maxNodes = Math.max(maxNodes, d.nodes.length);
      expect(eq(sem.ws.reduce((s, w) => add(s, w.p), ZERO), ONE)).toBe(true);
      for (let j = 0; j < FORMULAS; j++) {
        const f = randomDia(rand, 3);
        const checker = new Checker(d);
        for (const n of d.nodes) {
          if (n.kind !== 'ord') continue;
          const got = checker.diamond(n.id, f).prob;
          const want = sem.prob(n.id, f);
          if (!eq(got, want)) {
            throw new Error(`differs at ${n.label}: ${fmt(got).text} and ${fmt(want).text}\n${serializeXml(tree)}\n${JSON.stringify(f, (_, v) => typeof v === 'bigint' ? v.toString() : v)}`);
          }
          expect(checker.check(n.id, f)).toBe(sem.sat(n.id, f));
          compared++;
        }
      }
    }
    console.log(`searched: ${DOCS} p-documents (at most ${maxNodes} nodes, at most ${maxWorlds} r-subtrees), ${FORMULAS} formulas each, ${compared} comparisons at ordinary nodes`);
  });
});

describe('the possible documents in order', () => {
  const byEnumeration = (d: Doc) => {
    const out = new Map<string, ReturnType<typeof mk>>();
    for (const w of worlds(d)) {
      const key = [...w.keep].filter(x => d.nodes[x].kind === 'ord').sort((a, b) => a - b).join(' ');
      out.set(key, add(out.get(key) ?? ZERO, w.p));
    }
    return out;
  };
  const compare = (d: Doc) => {
    const want = byEnumeration(d);
    const space = new PxSpace(d);
    expect(space.count).toBe(BigInt(want.size));
    const seen = new Set<string>();
    for (let k = 0n; k < space.count; k++) {
      const got = space.at(k);
      const key = got.keep.join(' ');
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      const p = want.get(key);
      if (!p || !eq(p, got.prob)) throw new Error(`position ${k}: {${key}} has ${fmt(got.prob).text}, expected ${p ? fmt(p).text : 'no such document'}`);
      let product = ONE;
      for (const c of got.choices.values()) if (c.factor) product = mulQ(product, c.factor);
      expect(eq(product, got.prob)).toBe(true);
      expect(space.tree(got).ids.slice().sort((a, b) => a - b).join(' ')).toBe(key);
    }
    return want.size;
  };

  it('Example 1: 8 documents, and the first one is the document of Figure (b)', () => {
    const d = doc(CATALOGUE);
    expect(compare(d)).toBe(8);
    const space = new PxSpace(d);
    const first = space.at(0n);
    expect(first.keep.map(x => d.nodes[x].label)).toEqual(['lib', 'Hobbit', 'price', 'p100', 'Silm']);
    expect(fmt(first.prob).text).toBe('0.24');
    expect(space.at(5n).keep).toEqual(space.at(5n).keep);
    expect(serializeXml(space.tree(first).tree)).toBe(
      '<lib>\n  <Hobbit props="book" data="title=1">\n    <price>\n      <p100/>\n    </price>\n  </Hobbit>\n  <Silm props="book" data="title=2"/>\n</lib>');
  });

  it('two r-subtrees that give one document are one position', () => {
    const d = doc('<r><ind name="v"><ind name="w" prob="0.5"><a prob="0.5"/></ind></ind></r>');
    expect(worlds(d).length).toBe(3);
    const space = new PxSpace(d);
    expect(space.count).toBe(2n);
    expect(fmt(space.at(0n).prob).text).toBe('0.25');
    const second = space.at(1n);
    expect(fmt(second.prob).text).toBe('0.75');
    expect(second.choices.get(2)).toEqual({ kept: [], open: true, factor: null });
    compare(d);
  });

  it('counts without listing', () => {
    const xml = `<r>${Array.from({ length: 40 }, (_, i) => `<ind><a${i} prob="0.5"/></ind>`).join('')}</r>`;
    const space = new PxSpace(doc(xml));
    expect(space.count).toBe(2n ** 40n);
    const last = space.at(space.count - 1n);
    expect(last.keep).toEqual([0]);
    expect(eq(last.prob, mk(1n, 2n ** 40n))).toBe(true);
  });

  it('agrees with the enumeration on random p-documents', () => {
    const rand = rng(20261206);
    const DOCS = 600;
    let documents = 0;
    let maxDocs = 0;
    let merged = 0;
    for (let i = 0; i < DOCS; i++) {
      const tree = randomDoc(rand, 14);
      const d = indexTree(tree);
      if (validate(d).length) throw new Error('the generator made an invalid p-document');
      let n: number;
      try {
        n = compare(d);
      } catch (e) {
        throw new Error(`${(e as Error).message}\n${serializeXml(tree)}`);
      }
      documents += n;
      maxDocs = Math.max(maxDocs, n);
      if (n < worlds(d).length) merged++;
    }
    console.log(`possible documents: ${DOCS} p-documents, ${documents} documents compared, at most ${maxDocs} in one p-document, ${merged} p-documents where two r-subtrees give one document`);
  });

  const compareFixed = (d: Doc, fixed: Map<number, number[]>) => {
    const full = new PxSpace(d);
    const want = [];
    for (let k = 0n; k < full.count; k++) {
      const x = full.at(k);
      if (agrees(x, fixed)) want.push(x);
    }
    const space = new PxSpace(d, fixed);
    if (space.count !== BigInt(want.length)) throw new Error(`${space.count} documents, expected ${want.length}`);
    want.forEach((w, i) => {
      const got = space.at(BigInt(i));
      if (got.keep.join(' ') !== w.keep.join(' ') || !eq(got.prob, w.prob)) throw new Error(`position ${i}: {${got.keep.join(' ')}}, expected {${w.keep.join(' ')}}`);
      expect(agrees(got, fixed)).toBe(true);
    });
    return want.length;
  };

  it('with fixed choices: the library', () => {
    const d = doc(LIBRARY);
    const id = (label: string) => d.nodes.find(n => n.label === label)!.id;
    expect(compareFixed(d, new Map([[id('u1'), [id('Silmarillion'), id('Earthsea')]]]))).toBe(128);
    expect(compareFixed(d, new Map([[id('u2'), []]]))).toBe(128);
    expect(compareFixed(d, new Map([[id('u2'), []], [id('u3'), [id('Dune')]]]))).toBe(0);
    expect(compareFixed(d, new Map([[id('u3'), [id('Dune')]], [id('u4'), [id('Iliad')]]]))).toBe(64);
    expect(compareFixed(d, new Map([[id('u4'), [id('Iliad'), id('Odyssey')]]]))).toBe(0);
  });

  it('reads a typed set of children', () => {
    const d = doc(LIBRARY);
    const id = (label: string) => d.nodes.find(n => n.label === label)!.id;
    const u1 = id('u1');
    const both = [id('Silmarillion'), id('Earthsea')];
    expect(readChoice(d, u1, '')).toBe('any');
    expect(readChoice(d, u1, '  ')).toBe('any');
    for (const t of ['∅', '{}', 'none']) expect(readChoice(d, u1, t)).toEqual([]);
    expect(readChoice(d, u1, '{Silmarillion, Earthsea}')).toEqual(both);
    expect(readChoice(d, u1, 'earthsea,silmarillion')).toEqual(both);
    expect(readChoice(d, u1, '{Earthsea}')).toEqual([id('Earthsea')]);
    expect(readChoice(d, u1, '{Dune}')).toBe(null);
    expect(readChoice(d, u1, '{Earthsea, Earthsea}')).toBe(null);
    expect(readChoice(d, u1, '{Earth')).toBe(null);
    for (const n of d.nodes.filter(x => x.kind !== 'ord')) {
      const listed = candidates(d, n.id);
      expect(listed.length).toBe(n.kind === 'mux' ? n.children.length + 1 : 2 ** n.children.length);
      for (const kept of listed) expect(readChoice(d, n.id, setText(d, kept))).toEqual(kept);
    }
  });

  it('with fixed choices, agrees with the full list on random p-documents', () => {
    const rand = rng(20261207);
    const DOCS = 500;
    const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
    let spaces = 0;
    let empty = 0;
    let several = 0;
    let documents = 0;
    for (let i = 0; i < DOCS; i++) {
      const tree = randomDoc(rand, 14);
      const d = indexTree(tree);
      const dsts = d.nodes.filter(n => n.kind !== 'ord');
      if (dsts.length === 0) continue;
      const full = new PxSpace(d);
      const some = Array.from({ length: Number(full.count) }, (_, k) => full.at(BigInt(k)));
      for (let t = 0; t < 8; t++) {
        const fixed = new Map<number, number[]>();
        const many = 1 + Math.floor(rand() * Math.min(3, dsts.length));
        const from = pick(some);
        while (fixed.size < many) {
          const u = pick(dsts);
          const made = from.choices.get(u.id);
          fixed.set(u.id, made && rand() < 0.6 ? made.kept.slice() : u.children.filter(() => rand() < 0.5));
        }
        let n: number;
        try {
          n = compareFixed(d, fixed);
        } catch (e) {
          throw new Error(`${(e as Error).message}\nfixed: ${[...fixed].map(([u, k]) => `${u}:{${k.join(' ')}}`).join(' ')}\n${serializeXml(tree)}`);
        }
        spaces++;
        documents += n;
        if (n === 0) empty++;
        if (fixed.size > 1) several++;
      }
    }
    console.log(`fixed choices: ${DOCS} p-documents (at most 14 nodes), ${spaces} sets of fixed choices, ${several} with more than one node, ${empty} with no document, ${documents} documents compared`);
  });
});

describe('the library', () => {
  it('is a p-document written in the standard layout', () => {
    const r = parseXml(LIBRARY);
    if (!r.ok) throw new Error(r.message);
    expect(serializeXml(r.tree)).toBe(LIBRARY);
    expect(validate(indexTree(r.tree))).toEqual([]);
  });
  it('has 14 books as its leaves, with a price each', () => {
    const d = doc(LIBRARY);
    const leaves = d.nodes.filter(n => n.children.length === 0);
    expect(leaves.length).toBe(14);
    for (const n of leaves) {
      expect(n.props.has('book')).toBe(true);
      expect(n.data.has('price')).toBe(true);
    }
    expect(d.nodes.filter(n => n.kind === 'ind').length).toBe(4);
    expect(d.nodes.filter(n => n.kind === 'mux').length).toBe(3);
    expect(d.uniqueLabels).toBe(true);
  });
  it('has 512 possible documents, and in each one the leaves are books', () => {
    const d = doc(LIBRARY);
    const space = new PxSpace(d);
    expect(space.count).toBe(512n);
    let total = ZERO;
    for (let k = 0n; k < space.count; k++) {
      const w = space.at(k);
      total = add(total, w.prob);
      const { tree } = space.tree(w);
      const visit = (t: TNode): void => {
        if (t.children.length === 0) expect(t.props).toContain('book');
        t.children.forEach(visit);
      };
      visit(tree);
    }
    expect(eq(total, ONE)).toBe(true);
  });
});

describe('the formula as it is typed', () => {
  const typed = (keys: string) => [...keys].reduce((s, key) => asTyped(s + key), '');

  it('replaces the keys by the symbols and gives the same formula', () => {
    const cases: [string, string][] = [
      ['<down down down[book]>_0.9', '⟨↓↓↓[book]⟩_0.9'],
      ['<downdowndown[book]>_0.9', '⟨↓↓↓[book]⟩_0.9'],
      ['<down[book]downdown>_0.7', '⟨↓[book]↓↓⟩_0.7'],
      ['<downdown | down[p]>_0.9', '⟨↓↓∪↓[p]⟩_0.9'],
      ['<down =_e downdown>_0.5', '⟨↓=_e↓↓⟩_0.5'],
      ['<down !=_e down>_1/2 & !p & ~q', '⟨↓≠_e↓⟩_1/2∧¬p∧¬q'],
    ];
    for (const [keys, text] of cases) {
      expect(typed(keys)).toBe(text);
      expect(form(text)).toEqual(form(keys.replace(/down(?=down)/g, 'down ')));
    }
  });

  it('draws the arrow on the last letter of "down", and gives the letters back to a name', () => {
    expect(typed('<down')).toBe('⟨↓');
    expect(typed('<down>')).toBe('⟨↓⟩');
    expect(typed('<downd')).toBe('⟨↓d');
    expect(typed('<downdow')).toBe('⟨↓dow');
    expect(typed('<downl')).toBe('⟨downl');
    expect(typed('<downdr')).toBe('⟨downdr');
    expect(typed('<down[download]>_0.5')).toBe('⟨↓[download]⟩_0.5');
    expect(form(typed('<down[download]>_0.5'))).toEqual(form('⟨↓[download]⟩_0.5'));
  });

  it('keeps a space only where it ends a name', () => {
    expect(typed('<down =_e')).toBe('⟨↓=_e');
    expect(typed('<down =_e ')).toBe('⟨↓=_e ');
    expect(typed('<down =_e d')).toBe('⟨↓=_e d');
    expect(typed('<down =_e down')).toBe('⟨↓=_e↓');
    expect(typed('<down =_edown')).toBe('⟨↓=_edown');
    expect(typed('p  &  q')).toBe('p∧q');
  });

  it('leaves a text of symbols as it is, but for its spaces', () => {
    for (const e of EXAMPLES) expect(asTyped(e.formula)).toBe(e.formula.replace(/ /g, ''));
  });

  it('is drawn as the formula it is', () => {
    const texts = [...EXAMPLES.map(e => e.formula), '⟨↓≠_e↓⟩_1/2∧¬p∧¬q\'', '¬⟨↓[¬p]↓⟩_1'];
    for (const text of texts) expect(typedTex(text, false).replace(/ /g, '')).toBe(formTex(form(text)).replace(/ /g, ''));
  });

  it('is drawn when it is not a formula, with a mark on each piece', () => {
    expect(typedTex('⟨↓⟩_', false)).toBe('\\langle {\\downarrow}\\rangle_{}');
    expect(typedTex('⟩_0.5_0.5', false)).toBe('\\rangle_{0.5}{}_{0.5}');
    expect(typedTex('⟩_0.9')).toBe('\\htmlData{i=0,n=1}{\\rangle_{\\htmlData{i=2,n=3}{0.9}}}');
    expect(typedTex('p_')).toBe('\\htmlData{i=0,n=1}{\\mathit{p}_{\\htmlData{i=1,n=1,slot=1}{\\square}}}');
  });
});

describe('the evaluation, subformula by subformula', () => {
  const lib = doc(LIBRARY);
  const names = (ids: number[]) => ids.map(id => lib.nodes[id].label);

  it('lists the threshold of the library and the formula of its test', () => {
    const e = explain(new Checker(lib), 0, form('⟨↓↓↓[book]⟩_0.9'));
    expect(e.rows.length).toBe(2);
    expect(e.rows[0].direct).toBe(true);
    expect(e.rows[0].dia).toBe(e.diamonds[0]);
    expect(e.holds).toBe(e.diamonds[0].holds);
    expect(e.rows[1].direct).toBe(false);
    expect(e.rows[1].depth).toBe(1);
    expect(e.rows[1].at).toEqual(new Checker(lib).target({ t: 'seq', a: { t: 'seq', a: { t: 'down' }, b: { t: 'down' } }, b: { t: 'down' } }, 0));
    expect(e.rows[1].trueAt).toEqual(e.diamonds[0].targetsA);
  });

  it('gives one truth value to what is reached through ¬ and ∧, and a chain of ∧ is one level', () => {
    const c = new Checker(lib);
    const f = form('⟨↓⟩_1∧¬⟨↓↓↓[book]⟩_1∧¬book');
    const e = explain(c, 0, f);
    expect(e.rows.map(r => r.depth)).toEqual([0, 1, 1, 2, 3, 1, 2]);
    expect(e.rows.filter(r => r.direct).length).toBe(6);
    expect(e.diamonds.length).toBe(2);
    for (const r of e.rows) expect(r.trueAt).toEqual(r.at.filter(v => c.check(v, r.f)));
    expect(e.holds).toBe(c.check(0, f));
    expect(names(e.rows[0].at)).toEqual(['library']);
  });

  it('lists the reach of a threshold inside a test at each node where the test is applied', () => {
    const c = new Checker(lib);
    const e = explain(c, 0, form('⟨↓[⟨↓⟩_0.5]⟩_0.3∧⟨↓↓↓[book]⟩_0.9'));
    expect(e.reaches.map(h => [lib.nodes[h.at].label, h.direct])).toEqual([
      ['library', true],
      ['fiction', false],
      ['classics', false],
      ['science', false],
      ['library', true],
    ]);
    expect(e.reaches.filter(h => h.direct).map(h => h.r)).toEqual(e.diamonds);
    for (const row of e.rows) {
      expect(row.reaches.length).toBe(row.f.t === 'dia' || row.f.t === 'eq' || row.f.t === 'neq' ? row.at.length : 0);
      row.reaches.forEach((k, j) => {
        expect(e.reaches[k].at).toBe(row.at[j]);
        expect(e.reaches[k].r).toBe(c.diamond(row.at[j], row.f as Parameters<Checker['diamond']>[1]));
      });
    }
    expect(explain(c, 0, form('⟨↓↓↓↓↓↓↓[⟨↓⟩_0.5]⟩_0.5')).reaches.length).toBe(1);
  });

  it('follows a test that no node reaches', () => {
    const e = explain(new Checker(lib), 0, form('⟨↓↓↓↓↓↓↓[book]⟩_0.5'));
    expect(e.rows[1].at).toEqual([]);
    expect(e.holds).toBe(false);
  });

  it('says of each possible document whether it is in the reach event, as the definition does', () => {
    const rand = rng(20261208);
    const DOCS = 300;
    const FORMULAS = 8;
    let compared = 0;
    let inside = 0;
    let data = 0;
    for (let i = 0; i < DOCS; i++) {
      const d = indexTree(randomDoc(rand, 12));
      const sem = new Semantics(d);
      for (let j = 0; j < FORMULAS; j++) {
        const f = randomDia(rand, 3);
        const checker = new Checker(d);
        for (const n of d.nodes) {
          if (n.kind !== 'ord') continue;
          const r = checker.diamond(n.id, f);
          let total = ZERO;
          for (const w of sem.ws) {
            const got = inDocument(r, w.keep);
            const want = sem.inEvent(n.id, f, w);
            if (got.reached !== want) throw new Error(`differs at ${n.label}\n${serializeXml(d.nodes[0].t)}`);
            if (f.t === 'dia' && w.keep.has(n.id)) expect(got.a).toEqual([...sem.image(f.a, w, n.id)].sort((a, b) => a - b));
            if (got.reached) {
              total = add(total, w.p);
              inside++;
            }
            compared++;
            if (f.t !== 'dia') data++;
          }
          expect(eq(total, r.prob)).toBe(true);
        }
      }
    }
    console.log(`searched: ${DOCS} p-documents (at most 12 nodes), ${FORMULAS} thresholds each, ${compared} pairs of a document and a node, ${inside} in the event, ${data} of them with a data test`);
  });

  it('the documents of the library where the path reaches a book', () => {
    const lib2 = doc(LIBRARY);
    const r = new Checker(lib2).diamond(0, form('⟨↓↓[¬book]↓⟩_0.5') as Dia);
    const space = new PxSpace(lib2);
    let total = ZERO;
    let inside = 0n;
    for (let k = 0n; k < space.count; k++) {
      const d = space.at(k);
      if (inDocument(r, new Set(d.keep)).reached) {
        total = add(total, d.prob);
        inside++;
      }
    }
    expect(space.count).toBe(512n);
    expect(eq(total, r.prob)).toBe(true);
    console.log(`library: ${inside} of ${space.count} documents in the event, probability ${fmt(total).text}`);
  });
});

describe('the run of the model checking procedures, step by step', () => {
  const lineExists = (t: Trace) => {
    for (const s of t.steps) {
      expect(s.stack.length).toBeGreaterThan(0);
      for (const fr of s.stack) {
        if (!PSEUDOCODE[fr.proc].lines.some(l => l.key === fr.line)) throw new Error(`no line ${fr.line} in ${fr.proc}`);
      }
    }
  };

  const drawn = new Set<string>();
  const draws = (tex: string) => {
    if (drawn.has(tex)) return;
    drawn.add(tex);
    katex.renderToString(tex, { throwOnError: true, strict: 'ignore' });
  };
  const read = new Set<string>();
  const reads = (say: string) => {
    if (read.has(say)) return;
    read.add(say);
    const parts = say.split(/(?<!\\)\$/);
    if (parts.length % 2 === 0) throw new Error(`a $ without its pair in: ${say}`);
    parts.forEach((part, i) => {
      if (i % 2) draws(part);
      else if (/[\\{}]|undefined|NaN/.test(part)) throw new Error(`TeX outside the $ marks in: ${say}`);
    });
  };
  const canBeDrawn = (t: Trace) => {
    for (const s of t.steps) {
      reads(s.say);
      for (const fr of s.stack) draws(fr.args);
    }
    for (const c of t.chapters) reads(c.about);
  };

  const chaptersAreStages = (t: Trace) => {
    const byCall = new Map<number, Chapter[]>();
    t.chapters.forEach((c, id) => {
      if (c.id !== id) throw new Error('a chapter is not at its place');
      const list = byCall.get(c.call) ?? [];
      list.push(c);
      byCall.set(c.call, list);
    });
    const stageAt = (q: number, step: number): number => {
      while (q >= 0 && !byCall.has(q)) q = t.parts[q].parent;
      if (q < 0) return -1;
      const c = byCall.get(q)!.find(k => k.first >= 0 && k.first <= step && step <= k.last);
      if (!c) throw new Error(`step ${step} is in no stage of its call`);
      return c.id;
    };
    let begun = 0;
    for (const p of t.parts) {
      const cs = byCall.get(p.id);
      const dia = p.kind === 'call' && p.proc === 'Check' && p.form !== undefined && p.form.t !== 'prop' && p.form.t !== 'not' && p.form.t !== 'and';
      if (!dia) {
        if (cs) throw new Error('a part that checks no threshold and no data test has chapters');
        continue;
      }
      if (!cs || cs.length !== (p.form!.t === 'dia' ? 4 : 5)) throw new Error('a threshold or a data test without its stages');
      const on = cs.filter(c => c.first >= 0);
      if (on.length === 0 || (!t.stopped && on.length !== cs.length)) throw new Error('a stage has not begun');
      cs.forEach((c, k) => {
        if (c.n !== k + 1) throw new Error('the stages are not numbered in order');
        if ((c.first >= 0) !== k < on.length) throw new Error('a stage has begun after one that has not');
        if (c.parent !== stageAt(p.parent, p.first)) throw new Error('the chapter of a call is not made in the stage around it');
      });
      on.forEach((c, k) => {
        if (c.first !== (k ? on[k - 1].last + 1 : p.first) || c.last < c.first) throw new Error('the stages do not follow each other');
      });
      if (on[on.length - 1].last !== p.last) throw new Error('the stages do not end with their call');
      begun += on.length;
    }
    t.steps.forEach((s, i) => {
      if (s.chapter !== stageAt(s.part, i)) throw new Error(`step ${i} is not in the stage of its threshold or data test`);
    });
    return begun;
  };

  const partsAreATree = (t: Trace, d: Doc, checker: Checker) => {
    const last = t.steps.length - 1;
    let compared = 0;
    expect(t.parts[0].parent).toBe(-1);
    expect(t.parts[0].first).toBe(0);
    expect(t.parts[0].last).toBe(last);
    t.parts.forEach((p, id) => {
      if (p.id !== id) throw new Error(`part ${id} has the wrong id`);
      if (p.first > p.last) throw new Error(`part ${id} has no step`);
      if (id > 0) {
        const q = t.parts[p.parent];
        if (!(p.parent >= 0 && p.parent < id && q.first <= p.first && p.last <= q.last)) throw new Error(`part ${id} is not inside its parent`);
        if (t.parts[id - 1].first > p.first) throw new Error(`part ${id} begins before the part before it`);
        if (q.first === p.first) throw new Error(`part ${id} begins with its parent`);
        if (p.depth !== t.steps[p.first].stack.length + (p.kind === 'call' ? 0 : 1)) throw new Error(`part ${id} has the wrong depth`);
      }
      if (p.kind === 'loop') {
        if (!(p.turns > 0 && PSEUDOCODE[p.proc].lines.some(l => l.key === p.line && /^for each /.test(l.text)))) throw new Error(`loop ${id} has no line`);
        if (p.result !== null) throw new Error(`loop ${id} has a result`);
        return;
      }
      if (t.stopped && p.value === null) return;
      if (p.value === null || p.result === null) throw new Error(`call ${id} returned nothing`);
      draws(p.label);
      draws(p.brief);
      draws(p.result);
      if (p.proc === 'Check') {
        expect(p.value).toEqual({ t: 'bool', v: checker.check(p.x, p.form!) });
        compared++;
      } else if (p.proc === 'Target') {
        expect(p.value).toEqual({ t: 'nodes', v: [...checker.target(p.path!, p.x)].sort((a, b) => a - b) });
        compared++;
      }
    });
    const lastKid = new Map<number, number>();
    for (const p of t.parts) {
      const before = lastKid.get(p.parent);
      if (before !== undefined && t.parts[before].last >= p.first) throw new Error(`parts ${before} and ${p.id} overlap`);
      lastKid.set(p.parent, p.id);
    }
    t.steps.forEach((s, i) => {
      const p = t.parts[s.part];
      if (!(p.first <= i && i <= p.last)) throw new Error(`step ${i} is not in its part`);
      for (let id = s.part + 1; id < t.parts.length && t.parts[id].first <= i; id++) if (t.parts[id].last >= i) throw new Error(`step ${i} is in a part inside its part`);
      let k = s.stack.length;
      for (let id = s.part; id >= 0; id = t.parts[id].parent) {
        if (t.parts[id].kind !== 'call') continue;
        k--;
        if (k < 0 || t.parts[id].proc !== s.stack[k].proc || t.parts[id].label.indexOf(s.stack[k].proc) < 0) throw new Error(`the open calls of step ${i} are not the calls of its parts`);
      }
      if (k !== 0) throw new Error(`step ${i} has an open call that is not a part`);
    });
    const is = (got: number, want: number, what: string) => {
      if (got !== want) throw new Error(`${what}: ${got}, not ${want}`);
    };
    t.steps.forEach((s, i) => {
      const over = land(t, i, 1, 'over');
      const back = land(t, i, -1, 'over');
      const depth = s.stack.length;
      if (i < last) {
        const deeper = t.steps[over].stack.length > depth;
        if (!(over > i && (!deeper || (t.stopped && over === last)))) throw new Error(`the move past the calls from ${i} lands deeper`);
        for (let j = i + 1; j < over; j++) if (t.steps[j].stack.length <= depth) throw new Error(`the move past the calls from ${i} passes a step of its call`);
        if (over > i + 1 && !deeper) {
          const passed = passedCalls(t, i, over);
          let covered = 0;
          for (const c of passed) {
            if (!(c.first > i && c.last < over)) throw new Error('a call that was passed is not whole');
            covered += c.last - c.first + 1;
          }
          if (covered !== over - i - 1) throw new Error(`the steps passed from ${i} are not whole calls`);
        }
      } else is(over, last, 'past the calls at the last step');
      if (i > 0) {
        if (!(back < i && t.steps[back].stack.length <= depth)) throw new Error(`the move back past the calls from ${i} lands deeper`);
        for (let j = back + 1; j < i; j++) if (t.steps[j].stack.length <= depth) throw new Error(`the move back past the calls from ${i} passes a step of its call`);
      } else is(back, 0, 'back past the calls at the first step');
      const p = t.parts[s.part];
      is(land(t, i, 1, 'out'), Math.min(last, p.last + 1), 'out');
      is(land(t, i, -1, 'out'), Math.max(0, p.first - 1), 'back out');
      is(land(t, i, 1, 'step'), Math.min(last, i + 1), 'step');
      is(land(t, i, -1, 'step'), Math.max(0, i - 1), 'step back');
    });
    return { parts: t.parts.length, loops: t.parts.filter(p => p.kind === 'loop').length, compared };
  };

  it('gives the answer and the probabilities of the model checker, on random p-documents', () => {
    const rand = rng(20261209);
    const DOCS = 300;
    const FORMULAS = 6;
    let runs = 0;
    let steps = 0;
    let longest = 0;
    let probs = 0;
    let stopped = 0;
    let parts = 0;
    let loops = 0;
    let results = 0;
    let stages = 0;
    const procs = new Set<string>();
    for (let i = 0; i < DOCS; i++) {
      const d = indexTree(randomDoc(rand, 12));
      if (validate(d).length) throw new Error('the generator made an invalid p-document');
      for (let j = 0; j < FORMULAS; j++) {
        const f = randomForm(rand, 3);
        const checker = new Checker(d);
        for (const n of d.nodes) {
          if (n.kind !== 'ord') continue;
          const t = trace(d, n.id, f, 20000);
          lineExists(t);
          canBeDrawn(t);
          const tree = partsAreATree(t, d, checker);
          stages += chaptersAreStages(t);
          parts += tree.parts;
          loops += tree.loops;
          results += tree.compared;
          runs++;
          steps += t.steps.length;
          longest = Math.max(longest, t.steps.length);
          for (const s of t.steps) procs.add(s.stack[s.stack.length - 1].proc);
          for (const p of t.probs) {
            expect(eq(p.value, checker.diamond(p.x, p.dia).prob)).toBe(true);
            probs++;
          }
          if (t.stopped) {
            stopped++;
            continue;
          }
          expect(t.holds).toBe(checker.check(n.id, f));
          expect(t.steps[0].stack.length).toBe(1);
          expect(t.steps[t.steps.length - 1].stack.length).toBe(1);
          expect(t.steps[0].stack[0].proc).toBe('Check');
        }
      }
    }
    expect([...procs].sort()).toEqual(['Check', 'Pairs', 'PairsDifferent', 'Target', 'probAtLeastOnePair', 'probAtLeastOneTarget']);
    console.log(`run: ${DOCS} p-documents (at most 12 nodes), ${FORMULAS} formulas each, ${runs} runs, ${steps} steps, longest ${longest}, ${probs} probabilities compared, ${stopped} runs stopped at 20000 steps, ${drawn.size} different TeX parts drawn, ${parts} parts of which ${loops} loops, ${results} results of Check and Target compared, ${stages} stages of thresholds and data tests`);
  }, 60000);

  it('runs the examples of the app', () => {
    for (const ex of EXAMPLES) {
      const d = doc(ex.xml);
      const f = form(ex.formula);
      const t = trace(d, 0, f);
      lineExists(t);
      canBeDrawn(t);
      partsAreATree(t, d, new Checker(d));
      chaptersAreStages(t);
      expect(t.stopped).toBe(false);
      expect(t.holds).toBe(new Checker(d).check(0, f));
    }
    const lib = doc(LIBRARY);
    const t = trace(lib, 0, form('⟨↓↓↓[book]⟩_0.9'));
    console.log(`library: ⟨↓↓↓[book]⟩_0.9 runs in ${t.steps.length} steps`);
    const stop = trace(lib, 0, form('⟨↓↓↓[book]⟩_0.9'), 10);
    expect(stop.stopped).toBe(true);
    expect(stop.holds).toBe(null);
    partsAreATree(stop, lib, new Checker(lib));
    chaptersAreStages(stop);
  });

  it('records the stages of a threshold and of a data test, and of a threshold inside a test', () => {
    const lib = doc(LIBRARY);
    const t = trace(lib, 0, form('⟨↓↓↓[book]⟩_0.9'));
    expect(t.chapters.map(c => c.title)).toEqual(['The question', 'The targets', 'The probability', 'The answer']);
    const [question, targets, probability, answer] = t.chapters;
    expect([question.first, question.last]).toEqual([0, 0]);
    const target = t.parts.find(p => p.proc === 'Target')!;
    expect([targets.first, targets.last]).toEqual([target.first - 1, target.last + 1]);
    expect(probability.first).toBe(target.last + 2);
    expect([answer.first, answer.last]).toEqual([t.steps.length - 1, t.steps.length - 1]);
    expect(targets.about).toContain('A test inside the path');
    expect(trace(lib, 0, form('⟨↓↓⟩_0.9')).chapters[1].about).not.toContain('A test inside the path');

    const pair = trace(doc(PAIRS), 0, form('⟨↓ =_e ↓↓⟩_0.5'));
    expect(pair.chapters.map(c => c.title)).toEqual(['The question', 'The pairs', 'The trees', 'The probability', 'The answer']);
    expect(pair.chapters.every(c => c.call === 0 && c.parent === -1)).toBe(true);
    const pairs = pair.parts.find(p => p.proc === 'Pairs')!;
    expect([pair.chapters[1].first, pair.chapters[1].last]).toEqual([pairs.first - 1, pairs.last]);
    const first = pair.parts.find(p => p.proc === 'probAtLeastOnePair')!;
    expect([pair.chapters[3].first, pair.chapters[3].last]).toEqual([first.first - 1, first.last]);

    const nested = trace(lib, 0, form('⟨↓↓[⟨↓⟩_0.5]⟩_0.3'));
    const outer = nested.chapters.filter(c => c.call === 0);
    const inner = nested.chapters.filter(c => c.call !== 0);
    expect(outer.length).toBe(4);
    expect(inner.length).toBeGreaterThan(0);
    expect(inner.every(c => c.parent === outer[1].id)).toBe(true);
    expect(new Set(inner.map(c => c.call)).size).toBe(inner.length / 4);
    const stop = trace(lib, 0, form('⟨↓↓↓[book]⟩_0.9'), 10);
    expect(stop.chapters.map(c => c.first >= 0)).toEqual([true, true, false, false]);
    expect(stop.chapters[1].last).toBe(stop.steps.length - 1);
    console.log(`stages: ${nested.chapters.length / 4} thresholds in ⟨↓↓[⟨↓⟩_0.5]⟩_0.3 on the library, ${inner.length / 4} of them inside the stage of the targets`);
  });

  it('records the calls of the library run with what they return', () => {
    const lib = doc(LIBRARY);
    const t = trace(lib, 0, form('⟨↓↓↓[book]⟩_0.9'));
    const calls = t.parts.filter(p => p.kind === 'call');
    expect(calls.length).toBe(60);
    const [check, target] = t.parts;
    const first = t.parts.find(p => p.proc === 'probAtLeastOneTarget')!;
    expect(check.proc).toBe('Check');
    expect(check.value).toEqual({ t: 'bool', v: true });
    expect(target.proc).toBe('Target');
    expect(target.parent).toBe(0);
    expect(first.parent).toBe(0);
    expect(first.first).toBe(target.last + 3);
    expect(t.steps[target.first - 1].stack[0].line).toBe('dia.none');
    expect(target.last - target.first + 1).toBe(110);
    expect(target.value?.t === 'nodes' && target.value.v.length).toBe(11);
    expect(target.result).toMatch(/\\dots\\}\\ \\text\{\(11 nodes\)\}$/);
    const at = target.first - 1;
    const over = land(t, at, 1, 'over');
    expect(over).toBe(target.last + 1);
    expect(passedCalls(t, at, over).map(p => p.id)).toEqual([target.id]);
    const neq = trace(lib, 0, form('⟨↓↓↓ ≠_price ↓↓⟩_0.5'));
    const loop = neq.parts.find(p => p.kind === 'loop' && p.proc === 'Check')!;
    expect(loop.turns).toBe(77);
    expect(loop.line).toBe('neq.for');
    expect(land(neq, loop.first + 3, 1, 'out')).toBe(loop.last + 1);
    expect(neq.steps[loop.last + 1].stack[0].line).toBe('neq.r');
    console.log(`library: ${calls.length} calls and ${t.parts.length - calls.length} loops in ⟨↓↓↓[book]⟩_0.9, the loop of the 77 pairs has ${loop.last - loop.first + 1} steps`);
  });

  it('returns 0 ≥ q for a threshold with no target, without a call of probAtLeastOneTarget', () => {
    const lib = doc(LIBRARY);
    for (const [src, holds] of [['⟨↓↓↓↓↓⟩_0.5', false], ['⟨↓↓↓↓↓⟩_0', true]] as const) {
      const f = form(src);
      const t = trace(lib, 0, f);
      lineExists(t);
      canBeDrawn(t);
      partsAreATree(t, lib, new Checker(lib));
      chaptersAreStages(t);
      expect(t.parts.some(p => p.proc === 'probAtLeastOneTarget')).toBe(false);
      expect(t.steps[t.steps.length - 1].stack.map(fr => fr.line)).toEqual(['dia.none.r']);
      expect(t.holds).toBe(holds);
      expect(t.probs.map(p => fmt(p.value).text)).toEqual(['0']);
      expect(new Checker(lib).diamond(0, f as Dia).holds).toBe(holds);
    }
  });

  it('writes sentences that can be drawn when labels and data values have the characters of TeX', () => {
    const d = doc(`<r$t props="p q_1" data="e=a$b">
  <ind>
    <a_b prob="0.5" data="e=a$b"><x{y} data="e=50%"/></a_b>
    <c#d prob="0.5" data="e=\\x^y~z"><k data="e={#_}"/></c#d>
  </ind>
  <mux>
    <m%1 prob="0.4" data="e=50%"/>
    <m'' prob="0.4"/>
  </mux>
</r$t>`);
    const before = drawn.size;
    for (const src of ['p', '⟨↓ =_e ↓↓⟩_0.5', '⟨↓ ≠_e ↓⟩_0.5', '⟨↓ =_zz ↓⟩_0.5', '⟨↓[¬p]↓ ∪ [p]⟩_0.5', '⟨↓↓ =_e ↓↓⟩_0.5 ∧ ¬⟨↓↓↓⟩_0.1']) {
      const f = form(src);
      const t = trace(d, 0, f);
      lineExists(t);
      canBeDrawn(t);
      expect(t.holds).toBe(new Checker(d).check(0, f));
    }
    const says = trace(d, 0, form('⟨↓ =_e ↓↓⟩_0.5')).steps.map(s => s.say);
    expect(says.some(say => say.includes('a\\$b'))).toBe(true);
    console.log(`TeX characters: 6 formulas on one p-document of 10 nodes, ${drawn.size - before} more TeX parts drawn`);
  });

  describe('as the tree of its main calls', () => {
    const isDia = (f: Form): f is Dia => f.t === 'dia' || f.t === 'eq' || f.t === 'neq';
    const ids = new Map<object, number>();
    const idOf = (o: object) => ids.get(o) ?? (ids.set(o, ids.size), ids.size - 1);
    const same = (got: unknown, want: unknown, what: string) => {
      if (got !== want) throw new Error(`${what}: ${String(got)}, not ${String(want)}`);
    };

    const isTheFormula = (run: CallRun, d: Doc, checker: Checker) => {
      const { rows, steps } = run;
      let figures = 0;
      same(rows[0].parent, -1, 'the parent of the first row');
      same(rows[0].enter, 0, 'the first step of the first row');
      same(rows[0].leave, steps.length - 1, 'the last step of the first row');
      rows.forEach((r, id) => {
        same(r.id, id, 'the id of a row');
        draws(r.label);
        draws(r.result);
        if ((r.each !== null) !== r.nodes.length > 1) throw new Error('a row names its nodes exactly when it has several');
        if (r.each !== null) draws(r.each);
        if (r.nodes.length === 0 || new Set(r.nodes).size !== r.nodes.length) throw new Error('a row has no node, or one twice');
        if (id > 0) {
          const q = rows[r.parent];
          if (!(r.parent < id && q.enter < r.enter && r.leave < q.leave && r.depth === q.depth + 1 && q.kids.includes(id))) throw new Error(`row ${id} is not inside its parent`);
          if (rows[id - 1].enter >= r.enter) throw new Error(`row ${id} does not begin after the row before it`);
        }
        const own = steps.map((s, i) => ({ s, i })).filter(({ s }) => s.row === id);
        const kinds = own.map(({ s }) => s.kind).join(' ');
        if (!/^(whole|begin( middle)? return)$/.test(kinds)) throw new Error(`row ${id} has the steps ${kinds}`);
        same(own[0].i, r.enter, 'the first step of a row');
        same(own[own.length - 1].i, r.leave, 'the last step of a row');
        if ((kinds === 'whole') !== (r.kids.length === 0 && r.proc !== 'probAtLeastOneTarget' && !(r.proc === 'probAtLeastOnePair' && kinds !== 'whole'))) throw new Error(`row ${id}: one step exactly when nothing is below it`);
        const kids = r.kids.map(k => rows[k]);
        const below = kids.map(k => `${k.proc} ${idOf((k.proc === 'Target' ? k.path : k.form)!)}`).join(', ');
        let want: string;
        if (r.proc === 'Check') {
          const f = r.form!;
          for (const x of r.nodes) same(r.truth!.get(x), checker.check(x, f), 'the answer of Check');
          if (f.t === 'prop') want = '';
          else if (f.t === 'not') want = `Check ${idOf(f.f)}`;
          else if (f.t === 'and') want = `Check ${idOf(f.a)}, Check ${idOf(f.b)}`;
          else if (f.t === 'dia') {
            const withTargets = r.nodes.filter(x => checker.target(f.a, x).length > 0);
            want = `Target ${idOf(f.a)}${withTargets.length ? `, probAtLeastOneTarget ${idOf(f)}` : ''}`;
            if (withTargets.length) same(kids[1].nodes.join(), withTargets.join(), 'the nodes of probAtLeastOneTarget');
          } else want = `Target ${idOf(f.a)}, Target ${idOf(f.b)}, probAtLeastOnePair ${idOf(f)}`;
          if (f.t !== 'dia') for (const k of kids) same(k.nodes.join(), r.nodes.join(), 'the nodes of a row below Check');
        } else if (r.proc === 'Target') {
          const a = r.path!;
          for (const x of r.nodes) same(r.targets!.get(x)!.join(), [...checker.target(a, x)].sort((p, q) => p - q).join(), 'the set of Target');
          if (a.t === 'down') want = '';
          else if (a.t === 'seq') {
            const mid = [...new Set(r.nodes.flatMap(x => checker.target(a.a, x)))].sort((p, q) => p - q);
            want = `Target ${idOf(a.a)}${mid.length ? `, Target ${idOf(a.b)}` : ''}`;
            if (mid.length) same(kids[1].nodes.join(), mid.join(), 'the nodes of the second part of a composition');
          } else if (a.t === 'union') want = `Target ${idOf(a.a)}, Target ${idOf(a.b)}`;
          else want = `Check ${idOf(a.f)}`;
        } else {
          want = '';
          const f = r.form as Dia;
          for (const x of r.nodes) if (!eq(r.prob!.get(x)!, checker.diamond(x, f).prob)) throw new Error('the number of a probability procedure is not the one of the model checker');
        }
        same(below, want, `the rows below row ${id}`);
      });
      steps.forEach((s, i) => {
        const r = rows[s.row];
        if (!(r.enter <= i && i <= r.leave)) throw new Error(`step ${i} is not in its row`);
        if (s.line !== '' && !PSEUDOCODE[s.proc].lines.some(l => l.key === s.line)) throw new Error(`no line ${s.line} in ${s.proc}`);
        if (s.views.length !== 1 && s.views.length !== r.nodes.length) throw new Error(`step ${i} has ${s.views.length} views`);
        s.views.forEach((v, k) => {
          reads(v.say);
          same(v.x, s.views.length === 1 ? -1 : r.nodes[k], 'the node of a view');
          for (const id of [...v.focus, ...v.a, ...v.b, ...v.reach, ...v.values.map(([n]) => n)]) if (!(id >= 0 && id < d.nodes.length)) throw new Error('a view names a node that the p-document does not have');
          if (!v.figure) return;
          figures++;
          const x = v.x < 0 ? r.nodes[0] : v.x;
          const dia = checker.diamond(x, r.form as Dia);
          const choicesOf = (nodes: number[]) => nodes.filter(c => d.nodes[c].parent >= 0 && d.nodes[d.nodes[c].parent].kind !== 'ord');
          const product = (cs: number[]) => cs.reduce((q, c) => mulQ(q, d.nodes[c].prob!), ONE);
          if (v.figure.kind === 'chains') {
            same(v.figure.chains.map(c => c.target).join(), dia.targetsA.join(), 'the targets of the chains');
            for (const c of v.figure.chains) {
              draws(c.text);
              same(c.nodes[0], 0, 'the first node of a chain');
              same(c.nodes[c.nodes.length - 1], c.target, 'the last node of a chain');
              c.nodes.forEach((n, j) => j > 0 && same(d.nodes[n].parent, c.nodes[j - 1], 'the parent of a node of a chain'));
              same(c.choices.join(), choicesOf(c.nodes).join(), 'the choices of a chain');
              if (!eq(c.prob, product(c.choices))) throw new Error('the probability of a chain is not the product of its choices');
            }
            if (s.kind === 'return') same(new Map(v.values).get(0), plainQ(dia.prob), 'the number at the root');
          } else {
            same(v.figure.pairs.map(p => `${p.y} ${p.z}`).join(), dia.pairs.map(([y, z]) => `${y} ${z}`).join(), 'the pairs of the trees');
            const different = new Set<string>();
            for (const p of v.figure.pairs) {
              draws(p.text || '0');
              const tree = checker.pairTree(p.y, p.z);
              same(p.separated, tree === null, 'whether a pair is separated');
              same(p.choices.join(), choicesOf(p.nodes).join(), 'the choices of the tree of a pair');
              same(p.nodes.join(), [...checker.reachOf([p.y, p.z])].sort((a, b) => a - b).join(), 'the nodes of the tree of a pair');
              if (tree === null) same(p.prob, null, 'the probability of a separated pair');
              else {
                same(p.choices.join(), tree.join(), 'the choices that PairTree returns');
                if (!eq(p.prob!, product(tree))) throw new Error('the probability of a tree is not the product of its choices');
                different.add(tree.join());
              }
            }
            same(v.figure.trees, different.size, 'the number of different trees');
          }
        });
      });
      return figures;
    };

    const hasTheCallsOf = (run: CallRun, t: Trace) => {
      const inLines = new Set<string>();
      for (const p of t.parts) {
        if (p.kind !== 'call') continue;
        if (p.proc === 'Check') inLines.add(`Check ${idOf(p.form!)} ${p.x}`);
        else if (p.proc === 'Target') inLines.add(`Target ${idOf(p.path!)} ${p.x}`);
        else if ((p.proc === 'probAtLeastOneTarget' || p.proc === 'probAtLeastOnePair') && t.parts[p.parent].proc === 'Check') inLines.add(`${p.proc} ${idOf(t.parts[p.parent].form!)} ${t.parts[p.parent].x}`);
      }
      const inRows = new Set<string>();
      for (const r of run.rows) for (const x of r.nodes) inRows.add(`${r.proc} ${idOf((r.proc === 'Target' ? r.path : r.form)!)} ${x}`);
      same([...inRows].sort().join('; '), [...inLines].sort().join('; '), 'the calls of the rows');
      run.steps.forEach((s, i) => {
        const j = toLines(run, t, i);
        const r = run.rows[s.row];
        const line = t.steps[j].stack[t.steps[j].stack.length - 1];
        same(line.proc === 'Pairs' || line.proc === 'PairsDifferent' ? 'Check' : line.proc, r.proc, 'the procedure of the line of a row');
        same(toCalls(run, t, j), r.enter, 'the row of the line of a row');
      });
      t.steps.forEach((_, j) => {
        const i = toCalls(run, t, j);
        if (!(i >= 0 && i < run.steps.length && run.rows[run.steps[i].row].enter === i)) throw new Error(`the line ${j} goes to no row`);
      });
    };

    it('has the shape of the formula and the values of the model checker, on random p-documents', () => {
      const rand = rng(20261222);
      const DOCS = 300;
      const FORMULAS = 6;
      let runs = 0;
      let rowCount = 0;
      let stepCount = 0;
      let several = 0;
      let figures = 0;
      let longest = 0;
      let lineSteps = 0;
      for (let i = 0; i < DOCS; i++) {
        const d = indexTree(randomDoc(rand, 12));
        if (validate(d).length) throw new Error('the generator made an invalid p-document');
        for (let j = 0; j < FORMULAS; j++) {
          const f = randomForm(rand, 3);
          const checker = new Checker(d);
          for (const n of d.nodes) {
            if (n.kind !== 'ord') continue;
            const run = callRun(d, n.id, f);
            expect(run.holds).toBe(checker.check(n.id, f));
            figures += isTheFormula(run, d, checker);
            const t = trace(d, n.id, f, 20000);
            if (!t.stopped) hasTheCallsOf(run, t);
            runs++;
            rowCount += run.rows.length;
            stepCount += run.steps.length;
            several += run.rows.filter(r => r.nodes.length > 1).length;
            longest = Math.max(longest, run.steps.length);
            lineSteps += t.steps.length;
          }
        }
      }
      console.log(`calls: ${DOCS} p-documents (at most 12 nodes), ${FORMULAS} formulas each, ${runs} runs, ${rowCount} rows of which ${several} with several nodes, ${stepCount} steps, longest ${longest}, ${figures} views with a drawing, against ${lineSteps} steps line by line`);
    }, 60000);

    it('gives the library runs in a few steps', () => {
      const lib = doc(LIBRARY);
      const f = form('⟨↓↓↓[book]⟩_0.9');
      const run = callRun(lib, 0, f);
      isTheFormula(run, lib, new Checker(lib));
      hasTheCallsOf(run, trace(lib, 0, f));
      expect(run.rows.map(r => `${r.proc} ${r.nodes.length}`)).toEqual([
        'Check 1', 'Target 1', 'Target 1', 'Target 1', 'Target 1', 'Target 3', 'Target 7', 'Target 11', 'Check 11', 'probAtLeastOneTarget 1',
      ]);
      expect(run.steps.length).toBe(16);
      expect(run.rows[5].each).toBe('x \\in \\{\\mathit{fiction},\\,\\mathit{classics},\\,\\mathit{science}\\}');
      expect(run.rows[8].result).toBe('\\text{true at 11 of 11}');
      expect(run.rows[9].result).toBe('1');
      const chains = run.steps[run.rows[9].enter].views[0].figure!;
      expect(chains.kind === 'chains' && chains.chains.length).toBe(11);
      expect(run.holds).toBe(true);

      const g = form('¬⟨↓[fiction]↓↓ =_price ↓[classics]↓↓⟩_0.01');
      const none = callRun(lib, 0, g);
      isTheFormula(none, lib, new Checker(lib));
      hasTheCallsOf(none, trace(lib, 0, g));
      expect(none.rows.length).toBe(19);
      const last = none.rows[none.rows.length - 1];
      expect(last.proc).toBe('probAtLeastOnePair');
      expect(none.steps[last.enter].kind).toBe('whole');
      expect(none.steps[last.enter].views[0].say).toContain('There is no pair');
      expect(none.holds).toBe(true);

      const empty = callRun(lib, 0, form('⟨↓↓↓↓↓⟩_0.5'));
      isTheFormula(empty, lib, new Checker(lib));
      expect(empty.rows.some(r => r.proc === 'probAtLeastOneTarget')).toBe(false);
      expect(empty.steps[empty.steps.length - 1].line).toBe('dia.none.r');
      expect(empty.holds).toBe(false);

      const h = form('⟨↓↓[⟨↓⟩_0.5]⟩_0.3');
      const nested = callRun(lib, 0, h);
      isTheFormula(nested, lib, new Checker(lib));
      hasTheCallsOf(nested, trace(lib, 0, h));
      expect(nested.rows.find(r => r.proc === 'Check' && r.parent > 0)!.nodes.length).toBe(7);
      const inner = nested.rows.filter(r => r.proc === 'probAtLeastOneTarget');
      expect(inner.map(r => r.nodes.length)).toEqual([4, 1]);
      expect(nested.steps[inner[0].enter].views.length).toBe(4);
      console.log(`library: ⟨↓↓↓[book]⟩_0.9 in ${run.rows.length} rows and ${run.steps.length} steps, ¬⟨↓[fiction]↓↓ =_price ↓[classics]↓↓⟩_0.01 in ${none.rows.length} rows and ${none.steps.length} steps, ⟨↓↓[⟨↓⟩_0.5]⟩_0.3 in ${nested.rows.length} rows and ${nested.steps.length} steps`);
    });

    it('draws the chains and the trees of the examples of the article', () => {
      const d = doc(TARGETS);
      const run = callRun(d, 0, form('⟨↓↓ ∪ ↓[p]⟩_0.9'));
      isTheFormula(run, d, new Checker(d));
      const row = run.rows.find(r => r.proc === 'probAtLeastOneTarget')!;
      const first = run.steps[row.enter].views[0];
      const fig = first.figure!;
      if (fig.kind !== 'chains') throw new Error('no chains');
      expect(fig.chains.map(c => `${d.nodes[c.target].label}: ${c.text}`)).toEqual([
        't1: 0.8\\cdot 0.6=0.48', 't2: 0.8\\cdot 0.3=0.24', 't3: 0.8\\cdot 0.5=0.4', 't4: 0.5\\cdot 0.4=0.2', 't5: 0.5',
      ]);
      expect(fig.chains[0].nodes.map(n => d.nodes[n].label)).toEqual(['r', 'v', 'a', 'u1', 't1']);
      const numbers = new Map(run.steps[row.leave].views[0].values.map(([n, text]) => [d.nodes[n].label, text]));
      expect([numbers.get('u1'), numbers.get('a'), numbers.get('r')]).toEqual(['0.9', '0.95', '0.904']);
      expect(row.result).toBe('0.904');
      expect(run.steps[run.steps.length - 1].views[0].say).toContain('0.904 \\ge 0.9');

      const e = doc(PAIRS);
      const pair = callRun(e, 0, form('⟨↓ =_e ↓↓⟩_0.5'));
      isTheFormula(pair, e, new Checker(e));
      const prow = pair.rows.find(r => r.proc === 'probAtLeastOnePair')!;
      const trees = pair.steps[prow.enter].views[0].figure!;
      if (trees.kind !== 'trees') throw new Error('no trees');
      expect(trees.pairs.map(p => `(${e.nodes[p.y].label},${e.nodes[p.z].label}) ${p.separated ? 'never' : p.text}`)).toEqual([
        "(a,b') 0.5\\cdot 0.5=0.25", "(a,m2') 0.5\\cdot 0.3=0.15", "(b,c') 0.5\\cdot 0.5=0.25", "(c,a') 0.5\\cdot 0.5=0.25", "(m2,m1') never",
      ]);
      expect(trees.trees).toBe(4);
      expect(prow.label).toBe('\\mathrm{probAtLeastOnePair}(\\text{4 trees})');
      expect(pair.steps[prow.leave].views[0].say).toContain('0.5\\cdot 0.825 + 0.5\\cdot 0.25 = 0.5375');
      expect(pair.steps[prow.leave].line).toBe('ind.r');
      expect(prow.result).toBe('0.5375');
    });
  });
});

describe('the formulas that the page writes by itself', () => {
  it('are 22 different formulas of the library, each with its meaning, and use every operator', () => {
    const lib = doc(LIBRARY);
    const mc = new Checker(lib);
    expect(SUGGESTED.length).toBe(22);
    expect(new Set(SUGGESTED.map(s => s.formula)).size).toBe(22);
    const used = new Set<string>();
    const atoms = new Set<string>();
    const attrs = new Set<string>();
    const inPath = (p: Path): void => {
      used.add(`path ${p.t}`);
      if (p.t === 'seq' || p.t === 'union') (inPath(p.a), inPath(p.b));
      else if (p.t === 'test') inForm(p.f);
    };
    const inForm = (f: Form): void => {
      used.add(f.t);
      if (f.t === 'prop') atoms.add(f.p);
      else if (f.t === 'not') inForm(f.f);
      else if (f.t === 'and') (inForm(f.a), inForm(f.b));
      else if (f.t === 'dia') inPath(f.a);
      else (attrs.add(f.e), inPath(f.a), inPath(f.b));
    };
    const report: string[] = [];
    SUGGESTED.forEach((s, i) => {
      const f = form(s.formula);
      inForm(f);
      expect(asTyped(s.formula)).toBe(s.formula);
      expect(s.says.split('{x}').length).toBeGreaterThan(1);
      expect(s.says.endsWith('.')).toBe(true);
      const t = trace(lib, 0, f);
      expect(t.stopped).toBe(false);
      expect(t.holds).toBe(mc.check(0, f));
      report.push(`${i + 1} ${t.holds ? 'holds' : 'fails'} in ${t.steps.length} steps`);
    });
    expect([...used].sort()).toEqual(['and', 'dia', 'eq', 'neq', 'not', 'path down', 'path seq', 'path test', 'path union', 'prop']);
    for (const p of atoms) expect(lib.nodes.some(n => n.props.has(p))).toBe(true);
    for (const e of attrs) expect(lib.nodes.some(n => n.data.has(e))).toBe(true);
    console.log(`suggested: ${report.join('; ')}`);
  });

  it('shows every formula once before any is shown again, and never the same one twice in a row', () => {
    let state = 12345;
    const random = () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
    let rounds = 0;
    for (const count of [1, 2, 3, 20]) {
      for (let run = 0; run < 200; run++) {
        let seen: number[] = [];
        const shown: number[] = [];
        for (let k = 0; k < 5 * count; k++) {
          const next = nextSuggested(seen, count, random);
          seen = next.seen;
          shown.push(next.pick);
        }
        for (let r = 0; r < 5; r++) {
          expect([...shown.slice(r * count, (r + 1) * count)].sort((a, b) => a - b)).toEqual(Array.from({ length: count }, (_, i) => i));
          rounds++;
        }
        if (count > 1) for (let k = 1; k < shown.length; k++) expect(shown[k]).not.toBe(shown[k - 1]);
      }
    }
    expect(nextSuggested([], 20, () => 0).pick).toBe(0);
    expect(nextSuggested([], 20, () => 0.999999).pick).toBe(19);
    expect(nextSuggested([], 20, () => 1).pick).toBe(19);
    console.log(`suggested: ${rounds} rounds of 1, 2, 3 and 20 formulas`);
  });
});
