import type { Doc } from './pdoc';
import type { Dia, Form, Path } from './formula';
import { Checker, type Tree } from './mc';
import { type Q, ONE, ZERO, add, mul, sub } from './rational';
import { formTex, labelTex, nodeTex, pathTex, setTex } from './tex';
import type { Proc } from './pseudocode';
import { type Trace, m, num, plain, sorted, truth } from './trace';

export type RowProc = 'Check' | 'Target' | 'probAtLeastOneTarget' | 'probAtLeastOnePair';

export interface CallRow {
  id: number;
  parent: number;
  depth: number;
  kids: number[];
  proc: RowProc;
  form?: Form;
  path?: Path;
  nodes: number[];
  label: string;
  each: string | null;
  result: string;
  enter: number;
  leave: number;
  truth?: Map<number, boolean>;
  targets?: Map<number, number[]>;
  prob?: Map<number, Q>;
}

export interface Chain {
  target: number;
  nodes: number[];
  choices: number[];
  prob: Q;
  text: string;
}

export interface PairFig {
  y: number;
  z: number;
  nodes: number[];
  choices: number[];
  separated: boolean;
  prob: Q | null;
  text: string;
}

export type Figure =
  | { kind: 'chains'; chains: Chain[] }
  | { kind: 'trees'; pairs: PairFig[]; trees: number };

export interface View {
  x: number;
  say: string;
  at: number;
  focus: number[];
  a: number[];
  b: number[];
  reach: number[];
  values: [number, string][];
  attr: string | null;
  figure: Figure | null;
}

export interface CallStep {
  row: number;
  kind: 'begin' | 'middle' | 'return' | 'whole';
  proc: Proc;
  line: string;
  views: View[];
}

export interface CallRun {
  rows: CallRow[];
  steps: CallStep[];
  holds: boolean;
}

const Y = m('y');
const Z = m('z');

class Build {
  rows: CallRow[] = [];
  steps: CallStep[] = [];
  readonly checker: Checker;

  constructor(private doc: Doc) {
    this.checker = new Checker(doc);
  }

  private n = (id: number) => nodeTex(this.doc, id);
  private set = (ids: number[]) => setTex(ids.map(this.n));
  private p = (c: number) => this.doc.nodes[c].prob ?? ZERO;
  private short = (ids: number[], most: number) =>
    ids.length <= most ? this.set(ids) : `\\{${ids.slice(0, most - 1).map(this.n).join(',\\,')},\\,\\dots\\}\\ \\text{(${ids.length} nodes)}`;
  private count = (k: number, one: string, many = `${one}s`) => (k === 1 ? `1 ${one}` : `${k} ${many}`);
  private where(yes: number[], all: number[]): string {
    if (yes.length === 0) return `at none of the ${all.length} nodes`;
    if (yes.length === all.length) return `at each of the ${all.length} nodes`;
    return `at ${yes.length} of the ${all.length} nodes: ${m(this.short(yes, 8))}`;
  }

  private row(parent: number, proc: RowProc, nodes: number[], label: string, more: Partial<CallRow> = {}): CallRow {
    const row: CallRow = {
      id: this.rows.length, parent, depth: parent < 0 ? 0 : this.rows[parent].depth + 1, kids: [], proc, nodes, label,
      each: nodes.length > 1 ? `x \\in ${this.short(nodes, 3)}` : null,
      result: '', enter: this.steps.length, leave: -1, ...more,
    };
    this.rows.push(row);
    if (parent >= 0) this.rows[parent].kids.push(row.id);
    return row;
  }
  private view(say: string, over: Partial<View> = {}): View {
    return { x: -1, say, at: -1, focus: [], a: [], b: [], reach: [], values: [], attr: null, figure: null, ...over };
  }
  private step(row: CallRow, kind: CallStep['kind'], proc: Proc, line: string, views: View[]) {
    this.steps.push({ row: row.id, kind, proc, line, views });
    if (kind === 'return' || kind === 'whole') row.leave = this.steps.length - 1;
  }

  private wayTo(ends: Iterable<number>): number[] {
    return sorted(this.checker.reachOf(ends));
  }
  private fromRoot(t: number): number[] {
    const out: number[] = [];
    for (let v = t; v >= 0; v = this.doc.nodes[v].parent) out.push(v);
    return out.reverse();
  }
  private isChoice = (c: number) => {
    const u = this.doc.nodes[c].parent;
    return u >= 0 && this.doc.nodes[u].kind !== 'ord';
  };
  private product(choices: number[]): { value: Q; text: string } {
    let value = ONE;
    for (const c of choices) value = mul(value, this.p(c));
    const text = choices.length === 0 ? '1' : choices.length === 1 ? num(value) : `${choices.map(c => num(this.p(c))).join('\\cdot ')}=${num(value)}`;
    return { value, text };
  }
  private down(sets: Map<number, number[]>): number[] {
    const out = new Set<number>();
    for (const [x, ys] of sets) for (const y of ys) for (let v = y; v !== x && v >= 0; v = this.doc.nodes[v].parent) out.add(v);
    return sorted(out);
  }

  check(xs: number[], f: Form, parent: number): CallRow {
    const one = xs.length === 1;
    const x0 = xs[0];
    const X = m(one ? this.n(x0) : 'x');
    const F = m(formTex(f));
    const at = one ? x0 : -1;
    const row = this.row(parent, 'Check', xs, `\\mathrm{Check}(${one ? this.n(x0) : 'x'},\\,${formTex(f)})`, { form: f });
    const holds = (x: number) => this.checker.check(x, f);
    const yes = xs.filter(holds);
    row.truth = new Map(xs.map(x => [x, holds(x)]));
    row.result = one ? `\\text{${truth(holds(x0))}}` : `\\text{true at ${yes.length} of ${xs.length}}`;
    const here = { at, focus: xs };
    const back = { at, focus: xs, a: yes };
    switch (f.t) {
      case 'prop': {
        const props = [...this.doc.nodes[x0].props];
        const V = props.length ? `\\{${props.map(labelTex).join(',\\,')}\\}` : '\\varnothing';
        this.step(row, 'whole', 'Check', 'atom.r', [this.view(one
          ? `The formula is the atom ${F}. ${m(`V(${this.n(x0)}) = ${V}`)}, and ${F} is ${yes.length ? '' : 'not '}in it. Returns ${truth(yes.length > 0)}.`
          : `The formula is the atom ${F}. It is in ${m('V(x)')} ${this.where(yes, xs)}.`, back)]);
        break;
      }
      case 'not': {
        const G = m(formTex(f.f));
        this.step(row, 'begin', 'Check', 'not', [this.view(`The formula is the negation of ${G}. Its answer is the opposite of the answer for ${G}, which is checked first.`, here)]);
        this.check(xs, f.f, row.id);
        this.step(row, 'return', 'Check', 'not.r', [this.view(one
          ? `${G} is ${truth(!holds(x0))} at ${X}, so its negation is ${truth(holds(x0))}. Returns ${truth(holds(x0))}.`
          : `The negation holds where ${G} fails: ${this.where(yes, xs)}.`, back)]);
        break;
      }
      case 'and': {
        const A = m(formTex(f.a));
        const B = m(formTex(f.b));
        this.step(row, 'begin', 'Check', 'and', [this.view(`The formula is a conjunction. It holds at ${one ? X : 'a node'} when both ${A} and ${B} hold ${one ? `at ${X}` : 'there'}. The two parts are checked one after the other.`, here)]);
        this.check(xs, f.a, row.id);
        this.check(xs, f.b, row.id);
        this.step(row, 'return', 'Check', 'and.r', [this.view(one
          ? `The two parts are ${truth(this.checker.check(x0, f.a))} and ${truth(this.checker.check(x0, f.b))}. Returns ${truth(holds(x0))}.`
          : `Both parts hold ${this.where(yes, xs)}.`, back)]);
        break;
      }
      case 'dia': {
        const A = m(pathTex(f.a));
        this.step(row, 'begin', 'Check', 'dia', [this.view(`The formula is a threshold. It holds at ${one ? X : `a node ${X}`} when the probability that, in the random document, ${A} leads from ${X} to some node is at least ${m(f.qText)}. First the targets: the nodes where ${A} ends when it starts at ${X}.`, here)]);
        this.target(xs, f.a, row.id);
        const withTargets = xs.filter(x => this.checker.diamond(x, f).targetsA.length > 0);
        if (withTargets.length) this.oneTarget(withTargets, f, row.id);
        const values = xs.map((x): [number, string] => [x, plain(this.checker.diamond(x, f).prob)]);
        if (one) {
          const pr = this.checker.diamond(x0, f).prob;
          const cmpTex = m(`${num(pr)} ${holds(x0) ? '\\ge' : '<'} ${f.qText}`);
          this.step(row, 'return', 'Check', withTargets.length ? 'dia.r' : 'dia.none.r', [this.view(withTargets.length
            ? `The probability is ${m(num(pr))}, and ${cmpTex}. Returns ${truth(holds(x0))}.`
            : `There is no target, so no possible document has a node where ${A} ends, and the probability is ${m('0')}. ${cmpTex}. Returns ${truth(holds(x0))}.`, { ...back, values })]);
        } else {
          const none = xs.length - withTargets.length;
          this.step(row, 'return', 'Check', 'dia.r', [this.view(`The probability is at least ${m(f.qText)} ${this.where(yes, xs)}.${none ? ` A node with no target has the probability ${m('0')}.` : ''}`, { ...back, values })]);
        }
        break;
      }
      default: {
        const equal = f.t === 'eq';
        const same = equal ? 'the same value' : 'different values';
        const A = m(pathTex(f.a));
        const B = m(pathTex(f.b));
        const e = m(labelTex(f.e));
        const pairsName = m(`\\mathrm{${equal ? 'Pairs' : 'PairsDifferent'}}`);
        this.step(row, 'begin', 'Check', f.t, [this.view(`The formula is a data ${equal ? 'equality' : 'difference'}. It holds at ${one ? X : `a node ${X}`} when the probability that, in the random document, ${A} leads from ${X} to a node ${Y} and ${B} leads from ${X} to a node ${Z} such that ${Y} and ${Z} have ${same} for the attribute ${e} is at least ${m(f.qText)}. First the targets of the two paths.`, here)]);
        this.target(xs, f.a, row.id);
        this.target(xs, f.b, row.id);
        const as = sorted(xs.flatMap(x => this.checker.diamond(x, f).targetsA));
        const bs = sorted(xs.flatMap(x => this.checker.diamond(x, f).targetsB));
        const pairs = one ? this.checker.diamond(x0, f).pairs.length : 0;
        this.step(row, 'middle', 'Check', `${f.t}.pairs`, [this.view(
          `${pairsName} gives the pairs ${m('(y, z)')} of a target ${Y} of ${A} and a target ${Z} of ${B} with ${same} for ${e}. The targets and the data are fixed by the model, so the pairs are built before any probability is used. ${one ? (pairs ? `There ${pairs === 1 ? 'is 1 pair' : `are ${pairs} pairs`}. ` : 'There is no pair.') : ''}${one && !pairs ? '' : 'The question is now the probability that at least one pair exists.'}`,
          { at, focus: [...xs, ...as, ...bs], a: as, b: bs, attr: f.e })]);
        this.onePair(xs, f, row.id);
        const values = xs.map((x): [number, string] => [x, plain(this.checker.diamond(x, f).prob)]);
        if (one) {
          const pr = this.checker.diamond(x0, f).prob;
          this.step(row, 'return', 'Check', `${f.t}.r`, [this.view(`The probability that at least one pair exists is ${m(num(pr))}, and ${m(`${num(pr)} ${holds(x0) ? '\\ge' : '<'} ${f.qText}`)}. Returns ${truth(holds(x0))}.`, { ...back, values })]);
        } else {
          this.step(row, 'return', 'Check', `${f.t}.r`, [this.view(`The probability is at least ${m(f.qText)} ${this.where(yes, xs)}.`, { ...back, values })]);
        }
      }
    }
    return row;
  }

  target(xs: number[], a: Path, parent: number): CallRow {
    const one = xs.length === 1;
    const x0 = xs[0];
    const X = m(one ? this.n(x0) : 'x');
    const at = one ? x0 : -1;
    const row = this.row(parent, 'Target', xs, `\\mathrm{Target}(${pathTex(a)},\\,${one ? this.n(x0) : 'x'})`, { path: a });
    const sets = new Map(xs.map(x => [x, this.checker.target(a, x)]));
    const all = sorted([...sets.values()].flat());
    row.targets = sets;
    row.result = all.length <= 2 ? this.set(all) : `\\text{${all.length} nodes}`;
    const here = { at, focus: xs };
    const back = { at, focus: [...xs, ...all], a: all, reach: this.down(sets) };
    const S = m(this.short(all, 8));
    switch (a.t) {
      case 'down':
        this.step(row, 'whole', 'Target', 'down.r', [this.view(one
          ? (all.length
            ? `The path is the step ${m('\\downarrow')}. It leads from ${X} to the ordinary nodes directly below ${X}, skipping the distributional nodes in between: ${S}.`
            : `The path is the step ${m('\\downarrow')}. There is no ordinary node below ${X}. Returns ${m('\\varnothing')}.`)
          : `The path is the step ${m('\\downarrow')}. From each of the ${xs.length} nodes it leads to the ordinary nodes directly below it, skipping the distributional nodes in between. Together they are ${S}.`, back)]);
        break;
      case 'seq': {
        const B = m(pathTex(a.a));
        const C = m(pathTex(a.b, true));
        this.step(row, 'begin', 'Target', 'seq', [this.view(`The path is a composition: first ${B}, then ${C}. First the targets of ${B} at ${one ? X : `each of the ${xs.length} nodes`}.`, here)]);
        const mid = sorted([...this.target(xs, a.a, row.id).targets!.values()].flat());
        if (mid.length) this.target(mid, a.b, row.id);
        this.step(row, 'return', 'Target', 'seq.r', [this.view(mid.length
          ? `${C} was followed from each target of ${B}. The nodes where it ends are the targets of the composition${one ? ` at ${X}` : ''}: ${S}.`
          : `${B} ends nowhere, so ${C} is not followed. Returns ${m('\\varnothing')}.`, back)]);
        break;
      }
      case 'union': {
        const B = m(pathTex(a.a));
        const C = m(pathTex(a.b));
        this.step(row, 'begin', 'Target', 'union', [this.view(`The path is a union: ${B} or ${C}. The targets of each part are computed${one ? ` at ${X}` : ''}.`, here)]);
        this.target(xs, a.a, row.id);
        this.target(xs, a.b, row.id);
        this.step(row, 'return', 'Target', 'union.r', [this.view(`The targets of the union are the two sets together: ${S}.`, back)]);
        break;
      }
      case 'test': {
        const F = m(formTex(a.f));
        this.step(row, 'begin', 'Target', 'test', [this.view(`The path is the test ${m(pathTex(a))}. A test does not move: it stays at ${one ? X : 'a node'} when ${F} holds there. ${F} is decided on the model, with the same answer in every possible document.`, here)]);
        this.check(xs, a.f, row.id);
        this.step(row, 'return', 'Target', one && all.length === 0 ? 'test.else' : 'test.if', [this.view(one
          ? (all.length ? `${F} holds at ${X}, so the test stays there. Returns ${m(this.set(all))}.` : `${F} fails at ${X}. Returns ${m('\\varnothing')}.`)
          : `The test stays where ${F} holds: ${this.where(all, xs)}.`, back)]);
      }
    }
    return row;
  }

  private numbers(targets: Set<number>, reach: Set<number>): Map<number, Q> {
    const out = new Map<number, Q>();
    const go = (v: number): Q => {
      const node = this.doc.nodes[v];
      let value: Q;
      if (targets.has(v)) value = ONE;
      else {
        const kids = node.children.filter(c => reach.has(c));
        if (node.kind === 'mux') {
          value = ZERO;
          for (const c of kids) value = add(value, mul(this.p(c), go(c)));
        } else {
          let none = ONE;
          for (const c of kids) {
            const r = go(c);
            none = mul(none, sub(ONE, node.kind === 'ind' ? mul(this.p(c), r) : r));
          }
          value = sub(ONE, none);
        }
      }
      out.set(v, value);
      return value;
    };
    go(0);
    return out;
  }

  private oneTarget(xs: number[], f: Extract<Dia, { t: 'dia' }>, parent: number) {
    const one = xs.length === 1;
    const A = m(pathTex(f.a));
    const row = this.row(parent, 'probAtLeastOneTarget', xs, `\\mathrm{probAtLeastOneTarget}(${pathTex(f.a)},\\,${one ? this.n(xs[0]) : 'x'},\\,r)`, { form: f, prob: new Map() });
    const chains: View[] = [];
    const down: View[] = [];
    for (const x of xs) {
      const d = this.checker.diamond(x, f);
      const targets = d.targetsA;
      const reach = sorted(d.reach);
      const numbers = this.numbers(new Set(targets), d.reach);
      const pr = numbers.get(0)!;
      row.prob!.set(x, pr);
      const figure: Figure = {
        kind: 'chains',
        chains: targets.map(t => {
          const nodes = this.fromRoot(t);
          const choices = nodes.filter(this.isChoice);
          const { value, text } = this.product(choices);
          return { target: t, nodes, choices, prob: value, text };
        }),
      };
      const shown = { x: one ? -1 : x, at: x, focus: [0, x, ...targets], a: targets, reach, figure };
      chains.push(this.view(
        `A possible document has a node where ${A} ends exactly when it contains a target. So the question is the probability that at least one target exists. A target exists exactly when every choice on the way from the root to it is made. These choices are the chain of the target, and the product of their probabilities is the probability of the chain.`,
        shown));
      down.push(this.view(
        `${targets.length > 1 ? 'Two chains can share choices, so the computation takes each choice once: it' : 'The computation'} goes down the reach. The number at a node is the probability that at least one target at or below it exists, given that the node exists. A target has ${m('1')}, a mux node adds the numbers of its children, and an ind node or an ordinary node gives ${m('1')} minus the product of ${m('1 - c')} over the numbers ${m('c')} of its children. The number of a child of a distributional node is first multiplied by its probability. The root has ${m(num(pr))}.`,
        { ...shown, values: [...numbers].map(([v, q]): [number, string] => [v, plain(q)]) }));
    }
    row.result = one ? num(row.prob!.get(xs[0])!) : `\\text{${xs.length} numbers}`;
    this.step(row, 'begin', 'probAtLeastOneTarget', '', chains);
    this.step(row, 'return', 'probAtLeastOneTarget', '', down);
  }

  private split(trees: Tree[], pairs: PairFig[]): { say: string; line: string } {
    const pr = this.checker.probAtLeastOnePair(trees);
    const k = pairs.findIndex(p => !p.separated && p.choices.length === 0);
    if (k >= 0) return { say: `The pair ${m(`(${this.n(pairs[k].y)},\\,${this.n(pairs[k].z)})`)} needs no choice, so it exists in every possible document. Returns ${m('1')}.`, line: 'empty.r' };
    if (trees.length === 0) return { say: `Every pair is separated by a mux node, so no tree is left and no pair can exist. Returns ${m('0')}.`, line: 'none.r' };
    const c = trees[0][0];
    const u = this.doc.nodes[c].parent;
    const P = (ts: Tree[]) => this.checker.probAtLeastOnePair(ts);
    const why = `${trees.length > 1 ? 'Two trees can share choices, so their probabilities are neither added nor multiplied. The' : 'The'} procedure uses the law of total probability`;
    if (this.doc.nodes[u].kind === 'ind') {
      const pc = this.p(c);
      const yes = P(this.checker.settle(trees, new Set([c]), new Set()));
      const no = P(this.checker.settle(trees, new Set(), new Set([c])));
      return {
        say: `${why} on one choice at a time. The first is ${m(this.n(c))}, which is made with probability ${m(num(pc))}. When it is made the trees no longer need it, and when it is not made the trees that need it are removed: ${m(`${num(pc)}\\cdot ${num(yes)} + ${num(sub(ONE, pc))}\\cdot ${num(no)} = ${num(pr)}`)}.`,
        line: 'ind.r',
      };
    }
    const kids = this.doc.nodes[u].children;
    let rest = ONE;
    const terms: string[] = [];
    for (const w of kids) {
      const r = P(this.checker.settle(trees, new Set([w]), new Set(kids.filter(o => o !== w))));
      terms.push(`${num(this.p(w))}\\cdot ${num(r)}`);
      rest = sub(rest, this.p(w));
    }
    terms.push(`${num(rest)}\\cdot ${num(P(this.checker.settle(trees, new Set(), new Set(kids))))}`);
    return {
      say: `${why} on one distributional node at a time. The first is the mux node ${m(this.n(u))}, with one case for each child that it can choose and one for no child: ${m(`${terms.join(' + ')} = ${num(pr)}`)}.`,
      line: 'mux.r',
    };
  }

  private onePair(xs: number[], f: Extract<Dia, { t: 'eq' | 'neq' }>, parent: number) {
    const one = xs.length === 1;
    const treesOf = (x: number) => {
      const d = this.checker.diamond(x, f);
      const pairs: PairFig[] = d.pairs.map(([y, z]) => {
        const nodes = this.wayTo([y, z]);
        const choices = nodes.filter(this.isChoice);
        const separated = this.checker.pairTree(y, z) === null;
        const { value, text } = this.product(choices);
        return { y, z, nodes, choices, separated, prob: separated ? null : value, text: separated ? '' : text };
      });
      const trees: Tree[] = [];
      for (const p of pairs) if (!p.separated && !trees.some(t => t.join() === p.choices.join())) trees.push(p.choices);
      return { d, pairs, trees };
    };
    const count = one ? treesOf(xs[0]).trees.length : -1;
    const row = this.row(parent, 'probAtLeastOnePair', xs, `\\mathrm{probAtLeastOnePair}(\\text{${one ? this.count(count, 'tree') : 'pairTrees'}})`, { form: f, prob: new Map() });
    const first: View[] = [];
    const second: View[] = [];
    let line = '';
    for (const x of xs) {
      const { d, pairs, trees } = treesOf(x);
      row.prob!.set(x, d.prob);
      const ys = sorted(pairs.map(p => p.y));
      const zs = sorted(pairs.map(p => p.z));
      const shown = { x: one ? -1 : x, at: x, focus: [0, x, ...ys, ...zs], a: ys, b: zs, reach: this.wayTo([...ys, ...zs]), attr: f.e };
      if (pairs.length === 0) {
        first.push(this.view(`There is no pair, so there is no tree and no pair can exist. Returns ${m('0')}.`, { ...shown, focus: [x] }));
        continue;
      }
      const separated = pairs.filter(p => p.separated).length;
      const figure: Figure = { kind: 'trees', pairs, trees: trees.length };
      first.push(this.view(
        `A pair exists exactly when every choice on the way from the root to its two nodes is made. The two ways together form the tree of the pair, and a choice that is on both is in it once. The probability of the tree is the product of its choices.${separated ? ' A mux node chooses at most one child, so a pair whose two ways separate at a mux node never exists and is left out.' : ''} At least one pair exists exactly when at least one tree happens.`,
        { ...shown, figure }));
      const s = this.split(trees, pairs);
      line = s.line;
      second.push(this.view(s.say, { ...shown, figure }));
    }
    row.result = one ? num(row.prob!.get(xs[0])!) : `\\text{${xs.length} numbers}`;
    if (second.length === 0) this.step(row, 'whole', 'probAtLeastOnePair', 'none.r', first);
    else {
      this.step(row, 'begin', 'probAtLeastOnePair', '', first);
      this.step(row, 'return', 'probAtLeastOnePair', one ? line : '', xs.map((_, k) => second.find(v => v.x === first[k].x) ?? first[k]));
    }
  }
}

export function callRun(doc: Doc, x: number, formula: Form): CallRun {
  const b = new Build(doc);
  const root = b.check([x], formula, -1);
  return { rows: b.rows, steps: b.steps, holds: root.truth!.get(x)! };
}

export const rowsAt = (run: CallRun, i: number): CallRow[] => run.rows.filter(r => r.enter <= i);

export function toLines(run: CallRun, lines: Trace, i: number): number {
  const row = run.rows[run.steps[i].row];
  const sub = row.proc === 'Target' ? row.path : row.form;
  const owner = row.proc === 'Target' ? 'Target' : 'Check';
  const call = lines.parts.find(p => p.kind === 'call' && p.proc === owner && (owner === 'Target' ? p.path : p.form) === sub && row.nodes.includes(p.x));
  if (!call) return 0;
  if (row.proc === 'Check' || row.proc === 'Target') return call.first;
  const inner = lines.parts.find(p => p.kind === 'call' && p.parent === call.id && p.proc === row.proc);
  return inner ? inner.first : call.first;
}

export function toCalls(run: CallRun, lines: Trace, step: number): number {
  let inside: RowProc | null = null;
  for (let id = lines.steps[step].part; id >= 0; id = lines.parts[id].parent) {
    const p = lines.parts[id];
    if (p.kind !== 'call') continue;
    if (p.proc === 'probAtLeastOneTarget' || p.proc === 'probAtLeastOnePair') inside = p.proc;
    else if (p.proc === 'Target') {
      const row = run.rows.find(r => r.proc === 'Target' && r.path === p.path && r.nodes.includes(p.x));
      if (row) return row.enter;
    } else if (p.proc === 'Check') {
      const row = run.rows.find(r => r.proc === (inside ?? 'Check') && r.form === p.form && r.nodes.includes(p.x)) ?? run.rows.find(r => r.proc === 'Check' && r.form === p.form && r.nodes.includes(p.x));
      if (row) return row.enter;
    }
  }
  return 0;
}

