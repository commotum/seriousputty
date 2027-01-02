import { axesLabel, boundaryLabel, type Plan } from "./space";
import { AxisDiagram, BoundaryDiagram, boundaryMeaning } from "./Figures";

export function Review({plan, download}: {plan: Plan; download: () => void}) {
  return <section className="b-review">
    <div className="b-head ll-container ll-grid">
      <h1 className="ll-heading-6">Spaces</h1>
      <button className="b-download b-tag" disabled={!plan.count} onClick={download}>Download JSON ↓</button>
    </div>
    {!plan.fields.length && <p className="ll-container ll-body-md">Choose axes to review your spaces.</p>}
    {plan.fields.map(({axes, boundaries}) => <div className="b-result ll-container ll-grid" key={axes}>
      <div className="b-spec">
        <AxisDiagram axes={axes} size="review" />
        <div><span>{axes === "v" ? "Vertices" : "Cartesian"}</span>
          <h2 className="ll-heading-6">{axesLabel(axes)}</h2></div>
      </div>
      <div className="b-policies">
        {!boundaries.length && <span>Add a boundary</span>}
        {boundaries.map(b => <div key={b ? boundaryLabel(b) : "none"} title={b ? boundaryMeaning[b.policy] : undefined}>
          {b ? <>
            <BoundaryDiagram boundary={b} />
            <span>{boundaryLabel(b)}</span>
          </> : <span>{axes === "v" ? "Unknown vertices raise an error" : "No spatial boundary"}</span>}
        </div>)}
      </div>
    </div>)}
  </section>;
}
