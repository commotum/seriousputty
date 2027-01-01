import { useState } from "react";
import type { Rank, ShapeGroup } from "./space";

type LengthFields = {fields: string[]; error?: string};
export type LengthForm = LengthFields & {kind: "length"; ranks: Rank[]; original?: ShapeGroup; other?: LengthFields};

type Form =
  | {kind: "picker"}
  | {kind: "constant"; text: string; error?: string}
  | LengthForm;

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

// Keep an invalid edit available to correct, including a cleared constant.
export function leave(slots: Slot[]) {
  let removed = 0;
  const kept: Slot[] = [];
  for (const slot of slots) {
    if ("error" in slot.form && slot.form.error) {
      kept.push({...slot, position:slot.position - removed});
    } else if (!slot.editing) removed++;
  }
  return kept;
}

export function useCards<T>(row: CardRow, saved: T[], lastId = 0) {
  const [target, setTarget] = useState<number>();
  const {compact, slots, expand, update} = row;
  // Reopening via the heading starts at the heading. Only clicking a
  // specific preview should take us back to that editor.
  if (compact && target !== undefined) setTarget(undefined);
  const visible = compact ? [] : slots;
  const nextId = Math.max(lastId, ...slots.map(slot => slot.id)) + 1;
  let index = 0;
  let pending = 0;
  const cards = Array.from({length:saved.length + added(visible)}, (_, position) => {
    const slot = visible[pending]?.position === position ? visible[pending++] : undefined;
    const at = index;
    const draft = slot !== undefined && !slot.editing;
    const item = draft ? undefined : saved[index++];

    function open() {
      setTarget(position);
      expand();
    }
    function show(form: Form, editing = !draft) {
      if (compact) { open(); return; }
      setTarget(position);
      const changed = {position, form, editing, id:slot?.id ?? nextId};
      update([...slots.filter(s => s !== slot), changed].sort((a,b) => a.position-b.position));
    }
    // A list pasted into a single slot may insert several saved cards.
    function replace(count: number) {
      update(slots.filter(s => s !== slot).map(s => s.position > position
        ? {...s, position:s.position + count - 1} : s));
      setTarget(previous => previous !== undefined && previous > position
        ? previous + count - 1 : position + Math.max(0, count - 1));
    }
    return {item, slot, index:at, open, show, replace, cancel:() => replace(draft ? 0 : 1)};
  });

  function add(form: Form = {kind:"picker"}) {
    const position = saved.length + added(slots);
    update([...slots, {id:nextId, position, editing:false, form}]);
    setTarget(position);
  }
  return {cards, add, current:target};
}
