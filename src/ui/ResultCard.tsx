import type { Doc } from '../core/pdoc';
import type { DiamondResult, Evaluation } from '../core/mc';
import { fmt } from '../core/rational';
import { exprTex, labelTex, nodeTex, pathTex, setTex } from '../core/tex';
import { Tex } from './Tex';

interface Props {
  doc: Doc;
  evalId: number;
  evaluation: Evaluation | null;
  problems: string[];
  shown: number;
  onShow: (i: number) => void;
}

function SetLine({ head, items }: { head: string; items: string[] }) {
  if (items.length === 0) return <div><Tex src={`${head} = \\varnothing`} /></div>;
  return (
    <div className="setline">
      {items.map((item, i) => (
        <Tex
          key={i}
          src={`${i === 0 ? `${head} = \\{` : ''}${item}${i === items.length - 1 ? '\\}' : ','}`}
        />
      ))}
    </div>
  );
}

function Block({ doc, x, r }: { doc: Doc; x: string; r: DiamondResult }) {
  const d = r.dia;
  const node = (id: number) => nodeTex(doc, id);
  const pair = ([y, z]: [number, number]) => `(${node(y)},${node(z)})`;
  const value = fmt(r.prob);
  const expr = r.expr && r.expr.k !== 'num' && r.expr.k !== 'one' ? exprTex(r.expr) : null;
  const event = d.t === 'dia' ? '\\alpha' : `\\alpha${d.t === 'eq' ? '=' : '\\neq'}_{${labelTex(d.e)}}\\beta`;
  return (
    <>
      <SetLine head={`\\mathrm{Target}(\\alpha,${x})`} items={r.targetsA.map(node)} />
      {d.t !== 'dia' && (
        <>
          <SetLine head={`\\mathrm{Target}(\\beta,${x})`} items={r.targetsB.map(node)} />
          <SetLine
            head={`\\mathrm{${d.t === 'eq' ? 'Pairs' : 'PairsDifferent'}}(\\alpha,\\beta,${labelTex(d.e)},${x})`}
            items={r.pairs.map(pair)}
          />
          {r.separated.length > 0 && (
            <div>
              A <Tex src="\mathrm{mux}" /> node separates <Tex src={setTex(r.separated.map(pair))} />.
            </div>
          )}
        </>
      )}
      <div>
        <Tex
          src={
            `\\Pr\\bigl(\\tilde{\\mathcal{P}}\\in R_{${event}}(${x})\\bigr)` +
            (expr && expr.length <= 90 ? ` = ${expr}` : '') +
            ` ${value.exact ? '=' : '\\approx'} ${value.text} \\;${r.holds ? '\\ge' : '<'}\\; ${d.qText}`
          }
        />
      </div>
    </>
  );
}

export function ResultCard({ doc, evalId, evaluation, problems, shown, onShow }: Props) {
  if (!evaluation) {
    return (
      <div className="rb outline">
        <div className="h">Result</div>
        <div className="result">
          <div>The formula is not evaluated, because this is not a p-document of Definition 1.</div>
          {problems.map((p, i) => <div key={i}>{p}</div>)}
        </div>
      </div>
    );
  }
  const x = nodeTex(doc, evalId);
  const many = evaluation.diamonds.length > 1;
  return (
    <div className="rb outline">
      <div className="h">Result</div>
      <div className="result">
        {evaluation.props.length > 0 && (
          <SetLine head={`V(${x})`} items={[...doc.nodes[evalId].props].map(labelTex)} />
        )}
        {evaluation.diamonds.map((r, i) => (
          <div key={i} className={many ? 'block' : undefined}>
            {many && (
              <div className="block-head">
                <span>
                  <Tex src={`\\alpha=${pathTex(r.dia.a)}`} />
                  {r.dia.t !== 'dia' && <>, <Tex src={`\\beta=${pathTex(r.dia.b)}`} /></>}
                </span>
                {i === shown ? (
                  <span className="tag">on the tree</span>
                ) : (
                  <button type="button" className="link" onClick={() => onShow(i)}>show on the tree</button>
                )}
              </div>
            )}
            <Block doc={doc} x={x} r={r} />
          </div>
        ))}
        <div className="verdict">
          <span className={evaluation.holds ? 'chip' : 'chip fails'}>{evaluation.holds ? 'holds' : 'fails'}</span>
          <Tex src={`\\mathfrak{M},${x}${evaluation.holds ? '\\models' : '\\not\\models'}\\varphi`} />
        </div>
      </div>
    </div>
  );
}
