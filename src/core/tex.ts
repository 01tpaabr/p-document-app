import type { Doc } from './pdoc';
import type { Form, Path } from './formula';
import type { Expr } from './mc';

const escape = (s: string) => s.replace(/[\\^~]/g, '').replace(/([_#$%&{}])/g, '\\$1');

export function labelTex(label: string): string {
  const m = /^(.*?)('*)$/.exec(label)!;
  return `\\mathit{${escape(m[1])}}${m[2]}`;
}

export function nameTex(name: string): string {
  const m = /^(.*?)(\d*)$/.exec(name)!;
  return m[2] && m[1] ? `${escape(m[1])}_{${m[2]}}` : escape(name);
}

export function nodeTex(doc: Doc, id: number): string {
  const n = doc.nodes[id];
  if (n.kind !== 'ord') return n.label ? nameTex(n.label) : `\\mathrm{${n.kind}}`;
  return doc.uniqueLabels ? labelTex(n.label) : `[${n.num}]\\,${labelTex(n.label)}`;
}

export function fullNodeTex(doc: Doc, id: number): string {
  const n = doc.nodes[id];
  return n.kind === 'ord' ? `[${n.num}]\\,${labelTex(n.label)}` : nodeTex(doc, id);
}

const IN_TEXT: Record<string, string> = { '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' };
export function textTex(value: string): string {
  return `\\text{${value.replace(/[\\^~_#$%&{}]/g, ch => IN_TEXT[ch] ?? `\\${ch}`)}}`;
}

export const setTex = (items: string[]) => (items.length ? `\\{${items.join(',\\,')}\\}` : '\\varnothing');

const MARK = '#7A1631';

export function pathTex(a: Path, inSeq = false, mark?: object): string {
  const tex = (() => {
    switch (a.t) {
      case 'down':
        return '{\\downarrow}';
      case 'test':
        return `[${formTex(a.f, 0, mark)}]`;
      case 'seq':
        return pathTex(a.a, true, mark) + pathTex(a.b, true, mark);
      case 'union': {
        const s = `${pathTex(a.a, false, mark)}\\cup ${pathTex(a.b, false, mark)}`;
        return inSeq ? `(${s})` : s;
      }
    }
  })();
  return a === mark ? `\\textcolor{${MARK}}{${tex}}` : tex;
}

export function formTex(f: Form, level = 0, mark?: object): string {
  const tex = (() => {
    switch (f.t) {
      case 'prop':
        return labelTex(f.p);
      case 'not':
        return `\\lnot ${formTex(f.f, 2, mark)}`;
      case 'and': {
        const s = `${formTex(f.a, 1, mark)}\\wedge ${formTex(f.b, 2, mark)}`;
        return level >= 2 ? `(${s})` : s;
      }
      case 'dia':
        return `\\langle ${pathTex(f.a, false, mark)}\\rangle_{${f.qText}}`;
      default:
        return `\\langle ${pathTex(f.a, false, mark)}${f.t === 'eq' ? '=' : '\\neq'}_{${labelTex(f.e)}}${pathTex(f.b, false, mark)}\\rangle_{${f.qText}}`;
    }
  })();
  return f === mark ? `\\textcolor{${MARK}}{${tex}}` : tex;
}

const SIGNS: Record<string, string> = {
  '⟨': '\\langle ', '<': '\\langle ', '⟩': '\\rangle', '>': '\\rangle', '↓': '{\\downarrow}',
  '∪': '\\cup ', '|': '\\cup ', '∧': '\\wedge ', '&': '\\wedge ', '¬': '\\lnot ', '!': '\\lnot ', '~': '\\lnot ',
  '=': '=', '≠': '\\neq', '[': '[', ']': ']', '(': '(', ')': ')', '{': '\\{', '}': '\\}',
};
const otherTex = (c: string) =>
  `\\text{${c === '\\' ? '\\textbackslash{}' : c === '^' ? '\\textasciicircum{}' : /[#$%_]/.test(c) ? `\\${c}` : c}}`;
const runTex = (run: string) => (/^[0-9./]*$/.test(run) ? run : labelTex(run));

export function typedTex(text: string, marks = true): string {
  const mark = (tex: string, i: number, n: number, slot = false) =>
    marks ? `\\htmlData{i=${i},n=${n}${slot ? ',slot=1' : ''}}{${tex}}` : tex;
  const items: { body: string; i: number; n: number; sub: string | null }[] = [];
  let k = 0;
  while (k < text.length) {
    const c = text[k];
    if (c === ' ') {
      k++;
    } else if (c === '_') {
      let j = k + 1;
      const braced = text[j] === '{';
      if (braced) j++;
      const run = /^[A-Za-z0-9./']*/.exec(text.slice(j))![0];
      const sub = run ? mark(runTex(run), j, run.length) : mark(marks ? '\\square' : '', k, 1, true);
      j += run.length;
      if (braced && text[j] === '}') j++;
      const last = items[items.length - 1];
      if (last && last.sub === null) last.sub = sub;
      else items.push({ body: '{}', i: k, n: 0, sub });
      k = j;
    } else {
      const run = /^(?:[0-9./]+|[A-Za-z0-9]+'*)/.exec(text.slice(k))?.[0];
      if (run) items.push({ body: runTex(run), i: k, n: run.length, sub: null });
      else items.push({ body: SIGNS[c] ?? otherTex(c), i: k, n: 1, sub: null });
      k += run ? run.length : 1;
    }
  }
  return items
    .map(it => {
      const tex = it.body + (it.sub === null ? '' : `_{${it.sub}}`);
      return it.n ? mark(tex, it.i, it.n) : tex;
    })
    .join('');
}

export function exprTex(e: Expr): string {
  const wrap = (x: Expr) => (x.k === 'sum' || x.k === 'comp' ? `(${exprTex(x)})` : exprTex(x));
  switch (e.k) {
    case 'one':
      return '1';
    case 'num':
      return e.text;
    case 'mul':
      return e.xs.map(wrap).join('\\cdot ');
    case 'sum':
      return e.xs.map(x => (x.k === 'comp' ? `(${exprTex(x)})` : exprTex(x))).join('+');
    case 'comp':
      return '1-' + e.xs.map(x => `(1-${wrap(x)})`).join('');
  }
}
