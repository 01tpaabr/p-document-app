import { useMemo } from 'react';
import { type Doc, dataOf } from '../core/pdoc';
import { PROB_DX, PROB_DY, type TreeLayout, layoutTree } from './layout';
import { FONT, FS, textWidth, useFonts } from './measure';

export interface Mark {
  color: string;
  reach: Set<number>;
  a: Set<number>;
  b: Set<number>;
  attr: string | null;
  from: number;
}

export type Marks = Mark[];

export const NO_MARKS: Marks = [];

export const REACH_COLORS = ['var(--accent)', '#1F5FAF', '#B85C00', '#1D7A4A', '#6B41B3', '#00798A', '#C2185B', '#6D6A00'];
export const reachColor = (i: number) => REACH_COLORS[i % REACH_COLORS.length];

const SIDE = 2.75;
const BAND = 14;
const RING = 2.75;

const LINE = FS * 1.2;
const ID_GAP = 4;
const NAME_FS = FS * 0.82;
const PROB_FS = FS * 0.8;
const PROB_H = PROB_FS * 0.7;
const PAD = { ord: 4, dst: 5.5, inner: 5, outer: 9.5, dashed: 7 };

const prime = (s: string) => s.replace(/'/g, '′');
const splitName = (s: string) => {
  const m = /^(.*?)(\d*)$/.exec(s)!;
  return m[1] ? { base: m[1], index: m[2] } : { base: s, index: '' };
};

interface Box {
  w: number;
  idW: number;
  nameW: number;
}

export interface Geometry {
  boxes: Box[];
  lay: TreeLayout;
  alpha?: number[];
}

function measure(doc: Doc): Box[] {
  return doc.nodes.map(n => {
    if (n.kind === 'ord') {
      const idW = textWidth(`[${n.num}]`, FONT.up());
      return { w: idW + ID_GAP + textWidth(prime(n.label), FONT.it()), idW, nameW: 0 };
    }
    const { base, index } = splitName(n.label);
    const nameW = textWidth(base, FONT.math(NAME_FS)) + textWidth(index, FONT.up(NAME_FS * 0.7));
    return { w: textWidth(n.kind, FONT.up()), idW: 0, nameW };
  });
}

export function useGeometry(doc: Doc): Geometry | null {
  const ready = useFonts();
  return useMemo(() => {
    if (!ready) return null;
    const boxes = measure(doc);
    const extent = (id: number) => {
      const b = boxes[id];
      if (doc.nodes[id].kind === 'ord') return { wl: b.w / 2 + 10, wr: b.w / 2 + 10 };
      return { wl: b.w / 2 + 6, wr: b.w / 2 + 6 + (b.nameW ? 7 + b.nameW : 0) };
    };
    const probWidth = (id: number) => {
      const p = doc.nodes[id].probText;
      return p === null ? 0 : textWidth(p, FONT.up(PROB_FS));
    };
    const lay = layoutTree(doc, extent, probWidth, PROB_H);
    return { boxes, lay };
  }, [doc, ready]);
}

interface GraphicProps {
  doc: Doc;
  geo: Geometry;
  marks?: Marks;
  evalId?: number;
  selId?: number | null;
  onPick?: (id: number | null) => void;
  halo?: ReadonlySet<number>;
  values?: ReadonlyMap<number, string>;
  wave?: string;
}

const WAVE = 90;

export function TreeGraphic({ doc, geo, marks = NO_MARKS, evalId = -1, selId = null, onPick, halo, values: numbers, wave }: GraphicProps) {
  const { boxes, lay, alpha } = geo;
  const { nodes } = doc;
  return (
    <>
      <g>
        {nodes.map(n => {
          if (n.parent < 0) return null;
          const x1 = lay.x[n.parent], y1 = lay.y[n.parent], x2 = lay.x[n.id], y2 = lay.y[n.id];
          const left = x2 < x1 - 0.5;
          const at = lay.probAt[n.id];
          return (
            <g key={n.id} opacity={alpha?.[n.id]}>
              {(() => {
                const on = marks.filter(m => m.reach.has(n.id));
                if (on.length === 0) return <line x1={x1} y1={y1} x2={x2} y2={y2} className="edge" />;
                const long = Math.hypot(x2 - x1, y2 - y1) || 1;
                const nx = -(y2 - y1) / long, ny = (x2 - x1) / long;
                return on.map((m, i) => {
                  const d = (i - (on.length - 1) / 2) * Math.min(SIDE, BAND / (on.length - 1 || 1));
                  return (
                    <line
                      key={wave === undefined ? i : `${wave} ${i}`}
                      x1={x1 + nx * d}
                      y1={y1 + ny * d}
                      x2={x2 + nx * d}
                      y2={y2 + ny * d}
                      className={wave === undefined ? 'edge reach' : 'edge reach draw'}
                      style={{ stroke: m.color, '--d': `${(n.depth - 1) * WAVE}ms` } as React.CSSProperties}
                    />
                  );
                });
              })()}
              {n.probText !== null && (
                <text
                  x={x1 + (x2 - x1) * at + (left ? -PROB_DX : PROB_DX)}
                  y={y1 + (y2 - y1) * at - PROB_DY}
                  className="up"
                  fontSize={PROB_FS}
                  textAnchor={left ? 'end' : 'start'}
                >
                  {n.probText}
                </text>
              )}
            </g>
          );
        })}
      </g>
      <g>
        {nodes.map(n => {
          const b = boxes[n.id];
          const x = lay.x[n.id], y = lay.y[n.id];
          const x0 = x - b.w / 2;
          const rect = (pad: number, cls: string, rx = 0, color?: string, key?: number | string, delay?: number) => (
            <rect
              key={key}
              x={x0 - pad}
              y={y - LINE / 2 - pad}
              width={b.w + 2 * pad}
              height={LINE + 2 * pad}
              rx={rx}
              className={cls}
              style={color ? ({ stroke: color, '--d': delay === undefined ? undefined : `${delay}ms` } as React.CSSProperties) : undefined}
            />
          );
          const hit = marks.filter(m => m.a.has(n.id) || m.b.has(n.id));
          const rings: { pad: number; dashed: boolean; color: string }[] = [];
          if (hit.length === 1) {
            const m = hit[0];
            if (m.a.has(n.id)) {
              rings.push({ pad: PAD.inner, dashed: false, color: m.color }, { pad: PAD.outer, dashed: m.b.has(n.id), color: m.color });
            } else rings.push({ pad: PAD.dashed, dashed: true, color: m.color });
          } else {
            hit.forEach((m, i) => rings.push({ pad: PAD.inner + i * RING, dashed: !m.a.has(n.id), color: m.color }));
          }
          const ringPad = rings.reduce((most, r) => Math.max(most, r.pad), PAD.ord);
          const pad = n.kind !== 'ord' ? PAD.dst : ringPad;
          const attrs = [...new Set(hit.map(m => m.attr).filter((e): e is string => e !== null))];
          const values = attrs.length === 1
            ? dataOf(doc, attrs[0], n.id)
            : attrs.map(e => `${e}=${dataOf(doc, e, n.id)}`).join(', ');
          const pointer = n.id === evalId ? 'here' : n.id === selId ? 'here open' : null;
          const number = numbers?.get(n.id);
          const lit = halo?.has(n.id) && rect(pad + 3.5, 'halo', 5);
          const tip = x0 - pad - 6;
          const click = onPick && {
            className: 'node',
            tabIndex: 0,
            role: 'button',
            'aria-label': n.kind === 'ord' ? `node ${n.num} ${n.label}` : `${n.kind} node ${n.label}`,
            onClick: (e: React.MouseEvent) => {
              e.stopPropagation();
              onPick(n.id);
            },
            onKeyDown: (e: React.KeyboardEvent) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPick(n.id);
              }
            },
          };
          return (
            <g key={n.id} opacity={alpha?.[n.id]} {...click}>
              {onPick && <rect x={x0 - 11} y={y - LINE / 2 - 11} width={b.w + 22} height={LINE + 22} className="hit" />}
              {n.kind === 'ord' ? (
                <>
                  {rect(ringPad, 'box')}
                  {lit}
                  {rings.map((r, i) =>
                    wave === undefined
                      ? rect(r.pad, r.dashed ? 'tgt dashed' : 'tgt', 0, r.color, i)
                      : rect(r.pad, r.dashed ? 'tgt dashed draw' : 'tgt draw', 0, r.color, `${wave} ${i}`, n.depth * WAVE + 160),
                  )}
                  <text x={x0} y={y} className="up" fontSize={FS} dominantBaseline="central">{`[${n.num}]`}</text>
                  <text x={x0 + b.idW + ID_GAP} y={y} className="it" fontSize={FS} dominantBaseline="central">
                    {prime(n.label)}
                  </text>
                  {attrs.length > 0 && (
                    <text x={x + b.w / 2 + pad + 6} y={y} className="up" fontSize={PROB_FS} dominantBaseline="central">
                      {values}
                    </text>
                  )}
                </>
              ) : (
                <>
                  {rect(PAD.dst, 'dist', 4)}
                  {lit}
                  <text x={x0} y={y} className="up" fontSize={FS} dominantBaseline="central">{n.kind}</text>
                  {n.label && (
                    <text x={x + b.w / 2 + 13} y={y} className="mi" fontSize={NAME_FS} dominantBaseline="central">
                      {splitName(n.label).base}
                      <tspan className="up" fontSize={NAME_FS * 0.7} dy={NAME_FS * 0.28}>{splitName(n.label).index}</tspan>
                    </text>
                  )}
                </>
              )}
              {number !== undefined && (
                <text
                  x={x + b.w / 2 + (n.kind === 'ord' ? pad + 7 : 13 + (b.nameW ? b.nameW + 7 : 0))}
                  y={y}
                  className="val"
                  fontSize={PROB_FS}
                  dominantBaseline="central"
                >
                  {number}
                </text>
              )}
              {pointer && <path d={`M${tip - 7} ${y - 4.5} L${tip} ${y} L${tip - 7} ${y + 4.5} Z`} className={pointer} />}
              {marks
                .filter(m => m.from === n.id)
                .map((m, i) => {
                  const t = tip - (i + (pointer ? 1 : 0)) * 10;
                  return <path key={i} d={`M${t - 7} ${y - 4.5} L${t} ${y} L${t - 7} ${y + 4.5} Z`} className="here from" style={{ fill: m.color, stroke: m.color }} />;
                })}
            </g>
          );
        })}
      </g>
    </>
  );
}

interface Props {
  doc: Doc;
  marks: Marks;
  evalId: number;
  selId: number | null;
  onPick: (id: number | null) => void;
}

export function Tree({ doc, marks, evalId, selId, onPick }: Props) {
  const geo = useGeometry(doc);
  if (!geo) return <div className="tree-wait" />;
  return (
    <svg
      className="tree"
      width={geo.lay.width}
      height={geo.lay.height}
      viewBox={`0 0 ${geo.lay.width} ${geo.lay.height}`}
      role="group"
      aria-label="p-document"
      onClick={() => onPick(null)}
    >
      <TreeGraphic doc={doc} geo={geo} marks={marks} evalId={evalId} selId={selId} onPick={onPick} />
    </svg>
  );
}
