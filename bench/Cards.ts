import { useState } from "react";
import type { Schedule, SpatialRank } from "./space";

type Form =
  | {kind: "picker"; options?: SpatialRank[]}
  | {kind: "constant"; text: string; error?: string}
  | {kind: "schedule"; rank: SpatialRank; schedule: Schedule};

// Positions include holes. An edit covers its saved item until confirmed.
export type Slot = {id: number; position: number; editing: boolean; form: Form};
export type CardRow = {
  compact: boolean;
  expand: () => void;
  slots: Slot[];
  update: (slots: Slot[]) => void;
};

export function added(slots: Slot[]) {
  return slots.reduce((n, slot) => n + Number(!slot.editing), 0);
}

// Nonempty, invalid input remains available to correct when the row reopens.
export function leave(slots: Slot[]) {
  let removed = 0;
  const kept: Slot[] = [];
  for (const slot of slots) {
    if (slot.form.kind === "constant" && slot.form.text.trim() && slot.form.error) {
      kept.push({...slot, position:slot.position - removed});
    } else if (!slot.editing) removed++;
  }
  return kept;
}

export function useCards<T>(row: CardRow, saved: T[], lastId = 0) {
  const [target, setTarget] = useState<number>();
  const {compact, slots, expand, update} = row;
  const visible = compact ? [] : slots;
  const nextId = Math.max(lastId, ...slots.map(slot => slot.id)) + 1;
  let index = 0;
  let pending = 0;
  const cards = Array.from({length:saved.length + added(visible)}, (_, position) => {
    const slot = visible[pending]?.position === position ? visible[pending++] : undefined;
    const at = index;
    const draft = slot !== undefined && !slot.editing;
    const item = draft ? undefined : saved[index++];

    function show(form: Form) {
      if (compact) { expand(); setTarget(position); return; }
      const changed = {position, form, editing:!draft, id:slot?.id ?? nextId};
      update([...slots.filter(s => s !== slot), changed].sort((a,b) => a.position-b.position));
    }
    // A list pasted into a single slot may insert several saved cards.
    function replace(count: number) {
      update(slots.filter(s => s !== slot).map(s => s.position > position
        ? {...s, position:s.position + count - 1} : s));
      setTarget(previous => previous !== undefined && previous > position
        ? previous + count - 1 : undefined);
    }
    return {item, slot, index:at, show, replace, cancel:() => replace(draft ? 0 : 1)};
  });

  function add(form: Form = {kind:"picker"}) {
    const position = saved.length + added(slots);
    update([...slots, {id:nextId, position, editing:false, form}]);
    setTarget(position);
  }
  // Closing a row can discard its pending cards. Never reuse their index
  // to scroll the trailing add button into view on the next expansion.
  const current = !compact && target !== undefined && target < cards.length ? target : undefined;
  return {cards, add, current};
}
