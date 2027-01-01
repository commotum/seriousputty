import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ToggleGroup } from "../site/src/components/collections";
import { Input } from "../site/src/components/forms";
import { boundaryLabel, policies, policyNames, resolveBoundaries, startBoundary } from "./space";
import type { Boundary } from "./space";
import { BoundaryDiagram, boundaryMeaning } from "./Figures";
import { Gallery } from "./Gallery";
import { useCards, type CardRow } from "./Cards";

export function AddSlot({label, add}: {label: string; add: () => void}) {
  const addAfterBlur = useRef(false);
  useLayoutEffect(() => {
    if (!addAfterBlur.current) return;
    addAfterBlur.current = false;
    add();
  });

  return <button type="button" className="b-slot" aria-label={label} title={label}
    // A pasted list can expand on blur. Keep the + in place until click.
    onMouseDown={event => {
      if (event.currentTarget.parentElement?.querySelector(".b-value:focus")) event.preventDefault();
    }}
    onClick={event => {
      const input = event.currentTarget.parentElement?.querySelector<HTMLInputElement>("[data-editing] .b-value:focus");
      if (!input?.value.trim()) return add();
      // Focus + to commit the Constant without refocusing its replacement.
      // Add to the saved row before paint so its card keeps the whole slide.
      addAfterBlur.current = true;
      event.currentTarget.focus({preventScroll:true});
    }}>
    <span aria-hidden="true">+</span>
  </button>;
}

export function Remove({label, remove, active}: {label: string; remove: () => void; active?: boolean}) {
  return <button type="button" className="b-remove" aria-label={"Remove " + label}
    title={"Remove " + label} onMouseDown={event => { if (active) event.preventDefault(); }}
    onClick={remove}>×</button>;
}

export function Picker({label, cancel, children}: {
  label: string; cancel: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    const active = node.querySelector<HTMLButtonElement>('.b-pick[aria-pressed="true"]');
    (active ?? node.querySelector<HTMLButtonElement>(".b-pick:enabled"))?.focus({preventScroll:true});
  }, []);
  return <div ref={ref} className="b-picker">
    <ToggleGroup className="b-picks" aria-label={label} onKeyDown={event => {
      if (event.key === "Escape") { cancel(); return; }
      const from = event.target;
      if (!(from instanceof HTMLButtonElement) || !event.key.startsWith("Arrow")) return;
      event.preventDefault();
      const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".b-pick:enabled")];
      // Cross to the closest enabled row, even when the columns differ in height.
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const across = choices.filter(button => event.key === "ArrowLeft"
          ? button.offsetLeft < from.offsetLeft : button.offsetLeft > from.offsetLeft);
        const distance = (button: HTMLButtonElement) => Math.abs(button.offsetTop - from.offsetTop);
        across.sort((a, b) => distance(a) - distance(b))[0]?.focus();
        return;
      }
      const column = choices.filter(button => button.offsetLeft === from.offsetLeft);
      const index = column.indexOf(from);
      const step = event.key === "ArrowUp" ? -1 : 1;
      column[(index + step + column.length) % column.length]?.focus();
    }}>{children}</ToggleGroup>
    <button type="button" aria-label="Cancel" className="b-remove" onClick={cancel}
      onKeyDown={event => { if (event.key === "Escape") cancel(); }}>×</button>
  </div>;
}

export function BoundaryCards({items, change, ...row}: CardRow & {
  items: Boundary[]; change: (next: Boundary[]) => void;
}) {
  const feedback = useId();
  const {cards, add, current} = useCards(row, items);
  return <Gallery key={row.compact ? "preview" : "editor"} label="Boundaries" current={current}>
    {cards.map(({item, slot, index, show, replace, cancel}) => {
      const form = slot?.form;
      const key = item ? boundaryLabel(item) : "new-" + slot!.id;
      function save(...values: Boundary[]) {
        const next = [...items];
        next.splice(index, item ? 1 : 0, ...values);
        change(next);
        replace(values.length);
      }
      if (form?.kind === "picker") return <Picker key={key} label="Choose boundary" cancel={cancel}>
        {policies.map(policy => <button type="button" key={policy} className="b-pick ll-add-tag"
          title={boundaryMeaning[policy]} aria-pressed={item?.policy === policy}
          disabled={policy !== "constant" && items.some(other => other !== item && other.policy === policy)}
          onClick={() => {
            if (policy === "constant") {
              show({kind:"constant", text:item?.policy === "constant" ? String(item.value) : ""});
            } else save({policy});
          }}>{policyNames[policy]}</button>)}
      </Picker>;
      if (!row.compact && (form?.kind === "constant" || item?.policy === "constant")) {
        const original = item?.policy === "constant" ? String(item.value) : "";
        const entry = form?.kind === "constant" ? form : null;
        const text = entry?.text ?? original;
        const value = Number(text.trim().split(/[,\s]+/)[0]);
        const errorId = feedback + (slot ? "-draft-" + slot.id : "-saved-" + index);
        function finish() {
          if (!entry || (!item && !text.trim())) return;
          const result = resolveBoundaries({...startBoundary(items, item ? index : null), input:text});
          if (result.error) { show({...entry, error:result.error}); return; }
          // The resolver returns a dense list. Insert the new values where
          // this card sits, even if cards before it are still empty.
          const start = item ? index : items.length;
          const count = result.items.length - items.length + Number(!!item);
          save(...result.items.slice(start, start + count));
        }
        return <div key={key} data-card={item && boundaryLabel(item)} data-editing={entry ? "" : undefined} className="b-option b-boundary-card">
          <button type="button" className="b-face" title={boundaryMeaning.constant}
            aria-label={original ? "Change type of Constant " + original : "Choose boundary type"}
            onMouseDown={event => event.preventDefault()} onClick={() => show({kind:"picker"})}>
            <BoundaryDiagram boundary={{policy:"constant",value}} pending={!text.trim() || !Number.isFinite(value)} />
          </button>
          <label className="b-caption b-constant" htmlFor={errorId + "-input"}>
            Constant
            <Input className="b-value ll-add-tag" size={Math.max(1, text.length)} inputMode="decimal"
              aria-label={original ? "Constant " + original + " value" : "Constant value"}
              spellCheck={false} autoComplete="off" placeholder="–" id={errorId + "-input"}
              aria-invalid={!!entry?.error} aria-describedby={entry?.error ? errorId : undefined}
              value={text} onFocus={event => event.target.select()}
              onChange={event => show({kind:"constant", text:event.target.value})}
              onBlur={finish} onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") { event.preventDefault(); finish(); }
                if (event.key === "Escape") {
                  if (entry) cancel();
                  else event.currentTarget.blur();
                }
              }} />
          </label>
          {entry?.error && <span role="alert" id={errorId} className="b-error">{entry.error}</span>}
          <Remove active label={original ? "Constant " + original : "draft"}
            remove={() => original ? save() : cancel()} />
        </div>;
      }
      if (!item) return null;
      const label = boundaryLabel(item);
      return <div key={key} data-card={item && boundaryLabel(item)} className="b-option b-boundary-card">
        <button type="button" className="b-face" title={boundaryMeaning[item.policy]}
          aria-describedby={feedback + "-meaning-" + index}
          aria-label={(row.compact ? "Expand " : "Change type of ") + label}
          onClick={() => show({kind:"picker"})}>
          <BoundaryDiagram boundary={item} />
          <span hidden id={feedback + "-meaning-" + index}>{boundaryMeaning[item.policy]}</span>
          {item.policy === "constant"
            ? <span className="b-caption b-constant" data-long={String(item.value).length > 4}>
                Constant <span className="b-value">{item.value}</span>
              </span>
            : <span className="b-caption">{label}</span>}
        </button>
        {!row.compact && <Remove label={label} remove={() => save()} />}
      </div>;
    })}
    {!row.compact && <AddSlot label="Add boundary" add={add} />}
  </Gallery>;
}
