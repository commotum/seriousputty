import { memo, useEffect, useRef, useState } from "react";
import type { Plan, Rank, Shapes } from "./space";
import { boundaryLabel, includedShapes, shapeKey } from "./space";
import { BoundaryDiagram, boundaryMeaning, Shape } from "./Figures";

const batchSize = 24;

function rowsAt(fields: Shapes[], offset: number) {
  const rows: { field: Shapes; shape: number[] }[] = [];
  let skip = offset;
  for (const field of fields) {
    if (skip >= field.count) { skip -= field.count; continue; }
    for (const shape of includedShapes(field, skip, batchSize - rows.length)) rows.push({field, shape});
    if (rows.length === batchSize) break;
    skip = 0;
  }
  return rows;
}

export function Review({plan, download}: {plan: Plan; download: () => void}) {
  const [filter, setRank] = useState<Rank | null>(null);
  const rank = plan.fields.some(f => f.rank === filter) ? filter : null;
  const [batches, setBatches] = useState(1);
  const end = useRef<HTMLDivElement>(null);
  const total = plan.fields.reduce((n, f) => n + (rank === null || f.rank === rank ? f.count : 0), 0);
  const more = batches * batchSize < total;
  useEffect(() => {
    const marker = end.current;
    if (!marker) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setBatches(batches + 1);
    }, {root: marker.closest(".b-page"), rootMargin: "600px 0px"});
    observer.observe(marker);
    return () => observer.disconnect();
  }, [batches, more, rank]);
  return <section className="b-review">
    <div className="b-head ll-container ll-grid">
      <h1 className="ll-heading-6">Environments</h1>
      <div className="b-tags">
        {[null,...new Set(plan.fields.map(f => f.rank))].map(r =>
          <button key={r ?? "all"} className="b-tag" aria-pressed={r === rank}
            onClick={() => { setRank(r); setBatches(1); }}>{r === null ? "All" : r + "D"}</button>)}
      </div>
      <button className="b-download b-tag" disabled={!plan.environments} onClick={download}>Download JSON ↓</button>
    </div>
    {!total && <p className="ll-container ll-body-md">{plan.fields.length ? "Include a shape to review." : "Select a rank and add lengths for spatial ranks."}</p>}
    {Array.from({length:batches}, (_,i) =>
      <Results key={i} plan={plan} rank={rank} offset={i * batchSize} />)}
    {more && <div ref={end} aria-hidden="true" />}
  </section>;
}

function ResultRows({plan, rank, offset}: {plan: Plan; rank: Rank | null; offset: number}) {
  const fields = plan.fields.filter(f => rank === null || rank === f.rank);
  return rowsAt(fields, offset).map(({field,shape}) => <div className="b-result ll-container ll-grid" key={shapeKey(shape)}>
      <div className="b-spec">
        <Shape values={shape} scale={field.scale}/>
        <div><span>{field.rank}D</span>
          <h2 className="ll-heading-6">{shape.length ? shape.join(" × ") : "Scalar"}</h2></div>
      </div>
      <div className="b-policies">
        {!field.policies.length && <span>Add a boundary</span>}
        {field.policies.map(b => <div key={b ? boundaryLabel(b) : "none"} title={b ? boundaryMeaning[b.policy] : undefined}>
          {b ? <>
            <BoundaryDiagram boundary={b} />
            <span>{boundaryLabel(b)}</span>
          </> : <span>No spatial boundary</span>}
        </div>)}
      </div>
    </div>);
}

const Results = memo(ResultRows);
