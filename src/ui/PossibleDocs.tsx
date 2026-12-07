import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type Doc, indexTree } from '../core/pdoc';
import { type PossibleDoc, PxSpace } from '../core/pxspace';
import { candidates, plainName, readChoice, setText } from '../core/fixed';
import { serializeXml } from '../core/xml';
import { type Q, ONE, ZERO, add, eq, fmt } from '../core/rational';
import { formTex, fullNodeTex, nodeTex, setTex } from '../core/tex';
import { ReachList } from './ReachList';
import { type Explanation, type Reach, inDocument } from '../core/explain';
import { type Marks, reachColor } from './Tree';
import { Stage } from './Stage';
import { Tex } from './Tex';
import { XmlCode, selectAllIn } from './XmlEditor';
import { ArrowLeftIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, CloseIcon, DocumentIcon, PlusIcon } from './icons';

const BLOCK = 10n;
const AHEAD = 4n;
const STORED = 25;
const FEW = 3;
const FEW_FACTORS = 5;
const COUNTED = 4096n;

interface Page {
  d: PossibleDoc;
  doc: Doc;
  ids: number[];
  xml: string;
}

class Pages {
  private stored = new Map<bigint, Page>();

  constructor(readonly space: PxSpace) {}

  get size() {
    return this.stored.size;
  }

  get(k: bigint): Page {
    this.block(k / BLOCK);
    if (k % BLOCK >= AHEAD) this.block(k / BLOCK + 1n);
    if (this.stored.size > STORED) {
      const far = (i: bigint) => (i > k ? i - k : k - i);
      const keys = [...this.stored.keys()].sort((a, b) => (far(a) < far(b) ? -1 : far(a) > far(b) ? 1 : 0));
      for (const i of keys.slice(STORED)) this.stored.delete(i);
    }
    return this.stored.get(k)!;
  }

  private block(b: bigint) {
    const { space } = this;
    for (let i = b * BLOCK; i < (b + 1n) * BLOCK && i < space.count; i++) {
      if (this.stored.has(i)) continue;
      const d = space.at(i);
      const { tree, ids } = space.tree(d);
      const doc = indexTree(tree);
      doc.nodes.forEach((n, j) => (n.num = space.doc.nodes[ids[j]].num));
      this.stored.set(i, { d, doc, ids, xml: serializeXml(tree) });
    }
  }
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

function big(n: bigint): string {
  const s = n.toString();
  if (s.length <= 15) return s.replace(/\B(?=(\d{3})+$)/g, ' ');
  const exp = [...String(s.length - 1)].map(c => SUP[Number(c)]).join('');
  return `${s[0]}.${s.slice(1, 3)} × 10${exp}`;
}

const qTex = (q: Q) => {
  const f = fmt(q);
  return f.exact ? f.text : `\\tfrac{${q.n}}{${q.d}}`;
};

const PR = '\\Pr(\\tilde{\\mathcal{P}}=d)';

function valueTex(d: PossibleDoc): string {
  const f = fmt(d.prob);
  return `${PR}${f.exact ? '=' : '\\approx '}${f.text}`;
}

const factorsOf = (d: PossibleDoc): Q[] =>
  [...d.choices.entries()].sort(([a], [b]) => a - b).flatMap(([, c]) => (c.factor && !eq(c.factor, ONE) ? [c.factor] : []));

function probTex(d: PossibleDoc, n: number): string {
  const factors = factorsOf(d);
  const f = fmt(d.prob);
  const value = f.exact ? f.text : `\\tfrac{${d.prob.n}}{${d.prob.d}}\\approx ${f.text}`;
  if (factors.length < 2 || n < 1) return `${PR}=${value}`;
  const dots = n < factors.length ? '\\cdots ' : '';
  return `${PR}=${factors.slice(0, n).map(qTex).join('\\cdot ')}${dots}=${value}`;
}

const PG_FONT = 14;
const ZOOM_ROOM = 237;

function slots(k: bigint, count: bigint, size: number): (bigint | null)[] {
  const range = (from: bigint, n: number) => Array.from({ length: n }, (_, i) => from + BigInt(i));
  const S = BigInt(size);
  if (count <= S) return range(0n, Number(count));
  if (k <= S - 4n) return [...range(0n, size - 2), null, count - 1n];
  if (k >= count - S + 3n) return [0n, null, ...range(count - S + 2n, size - 2)];
  const inner = size - 4;
  return [0n, null, ...range(k - BigInt(Math.floor((inner - 1) / 2)), inner), null, count - 1n];
}

interface FilterRow {
  node: number;
  text: string;
}

function applyRows(doc: Doc, rows: FilterRow[]) {
  const fixed = new Map<number, number[]>();
  const state = rows.map(r => {
    const kept = readChoice(doc, r.node, r.text);
    if (kept === 'any') return 'any' as const;
    if (kept === null) return 'unread' as const;
    if (new PxSpace(doc, new Map(fixed).set(r.node, kept)).count === 0n) return 'empty' as const;
    fixed.set(r.node, kept);
    return 'fixed' as const;
  });
  const options = rows.map(r => {
    const others = [...fixed].filter(([u]) => u !== r.node);
    return candidates(doc, r.node)
      .filter(kept => new PxSpace(doc, new Map(others).set(r.node, kept)).count > 0n)
      .map(kept => setText(doc, kept));
  });
  return { fixed, state, options };
}

interface Props {
  doc: Doc;
  explanation: Explanation | null;
  onBack: () => void;
}

const NO_REACHES: Reach[] = [];

export function PossibleDocs({ doc, explanation, onBack }: Props) {
  const dsts = useMemo(() => doc.nodes.filter(n => n.kind !== 'ord'), [doc]);
  const [filters, setFilters] = useState<FilterRow[]>(() => (dsts.length ? [{ node: dsts[0].id, text: '' }] : []));
  const applied = useMemo(() => applyRows(doc, filters), [doc, filters]);
  const pages = useMemo(() => new Pages(new PxSpace(doc, applied.fixed)), [doc, applied]);
  const total = useMemo(() => new PxSpace(doc).count, [doc]);
  const { count } = pages.space;
  const [index, setIndex] = useState(0n);
  const changeFilters = (next: FilterRow[]) => {
    setFilters(next);
    setIndex(0n);
  };
  const unused = dsts.filter(n => !filters.some(r => r.node === n.id));
  const [all, setAll] = useState(false);
  const k = index < count ? index : 0n;
  const page = pages.get(k);
  const go = (i: bigint) => setIndex(i < 0n ? 0n : i >= count ? count - 1n : i);
  const step = (by: bigint) => setIndex(i => (i + by < 0n || i + by >= count ? i : i + by));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key === 'ArrowRight') setIndex(i => (i + 1n < count ? i + 1n : i));
      else if (e.key === 'ArrowLeft') setIndex(i => (i > 0n ? i - 1n : i));
      else if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count, onBack]);

  const xmlCard = useRef<HTMLElement>(null);
  const infoCard = useRef<HTMLElement>(null);
  const filterCard = useRef<HTMLElement>(null);
  const formulaCard = useRef<HTMLElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [formulaOpen, setFormulaOpen] = useState(false);

  const [sel, setSel] = useState<number | null>(null);

  const reaches = explanation?.reaches ?? NO_REACHES;
  const dias = useMemo(() => reaches.map(h => h.r), [reaches]);
  const sayAt = reaches.some(h => !h.direct);
  const heres = useMemo(() => {
    const keep = new Set(page.d.keep);
    return dias.map(r => inDocument(r, keep));
  }, [dias, page]);
  const local = useMemo(() => new Map(page.ids.map((id, j) => [id, j])), [page]);
  const xHere = explanation ? local.get(explanation.x) ?? -1 : -1;
  const selHere = sel === null ? null : local.get(sel) ?? null;
  const marks: Marks = useMemo(
    () => dias.map((r, i) => {
      const here = heres[i];
      const inTree = (xs: number[]) => new Set(xs.map(x => local.get(x)).filter((j): j is number => j !== undefined));
      const reach = new Set<number>();
      for (const t of inTree(here.ends)) {
        for (let c = t; c >= 0 && !reach.has(c); c = page.doc.nodes[c].parent) reach.add(c);
      }
      const from = reaches[i].direct ? -1 : local.get(reaches[i].at) ?? -1;
      return { color: reachColor(i), reach, a: inTree(here.a), b: inTree(here.b), attr: r.dia.t === 'dia' ? null : r.dia.e, from };
    }),
    [dias, reaches, heres, local, page],
  );
  const tally = useMemo(() => {
    if (dias.length === 0 || count > COUNTED) return null;
    const out = dias.map(() => ({ inside: 0n, sum: ZERO }));
    for (let i = 0n; i < count; i++) {
      const d = pages.space.at(i);
      const keep = new Set(d.keep);
      dias.forEach((r, j) => {
        if (inDocument(r, keep).reached) {
          out[j].inside++;
          out[j].sum = add(out[j].sum, d.prob);
        }
      });
    }
    return out;
  }, [dias, pages, count]);
  const [xmlOpen, setXmlOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(true);
  const [room, setRoom] = useState({ left: 0, right: 0, top: 0, width: 1280 });
  const moving = useRef<Animation[]>([]);
  const readRoom = useRef(() => {});
  useLayoutEffect(() => {
    const a = xmlCard.current!;
    const b = infoCard.current!;
    const app = a.closest('.app') as HTMLElement;
    const read = () => {
      const all = app.getBoundingClientRect();
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const rc = filterCard.current?.getBoundingClientRect() ?? rb;
      const rd = formulaCard.current?.getBoundingClientRect() ?? rb;
      const next = {
        left: Math.round(ra.right - all.left),
        right: Math.round(all.right - Math.min(rb.left, rc.left, rd.left)),
        top: Math.round(Math.max(ra.bottom, rb.bottom, rc.bottom, rd.bottom) - all.top),
        width: Math.round(all.width),
      };
      setRoom(r => (r.left === next.left && r.right === next.right && r.top === next.top && r.width === next.width ? r : next));
    };
    read();
    readRoom.current = read;
    const ro = new ResizeObserver(() => {
      if (moving.current.length === 0) read();
    });
    ro.observe(a);
    ro.observe(b);
    if (filterCard.current) ro.observe(filterCard.current);
    if (formulaCard.current) ro.observe(formulaCard.current);
    ro.observe(app);
    return () => ro.disconnect();
  }, []);

  const heights = useRef<{ key: string; h: number[] }>({ key: '', h: [] });
  const notes = applied.state.filter(x => x === 'unread' || x === 'empty').length;
  useLayoutEffect(() => {
    const cards = [xmlCard.current, infoCard.current, filterCard.current, formulaCard.current].filter(c => c !== null);
    const key = `${xmlOpen} ${infoOpen} ${all} ${filterOpen} ${filters.length} ${notes} ${formulaOpen} ${!explanation} ${heres.map(h => h.reached).join()} ${xHere < 0} ${sel} ${selHere === null} ${!tally}`;
    const before = heights.current;
    if (before.key === key && moving.current.length > 0) return;
    const old = moving.current;
    moving.current = [];
    old.forEach(m => m.cancel());
    const h = cards.map(c => c.offsetHeight);
    heights.current = { key, h };
    readRoom.current();
    if (before.key === '' || before.key === key || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    cards.forEach((el, at) => {
      const from = before.h[at];
      const to = h[at];
      if (from === undefined || from === to || !el.classList.contains('float-card')) return;
      if (el.scrollHeight <= to + 1) el.style.overflow = 'hidden';
      const m = el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 240, easing: 'cubic-bezier(.2, .7, .2, 1)' });
      moving.current.push(m);
      const done = () => {
        el.style.overflow = '';
        moving.current = moving.current.filter(x => x !== m);
      };
      m.onfinish = done;
      m.oncancel = done;
    });
  });

  const probLine = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ key: '', n: 0 });
  const fitKey = `${page.d.keep.join('.')} ${all} ${room.width}`;
  const wanted = all ? factorsOf(page.d).length : Math.min(FEW_FACTORS, factorsOf(page.d).length);
  const written = fit.key === fitKey ? Math.min(fit.n, wanted) : wanted;
  useLayoutEffect(() => {
    const el = probLine.current;
    if (el && written > 0 && el.scrollWidth > el.clientWidth) setFit({ key: fitKey, n: written - 1 });
  });

  const more = dsts.length > FEW || factorsOf(page.d).length > FEW_FACTORS;
  const rows = all ? dsts : dsts.slice(0, FEW);
  const deleted = rows.some(n => !page.d.choices.has(n.id));
  const open = rows.some(n => page.d.choices.get(n.id)?.open);

  const slotWidth = `calc(${big(count).length} * 0.7em + 14px)`;
  const slotPx = Math.max(32, big(count).length * 0.7 * PG_FONT + 14) + 2;
  const free = room.width - (room.width >= 900 ? 2 * ZOOM_ROOM : 32) - 2 * 38;
  const most = room.width >= 720 ? 11 : room.width >= 480 ? 7 : 5;
  const size = [11, 9, 7, 5].find(n => n <= most && n * slotPx <= free) ?? 1;
  const shown = size === 1 && count > 1n ? [k] : slots(k, count, size);
  const hits = shown.map(i => {
    if (i === null) return [];
    const keep = new Set(pages.space.at(i).keep);
    return dias.map(r => inDocument(r, keep).reached);
  });
  const fixed = applied.fixed.size > 0;
  const phiTex = explanation ? `\\varphi \\;=\\; ${formTex(explanation.rows[0].f)}` : '\\varphi';
  const xTex = explanation ? nodeTex(doc, explanation.x) : '';
  const pagerRoom = room.width >= 900 ? 64 : 108;

  const refocus = useRef<string | null>(null);
  const shut = (card: HTMLElement | null, set: (open: boolean) => void) => {
    if (!card || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return set(false);
    if (card.dataset.closing) return;
    card.dataset.closing = 'true';
    card.style.overflow = 'hidden';
    const m = card.animate(
      [{ height: `${card.offsetHeight}px`, opacity: 1 }, { height: '36px', opacity: 0 }],
      { duration: 200, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' },
    );
    moving.current.push(m);
    let over = false;
    const done = () => {
      if (over) return;
      over = true;
      delete card.dataset.closing;
      card.style.overflow = '';
      flushSync(() => set(false));
    };
    m.onfinish = done;
    m.oncancel = done;
  };
  const closeOthers = (what: string) => {
    if (window.innerWidth > 720) return;
    if (what !== 'XML') setXmlOpen(false);
    if (what !== 'probability') setInfoOpen(false);
    if (what !== 'fixed choices') setFilterOpen(false);
    if (what !== 'formula') setFormulaOpen(false);
  };
  const toggle = (what: string, isOpen: boolean, set: (open: boolean) => void, card: React.RefObject<HTMLElement | null>, icon: React.ReactNode) => (
    <button
      type="button"
      className={isOpen ? 'icon-btn card-toggle' : what === 'XML' ? 'icon-btn' : what === 'formula' ? 'icon-btn phi-btn' : 'icon-btn pr-btn'}
      aria-expanded={isOpen}
      aria-label={isOpen ? `Collapse the ${what}` : `Show the ${what}`}
      title={isOpen ? 'Collapse' : what === 'XML' ? 'XML' : what === 'probability' ? 'Probability' : what === 'formula' ? 'Formula' : 'Fix choices'}
      ref={el => {
        if (el && refocus.current === what) {
          refocus.current = null;
          el.focus({ preventScroll: true });
        }
      }}
      onClick={() => {
        refocus.current = what;
        if (isOpen) shut(card.current, set);
        else {
          closeOthers(what);
          set(true);
        }
      }}
    >
      {isOpen ? <ChevronUpIcon /> : icon}
    </button>
  );

  return (
    <>
      <Stage
        doc={page.doc}
        panelWidth={room.left}
        rightWidth={room.right}
        minFit={0.7}
        topInset={room.top}
        bottomInset={pagerRoom}
        selId={selHere}
        marks={marks}
        evalId={xHere}
        onPick={j => {
          setSel(j === null ? null : page.ids[j]);
          if (j !== null) {
            closeOthers('formula');
            setFormulaOpen(true);
          }
        }}
      />
      <button type="button" className="icon-btn back" aria-label="Back to the p-document" title="Back to the p-document" onClick={onBack}>
        <ArrowLeftIcon />
      </button>

      <div className="doc-cards">
        <aside
          ref={xmlCard}
          className={xmlOpen ? 'float-card doc-xml' : 'doc-xml shut'}
          aria-label="XML of the document"
          tabIndex={-1}
          onKeyDown={e => selectAllIn(e, e.currentTarget.querySelector('pre'))}
        >
          {xmlOpen ? (
            <>
              <div className="card-head">{toggle('XML', true, setXmlOpen, xmlCard, null)}</div>
              <XmlCode xml={page.xml} />
            </>
          ) : (
            toggle('XML', false, setXmlOpen, xmlCard, <DocumentIcon />)
          )}
        </aside>

        <div className={infoOpen || filterOpen || formulaOpen ? 'doc-right wide' : 'doc-right'}>
        <aside ref={infoCard} className={infoOpen ? 'float-card doc-info' : 'doc-info shut'} aria-label="Probability and choices">
          {!infoOpen && toggle('probability', false, setInfoOpen, infoCard, <Tex src={valueTex(page.d)} />)}
          {infoOpen && (
            <>
              <div className="card-head">
                <span className="h">Probability</span>
                {toggle('probability', true, setInfoOpen, infoCard, null)}
              </div>
              <div className="doc-prob" ref={probLine}>
                <Tex src={probTex(page.d, written)} />
              </div>
              <p className="doc-says">
                {dsts.length === 0
                  ? 'The p\u2011document has no distributional node, so it generates this document every time.'
                  : 'This is the probability that the p\u2011document generates exactly this document. Every distributional node that was not deleted has to make the choice below.'}
              </p>
              {dsts.length > 0 && (
                <>
                  <div className="h">Choices</div>
                  <div className="choices">
                    {rows.map(n => {
                      const c = page.d.choices.get(n.id);
                      return (
                        <div className="choice-row" key={n.id}>
                          <span><Tex src={nodeTex(doc, n.id)} /></span>
                          <span>
                            {!c ? '–' : <Tex src={setTex(c.kept.map(x => nodeTex(doc, x)))} />}
                            {c?.open && <span className="choice-or"> or not chosen</span>}
                          </span>
                          <span>{c?.factor && <Tex src={qTex(c.factor)} />}</span>
                        </div>
                      );
                    })}
                  </div>
                  {deleted && <p className="doc-note">– : the node was deleted in Step 1.</p>}
                  {open && <p className="doc-note">Not chosen, or chosen with no node kept: both give this document, and the factor of the node above counts both.</p>}
                  {more && (
                    <button
                      type="button"
                      className="icon-btn doc-more"
                      aria-expanded={all}
                      aria-label={all ? `Show ${FEW} choices` : `Show all ${dsts.length} choices`}
                      title={all ? `Show ${FEW}` : `Show all ${dsts.length}`}
                      onClick={() => setAll(a => !a)}
                    >
                      {all ? <ChevronUpIcon /> : <ChevronDownIcon />}
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </aside>

        {dsts.length > 0 && (
          <aside ref={filterCard} className={filterOpen ? 'float-card doc-filter' : 'doc-filter shut'} aria-label="Fixed choices">
            {!filterOpen && toggle('fixed choices', false, setFilterOpen, filterCard, <Tex src={'u\\,\\{\\cdots\\}'} />)}
            {filterOpen && (
              <>
                <div className="card-head">
                  <span className="h">Fix choices</span>
                  {toggle('fixed choices', true, setFilterOpen, filterCard, null)}
                </div>
                <div className="filter-rows">
                  {filters.map((row, i) => {
                    const state = applied.state[i];
                    const name = plainName(doc, row.node);
                    return (
                      <div className="filter-row" key={row.node}>
                        <select
                          aria-label="Distributional node"
                          value={row.node}
                          onChange={e => changeFilters(filters.map((r, j) => (j === i ? { node: Number(e.target.value), text: '' } : r)))}
                        >
                          {[doc.nodes[row.node], ...unused].sort((a, b) => a.id - b.id).map(n => (
                            <option key={n.id} value={n.id}>{plainName(doc, n.id)}</option>
                          ))}
                        </select>
                        <input
                          list={`kept-${row.node}`}
                          value={row.text}
                          placeholder="any choice"
                          spellCheck={false}
                          autoCapitalize="off"
                          autoCorrect="off"
                          aria-label={`Children that ${name} keeps`}
                          aria-invalid={state === 'unread' || state === 'empty'}
                          onChange={e => changeFilters(filters.map((r, j) => (j === i ? { ...r, text: e.target.value } : r)))}
                        />
                        <datalist id={`kept-${row.node}`}>
                          {applied.options[i].map(o => <option key={o} value={o} />)}
                        </datalist>
                        {filters.length > 1 ? (
                          <button type="button" className="icon-btn row-x" aria-label={`Remove the choice of ${name}`} title="Remove" onClick={() => changeFilters(filters.filter((_, j) => j !== i))}>
                            <CloseIcon />
                          </button>
                        ) : (
                          <span />
                        )}
                        {state === 'unread' && <p className="filter-note">Not a set of children of {name}.</p>}
                        {state === 'empty' && <p className="filter-note">No document makes this choice with the ones above.</p>}
                      </div>
                    );
                  })}
                </div>
                <div className="filter-foot">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Fix the choice of another node"
                    title="Add a node"
                    disabled={unused.length === 0}
                    onClick={() => changeFilters([...filters, { node: unused[0].id, text: '' }])}
                  >
                    <PlusIcon />
                  </button>
                  <span className="filter-count">
                    {applied.fixed.size > 0 ? `${big(count)} of ${big(total)} documents` : `${big(total)} documents`}
                  </span>
                </div>
              </>
            )}
          </aside>
        )}
        <aside ref={formulaCard} className={formulaOpen ? 'float-card doc-formula' : 'doc-formula shut'} aria-label="Formula">
          {!formulaOpen && toggle('formula', false, setFormulaOpen, formulaCard, <span className="phi-tex"><Tex src={phiTex} /></span>)}
          {formulaOpen && (
            <>
              <div className="card-head">
                <span className="h">Formula</span>
                {toggle('formula', true, setFormulaOpen, formulaCard, null)}
              </div>
              {!explanation ? (
                <p className="doc-note first">
                  There is no formula to mark the documents with. It is written on the p&#8209;document, with the φ at the top right.
                </p>
              ) : (
                <>
                  <div className="doc-prob">
                    <Tex src={phiTex} />
                  </div>
                  {dias.length === 0 ? (
                    <p className="doc-says">
                      The formula has no threshold at <Tex src={xTex} />, so no document is marked.
                    </p>
                  ) : (
                    <>
                      <p className="doc-says">
                        {xHere < 0 ? (
                          <>
                            The node <Tex src={xTex} /> is not in this document, so no path reaches a target in it.
                          </>
                        ) : (
                          <>
                            In this document{sayAt ? '' : <>, from <Tex src={xTex} /></>}:
                          </>
                        )}
                      </p>
                      <div className="sub-rows reach-rows">
                        {dias.map((r, i) => {
                          const here = heres[i];
                          const values = r.dia.t === 'dia' ? '' : `${r.dia.t === 'eq' ? 'equal' : 'different'} ${r.dia.e}`;
                          const says =
                            r.dia.t === 'dia'
                              ? here.reached
                                ? here.a.length === 1
                                  ? 'reaches a target'
                                  : `reaches ${here.a.length} targets`
                                : 'reaches no target'
                              : here.reached
                                ? `reaches two targets with ${values}`
                                : `reaches no two targets with ${values}`;
                          return (
                            <div key={i} className="sub-row keyed" style={{ '--reach': reachColor(i) } as React.CSSProperties}>
                              <span className="sub-form">
                                <Tex src={formTex(r.dia)} />
                                {sayAt && (
                                  <span className="sub-at">
                                    {' '}
                                    at <Tex src={nodeTex(doc, reaches[i].at)} />
                                  </span>
                                )}
                              </span>
                              <span className="sub-value">
                                <span className={here.reached ? 'sub-says' : 'sub-says off'}>{says}</span>
                              </span>
                              <span className="reach-count">
                                {tally && (
                                  <>
                                    {big(tally[i].inside)} of {big(count)} documents{fixed ? ' with the fixed choices' : ''}. Their probabilities add
                                    up to <Tex src={qTex(tally[i].sum)} />
                                    {fixed ? '. ' : ', '}
                                  </>
                                )}
                                {fixed || !tally ? (
                                  <>
                                    Over all the documents the probabilities add up to <Tex src={qTex(r.prob)} />, which the threshold compares
                                    with <Tex src={r.dia.qText} />.
                                  </>
                                ) : (
                                  <>
                                    which the threshold compares with <Tex src={r.dia.qText} />.
                                  </>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <p className="doc-note">
                        A dot under a position{dias.length > 1 ? ', in the colour of a row above,' : ''} marks a document in which the path
                        {dias.length > 1 ? ' of that row' : ''} reaches a target.
                      </p>
                      {sel !== null && (
                        <div className="node-reach">
                          <span className="h">
                            Node <Tex src={fullNodeTex(doc, sel)} />
                          </span>
                          {selHere === null ? (
                            <p className="doc-note first">This node is not in this document.</p>
                          ) : (
                            <ReachList
                              items={dias.map((r, i) => ({
                                color: reachColor(i),
                                dia: r.dia,
                                at: sayAt ? nodeTex(doc, reaches[i].at) : null,
                                a: heres[i].a.includes(sel),
                                b: heres[i].b.includes(sel),
                                way: marks[i].reach.has(selHere),
                              }))}
                            />
                          )}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </aside>
        </div>
      </div>

      <nav className="pager" aria-label="Possible documents" data-stored={pages.size} style={{ '--pg-w': slotWidth } as React.CSSProperties}>
        <button type="button" className="icon-btn" aria-label="Previous document" disabled={k === 0n} onClick={() => step(-1n)}>
          <ChevronLeftIcon />
        </button>
        {shown.map((i, at) =>
          i === null ? (
            <span key={`gap${at}`} className="pg-gap" aria-hidden="true">…</span>
          ) : (
            <button
              key={i.toString()}
              type="button"
              className={i === k ? 'pg on' : 'pg'}
              aria-current={i === k ? 'page' : undefined}
              aria-label={`Document ${i + 1n} of ${count}${hits[at].some(Boolean) ? ', marked by the formula' : ''}`}
              onClick={() => go(i)}
            >
              {big(i + 1n)}
              {hits[at].some(Boolean) && (
                <span className="pg-dots" aria-hidden="true">
                  {hits[at].map((hit, j) => hit && <i key={j} style={{ background: reachColor(j) }} />)}
                </span>
              )}
            </button>
          ),
        )}
        <button type="button" className="icon-btn" aria-label="Next document" disabled={k + 1n >= count} onClick={() => step(1n)}>
          <ChevronRightIcon />
        </button>
      </nav>
    </>
  );
}
