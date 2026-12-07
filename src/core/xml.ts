import type { TNode } from './pdoc';

export type ParseResult =
  | { ok: true; tree: TNode; spans: [number, number][] }
  | { ok: false; message: string; pos: number };

class XmlError extends Error {
  constructor(message: string, readonly pos: number) {
    super(message);
  }
}

const NAME = /[^\s<>\/="]+/y;

export const isName = (s: string) => /^[^\s<>\/="]+$/.test(s) && !/^[!?]/.test(s);

export function parseXml(src: string): ParseResult {
  let i = 0;
  const spans: [number, number][] = [];
  const fail = (message: string, pos = i): never => {
    throw new XmlError(message, pos);
  };
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith('<!--', i)) {
        const j = src.indexOf('-->', i + 4);
        if (j < 0) fail('This comment is not closed.');
        i = j + 3;
      } else break;
    }
  };
  const name = (what: string): string => {
    NAME.lastIndex = i;
    const m = NAME.exec(src);
    if (!m) return fail(`Expected ${what}.`);
    i += m[0].length;
    return m[0];
  };
  const element = (): TNode => {
    const start = i;
    if (src[i] !== '<') fail('Expected an element.');
    i++;
    const tag = name('the name of an element');
    const kind = tag === 'ind' || tag === 'mux' ? tag : 'ord';
    const node: TNode = { kind, label: kind === 'ord' ? tag : '', prob: null, props: [], data: [], children: [] };
    const index = spans.length;
    spans.push([start, start]);
    const seen = new Set<string>();
    for (;;) {
      ws();
      if (src[i] === '>' || src.startsWith('/>', i)) break;
      if (i >= src.length) fail(`The element <${tag}> is not closed.`, start);
      const at = i;
      const attr = name('an attribute');
      if (seen.has(attr)) fail(`The attribute ${attr} appears twice.`, at);
      seen.add(attr);
      ws();
      if (src[i] !== '=') fail(`Expected = after the attribute ${attr}.`);
      i++;
      ws();
      const quote = src[i];
      if (quote !== '"' && quote !== "'") fail(`Expected a value in quotes for ${attr}.`);
      const end = src.indexOf(quote, i + 1);
      if (end < 0) fail(`The value of ${attr} is not closed.`);
      const value = src.slice(i + 1, end);
      i = end + 1;
      if (attr === 'prob') node.prob = value.trim();
      else if (kind !== 'ord') {
        if (attr === 'name') node.label = value.trim();
        else fail(`A distributional node has only the attributes prob and name.`, at);
      } else if (attr === 'props') node.props = value.split(/\s+/).filter(Boolean);
      else if (attr === 'data') {
        for (const item of value.split(/[\s,]+/).filter(Boolean)) {
          const m = /^([^=]+)=([^=]*)$/.exec(item);
          if (!m) return fail(`In data, write attribute=value, as in data="title=1".`, at);
          if (node.data.some(([e]) => e === m[1])) return fail(`The attribute ${m[1]} appears twice in data.`, at);
          node.data.push([m[1], m[2]]);
        }
      } else fail(`An ordinary node has only the attributes prob, props and data.`, at);
    }
    if (src.startsWith('/>', i)) {
      i += 2;
      spans[index][1] = i;
      return node;
    }
    i++;
    spans[index][1] = i;
    for (;;) {
      ws();
      if (i >= src.length) fail(`The element <${tag}> is not closed.`, start);
      if (src.startsWith('</', i)) {
        const at = i;
        i += 2;
        const close = name('the name of the element being closed');
        if (close !== tag) fail(`</${close}> closes <${tag}>.`, at);
        ws();
        if (src[i] !== '>') fail('Expected >.');
        i++;
        return node;
      }
      if (src[i] !== '<') fail('Text between the elements is not part of a p-document.');
      node.children.push(element());
    }
  };
  try {
    ws();
    if (i >= src.length) fail('The document is empty.');
    const tree = element();
    ws();
    if (i < src.length) fail('A p-document has one root.');
    return { ok: true, tree, spans };
  } catch (e) {
    if (e instanceof XmlError) return { ok: false, message: e.message, pos: e.pos };
    throw e;
  }
}

const esc = (s: string) => s.replace(/"/g, '&quot;');

export function serializeXml(root: TNode): string {
  const lines: string[] = [];
  const go = (t: TNode, depth: number) => {
    const pad = '  '.repeat(depth);
    const tag = t.kind === 'ord' ? t.label : t.kind;
    let open = `<${tag}`;
    if (t.kind !== 'ord' && t.label) open += ` name="${esc(t.label)}"`;
    if (t.prob !== null) open += ` prob="${esc(t.prob)}"`;
    if (t.kind === 'ord') {
      if (t.props.length) open += ` props="${esc(t.props.join(' '))}"`;
      if (t.data.length) open += ` data="${esc(t.data.map(([e, d]) => `${e}=${d}`).join(' '))}"`;
    }
    if (t.children.length === 0) {
      lines.push(`${pad}${open}/>`);
      return;
    }
    lines.push(`${pad}${open}>`);
    for (const c of t.children) go(c, depth + 1);
    lines.push(`${pad}</${tag}>`);
  };
  go(root, 0);
  return lines.join('\n');
}

export function lineOf(src: string, pos: number): number {
  let line = 1;
  for (let i = 0; i < pos && i < src.length; i++) if (src[i] === '\n') line++;
  return line;
}
