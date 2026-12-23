import { useMemo, useState } from 'react';
import type { Doc } from '../core/pdoc';
import type { Figure as Fig } from '../core/calls';
import { nodeTex } from '../core/tex';
import { type Marks, TreeGraphic, useGeometry } from './Tree';
import { Tex } from './Tex';

const SCALE = 0.5;
const CUT_X = 27;
const CUT_TOP = 8;
const CUT_BOTTOM = 2;
const MOST = 8;

function part(doc: Doc, keep: number[]): Doc {
  const at = new Map(keep.map((id, k) => [id, k]));
  const nodes = keep.map((id, k) => {
    const n = doc.nodes[id];
    return { ...n, id: k, parent: n.parent < 0 ? -1 : at.get(n.parent)!, children: n.children.filter(c => at.has(c)).map(c => at.get(c)!) };
  });
  return { nodes, byPath: new Map(nodes.map(n => [n.path, n.id])), uniqueLabels: doc.uniqueLabels };
}

interface MiniProps {
  doc: Doc;
  nodes: number[];
  choices: number[];
  a: number;
  b: number;
  grey: boolean;
}

function Mini({ doc, nodes, choices, a, b, grey }: MiniProps) {
  const sub = useMemo(() => part(doc, nodes), [doc, nodes]);
  const geo = useGeometry(sub);
  const marks: Marks = useMemo(() => {
    const at = new Map(nodes.map((id, k) => [id, k]));
    const set = (ids: number[]) => new Set(ids.filter(id => at.has(id)).map(id => at.get(id)!));
    return [{ color: grey ? 'var(--ink)' : 'var(--accent)', reach: set(choices), a: set([a]), b: set([b]), attr: null, from: -1 }];
  }, [nodes, choices, a, b, grey]);
  if (!geo) return <span className="fig-wait" />;
  const w = geo.lay.width - 2 * CUT_X;
  const h = geo.lay.height - CUT_TOP - CUT_BOTTOM;
  return (
    <svg className="tree fig-tree" width={w * SCALE} height={h * SCALE} viewBox={`${CUT_X} ${CUT_TOP} ${w} ${h}`} aria-hidden="true">
      <TreeGraphic doc={sub} geo={geo} marks={marks} />
    </svg>
  );
}

interface Props {
  doc: Doc;
  figure: Fig;
  hot: number | null;
  onHot: (k: number | null) => void;
}

export function Figure({ doc, figure, hot, onHot }: Props) {
  const [all, setAll] = useState(false);
  const n = (id: number) => nodeTex(doc, id);
  const count = figure.kind === 'chains' ? figure.chains.length : figure.pairs.length;
  const shown = all ? count : Math.min(count, MOST);
  const never = figure.kind === 'trees' ? figure.pairs.filter(p => p.separated).length : 0;
  const item = (k: number, name: string, body: React.ReactNode, grey = false) => (
    <button key={k} type="button" className={`fig-item${hot === k ? ' on' : ''}${grey ? ' never' : ''}`} aria-pressed={hot === k} aria-label={name} title="Show it on the p-document" onClick={() => onHot(hot === k ? null : k)}>
      {body}
    </button>
  );
  return (
    <div className="fig">
      <p className="mc-calls-note">
        {figure.kind === 'chains'
          ? `${count === 1 ? 'The chain of the target' : `The chains of the ${count} targets`}. An edge in colour is a choice, and under a chain is its probability.`
          : `${count === 1 ? 'The tree of the pair' : `The trees of the ${count} pairs`}${figure.trees !== count - never || never ? `, ${figure.trees === 1 ? '1 different tree' : `${figure.trees} different trees`} that can happen` : ''}. An edge in colour is a choice, and under a tree is its probability.${never ? ' A pair in grey is separated by a mux node.' : ''}`}
      </p>
      <div className="fig-row">
        {figure.kind === 'chains'
          ? figure.chains.slice(0, shown).map((c, k) =>
              item(k, `The chain of ${doc.nodes[c.target].label}`, (
                <>
                  <Mini doc={doc} nodes={c.nodes} choices={c.choices} a={c.target} b={-1} grey={false} />
                  <span className="fig-cap"><Tex src={c.text} /></span>
                </>
              )))
          : figure.pairs.slice(0, shown).map((p, k) =>
              item(k, `The tree of the pair ${doc.nodes[p.y].label}, ${doc.nodes[p.z].label}`, (
                <>
                  <Mini doc={doc} nodes={p.nodes} choices={p.choices} a={p.y} b={p.z} grey={p.separated} />
                  <span className="fig-cap"><Tex src={`(${n(p.y)},\\,${n(p.z)})`} /></span>
                  <span className="fig-cap">{p.separated ? 'never exists' : <Tex src={p.text} />}</span>
                </>
              ), p.separated))}
        {shown < count && (
          <button type="button" className="fig-more" onClick={() => setAll(true)}>
            {count - shown} more
          </button>
        )}
      </div>
    </div>
  );
}
