import { useEffect, useRef, useState } from 'react';
import type { Doc } from '../core/pdoc';
import type { Geometry } from './Tree';

const DURATION = 280;
const ease = (t: number) => 1 - (1 - t) ** 3;

interface Place {
  x: number;
  y: number;
  at: number;
  a: number;
}

function continues(before: Doc, now: Doc): number[] {
  const was = new Array<number>(now.nodes.length).fill(-1);
  const key = (d: Doc, id: number) => `${d.nodes[id].kind} ${d.nodes[id].label}`;
  const pair = (a: number, b: number) => {
    was[b] = a;
    const A = before.nodes[a].children;
    const B = now.nodes[b].children;
    const n = A.length;
    const m = B.length;
    const same = (i: number, j: number) => key(before, A[i]) === key(now, B[j]);
    const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) L[i][j] = same(i, j) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
    let gapA: number[] = [];
    let gapB: number[] = [];
    const close = () => {
      if (gapA.length === gapB.length) gapA.forEach((x, k) => pair(x, gapB[k]));
      gapA = [];
      gapB = [];
    };
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (same(i, j)) {
        close();
        pair(A[i++], B[j++]);
      } else if (L[i + 1][j] >= L[i][j + 1]) gapA.push(A[i++]);
      else gapB.push(B[j++]);
    }
    gapA.push(...A.slice(i));
    gapB.push(...B.slice(j));
    close();
  };
  pair(0, 0);
  return was;
}

export function useMotion(doc: Doc, geo: Geometry | null): Geometry | null {
  const run = useRef<{ geo: Geometry; from: Place[]; t: number } | null>(null);
  const drawn = useRef<{ doc: Doc; places: Place[] } | null>(null);
  const [, redraw] = useState(0);

  if (geo && run.current?.geo !== geo) {
    const { lay } = geo;
    const to = (i: number, a: number): Place => ({ x: lay.x[i], y: lay.y[i], at: lay.probAt[i], a });
    const prev = drawn.current;
    let from = doc.nodes.map((_, i) => to(i, 1));
    if (prev && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const was = continues(prev.doc, doc);
      from = doc.nodes.map((n, i) => {
        if (was[i] >= 0) return prev.places[was[i]];
        let v = n.parent;
        while (v >= 0 && was[v] < 0) v = doc.nodes[v].parent;
        return v >= 0 ? { ...prev.places[was[v]], at: lay.probAt[i], a: 0 } : to(i, 0);
      });
    }
    const moves = from.some((p, i) => Math.abs(p.x - lay.x[i]) + Math.abs(p.y - lay.y[i]) > 0.01 || p.a < 1 || p.at !== lay.probAt[i]);
    run.current = { geo, from, t: moves ? 0 : 1 };
  }

  useEffect(() => {
    const r = run.current;
    if (!r || r.t >= 1) return;
    let id = 0;
    let start = 0;
    const step = (now: number) => {
      start ||= now;
      r.t = Math.min(1, (now - start) / DURATION);
      redraw(k => k + 1);
      if (r.t < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [geo]);

  if (!geo) return null;
  const r = run.current!;
  const e = ease(r.t);
  const mix = (a: number, b: number) => a + (b - a) * e;
  const places = r.from.map((p, i): Place => ({
    x: mix(p.x, geo.lay.x[i]),
    y: mix(p.y, geo.lay.y[i]),
    at: mix(p.at, geo.lay.probAt[i]),
    a: mix(p.a, 1),
  }));
  drawn.current = { doc, places };
  if (r.t >= 1) return geo;
  return {
    boxes: geo.boxes,
    lay: { ...geo.lay, x: places.map(p => p.x), y: places.map(p => p.y), probAt: places.map(p => p.at) },
    alpha: places.map(p => p.a),
  };
}
