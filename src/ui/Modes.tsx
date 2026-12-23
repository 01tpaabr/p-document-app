interface Props {
  mode: 'calls' | 'lines';
  onMode: (mode: 'calls' | 'lines') => void;
}

export function Modes({ mode, onMode }: Props) {
  return (
    <div className="mc-modes" role="group" aria-label="How the steps go">
      <button type="button" className={mode === 'calls' ? 'on' : ''} aria-pressed={mode === 'calls'} title="One step for each call of the main procedures" onClick={() => mode !== 'calls' && onMode('calls')}>
        Call by call
      </button>
      <button type="button" className={mode === 'lines' ? 'on' : ''} aria-pressed={mode === 'lines'} title="One step for each line of the pseudocode" onClick={() => mode !== 'lines' && onMode('lines')}>
        Line by line
      </button>
    </div>
  );
}
