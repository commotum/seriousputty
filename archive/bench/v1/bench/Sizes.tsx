import { useEffect, useRef, useState } from "react";
import { axes, groups, parseValues, rangeValues, shapeKey, toggle } from "./space";
import type { Schedule, Shapes, SpatialRank } from "./space";
import { Shape } from "./Figures";

type Update = (next: Schedule) => void;
type Edit = { axis: number; append: boolean };

function AxisLink({ index, linked, onChange }: {index: number; linked: boolean; onChange: () => void}) {
  const label = "Link " + axes[index] + " and " + axes[index + 1];
  return <button type="button" className="b-tag b-link" aria-pressed={linked} aria-label={label}
    title={linked ? "Unlink and restore separate sizes" : label + " to use equal sizes"} onClick={onChange}>
    {axes[index]}
    <svg viewBox="0 0 18 12" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="1.5">
      <path d="M7 3H4a3 3 0 0 0 0 6h3m4-6h3a3 3 0 0 1 0 6h-3"/>
      {linked ? <path d="M5 6h8"/> : <path d="M10 0 8 4m2 4-2 4"/>}
    </svg>
    {axes[index + 1]}
  </button>;
}

function ValueList({ values, name, edit, remove }: {
  values: number[]; name: string; edit: (append: boolean) => void; remove: (n: number) => void;
}) {
  return <div className="b-values">
    <span className="b-axis">{name}</span>
    <div className="b-chips">
      {values.map(n => <button key={n} className="b-tag b-chip"
        title={values.length > 1 ? "Remove " + n : "Edit sizes"}
        aria-label={values.length > 1 ? "Remove " + n + " from " + name : "Edit size " + n}
        onClick={() => values.length > 1 ? remove(n) : edit(false)}><span>{n}</span></button>)}
    </div>
    <button className="b-add" onClick={() => edit(true)} aria-label={"Add " + name + " sizes"}>( + )</button>
    <button className="b-edit" onClick={() => edit(false)} aria-label={"Edit " + name + " sizes"}>Edit</button>
  </div>;
}

function RangeInput({ values, name, append, apply, cancel }: {
  values: number[]; name: string; append: boolean; apply: (next: number[]) => void; cancel: () => void;
}) {
  const [range, setRange] = useState(false);
  const [text, setText] = useState(append ? "" : values.join(", "));
  const [bounds, setBounds] = useState([String(values[0]), String(values.at(-1)), String(Math.max(1, (values[1] ?? values[0]+1) - values[0]))]);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.select(); }, [range]);

  function escape(event: React.KeyboardEvent) {
    if (event.key === "Escape") { event.preventDefault(); cancel(); }
  }
  return <form className="b-editor" onSubmit={event => {
    event.preventDefault();
    try {
      const entered = range ? rangeValues(bounds[0], bounds[1], bounds[2]) : parseValues(text);
      apply(append ? parseValues([...values, ...entered].join(",")) : entered);
    } catch (error) {
      setError((error as Error).message);
    }
  }}>
    <div className="b-modes"><span>{name}</span>
      {["Values", "Range"].map((mode, i) => <button key={mode} className="b-tag" type="button" aria-pressed={Boolean(i) === range}
        onClick={() => { setRange(Boolean(i)); setError(""); }}>{mode}</button>)}
    </div>
    {range ? <div className="b-bounds">
      {["From","To","Step"].map((label, i) => <label key={label}>{label}
        <input onKeyDown={escape} ref={i === 0 ? input : undefined} value={bounds[i]} inputMode="numeric" autoComplete="off"
          onChange={event => setBounds(bounds.map((v,j) => i === j ? event.target.value : v))} />
      </label>)}
    </div> : <input onKeyDown={escape} ref={input} aria-label={name + " values"} value={text} placeholder="5, 10, 15" autoComplete="off"
      onChange={event => setText(event.target.value)} />}
    {error && <span role="alert">{error}</span>}
    <div className="b-actions">
      <button type="submit" className="b-tag" aria-pressed="true">{append ? "Add" : "Apply"}</button>
      <button type="button" onClick={cancel}>Cancel</button>
    </div>
  </form>;
}

export function scaleOf(schedule: Schedule) {
  return Math.max(...groups(schedule).map(g => Math.max(...schedule.axes[g[0]])));
}

// Horizontal scrolling within a batch. The next batch is only generated on demand.
const batchSize = 24;
function ShapeGallery({ field, scale, exclude }: {field: Shapes; scale: number; exclude: (key: string) => void}) {
  const rail = useRef<HTMLDivElement>(null);
  const [batch, setBatch] = useState(0);
  const [edges, setEdges] = useState({ start: true, end: true });
  const first = batch * batchSize;
  const last = Math.min(first + batchSize, field.total);
  const back = first > 0 || !edges.start;
  const next = last < field.total || !edges.end;
  useEffect(() => {
    const track = rail.current!;
    function measure() {
      const start = track.scrollLeft <= 1;
      const end = track.scrollWidth - track.clientWidth - track.scrollLeft < 2;
      setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    track.addEventListener("scroll", measure);
    measure();
    return () => { observer.disconnect(); track.removeEventListener("scroll", measure); };
  }, [last]);
  function move(direction: number) {
    const el = rail.current!;
    if ((direction > 0 && edges.end) || (direction < 0 && edges.start)) {
      setBatch(batch + direction);
      requestAnimationFrame(() => { el.scrollLeft = direction > 0 ? 0 : el.scrollWidth; });
    } else {
      el.scrollBy({ left: direction * el.clientWidth * .86, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }
  return <div className="b-gallery">
    <div className="b-track" ref={rail}>
      {Array.from({ length: last - first }, (_, i) => {
        const shape = field.shapeAt(first + i);
        const id = shapeKey(shape);
        const selected = !field.excluded.has(id);
        return <button className="b-shape-card" key={id} aria-pressed={selected}
          aria-label={shape.join(" × ")} title={(selected ? "Exclude " : "Include ") + id} onClick={() => exclude(id)}>
          <Shape values={shape} scale={scale} />
          <span>{shape.join(" × ")}</span>
        </button>;
      })}
    </div>
    {(back || next) && <div className="b-scroll">
      {field.total > batchSize && <span>{first + 1}–{last} / {field.total.toLocaleString("en-US")}</span>}
      <button aria-label="Previous shapes" disabled={!back} onClick={() => move(-1)}>←</button>
      <button aria-label="Next shapes" disabled={!next} onClick={() => move(1)}>→</button>
    </div>}
  </div>;
}

export function Sizes({rank, schedule, field, update}: {
  rank: SpatialRank; schedule: Schedule; field: Shapes; update: Update;
}) {
  const [editor, setEditor] = useState<Edit | null>(null);
  const sets = groups(schedule);
  function setAxis(index: number, values: number[]) {
    update({ ...schedule, axes: schedule.axes.map((v, i) => index === i ? values : v) });
    setEditor(null);
  }
  return <section className="b-size-row ll-grid" aria-label={rank + "D shapes"}>
    <div className="b-schedule">
      <div className="b-size-heading">
        <h3 className="ll-heading-6">{rank}D</h3>
        <span className="b-muted">[ {field.count}{field.count !== field.total && " / " + field.total} ]</span>
        {schedule.links.map((linked, i) => <AxisLink key={i} index={i} linked={linked} onChange={() => {
          setEditor(null);
          update({ ...schedule, links: schedule.links.map((v,j) => j === i ? !v : v) });
        }} />)}
      </div>
      {sets.map(set => {
        const index = set[0];
        const name = set.map(i => axes[i]).join(" = ");
        const values = schedule.axes[index];
        return editor?.axis === index ?
          <RangeInput key={index + String(editor.append)} name={name} values={values} append={editor.append}
            apply={next => setAxis(index,next)} cancel={() => setEditor(null)} /> :
          <ValueList key={index} name={name} values={values}
            edit={append => setEditor({axis:index,append})} remove={n => setAxis(index,values.filter(v => n !== v))}/>;
      })}
      {field.excluded.size > 0 && <button className="b-edit" onClick={() => update({...schedule,excluded:[]})}>Include all</button>}
    </div>
    <ShapeGallery key={JSON.stringify([schedule.axes,schedule.links])} field={field} scale={scaleOf(schedule)}
      exclude={key => update({...schedule,excluded:toggle(schedule.excluded,key)})} />
  </section>;
}
