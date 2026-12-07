import { useEffect, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function useGrowingHeight(ref: React.RefObject<HTMLElement | null>, key: string) {
  const seen = useRef<{ key: string; height: number } | null>(null);
  const running = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = seen.current;
    if (before?.key === key && running.current) return;
    running.current?.cancel();
    running.current = null;
    const height = el.offsetHeight;
    seen.current = { key, height };
    if (!before || before.key === key || before.height === height || !el.classList.contains('float-card') || still()) return;
    if (el.scrollHeight <= height + 1) el.style.overflow = 'hidden';
    const m = el.animate([{ height: `${before.height}px` }, { height: `${height}px` }], { duration: 240, easing: 'cubic-bezier(.2, .7, .2, 1)' });
    running.current = m;
    const done = () => {
      el.style.overflow = '';
      if (running.current === m) running.current = null;
    };
    m.onfinish = done;
    m.oncancel = done;
  });
}

export function closeCard(card: HTMLElement | null, shut: () => void) {
  if (!card || still()) return shut();
  if (card.dataset.closing) return;
  card.dataset.closing = 'true';
  card.style.overflow = 'hidden';
  const m = card.animate(
    [{ height: `${card.offsetHeight}px`, opacity: 1 }, { height: '36px', opacity: 0 }],
    { duration: 200, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' },
  );
  let over = false;
  const done = () => {
    if (over) return;
    over = true;
    delete card.dataset.closing;
    card.style.overflow = '';
    flushSync(shut);
    m.cancel();
  };
  m.onfinish = done;
  m.oncancel = done;
}

const GROUP = '.formula-card, .eval-card, .keys-list';
export function useClickAway(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return;
    let down: { x: number; y: number } | null = null;
    const press = (e: PointerEvent) => {
      const inside = (e.target as Element | null)?.closest?.(GROUP);
      down = inside || e.button !== 0 ? null : { x: e.clientX, y: e.clientY };
    };
    const release = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) latest.current();
      down = null;
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', release, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', release, true);
    };
  }, [open]);
}
