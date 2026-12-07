import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';
import { type Doc, describe } from '../core/pdoc';
import type { Explanation, Row } from '../core/explain';
import type { DiamondResult } from '../core/mc';
import { fmt } from '../core/rational';
import { formTex, nodeTex } from '../core/tex';
import { Tex } from './Tex';
import { ChevronDownIcon, ChevronUpIcon } from './icons';
import { closeCard, useClickAway, useGrowingHeight } from './cardMotion';
import { reachColor } from './Tree';

interface Props {
  doc: Doc;
  missing: 'formula' | 'unread' | 'document' | null;
  explanation: Explanation | null;
  onNode: (id: number) => void;
  covered?: boolean;
  onUncover?: () => void;
}

const SIGN = '\\mathfrak{M},x\\models\\varphi';
const WHY = {
  formula: 'There is no formula yet. The φ above opens the field to write one.',
  unread: 'The text above is not a formula yet.',
  document: 'The formula is not evaluated, because this is not a p-document of Definition 1.',
};

function Value({ row }: { row: Row }) {
  if (!row.direct) {
    if (row.at.length === 0) return <span className="sub-says">tested at no node</span>;
    return (
      <span className="sub-says">
        true at {row.trueAt.length} of {row.at.length} {row.at.length === 1 ? 'node' : 'nodes'}
      </span>
    );
  }
  const holds = row.trueAt.length > 0;
  if (!row.dia) return <span className={holds ? 'sub-says' : 'sub-says no'}>{holds ? 'true' : 'false'}</span>;
  return <Compared r={row.dia} />;
}

function Compared({ r }: { r: DiamondResult }) {
  const p = fmt(r.prob);
  return (
    <>
      <Tex src={`\\Pr${p.exact ? '=' : '\\approx'}${p.text}\\;${r.holds ? '\\ge' : '<'}\\;${r.dia.qText}`} />
      <span className={r.holds ? 'sub-says' : 'sub-says no'}>{r.holds ? 'true' : 'false'}</span>
    </>
  );
}

function readNode(doc: Doc, text: string): number | null {
  const t = text.trim();
  const ords = doc.nodes.filter(n => n.kind === 'ord');
  const line = ords.find(n => describe(doc, n.id) === t);
  if (line) return line.id;
  const num = /^\[?(\d+)\]?$/.exec(t);
  if (num) return ords.find(n => n.num === Number(num[1]))?.id ?? null;
  const named = ords.filter(n => n.label === t);
  return named.length === 1 ? named[0].id : null;
}

export function Evaluator({ doc, missing, explanation, onNode, covered = false, onUncover }: Props) {
  const [isOpen, setOpen] = useState(false);
  const open = isOpen && !covered;
  const [typing, setTyping] = useState<string | null>(null);
  const listId = useId();
  const [all, setAll] = useState(false);
  const card = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    (open ? closer.current : opener.current)?.focus({ preventScroll: true });
  }, [open]);

  const e = explanation;
  useGrowingHeight(card, `${open} ${all} ${missing} ${e?.rows.length} ${e?.holds} ${e?.reaches.length}`);

  const show = () => {
    refocus.current = true;
    if (isOpen) onUncover?.();
    setOpen(true);
  };
  const hide = (focus = true) => {
    refocus.current = focus;
    closeCard(card.current, () => setOpen(false));
  };
  useClickAway(open, () => hide(false));

  const several = (e?.reaches.length ?? 0) > 1;
  const drawn = (e?.reaches.length ?? 0) > 0;

  return (
    <aside
      ref={card}
      className={open ? 'float-card eval-card' : 'eval-card shut'}
      aria-label="Evaluation"
      onKeyDown={ev => {
        if (ev.key === 'Escape' && open) hide();
      }}
    >
      {!open ? (
        <button ref={opener} type="button" className="icon-btn pr-btn" aria-expanded={false} aria-label="Show the evaluation" title="Evaluation" onClick={show}>
          <Tex src={SIGN} />
        </button>
      ) : (
        <>
          <div className="card-head">
            <span className="h">Evaluation</span>
            <button ref={closer} type="button" className="icon-btn card-toggle" aria-expanded aria-label="Collapse the evaluation" title="Collapse" onClick={() => hide()}>
              <ChevronUpIcon />
            </button>
          </div>
          {!e ? (
            <p className="doc-note first">{WHY[missing ?? 'formula']}</p>
          ) : (
            <>
              <div className="verdict" role="status">
                <span className={e.holds ? 'chip' : 'chip fails'}>{e.holds ? 'holds' : 'fails'}</span>
                <Tex src={`\\mathfrak{M},${nodeTex(doc, e.x)}${e.holds ? '\\models' : '\\not\\models'}\\varphi`} />
              </div>
              <p className="doc-note">
                In this p-document, at {e.x === 0 ? 'the root' : 'the node'} <Tex src={nodeTex(doc, e.x)} />, this formula{' '}
                {e.holds ? 'holds' : 'does not hold'}.
              </p>
              {!drawn && <p className="doc-note">The formula has no threshold at this node, so the tree draws no reach.</p>}
              <label className="eval-node">
                <span className="field-name">Evaluated at</span>
                <input
                  list={listId}
                  value={typing ?? describe(doc, e.x)}
                  placeholder={describe(doc, e.x)}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  aria-label="Node of the evaluation"
                  onFocus={() => setTyping('')}
                  onBlur={() => setTyping(null)}
                  onChange={ev => {
                    setTyping(ev.target.value);
                    const id = readNode(doc, ev.target.value);
                    if (id !== null && id !== e.x) onNode(id);
                  }}
                  onKeyDown={ev => {
                    if (ev.key === 'Enter') ev.currentTarget.blur();
                  }}
                />
                <datalist id={listId}>
                  {doc.nodes
                    .filter(n => n.kind === 'ord')
                    .map(n => (
                      <option key={n.id} value={describe(doc, n.id)} />
                    ))}
                </datalist>
              </label>
              {all && (
                <div className="sub-rows">
                  {e.rows.map((row, i) => {
                    const own = row.direct && row.reaches.length ? row.reaches[0] : -1;
                    return (
                      <Fragment key={i}>
                        <div className={drawn ? 'sub-row keyed' : 'sub-row'} style={own >= 0 ? ({ '--reach': reachColor(own) } as React.CSSProperties) : undefined}>
                          <span className="sub-form" style={{ paddingLeft: row.depth * 16 }}>
                            <Tex src={formTex(row.f)} />
                          </span>
                          <span className="sub-value">
                            <Value row={row} />
                          </span>
                        </div>
                        {!row.direct &&
                          row.reaches.map(k => (
                            <div key={k} className="sub-row keyed" style={{ '--reach': reachColor(k) } as React.CSSProperties}>
                              <span className="sub-form sub-at" style={{ paddingLeft: (row.depth + 1) * 16 }}>
                                at <Tex src={nodeTex(doc, e.reaches[k].at)} />
                              </span>
                              <span className="sub-value">
                                <Compared r={e.reaches[k].r} />
                              </span>
                            </div>
                          ))}
                      </Fragment>
                    );
                  })}
                </div>
              )}
              {all && several && <p className="doc-note">On the tree, each reach has the colour of the line at the start of its row.</p>}
              <button
                type="button"
                className="icon-btn doc-more"
                aria-expanded={all}
                aria-label={all ? 'Hide the subformulas' : 'Show the subformulas'}
                title={all ? 'Hide the subformulas' : 'Subformulas'}
                onClick={() => setAll(a => !a)}
              >
                {all ? <ChevronUpIcon /> : <ChevronDownIcon />}
              </button>
            </>
          )}
        </>
      )}
    </aside>
  );
}
