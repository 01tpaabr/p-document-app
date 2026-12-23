import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Doc } from '../core/pdoc';
import type { Form } from '../core/formula';
import { PSEUDOCODE, type Proc } from '../core/pseudocode';
import type { CallRun } from '../core/calls';
import { formTex, nodeTex } from '../core/tex';
import { Stage } from './Stage';
import type { Marks } from './Tree';
import { Tex } from './Tex';
import { Rich } from './Rich';
import { Modes } from './Modes';
import { Figure } from './Figure';
import { CallTree } from './CallTree';
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, CodeIcon, InfoIcon, OutlineIcon } from './icons';

interface Props {
  doc: Doc;
  x: number;
  formula: Form;
  run: CallRun;
  start: number;
  onBack: () => void;
  onLines: (step: number) => void;
}

const CODE = 480;
const FIG = 400;
const ROOM = 300;
const PROCS: Proc[] = ['Check', 'Target', 'probAtLeastOneTarget', 'Pairs', 'PairsDifferent', 'probAtLeastOnePair'];

export function ByCall({ doc, x, formula, run, start, onBack, onLines }: Props) {
  const last = run.steps.length - 1;
  const [at, setAt] = useState(start);
  const i = Math.min(at, last);
  const step = run.steps[i];
  const row = run.rows[step.row];
  const [picks, setPicks] = useState<ReadonlyMap<number, number>>(new Map());
  const k = step.views.length > 1 ? Math.min(picks.get(row.id) ?? 0, step.views.length - 1) : 0;
  const view = step.views[k];
  const [hot, setHot] = useState<{ at: string; k: number } | null>(null);
  const here = `${i} ${k}`;
  const hotK = hot && hot.at === here && view.figure ? hot.k : null;
  const [codeOpen, setCodeOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(true);
  const [width, setWidth] = useState(() => window.innerWidth);
  const wide = width >= 900;
  const lineEl = useRef<HTMLDivElement>(null);
  const barEl = useRef<HTMLDivElement>(null);
  const [barHeight, setBarHeight] = useState(60);
  const [sayOpen, setSayOpen] = useState(false);
  const [sayPeek, setSayPeek] = useState(false);
  const sayShown = sayOpen || sayPeek;
  const sayEl = useRef<HTMLParagraphElement>(null);
  const [sayHeight, setSayHeight] = useState(0);

  useEffect(() => {
    const read = () => setWidth(window.innerWidth);
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  useLayoutEffect(() => {
    const el = barEl.current!;
    const read = () => setBarHeight(el.offsetHeight);
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const codeShown = codeOpen && (wide || !treeOpen);
  const treeShown = treeOpen;
  const showCode = (open: boolean) => {
    setCodeOpen(open);
    if (open && !wide) setTreeOpen(false);
  };
  const showTree = (open: boolean) => {
    setTreeOpen(open);
    if (open && !wide) setCodeOpen(false);
  };

  const goTo = useCallback((to: number) => setAt(Math.max(0, Math.min(last, to))), [last]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === 'ArrowRight') goTo(i + 1);
      else if (e.key === 'ArrowLeft') goTo(i - 1);
      else if (e.key === 'Home') goTo(0);
      else if (e.key === 'End') goTo(last);
      else if (e.key === 'Escape') onBack();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goTo, i, last, onBack]);

  useEffect(() => {
    lineEl.current?.scrollIntoView({ block: 'center' });
  }, [step.proc, step.line, codeShown]);
  useLayoutEffect(() => {
    setSayHeight(sayOpen && sayEl.current ? sayEl.current.offsetHeight + 8 : 0);
  }, [sayOpen, i, k, width]);

  const several = step.views.length > 1;
  const figShown = (several || view.figure !== null) && (wide || !codeShown);
  const rightShown = codeShown || figShown;
  const rightWidth = wide ? (codeShown ? CODE : FIG) : width - 80;
  const cardWidth = wide ? Math.max(360, Math.min(Math.round(width * 0.48), 860, width - 72 - (16 + rightWidth) - 8 - ROOM)) : width - 80;

  const left = treeShown && wide ? 64 + cardWidth + 8 : 60;
  const right = rightShown && wide ? 16 + rightWidth + 8 : 16;
  const inRoom = wide && (treeShown || rightShown) && width - left - right >= 380;
  const ZOOM = 230;
  const beside = width - left - right - ZOOM >= 440;
  const raised = inRoom && !beside;
  const centre = inRoom ? left + (width - left - right - (beside ? ZOOM : 0)) / 2 : width / 2;
  const barStyle = inRoom ? { left: centre, bottom: raised ? 62 : undefined } : undefined;
  const sayStyle = {
    left: centre,
    bottom: (wide && !raised ? 14 : 62) + barHeight + 8,
    maxWidth: Math.max(220, Math.min(640, 2 * Math.min(centre - (inRoom ? left : 8) - 8, width - (inRoom ? right : 8) - 8 - centre))),
  };
  const clear = useMemo(
    () => ({
      left,
      right,
      top: (treeShown || rightShown) && !wide ? Math.round(window.innerHeight * 0.44) + 22 : 56,
      bottom: barHeight + sayHeight + (wide && !raised ? 30 : 78),
    }),
    [left, right, treeShown, rightShown, wide, raised, barHeight, sayHeight],
  );

  const item = hotK === null || !view.figure ? null : view.figure.kind === 'chains' ? view.figure.chains[hotK] : view.figure.pairs[hotK];
  const marks: Marks = useMemo(() => {
    if (item) return [{ color: 'var(--accent)', reach: new Set(item.nodes), a: new Set('target' in item ? [item.target] : [item.y]), b: new Set('target' in item ? [] : [item.z]), attr: view.attr, from: -1 }];
    return [{ color: 'var(--accent)', reach: new Set(view.reach), a: new Set(view.a), b: new Set(view.b), attr: view.attr, from: -1 }];
  }, [view, item]);
  const values = useMemo(() => new Map(view.values), [view]);
  const focus = item ? item.nodes : view.focus;
  const done = i === last;
  const xTex = nodeTex(doc, x);
  const sub = row.proc === 'Target' ? row.path : row.form;

  return (
    <>
      <Stage
        doc={doc}
        panelWidth={treeShown && wide ? 64 + cardWidth : 0}
        rightWidth={rightShown && wide ? 16 + rightWidth : 0}
        bottomInset={130}
        selId={null}
        marks={marks}
        evalId={view.at}
        focus={focus}
        clear={clear}
        values={values}
      />
      <button type="button" className="icon-btn back" aria-label="Back to the p-document" title="Back" onClick={onBack}>
        <ArrowLeftIcon />
      </button>
      {!treeShown && (
        <button type="button" className="icon-btn mc-open-tree" aria-label="Show the outline" aria-expanded={false} title="Outline" onClick={() => showTree(true)}>
          <OutlineIcon />
        </button>
      )}
      {!codeShown && (
        <button type="button" className="icon-btn mc-open-code right" aria-label="Show the pseudocode" aria-expanded={false} title="Pseudocode" onClick={() => showCode(true)}>
          <CodeIcon />
        </button>
      )}
      <div className={`mc-left${inRoom ? '' : ' short'}${rightShown ? ' covered' : ''}`} style={{ '--bar': `${barHeight}px` } as React.CSSProperties}>
        {treeShown && (
          <aside className="float-card mc-tree" style={{ width: cardWidth }} aria-label="Outline">
            <div className="card-head">
              <span className="h">Outline</span>
              <button type="button" className="icon-btn card-toggle" aria-expanded aria-label="Collapse the outline" title="Collapse" onClick={() => showTree(false)}>
                <ChevronUpIcon />
              </button>
            </div>
            <p className="mc-calls-note">The calls of the main procedures so far, each with the part of the formula that it receives. A call goes to the step where it begins.</p>
            <CallTree run={run} at={i} row={row.id} onGo={goTo} />
          </aside>
        )}
      </div>
      <div className={`mc-right${inRoom ? '' : ' short'}${codeShown ? '' : ' closed'}`} style={{ '--bar': `${barHeight}px` } as React.CSSProperties}>
        {codeShown && (
          <aside className="float-card mc-code all" style={{ width: rightWidth }} aria-label="Pseudocode">
            <div className="card-head">
              <span className="h">Pseudocode</span>
              <button type="button" className="icon-btn card-toggle" aria-expanded aria-label="Collapse the pseudocode" title="Collapse" onClick={() => showCode(false)}>
                <ChevronUpIcon />
              </button>
            </div>
            <div className="mc-scroll">
              {PROCS.map(name => {
                const proc = PSEUDOCODE[name];
                const running = name === step.proc;
                return (
                  <div className="mc-proc-all" key={name}>
                    <div ref={running && step.line === '' ? lineEl : undefined} className={running && step.line === '' ? 'code-head on' : 'code-head'} aria-current={running && step.line === '' ? 'step' : undefined}>
                      Procedure <Rich text={proc.head} />
                    </div>
                    {proc.lines.map(l => {
                      const on = running && l.key === step.line;
                      return (
                        <div key={l.key} ref={on ? lineEl : undefined} className={on ? 'code-line on' : 'code-line'} style={{ paddingLeft: 10 + l.indent * 18 }} aria-current={on ? 'step' : undefined}>
                          <Rich text={l.text} />
                        </div>
                      );
                    })}
                  </div>
                );
              })}
              <p className="doc-note">The model is the first argument of every procedure and is left out. The root is <Tex src="r" />.</p>
            </div>
          </aside>
        )}
        {figShown && (
          <aside className="float-card mc-fig" style={{ width: rightWidth }} aria-label={row.proc === 'probAtLeastOneTarget' ? 'Chains of the targets' : 'Trees of the pairs'}>
            <div className="card-head">
              <span className="h">{row.proc === 'probAtLeastOneTarget' ? 'Chains of the targets' : 'Trees of the pairs'}</span>
            </div>
            <div className="mc-scroll">
              {several && (
                <div className="ct-nodes" role="group" aria-label="The node that is shown">
                  <span>at</span>
                  {step.views.map((v, j) => (
                    <button key={v.x} type="button" className={j === k ? 'on' : ''} aria-pressed={j === k} onClick={() => setPicks(p => new Map(p).set(row.id, j))}>
                      <Tex src={nodeTex(doc, v.x)} />
                    </button>
                  ))}
                </div>
              )}
              {view.figure ? (
                <Figure key={here} doc={doc} figure={view.figure} hot={hotK} onHot={j => setHot(j === null ? null : { at: here, k: j })} />
              ) : (
                <p className="mc-calls-note">{row.proc === 'probAtLeastOneTarget' ? 'There is no target at this node.' : 'There is no pair at this node.'}</p>
              )}
            </div>
          </aside>
        )}
      </div>
      <div className="mc-what">
        <span className="phi-tex">
          <Tex src={`\\varphi \\;=\\; ${formTex(formula, 0, sub)}`} />
        </span>
        <span className="mc-verdict" role="status">
          {done ? (
            <>
              <span className={run.holds ? 'chip' : 'chip fails'}>{run.holds ? 'holds' : 'fails'}</span>
              <Tex src={`\\mathfrak{M},${xTex}${run.holds ? '\\models' : '\\not\\models'}\\varphi`} />
            </>
          ) : (
            <Tex src={`\\mathfrak{M},${xTex}\\models\\varphi\\ ?`} />
          )}
        </span>
      </div>
      <p ref={sayEl} id="mc-say" className={sayShown ? 'mc-say mc-pop' : 'mc-say mc-pop off'} style={sayShown ? sayStyle : undefined} key={here} aria-live="polite">
        <Rich text={view.say} wrap />
      </p>
      <div ref={barEl} className="mc-bar compact" style={barStyle}>
        <div className="mc-foot">
          <div className="mc-steps">
            <button type="button" className="icon-btn" aria-label="Previous step" title="Previous step (←)" disabled={i === 0} onClick={() => goTo(i - 1)}>
              <ChevronLeftIcon />
            </button>
            <span className="mc-count">
              Step {i + 1} of {last + 1}
            </span>
            <button type="button" className="icon-btn" aria-label="Next step" title="Next step (→)" disabled={i === last} onClick={() => goTo(i + 1)}>
              <ChevronRightIcon />
            </button>
          </div>
          <Modes mode="calls" onMode={() => onLines(i)} />
          <button
            type="button"
            className={sayOpen ? 'icon-btn mc-info on' : 'icon-btn mc-info'}
            aria-label="What the step does"
            aria-pressed={sayOpen}
            aria-describedby="mc-say"
            onClick={() => setSayOpen(o => !o)}
            onMouseEnter={() => setSayPeek(true)}
            onMouseLeave={() => setSayPeek(false)}
            onFocus={() => setSayPeek(true)}
            onBlur={() => setSayPeek(false)}
          >
            <InfoIcon />
          </button>
        </div>
      </div>
    </>
  );
}
