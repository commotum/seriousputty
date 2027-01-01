import { useId, useLayoutEffect, useRef, useState } from "react";
import { shapeKey, toggle, type Rank, type ShapePlan, type Shapes } from "./shape";
import { ShapeGallery } from "./Gallery";
import { Shape } from "./Figures";
import { revealInPane } from "./Disclosure";
import "./shape.css";

function Inspect({id, field, toggleShape, includeAll}: {
  id: string; field: Shapes; toggleShape: (key: string) => void; includeAll: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const {total, excluded} = field;
  useLayoutEffect(() => {
    const node = panel.current!;
    const trigger = document.getElementById(id+"-trigger")!;
    const section = node.parentElement!;
    revealInPane(section);
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      trigger.click();
      trigger.focus({preventScroll:true});
      revealInPane(trigger);
    }
    section.addEventListener("keydown", dismiss);
    if (trigger.matches(":focus-visible")) node.querySelector<HTMLButtonElement>(".b-shape-card")?.focus({preventScroll:true});
    return () => section.removeEventListener("keydown", dismiss);
  }, [id]);
  return <div className="b-inspect" id={id} ref={panel} role="region" aria-labelledby={id+"-trigger"}>
    <ShapeGallery total={total} header={<>
      <span>{field.count.toLocaleString("en-US")} of {total.toLocaleString("en-US")} included</span>
      <button type="button" className="b-tag" disabled={!excluded.size} onClick={includeAll}>Include all</button>
    </>}>
      {(index,tabIndex) => {
        const shape = field.shapeAt(index);
        const key = shapeKey(shape);
        const selected = !excluded.has(key);
        return <button type="button" className="b-shape-card" key={key} data-index={index} tabIndex={tabIndex}
          aria-pressed={selected} title={(selected ? "Exclude " : "Include ") + key}
          onClick={() => toggleShape(key)}>
          <Shape values={shape} scale={field.scale} />
          <span>{shape.join(" × ")}</span>
        </button>;
      }}
    </ShapeGallery>
  </div>;
}

export function GeneratedShapes({plan, excluded, change}: {
  plan: ShapePlan; excluded: string[]; change: (next: string[]) => void;
}) {
  const [active, setActive] = useState<Rank | null>(null);
  const panelId = useId();
  // A scalar has no length choices to inspect.
  const fields = plan.fields.filter(f => f.rank);
  const field = fields.find(f => f.rank === active);
  if (!fields.length) return null;

  return <section className="b-shapes" aria-label="Generated shapes">
    <div className="b-shapes-head">
      <h2 className="ll-heading-6">Preview</h2>
      <div className="b-tags" aria-live="polite">
        {fields.map(f => {
          const expanded = f === field;
          const count = f.count.toLocaleString("en-US");
          return <button key={f.rank} type="button" className="b-tag b-shape-count"
            id={expanded ? panelId+"-trigger" : undefined}
            aria-expanded={expanded} aria-pressed={expanded} aria-controls={expanded ? panelId : undefined}
            aria-label={(expanded ? "Hide " : "Inspect ") + f.rank + "D shapes, " + count + " included"}
            title={(expanded ? "Hide " : "Inspect ") + f.rank + "D shapes"}
            onClick={() => setActive(expanded ? null : f.rank)}>
            {f.rank}D [ {count} ]
          </button>;
        })}
      </div>
    </div>
    {field && <Inspect key={field.rank} field={field} id={panelId}
      toggleShape={key => change(toggle(excluded, key))}
      includeAll={() => change(excluded.filter(key => !field.excluded.has(key)))} />}
  </section>;
}
