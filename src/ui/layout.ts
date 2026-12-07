import type { Doc } from '../core/pdoc';

export interface Extent {
  wl: number;
  wr: number;
}

export interface TreeLayout {
  x: number[];
  y: number[];
  width: number;
  height: number;
  probAt: number[];
}

export const PROB_DX = 10;
export const PROB_DY = 6;

const OPT = {
  level: 80,
  levelStep: 8,
  levelSoft: 200,
  levelMax: 480,
  gap: 40,
  marginX: 44,
  marginY: 30,
  half: 17,
};

const NEAR = [0.6, 0.66, 0.72, 0.54];
const AT = [...NEAR, 0.78, 0.84, 0.48];

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });
const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function crosses(ax: number, ay: number, bx: number, by: number, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  for (const [p, q] of [[-dx, ax - r.x0], [dx, r.x1 - ax], [-dy, ay - r.y0], [dy, r.y1 - ay]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function layoutTree(
  doc: Doc,
  extent: (id: number) => Extent,
  probWidth: (id: number) => number,
  probHeight: number,
): TreeLayout {
  const { nodes } = doc;
  const rel = new Array<number>(nodes.length).fill(0);

  const place = (v: number): { L: number[]; R: number[] } => {
    const kids = nodes[v].children;
    const e = extent(v);
    if (kids.length === 0) return { L: [-e.wl], R: [e.wr] };
    const subs = kids.map(place);
    const n = kids.length;
    const sep = subs.map((A, a) => subs.map((B, b) => {
      if (b <= a) return 0;
      let s = -Infinity;
      for (let d = 0; d < Math.min(A.R.length, B.L.length); d++) s = Math.max(s, A.R[d] + OPT.gap - B.L[d]);
      if (b === a + 1) {
        const w = Math.max(probWidth(kids[a]), probWidth(kids[b]));
        if (w > 0) s = Math.max(s, (w + PROB_DX + 14) / NEAR[0]);
      }
      return s;
    }));
    const lo = new Array<number>(n).fill(0);
    for (let j = 1; j < n; j++) for (let i = 0; i < j; i++) lo[j] = Math.max(i === 0 ? -Infinity : lo[j], lo[i] + sep[i][j]);
    const hi = lo.slice();
    for (let i = n - 2; i >= 0; i--) {
      hi[i] = Infinity;
      for (let j = i + 1; j < n; j++) hi[i] = Math.min(hi[i], hi[j] - sep[i][j]);
    }
    const offs = lo.slice();
    for (let j = 1; j < n - 1; j++) {
      offs[j] = Math.min((lo[n - 1] * j) / (n - 1), hi[j]);
      for (let i = 0; i < j; i++) offs[j] = Math.max(offs[j], offs[i] + sep[i][j]);
    }
    const accL: number[] = [];
    const accR: number[] = [];
    subs.forEach((sub, i) => {
      for (let d = 0; d < sub.R.length; d++) {
        accR[d] = d < accR.length ? Math.max(accR[d], offs[i] + sub.R[d]) : offs[i] + sub.R[d];
        accL[d] = d < accL.length ? Math.min(accL[d], offs[i] + sub.L[d]) : offs[i] + sub.L[d];
      }
    });
    const mid = (offs[0] + offs[offs.length - 1]) / 2;
    kids.forEach((c, i) => (rel[c] = offs[i] - mid));
    const fan = (OPT.half + 5) / OPT.level;
    const first = (offs[0] - mid) * fan;
    const last = (offs[offs.length - 1] - mid) * fan;
    return { L: [Math.min(-e.wl, first), ...accL.map(a => a - mid)], R: [Math.max(e.wr, last), ...accR.map(a => a - mid)] };
  };

  const outline = place(0);
  const left = Math.min(...outline.L);
  const right = Math.max(...outline.R);
  const x = new Array<number>(nodes.length).fill(0);
  const byDepth: number[][] = [];
  for (const n of nodes) {
    x[n.id] = n.parent < 0 ? OPT.marginX - left : x[n.parent] + rel[n.id];
    (byDepth[n.depth] ??= []).push(n.id);
  }

  const probAt = new Array<number>(nodes.length).fill(AT[0]);
  const box = (id: number, yc: number): Rect => {
    const e = extent(id);
    return { x0: x[id] - e.wl, x1: x[id] + e.wr, y0: yc - OPT.half, y1: yc + OPT.half };
  };
  const probRect = (c: number, at: number, drop: number): Rect => {
    const v = nodes[c].parent;
    const px = x[v] + (x[c] - x[v]) * at;
    const py = drop * at;
    const w = probWidth(c);
    const toLeft = x[c] < x[v] - 0.5;
    const x0 = toLeft ? px - PROB_DX - w : px + PROB_DX;
    return { x0, x1: x0 + w, y0: py - PROB_DY - probHeight, y1: py - PROB_DY + 1 };
  };

  const tryDrop = (upper: number[], lower: number[], drop: number, ats: number[]): Map<number, number> | null => {
    const boxes = [...upper.map(id => ({ id, r: box(id, 0) })), ...lower.map(id => ({ id, r: box(id, drop) }))];
    const edges = lower.map(c => ({ c, v: nodes[c].parent }));
    const edgeCrosses = (e: { c: number; v: number }, r: Rect) => crosses(x[e.v], 0, x[e.c], drop, r);
    for (const e of edges) {
      for (const b of boxes) if (b.id !== e.v && b.id !== e.c && edgeCrosses(e, grow(b.r, 3))) return null;
    }
    const placed: Rect[] = [];
    const chosen = new Map<number, number>();
    for (const v of upper) {
      const kids = nodes[v].children.filter(c => probWidth(c) > 0);
      if (kids.length === 0) continue;
      const at = ats.find(a => {
        const rects = kids.map(c => probRect(c, a, drop));
        return rects.every((r, i) =>
          boxes.every(b => !overlap(r, grow(b.r, 2))) &&
          edges.every(e => e.c === kids[i] || !edgeCrosses(e, grow(r, 3))) &&
          placed.every(p => !overlap(r, grow(p, 3))) &&
          rects.every((q, j) => j <= i || !overlap(r, grow(q, 3))));
      });
      if (at === undefined) return null;
      chosen.set(v, at);
      placed.push(...kids.map(c => probRect(c, at, drop)));
    }
    return chosen;
  };

  const y = new Array<number>(nodes.length).fill(OPT.marginY);
  let height = OPT.marginY;
  for (let d = 0; d + 1 < byDepth.length; d++) {
    let drop = OPT.level;
    let chosen: Map<number, number> | null = null;
    for (const [ats, max] of [[NEAR, OPT.levelSoft], [AT, OPT.levelMax]] as const) {
      drop = OPT.level;
      chosen = tryDrop(byDepth[d], byDepth[d + 1], drop, [...ats]);
      while (!chosen && drop < max) {
        drop += OPT.levelStep;
        chosen = tryDrop(byDepth[d], byDepth[d + 1], drop, [...ats]);
      }
      if (chosen) break;
    }
    height += drop;
    for (const c of byDepth[d + 1]) {
      y[c] = height;
      probAt[c] = chosen?.get(nodes[c].parent) ?? AT[0];
    }
  }

  return { x, y, width: right - left + 2 * OPT.marginX, height: height + OPT.marginY, probAt };
}
