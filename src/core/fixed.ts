import type { Doc } from './pdoc';

export function plainName(doc: Doc, id: number): string {
  const n = doc.nodes[id];
  return n.label || n.kind;
}

export function setText(doc: Doc, kept: readonly number[]): string {
  return kept.length ? `{${kept.map(c => plainName(doc, c)).join(', ')}}` : '∅';
}

const MANY = 5;
export function candidates(doc: Doc, u: number): number[][] {
  const n = doc.nodes[u];
  const single = n.children.map(c => [c]);
  if (n.kind === 'mux') return [[], ...single];
  if (n.children.length > MANY) return [[], ...single, n.children.slice()];
  const out: number[][] = [];
  for (let mask = 0; mask < 1 << n.children.length; mask++) out.push(n.children.filter((_, i) => (mask >> i) & 1));
  return out.sort((a, b) => a.length - b.length);
}

export function readChoice(doc: Doc, u: number, text: string): number[] | 'any' | null {
  const t = text.trim();
  if (t === '') return 'any';
  if (/^(∅|\{\s*\}|none|empty)$/i.test(t)) return [];
  const inner = /^\{(.*)\}$/.exec(t)?.[1] ?? t;
  if (/[{}]/.test(inner)) return null;
  const left = doc.nodes[u].children.slice();
  const kept: number[] = [];
  for (const name of inner.split(',').map(x => x.trim())) {
    const i = left.findIndex(c => plainName(doc, c).toLowerCase() === name.toLowerCase());
    if (i < 0) return null;
    kept.push(...left.splice(i, 1));
  }
  return kept.sort((a, b) => a - b);
}
