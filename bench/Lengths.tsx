import { useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ToggleGroup } from "../site/src/components/collections";
import { Input } from "../site/src/components/forms";
import { AddSlot } from "./Choices";
import { useCards, type CardRow, type LengthForm } from "./Cards";
import { revealInPane } from "./Disclosure";
import { Gallery } from "./Gallery";
import { parseValues, rangeValues, type Length } from "./space";

function fieldsFor(card: Length) {
  return card.bounds ?? [card.values.join(", ")];
}

function boundsFor(fields: string[]) {
  return fields.length === 3 ? [fields[0],fields[1],fields[2] || "1"] : undefined;
}

// Never invent intermediate lengths just to fill the range editor.
function rangeFor(card?: Length) {
  if (card?.bounds) return card.bounds;
  if (card) {
    const [from, second] = card.values;
    const step = second === undefined ? 1 : second - from;
    if (step > 0 && card.values.every((v,i) => v === from + i * step))
      return [String(from),String(card.values.at(-1)),String(step)];
  }
  return ["","",""];
}

function LengthInput({card, entry, switchMode, update, finish, remove, cancel}: {
  card?: Length; entry?: LengthForm;
  switchMode: (fields: string[]) => void;
  update: (fields: string[], values?: number[], error?: string) => void;
  finish: () => void; remove: () => void; cancel: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  const feedback = useId();
  const [attempted, setAttempted] = useState(false);
  const fields = entry?.fields ?? fieldsFor(card!);
  const range = fields.length === 3;
  const labels = range ? ["From", "To", "Step"] : [""];
  const focusMode = useRef(false);
  const error = entry?.error;
  const invalid = fields.findIndex((v,i) => !(i === 2 && !v) &&
    (!/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) < 1));
  const badIndex = invalid >= 0 ? invalid : range ? 1 : 0;
  const message = error && (attempted || !range) ? error : "";

  useLayoutEffect(() => {
    node.current!.querySelectorAll("input").forEach((input,i) =>
      input.setCustomValidity(i === badIndex && error ? error : ""));
  }, [error,badIndex]);
  useLayoutEffect(() => {
    const element = node.current!;
    if (focusMode.current) {
      focusMode.current = false;
      element.querySelector("input")?.focus({preventScroll:true});
    }
    if (element.contains(document.activeElement)) revealInPane(element);
  }, [card,range]);

  function type(i: number, text: string) {
    setAttempted(false);
    const next = fields.map((val,j) => j === i ? text : val);
    if (!next.some(val => val.trim())) {
      update(next, undefined, entry?.original || (!entry && card) ? "Enter a length or remove the card." : undefined);
      return;
    }
    try {
      if (!range) return update(next, parseValues(text.trim().replace(/,$/, "")));
      const [from, to, step] = next;
      if (!from || !to) throw new Error("Enter both ends of the range.");
      const values = rangeValues(from, to, step || "1");
      // Display the actual unit step only once a range exists.
      if (!step && i !== 2) next[2] = "1";
      update(next, values);
    } catch (e) {
      update(next, undefined, (e as Error).message);
    }
  }

  function onInvalid(event: FormEvent<HTMLInputElement>) {
    event.preventDefault();
    setAttempted(true);
    const input = event.currentTarget;
    input.focus({preventScroll:true});
    revealInPane(node.current!);
  }

  function keyDown(event: KeyboardEvent<HTMLInputElement>, i: number) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.currentTarget.blur();
      cancel();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const inputs = node.current!.querySelectorAll("input");
      if (range && i === 0 && fields[0] && !fields[1]) inputs[1].focus();
      else if (error) inputs[badIndex].checkValidity();
      else event.currentTarget.blur();
    }
  }

  return <div ref={node} className="b-option b-length-card" role="group" data-card={card?.id}
    aria-label={range ? "Length range" : "Length values"}
    onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      if (error) setAttempted(true);
      else if (entry && card) finish();
    }}>
    <div className="b-length-fields">
      {labels.map((label,i) => <label key={label}>{label}
        <Input className="ll-pitchdeck-label" autoComplete="off" spellCheck={false} inputMode={range ? "numeric" : "text"}
          aria-label={range ? label : "Lengths"} value={fields[i]} placeholder={range ? undefined : "5, 10, 15"}
          title={!range ? "Separate lengths with commas or spaces" : i === 2 ? "Defaults to 1" : undefined}
          aria-invalid={!!message && badIndex === i} aria-describedby={message && badIndex === i ? feedback : undefined}
          onFocus={e => { if (range) e.currentTarget.select(); }}
          onChange={e => type(i,e.target.value)} onInvalid={onInvalid} onKeyDown={e => keyDown(e,i)} />
      </label>)}
    </div>
    {message && <span className="b-length-error" role="alert" id={feedback}>{message}</span>}
    <ToggleGroup className="b-caption b-length-mode" aria-label="Length input">
      {["Values","Range"].map((name,i) => <button className="b-tag" type="button" key={name}
        aria-pressed={range === (i === 1)} onMouseDown={event => event.preventDefault()}
        onClick={() => {
          if (range === (i === 1)) {
            node.current?.querySelector("input")?.focus({preventScroll:true});
            return;
          }
          setAttempted(false);
          focusMode.current = true;
          switchMode(fields);
        }}>{name}</button>)}
    </ToggleGroup>
    <button className="b-remove" type="button" aria-label={range ? "Remove range" : "Remove values"}
      onMouseDown={e => e.preventDefault()} onClick={remove}>×</button>
  </div>;
}

export function LengthCards({lengths, change, ...row}: CardRow & {
  lengths: Length[]; change: (next: Length[], group?: string) => void;
}) {
  const {cards, add, current} = useCards(row, lengths, Math.max(0, ...lengths.map(l => l.id)));
  return <Gallery key={row.compact ? "preview" : "editor"} label="Lengths" current={current}>
    {cards.map(({item, slot, index, open, show, replace, cancel}) => {
      const id = item?.id ?? slot!.id;
      const form = slot?.form;
      if (row.compact && item) {
        const {bounds, values} = item;
        const summary = bounds ? bounds[0] + "–" + bounds[1] : values.join(", ");
        const detail = bounds ? "Step " + bounds[2] : "Values";
        return <button className="b-option b-length-preview" type="button" key={id} data-card={id}
          title={summary + " · " + detail} aria-label={"Edit " + detail + " " + summary} onClick={open}>
          <span>{summary}</span><span className="b-caption">{detail}</span>
        </button>;
      }
      const entry = form?.kind === "length" ? form : undefined;
      const original = entry ? entry.original : item;
      // Keep the text and caret in place as a draft first becomes valid.
      // Incomplete edits contribute only the previously confirmed lengths.
      function save(next?: Length, draft?: LengthForm) {
        const list = [...lengths];
        list.splice(index, item ? 1 : 0, ...(next ? [next] : []));
        change(list, draft ? "length-" + id : undefined);
        if (draft) show(draft, !!next);
        else replace(Number(!!next));
      }
      return <LengthInput key={id} card={item} entry={entry}
        switchMode={fields => {
          const next = entry?.other ?? {fields:fields.length === 1 ? rangeFor(item) : [item?.values.join(", ") ?? ""]};
          const draft: LengthForm = {kind:"length", original:item, ...next, other:{fields,error:entry?.error}};
          // Switching presentation alone leaves the selected lengths intact.
          // An irregular list stays saved until a valid replacement is typed.
          if (!item || next.error || !next.fields[0]) show(draft);
          else save({id, values:item.values, bounds:boundsFor(next.fields)}, draft);
        }}
        update={(fields, values, error) => {
          save(values ? {id, values, bounds:boundsFor(fields)} : original, {kind:"length", original, fields, error});
        }}
        finish={cancel} cancel={() => save(original)} remove={() => save()} />;
    })}
    {!row.compact && <AddSlot label="Add length" add={() => add({kind:"length",fields:[""]})} />}
  </Gallery>;
}
