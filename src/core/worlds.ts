import { type Doc, dataOf } from './pdoc';
import type { Dia, Form, Path } from './formula';
import { type Q, ZERO, ONE, add, sub, mul, cmp } from './rational';

export interface World {
  p: Q;
  keep: Set<number>;
}

type Option = { p: Q; ids: number[] };

const cross = (xs: Option[], ys: Option[]): Option[] =>
  xs.flatMap(x => ys.map(y => ({ p: mul(x.p, y.p), ids: [...x.ids, ...y.ids] })));

export function worlds(doc: Doc): World[] {
  const { nodes } = doc;
  const below = (v: number): Option[] => {
    const n = nodes[v];
    let options: Option[] = [{ p: ONE, ids: [v] }];
    if (n.kind === 'mux') {
      let rest = ONE;
      const out: Option[] = [];
      for (const c of n.children) {
        const pc = nodes[c].prob ?? ZERO;
        rest = sub(rest, pc);
        for (const o of below(c)) out.push({ p: mul(pc, o.p), ids: [v, ...o.ids] });
      }
      out.push({ p: rest, ids: [v] });
      return out.filter(o => cmp(o.p, ZERO) > 0);
    }
    for (const c of n.children) {
      const pc = n.kind === 'ind' ? nodes[c].prob ?? ZERO : ONE;
      const present = below(c).map(o => ({ p: mul(pc, o.p), ids: o.ids }));
      const absent: Option[] = n.kind === 'ind' ? [{ p: sub(ONE, pc), ids: [] }] : [];
      options = cross(options, [...present, ...absent]).filter(o => cmp(o.p, ZERO) > 0);
    }
    return options;
  };
  return below(0).map(o => ({ p: o.p, keep: new Set(o.ids) }));
}

export class Semantics {
  readonly ws: World[];
  private memo = new Map<Form, Map<number, boolean>>();

  constructor(readonly doc: Doc) {
    this.ws = worlds(doc);
  }

  private children(w: World, x: number): number[] {
    const out: number[] = [];
    for (const c of this.doc.nodes[x].children) {
      if (!w.keep.has(c)) continue;
      if (this.doc.nodes[c].kind === 'ord') out.push(c);
      else out.push(...this.children(w, c));
    }
    return out;
  }

  image(a: Path, w: World, x: number): Set<number> {
    const out = new Set<number>();
    switch (a.t) {
      case 'down':
        for (const y of this.children(w, x)) out.add(y);
        break;
      case 'seq':
        for (const y of this.image(a.a, w, x)) for (const z of this.image(a.b, w, y)) out.add(z);
        break;
      case 'union':
        for (const y of this.image(a.a, w, x)) out.add(y);
        for (const y of this.image(a.b, w, x)) out.add(y);
        break;
      case 'test':
        if (this.sat(x, a.f)) out.add(x);
    }
    return out;
  }

  inEvent(x: number, f: Dia, w: World): boolean {
    if (!w.keep.has(x)) return false;
    const ys = this.image(f.a, w, x);
    if (f.t === 'dia') return ys.size > 0;
    const zs = this.image(f.b, w, x);
    return [...ys].some(y =>
      [...zs].some(z => (dataOf(this.doc, f.e, y) === dataOf(this.doc, f.e, z)) === (f.t === 'eq')));
  }

  prob(x: number, f: Dia): Q {
    let total = ZERO;
    for (const w of this.ws) if (this.inEvent(x, f, w)) total = add(total, w.p);
    return total;
  }

  sat(x: number, f: Form): boolean {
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
        v = !this.sat(x, f.f);
        break;
      case 'and':
        v = this.sat(x, f.a) && this.sat(x, f.b);
        break;
      default:
        v = cmp(this.prob(x, f), f.q) >= 0;
    }
    byNode.set(x, v);
    return v;
  }
}
