import { type Doc, DEFAULT_DATA, dataOf } from './pdoc';
import type { Dia, Form, Path } from './formula';
import { type Q, ONE, ZERO, add, cmp, fmt, mul, sub } from './rational';
import { formTex, labelTex, nodeTex, pathTex, setTex, textTex } from './tex';
import type { Proc } from './pseudocode';

export interface Frame {
  proc: Proc;
  args: string;
  line: string;
}

export type Value =
  | { t: 'bool'; v: boolean }
  | { t: 'num'; v: Q }
  | { t: 'nodes'; v: number[] }
  | { t: 'pairs'; v: [number, number][] };

export interface Part {
  id: number;
  parent: number;
  kind: 'call' | 'loop';
  proc: Proc;
  depth: number;
  label: string;
  brief: string;
  line: string;
  turns: number;
  x: number;
  form?: Form;
  path?: Path;
  first: number;
  last: number;
  result: string | null;
  value: Value | null;
}

export interface Chapter {
  id: number;
  call: number;
  parent: number;
  n: number;
  title: string;
  about: string;
  first: number;
  last: number;
}

export interface Step {
  part: number;
  chapter: number;
  stack: Frame[];
  say: string;
  at: number;
  focus: number[];
  a: number[];
  b: number[];
  reach: number[];
  values: [number, string][];
}

export interface Trace {
  steps: Step[];
  parts: Part[];
  chapters: Chapter[];
  holds: boolean | null;
  stopped: boolean;
  probs: { x: number; dia: Dia; value: Q }[];
}

interface Vis {
  at: number;
  a: number[];
  b: number[];
  reach: number[];
  values: Map<number, string>;
}

class TooLong extends Error {}

export const m = (tex: string) => `$${tex}$`;
export const sorted = (xs: Iterable<number>) => [...new Set(xs)].sort((p, q) => p - q);
export const num = (q: Q) => {
  const f = fmt(q);
  return f.exact ? f.text : `\\tfrac{${q.n}}{${q.d}}`;
};
export const plain = (q: Q) => {
  const f = fmt(q);
  return f.exact ? f.text : `${q.n}/${q.d}`;
};
export const truth = (v: boolean) => (v ? 'true' : 'false');
const hasTest = (a: Path): boolean => a.t === 'test' || ((a.t === 'seq' || a.t === 'union') && (hasTest(a.a) || hasTest(a.b)));

class Run {
  steps: Step[] = [];
  parts: Part[] = [];
  probs: Trace['probs'] = [];
  chapters: Chapter[] = [];
  private outlines: { ids: number[]; at: number }[] = [];
  private stack: (Frame & { vis: Vis; part: number })[] = [];
  private open: number[] = [];

  constructor(private doc: Doc, private limit: number) {}

  private n = (id: number) => nodeTex(this.doc, id);
  private set = (ids: number[]) => setTex(ids.map(this.n));
  private kind = (id: number) => (this.doc.nodes[id].kind === 'mux' ? 'a mux node' : this.doc.nodes[id].kind === 'ind' ? 'an ind node' : 'an ordinary node');
  private p = (c: number) => this.doc.nodes[c].prob ?? ZERO;
  private vis = (at: number): Vis => ({ at, a: [], b: [], reach: [], values: new Map() });

  private begin(part: Omit<Part, 'id' | 'parent' | 'first' | 'last' | 'result' | 'value'>): number {
    const id = this.parts.length;
    this.parts.push({ ...part, id, parent: this.open.length ? this.open[this.open.length - 1] : -1, first: this.steps.length, last: -1, result: null, value: null });
    this.open.push(id);
    return id;
  }
  private end(id: number, result: string | null, value: Value | null) {
    const part = this.parts[id];
    part.last = this.steps.length - 1;
    part.result = result;
    part.value = value;
    this.open.pop();
  }
  private enter(proc: Proc, args: string, vis: Vis, more: { label?: string; brief?: string; form?: Form; path?: Path } = {}) {
    const label = more.label ?? `\\mathrm{${proc}}(${args})`;
    const part = this.begin({ kind: 'call', proc, depth: this.stack.length + 1, label, brief: more.brief ?? label, line: '', turns: 0, x: vis.at, form: more.form, path: more.path });
    this.stack.push({ proc, args, line: '', vis, part });
  }
  private leave(value: Value) {
    const top = this.stack.pop()!;
    this.end(top.part, this.valueTex(value), value);
  }
  private loop(line: string, turns: number, body: () => void) {
    if (turns === 0) return;
    const top = this.stack[this.stack.length - 1];
    const id = this.begin({ kind: 'loop', proc: top.proc, depth: this.stack.length + 1, label: '', brief: '', line, turns, x: -1 });
    body();
    this.end(id, null, null);
  }
  close() {
    for (const part of this.parts) if (part.last < 0) part.last = this.steps.length - 1;
    for (const c of this.chapters) if (c.first >= 0 && c.last < 0) c.last = this.steps.length - 1;
  }

  private chapterNow(): number {
    const top = this.outlines[this.outlines.length - 1];
    return top && top.at >= 0 ? top.ids[top.at] : -1;
  }
  private outline(stages: [title: string, about: string][]) {
    const call = this.stack[this.stack.length - 1].part;
    const parent = this.chapterNow();
    const ids = stages.map(([title, about], k) => {
      const id = this.chapters.length;
      this.chapters.push({ id, call, parent, n: k + 1, title, about, first: -1, last: -1 });
      return id;
    });
    this.outlines.push({ ids, at: -1 });
  }
  private stage(k: number) {
    const top = this.outlines[this.outlines.length - 1];
    if (top.at >= 0) this.chapters[top.ids[top.at]].last = this.steps.length - 1;
    top.at = k;
    this.chapters[top.ids[k]].first = this.steps.length;
  }
  private endOutline() {
    const top = this.outlines.pop()!;
    this.chapters[top.ids[top.at]].last = this.steps.length - 1;
  }

  private thresholdStages(f: Extract<Dia, { t: 'dia' }>, x: number): [string, string][] {
    const A = m(pathTex(f.a));
    const X = m(this.n(x));
    const V = m('v');
    return [
      ['The question', `The threshold needs the probability that, in the random document, ${A} leads from ${X} to some node. It holds at ${X} when this probability is at least ${m(f.qText)}.`],
      ['The targets', `${m(`\\mathrm{Target}(${pathTex(f.a)},\\,${this.n(x)})`)} gives the ordinary nodes where ${A} ends when it starts at ${X}. They are the targets.${hasTest(f.a) ? ` A test inside the path is decided by ${m('\\mathrm{Check}')} on the model, with the same answer in every possible document.` : ''} A possible document has a node where ${A} ends exactly when it contains a target. So the problem is the probability that at least one target exists.`],
      ['The probability', `A target exists exactly when every choice on the way from the root to it is made. ${m('\\mathrm{probAtLeastOneTarget}')} goes down the reach. For a node ${V} it returns the probability that at least one target at ${V} or below ${V} exists, given that ${V} exists. A target returns ${m('1')}. A mux node chooses at most one child, so the numbers of its children are added. The children of an ind node and of an ordinary node are independent. So the probability that no child has a target at or below it is a product with one factor for each child, and the result is ${m('1')} minus this product. The number of a child of a distributional node is first multiplied by the probability that the node chooses it.`],
      ['The answer', `The root exists in every possible document. So the call at the root returns the probability that at least one target exists, and it is compared with ${m(f.qText)}.`],
    ];
  }

  private dataStages(f: Extract<Dia, { t: 'eq' | 'neq' }>, x: number): [string, string][] {
    const equal = f.t === 'eq';
    const same = equal ? 'the same value' : 'different values';
    const A = m(pathTex(f.a));
    const B = m(pathTex(f.b));
    const X = m(this.n(x));
    const e = m(labelTex(f.e));
    const y = m('y');
    const z = m('z');
    return [
      ['The question', `The data ${equal ? 'equality' : 'difference'} needs the probability that, in the random document, ${A} leads from ${X} to a node ${y} and ${B} leads from ${X} to a node ${z} such that ${y} and ${z} have ${same} for the attribute ${e}. It holds at ${X} when this probability is at least ${m(f.qText)}.`],
      ['The pairs', `A pair is a target ${y} of ${A} and a target ${z} of ${B} with ${same} for ${e}. The targets and the data are fixed by the model, so the pairs are built before any probability is used. A pair exists when ${y} and ${z} both exist. So the problem is the probability that at least one pair exists.`],
      ['The trees', `A pair exists exactly when every choice on the way from the root to ${y} and on the way from the root to ${z} is made. The two ways together form a tree, and a choice that is on both is in it once. ${m('\\mathrm{PairTree}')} returns the choices of this tree. A mux node chooses at most one child, so a pair whose two ways separate at a mux node never exists and is left out.`],
      ['The probability', `At least one pair exists exactly when at least one tree happens. Two trees can share choices, and then they are neither independent nor disjoint. So ${m('\\mathrm{probAtLeastOnePair}')} uses the law of total probability. It takes a choice and computes two cases. When the choice is made, the trees no longer need it. When it is not made, the trees that need it are removed. A mux node is split as a whole, with one case for each child and one for no child. A tree with no choice left gives ${m('1')}, and no tree left gives ${m('0')}.`],
      ['The answer', `The probability that at least one pair exists is compared with ${m(f.qText)}.`],
    ];
  }
  private valueTex(value: Value): string {
    switch (value.t) {
      case 'bool':
        return `\\text{${truth(value.v)}}`;
      case 'num':
        return num(value.v);
      case 'nodes':
        return value.v.length <= 2 ? this.set(value.v) : `\\{${this.n(value.v[0])},\\,\\dots\\}\\ \\text{(${value.v.length} nodes)}`;
      case 'pairs':
        return `\\text{${value.v.length === 0 ? 'no pair' : value.v.length === 1 ? '1 pair' : `${value.v.length} pairs`}}`;
    }
  }
  private emit(line: string, say: string, focus: number[] = [], over: Partial<Vis> = {}) {
    const top = this.stack[this.stack.length - 1];
    top.line = line;
    const v = { ...top.vis, ...over };
    this.steps.push({
      part: this.open[this.open.length - 1],
      chapter: this.chapterNow(),
      stack: this.stack.map(({ proc, args, line: at }) => ({ proc, args, line: at })),
      say,
      at: v.at,
      focus: sorted(focus),
      a: v.a,
      b: v.b,
      reach: v.reach,
      values: [...v.values],
    });
    if (this.steps.length > this.limit) throw new TooLong();
  }

  private ordinaryChildren(v: number): number[] {
    const out: number[] = [];
    for (const c of this.doc.nodes[v].children) {
      if (this.doc.nodes[c].kind === 'ord') out.push(c);
      else out.push(...this.ordinaryChildren(c));
    }
    return out;
  }

  private wayTo(ends: number[]): number[] {
    const out = new Set<number>();
    for (const y of ends) for (let v = y; v >= 0 && !out.has(v); v = this.doc.nodes[v].parent) out.add(v);
    return sorted(out);
  }

  check(x: number, f: Form): boolean {
    const X = m(this.n(x));
    this.enter('Check', `${this.n(x)},\\,${formTex(f)}`, this.vis(x), { form: f });
    let v: boolean;
    switch (f.t) {
      case 'prop': {
        this.emit('atom', `The formula is the atom ${m(formTex(f))}.`, [x]);
        const props = [...this.doc.nodes[x].props];
        v = props.includes(f.p);
        const V = props.length ? `\\{${props.map(labelTex).join(',\\,')}\\}` : '\\varnothing';
        this.emit('atom.r', `${m(`V(${this.n(x)}) = ${V}`)}, and ${m(formTex(f))} is ${v ? '' : 'not '}in it. Returns ${truth(v)}.`, [x]);
        break;
      }
      case 'not': {
        this.emit('not', `The formula is the negation of ${m(formTex(f.f))}.`, [x]);
        this.emit('not.r', `The answer is the opposite of ${m(`\\mathrm{Check}(${this.n(x)},\\,${formTex(f.f)})`)}, which is computed first.`, [x]);
        const w = this.check(x, f.f);
        v = !w;
        this.emit('not.r', `${m(formTex(f.f))} is ${truth(w)} at ${X}, so its negation is ${truth(v)}. Returns ${truth(v)}.`, [x]);
        break;
      }
      case 'and': {
        this.emit('and', `The formula is a conjunction. It holds when both ${m(formTex(f.a))} and ${m(formTex(f.b))} hold at ${X}.`, [x]);
        this.emit('and.r', `First ${m(`\\mathrm{Check}(${this.n(x)},\\,${formTex(f.a)})`)}.`, [x]);
        const a = this.check(x, f.a);
        this.emit('and.r', `The first part is ${truth(a)}. Then ${m(`\\mathrm{Check}(${this.n(x)},\\,${formTex(f.b)})`)}.`, [x]);
        const b = this.check(x, f.b);
        v = a && b;
        this.emit('and.r', `The two parts are ${truth(a)} and ${truth(b)}. Returns ${truth(v)}.`, [x]);
        break;
      }
      case 'dia': {
        const A = m(pathTex(f.a));
        this.outline(this.thresholdStages(f, x));
        this.stage(0);
        this.emit('dia', `The formula is a threshold. It holds at ${X} when the probability that, in the random document, ${A} leads from ${X} to some node is at least ${m(f.qText)}.`, [x]);
        const call = `${pathTex(f.a)},\\,${this.n(x)}`;
        this.stage(1);
        this.emit('dia.none', `This line asks whether there is a target. So ${m(`\\mathrm{Target}(${call})`)} is needed: the nodes where ${A} ends when it starts at ${X}.`, [x]);
        const targets = this.target(f.a, x);
        const shared = { targets, vis: this.vis(x) };
        shared.vis.a = targets;
        shared.vis.reach = this.wayTo(targets);
        let pr: Q;
        if (targets.length === 0) {
          this.emit('dia.none', `${m(`\\mathrm{Target}(${call}) = \\varnothing`)}: the path ends nowhere.`, [x]);
          pr = ZERO;
          v = cmp(pr, f.q) >= 0;
          this.stage(2);
          this.emit('dia.none.r', `No possible document has a target, so the probability is ${m('0')}.`, [x]);
          this.probs.push({ x, dia: f, value: pr });
          this.stage(3);
          this.emit('dia.none.r', `${m(`0 ${v ? '\\ge' : '<'} ${f.qText}`)}. Returns ${truth(v)}.`, [x]);
        } else {
          this.emit('dia.none', `${m(`\\mathrm{Target}(${call}) = ${this.set(targets)}`)}. The coloured edges are ${m(`\\mathrm{Reach}(${call})`)}: the way from the root to each target. The question is now the probability that at least one target exists.`, [x, ...targets], shared.vis);
          this.stage(2);
          this.emit('dia.r', `${m(`\\mathrm{probAtLeastOneTarget}(${call},\\,r)`)} computes this probability. It starts at the root ${m(`r = ${this.n(0)}`)}, which exists in every possible document, and goes down.`, [0, x], shared.vis);
          pr = this.atLeastOneTarget(f.a, x, 0, shared);
          this.probs.push({ x, dia: f, value: pr });
          v = cmp(pr, f.q) >= 0;
          this.stage(3);
          this.emit('dia.r', `The probability is ${m(num(pr))}, and ${m(`${num(pr)} ${v ? '\\ge' : '<'} ${f.qText}`)}. Returns ${truth(v)}.`, [x], shared.vis);
        }
        this.endOutline();
        break;
      }
      default: {
        const k = f.t;
        const same = k === 'eq' ? 'the same value' : 'different values';
        const e = labelTex(f.e);
        this.outline(this.dataStages(f, x));
        this.stage(0);
        this.emit(k, `The formula is a data ${k === 'eq' ? 'equality' : 'difference'}. It holds at ${X} when the probability that, in the random document, ${m(pathTex(f.a))} leads from ${X} to a node ${m('y')} and ${m(pathTex(f.b))} leads from ${X} to a node ${m('z')}, where ${m('y')} and ${m('z')} have ${same} for the attribute ${m(e)}, is at least ${m(f.qText)}.`, [x]);
        this.stage(1);
        this.emit(`${k}.pairs`, `First the pairs ${m('(y, z)')} of targets with ${same} for ${m(e)}. They do not depend on the probabilities.`, [x]);
        const pairs = this.pairs(f, x);
        const ys = sorted(pairs.map(([y]) => y));
        const zs = sorted(pairs.map(([, z]) => z));
        this.stage(2);
        this.emit(`${k}.init`, pairs.length === 0
          ? 'There is no pair, so pairTrees stays empty.'
          : `${pairs.length === 1 ? 'There is 1 pair' : `There are ${pairs.length} pairs`}. For each pair, the choices that have to be made for its two nodes to exist are collected as a tree.`, [x], { a: ys, b: zs });
        const trees: number[][] = [];
        this.loop(`${k}.for`, pairs.length, () => { for (const [y, z] of pairs) {
          const tree = this.pairTree(y, z);
          const pair = m(`(${this.n(y)},\\,${this.n(z)})`);
          const way = this.wayTo([y, z]);
          if (tree === null) {
            this.emit(`${k}.tree`, `${m(`\\mathrm{PairTree}(${this.n(y)},\\,${this.n(z)})`)} goes up from each of the two nodes to the root. A mux node would have to choose two of its children, and it chooses at most one.`, [y, z], { a: [y], b: [z], reach: way });
            this.emit(`${k}.if`, `The pair ${pair} is separated by a mux node: its two nodes are never in the same document. It is left out.`, [y, z], { a: [y], b: [z], reach: way });
          } else {
            const call = m(`\\mathrm{PairTree}(${this.n(y)},\\,${this.n(z)})`);
            this.emit(`${k}.tree`, tree.length
              ? `${call} goes up from each of the two nodes to the root and keeps every child of a distributional node on the way: ${m(this.set(tree))}. The pair exists when all these choices are made.`
              : `${call} goes up from each of the two nodes to the root and finds no distributional node on the way, so the tree is ${m('\\varnothing')}. The pair needs no choice: it exists in every possible document.`, [y, z, ...tree], { a: [y], b: [z], reach: way });
            const isNew = !trees.some(t => t.join() === tree.join());
            if (isNew) trees.push(tree);
            const has = `${trees.length} ${trees.length === 1 ? 'tree' : 'trees'}`;
            this.emit(`${k}.add`, isNew
              ? `No mux node separates ${pair}, so its tree joins pairTrees, which now has ${has}.`
              : `No mux node separates ${pair}. Its tree is already in pairTrees, which is a set and still has ${has}.`, [y, z, ...tree], { a: [y], b: [z], reach: way });
          }
        } });
        this.stage(3);
        this.emit(`${k}.r`, `${m('\\mathrm{probAtLeastOnePair}')} computes the probability that at least one pair exists, from the trees in pairTrees.`, [x], { a: ys, b: zs });
        const pr = this.atLeastOnePair(trees, true);
        this.probs.push({ x, dia: f, value: pr });
        v = cmp(pr, f.q) >= 0;
        this.stage(4);
        this.emit(`${k}.r`, `The probability is ${m(num(pr))}, and ${m(`${num(pr)} ${v ? '\\ge' : '<'} ${f.qText}`)}. Returns ${truth(v)}.`, [x], { a: ys, b: zs, reach: this.wayTo([...ys, ...zs]) });
        this.endOutline();
      }
    }
    this.leave({ t: 'bool', v });
    return v;
  }

  target(a: Path, x: number): number[] {
    const X = m(this.n(x));
    this.enter('Target', `${pathTex(a)},\\,${this.n(x)}`, this.vis(x), { path: a });
    let out: number[];
    switch (a.t) {
      case 'down':
        this.emit('down', `The path is the step ${m('\\downarrow')}.`, [x]);
        out = this.ordinaryChildren(x);
        this.emit('down.r', `${m(`\\mathrm{OrdinaryChildren}(${this.n(x)})`)} gives the ordinary nodes directly below ${X}, skipping the distributional nodes in between: ${m(this.set(out))}.`, [x, ...out], { a: out });
        break;
      case 'seq': {
        this.emit('seq', `The path is a composition: first ${m(pathTex(a.a))}, then ${m(pathTex(a.b, true))}.`, [x]);
        this.emit('seq.init', 'The result starts empty.', [x]);
        this.emit('seq.for', `The loop goes through the targets of ${m(pathTex(a.a))} at ${X}. They are computed first.`, [x]);
        const mid = this.target(a.a, x);
        const acc = new Set<number>();
        this.loop('seq.for', mid.length, () => { for (const y of mid) {
          this.emit('seq.body', `For ${m(`y = ${this.n(y)}`)}: the targets of ${m(pathTex(a.b, true))} at ${m(this.n(y))} are added to the result.`, [y], { a: sorted(acc), b: mid });
          for (const t of this.target(a.b, y)) acc.add(t);
        } });
        out = sorted(acc);
        this.emit('seq.r', `${mid.length ? 'The loop is over' : 'There is no node to go through'}. Returns ${m(this.set(out))}.`, [x, ...out], { a: out });
        break;
      }
      case 'union': {
        this.emit('union', `The path is a union: ${m(pathTex(a.a))} or ${m(pathTex(a.b))}.`, [x]);
        this.emit('union.r', `First the targets of ${m(pathTex(a.a))} at ${X}.`, [x]);
        const l = this.target(a.a, x);
        this.emit('union.r', `Then the targets of ${m(pathTex(a.b))} at ${X}.`, [x], { a: l });
        const rgt = this.target(a.b, x);
        out = sorted([...l, ...rgt]);
        this.emit('union.r', `The two sets together: returns ${m(this.set(out))}.`, [x, ...out], { a: out });
        break;
      }
      case 'test': {
        this.emit('test', `The path is the test ${m(pathTex(a))}. A test does not move: it stays at ${X} when ${m(formTex(a.f))} holds there.`, [x]);
        this.emit('test.if', `${m(`\\mathrm{Check}(${this.n(x)},\\,${formTex(a.f)})`)} decides the test. It is decided on the whole model, with the same answer in every possible document.`, [x]);
        const ok = this.check(x, a.f);
        out = ok ? [x] : [];
        if (ok) this.emit('test.if', `The test holds at ${X}. Returns ${m(this.set(out))}.`, [x], { a: out });
        else this.emit('test.else', `The test fails at ${X}. Returns ${m('\\varnothing')}.`, [x]);
      }
    }
    this.leave({ t: 'nodes', v: out });
    return out;
  }

  private atLeastOneTarget(a: Path, x: number, v: number, shared: { targets: number[]; vis: Vis }): Q {
    const call = `${pathTex(a)},\\,${this.n(x)}`;
    const V = m(this.n(v));
    this.enter('probAtLeastOneTarget', `${call},\\,${this.n(v)}`, shared.vis, v === 0 ? {} : { brief: `\\mathrm{probAtLeastOneTarget}(\\dots,\\,${this.n(v)})` });
    const targets = shared.targets;
    const done = (value: Q) => {
      shared.vis.values.set(v, plain(value));
      this.leave({ t: 'num', v: value });
      return value;
    };
    if (targets.includes(v)) {
      this.emit('tgt', `${V} is a target.`, [v]);
      shared.vis.values.set(v, '1');
      const below = targets.some(t => t !== v && this.wayTo([t]).includes(v));
      this.emit('tgt.r', `When ${V} exists, a target exists. Returns ${m('1')}.${below ? ` The targets below ${V} are not looked at: they exist only when ${V} exists.` : ''}`, [v]);
      return done(ONE);
    }
    const node = this.doc.nodes[v];
    const inReach = new Set(shared.vis.reach);
    const choices = node.children.filter(c => inReach.has(c));
    const C = m(this.set(choices));
    const key = node.kind;
    if (node.kind === 'mux') {
      this.emit('tgt', `${V} is not a target.`, [v]);
      this.emit('mux', `${V} is a mux node. It chooses at most one child, so two children never lead to a target in the same document, and the probabilities of the children are added.`, [v]);
      this.emit('mux.init', 'The sum starts at 0.', [v]);
      let total = ZERO;
      this.emit('mux.for', `The children of ${V} in the reach: ${C}.`, [v, ...choices]);
      this.loop('mux.for', choices.length, () => { for (const c of choices) {
        this.emit('mux.body', `Child ${m(this.n(c))} is chosen with probability ${m(`p(${this.n(c)}) = ${num(this.p(c))}`)}. First the call at ${m(this.n(c))}.`, [c]);
        const r = this.atLeastOneTarget(a, x, c, shared);
        const before = total;
        total = add(total, mul(this.p(c), r));
        this.emit('mux.body', `${m(`\\mathit{total} = ${num(before)} + ${num(this.p(c))}\\cdot ${num(r)} = ${num(total)}`)}.`, [v, c]);
      } });
      shared.vis.values.set(v, plain(total));
      this.emit('mux.r', `Returns ${m(num(total))}: the probability that at least one target at or below ${V} exists, given that ${V} exists.`, [v]);
      return done(total);
    }
    this.emit('tgt', `${V} is not a target.`, [v]);
    this.emit(key, node.kind === 'ind'
      ? `${V} is an ind node. It chooses each child independently of the others. So the probability that no child has a target at or below it is a product, with one factor for each child.`
      : `${V} is an ordinary node. Every child of ${V} exists when ${V} exists, and what happens below one child is independent of what happens below another. So the probability that no child has a target at or below it is a product, with one factor for each child.`, [v]);
    this.emit(`${key}.init`, `${m('\\mathit{none}')} is the probability that no child has a target at or below it. It starts at 1.`, [v]);
    let none = ONE;
    this.emit(`${key}.for`, `The children of ${V} in the reach: ${C}.`, [v, ...choices]);
    this.loop(`${key}.for`, choices.length, () => { for (const c of choices) {
      this.emit(`${key}.body`, node.kind === 'ind'
        ? `Child ${m(this.n(c))} is chosen with probability ${m(`p(${this.n(c)}) = ${num(this.p(c))}`)}. First the call at ${m(this.n(c))}.`
        : `Child ${m(this.n(c))}: first the call at ${m(this.n(c))}.`, [c]);
      const r = this.atLeastOneTarget(a, x, c, shared);
      const here = node.kind === 'ind' ? mul(this.p(c), r) : r;
      const before = none;
      none = mul(none, sub(ONE, here));
      const factor = node.kind === 'ind' ? `(1 - ${num(this.p(c))}\\cdot ${num(r)})` : `(1 - ${num(r)})`;
      this.emit(`${key}.body`, `${m(`\\mathit{none} = ${num(before)}\\cdot ${factor} = ${num(none)}`)}.`, [v, c]);
    } });
    const value = sub(ONE, none);
    shared.vis.values.set(v, plain(value));
    this.emit(`${key}.r`, `Returns ${m(`1 - ${num(none)} = ${num(value)}`)}: the probability that at least one target at or below ${V} exists, given that ${V} exists.`, [v]);
    return done(value);
  }

  private pairs(f: Extract<Dia, { t: 'eq' | 'neq' }>, x: number): [number, number][] {
    const equal = f.t === 'eq';
    const e = labelTex(f.e);
    this.enter(equal ? 'Pairs' : 'PairsDifferent', `${pathTex(f.a)},\\,${pathTex(f.b)},\\,${e},\\,${this.n(x)}`, this.vis(x));
    this.emit('init', 'The result starts empty.', [x]);
    this.emit('for.y', `The outer loop goes through the targets of ${m(pathTex(f.a))} at ${m(this.n(x))}. They are computed first.`, [x]);
    const A = this.target(f.a, x);
    this.emit('for.z', `The inner loop goes through the targets of ${m(pathTex(f.b))} at ${m(this.n(x))}. They are computed once.`, [x], { a: A });
    const B = this.target(f.b, x);
    const out: [number, number][] = [];
    this.loop('for.y', A.length, () => { for (const y of A) {
      const d = dataOf(this.doc, f.e, y);
      const zs = B.filter(z => (dataOf(this.doc, f.e, z) === d) === equal);
      for (const z of zs) out.push([y, z]);
      const given = this.doc.nodes[y].data.has(f.e) ? '' : ` The XML gives ${m(this.n(y))} no value for ${m(e)}, and the value is then ${DEFAULT_DATA}.`;
      this.emit(zs.length ? 'add' : 'if', `${m(`\\mathit{data}(${e},\\,${this.n(y)}) = ${textTex(d)}`)}.${given} The targets ${m('z')} of the second path with ${equal ? 'the same value' : 'a different value'}: ${m(this.set(zs))}.${zs.length ? ` ${zs.length === 1 ? 'One pair is' : `${zs.length} pairs are`} added.` : ''}`, [y, ...zs], { a: [y], b: zs });
    } });
    this.emit('r', out.length === 0 ? `There is no pair. Returns ${m('\\varnothing')}.` : `Returns ${out.length === 1 ? 'the pair' : `the ${out.length} pairs`}${out.length <= 6 ? ` ${m(out.map(([y, z]) => `(${this.n(y)},\\,${this.n(z)})`).join(',\\ '))}` : ''}.`, [x, ...out.flat()], { a: sorted(out.map(([y]) => y)), b: sorted(out.map(([, z]) => z)) });
    this.leave({ t: 'pairs', v: out });
    return out;
  }

  private pairTree(y: number, z: number): number[] | null {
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
    return sorted(tree);
  }

  private settle(trees: number[][], happen: number[], fail: number[]): number[][] {
    const out: number[][] = [];
    for (const t of trees) {
      if (t.some(c => fail.includes(c))) continue;
      const left = t.filter(c => !happen.includes(c));
      if (!out.some(o => o.join() === left.join())) out.push(left);
    }
    return out;
  }

  private treesTex = (trees: number[][]) => (trees.length ? `\\{${trees.map(this.set).join(',\\ ')}\\}` : '\\varnothing');

  private atLeastOnePair(trees: number[][], first = false): Q {
    const T = m(this.treesTex(trees));
    const all = sorted(trees.flat());
    this.enter('probAtLeastOnePair', this.treesTex(trees), { at: -1, a: all, b: [], reach: this.wayTo(all), values: new Map() }, { label: `\\mathrm{probAtLeastOnePair}(\\text{${trees.length === 1 ? '1 tree' : `${trees.length} trees`}})` });
    if (trees.some(t => t.length === 0)) {
      this.emit('empty', first
        ? `The trees are ${T}. One of them is empty: its pair needs no choice, so it exists in every possible document.`
        : `The trees are ${T}. One of them is empty: in this case all the choices of its pair have been made, so the pair exists.`, []);
      this.emit('empty.r', `Returns ${m('1')}.`, []);
      this.leave({ t: 'num', v: ONE });
      return ONE;
    }
    if (trees.length === 0) {
      this.emit('none', first ? 'There is no tree, so no pair can exist.' : 'No tree is left: in this case no pair can exist.', []);
      this.emit('none.r', `Returns ${m('0')}.`, []);
      this.leave({ t: 'num', v: ZERO });
      return ZERO;
    }
    const c = trees[0][0];
    const u = this.doc.nodes[c].parent;
    const Cn = m(this.n(c));
    const U = m(this.n(u));
    this.emit('pick', `The trees are ${T}. The procedure takes a choice of some tree. Here it is ${Cn}, the first choice of the first tree.`, [c, ...all]);
    this.emit('pick.u', `Its parent ${U} is ${this.kind(u)}.`, [c, u]);
    let value: Q;
    if (this.doc.nodes[u].kind === 'ind') {
      const pc = this.p(c);
      this.emit('ind', `${U} is an ind node, so ${Cn} is chosen with probability ${m(num(pc))}, independently of the other choices. The two cases are computed apart.`, [c, u]);
      const yes = this.settle(trees, [c], []);
      this.emit('ind.h', `If ${Cn} is chosen, it is no longer needed and leaves every tree: ${m(this.treesTex(yes))}.`, [c]);
      const no = this.settle(trees, [], [c]);
      this.emit('ind.f', `If ${Cn} is not chosen, every tree that needs it is removed: ${m(this.treesTex(no))}.`, [c]);
      this.emit('ind.r', `The case where ${Cn} is chosen.`, [c]);
      const py = this.atLeastOnePair(yes);
      this.emit('ind.r2', `The case where ${Cn} is not chosen.`, [c]);
      const pn = this.atLeastOnePair(no);
      value = add(mul(pc, py), mul(sub(ONE, pc), pn));
      this.emit('ind.r', `Returns ${m(`${num(pc)}\\cdot ${num(py)} + ${num(sub(ONE, pc))}\\cdot ${num(pn)} = ${num(value)}`)}.`, [c, u]);
    } else {
      const kids = this.doc.nodes[u].children;
      this.emit('mux', `${U} is a mux node. It chooses one of its children or none, so there is one case for each child and one for no child.`, [u, ...kids]);
      this.emit('mux.init', 'The sum starts at 0.', [u]);
      this.emit('mux.rest', `The probability that ${U} chooses no child starts at 1.`, [u]);
      let total = ZERO;
      let rest = ONE;
      this.loop('mux.for', kids.length, () => { for (const w of kids) {
        const pw = this.p(w);
        const cas = this.settle(trees, [w], kids.filter(k => k !== w));
        this.emit('mux.case', `If ${U} chooses ${m(this.n(w))}: ${m(this.n(w))} leaves every tree, and every tree that needs another child of ${U} is removed: ${m(this.treesTex(cas))}.`, [u, w]);
        this.emit('mux.total', `This case has probability ${m(num(pw))}.`, [u, w]);
        const r = this.atLeastOnePair(cas);
        const before = total;
        total = add(total, mul(pw, r));
        this.emit('mux.total', `${m(`\\mathit{total} = ${num(before)} + ${num(pw)}\\cdot ${num(r)} = ${num(total)}`)}.`, [u, w]);
        rest = sub(rest, pw);
        this.emit('mux.sub', `${m(`\\mathit{rest} = ${num(rest)}`)}.`, [u, w]);
      } });
      const last = this.settle(trees, [], kids);
      this.emit('mux.last', `If ${U} chooses no child, every tree that needs a child of ${U} is removed: ${m(this.treesTex(last))}.`, [u]);
      this.emit('mux.r', `This case has probability ${m(num(rest))}.`, [u]);
      const r = this.atLeastOnePair(last);
      value = add(total, mul(rest, r));
      this.emit('mux.r', `Returns ${m(`${num(total)} + ${num(rest)}\\cdot ${num(r)} = ${num(value)}`)}.`, [u]);
    }
    this.leave({ t: 'num', v: value });
    return value;
  }
}

export function trace(doc: Doc, x: number, formula: Form, limit = 4000): Trace {
  const run = new Run(doc, limit);
  try {
    const holds = run.check(x, formula);
    return { steps: run.steps, parts: run.parts, chapters: run.chapters, holds, stopped: false, probs: run.probs };
  } catch (e) {
    if (!(e instanceof TooLong)) throw e;
    run.close();
    return { steps: run.steps, parts: run.parts, chapters: run.chapters, holds: null, stopped: true, probs: run.probs };
  }
}

export type Move = 'step' | 'over' | 'out';

export function land(run: Trace, from: number, dir: 1 | -1, move: Move): number {
  const last = run.steps.length - 1;
  if (move === 'step') return Math.max(0, Math.min(last, from + dir));
  if (move === 'over') {
    const depth = run.steps[from].stack.length;
    for (let j = from + dir; j >= 0 && j <= last; j += dir) if (run.steps[j].stack.length <= depth) return j;
    return dir > 0 ? last : 0;
  }
  const part = run.parts[run.steps[from].part];
  return dir > 0 ? Math.min(last, part.last + 1) : Math.max(0, part.first - 1);
}

export function passedCalls(run: Trace, from: number, to: number): Part[] {
  const inside = (p: Part) => p.first > from && p.last < to;
  return run.parts.filter(p => {
    if (p.kind !== 'call' || !inside(p)) return false;
    for (let q = p.parent; q >= 0; q = run.parts[q].parent) if (run.parts[q].kind === 'call') return !inside(run.parts[q]);
    return true;
  });
}
