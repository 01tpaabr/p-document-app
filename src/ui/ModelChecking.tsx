import { useMemo, useState } from 'react';
import type { Doc } from '../core/pdoc';
import type { Form } from '../core/formula';
import { callRun, toCalls, toLines } from '../core/calls';
import { trace } from '../core/trace';
import { ByCall } from './ByCall';
import { LineByLine } from './LineByLine';

interface Props {
  doc: Doc;
  x: number;
  formula: Form;
  onBack: () => void;
}

export function ModelChecking({ doc, x, formula, onBack }: Props) {
  const calls = useMemo(() => callRun(doc, x, formula), [doc, x, formula]);
  const lines = useMemo(() => trace(doc, x, formula), [doc, x, formula]);
  const [at, setAt] = useState<{ mode: 'calls' | 'lines'; step: number }>({ mode: 'calls', step: 0 });
  return at.mode === 'calls' ? (
    <ByCall key="calls" doc={doc} x={x} formula={formula} run={calls} start={at.step} onBack={onBack} onLines={step => setAt({ mode: 'lines', step: toLines(calls, lines, step) })} />
  ) : (
    <LineByLine key="lines" doc={doc} x={x} formula={formula} run={lines} start={at.step} onBack={onBack} onCalls={step => setAt({ mode: 'calls', step: toCalls(calls, lines, step) })} />
  );
}
