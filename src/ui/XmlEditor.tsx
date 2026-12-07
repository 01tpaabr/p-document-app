import { useEffect, useMemo, useRef, useState } from 'react';
import { lineOf } from '../core/xml';

interface Props {
  xml: string;
  hits: [number, number][];
  error: { message: string; pos: number } | null;
  onChange: (xml: string) => void;
  autoFocus?: boolean;
}

const INDENT = '  ';

const TAGS = /<\/([^\s<>\/="]+)\s*>|<([^\s<>\/="!?][^\s<>\/="]*)(?:"[^"]*"|[^<>"])*?(\/?)>/g;

function openElements(text: string): string[] {
  const stack: string[] = [];
  for (const m of text.matchAll(TAGS)) {
    if (m[1] !== undefined) {
      const k = stack.lastIndexOf(m[1]);
      if (k >= 0) stack.length = k;
    } else if (m[3] !== '/') stack.push(m[2]);
  }
  return stack;
}

function closedAhead(rest: string, name: string): boolean {
  let depth = 0;
  for (const m of rest.matchAll(TAGS)) {
    if (m[1] !== undefined) {
      if (depth === 0) return m[1] === name;
      depth--;
    } else if (m[3] !== '/') depth++;
  }
  return false;
}

function tagBefore(v: string, caret: number): string | null {
  const lt = v.lastIndexOf('<', caret - 1);
  if (lt < 0) return null;
  const seg = v.slice(lt, caret);
  return seg.includes('>') ? null : seg;
}

const inString = (seg: string) => (seg.match(/"/g)?.length ?? 0) % 2 === 1;

function openingTagAt(v: string, caret: number): string | null {
  const seg = tagBefore(v, caret);
  if (seg === null || /^<[\/!?]/.test(seg) || seg.endsWith('/') || inString(seg)) return null;
  const m = /^<([^\s<>\/="]+)/.exec(seg);
  return m ? m[1] : null;
}

function edit(ta: HTMLTextAreaElement, start: number, end: number, text: string, selStart: number, selEnd = selStart) {
  ta.focus();
  ta.setSelectionRange(start, end);
  const done = text === ''
    ? start === end || document.execCommand('delete')
    : document.execCommand('insertText', false, text);
  if (!done) {
    ta.setRangeText(text, start, end, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
  ta.setSelectionRange(selStart, selEnd);
}

function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
  const ta = e.currentTarget;
  const v = ta.value;
  const s = ta.selectionStart;
  const t = ta.selectionEnd;
  const lineStart = v.lastIndexOf('\n', s - 1) + 1;

  if (e.key === 'Tab') {
    e.preventDefault();
    if (s === t && !e.shiftKey) return edit(ta, s, s, INDENT, s + INDENT.length);
    if (s === t) {
      const lead = Math.min(INDENT.length, /^ */.exec(v.slice(lineStart))![0].length, s - lineStart);
      return edit(ta, lineStart, lineStart + lead, '', s - lead);
    }
    const end = v[t - 1] === '\n' ? t - 1 : t;
    const block = v.slice(lineStart, end);
    const moved = e.shiftKey ? block.replace(/^ {1,2}/gm, '') : block.replace(/^(?=.)/gm, INDENT);
    return edit(ta, lineStart, end, moved, lineStart, lineStart + moved.length);
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    const before = v.slice(lineStart, s);
    const indent = /^[ \t]*/.exec(before)![0];
    const afterOpening = /<[^\s<>\/="!?][^<>]*>\s*$/.test(before) && !/\/>\s*$/.test(before);
    if (afterOpening && /^\s*<\//.test(v.slice(t))) {
      return edit(ta, s, t, `\n${indent}${INDENT}\n${indent}`, s + 1 + indent.length + INDENT.length);
    }
    const text = `\n${indent}${afterOpening ? INDENT : ''}`;
    return edit(ta, s, t, text, s + text.length);
  }

  const seg = tagBefore(v, s);
  if (e.key === 'Backspace' && s === t && seg !== null && v[s - 1] === '"' && v[s] === '"' && inString(seg)) {
    e.preventDefault();
    edit(ta, s - 1, s + 1, '', s - 1);
  }
}

function onChar(ta: HTMLTextAreaElement, ch: string): boolean {
  const v = ta.value;
  const s = ta.selectionStart;
  if (s !== ta.selectionEnd) return false;

  if (ch === '>') {
    const name = openingTagAt(v, s);
    if (!name || closedAhead(v.slice(s), name)) return false;
    edit(ta, s, s, `></${name}>`, s + 1);
    return true;
  }

  if (ch === '/' && v[s - 1] === '<') {
    const name = openElements(v.slice(0, s - 1)).pop();
    if (!name) return false;
    edit(ta, s, s, `/${name}${v[s] === '>' ? '' : '>'}`, s + name.length + 2);
    return true;
  }

  const seg = tagBefore(v, s);
  if (ch === '"' && seg !== null) {
    if (v[s] === '"' && inString(seg)) {
      ta.setSelectionRange(s + 1, s + 1);
      return true;
    }
    if (v[s - 1] === '=') {
      edit(ta, s, s, '""', s + 1);
      return true;
    }
  }
  return false;
}

interface Token {
  text: string;
  cls: string;
  at: number;
}

const TAG_NAME = /[^\s<>\/="]+/y;
const ATTR_NAME = /[^\s<>\/="']+/y;

function tokens(src: string): Token[] {
  const out: Token[] = [];
  const push = (text: string, cls: string, at: number) => {
    const last = out[out.length - 1];
    if (last && last.cls === cls) last.text += text;
    else if (text) out.push({ text, cls, at });
  };
  const n = src.length;
  let i = 0;
  while (i < n) {
    if (src.startsWith('<!--', i)) {
      const j = src.indexOf('-->', i + 4);
      const end = j < 0 ? n : j + 3;
      push(src.slice(i, end), 'tk-com', i);
      i = end;
      continue;
    }
    if (src[i] !== '<') {
      push(src[i], '', i);
      i++;
      continue;
    }
    const open = src[i + 1] === '/' ? 2 : 1;
    push(src.slice(i, i + open), 'tk-p', i);
    i += open;
    TAG_NAME.lastIndex = i;
    const name = TAG_NAME.exec(src);
    if (name) {
      push(name[0], 'tk-tag', i);
      i += name[0].length;
    }
    while (i < n && src[i] !== '>' && src[i] !== '<') {
      const c = src[i];
      if (c === '"') {
        const j = src.indexOf('"', i + 1);
        const end = j < 0 ? n : j + 1;
        push(src.slice(i, end), 'tk-str', i);
        i = end;
        continue;
      }
      ATTR_NAME.lastIndex = i;
      const attr = ATTR_NAME.exec(src);
      if (attr) {
        push(attr[0], 'tk-attr', i);
        i += attr[0].length;
      } else {
        push(c, /\s/.test(c) ? 'tk-ws' : 'tk-p', i);
        i++;
      }
    }
    if (src[i] === '>') {
      push('>', 'tk-p', i);
      i++;
    }
  }
  return out;
}

export function XmlEditor({ xml, hits, error, onChange, autoFocus }: Props) {
  const [caretLine, setCaretLine] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const ta = field.current!;
    let busy = false;
    const before = (e: InputEvent) => {
      if (busy || e.isComposing || e.inputType !== 'insertText' || e.data?.length !== 1) return;
      busy = true;
      try {
        if (onChar(ta, e.data)) e.preventDefault();
      } finally {
        busy = false;
      }
    };
    ta.addEventListener('beforeinput', before);
    return () => ta.removeEventListener('beforeinput', before);
  }, []);
  const toks = useMemo(() => tokens(xml), [xml]);
  const isHit = (at: number) => hits.some(([s, e]) => at >= s && at < e);
  const lines = xml.split('\n').length;
  const errorLine = error ? lineOf(xml, error.pos) : 0;
  const track = (e: React.SyntheticEvent<HTMLTextAreaElement>) =>
    setCaretLine(lineOf(e.currentTarget.value, e.currentTarget.selectionStart));

  return (
    <div>
      <div className="xmled">
        {caretLine > 0 && <div className="xmled-line" style={{ top: `${(caretLine - 1) * 1.6}em` }} />}
        <div className="xmled-nums" aria-hidden="true">
          {Array.from({ length: lines }, (_, i) => (
            <div key={i} className={[i + 1 === caretLine ? 'on' : '', i + 1 === errorLine ? 'bad' : ''].join(' ')}>
              {i + 1}
            </div>
          ))}
        </div>
        <div className="xmled-scroll">
          <div className="xmled-body">
            <pre aria-hidden="true">
              {toks.map((k, i) => {
                const cls = isHit(k.at) ? `${k.cls} hit` : k.cls;
                return cls ? <span key={i} className={cls}>{k.text}</span> : k.text;
              })}
              {xml.endsWith('\n') || xml === '' ? ' ' : ''}
            </pre>
            <textarea
              ref={field}
              value={xml}
              onChange={e => {
                onChange(e.target.value);
                track(e);
              }}
              onKeyDown={onKey}
              onKeyUp={track}
              onSelect={track}
              onClick={track}
              onFocus={track}
              onBlur={() => setCaretLine(0)}
              wrap="off"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoFocus={autoFocus}
              aria-label="XML of the p-document"
              aria-invalid={error !== null}
            />
          </div>
        </div>
      </div>
      {error && (
        <p className="note" role="alert">
          Line {errorLine}. {error.message} The drawing shows the last document that could be read.
        </p>
      )}
    </div>
  );
}

export function selectAllIn(e: React.KeyboardEvent, el: Element | null): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'a' || !el) return false;
  if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return false;
  e.preventDefault();
  e.stopPropagation();
  if (el instanceof HTMLTextAreaElement) {
    el.focus({ preventScroll: true });
    el.select();
  } else {
    window.getSelection()?.selectAllChildren(el);
  }
  return true;
}

export function XmlCode({ xml }: { xml: string }) {
  const toks = useMemo(() => tokens(xml), [xml]);
  const lines = xml.split('\n').length;
  return (
    <div className="xmled xml-code" tabIndex={0} aria-label="XML" onKeyDown={e => selectAllIn(e, e.currentTarget.querySelector('pre'))}>
      <div className="xmled-nums" aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}
      </div>
      <div className="xmled-scroll">
        <pre>{toks.map((k, i) => (k.cls ? <span key={i} className={k.cls}>{k.text}</span> : k.text))}</pre>
      </div>
    </div>
  );
}
