import { useState } from "react";
import { emptySchedule, ranks, scaleOf, shapeKey, shapePlan, toggle } from "./space";
import type { Schedule, Space, SpatialRank } from "./space";
import { Gallery } from "./Gallery";
import { Shape } from "./Figures";
import { AddSlot, RankPicker, samples } from "./Choices";
import { useCards, type CardRow } from "./Cards";
import { SizeEditor } from "./SizeEditor";

function Inspect({rank, schedule, change}: {
  rank: SpatialRank; schedule: Schedule; change: (value: Schedule) => void;
}) {
  const field = shapePlan(rank, schedule);
  const {total, excluded} = field;
  const scale = scaleOf(schedule);
  return <div className="b-inspect">
    {excluded.size > 0 && <button type="button" className="b-tag"
      onClick={() => change({...schedule, excluded:[]})}>Include all</button>}
    <Gallery label="Shapes" total={total}>
      {index => {
        const shape = field.shapeAt(index);
        const id = shapeKey(shape);
        const selected = !excluded.has(id);
        return <button type="button" className="b-shape-card" key={id} data-index={index}
          aria-pressed={selected} title={(selected ? "Exclude " : "Include ") + id}
          onClick={() => change({...schedule, excluded:toggle(schedule.excluded,id)})}>
          <Shape values={shape} scale={scale} />
          <span>{shape.join(" × ")}</span>
        </button>;
      }}
    </Gallery>
  </div>;
}

type Props = CardRow & {
  space: Space;
  change: (value: Space, typing?: string) => void;
};

export function ShapeCards({space, change, ...row}: Props) {
  const [inspecting, setInspecting] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const selected = ranks.filter((r): r is SpatialRank => !!r && space.ranks.includes(r));
  const saved = selected.flatMap(rank => space.sizes[rank].map((schedule,index) => ({
    rank, schedule, index, id:schedule.order ? String(schedule.order) : rank+"-"+index,
  }))).sort((a,b) => (a.schedule.order ?? 0) - (b.schedule.order ?? 0));
  const lastOrder = Math.max(0,...Object.values(space.sizes).flat().map(s => s.order ?? 0));
  const {cards, add, current} = useCards(row, saved, lastOrder);
  const detail = saved.find(c => c.id === inspecting);

  function update(rank: SpatialRank, index: number, schedule: Schedule | null, typing?: string) {
    const list = [...space.sizes[rank]];
    if (schedule) list[index] = schedule;
    else { list.splice(index,1); setInspecting(null); setTarget(null); }
    const next = space.ranks.includes(rank) ? space.ranks : [...space.ranks,rank];
    list.sort((a,b) => (a.order ?? 0) - (b.order ?? 0));
    change({...space, ranks:next, sizes:{...space.sizes,[rank]:list}},typing && rank+"-"+index+"-"+typing);
  }
  const visible = cards.findIndex(c => c.item?.id === target || String(c.slot?.id) === target);
  const counts = [0,0,0,0];
  return <>
    <Gallery key={row.compact ? "preview" : "editor"} label="Shape schedules"
      current={row.compact ? undefined : current ?? (visible < 0 ? undefined : visible)}>
      {cards.map(({item, slot, show, replace, cancel}) => {
        const form = slot?.form;
        if (slot && form?.kind === "picker") return <RankPicker key={"picker-"+slot.id} options={form.options}
          choose={rank => {
            if (!rank) return;
            show({kind:"schedule", rank, schedule:emptySchedule(rank)});
            setTarget(String(slot.id));
          }} cancel={cancel} />;
        const card = item ?? (slot && form?.kind === "schedule"
          ? {...form, index:space.sizes[form.rank].length, id:String(slot.id)} : null);
        if (!card) return null;
        const {rank, schedule, index, id} = card;
        const ordinal = ++counts[rank];
        const field = shapePlan(rank,schedule);
        const count = field.count.toLocaleString("en-US");
        if (row.compact) return <button type="button" className="b-option b-sample" key={id} data-card={id}
          aria-label={"Edit " + rank + "D schedule " + ordinal} onClick={() => { setTarget(id); row.expand(); }}>
          <Shape values={field.total ? field.shapeAt(0) : samples[rank]}
            scale={field.total ? scaleOf(schedule) : samples[rank][0]} />
          <span className="b-caption">{rank}D [ {count} ]</span>
        </button>;
        return <div className="b-schedule" key={id} data-card={item?.id} role="group" aria-label={rank+"D schedule "+ordinal}>
          <div className="b-schedule-head">
            <span>{rank}D</span>
            <button type="button" aria-expanded={inspecting === id} disabled={!field.total}
              title="Inspect shapes" onClick={() => setInspecting(inspecting === id ? null : id)}>
              [ {count} {field.count === 1 ? "shape" : "shapes"} ] {field.total ? inspecting === id ? "↑" : "↓" : ""}
            </button>
          </div>
          <button type="button" className="b-remove" aria-label={"Remove "+rank+"D schedule "+ordinal}
            onClick={() => {
              if (item) update(rank,index,null);
              replace(0);
            }}>×</button>
          <SizeEditor schedule={schedule} change={(next, typing) => {
            if (!slot) return update(rank,index,next,typing);
            if (!next.axes.some(axis => axis.length)) return show({kind:"schedule",rank,schedule:next});
            update(rank,index,{...next,order:slot.id},typing);
            replace(1);
          }} />
        </div>;
      })}
      {!row.compact && <AddSlot label="Add shape schedule" add={() => {
        setInspecting(null);
        setTarget(null);
        if (selected.length === 1) add({kind:"schedule",rank:selected[0],schedule:emptySchedule(selected[0])});
        else add({kind:"picker",options:selected.length ? selected : [1,2,3]});
      }} />}
    </Gallery>
    {!row.compact && detail && <Inspect key={detail.id} rank={detail.rank} schedule={detail.schedule}
      change={next => update(detail.rank,detail.index,next)} />}
  </>;
}
