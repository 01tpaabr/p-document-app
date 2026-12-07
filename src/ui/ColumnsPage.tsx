import { useMemo, useState } from 'react';
import { type Kind, type TNode, getAt, indexTree, leaf, updateAt, validate } from '../core/pdoc';
import { parseXml, serializeXml } from '../core/xml';
import { type Form, parseFormula } from '../core/formula';
import { evaluate } from '../core/mc';
import { ONE, ZERO, add, cmp, fmt, parseQ, sub } from '../core/rational';
import { EXAMPLES } from '../core/examples';
import { labelTex, nodeTex } from '../core/tex';
import { type Marks, NO_MARKS, Tree } from './Tree';
import { XmlEditor } from './XmlEditor';
import { FormulaCard } from './FormulaCard';
import { ResultCard } from './ResultCard';
import { NodeEditor } from './NodeEditor';
import { Tex } from './Tex';

const SHOW_HEADER = false;
const SHOW_XML = false;
const SHOW_FORMULA = false;
const SHOW_CAPTION = false;
const SIDE = SHOW_FORMULA || SHOW_XML;

function read(xml: string): TNode {
  const r = parseXml(xml);
  if (!r.ok) throw new Error(r.message);
  return r.tree;
}
function readFormula(src: string): Form | null {
  const r = parseFormula(src);
  return r.ok ? r.form : null;
}

export default function ColumnsPage() {
  const [tab, setTab] = useState<'tree' | 'xml'>('tree');
  const [example, setExample] = useState(0);
  const [xml, setXml] = useState(EXAMPLES[0].xml);
  const [tree, setTree] = useState(() => read(EXAMPLES[0].xml));
  const [src, setSrc] = useState(EXAMPLES[0].formula);
  const [good, setGood] = useState(() => readFormula(EXAMPLES[0].formula));
  const [evaluated, setEvaluated] = useState(true);
  const [shown, setShown] = useState(0);
  const [evalPath, setEvalPath] = useState('');
  const [selPath, setSelPath] = useState<string | null>(null);

  const parsed = useMemo(() => parseXml(xml), [xml]);
  const doc = useMemo(() => indexTree(tree), [tree]);
  const problems = useMemo(() => validate(doc), [doc]);
  const formula = useMemo(() => parseFormula(src), [src]);

  const evalAt = doc.byPath.get(evalPath);
  const evalId = evalAt !== undefined && doc.nodes[evalAt].kind === 'ord' ? evalAt : 0;
  const selId = selPath === null ? null : doc.byPath.get(selPath) ?? null;

  const evaluation = useMemo(
    () => (SHOW_FORMULA && evaluated && formula.ok && problems.length === 0 ? evaluate(doc, evalId, formula.form) : null),
    [evaluated, formula, problems, doc, evalId],
  );
  const dia = evaluation && evaluation.diamonds.length
    ? evaluation.diamonds[Math.min(shown, evaluation.diamonds.length - 1)]
    : null;
  const marks: Marks = useMemo(
    () => dia
      ? [{ color: 'var(--accent)', reach: dia.reach, a: new Set(dia.targetsA), b: new Set(dia.targetsB), attr: dia.dia.t === 'dia' ? null : dia.dia.e, from: -1 }]
      : NO_MARKS,
    [dia],
  );
  const hits = parsed.ok && dia
    ? [...new Set([...dia.targetsA, ...dia.targetsB])].map(id => parsed.spans[id]).filter(Boolean)
    : [];

  const changeXml = (s: string) => {
    setXml(s);
    const r = parseXml(s);
    if (r.ok) setTree(r.tree);
  };
  const applyTree = (t: TNode) => {
    setTree(t);
    setXml(serializeXml(t));
  };
  const changeSrc = (s: string) => {
    setSrc(s);
    setEvaluated(false);
    const f = readFormula(s);
    if (f) setGood(f);
  };
  const load = (i: number) => {
    setExample(i);
    setXml(EXAMPLES[i].xml);
    setTree(read(EXAMPLES[i].xml));
    setSrc(EXAMPLES[i].formula);
    setGood(readFormula(EXAMPLES[i].formula));
    setEvaluated(true);
    setShown(0);
    setEvalPath('');
    setSelPath(null);
  };
  const pick = (id: number | null) => {
    if (id === null) return setSelPath(null);
    const n = doc.nodes[id];
    setSelPath(n.path);
    if (n.kind === 'ord') setEvalPath(n.path);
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
    if (!t) return;
    applyTree(t);
    const at = parent.children.length;
    setSelPath(selPath === '' ? `${at}` : `${selPath}.${at}`);
  };
  const remove = () => {
    if (selPath === null || selPath === '') return;
    const evalNode = getAt(tree, evalPath);
    const t = updateAt(tree, selPath, () => null);
    if (!t) return;
    const found = indexTree(t).nodes.find(n => n.t === evalNode);
    const above = evalPath === '' || selPath.startsWith(evalPath + '.');
    setEvalPath(found ? found.path : above && getAt(t, evalPath)?.kind === 'ord' ? evalPath : '');
    setSelPath(null);
    applyTree(t);
  };

  const x = nodeTex(doc, evalId);
  const figure = (
    <figure>
      <Tree doc={doc} marks={marks} evalId={SHOW_FORMULA ? evalId : -1} selId={selId} onPick={pick} />
      {SHOW_CAPTION && <figcaption>
        The p-document <Tex src="\mathcal{P}" />.{' '}
        {!dia && 'Click an ordinary node to evaluate the formula there. Click any node to edit it.'}
        {dia && dia.dia.t === 'dia' && (
          <>
            The targets of <Tex src="\alpha" /> at <Tex src={x} /> have a double border, and the edges of the reach
            are coloured.
          </>
        )}
        {dia && dia.dia.t !== 'dia' && (
          <>
            The targets of <Tex src="\alpha" /> at <Tex src={x} /> have a double border and the targets
            of <Tex src="\beta" /> a dashed border. The number next to a target is its value
            for <Tex src={labelTex(dia.dia.e)} />. The coloured edges lead to the nodes of the pairs.
          </>
        )}
      </figcaption>}
      {problems.length > 0 && (
        <div className="note" role="alert">
          {problems.map((p, i) => <div key={i}>{p}</div>)}
        </div>
      )}
    </figure>
  );
  const editor = <XmlEditor xml={xml} hits={hits} error={parsed.ok ? null : parsed} onChange={changeXml} />;

  return (
    <div className="page">
      {SHOW_HEADER && (
        <nav className="tabs">
          <button type="button" className={tab === 'tree' ? 'on' : ''} aria-pressed={tab === 'tree'} onClick={() => setTab('tree')}>
            Tree
          </button>
          <button type="button" className={tab === 'xml' ? 'on' : ''} aria-pressed={tab === 'xml'} onClick={() => setTab('xml')}>
            XML
          </button>
          <label className="examples">
            Example
            <select value={example} onChange={e => load(Number(e.target.value))}>
              {EXAMPLES.map((ex, i) => <option key={i} value={i}>{ex.name}</option>)}
            </select>
          </label>
        </nav>
      )}
      <div className={SIDE ? 'cols' : 'cols single'}>
        <div className="col">
          <section>
            <div className="h">{tab === 'tree' ? 'p-document' : 'XML'}</div>
            {tab === 'tree' ? figure : editor}
          </section>
          {tab === 'tree' && selId !== null && (
            <section>
              <NodeEditor doc={doc} id={selId} onEdit={edit} onAdd={addChild} onDelete={remove} />
            </section>
          )}
        </div>
        {SIDE && <div className="col">
          {SHOW_FORMULA && <section className="cardsec">
            <FormulaCard
              doc={doc}
              evalId={evalId}
              src={src}
              parse={formula}
              good={good}
              onSrc={changeSrc}
              onEvaluate={() => {
                if (!formula.ok) return;
                setEvaluated(true);
                setShown(0);
              }}
            />
          </section>}
          {SHOW_FORMULA && evaluated && formula.ok && (
            <section className="cardsec">
              <ResultCard doc={doc} evalId={evalId} evaluation={evaluation} problems={problems} shown={shown} onShow={setShown} />
            </section>
          )}
          {SHOW_XML && (
            <section>
              <div className="h">{tab === 'tree' ? 'XML' : 'p-document'}</div>
              {tab === 'tree' ? editor : figure}
            </section>
          )}
        </div>}
      </div>
    </div>
  );
}
