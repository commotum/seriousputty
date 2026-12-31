import { useState } from "react";
import type { Plan, Rank, Space, SpatialRank, Shapes } from "./space";
import { shapeKey } from "./space";
import { Shape, Edge } from "./Figures";
import { scaleOf } from "./Sizes";

const pageSize = 24;

function pageRows(fields: Shapes[], page: number) {
  const rows: { field: Shapes; shape: number[] }[] = [];
  let skip = page * pageSize;
  for (const field of fields) {
    if (skip >= field.count) { skip -= field.count; continue; }
    // Each excluded shape shifts subsequent items left by one place.
    const origin = field.excluded.size ? 0 : skip;
    if (origin) skip = 0;
    for (let i = origin; i < field.total; i++) {
      const shape = field.shapeAt(i);
      if (field.excluded.has(shapeKey(shape))) continue;
      if (skip) { skip--; continue; }
      rows.push({field, shape});
      if (rows.length === pageSize) return rows;
    }
  }
  return rows;
}

export function Review({space, plan, download}: {space: Space; plan: Plan; download: () => void}) {
  const [filter, setRank] = useState<Rank | null>(null);
  const rank = plan.fields.some(f => f.rank === filter) ? filter : null;
  const [page, setPage] = useState(0);
  const fields = plan.fields.filter(f => rank === null || rank === f.rank);
  const total = fields.reduce((n, f) => n + f.count, 0);
  const index = Math.max(0,Math.min(page, Math.ceil(total / pageSize) - 1));
  return <section className="b-review">
    <div className="b-head ll-container ll-grid">
      <h1 className="ll-heading-6">Environments</h1>
      <div className="b-tags">
        {[null,...plan.fields.map(f => f.rank)].map(r =>
          <button key={r ?? "all"} className="b-tag" aria-pressed={r === rank}
            onClick={() => { setRank(r); setPage(0); }}>{r === null ? "All" : r + "D"}</button>)}
      </div>
      <button className="b-download b-tag" disabled={!plan.environments} onClick={download}>Download JSON ↓</button>
    </div>
    {total > pageSize && <div className="b-pager ll-container">
      <button disabled={!index} onClick={() => setPage(index - 1)}>← Previous</button>
      <span>{index * pageSize + 1}–{Math.min((index+1)*pageSize,total)} / {total}</span>
      <button disabled={(index + 1)*pageSize >= total} onClick={() => setPage(index + 1)}>Next →</button>
    </div>}
    {!total && <p className="ll-container ll-body-md">Select a rank and include a shape to review.</p>}
    {pageRows(fields,index).map(({field,shape}) => <div className="b-result ll-container ll-grid" key={shapeKey(shape)}>
      <div className="b-spec">
        <Shape values={shape} scale={field.rank ? scaleOf(space.sizes[field.rank as SpatialRank]) : 1}/>
        <div><span>{field.rank}D</span>
          <h2 className="ll-heading-6">{shape.length ? shape.join(" × ") : "Scalar"}</h2></div>
      </div>
      <div className="b-policies">
        {!field.policies.length && <span>Select a boundary</span>}
        {field.policies.map(b => <div key={b ?? "none"}>
          {b ? <><Edge policy={b} fixed={space.fixed} /><span>{b}{b === "Fixed" ? " " + space.fixed : ""}</span></>
            : <span>No spatial boundary</span>}
        </div>)}
      </div>
    </div>)}
  </section>;
}
