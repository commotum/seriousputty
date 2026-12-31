import { useState } from "react";
import { emptySchedule, ranks, scaleOf, shapeKey, shapePlan, toggle } from "./space";
import type { Schedule, Space, SpatialRank } from "./space";
import { Gallery } from "./Gallery";
import { Shape } from "./Figures";
import { AddSlot, RankPicker, samples } from "./Choices";
import { SizeEditor } from "./SizeEditor";

const batchSize = 24;

function Inspect({rank, schedule, change}: {
  rank: SpatialRank; schedule: Schedule; change: (value: Schedule) => void;
}) {
  const [batch, setBatch] = useState(0);
  const field = shapePlan(rank, schedule);
  const {total, excluded} = field;
  const current = Math.min(batch, Math.max(0, Math.ceil(total / batchSize) - 1));
  const first = current * batchSize;
  const last = Math.min(first + batchSize, total);
  const scale = scaleOf(schedule);
  return <div className="b-inspect">
    {excluded.size > 0 && <button type="button" className="b-tag"
      onClick={() => change({...schedule, excluded:[]})}>Include all</button>}
    <Gallery label="Shapes" page={total > batchSize ? {
      first, last, total, move: direction => setBatch(current + direction),
    } : undefined}>
      {Array.from({length:last-first}, (_,i) => {
        const shape = field.shapeAt(first+i);
        const id = shapeKey(shape);
        const selected = !excluded.has(id);
        return <button type="button" className="b-shape-card" key={id}
          aria-pressed={selected} title={(selected ? "Exclude " : "Include ") + id}
          onClick={() => change({...schedule, excluded:toggle(schedule.excluded,id)})}>
          <Shape values={shape} scale={scale} />
          <span>{shape.join(" × ")}</span>
        </button>;
      })}
    </Gallery>
  </div>;
}

type Props = {
  compact: boolean; expand: () => void; space: Space;
  change: (value: Space, typing?: string) => void;
};

export function ShapeCards({compact, expand, space, change}: Props) {
  const [picking, setPicking] = useState(false);
  const [inspecting, setInspecting] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const selected = ranks.filter((r): r is SpatialRank => !!r && space.ranks.includes(r));
  const cards = selected.flatMap(rank => space.sizes[rank].map((schedule,index) => ({
    rank, schedule, index, id:schedule.order ? String(schedule.order) : rank+"-"+index,
  }))).sort((a,b) => (a.schedule.order ?? 0) - (b.schedule.order ?? 0));
  const current = cards.findIndex(c => c.id === target);
  const detail = cards.find(c => c.id === inspecting);

  function add(rank: SpatialRank) {
    const list = space.sizes[rank];
    const next = space.ranks.includes(rank) ? space.ranks : [...space.ranks,rank];
    setPicking(false);
    setInspecting(null);
    const order = Math.max(0,...Object.values(space.sizes).flat().map(s => s.order ?? 0)) + 1;
    const schedule = {...emptySchedule(rank), order};
    setTarget(String(order));
    change({...space, ranks:next, sizes:{...space.sizes,[rank]:[...list,schedule]}});
  }
  function update(rank: SpatialRank, index: number, schedule: Schedule | null, typing?: string) {
    const list = [...space.sizes[rank]];
    if (schedule) list[index] = schedule;
    else { list.splice(index,1); setInspecting(null); setTarget(null); }
    change({...space, sizes:{...space.sizes,[rank]:list}},typing && rank+"-"+index+"-"+typing);
  }
  return <>
    <Gallery key={compact ? "preview" : "editor"} label="Shape schedules" current={compact ? 0 : picking ? cards.length : current < 0 ? undefined : current}>
      {cards.map(({rank,schedule,index,id}) => {
        const field = shapePlan(rank,schedule);
        const count = field.count.toLocaleString("en-US");
        if (compact) return <button type="button" className="b-option b-sample" key={id}
          aria-label={"Edit " + rank + "D schedule " + (index+1)} onClick={() => { setTarget(id); expand(); }}>
          <Shape values={field.total ? field.shapeAt(0) : samples[rank]}
            scale={field.total ? scaleOf(schedule) : samples[rank][0]} />
          <span className="b-caption">{rank}D [ {count} ]</span>
        </button>;
        return <div className="b-schedule" key={id} role="group" aria-label={rank+"D schedule "+(index+1)}>
          <div className="b-schedule-head">
            <span>{rank}D</span>
            <button type="button" aria-expanded={inspecting === id} disabled={!field.total}
              title="Inspect shapes" onClick={() => setInspecting(inspecting === id ? null : id)}>
              [ {count} {field.count === 1 ? "shape" : "shapes"} ] {field.total ? inspecting === id ? "↑" : "↓" : ""}
            </button>
          </div>
          <button type="button" className="b-remove" aria-label={"Remove "+rank+"D schedule "+(index+1)}
            onClick={() => update(rank,index,null)}>×</button>
          <SizeEditor schedule={schedule} change={(next, typing) => update(rank,index,next,typing)} />
        </div>;
      })}
      {!compact && picking ? <RankPicker options={selected.length ? selected : [1,2,3]}
        choose={rank => { if (rank) add(rank); }} cancel={() => setPicking(false)} /> : <AddSlot label="Add shape schedule" add={() => {
        expand();
        if (selected.length === 1) add(selected[0]);
        else setPicking(true);
      }} />}
    </Gallery>
    {!compact && detail && <Inspect key={detail.id} rank={detail.rank} schedule={detail.schedule}
      change={next => update(detail.rank,detail.index,next)} />}
  </>;
}
