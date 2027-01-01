import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ToggleGroup } from "../site/src/components/collections";
import { Input } from "../site/src/components/forms";
import { boundaryLabel, dimensions, policies, policyNames, ranks, resolveBoundaries, startBoundary } from "./space";
import type { Boundary, Rank } from "./space";
import { BoundaryDiagram, boundaryMeaning, Shape } from "./Figures";
import { Gallery } from "./Gallery";
import { useCards, type CardRow } from "./Cards";

export const samples = [[], [11], [7, 7], [5, 5, 5]];

export function AddSlot({label, add}: {label: string; add: () => void}) {
  return <button type="button" className="b-slot" aria-label={label} title={label}
    // A pasted list can expand into several cards on blur. Let the new
    // picker take focus after the click, so the + stays under the pointer.
    onMouseDown={event => {
      if (event.currentTarget.parentElement?.querySelector(".b-value:focus")) event.preventDefault();
    }}
    onClick={() => add()}>
    <span aria-hidden="true">+</span>
  </button>;
}

function Remove({label, remove, active}: {label: string; remove: () => void; active?: boolean}) {
  return <button type="button" className="b-remove" aria-label={"Remove " + label}
    title={"Remove " + label} onMouseDown={event => { if (active) event.preventDefault(); }}
    onClick={remove}>×</button>;
}

function Picker({label, cancel, children}: {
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
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".b-pick:enabled")];
      const index = choices.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowUp" ? -1 : 1;
      choices[(index + step + choices.length) % choices.length]?.focus();
    }}>{children}</ToggleGroup>
    <button type="button" aria-label="Cancel" className="b-remove" onClick={cancel}
      onKeyDown={event => { if (event.key === "Escape") cancel(); }}>×</button>
  </div>;
}

function RankPicker({selected, current, choose, cancel}: {
  selected: Rank[]; current?: Rank;
  choose: (r: Rank) => void; cancel: () => void;
}) {
  return <Picker label="Choose rank" cancel={cancel}>
    {ranks.map(r => <button type="button" className="b-pick ll-add-tag" key={r}
      aria-pressed={current === r} aria-label={"Rank " + r} disabled={selected.includes(r)}
      onClick={() => choose(r)}>{r}D</button>)}
  </Picker>;
}

export function RankCards({selected, change, ...row}: CardRow & {
  selected: Rank[]; change: (next: Rank[]) => void;
}) {
  const {cards, add, current} = useCards(row, selected);
  return <Gallery key={row.compact ? "preview" : "editor"} label="Spatial ranks" current={current}>
    {cards.map(({item, slot, index, show, replace, cancel}) => {
      if (slot) return <RankPicker key={"picker-" + slot.id} current={item}
        selected={selected.filter(r => r !== item)} cancel={cancel}
        choose={rank => {
          const next = [...selected];
          next.splice(index, item === undefined ? 0 : 1, rank);
          change(next);
          replace(1);
        }} />;
      const rank = item!;
      return <div key={rank} data-card={rank} className="b-option">
        <button type="button" className="b-face" aria-label={(row.compact ? "Expand rank " : "Edit rank ") + rank}
          onClick={() => show({kind:"picker"})}>
          <span className="b-number ll-display-rg">{rank}</span>
          <Shape values={samples[rank]} scale={samples[rank][0] || 1} />
          <span className="b-caption">{dimensions(rank).join(" ")}</span>
        </button>
        {!row.compact && <Remove label={"rank " + rank} remove={() => {
          change(selected.filter(r => r !== rank));
          replace(0);
        }} />}
      </div>;
    })}
    {!row.compact && cards.length < ranks.length && <AddSlot label="Add rank" add={add} />}
  </Gallery>;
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
            ? <span className="b-caption b-constant">Constant <span className="b-value">{item.value}</span></span>
            : <span className="b-caption">{label}</span>}
        </button>
        {!row.compact && <Remove label={label} remove={() => save()} />}
      </div>;
    })}
    {!row.compact && <AddSlot label="Add boundary" add={add} />}
  </Gallery>;
}
