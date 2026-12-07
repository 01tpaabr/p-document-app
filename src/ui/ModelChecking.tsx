import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Doc } from '../core/pdoc';
import type { Form } from '../core/formula';
import { PSEUDOCODE } from '../core/pseudocode';
import { type Chapter, type Move, type Part, type Trace, land, passedCalls, trace } from '../core/trace';
import { formTex, nodeTex } from '../core/tex';
import { Stage } from './Stage';
import type { Marks } from './Tree';
import { Tex } from './Tex';
import { ArrowLeftIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, CodeIcon, OutLeftIcon, OutlineIcon, OutRightIcon, OverLeftIcon, OverRightIcon } from './icons';

interface Props {
  doc: Doc;
  x: number;
  formula: Form;
  onBack: () => void;
}

const CODE = 480;
const OUTLINE = 360;
const ROOMY = 1400;

const TEX_MARK = /(?<!\\)\$/;

function cuts(tex: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let k = 0; k < tex.length; k++) {
    const ch = tex[k];
    if (ch === '\\') {
      k++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === ',' && depth === 0 && (tex.startsWith('\\,', k + 1) || tex.startsWith('\\ ', k + 1))) {
      out.push(tex.slice(from, k + 1));
      from = k + 3;
    }
  }
  out.push(tex.slice(from));
  return out;
}

function Rich({ text, wrap = false }: { text: string; wrap?: boolean }) {
  const parts = text.split(TEX_MARK);
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      const rest = i > 0 ? parts[i].replace(/^[.,:;)]+/, '') : parts[i];
      if (rest) nodes.push(rest);
      continue;
    }
    const after = /^[.,:;)]+/.exec(parts[i + 1] ?? '')?.[0] ?? '';
    const pieces = wrap ? cuts(parts[i]) : [parts[i]];
    pieces.forEach((piece, k) => {
      const last = k === pieces.length - 1;
      if (k > 0) nodes.push(' ');
      nodes.push(
        <span key={`${i}.${k}`} className="tex-piece">
          <Tex src={piece} />
          {last && after}
        </span>,
      );
    });
  }
  return <>{nodes}</>;
}

const loopText = (p: Part) => PSEUDOCODE[p.proc].lines.find(l => l.key === p.line)?.text.replace(/ do$/, '') ?? '';

function CallTree({ run, i, onGo }: { run: Trace; i: number; onGo: (step: number) => void }) {
  const [choice, setChoice] = useState<ReadonlyMap<number, boolean>>(new Map());
  const here = run.steps[i].part;
  const hereEl = useRef<HTMLLIElement>(null);
  const folded = (p: Part) => choice.get(p.id) ?? p.last < i;

  const rows: Part[] = [];
  const parents = new Set<number>();
  const hidden = new Set<number>();
  for (const p of run.parts) {
    if (p.first > i) break;
    if (p.parent >= 0) {
      parents.add(p.parent);
      if (hidden.has(p.parent) || folded(run.parts[p.parent])) {
        hidden.add(p.id);
        continue;
      }
    }
    rows.push(p);
  }
  let shown = here;
  while (hidden.has(shown)) shown = run.parts[shown].parent;

  useEffect(() => {
    hereEl.current?.scrollIntoView({ block: 'nearest', inline: 'start' });
  }, [i, shown]);

  return (
    <ol className="mc-calls" aria-label="Calls so far">
      {rows.map(p => {
        const isFolded = folded(p);
        const running = p.first <= i && i <= p.last;
        const name = p.kind === 'call' ? 'call' : 'loop';
        return (
          <li key={p.id} ref={p.id === shown ? hereEl : undefined} className={`${p.kind}${p.id === shown ? ' on' : running ? ' path' : ''}`} style={{ '--depth': Math.min(p.depth - 1, 12) } as React.CSSProperties} aria-current={p.id === shown ? 'step' : undefined}>
            {parents.has(p.id) ? (
              <button
                type="button"
                className="call-fold"
                aria-expanded={!isFolded}
                aria-label={isFolded ? `Show what is inside the ${name}` : `Hide what is inside the ${name}`}
                title={isFolded ? 'Show what is inside' : 'Hide what is inside'}
                onClick={() => setChoice(c => new Map(c).set(p.id, !isFolded))}
              >
                {isFolded ? <ChevronRightIcon /> : <ChevronDownIcon />}
              </button>
            ) : (
              <span className="call-fold" />
            )}
            <button type="button" className="call-name" title={p.kind === 'call' ? 'Go to the step where it returns' : 'Go to the last step of the loop'} onClick={() => onGo(p.last)}>
              {p.kind === 'call' ? (
                <Tex src={p.brief} />
              ) : (
                <>
                  <Rich text={loopText(p)} />
                  <span className="call-turns">{p.turns === 1 ? '1 turn' : `${p.turns} turns`}</span>
                </>
              )}
            </button>
            {p.result !== null && i >= p.last && (
              <span className="call-result">
                <Tex src={`\\to\\ ${p.result}`} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Outline({ run, doc, i, onGo }: { run: Trace; doc: Doc; i: number; onGo: (step: number) => void }) {
  const now = run.steps[i].chapter;
  const hereEl = useRef<HTMLLIElement>(null);
  const calls = useMemo(() => {
    const map = new Map<number, Chapter[]>();
    for (const c of run.chapters) map.set(c.call, [...(map.get(c.call) ?? []), c]);
    return [...map.values()];
  }, [run]);
  const around = new Set<number>();
  for (let c = now; c >= 0; c = run.chapters[c].parent) around.add(c);

  useEffect(() => {
    hereEl.current?.scrollIntoView({ block: 'nearest' });
  }, [now]);

  const checks = (parent: number) => {
    const list = calls.filter(cs => cs[0].parent === parent);
    if (list.length === 0) return null;
    return (
      <ol className="ol-checks">
        {list.map(cs => {
          const part = run.parts[cs[0].call];
          const open = cs.some(c => around.has(c.id));
          return (
            <li key={part.id} className={open ? 'open' : part.first > i ? 'later' : ''}>
              <button type="button" className="ol-row ol-check" title="Go to its first step" onClick={() => onGo(part.first)}>
                <span className="ol-what">
                  <Tex src={formTex(part.form!)} /> at <Tex src={nodeTex(doc, part.x)} />
                </span>
                {part.result !== null && i >= part.last && (
                  <span className="call-result">
                    <Tex src={`\\to\\ ${part.result}`} />
                  </span>
                )}
                <span className="ol-at">step {part.first + 1}</span>
              </button>
              {open && (
                <ol className="ol-stages">
                  {cs.map(c => (
                    <li key={c.id} ref={c.id === now ? hereEl : undefined} className={c.id === now ? 'on' : around.has(c.id) ? 'path' : c.first < 0 || c.first > i ? 'later' : ''} aria-current={c.id === now ? 'step' : undefined}>
                      <button type="button" className="ol-row" disabled={c.first < 0} title="Go to its first step" onClick={() => onGo(c.first)}>
                        <span className="ol-n">{c.n}</span>
                        <span className="ol-title">{c.title}</span>
                        {c.first >= 0 && <span className="ol-at">step {c.first + 1}</span>}
                      </button>
                      {c.id === now && (
                        <p className="ol-about">
                          <Rich text={c.about} wrap />
                        </p>
                      )}
                      {around.has(c.id) && checks(c.id)}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    );
  };
  return checks(-1);
}

export function ModelChecking({ doc, x, formula, onBack }: Props) {
  const run = useMemo(() => trace(doc, x, formula), [doc, x, formula]);
  const last = run.steps.length - 1;
  const [at, setAt] = useState(0);
  const i = Math.min(at, last);
  const step = run.steps[i];
  const [passed, setPassed] = useState<{ from: number; to: number } | null>(null);
  const [codeOpen, setCodeOpen] = useState(true);
  const [outlineOpen, setOutlineOpen] = useState(() => window.innerWidth >= ROOMY);
  const [width, setWidth] = useState(() => window.innerWidth);
  const wide = width >= 900;
  const roomy = width >= ROOMY;
  const hasOutline = run.chapters.length > 0;
  const lineEl = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const read = () => setWidth(window.innerWidth);
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  const showCode = (open: boolean) => {
    setCodeOpen(open);
    if (open && !wide) setOutlineOpen(false);
  };
  const showOutline = (open: boolean) => {
    setOutlineOpen(open);
    if (open && !wide) setCodeOpen(false);
  };
  const codeShown = codeOpen && (wide || !(outlineOpen && hasOutline));
  const outlineShown = outlineOpen && hasOutline;

  const goTo = useCallback(
    (to: number) => {
      setAt(to);
      setPassed(to - i > 1 ? { from: i, to } : null);
    },
    [i],
  );
  const go = useCallback((dir: 1 | -1, move: Move) => goTo(land(run, i, dir, move)), [run, i, goTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === 'ArrowRight') go(1, e.shiftKey ? 'out' : 'step');
      else if (e.key === 'ArrowLeft') go(-1, e.shiftKey ? 'out' : 'step');
      else if (e.key === 'ArrowDown') go(1, 'over');
      else if (e.key === 'ArrowUp') go(-1, 'over');
      else if (e.key === 'Home') goTo(0);
      else if (e.key === 'End') goTo(last);
      else if (e.key === 'Escape') onBack();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, goTo, last, onBack]);

  useEffect(() => {
    lineEl.current?.scrollIntoView({ block: 'nearest' });
  }, [i, codeShown]);

  const frame = step.stack[step.stack.length - 1];
  const proc = PSEUDOCODE[frame.proc];
  const marks: Marks = useMemo(
    () => [{ color: 'var(--accent)', reach: new Set(step.reach), a: new Set(step.a), b: new Set(step.b), attr: null, from: -1 }],
    [step],
  );
  const values = useMemo(() => new Map(step.values), [step]);
  const clear = useMemo(
    () => ({
      left: codeShown && wide ? 64 + CODE + 8 : 60,
      right: outlineShown && wide ? 16 + OUTLINE + 8 : 16,
      top: (codeShown || outlineShown) && !wide ? Math.round(window.innerHeight * 0.44) + 22 : 56,
      bottom: wide ? 150 : 220,
    }),
    [codeShown, outlineShown, wide],
  );
  const stage = step.chapter >= 0 ? run.chapters[step.chapter] : null;
  const stageCount = stage ? run.chapters.filter(c => c.call === stage.call).length : 0;
  const done = i === last && !run.stopped;
  const calls = useMemo(() => (passed ? passedCalls(run, passed.from, passed.to) : []), [run, passed]);
  const skipped = passed ? passed.to - passed.from - 1 : 0;
  const xTex = nodeTex(doc, x);

  return (
    <>
      <Stage
        doc={doc}
        panelWidth={codeShown && wide ? 64 + CODE : 0}
        rightWidth={outlineShown && roomy ? 16 + OUTLINE : 0}
        bottomInset={130}
        selId={null}
        marks={marks}
        evalId={step.at}
        focus={step.focus}
        clear={clear}
        values={values}
      />
      <button type="button" className="icon-btn back" aria-label="Back to the p-document" title="Back" onClick={onBack}>
        <ArrowLeftIcon />
      </button>
      {!codeShown && (
        <button type="button" className="icon-btn mc-open-code" aria-label="Show the pseudocode" aria-expanded={false} title="Pseudocode" onClick={() => showCode(true)}>
          <CodeIcon />
        </button>
      )}
      {hasOutline && !outlineShown && (
        <button type="button" className="icon-btn mc-open-outline" aria-label="Show the outline" aria-expanded={false} title="Outline" onClick={() => showOutline(true)}>
          <OutlineIcon />
        </button>
      )}
      {outlineShown && (
        <aside className="float-card mc-outline" style={{ width: OUTLINE }} aria-label="Outline">
          <div className="card-head">
            <span className="h">Outline</span>
            <button type="button" className="icon-btn card-toggle" aria-expanded aria-label="Collapse the outline" title="Collapse" onClick={() => showOutline(false)}>
              <ChevronUpIcon />
            </button>
          </div>
          <p className="mc-calls-note">The thresholds and the data tests of the run, with the stages of each. A row goes to the step where it begins.</p>
          <div className="mc-scroll">
            <Outline run={run} doc={doc} i={i} onGo={goTo} />
          </div>
        </aside>
      )}
      {codeShown && (
        <aside className="float-card mc-code" style={{ width: CODE }} aria-label="Pseudocode">
          <div className="card-head">
            <span className="h">Pseudocode</span>
            <button type="button" className="icon-btn card-toggle" aria-expanded aria-label="Collapse the pseudocode" title="Collapse" onClick={() => showCode(false)}>
              <ChevronUpIcon />
            </button>
          </div>
          <p className="mc-calls-note">The calls so far. A row goes to the step where its call returns.</p>
          <CallTree run={run} i={i} onGo={goTo} />
          <div className="mc-scroll">
            <div className="mc-proc" key={frame.proc}>
              <div className="code-head">
                Procedure <Rich text={proc.head} />
              </div>
              {proc.lines.map(l => (
                <div key={l.key} ref={l.key === frame.line ? lineEl : undefined} className={l.key === frame.line ? 'code-line on' : 'code-line'} style={{ paddingLeft: 10 + l.indent * 18 }} aria-current={l.key === frame.line ? 'step' : undefined}>
                  <Rich text={l.text} />
                </div>
              ))}
            </div>
            <p className="doc-note">The model is the first argument of every procedure and is left out. The root is <Tex src="r" />.</p>
          </div>
        </aside>
      )}
      <div className="mc-what">
        <span className="phi-tex">
          <Tex src={`\\varphi \\;=\\; ${formTex(formula)}`} />
        </span>
        <span className="mc-verdict" role="status">
          {done && run.holds !== null ? (
            <>
              <span className={run.holds ? 'chip' : 'chip fails'}>{run.holds ? 'holds' : 'fails'}</span>
              <Tex src={`\\mathfrak{M},${xTex}${run.holds ? '\\models' : '\\not\\models'}\\varphi`} />
            </>
          ) : (
            <Tex src={`\\mathfrak{M},${xTex}\\models\\varphi\\ ?`} />
          )}
        </span>
      </div>
      <div className="mc-bar">
        {stage && !outlineShown && (
          <button type="button" className="mc-stage" title="Show the outline" onClick={() => showOutline(true)}>
            {stage.title}
            <span>
              {stage.n} of {stageCount}
            </span>
          </button>
        )}
        <p className="mc-say" key={i} aria-live="polite">
          <Rich text={step.say} wrap />
          {i === last && run.stopped && ' The run has more steps than this view shows and stops here.'}
        </p>
        <div className="mc-steps">
          <button type="button" className="icon-btn" aria-label="Back out of the call or the loop" title="Back out of the call or the loop (Shift ←)" disabled={i === 0} onClick={() => go(-1, 'out')}>
            <OutLeftIcon />
          </button>
          <button type="button" className="icon-btn" aria-label="Back past the calls" title="Back past the calls (↑)" disabled={i === 0} onClick={() => go(-1, 'over')}>
            <OverLeftIcon />
          </button>
          <button type="button" className="icon-btn" aria-label="Previous step" title="Previous step (←)" disabled={i === 0} onClick={() => go(-1, 'step')}>
            <ChevronLeftIcon />
          </button>
          <span className="mc-count">
            Step {i + 1} of {last + 1}
          </span>
          <button type="button" className="icon-btn" aria-label="Next step" title="Next step (→)" disabled={i === last} onClick={() => go(1, 'step')}>
            <ChevronRightIcon />
          </button>
          <button type="button" className="icon-btn" aria-label="Past the calls of this step" title="Past the calls of this step (↓)" disabled={i === last} onClick={() => go(1, 'over')}>
            <OverRightIcon />
          </button>
          <button type="button" className="icon-btn" aria-label="Out of the call or the loop" title="Out of the call or the loop (Shift →)" disabled={i === last} onClick={() => go(1, 'out')}>
            <OutRightIcon />
          </button>
        </div>
        {skipped > 0 ? (
          <p className="mc-keys mc-passed" role="status">
            {skipped === 1 ? '1 step was' : `${skipped} steps were`} not shown
            {calls.length === 1 && calls[0].result !== null ? (
              <>
                : <Tex src={calls[0].label} /> returned <Tex src={calls[0].result} />.
              </>
            ) : calls.length > 1 ? (
              `, with ${calls.length} calls. What they returned is in the list of the calls.`
            ) : (
              '.'
            )}
          </p>
        ) : (
          <>
            <p className="mc-keys for-keys">← → one step. ↑ ↓ past the calls of the step. Shift ← → out of the call or the loop.</p>
            <p className="mc-keys for-touch">
              <ChevronRightIcon /> one step <OverRightIcon /> past the calls of the step <OutRightIcon /> out of the call or the loop
            </p>
          </>
        )}
      </div>
    </>
  );
}
