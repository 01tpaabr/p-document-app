import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { parseFormula } from '../core/formula';
import { formTex } from '../core/tex';
import { Tex } from './Tex';
import { FormulaField } from './FormulaField';
import { ChevronUpIcon, KeysIcon } from './icons';
import { closeCard, useClickAway, useGrowingHeight } from './cardMotion';
import { Swap } from './Swap';

interface Props {
  src: string;
  onSrc: (s: string) => void;
  example: string | null;
  onOpen?: (open: boolean) => void;
}

const KEYS: [string, string][] = [
  ['down', '↓'],
  ['|', '∪'],
  ['! or ~', '¬'],
  ['&', '∧'],
  ['< and >', '⟨ and ⟩'],
  ['!=', '≠'],
];
const WRITTEN: [string, string][] = [
  ['A threshold', '>_0.5'],
  ['A data test', '=_e or !=_e'],
];
const SPACE = 'A space after =_e, before down';

const WIDTH = 440;
const roomFor = (windowWidth: number) => windowWidth - (windowWidth >= 560 ? 84 : 32);

export function FormulaEditor({ src, onSrc, example, onOpen }: Props) {
  const [open, setOpen] = useState(false);
  useEffect(() => onOpen?.(open), [open, onOpen]);
  const [keys, setKeys] = useState(false);
  const tapped = useRef<boolean | null>(null);
  useEffect(() => {
    if (!keys) return;
    const away = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && !(e.target as Element | null)?.closest?.('.keys-btn, .keys-list')) setKeys(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [keys]);
  const keysId = useId();
  const card = useRef<HTMLElement>(null);
  const [size, setSize] = useState<{ width: number; cut: boolean } | null>(null);
  const [need, setNeed] = useState(0);
  const onNeed = useCallback((width: number) => setNeed(width), []);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  const parse = useMemo(() => parseFormula(src), [src]);
  const empty = src.trim() === '';
  const last = useRef(parse.ok ? parse.form : null);
  if (parse.ok) last.current = parse.form;
  else if (empty) last.current = null;
  const shown = last.current;
  const tex = shown ? `\\varphi \\;=\\; ${formTex(shown)}` : '\\varphi';
  const warning = !parse.ok && !empty;

  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    (open ? input.current : opener.current)?.focus({ preventScroll: true });
    if (open && input.current) input.current.setSelectionRange(input.current.value.length, input.current.value.length);
  }, [open]);

  useGrowingHeight(card, `${open} ${warning}`);

  useLayoutEffect(() => {
    if (!open) return;
    const fit = () => {
      const el = card.current;
      if (!el) return;
      const style = getComputedStyle(el);
      const around = el.offsetWidth - el.clientWidth + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const want = Math.ceil(need + around + 4);
      const room = roomFor(window.innerWidth);
      const width = Math.max(Math.min(WIDTH, room), Math.min(want, room));
      const cut = want > room;
      setSize(was => (was && was.width === width && was.cut === cut ? was : { width, cut }));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open, need]);

  const show = () => {
    refocus.current = true;
    if (example !== null) onSrc(example);
    setOpen(true);
  };
  const hide = (focus = true) => {
    refocus.current = focus;
    setKeys(false);
    closeCard(card.current, () => setOpen(false));
  };
  useClickAway(open, () => hide(false));

  return (
    <aside
      ref={card}
      className={open ? `float-card formula-card${size?.cut ? ' cut' : ''}` : 'formula-card shut'}
      style={open && size ? { width: size.width } : undefined}
      aria-label="Formula"
      onKeyDown={e => {
        if (e.key === 'Escape' && open) hide();
      }}
    >
      {!open ? (
        <button ref={opener} type="button" className="icon-btn phi-btn" aria-expanded={false} aria-label="Show the formula" title="Formula" onClick={show}>
          <span className="phi-tex">
            <Swap id={tex}>
              <Tex src={tex} />
            </Swap>
          </span>
        </button>
      ) : (
        <>
          <div className="card-head">
            <span className="h">Formula</span>
            <button
              type="button"
              className="icon-btn card-toggle keys-btn"
              aria-label="Keys"
              aria-describedby={keys ? keysId : undefined}
              onMouseEnter={() => setKeys(true)}
              onMouseLeave={() => setKeys(false)}
              onFocus={() => setKeys(true)}
              onBlur={() => setKeys(false)}
              onPointerDown={e => {
                tapped.current = e.pointerType === 'mouse' ? null : keys;
              }}
              onClick={() => {
                setKeys(tapped.current === null ? true : !tapped.current);
                tapped.current = null;
              }}
            >
              <KeysIcon />
            </button>
            <button type="button" className="icon-btn card-toggle" aria-expanded aria-label="Collapse the formula" title="Collapse" onClick={() => hide()}>
              <ChevronUpIcon />
            </button>
          </div>
          <FormulaField text={src} onText={onSrc} errorAt={warning ? parse.pos : null} input={input} onNeed={onNeed} />
          {warning && (
            <p className="note" role="alert">
              {parse.message}
            </p>
          )}
          {keys && (
            <div id={keysId} className="keys-list" role="tooltip">
              <ul>
                {KEYS.map(([key, symbol]) => (
                  <li key={key}>
                    <kbd>{key}</kbd> for {symbol}
                  </li>
                ))}
                {WRITTEN.map(([what, how]) => (
                  <li key={what}>
                    {what} is written <kbd>{how}</kbd>
                  </li>
                ))}
                <li>{SPACE}</li>
              </ul>
            </div>
          )}
        </>
      )}
    </aside>
  );
}
