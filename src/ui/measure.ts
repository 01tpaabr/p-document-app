import { useEffect, useState } from 'react';
import { clearCache, measureNaturalWidth, prepare } from '@chenglou/pretext';

export const FS = 21;

export const FONT = {
  up: (size = FS) => `${size}px KaTeX_Main`,
  it: (size = FS) => `italic ${size}px KaTeX_Main`,
  math: (size = FS) => `italic ${size}px KaTeX_Math`,
};

const cache = new Map<string, number>();

export function textWidth(text: string, font: string): number {
  if (text === '') return 0;
  const key = `${font}\n${text}`;
  let w = cache.get(key);
  if (w === undefined) {
    w = measureNaturalWidth(prepare(text, font, { whiteSpace: 'pre-wrap' }));
    cache.set(key, w);
  }
  return w;
}

let loading: Promise<void> | null = null;

function loadFonts(): Promise<void> {
  loading ??= Promise.all(
    [FONT.up(), FONT.it(), FONT.math(), '15px "DM Sans"', '13px "JetBrains Mono"'].map(f =>
      document.fonts.load(f).catch(() => null)),
  ).then(() => {
    cache.clear();
    clearCache();
  });
  return loading;
}

export function useFonts(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    loadFonts().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}
