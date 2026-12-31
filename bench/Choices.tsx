import { useEffect, useRef, useState, type ReactNode } from "react";
import { ToggleGroup } from "../site/src/components/collections";
import { Input } from "../site/src/components/forms";
import { boundaryLabel, dimensions, policies, policyNames, ranks, resolveBoundaries, startBoundary } from "./space";
import type { Boundary, Policy, Rank } from "./space";
import { BoundaryDiagram, boundaryMeaning, Shape } from "./Figures";
import { Gallery } from "./Gallery";

export const samples = [[], [11], [7, 7], [5, 5, 5]];

export function AddSlot({label, add}: {label: string; add: () => void}) {
  return <button type="button" className="b-slot" aria-label={label} title={label} onClick={add}>
    <span aria-hidden="true">+</span>
  </button>;
}

function Remove({label, remove}: {label: string; remove: () => void}) {
  return <button type="button" className="b-remove" aria-label={"Remove " + label}
    title={"Remove " + label} onClick={remove}>×</button>;
}

function Picker({label, cancel, children}: {label: string; cancel: () => void; children: ReactNode}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const active = node.querySelector<HTMLButtonElement>('.b-pick[aria-pressed="true"]');
    (active ?? node.querySelector<HTMLButtonElement>(".b-pick:enabled"))?.focus();
  }, []);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) cancel();
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [cancel]);
  return <div ref={ref} className="b-picker"
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) cancel(); }}
    onKeyDown={event => {
      if (event.key === "Escape") { cancel(); return; }
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const choices = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(".b-pick:enabled")];
      const index = choices.indexOf(document.activeElement as HTMLButtonElement);
      const step = event.key === "ArrowUp" ? -1 : 1;
      choices[(index + step + choices.length) % choices.length]?.focus();
    }}>
    <ToggleGroup className="b-picks" aria-label={label}>{children}</ToggleGroup>
    <button type="button" aria-label="Cancel" className="b-remove" onClick={cancel}>×</button>
  </div>;
}

type Row = { compact: boolean; expand: () => void };

export function RankPicker({options = ranks, selected = [], current, choose, cancel}: {
  options?: readonly Rank[]; selected?: Rank[]; current?: Rank;
  choose: (r: Rank) => void; cancel: () => void;
}) {
  return <Picker label="Choose rank" cancel={cancel}>
    {options.map(r => <button type="button" className="b-pick ll-add-tag" key={r}
      aria-pressed={current === r} aria-label={"Rank " + r} disabled={selected.includes(r)}
      onClick={() => choose(r)}>{r}D</button>)}
  </Picker>;
}

export function RankCards({selected, change, compact, expand}: Row & {
  selected: Rank[]; change: (next: Rank[]) => void;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  const available = selected.length < ranks.length;
  const items = selected;
  function pick(index: number) {
    return <RankPicker key="picker" current={items[index]} selected={items.filter((_,i) => i !== index)}
      choose={r => {
        const next = [...items];
        next[index] = r;
        change(next);
        setSlot(null);
      }} cancel={() => setSlot(null)} />;
  }
  return <Gallery key={compact ? "preview" : "editor"} label="Spatial ranks" current={compact ? 0 : slot ?? undefined}>
    {items.map((r,i) => !compact && slot === i ? pick(i) :
      <div key={r} className="b-option">
        <button type="button" className="b-face" aria-label={(compact ? "Expand rank " : "Edit rank ") + r}
          onClick={() => compact ? expand() : setSlot(i)}>
          <span className="b-number ll-display-rg">{r}</span>
          <Shape values={samples[r]} scale={samples[r][0] || 1} />
          <span className="b-caption">{dimensions(r).join(" ")}</span>
        </button>
        {!compact && <Remove label={"rank " + r} remove={() => change(items.filter(v => v !== r))} />}
      </div>)}
    {available && (!compact && slot === items.length ? pick(items.length) :
      <AddSlot label="Add rank" add={() => { expand(); setSlot(items.length); }} />)}
  </Gallery>;
}

type ConstantProps = {
  items: Boundary[]; index: number; cancel: () => void; change: (next: Boundary[]) => void;
};

function ConstantCard({items, index, change, cancel, pick}: ConstantProps & {pick: () => void}) {
  const item = items[index];
  const original = item?.policy === "constant" ? String(item.value) : "";
  const [text, setText] = useState(original);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const cancelled = useRef(false);
  const draft = resolveBoundaries({...startBoundary(items, item ? index : null), input:text});
  useEffect(() => { if (!original) field.current?.focus(); }, [original]);

  function finish() {
    if (cancelled.current) { cancelled.current = false; return; }
    if (!text.trim() || text === original) {
      setText(original);
      cancel();
    } else if (draft.error) {
      setError(draft.error);
    } else {
      setError("");
      setText(String(Number(text.trim().split(/[,\s]+/)[0])));
      change(draft.items);
    }
  }

  const value = Number(text.trim().split(/[,\s]+/)[0]);
  return <div className="b-option b-boundary-card">
    <button type="button" className="b-face" title={boundaryMeaning.constant}
      aria-label={original ? "Change type of Constant " + original : "Choose boundary type"} onClick={pick}>
      <BoundaryDiagram boundary={{policy:"constant",value}} pending={!text.trim() || !Number.isFinite(value)} />
    </button>
    <label className="b-caption b-constant">
      Constant
      <Input ref={field} className="b-value ll-add-tag" size={Math.max(1, text.length)} inputMode="decimal"
        aria-label={original ? "Constant " + original + " value" : "Constant value"}
        spellCheck={false} autoComplete="off" placeholder="–" value={text}
        aria-invalid={!!error} onFocus={event => event.target.select()}
        onChange={event => { setText(event.target.value); setError(""); }}
        onBlur={finish} onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter") {
            event.preventDefault();
            if (draft.error) setError(draft.error);
            else event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            cancelled.current = true;
            setText(original);
            setError("");
            event.currentTarget.blur();
            cancel();
          }
        }} />
    </label>
    {error && <span role="alert" className="b-error">{error}</span>}
    <Remove label={original ? "Constant " + original : "draft"}
      remove={() => original ? change(items.filter((_,i) => i !== index)) : cancel()} />
  </div>;
}

export function BoundaryCards({items, change, compact, expand}: Row & {
  items: Boundary[]; change: (next: Boundary[]) => void;
}) {
  const [slot, setSlot] = useState<{index: number; constant: boolean} | null>(null);
  const [target, setTarget] = useState<number>();
  function open(index: number) {
    expand();
    setTarget(index);
    setSlot({index, constant:false});
  }
  function save(next: Boundary[]) {
    setSlot(null);
    setTarget(undefined);
    change(next);
  }
  function choose(index: number, policy: Policy) {
    if (policy === "constant") {
      setSlot({index, constant:true});
    } else {
      const next = [...items];
      next[index] = {policy};
      save(next);
    }
  }

  function card(item: Boundary | undefined, index: number) {
    const active = !compact && slot?.index === index;
    if (active && !slot.constant) return <Picker key="picker" label="Choose boundary"
      cancel={() => setSlot(null)}>
      {policies.map(policy => <button type="button" key={policy} className="b-pick ll-add-tag"
        title={boundaryMeaning[policy]} aria-pressed={item?.policy === policy}
        disabled={policy !== "constant" && items.some((other,i) => i !== index && other.policy === policy)}
        onClick={() => choose(index, policy)}>{policyNames[policy]}</button>)}
    </Picker>;
    if (active || (!compact && item?.policy === "constant")) {
      return <ConstantCard key={item ? boundaryLabel(item) : "new"} items={items} index={index}
        change={save} cancel={() => setSlot(null)} pick={() => open(index)} />;
    }
    if (!item) return null;
    const label = boundaryLabel(item);
    return <div key={label} className="b-option b-boundary-card">
      <button type="button" className="b-face" title={boundaryMeaning[item.policy]}
        aria-description={boundaryMeaning[item.policy]}
        aria-label={(compact ? "Expand " : "Change type of ") + label}
        onClick={() => { if (compact) { expand(); setTarget(index); } else open(index); }}>
        <BoundaryDiagram boundary={item} />
        {item.policy === "constant"
          ? <span className="b-caption b-constant">Constant <span className="b-value">{item.value}</span></span>
          : <span className="b-caption">{label}</span>}
      </button>
      {!compact && <Remove label={label} remove={() => save(items.filter((_,i) => i !== index))} />}
    </div>;
  }
  return <Gallery key={compact ? "preview" : "editor"} label="Boundaries" current={compact ? 0 : target}>
    {items.map(card)}
    {card(undefined, items.length)}
    {(compact || slot?.index !== items.length || slot.constant) &&
      <AddSlot label="Add boundary" add={() => open(items.length)} />}
  </Gallery>;
}
