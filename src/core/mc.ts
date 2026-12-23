import { type Doc, dataOf } from './pdoc';
import { type Dia, type Form, type Path, topDiamonds, topProps } from './formula';
import { type Q, ZERO, ONE, add, sub, mul, cmp } from './rational';

export type Expr =
  | { k: 'one' }
  | { k: 'num'; text: string }
  | { k: 'mul'; xs: Expr[] }
  | { k: 'sum'; xs: Expr[] }
  | { k: 'comp'; xs: Expr[] };

const E_ONE: Expr = { k: 'one' };
const E_ZERO: Expr = { k: 'num', text: '0' };

function times(p: Expr, e: Expr): Expr {
  if (e.k === 'one') return p;
  return { k: 'mul', xs: [p, ...(e.k === 'mul' ? e.xs : [e])] };
}
const sumOf = (xs: Expr[]): Expr => (xs.length === 0 ? E_ZERO : xs.length === 1 ? xs[0] : { k: 'sum', xs });
const compOf = (xs: Expr[]): Expr => (xs.length === 0 ? E_ZERO : xs.length === 1 ? xs[0] : { k: 'comp', xs });

export type Tree = number[];

export interface DiamondResult {
  dia: Dia;
  targetsA: number[];
  targetsB: number[];
  pairs: [number, number][];
  separated: [number, number][];
  reach: Set<number>;
  prob: Q;
  expr: Expr | null;
  holds: boolean;
}

export interface Evaluation {
  holds: boolean;
  diamonds: DiamondResult[];
  props: string[];
}

export class Checker {
  private memo = new Map<Form, Map<number, boolean>>();
  private results = new Map<Dia, Map<number, DiamondResult>>();

  constructor(readonly doc: Doc) {}

  private p(c: number): Q {
    return this.doc.nodes[c].prob ?? ZERO;
  }

  ordinaryChildren(v: number): number[] {
    const out: number[] = [];
    for (const c of this.doc.nodes[v].children) {
      if (this.doc.nodes[c].kind === 'ord') out.push(c);
      else out.push(...this.ordinaryChildren(c));
    }
    return out;
  }

  target(a: Path, x: number): number[] {
    const set = new Set<number>();
    switch (a.t) {
      case 'down':
        return this.ordinaryChildren(x);
      case 'seq':
        for (const y of this.target(a.a, x)) for (const z of this.target(a.b, y)) set.add(z);
        break;
      case 'union':
        for (const y of this.target(a.a, x)) set.add(y);
        for (const y of this.target(a.b, x)) set.add(y);
        break;
      case 'test':
        return this.check(x, a.f) ? [x] : [];
    }
    return [...set].sort((m, n) => m - n);
  }

  reachOf(ends: Iterable<number>): Set<number> {
    const reach = new Set<number>();
    for (const t of ends) {
      for (let c = t; c >= 0 && !reach.has(c); c = this.doc.nodes[c].parent) reach.add(c);
    }
    return reach;
  }

  check(x: number, f: Form): boolean {
    let byNode = this.memo.get(f);
    if (!byNode) this.memo.set(f, (byNode = new Map()));
    const known = byNode.get(x);
    if (known !== undefined) return known;
    let v: boolean;
    switch (f.t) {
      case 'prop':
        v = this.doc.nodes[x].props.has(f.p);
        break;
      case 'not':
        v = !this.check(x, f.f);
        break;
      case 'and':
        v = this.check(x, f.a) && this.check(x, f.b);
        break;
      default:
        v = this.diamond(x, f).holds;
    }
    byNode.set(x, v);
    return v;
  }

  diamond(x: number, f: Dia): DiamondResult {
    let byNode = this.results.get(f);
    if (!byNode) this.results.set(f, (byNode = new Map()));
    const known = byNode.get(x);
    if (known) return known;
    let r: DiamondResult;
    if (f.t === 'dia') {
      const targets = this.target(f.a, x);
      const reach = this.reachOf(targets);
      const { value, expr } = targets.length === 0 ? { value: ZERO, expr: E_ZERO } : this.probAtLeastOneTarget(new Set(targets), reach, 0);
      r = {
        dia: f, targetsA: targets, targetsB: [], pairs: [], separated: [], reach,
        prob: value, expr, holds: cmp(value, f.q) >= 0,
      };
    } else {
      const targetsA = this.target(f.a, x);
      const targetsB = this.target(f.b, x);
      const pairs = this.pairs(targetsA, targetsB, f.e, f.t === 'eq');
      const trees: Tree[] = [];
      const separated: [number, number][] = [];
      const ends = new Set<number>();
      for (const [y, z] of pairs) {
        const tree = this.pairTree(y, z);
        if (tree === null) separated.push([y, z]);
        else {
          trees.push(tree);
          ends.add(y).add(z);
        }
      }
      const value = this.probAtLeastOnePair(trees);
      r = {
        dia: f, targetsA, targetsB, pairs, separated, reach: this.reachOf(ends),
        prob: value, expr: null, holds: cmp(value, f.q) >= 0,
      };
    }
    byNode.set(x, r);
    return r;
  }

  probAtLeastOneTarget(targets: Set<number>, reach: Set<number>, v: number): { value: Q; expr: Expr } {
    if (targets.has(v)) return { value: ONE, expr: E_ONE };
    const node = this.doc.nodes[v];
    const choices = node.children.filter(c => reach.has(c));
    const num = (c: number): Expr => ({ k: 'num', text: this.doc.nodes[c].probText ?? '0' });
    if (node.kind === 'mux') {
      let value = ZERO;
      const terms: Expr[] = [];
      for (const c of choices) {
        const r = this.probAtLeastOneTarget(targets, reach, c);
        value = add(value, mul(this.p(c), r.value));
        terms.push(times(num(c), r.expr));
      }
      return { value, expr: sumOf(terms) };
    }
    let none = ONE;
    const parts: Expr[] = [];
    for (const c of choices) {
      const r = this.probAtLeastOneTarget(targets, reach, c);
      const here = node.kind === 'ind' ? mul(this.p(c), r.value) : r.value;
      none = mul(none, sub(ONE, here));
      parts.push(node.kind === 'ind' ? times(num(c), r.expr) : r.expr);
    }
    return { value: sub(ONE, none), expr: compOf(parts) };
  }

  pairs(targetsA: number[], targetsB: number[], e: string, equal: boolean): [number, number][] {
    const out: [number, number][] = [];
    for (const y of targetsA) {
      for (const z of targetsB) {
        if ((dataOf(this.doc, e, y) === dataOf(this.doc, e, z)) === equal) out.push([y, z]);
      }
    }
    return out;
  }

  pairTree(y: number, z: number): Tree | null {
    const { nodes } = this.doc;
    const tree = new Set<number>();
    for (const t of [y, z]) {
      for (let c = t; nodes[c].parent >= 0; c = nodes[c].parent) {
        const u = nodes[c].parent;
        if (nodes[u].kind === 'ord') continue;
        if (nodes[u].kind === 'mux' && nodes[u].children.some(w => w !== c && tree.has(w))) return null;
        tree.add(c);
      }
    }
    return [...tree].sort((m, n) => m - n);
  }

  settle(trees: Tree[], happen: Set<number>, fail: Set<number>): Tree[] {
    return trees.filter(t => !t.some(c => fail.has(c))).map(t => t.filter(c => !happen.has(c)));
  }

  probAtLeastOnePair(trees: Tree[]): Q {
    if (trees.some(t => t.length === 0)) return ONE;
    if (trees.length === 0) return ZERO;
    const { nodes } = this.doc;
    const c = trees[0][0];
    const u = nodes[c].parent;
    if (nodes[u].kind === 'ind') {
      const yes = this.probAtLeastOnePair(this.settle(trees, new Set([c]), new Set()));
      const no = this.probAtLeastOnePair(this.settle(trees, new Set(), new Set([c])));
      return add(mul(this.p(c), yes), mul(sub(ONE, this.p(c)), no));
    }
    let total = ZERO;
    let rest = ONE;
    for (const w of nodes[u].children) {
      const others = new Set(nodes[u].children.filter(o => o !== w));
      total = add(total, mul(this.p(w), this.probAtLeastOnePair(this.settle(trees, new Set([w]), others))));
      rest = sub(rest, this.p(w));
    }
    const none = this.probAtLeastOnePair(this.settle(trees, new Set(), new Set(nodes[u].children)));
    return add(total, mul(rest, none));
  }
}

export function evaluate(doc: Doc, x: number, f: Form): Evaluation {
  const checker = new Checker(doc);
  const holds = checker.check(x, f);
  return {
    holds,
    diamonds: topDiamonds(f).map(d => checker.diamond(x, d)),
    props: topProps(f),
  };
}
