import type { Doc, TNode } from './pdoc';
import { type Q, ZERO, ONE, add, sub, mul, cmp } from './rational';

export interface DstChoice {
  kept: number[];
  open: boolean;
  factor: Q | null;
}

export interface PossibleDoc {
  index: bigint;
  keep: number[];
  prob: Q;
  choices: Map<number, DstChoice>;
}

export type Fixed = ReadonlyMap<number, readonly number[]>;

export function agrees(d: PossibleDoc, fixed: Fixed): boolean {
  for (const [u, kept] of fixed) {
    const c = d.choices.get(u);
    if (!c || c.kept.length !== kept.length || !kept.every(x => c.kept.includes(x))) return false;
  }
  return true;
}

export class PxSpace {
  readonly count: bigint;
  private readonly cnt: bigint[];
  private readonly some: bigint[];
  private readonly pNone: Q[];
  private readonly hasFix: boolean[];
  private readonly quiet: boolean[];
  private readonly noneOK: boolean[];

  constructor(readonly doc: Doc, readonly fixed: Fixed = new Map()) {
    const { nodes } = doc;
    this.cnt = new Array<bigint>(nodes.length).fill(1n);
    this.some = new Array<bigint>(nodes.length).fill(0n);
    this.pNone = new Array<Q>(nodes.length).fill(ZERO);
    this.hasFix = new Array<boolean>(nodes.length).fill(false);
    this.quiet = new Array<boolean>(nodes.length).fill(true);
    this.noneOK = new Array<boolean>(nodes.length).fill(false);
    for (let v = nodes.length - 1; v >= 0; v--) {
      const n = nodes[v];
      this.hasFix[v] = fixed.has(v) || n.children.some(c => this.hasFix[c]);
      if (n.kind === 'ord') {
        this.cnt[v] = n.children.reduce((t, c) => t * this.radix(c), 1n);
        this.quiet[v] = !this.hasFix[v];
        continue;
      }
      this.pNone[v] = n.kind === 'ind' ? n.children.reduce((p, c) => mul(p, this.pWithout(c)), ONE) : this.muxNone(v);
      const empty = (fixed.get(v)?.length ?? 0) === 0 && n.children.every(c => this.quiet[c]);
      this.noneOK[v] = cmp(this.pNone[v], ZERO) > 0 && empty;
      this.quiet[v] = cmp(this.p(v), ZERO) > 0 && cmp(this.pNone[v], ZERO) > 0 ? empty : !this.hasFix[v];
      if (n.kind === 'ind') {
        const all = n.children.reduce((t, c) => t * (this.with(v, c) + this.without(v, c)), 1n);
        const none = n.children.every(c => this.without(v, c) === 1n);
        this.some[v] = all - (none ? 1n : 0n);
      } else {
        this.some[v] = n.children.reduce((t, c) => t + this.with(v, c), 0n);
      }
    }
    this.count = this.cnt[0];
  }

  private p(c: number): Q {
    return this.doc.nodes[c].prob ?? ZERO;
  }

  private radix(c: number): bigint {
    if (this.doc.nodes[c].kind === 'ord') return this.cnt[c];
    return this.some[c] + (this.noneOK[c] ? 1n : 0n);
  }

  private with(d: number, c: number): bigint {
    if (cmp(this.p(c), ZERO) <= 0) return 0n;
    const kept = this.fixed.get(d);
    if (kept && !kept.includes(c)) return 0n;
    const n = this.doc.nodes[d];
    if (n.kind === 'mux') {
      if (kept && kept.length !== 1) return 0n;
      if (n.children.some(o => o !== c && this.hasFix[o])) return 0n;
    }
    return this.doc.nodes[c].kind === 'ord' ? this.cnt[c] : this.some[c];
  }

  private pWithout(c: number): Q {
    const p = this.p(c);
    const notChosen = sub(ONE, p);
    return this.doc.nodes[c].kind === 'ord' ? notChosen : add(notChosen, mul(p, this.pNone[c]));
  }

  private without(d: number, c: number): bigint {
    if (this.fixed.get(d)?.includes(c)) return 0n;
    return cmp(this.pWithout(c), ZERO) > 0 && this.quiet[c] ? 1n : 0n;
  }

  private muxNone(v: number): Q {
    let none = ONE;
    let viaChild = ZERO;
    for (const c of this.doc.nodes[v].children) {
      none = sub(none, this.p(c));
      if (this.doc.nodes[c].kind !== 'ord') viaChild = add(viaChild, mul(this.p(c), this.pNone[c]));
    }
    return add(none, viaChild);
  }

  at(k: bigint): PossibleDoc {
    if (k < 0n || k >= this.count) throw new RangeError(`no possible document at position ${k}`);
    const out: PossibleDoc = { index: k, keep: [], prob: ONE, choices: new Map() };
    out.prob = this.ord(0, k, out);
    out.keep.sort((a, b) => a - b);
    return out;
  }

  private digits(k: bigint, radices: bigint[]): bigint[] {
    const ds = new Array<bigint>(radices.length).fill(0n);
    for (let i = radices.length - 1; i >= 0; i--) {
      ds[i] = k % radices[i];
      k /= radices[i];
    }
    return ds;
  }

  private ord(x: number, k: bigint, out: PossibleDoc): Q {
    out.keep.push(x);
    const kids = this.doc.nodes[x].children;
    const ds = this.digits(k, kids.map(c => this.radix(c)));
    let prob = ONE;
    kids.forEach((c, i) => {
      prob = mul(prob, this.doc.nodes[c].kind === 'ord' ? this.ord(c, ds[i], out) : this.dst(c, ds[i], out));
    });
    return prob;
  }

  private dst(d: number, k: bigint, out: PossibleDoc): Q {
    const n = this.doc.nodes[d];
    const below = (c: number, j: bigint) => (this.doc.nodes[c].kind === 'ord' ? this.ord(c, j, out) : this.dst(c, j, out));
    if (k === this.some[d]) {
      out.choices.set(d, { kept: [], open: false, factor: this.pNone[d] });
      for (const c of n.children) this.open(c, out);
      return this.pNone[d];
    }
    const kept: number[] = [];
    let factor = ONE;
    let rest = ONE;
    if (n.kind === 'ind') {
      const ds = this.digits(k, n.children.map(c => this.with(d, c) + this.without(d, c)));
      n.children.forEach((c, i) => {
        if (ds[i] < this.with(d, c)) {
          kept.push(c);
          factor = mul(factor, this.p(c));
          rest = mul(rest, below(c, ds[i]));
        } else {
          factor = mul(factor, this.pWithout(c));
          this.open(c, out);
        }
      });
    } else {
      for (const c of n.children) {
        const w = this.with(d, c);
        if (k < w) {
          kept.push(c);
          factor = this.p(c);
          rest = below(c, k);
          break;
        }
        k -= w;
      }
    }
    out.choices.set(d, { kept, open: false, factor });
    return mul(factor, rest);
  }

  private open(c: number, out: PossibleDoc): void {
    const n = this.doc.nodes[c];
    if (n.kind === 'ord' || cmp(this.p(c), ZERO) <= 0 || cmp(this.pNone[c], ZERO) <= 0) return;
    out.choices.set(c, { kept: [], open: true, factor: null });
    for (const g of n.children) this.open(g, out);
  }

  tree(d: PossibleDoc): { tree: TNode; ids: number[] } {
    const { nodes } = this.doc;
    const keep = new Set(d.keep);
    const ids: number[] = [];
    const build = (x: number): TNode => {
      ids.push(x);
      const t = nodes[x].t;
      return { kind: 'ord', label: t.label, prob: null, props: t.props, data: t.data, children: under(x) };
    };
    const under = (v: number): TNode[] =>
      nodes[v].children.flatMap(c => (nodes[c].kind !== 'ord' ? under(c) : keep.has(c) ? [build(c)] : []));
    return { tree: build(0), ids };
  }
}
