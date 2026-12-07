import { type Q, ZERO, ONE, add, cmp, parseQ } from './rational';

export type Kind = 'ord' | 'ind' | 'mux';

export interface TNode {
  kind: Kind;
  label: string;
  prob: string | null;
  props: string[];
  data: [string, string][];
  children: TNode[];
}

export interface DNode {
  id: number;
  path: string;
  kind: Kind;
  label: string;
  parent: number;
  children: number[];
  prob: Q | null;
  probText: string | null;
  props: Set<string>;
  data: Map<string, string>;
  num: number;
  depth: number;
  t: TNode;
}

export interface Doc {
  nodes: DNode[];
  byPath: Map<string, number>;
  uniqueLabels: boolean;
}

export const DEFAULT_DATA = '0';

export const isDst = (n: { kind: Kind }) => n.kind !== 'ord';

export function leaf(label: string, prob: string | null = null): TNode {
  return { kind: 'ord', label, prob, props: [], data: [], children: [] };
}

export function indexTree(root: TNode): Doc {
  const nodes: DNode[] = [];
  const byPath = new Map<string, number>();
  const visit = (t: TNode, parent: number, depth: number, path: string): number => {
    const id = nodes.length;
    const n: DNode = {
      id, path, kind: t.kind, label: t.label, parent, children: [],
      prob: t.prob === null ? null : parseQ(t.prob), probText: t.prob,
      props: new Set(t.props), data: new Map(t.data), num: 0, depth, t,
    };
    nodes.push(n);
    byPath.set(path, id);
    t.children.forEach((c, i) => n.children.push(visit(c, id, depth + 1, path === '' ? `${i}` : `${path}.${i}`)));
    return id;
  };
  visit(root, -1, 0, '');
  let num = 0;
  const queue = [0];
  for (let i = 0; i < queue.length; i++) {
    const n = nodes[queue[i]];
    if (n.kind === 'ord') n.num = ++num;
    queue.push(...n.children);
  }
  const labels = nodes.filter(n => n.kind === 'ord').map(n => n.label);
  return { nodes, byPath, uniqueLabels: new Set(labels).size === labels.length };
}

export function dataOf(doc: Doc, e: string, x: number): string {
  return doc.nodes[x].data.get(e) ?? DEFAULT_DATA;
}

export function describe(doc: Doc, id: number): string {
  const n = doc.nodes[id];
  if (n.kind === 'ord') return `[${n.num}] ${n.label}`;
  return n.label ? `the ${n.kind} node ${n.label}` : `an ${n.kind} node`;
}

export function validate(doc: Doc): string[] {
  const out: string[] = [];
  const { nodes } = doc;
  if (isDst(nodes[0])) out.push('The root has to be an ordinary node.');
  for (const n of nodes) {
    const who = describe(doc, n.id);
    if (isDst(n) && n.children.length === 0) {
      out.push(`${cap(who)} is a leaf. The leaves have to be ordinary nodes.`);
    }
    const parent = n.parent < 0 ? null : nodes[n.parent];
    if (parent && isDst(parent)) {
      if (n.probText === null) {
        out.push(`${cap(who)} is a child of a distributional node and has no probability.`);
      } else if (n.prob === null) {
        out.push(`The probability "${n.probText}" of ${who} is not a number.`);
      } else if (cmp(n.prob, ONE) > 0) {
        out.push(`The probability of ${who} is greater than 1.`);
      }
    } else if (n.probText !== null) {
      out.push(`${cap(who)} has a probability, and its parent is not a distributional node.`);
    }
    if (n.kind === 'mux') {
      let sum = ZERO;
      for (const c of n.children) sum = add(sum, nodes[c].prob ?? ZERO);
      if (cmp(sum, ONE) > 0) out.push(`The probabilities of the children of ${who} add up to more than 1.`);
    }
  }
  return out;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function getAt(root: TNode, path: string): TNode | null {
  let t: TNode | undefined = root;
  if (path !== '') for (const i of path.split('.')) t = t?.children[Number(i)];
  return t ?? null;
}

export function updateAt(root: TNode, path: string, f: (t: TNode) => TNode | null): TNode | null {
  const idx = path === '' ? [] : path.split('.').map(Number);
  const go = (t: TNode, k: number): TNode | null => {
    if (k === idx.length) return f(t);
    const child = t.children[idx[k]];
    if (!child) return t;
    const next = go(child, k + 1);
    const children = t.children.slice();
    if (next === null) children.splice(idx[k], 1);
    else children[idx[k]] = next;
    if (children.length === 0 && t.kind !== 'ord') return null;
    return { ...t, children };
  };
  return go(root, 0);
}

export const parentPath = (path: string): string => path.split('.').slice(0, -1).join('.');
