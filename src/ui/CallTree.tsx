import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CallRow, CallRun } from '../core/calls';
import { Tex } from './Tex';
import { useFonts } from './measure';

const GAP = 12;
const LEVEL = 40;
const EDGE_PAD = 3;
const MARGIN = 14;
const MIN = 0.25;
const MAX = 2.5;
const STEP = 1.25;

interface Size {
  w: number;
  h: number;
  result: number;
}

interface Layout {
  x: number[];
  y: number[];
  width: number;
  height: number;
}

interface Camera {
  k: number;
  x: number;
  y: number;
}

function layout(rows: CallRow[], size: Size[]): Layout {
  const rel = new Array<number>(rows.length).fill(0);
  const place = (v: number): { L: number[]; R: number[] } => {
    const kids = rows[v].kids;
    const half = size[v].w / 2;
    if (kids.length === 0) return { L: [-half], R: [half] };
    const subs = kids.map(place);
    const offs = new Array<number>(kids.length).fill(0);
    for (let j = 1; j < kids.length; j++) {
      let o = -Infinity;
      for (let i = 0; i < j; i++) {
        for (let d = 0; d < Math.min(subs[i].R.length, subs[j].L.length); d++) o = Math.max(o, offs[i] + subs[i].R[d] + GAP - subs[j].L[d]);
      }
      offs[j] = o;
    }
    const mid = (offs[0] + offs[offs.length - 1]) / 2;
    const L = [-half];
    const R = [half];
    subs.forEach((sub, j) => {
      rel[kids[j]] = offs[j] - mid;
      for (let d = 0; d < sub.L.length; d++) {
        L[d + 1] = Math.min(L[d + 1] ?? Infinity, rel[kids[j]] + sub.L[d]);
        R[d + 1] = Math.max(R[d + 1] ?? -Infinity, rel[kids[j]] + sub.R[d]);
      }
    });
    return { L, R };
  };
  const outline = place(0);
  const left = Math.min(...outline.L);
  const right = Math.max(...outline.R);
  const tall: number[] = [];
  rows.forEach((r, id) => (tall[r.depth] = Math.max(tall[r.depth] ?? 0, size[id].h)));
  const top: number[] = [];
  tall.forEach((h, d) => (top[d] = d === 0 ? 0 : top[d - 1] + tall[d - 1] + LEVEL));
  const x = new Array<number>(rows.length).fill(0);
  rows.forEach((r, id) => (x[id] = id === 0 ? -left : x[r.parent] + rel[id]));
  return { x, y: rows.map(r => top[r.depth]), width: right - left, height: top[top.length - 1] + tall[tall.length - 1] };
}

interface Props {
  run: CallRun;
  at: number;
  row: number;
  onGo: (step: number) => void;
}

export function CallTree({ run, at, row, onGo }: Props) {
  const { rows } = run;
  const ready = useFonts();
  const els = useRef<(HTMLButtonElement | null)[]>([]);
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size[] | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [cam, setCam] = useState<Camera | null>(null);
  const [gliding, setGliding] = useState(false);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    if (!ready) return;
    const read = () => {
      const now = rows.map((_, id) => {
        const el = els.current[id];
        return { w: el?.offsetWidth ?? 0, h: el?.offsetHeight ?? 0, result: (el?.lastElementChild as HTMLElement | null)?.offsetHeight ?? 0 };
      });
      setSize(was => (was && was.length === now.length && was.every((s, id) => s.w === now[id].w && s.h === now[id].h && s.result === now[id].result) ? was : now));
    };
    read();
    const ro = new ResizeObserver(read);
    for (const el of els.current) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, [rows, ready]);
  useLayoutEffect(() => {
    const el = host.current!;
    const read = () => setBox(was => (was && was.w === el.clientWidth && was.h === el.clientHeight ? was : { w: el.clientWidth, h: el.clientHeight }));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lay = useMemo(() => (size && size.length === rows.length && size.every(s => s.w > 0) ? layout(rows, size) : null), [rows, size]);

  const wish = lay && box ? Math.ceil(lay.height * Math.min(1, (box.w - 2 * MARGIN) / lay.width)) + 2 * MARGIN : 220;
  const home = useMemo<Camera | null>(() => {
    if (!lay || !box) return null;
    const k = Math.max(0.02, Math.min(1, (box.w - 2 * MARGIN) / lay.width, (box.h - 2 * MARGIN) / lay.height));
    return { k, x: (box.w - lay.width * k) / 2, y: (box.h - lay.height * k) / 2 };
  }, [lay, box]);
  const view = cam ?? home;
  const homeRef = useRef(home);
  homeRef.current = home;
  const boxRef = useRef(box);
  boxRef.current = box;

  const act = useRef({
    panBy(dx: number, dy: number) {
      setCam(prev => {
        const v = prev ?? homeRef.current;
        return v && { ...v, x: v.x + dx, y: v.y + dy };
      });
    },
    zoomAt(px: number, py: number, factor: number) {
      setCam(prev => {
        const v = prev ?? homeRef.current;
        if (!v) return prev;
        const least = Math.min(MIN, homeRef.current?.k ?? MIN);
        const k = Math.min(MAX, Math.max(least, v.k * factor));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    },
  }).current;

  useEffect(() => {
    const el = host.current!;
    const where = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setGliding(false);
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) act.zoomAt(...where(e), Math.exp(-e.deltaY * unit * 0.01));
      else act.panBy(-e.deltaX * unit, -e.deltaY * unit);
    };
    let last = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      last = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      act.zoomAt(...where(g), g.scale / last);
      last = g.scale;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart);
    el.addEventListener('gesturechange', onGestureChange);
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
    };
  }, [act]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const travelled = useRef(0);
  const dragged = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setGliding(false);
    if (pointers.current.size === 1) {
      travelled.current = 0;
      dragged.current = false;
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const pts = pointers.current;
    const before = pts.get(e.pointerId);
    if (!before) return;
    const dx = e.clientX - before.x;
    const dy = e.clientY - before.y;
    if (pts.size === 1) {
      if (!dragging) {
        travelled.current += Math.abs(dx) + Math.abs(dy);
        if (travelled.current < 4) return;
        host.current!.setPointerCapture(e.pointerId);
        dragged.current = true;
        setDragging(true);
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      act.panBy(dx, dy);
      return;
    }
    dragged.current = true;
    const other = [...pts.entries()].find(([id]) => id !== e.pointerId)![1];
    const r = host.current!.getBoundingClientRect();
    const d0 = Math.hypot(before.x - other.x, before.y - other.y);
    const d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    act.panBy(dx / 2, dy / 2);
    if (d0 > 0) act.zoomAt((e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top, d1 / d0);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) setDragging(false);
  };

  const open = useMemo(() => {
    const ids = new Set<number>();
    for (let v = row; v >= 0; v = rows[v].parent) ids.add(v);
    return ids;
  }, [rows, row]);

  useEffect(() => {
    const b = boxRef.current;
    if (!cam || !lay || !size || !b) return;
    const x0 = cam.x + (lay.x[row] - size[row].w / 2) * cam.k;
    const x1 = cam.x + (lay.x[row] + size[row].w / 2) * cam.k;
    const y0 = cam.y + lay.y[row] * cam.k;
    const y1 = cam.y + (lay.y[row] + size[row].h) * cam.k;
    if (x0 >= 0 && x1 <= b.w && y0 >= 0 && y1 <= b.h) return;
    setGliding(true);
    setCam({ k: cam.k, x: cam.x + b.w / 2 - (x0 + x1) / 2, y: cam.y + b.h / 2 - (y0 + y1) / 2 });
  }, [row]);

  const centred = cam === null;
  const zoom = (factor: number) => {
    const b = boxRef.current;
    if (!b) return;
    setGliding(true);
    act.zoomAt(b.w / 2, b.h / 2, factor);
  };

  return (
    <div className="cg-wrap">
      <div
        ref={host}
        className={dragging ? 'cg-stage dragging' : 'cg-stage'}
        style={{ height: wish }}
        role="group"
        aria-label="Tree of the calls"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className={centred || gliding ? 'cg-in camera centred' : 'cg-in camera'}
          style={lay && view ? { width: lay.width, height: lay.height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` } : { visibility: 'hidden' }}
        >
          {lay && size && (
            <svg className="cg-edges" width={lay.width} height={lay.height} aria-hidden="true">
              {rows.map((r, id) =>
                id > 0 && r.enter <= at ? (
                  <line
                    key={id}
                    className={open.has(id) ? 'edge reach' : 'edge'}
                    x1={lay.x[r.parent]}
                    y1={lay.y[r.parent] + size[r.parent].h - (at >= rows[r.parent].leave ? 0 : size[r.parent].result) + EDGE_PAD}
                    x2={lay.x[id]}
                    y2={lay.y[id] - EDGE_PAD}
                  />
                ) : null,
              )}
            </svg>
          )}
          {rows.map((r, id) => {
            const begun = r.enter <= at;
            return (
              <button
                key={id}
                ref={el => {
                  els.current[id] = el;
                }}
                type="button"
                className={`cn${id === row ? ' on' : ''}${begun ? '' : ' later'}`}
                style={lay && size ? { left: lay.x[id] - size[id].w / 2, top: lay.y[id] } : undefined}
                aria-current={id === row ? 'step' : undefined}
                aria-hidden={begun ? undefined : true}
                tabIndex={begun ? 0 : -1}
                onClick={() => {
                  if (!dragged.current) onGo(r.enter);
                }}
              >
                <span className="cn-call">
                  <Tex src={r.label} />
                </span>
                {r.each !== null && <span className="cn-each">at {r.nodes.length} nodes</span>}
                <span className="cn-result" style={{ visibility: at >= r.leave ? 'visible' : 'hidden' }}>
                  <Tex src={`\\to\\ ${r.result}`} />
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="zoom cg-zoom">
        <button type="button" className="btn small" aria-label="Zoom out of the tree of the calls" onClick={() => zoom(1 / STEP)}>−</button>
        <span className="zoom-level" aria-live="polite">{view ? Math.round(view.k * 100) : 100}%</span>
        <button type="button" className="btn small" aria-label="Zoom in the tree of the calls" onClick={() => zoom(STEP)}>+</button>
        {!centred && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setGliding(true);
              setCam(null);
            }}
          >
            Centre
          </button>
        )}
      </div>
    </div>
  );
}
