import { useState } from 'react';
import { type Doc, type Kind, type TNode } from '../core/pdoc';
import { isName } from '../core/xml';
import { ONE, cmp, parseQ } from '../core/rational';
import { fullNodeTex } from '../core/tex';
import { Tex } from './Tex';

interface Props {
  doc: Doc;
  id: number;
  onEdit: (f: (t: TNode) => TNode) => void;
  onAdd: (kind: Kind) => void;
  onDelete: () => void;
}

const WORD = /^[A-Za-z][A-Za-z0-9]*'*$/;

const checkLabel = (s: string) =>
  isName(s) && s !== 'ind' && s !== 'mux' ? null : 'A label is one word, different from ind and mux.';
const checkProb = (s: string) => {
  const q = parseQ(s);
  return q && cmp(q, ONE) <= 0 ? null : 'A probability is a number between 0 and 1.';
};
const checkProps = (s: string) =>
  s.split(/\s+/).filter(Boolean).every(w => WORD.test(w)) ? null : 'A proposition is a word of letters and digits.';
const checkName = (s: string) => (s === '' || isName(s) ? null : 'A name is one word.');

function parseData(s: string): [string, string][] | null {
  const out: [string, string][] = [];
  for (const item of s.split(/[\s,]+/).filter(Boolean)) {
    const m = /^([^=]+)=([^="]*)$/.exec(item);
    if (!m || !WORD.test(m[1]) || out.some(([e]) => e === m[1])) return null;
    out.push([m[1], m[2]]);
  }
  return out;
}
const checkData = (s: string) => (parseData(s) ? null : 'Write attribute=value, for example title=1.');

interface FieldProps {
  label: string;
  value: string;
  hint?: string;
  check: (s: string) => string | null;
  onCommit: (s: string) => string;
}

function Field({ label, value, hint, check, onCommit }: FieldProps) {
  const [draft, setDraft] = useState(value);
  const [stored, setStored] = useState(value);
  if (value !== stored) {
    setStored(value);
    setDraft(value);
  }
  const problem = draft === value ? null : check(draft);
  return (
    <label className="field">
      <span className="field-name">{label}</span>
      <input
        value={draft}
        placeholder={hint}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-invalid={problem !== null}
        onChange={e => {
          const s = e.target.value;
          setDraft(s);
          if (check(s) === null) setStored(onCommit(s));
        }}
      />
      {problem && <span className="field-problem">{problem}</span>}
    </label>
  );
}

export function NodeEditor({ doc, id, onEdit, onAdd, onDelete }: Props) {
  const n = doc.nodes[id];
  const hasProb = n.parent >= 0 && doc.nodes[n.parent].kind !== 'ord';
  const prob = hasProb && (
    <Field
      label="Probability"
      value={n.probText ?? ''}
      check={checkProb}
      onCommit={s => {
        onEdit(t => ({ ...t, prob: s.trim() }));
        return s.trim();
      }}
    />
  );
  return (
    <div className="editor" key={n.path}>
      <div className="h">
        Node <span className="h-node"><Tex src={fullNodeTex(doc, id)} /></span>
      </div>
      <div className="editor-fields">
      {n.kind === 'ord' ? (
        <>
          <Field
            label="Label"
            value={n.label}
            check={checkLabel}
            onCommit={s => {
              onEdit(t => ({ ...t, label: s }));
              return s;
            }}
          />
          {prob}
          <Field
            label="Propositions"
            value={n.t.props.join(' ')}
            hint="book"
            check={checkProps}
            onCommit={s => {
              const props = [...new Set(s.split(/\s+/).filter(Boolean))];
              onEdit(t => ({ ...t, props }));
              return props.join(' ');
            }}
          />
          <Field
            label="Data"
            value={n.t.data.map(([e, d]) => `${e}=${d}`).join(' ')}
            hint="title=1"
            check={checkData}
            onCommit={s => {
              const data = parseData(s) ?? [];
              onEdit(t => ({ ...t, data }));
              return data.map(([e, d]) => `${e}=${d}`).join(' ');
            }}
          />
        </>
      ) : (
        <>
          <div className="field">
            <span className="field-name">Type</span>
            <span className="choice">
              {(['ind', 'mux'] as const).map(k => (
                <button key={k} type="button" className={n.kind === k ? 'on' : ''} aria-pressed={n.kind === k}
                  onClick={() => onEdit(t => ({ ...t, kind: k }))}>
                  {k}
                </button>
              ))}
            </span>
          </div>
          <Field
            label="Name"
            value={n.label}
            hint="v"
            check={checkName}
            onCommit={s => {
              onEdit(t => ({ ...t, label: s }));
              return s;
            }}
          />
          {prob}
        </>
      )}
      </div>
      <div className="editor-btns">
        <button type="button" className="btn small" onClick={() => onAdd('ord')}>Add child</button>
        <button type="button" className="btn small" onClick={() => onAdd('ind')}>Add ind</button>
        <button type="button" className="btn small" onClick={() => onAdd('mux')}>Add mux</button>
        {n.parent >= 0 && <button type="button" className="btn small" onClick={onDelete}>Delete</button>}
      </div>
    </div>
  );
}
