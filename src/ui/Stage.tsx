import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Doc } from '../core/pdoc';
import { type Marks, NO_MARKS, TreeGraphic, useGeometry } from './Tree';
import { useMotion } from './motion';

interface Camera {
  x: number;
  y: number;
  k: number;
}

interface Props {
  doc: Doc;
  panelWidth: number;
  rightWidth?: number;
  minFit?: number;
  topInset?: number;
  bottomInset?: number;
  selId: number | null;
  marks?: Marks;
  evalId?: number;
  onPick?: (id: number | null) => void;
  focus?: number[];
  clear?: { left: number; right: number; top: number; bottom: number };
  values?: ReadonlyMap<number, string>;
  wave?: string;
}

const MIN = 0.25;
const FLOOR = 0.02;
const MAX = 4;
const MARGIN = 56;
const LOW_MARGIN = 20;
const STEP = 1.25;
const READABLE = 0.55;
const NARROW = 720;
const START = 0.5;

const clamp = (k: number) => Math.min(MAX, Math.max(MIN, k));

export function Stage({ doc, panelWidth, rightWidth = 0, minFit = 0, topInset = 0, bottomInset = 0, selId, marks = NO_MARKS, evalId = -1, onPick, focus, clear, values, wave }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [cam, setCam] = useState<Camera | null>(null);
  const [dragging, setDragging] = useState(false);
  const [gliding, setGliding] = useState(false);
  const geo = useGeometry(doc);
  const drawn = useMotion(doc, geo);

  useLayoutEffect(() => {
    const el = host.current!;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const place = useMemo(() => {
    const whole = { inset: 0, insetRight: 0, top: 0, bottom: 0, below: false };
    if (!size) return whole;
    const side = { inset: panelWidth, insetRight: rightWidth, top: 0, bottom: 0, below: false };
    const low = { inset: 0, insetRight: 0, top: topInset, bottom: bottomInset, below: true };
    const between = size.w - panelWidth - rightWidth;
    const lowHeight = size.h - topInset - bottomInset;
    const wide = between >= 240;
    const canGoLow = (topInset > 0 || bottomInset > 0) && lowHeight >= 160;
    const scale = (w: number, h: number, marginY: number) =>
      geo ? Math.min(1, (w - 2 * MARGIN) / geo.lay.width, (h - 2 * marginY) / geo.lay.height) : 1;
    const kSide = wide ? scale(between, size.h, MARGIN) : 0;
    const kLow = canGoLow ? scale(size.w, lowHeight, LOW_MARGIN) : 0;
    if (wide && kSide >= minFit) return side;
    const kWhole = scale(size.w, size.h, MARGIN);
    const speck = (k: number) => k < MIN && kWhole >= 1.25 * k;
    if (size.w <= NARROW && canGoLow) return low;
    if (canGoLow && kLow >= kSide) return speck(kLow) ? whole : low;
    return wide && !speck(kSide) ? side : whole;
  }, [geo, size, panelWidth, rightWidth, topInset, bottomInset, minFit]);
  const { inset, insetRight, top, bottom, below } = place;

  const home = useMemo<Camera | null>(() => {
    if (!geo || !size) return null;
    const w = size.w - inset - insetRight;
    const h = size.h - top - bottom;
    const marginY = below ? LOW_MARGIN : MARGIN;
    const k = Math.max(FLOOR, Math.min(1, (w - 2 * MARGIN) / geo.lay.width, (h - 2 * marginY) / geo.lay.height));
    if (size.w <= NARROW && k < START) {
      const tall = geo.lay.height * START > h - 2 * marginY;
      return { k: START, x: inset + w / 2 - geo.lay.x[0] * START, y: tall ? top + marginY : top + (h - geo.lay.height * START) / 2 };
    }
    return { k, x: inset + (w - geo.lay.width * k) / 2, y: top + (h - geo.lay.height * k) / 2 };
  }, [geo, size, inset, insetRight, below, top, bottom]);

  const view = cam ?? home;
  const homeRef = useRef(home);
  homeRef.current = home;
  const centreRef = useRef({ x: 0, y: 0 });
  if (size) centreRef.current = { x: inset + (size.w - inset - insetRight) / 2, y: top + (size.h - top - bottom) / 2 };

  const halo = useMemo(() => (focus ? new Set(focus) : undefined), [focus]);
  const focusKey = focus ? focus.join() : '';
  const clearKey = clear ? `${clear.left} ${clear.right} ${clear.top} ${clear.bottom}` : '';
  useEffect(() => {
    if (!focus || focus.length === 0 || !geo || !size || !view) return;
    const ids = focus.filter(id => id < geo.boxes.length);
    if (ids.length === 0) return;
    const c = clear ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const L = c.left + 16, R = size.w - c.right - 16, T = c.top + 16, B = size.h - c.bottom - 16;
    if (R - L < 80 || B - T < 80) return;
    const l = Math.min(...ids.map(id => geo.lay.x[id] - geo.boxes[id].w / 2)) - 44;
    const r = Math.max(...ids.map(id => geo.lay.x[id] + geo.boxes[id].w / 2)) + 44;
    const t = Math.min(...ids.map(id => geo.lay.y[id])) - 34;
    const b = Math.max(...ids.map(id => geo.lay.y[id])) + 34;
    const k = clamp(Math.min(Math.max(view.k, READABLE), (R - L) / (r - l), (B - T) / (b - t)));
    const mx = (L + R) / 2, my = (T + B) / 2;
    let x = mx - ((mx - view.x) * k) / view.k;
    let y = my - ((my - view.y) * k) / view.k;
    const inSight = x + l * k >= L && x + r * k <= R && y + t * k >= T && y + b * k <= B;
    if (!inSight) {
      x = mx - ((l + r) / 2) * k;
      y = my - ((t + b) / 2) * k;
    }
    if (inSight && k === view.k) return;
    setGliding(true);
    setCam({ k, x, y });
  }, [focusKey, clearKey, geo, size]);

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
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setGliding(false);
      const unit = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) act.zoomAt(...at(e), Math.exp(-e.deltaY * unit * 0.01));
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
      act.zoomAt(...at(g), g.scale / last);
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const c = centreRef.current;
      if (e.key === '+' || e.key === '=') act.zoomAt(c.x, c.y, STEP);
      else if (e.key === '-') act.zoomAt(c.x, c.y, 1 / STEP);
      else if (e.key === '0') setCam(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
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

  const centred = cam === null;
  const zoom = (factor: number) => act.zoomAt(centreRef.current.x, centreRef.current.y, factor);

  return (
    <div
      ref={host}
      className={dragging ? 'stage dragging' : 'stage'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={() => {
        if (!dragged.current) onPick?.(null);
      }}
    >
      <svg className="tree" role="group" aria-label="p-document">
        {drawn && view && (
          <g
            className={centred || gliding ? 'camera centred' : 'camera'}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
          >
            <TreeGraphic
              doc={doc}
              geo={drawn}
              marks={marks}
              evalId={evalId}
              selId={selId}
              halo={halo}
              values={values}
              wave={wave}
              onPick={onPick && (id => {
                if (!dragged.current) onPick(id);
              })}
            />
          </g>
        )}
      </svg>
      <div className="zoom" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
        <button type="button" className="btn small" aria-label="Zoom out" onClick={() => zoom(1 / STEP)}>−</button>
        <span className="zoom-level" aria-live="polite">{view ? Math.round(view.k * 100) : 100}%</span>
        <button type="button" className="btn small" aria-label="Zoom in" onClick={() => zoom(STEP)}>+</button>
        {!centred && <button type="button" className="btn small" onClick={() => setCam(null)}>Centre</button>}
      </div>
    </div>
  );
}
