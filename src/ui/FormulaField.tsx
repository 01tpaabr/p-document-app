import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import { asTyped } from '../core/formula';
import { typedTex } from '../core/tex';
import { Tex } from './Tex';

interface Props {
  text: string;
  onText: (s: string) => void;
  errorAt: number | null;
  input: React.RefObject<HTMLInputElement | null>;
  onNeed: (width: number) => void;
}

const LEAD = '\\varphi \\;=\\;{}';
const HINT = '\\langle {\\downarrow}\\rangle_{0.5}';
const trust = (c: { command: string }) => c.command === '\\htmlData';

interface Box {
  l: number;
  r: number;
  t: number;
  h: number;
}

export function FormulaField({ text, onText, errorAt, input, onNeed }: Props) {
  const line = useRef<HTMLDivElement>(null);
  const lead = useRef<HTMLSpanElement>(null);
  const caretEl = useRef<HTMLSpanElement>(null);
  const selEl = useRef<HTMLSpanElement>(null);
  const errEl = useRef<HTMLSpanElement>(null);
  const [sel, setSel] = useState({ a: 0, b: 0 });
  const [focused, setFocused] = useState(false);
  const [laidOut, setLaidOut] = useState(0);
  const pending = useRef<number | null>(null);
  const stops = useRef<number[]>([0]);

  const html = useMemo(() => katex.renderToString(typedTex(text), { throwOnError: false, strict: 'ignore', trust }), [text]);

  const sync = () => {
    const el = input.current;
    if (!el) return;
    const a = el.selectionStart ?? 0;
    const b = el.selectionEnd ?? a;
    setSel(s => (s.a === a && s.b === b ? s : { a, b }));
  };

  useLayoutEffect(() => {
    if (pending.current !== null && input.current) {
      input.current.setSelectionRange(pending.current, pending.current);
      pending.current = null;
    }
    sync();
  }, [text]);

  useLayoutEffect(() => {
    const again = () => setLaidOut(n => n + 1);
    document.fonts?.ready.then(again);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);

  useLayoutEffect(() => {
    const box = line.current;
    if (!box) return;
    const origin = box.getBoundingClientRect();
    const dx = box.scrollLeft - origin.left - box.clientLeft;
    const dy = -origin.top - box.clientTop;
    const range = document.createRange();
    const glyph = (node: Node, c: number): Box => {
      range.setStart(node, c);
      range.setEnd(node, c + 1);
      const r = range.getBoundingClientRect();
      return { l: r.left + dx, r: r.right + dx, t: r.top + dy, h: r.height };
    };
    const texts = (el: Element) => document.createTreeWalker(el, NodeFilter.SHOW_TEXT);

    let ref: Box = { l: 0, r: 0, t: 0, h: box.clientHeight };
    const leadMath = lead.current?.querySelector('.katex-html');
    if (leadMath) {
      const w = texts(leadMath);
      for (let node = w.nextNode(); node; node = w.nextNode()) {
        const at = (node.nodeValue ?? '').indexOf('=');
        if (at >= 0) ref = glyph(node, at);
      }
    }

    const boxes: (Box | undefined)[] = new Array(text.length);
    const slots = new Set<number>();
    for (const el of box.querySelectorAll<HTMLElement>('.formula-text .katex-html [data-i]')) {
      const i = Number(el.dataset.i);
      const n = Number(el.dataset.n);
      if (el.dataset.slot) slots.add(i);
      const w = texts(el);
      let k = 0;
      for (let node = w.nextNode(); node; node = w.nextNode()) {
        if (node.parentElement?.closest('[data-i]') !== el) continue;
        const s = node.nodeValue ?? '';
        for (let c = 0; c < s.length; c++) {
          if (s[c] === '​') continue;
          const g = glyph(node, c);
          const at = i + Math.min(k, n - 1);
          if (n > 1) k++;
          const b = boxes[at];
          if (!b) boxes[at] = g;
          else {
            const bottom = Math.max(b.t + b.h, g.t + g.h);
            b.l = Math.min(b.l, g.l);
            b.r = Math.max(b.r, g.r);
            b.t = Math.min(b.t, g.t);
            b.h = bottom - b.t;
          }
        }
      }
    }

    const tall = (b: Box) => (b.h < ref.h * 0.78 ? { t: b.t + b.h * 0.1, h: b.h * 0.8 } : { t: ref.t + ref.h * 0.1, h: ref.h * 0.8 });
    const lineTall = tall(ref);
    const caretAt = (p: number): { x: number; t: number; h: number } => {
      const prev = p > 0 ? boxes[p - 1] : undefined;
      if (prev) return { x: slots.has(p - 1) ? prev.l : prev.r, ...tall(prev) };
      const next = boxes[p];
      const ended = p > 0 && text[p - 1] === ' ';
      if (next && !ended) return { x: next.l, ...tall(next) };
      for (let q = p - 2; q >= 0; q--) {
        const b = boxes[q];
        if (b) return { x: b.r + (ended ? 2 : 0), ...(ended ? lineTall : tall(b)) };
      }
      if (next) return { x: next.l, ...tall(next) };
      for (let q = p + 1; q < boxes.length; q++) {
        const b = boxes[q];
        if (b) return { x: b.l, ...tall(b) };
      }
      return { x: 0, ...lineTall };
    };
    stops.current = Array.from({ length: text.length + 1 }, (_, p) => caretAt(p).x);

    const at = caretAt(sel.b);
    const c = caretEl.current;
    if (c) {
      c.style.display = sel.a === sel.b ? '' : 'none';
      c.style.left = `${at.x}px`;
      c.style.top = `${at.t}px`;
      c.style.height = `${at.h}px`;
    }
    const s = selEl.current;
    if (s) {
      const l = stops.current[sel.a];
      const r = stops.current[sel.b];
      s.style.display = sel.a === sel.b || !focused ? 'none' : '';
      s.style.left = `${l}px`;
      s.style.width = `${Math.max(0, r - l)}px`;
      s.style.top = `${ref.t}px`;
      s.style.height = `${ref.h}px`;
    }
    const e = errEl.current;
    if (e) {
      e.style.display = errorAt === null ? 'none' : '';
      if (errorAt !== null) {
        const b = boxes[errorAt];
        const l = b ? b.l : caretAt(errorAt).x;
        e.style.left = `${l}px`;
        e.style.width = `${b ? b.r - b.l : 8}px`;
        e.style.top = `${ref.t + ref.h}px`;
      }
    }

    if (focused && box.scrollWidth > box.clientWidth) {
      if (at.x < box.scrollLeft + 4) box.scrollLeft = Math.max(0, at.x - 12);
      else if (at.x > box.scrollLeft + box.clientWidth - 4) box.scrollLeft = at.x - box.clientWidth + 12;
    }

    const math = box.querySelector('.formula-text .katex-html, .formula-hint .katex-html');
    const leadWidth = lead.current?.getBoundingClientRect().width ?? 0;
    onNeed(Math.ceil(leadWidth + (math?.getBoundingClientRect().width ?? 0) + 6));
  }, [html, text, sel, focused, errorAt, laidOut, onNeed]);

  const indexAt = (clientX: number) => {
    const box = line.current;
    if (!box) return 0;
    const x = clientX - box.getBoundingClientRect().left - box.clientLeft + box.scrollLeft;
    let best = 0;
    let far = Infinity;
    stops.current.forEach((stop, p) => {
      const d = Math.abs(stop - x);
      if (d < far) {
        far = d;
        best = p;
      }
    });
    return best;
  };

  const press = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = input.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (e.detail >= 2) {
      el.setSelectionRange(0, el.value.length);
      sync();
      return;
    }
    const held = el.selectionDirection === 'backward' ? el.selectionEnd : el.selectionStart;
    const from = e.shiftKey ? (held ?? 0) : indexAt(e.clientX);
    const to = (x: number) => {
      const p = indexAt(x);
      el.setSelectionRange(Math.min(from, p), Math.max(from, p), p < from ? 'backward' : 'forward');
      sync();
    };
    to(e.clientX);
    const move = (m: MouseEvent) => to(m.clientX);
    const up = () => {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    };
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };

  return (
    <div className={focused ? 'formula-field focused' : 'formula-field'}>
      <span ref={lead} className="formula-lead" aria-hidden="true">
        <Tex src={LEAD} />
      </span>
      <div ref={line} className="formula-line" aria-hidden="true" onMouseDown={press}>
        <span ref={selEl} className="formula-sel" />
        {text === '' ? (
          <span className="formula-hint">
            <Tex src={HINT} />
          </span>
        ) : (
          <span className="formula-text" dangerouslySetInnerHTML={{ __html: html }} />
        )}
        <span ref={errEl} className="formula-err" />
        <span key={`${sel.b} ${text.length}`} ref={caretEl} className="formula-caret" />
      </div>
      <input
        ref={input}
        className="formula-typing"
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        aria-label="Formula"
        aria-invalid={errorAt !== null}
        onChange={e => {
          const el = e.target;
          const pos = el.selectionStart ?? el.value.length;
          const before = asTyped(el.value.slice(0, pos));
          const next = before + asTyped(el.value.slice(pos));
          if (next === text) {
            el.value = next;
            el.setSelectionRange(before.length, before.length);
            sync();
            return;
          }
          pending.current = before.length;
          onText(next);
        }}
        onSelect={sync}
        onKeyUp={sync}
        onFocus={() => {
          setFocused(true);
          sync();
        }}
        onBlur={() => setFocused(false)}
      />
    </div>
  );
}
