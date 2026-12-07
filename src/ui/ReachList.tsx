import type { Dia } from '../core/formula';
import { formTex } from '../core/tex';
import { Tex } from './Tex';

export interface ReachItem {
  color: string;
  dia: Dia;
  at: string | null;
  a: boolean;
  b: boolean;
  way: boolean;
}

function says(r: ReachItem): string {
  if (r.dia.t === 'dia') return r.a ? 'a target' : r.way ? 'on the way to a target' : 'not in the reach';
  if (r.a || r.b) {
    const which = r.a && r.b ? 'a target of both paths' : r.a ? 'a target of the first path' : 'a target of the second path';
    return r.way ? which : `${which}, in no pair`;
  }
  return r.way ? 'on the way to a target' : 'not in the reach';
}

export function ReachList({ items }: { items: ReachItem[] }) {
  return (
    <div className="sub-rows reach-rows">
      {items.map((r, i) => (
        <div key={i} className="sub-row keyed" style={{ '--reach': r.color } as React.CSSProperties}>
          <span className="sub-form">
            <Tex src={formTex(r.dia)} />
            {r.at !== null && (
              <span className="sub-at">
                {' '}
                at <Tex src={r.at} />
              </span>
            )}
          </span>
          <span className="sub-value">
            <span className={r.a || r.b || r.way ? 'sub-says' : 'sub-says off'}>{says(r)}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
