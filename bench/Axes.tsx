import { useId } from "react";
import { Input } from "../site/src/components/forms";
import { useCards, type CardRow } from "./Cards";
import { AddSlot, Picker, Remove } from "./Choices";
import { AxisDiagram } from "./Figures";
import { Gallery } from "./Gallery";
import { axesLabel, dimensionError, presets, type Axes } from "./space";

const options = [...presets, "n", "v"] as const;
const descriptions = ["Scalar", "Line", "Plane", "Volume"];

function describe(axes: Axes | "n") {
  if (axes === "v") return "Vertices in state order";
  if (axes === "n") return "Enter the number of spatial dimensions";
  return descriptions[axes] ?? axes + " spatial dimensions";
}

export function AxesCards({items, change, ...row}: CardRow & {
  items: Axes[]; change: (next: Axes[]) => void;
}) {
  const feedback = useId();
  const {cards, add, current} = useCards(row, items);
  return <Gallery key={row.compact ? "preview" : "editor"} label="Axes" current={current}>
    {cards.map(({item, slot, index, show, replace, cancel}) => {
      const form = slot?.form;
      const key = item ?? "new-" + slot!.id;
      const custom = typeof item === "number" && item > 3;
      function save(...values: Axes[]) {
        const next = [...items];
        next.splice(index, Number(item !== undefined), ...values);
        change(next);
        replace(values.length);
      }
      if (form?.kind === "picker") return <Picker key={key} label="Choose axes" cancel={cancel}>
        {options.map(option => <button type="button" key={option} data-axes={option} className="b-pick ll-add-tag"
          title={describe(option)} aria-pressed={option === (custom ? "n" : item)}
          disabled={option !== "n" && option !== item && items.includes(option)}
          onClick={() => {
            if (option === "n") show({kind:"dimension", text:custom ? String(item) : ""});
            else save(option);
          }}>{axesLabel(option)}</button>)}
      </Picker>;
      if (form?.kind === "dimension") {
        const {text, error} = form;
        const errorId = feedback + "-" + slot!.id;
        function finish() {
          if (!text.trim() && item === undefined) { cancel(); return; }
          const problem = dimensionError(text, items, item);
          if (problem) show({kind:"dimension", text, error:problem});
          else save(Number(text));
        }
        return <div key={key} className="b-option b-dimension" data-editing="">
          <label className="ll-pitchdeck-label" htmlFor={errorId + "-input"}>T +
            <Input id={errorId + "-input"} aria-label="Spatial dimensions" inputMode="numeric" spellCheck={false}
              autoComplete="off" value={text} onFocus={event => event.target.select()}
              aria-invalid={!!error} aria-describedby={error ? errorId : undefined}
              onChange={event => show({kind:"dimension", text:event.target.value})}
              onBlur={() => { if (text.trim() || item !== undefined) finish(); }} onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") { event.preventDefault(); finish(); }
                if (event.key === "Escape") { event.preventDefault(); cancel(); }
              }} /> D
          </label>
          {error && <span role="alert" id={errorId}>{error}</span>}
          <button type="button" aria-label="Cancel" className="b-remove"
            onMouseDown={event => event.preventDefault()} onClick={cancel}>×</button>
        </div>;
      }
      if (item === undefined) return null;
      const label = axesLabel(item);
      return <div key={key} data-card={label} className="b-option b-axes-card">
        <button type="button" className="b-face" title={describe(item)}
          aria-label={(row.compact ? "Expand " : "Change ") + label} onClick={() => show({kind:"picker"})}>
          <AxisDiagram axes={item} size={row.compact ? "folded" : "card"} />
          <span className="b-caption">{label}</span>
        </button>
        {!row.compact && <Remove label={label} remove={() => save()} />}
      </div>;
    })}
    {!row.compact && <AddSlot label="Add axes" add={add} />}
  </Gallery>;
}
