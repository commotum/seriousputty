import { useState } from "react";
import { Input } from "../site/src/components/forms";
import { axes, groups, parseValues, rangeValues } from "./space";
import type { Schedule } from "./space";

function lengths(values: number[]) {
  const step = values.length > 1 ? Math.max(1, values[1] - values[0]) : 1;
  return {text:values.join(", "), range:false, append:false,
    bounds:[String(values[0] ?? ""), String(values.at(-1) ?? ""), String(step)]};
}

function AxisInput({name, values, change}: {
  name: string; values: number[]; change: (next: number[], typing: boolean) => void;
}) {
  const [entry, setEntry] = useState(() => lengths(values));
  const [last, setLast] = useState(values);
  const [error, setError] = useState("");
  // Reset the text on undo or resume without disturbing a number being typed.
  if (last !== values && last.join() !== values.join()) {
    setLast(values);
    setEntry(lengths(values));
    setError("");
  }
  function update(next: typeof entry, typing = true) {
    setEntry(next);
    setError("");
    try {
      const [from, to, step] = next.bounds;
      const list = !next.range || next.append ? next.text.trim().replace(/,$/, "") : "";
      const range = next.range && (from || to) ? rangeValues(from, to, step) : [];
      const raw = [list, ...range].join(" ").trim();
      const parsed = raw ? parseValues(raw) : [];
      setLast(parsed);
      change(parsed, typing);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return <div className="b-axis" role="group" aria-label={name} onKeyDown={event => {
    if (!(event.target instanceof HTMLInputElement)) return;
    if (event.key === "Escape") { setEntry(lengths(values)); setError(""); event.target.blur(); }
    if (event.key === "Enter" && !error) event.target.blur();
  }}>
    <div className="b-axis-line">
      <span>{name}</span>
      {entry.range ? <div className="b-bounds">
        {["From","To","Step"].map((label,i) => <label key={label}>{label}
          <Input className="ll-pitchdeck-label" inputMode="numeric" autoComplete="off" aria-label={name+" "+label}
            value={entry.bounds[i]} onChange={e => update({...entry,
              bounds:entry.bounds.map((v,j) => i === j ? e.target.value : v)})} />
        </label>)}
      </div> :
        <Input className="ll-pitchdeck-label" value={entry.text} aria-label={name+" values"} placeholder="5, 10, 15"
          autoComplete="off" onChange={e => update({...entry,text:e.target.value})} />}
      <button type="button" className="b-mode" aria-label={name + (entry.range ? " values" : " range")}
        onClick={() => {
          if (entry.range) { setEntry(lengths(values)); setError(""); }
          else {
            const next = lengths(values);
            next.range = true;
            // Keep existing lengths until the range itself has been entered.
            if (values.length) { next.bounds = ["","","1"]; next.append = true; }
            setEntry(next);
            setError("");
          }
        }}>{entry.range ? "Values" : "Range"}</button>
    </div>
    {entry.range && entry.text && <button type="button" className="b-mode b-append"
      aria-pressed={entry.append} onClick={() => update({...entry,append:!entry.append}, false)}>
      Add to existing values
    </button>}
    {error && <span className="b-size-error" role="alert">{error}</span>}
  </div>;
}

export function SizeEditor({schedule, change}: {
  schedule: Schedule; change: (next: Schedule, typing?: string) => void;
}) {
  return <>
    <div className="b-axes">
      {groups(schedule).map(group => {
        const index = group[0];
        const name = group.map(i => axes[i]).join("=");
        return <AxisInput key={index} name={name} values={schedule.axes[index]}
          change={(values, typing) => change({...schedule,
            axes:schedule.axes.map((v,i) => i === index ? values : v)}, typing ? name : undefined)} />;
      })}
    </div>
    <div className="b-links">
      {schedule.links.map((linked,i) => <button key={i} type="button" className="b-mode"
        aria-label={"Link " + axes[i] + " and " + axes[i+1]} aria-pressed={linked}
        title={linked ? "Unlink and restore separate sizes" : "Use equal sizes"}
        onClick={() => change({...schedule,links:schedule.links.map((v,j) => i === j ? !v : v)})}>
        {axes[i]}
        <svg viewBox="0 0 18 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M7 3H4a3 3 0 0 0 0 6h3m4-6h3a3 3 0 0 1 0 6h-3"/>
          {linked ? <path d="M5 6h8"/> : <path d="M10 0 8 4m2 4-2 4"/>}
        </svg>
        {axes[i+1]}
      </button>)}
    </div>
  </>;
}
