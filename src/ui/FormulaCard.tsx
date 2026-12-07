import { useLayoutEffect, useRef, useState } from 'react';
import type { Doc } from '../core/pdoc';
import { type Form, type FormulaResult, prettify, topDiamonds } from '../core/formula';
import { formTex, fullNodeTex, pathTex } from '../core/tex';
import { Tex } from './Tex';

interface Props {
  doc: Doc;
  evalId: number;
  src: string;
  parse: FormulaResult;
  good: Form | null;
  onSrc: (s: string) => void;
  onEvaluate: () => void;
}

const tidy = (s: string) => prettify(s.replace(/\bdown(?=[^A-Za-z0-9'])/g, '↓').replace(/\bdown\b/g, '\u0000'))
  .replace(/\u0000/g, 'down');

export function FormulaCard({ doc, evalId, src, parse, good, onSrc, onEvaluate }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  const [focused, setFocused] = useState(false);

  useLayoutEffect(() => {
    if (caret.current !== null && input.current) {
      input.current.setSelectionRange(caret.current, caret.current);
      caret.current = null;
    }
  }, [src]);

  const diamonds = good ? topDiamonds(good) : [];
  const one = diamonds.length === 1 ? diamonds[0] : null;

  return (
    <div className="rb outline">
      <div className="h">Formula</div>
      <div className="formula">
        <Tex src={good ? `\\varphi \\;=\\; ${formTex(good)}` : '\\varphi'} />
      </div>
      <input
        ref={input}
        className="formula-input"
        value={src}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-label="Formula"
        aria-invalid={!parse.ok}
        placeholder="⟨↓⟩_0.5"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={e => {
          const el = e.target;
          const pos = el.selectionStart ?? el.value.length;
          const before = tidy(el.value.slice(0, pos));
          caret.current = before.length;
          onSrc(before + tidy(el.value.slice(pos)));
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') onEvaluate();
        }}
      />
      {!parse.ok && src.trim() !== '' && (
        <p className="note" role="alert">
          Position {parse.pos + 1}. {parse.message}
        </p>
      )}
      {focused && parse.ok && (
        <p className="note">
          Keys: down for ↓, | for ∪, ! for ¬, &amp; for ∧, &lt; and &gt; for ⟨ and ⟩, != for ≠. A threshold is written
          ⟨↓⟩_0.5 and a data test ⟨↓ =_e ↓↓⟩_0.5.
        </p>
      )}
      <div className="under">
        <span className="at">
          Evaluated at the node <Tex src={fullNodeTex(doc, evalId)} />
          {one && (
            <>
              , with <Tex src={`\\alpha=${pathTex(one.a)}`} />
              {one.t !== 'dia' && (
                <>
                  {' '}and <Tex src={`\\beta=${pathTex(one.b)}`} />
                </>
              )}
            </>
          )}
          .
        </span>
        <span className="btns">
          <button type="button" className="btn primary" disabled={!parse.ok} onClick={onEvaluate}>
            Evaluate
          </button>
        </span>
      </div>
    </div>
  );
}
