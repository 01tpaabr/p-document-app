import { useEffect, useRef, useState } from 'react';

const LEAVES = 300;

export function Swap({ id, className, children }: { id: string | number; className?: string; children: React.ReactNode }) {
  const [shown, setShown] = useState(id);
  const [gone, setGone] = useState<{ id: string | number; node: React.ReactNode } | null>(null);
  const last = useRef<React.ReactNode>(children);
  if (shown !== id) {
    setGone({ id: shown, node: last.current });
    setShown(id);
  }
  last.current = children;

  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => setGone(null), LEAVES);
    return () => window.clearTimeout(t);
  }, [gone]);

  return (
    <span className={className ? `swap ${className}` : 'swap'}>
      {gone && (
        <span key={`out ${gone.id}`} className="swap-out" aria-hidden="true">
          {gone.node}
        </span>
      )}
      <span key={`in ${id}`} className={gone ? 'swap-in' : undefined}>
        {children}
      </span>
    </span>
  );
}
