import { type Dia, type Form, type Path, isDia } from './formula';
import type { Checker, DiamondResult } from './mc';

export interface Row {
  f: Form;
  depth: number;
  at: number[];
  trueAt: number[];
  direct: boolean;
  dia: DiamondResult | null;
  reaches: number[];
}

export interface Reach {
  r: DiamondResult;
  at: number;
  direct: boolean;
}

export interface Explanation {
  x: number;
  holds: boolean;
  rows: Row[];
  diamonds: DiamondResult[];
  reaches: Reach[];
}

const conjuncts = (f: Form): Form[] => (f.t === 'and' ? [...conjuncts(f.a), ...conjuncts(f.b)] : [f]);

const union = (sets: number[][]): number[] => [...new Set(sets.flat())].sort((m, n) => m - n);

export function explain(checker: Checker, x: number, formula: Form): Explanation {
  const rows: Row[] = [];
  const diamonds: DiamondResult[] = [];
  const reaches: Reach[] = [];

  const visit = (f: Form, at: number[], depth: number, direct: boolean) => {
    let dia: DiamondResult | null = null;
    if (direct && isDia(f)) diamonds.push((dia = checker.diamond(x, f)));
    const own: number[] = [];
    if (isDia(f)) {
      for (const v of at) {
        own.push(reaches.length);
        reaches.push({ r: checker.diamond(v, f), at: v, direct });
      }
    }
    rows.push({ f, depth, at, trueAt: at.filter(v => checker.check(v, f)), direct, dia, reaches: own });
    if (f.t === 'not') visit(f.f, at, depth + 1, direct);
    else if (f.t === 'and') for (const g of conjuncts(f)) visit(g, at, depth + 1, direct);
    else if (isDia(f)) {
      walk(f.a, at, depth + 1);
      if (f.t !== 'dia') walk((f as Extract<Dia, { t: 'eq' | 'neq' }>).b, at, depth + 1);
    }
  };

  const walk = (a: Path, from: number[], depth: number): number[] => {
    switch (a.t) {
      case 'down':
        return union(from.map(v => checker.ordinaryChildren(v)));
      case 'seq':
        return walk(a.b, walk(a.a, from, depth), depth);
      case 'union':
        return union([walk(a.a, from, depth), walk(a.b, from, depth)]);
      case 'test':
        visit(a.f, from, depth, false);
        return from.filter(v => checker.check(v, a.f));
    }
  };

  visit(formula, [x], 0, true);
  return { x, holds: checker.check(x, formula), rows, diamonds, reaches };
}

export interface InDocument {
  reached: boolean;
  a: number[];
  b: number[];
  ends: number[];
}

export function inDocument(r: DiamondResult, keep: ReadonlySet<number>): InDocument {
  const a = r.targetsA.filter(y => keep.has(y));
  if (r.dia.t === 'dia') return { reached: a.length > 0, a, b: [], ends: a };
  const b = r.targetsB.filter(z => keep.has(z));
  const ends = new Set<number>();
  for (const [y, z] of r.pairs) if (keep.has(y) && keep.has(z)) ends.add(y).add(z);
  return { reached: ends.size > 0, a, b, ends: [...ends].sort((m, n) => m - n) };
}
