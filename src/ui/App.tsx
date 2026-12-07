import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { type Kind, type TNode, indexTree, leaf, updateAt, validate } from '../core/pdoc';
import { parseXml, serializeXml } from '../core/xml';
import { ONE, ZERO, add, cmp, fmt, parseQ, sub } from '../core/rational';
import { EXAMPLES } from '../core/examples';
import { SUGGESTED, nextSuggested } from '../core/suggested';
import { parseFormula } from '../core/formula';
import { Checker } from '../core/mc';
import { explain } from '../core/explain';
import { nodeTex } from '../core/tex';
import { Stage } from './Stage';
import { type Marks, NO_MARKS, reachColor } from './Tree';
import { ReachList } from './ReachList';
import { Evaluator } from './Evaluator';
import { XmlEditor, selectAllIn } from './XmlEditor';
import { FormulaEditor } from './FormulaEditor';
import { NodeEditor } from './NodeEditor';
import { ArrowLeftIcon, DocumentIcon, DocumentsIcon, StepsIcon } from './icons';
import { ModelChecking } from './ModelChecking';
import { Swap } from './Swap';
import { Tex } from './Tex';
import { PossibleDocs } from './PossibleDocs';

const PANEL = 460;
const FIRST_WAIT = 4000;
const WAIT = 11500;

function read(xml: string): TNode {
  const r = parseXml(xml);
  if (!r.ok) throw new Error(r.message);
  return r.tree;
}

export default function App() {
  const [xml, setXml] = useState(EXAMPLES[0].xml);
  const [tree, setTree] = useState(() => read(EXAMPLES[0].xml));
  const [open, setOpen] = useState(false);
  const [selPath, setSelPath] = useState<string | null>(null);
  const [formula, setFormulaText] = useState<string | null>(null);
  const [evalPath, setEvalPath] = useState('');
  const [auto, setAuto] = useState(true);
  const [pick, setPick] = useState<{ i: number; n: number } | null>(null);
  const seen = useRef<number[]>([]);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const setFormula = (s: string) => {
    if (s === formula) return;
    if (formula === null && s === EXAMPLES[0].formula) return setFormulaText(s);
    setAuto(false);
    setPick(null);
    setFormulaText(s);
  };
  const [view, setView] = useState<'pdoc' | 'docs' | 'mc'>('pdoc');
  const [returned, setReturned] = useState(false);
  const back = useCallback(() => {
    setReturned(true);
    setView('pdoc');
  }, []);
  const rightCards = useRef<HTMLDivElement>(null);
  const nodeCard = useRef<HTMLElement>(null);
  const [room, setRoom] = useState({ top: 0, bottom: 0, narrow: false });
  const panel = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  const show = () => {
    setOpen(true);
    requestAnimationFrame(() => panel.current?.querySelector('textarea')?.focus({ preventScroll: true }));
  };
  const hide = () => {
    setOpen(false);
    opener.current?.focus({ preventScroll: true });
  };

  const parsed = useMemo(() => parseXml(xml), [xml]);
  const doc = useMemo(() => indexTree(tree), [tree]);
  const problems = useMemo(() => validate(doc), [doc]);
  const selId = selPath === null ? null : doc.byPath.get(selPath) ?? null;

  const parsedFormula = useMemo(() => (formula !== null && formula.trim() !== '' ? parseFormula(formula) : null), [formula]);
  const evalAt = doc.byPath.get(evalPath);
  const evalId = evalAt !== undefined && doc.nodes[evalAt].kind === 'ord' ? evalAt : 0;
  const explanation = useMemo(
    () => (parsedFormula?.ok && problems.length === 0 ? explain(new Checker(doc), evalId, parsedFormula.form) : null),
    [parsedFormula, problems, doc, evalId],
  );
  const missing = explanation ? null : parsedFormula === null ? 'formula' : !parsedFormula.ok ? 'unread' : 'document';
  const marks: Marks = useMemo(
    () => explanation
      ? explanation.reaches.map(({ r, at, direct }, i) => ({
          color: reachColor(i),
          reach: r.reach,
          a: new Set(r.targetsA),
          b: new Set(r.targetsB),
          attr: r.dia.t === 'dia' ? null : r.dia.e,
          from: direct ? -1 : at,
        }))
      : NO_MARKS,
    [explanation],
  );
  const sayAt = explanation?.reaches.some(h => !h.direct) ?? false;

  const changeXml = (s: string) => {
    setAuto(false);
    setXml(s);
    const r = parseXml(s);
    if (r.ok) setTree(r.tree);
  };
  const applyTree = (t: TNode) => {
    setAuto(false);
    setTree(t);
    setXml(serializeXml(t));
  };

  const edit = (f: (t: TNode) => TNode) => {
    if (selPath === null) return;
    const t = updateAt(tree, selPath, f);
    if (t) applyTree(t);
  };
  const addChild = (kind: Kind) => {
    if (selId === null || selPath === null) return;
    const parent = doc.nodes[selId];
    const labels = new Set(doc.nodes.map(n => n.label));
    let k = doc.nodes.filter(n => n.kind === 'ord').length + 1;
    while (labels.has(`n${k}`)) k++;
    let prob: string | null = null;
    if (parent.kind === 'ind') prob = '0.5';
    if (parent.kind === 'mux') {
      const used = parent.children.reduce((s, c) => add(s, doc.nodes[c].prob ?? ZERO), ZERO);
      const free = cmp(used, ONE) < 0 ? sub(ONE, used) : ZERO;
      prob = cmp(free, parseQ('0.5')!) >= 0 ? '0.5' : fmt(free).text;
    }
    const child: TNode = kind === 'ord'
      ? leaf(`n${k}`, prob)
      : { kind, label: '', prob, props: [], data: [], children: [leaf(`n${k}`, '0.5')] };
    const t = updateAt(tree, selPath, p => ({ ...p, children: [...p.children, child] }));
    if (t) applyTree(t);
  };
  const remove = () => {
    if (selPath === null || selPath === '') return;
    const t = updateAt(tree, selPath, () => null);
    if (!t) return;
    setSelPath(null);
    applyTree(t);
  };

  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!auto) return;
    const down = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest('.stage')) setHeld(true);
    };
    const up = () => setHeld(false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', up);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('blur', up);
      setHeld(false);
    };
  }, [auto]);

  const waiting = auto && view === 'pdoc' && !formulaOpen && !open && selPath === null && !held;
  const left = useRef(FIRST_WAIT);
  useEffect(() => {
    if (!waiting) return;
    const began = performance.now();
    let done = false;
    const t = window.setTimeout(() => {
      done = true;
      left.current = WAIT;
      const next = nextSuggested(seen.current, SUGGESTED.length);
      seen.current = next.seen;
      setPick(p => ({ i: next.pick, n: (p?.n ?? 0) + 1 }));
      setFormulaText(SUGGESTED[next.pick].formula);
    }, Math.max(300, left.current));
    return () => {
      window.clearTimeout(t);
      if (!done) left.current -= performance.now() - began;
    };
  }, [waiting, pick]);
  const says = pick ? SUGGESTED[pick.i].says.split('{x}') : null;

  const hasNode = selId !== null;
  useLayoutEffect(() => {
    if (view !== 'pdoc') return;
    const read = () => {
      const narrow = window.innerWidth <= 720;
      const cards = rightCards.current;
      const node = nodeCard.current;
      const top = narrow && cards?.querySelector('.float-card') ? Math.round(cards.getBoundingClientRect().bottom) : 0;
      const bottom = narrow && node ? Math.round(window.innerHeight - node.getBoundingClientRect().top) : 0;
      setRoom(r => (r.top === top && r.bottom === bottom && r.narrow === narrow ? r : { top, bottom, narrow }));
    };
    read();
    const ro = new ResizeObserver(read);
    if (rightCards.current) ro.observe(rightCards.current);
    if (nodeCard.current) ro.observe(nodeCard.current);
    window.addEventListener('resize', read);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', read);
    };
  }, [view, hasNode]);

  return (
    <div className={returned ? 'app returned' : 'app'} style={{ '--panel': `${PANEL}px` } as React.CSSProperties}>
      {view === 'mc' && explanation && parsedFormula?.ok ? <ModelChecking doc={doc} x={evalId} formula={parsedFormula.form} onBack={back} /> : view === 'docs' ? <PossibleDocs doc={doc} explanation={explanation} onBack={back} /> : <>
      <Stage
        doc={doc}
        panelWidth={open ? PANEL : 0}
        topInset={room.top}
        bottomInset={room.bottom}
        minFit={room.top > 0 || room.bottom > 0 ? 2 : 0}
        selId={selId}
        marks={marks}
        evalId={explanation ? evalId : -1}
        onPick={id => setSelPath(id === null ? null : doc.nodes[id].path)}
        wave={auto && pick ? `${pick.n}` : undefined}
      />
      <button
        ref={opener}
        type="button"
        className="icon-btn open-xml"
        aria-label="Edit the XML"
        title="XML"
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        onClick={show}
      >
        <DocumentIcon />
      </button>
      <button
        type="button"
        className="icon-btn open-docs"
        aria-label="Possible documents"
        title={problems.length ? 'The p-document has to satisfy Definition 1 first' : 'Possible documents'}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        disabled={problems.length > 0}
        onClick={() => {
          setReturned(false);
          setView('docs');
        }}
      >
        <DocumentsIcon />
      </button>
      <button
        type="button"
        className="icon-btn open-mc"
        aria-label="Model checking, step by step"
        title={explanation ? 'Model checking, step by step' : problems.length ? 'The p-document has to satisfy Definition 1 first' : 'Write a formula first'}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        disabled={!explanation}
        onClick={() => {
          setReturned(false);
          setView('mc');
        }}
      >
        <StepsIcon />
      </button>
      <div className="pdoc-right" ref={rightCards}>
        <div className="formula-row">
          {says && pick && (
            <div className="formula-says">
              <Swap id={pick.n} className="block">
                <p>
                  {says.map((text, k) => (
                    <span key={k}>
                      {k > 0 && <Tex src={nodeTex(doc, evalId)} />}
                      {text}
                    </span>
                  ))}
                </p>
              </Swap>
              {auto && (
                <span
                  key={pick.n}
                  className="says-wait"
                  style={{ animationDuration: `${WAIT}ms`, animationPlayState: waiting ? 'running' : 'paused' }}
                />
              )}
            </div>
          )}
          <FormulaEditor src={formula ?? ''} onSrc={setFormula} example={formula === null ? EXAMPLES[0].formula : null} onOpen={setFormulaOpen} />
        </div>
        <Evaluator
          doc={doc}
          missing={missing}
          explanation={explanation}
          onNode={id => setEvalPath(doc.nodes[id].path)}
          covered={room.narrow && selId !== null}
          onUncover={() => setSelPath(null)}
        />
      </div>
      <aside
        ref={panel}
        className={open ? 'panel open' : 'panel'}
        style={{ width: PANEL }}
        aria-label="XML"
        inert={!open}
        tabIndex={-1}
        onKeyDown={e => {
          if (e.key === 'Escape') hide();
          else selectAllIn(e, e.currentTarget.querySelector('textarea'));
        }}
      >
        <button type="button" className="icon-btn panel-close" aria-label="Close the XML" title="Close" onClick={hide}>
          <ArrowLeftIcon />
        </button>
        <div className="panel-body">
          <XmlEditor xml={xml} hits={[]} error={parsed.ok ? null : parsed} onChange={changeXml} />
          {problems.length > 0 && (
            <div className="note" role="alert">
              {problems.map((p, i) => <div key={i}>{p}</div>)}
            </div>
          )}
        </div>
      </aside>
      {selId !== null && (
        <aside
          ref={nodeCard}
          className={open ? 'node-card by-panel' : 'node-card'}
          aria-label="Node"
          onKeyDown={e => {
            if (e.key === 'Escape') setSelPath(null);
          }}
        >
          <NodeEditor doc={doc} id={selId} onEdit={edit} onAdd={addChild} onDelete={remove} />
          {explanation && (
            <div className="node-reach">
              <span className="h">Reach</span>
              {explanation.reaches.length === 0 ? (
                <p className="doc-note first">The formula has no threshold at the node of the evaluation, so there is no reach.</p>
              ) : (
                <ReachList
                  items={explanation.reaches.map(({ r, at }, i) => ({
                    color: reachColor(i),
                    dia: r.dia,
                    at: sayAt ? nodeTex(doc, at) : null,
                    a: r.targetsA.includes(selId),
                    b: r.targetsB.includes(selId),
                    way: r.reach.has(selId),
                  }))}
                />
              )}
            </div>
          )}
          {problems.length > 0 && !open && (
            <div className="note" role="alert">
              {problems.map((p, i) => <div key={i}>{p}</div>)}
            </div>
          )}
        </aside>
      )}
      </>}
    </div>
  );
}
