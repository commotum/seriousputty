"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { MenuBar } from "../site/src/components/site-shell";
import { boundaries, dimensions, initialSpace, ranks, spacePlan, specification, toggle } from "./space";
import type { Plan, Space, SpatialRank } from "./space";
import { boundaryMeaning, Edge, Shape } from "./Figures";
import { Sizes } from "./Sizes";
import { Review } from "./Review";

const storageKey = "seriousputty.bench.space.v1";
const fields = ["Rank", "Boundary", "Shape"] as const;
type Field = typeof fields[number];

function download(space: Space) {
  const data = JSON.stringify(specification(space), null, 2);
  const url = URL.createObjectURL(new Blob([data], {type: "application/json"}));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "space.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function BenchMenu({ actions }: {actions: Record<string, (() => void) | null>}) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  function close() {
    setOpen(false);
    header.current?.querySelector<HTMLButtonElement>(".replica-hamburger")?.focus();
  }
  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); close(); }
    }
    window.addEventListener("keydown", dismiss, true);
    return () => window.removeEventListener("keydown", dismiss, true);
  }, [open]);
  return <header ref={header} className="replica-header" onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <div className={"replica-menu" + (open ? " is-open" : "")}>
      <div className="replica-menu__glass" />
      <MenuBar home="/" label="Bench" icon="logo" open={open} onToggle={() => setOpen(!open)} />
      <nav className="replica-menu-nav" id="replica-primary-menu" hidden={!open}>
        {Object.entries(actions).map(([name, action]) =>
          <button className="replica-menu-row" key={name} disabled={!action} onClick={() => { close(); action?.(); }}>
            <span className="replica-menu-row__label">{name}</span>
          </button>)}
        <a href="/library/" className="replica-menu-row"><span className="replica-menu-row__label">Component gallery ↗</span></a>
      </nav>
    </div>
    <button className={"replica-menu-scrim" + (open ? " is-open" : "")} aria-label="Dismiss menu" tabIndex={-1} onClick={close} />
  </header>;
}

const samples = [[], [11], [7,7], [5,5,5]];
function ConfigurationRow({ space, children }: {space: Space; children: (field: Field) => ReactNode}) {
  const [open, setOpen] = useState(true);
  const [focus, setFocus] = useState<Field | null>(null);
  const [folded, setFolded] = useState<Field[]>([]);
  function expand() {
    setFocus(null);
    setOpen(!open);
    if (!open) setFolded([]);
  }
  return <section className="b-config" aria-label="Space">
    <div className="b-head ll-container ll-grid">
      <h1 className="ll-heading-6">
        <button onClick={expand} aria-expanded={open} aria-controls="b-space">Space</button>
      </h1>
      <div className="b-tags">
        {fields.map(name => <button key={name} className="b-tag" aria-pressed={focus === name}
          onClick={() => {
            setOpen(true);
            setFolded([]);
            setFocus(focus === name ? null : name);
          }}>{name}</button>)}
      </div>
      <button className="b-sign" aria-label={open ? "Collapse Space" : "Expand Space"} aria-expanded={open}
        onClick={expand} aria-controls="b-space">{open ? "( − )" : "( + )"}</button>
      <button className="b-mini" onClick={expand} aria-label="Toggle Space preview" aria-expanded={open}>
        {ranks.filter(r => space.ranks.includes(r)).map(r =>
          <span key={r}><Shape values={samples[r]} scale={samples[r][0] || 1} /></span>)}
      </button>
    </div>
    <div id="b-space" hidden={!open}>
      {fields.map(name => {
        const show = !folded.includes(name);
        return <section key={name} className={"b-field ll-container ll-grid b-" + name.toLowerCase()}
          hidden={focus !== null && name !== focus}>
          <h2 className="ll-heading-6"><button aria-expanded={show} aria-controls={"b-" + name}
            onClick={() => setFolded(toggle(folded,name))}>
            {name}<span className="b-mono">{show ? "( − )" : "( + )"}</span>
          </button></h2>
          <div id={"b-" + name} className="b-field-content" hidden={!show}>{children(name)}</div>
        </section>;
      })}
    </div>
  </section>;
}

function OptionGallery({ label, children }: { label: string; children: ReactNode }) {
  return <div className="b-options" role="group" aria-label={label}>{children}</div>;
}

function OptionCard({ name, active, onChange, caption, children, title }: {
  name: string; active: boolean; onChange: () => void; caption: string; children: ReactNode; title?: string;
}) {
  return <button className="b-option" aria-label={name} title={title} aria-pressed={active} onClick={onChange}>
    {children}
    <span className="b-caption">{caption}</span>
    <span className="b-mark" aria-hidden="true">{active ? "✓" : "+"}</span>
  </button>;
}

function SpaceEditor({space, plan, edit}: {space: Space; plan: Plan; edit: (s: Space) => void}) {
  return <ConfigurationRow space={space}>{field => {
    if (field === "Rank") return <OptionGallery label="Spatial rank">
      {ranks.map(r => <OptionCard key={r} name={"Rank " + r} caption={dimensions(r).join(" ")}
        active={space.ranks.includes(r)} onChange={() => edit({...space,ranks:toggle(space.ranks,r)})}>
        <span className="b-number ll-display-rg">{r}</span>
        <Shape values={samples[r]} scale={samples[r][0] || 1} />
      </OptionCard>)}
    </OptionGallery>;
    const spatial = plan.fields.filter(f => f.rank > 0);
    if (!spatial.length) return <p className="ll-body-md">{space.ranks.length ?
      (field === "Shape" ? "A scalar has no spatial dimensions." : "A scalar has no spatial boundary.") :
      "Choose a rank to begin."}</p>;
    if (field === "Boundary") return <OptionGallery label="Boundaries">
      {boundaries.map(b => <div key={b} className="b-edge">
        <OptionCard name={b} title={boundaryMeaning[b]} caption={b} active={space.boundaries.includes(b)}
          onChange={() => edit({...space,boundaries:toggle(space.boundaries,b)})}>
          <Edge policy={b} fixed={space.fixed} />
        </OptionCard>
        {b === "Fixed" && space.boundaries.includes(b) &&
          <div className="b-fixed" role="group" aria-label="Fixed value">
            {([0, 1] as const).map(value => <button key={value} aria-label={"Fixed " + value}
              aria-pressed={space.fixed === value} onClick={() => {
                if (space.fixed !== value) edit({...space,fixed:value});
              }}>{value}</button>)}
          </div>}
      </div>)}
    </OptionGallery>;
    return spatial.map(f => {
      const rank = f.rank as SpatialRank;
      return <Sizes key={rank} rank={rank} field={f} schedule={space.sizes[rank]}
        update={schedule => edit({...space, sizes:{...space.sizes, [rank]:schedule}})} />;
    });
  }}</ConfigurationRow>;
}

type Draft = { before: Space[]; current: Space; after: Space[] };
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function savedSpace() {
  try { return localStorage.getItem(storageKey); } catch { return null; }
}

function restore(raw: string | null): Space {
  if (raw) {
    try {
      const value = JSON.parse(raw) as Space;
      spacePlan(value);
      return value;
    } catch { /* Ignore incompatible drafts. */ }
  }
  return initialSpace;
}

export function Bench() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [review, setReview] = useState(false);
  const saved = useSyncExternalStore(subscribe, savedSpace, () => null);
  const initial = useMemo(() => restore(saved), [saved]);
  const scroller = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const {before, current:space, after} = draft ?? {before:[], current:initial, after:[]};
  const plan = useMemo(() => spacePlan(space), [space]);

  useEffect(() => {
    if (!draft) return;
    try { localStorage.setItem(storageKey, JSON.stringify(draft.current)); } catch { /* In-memory editing still works. */ }
  }, [draft]);

  function edit(next: Space) {
    setDraft({before:[...before.slice(-49),space],current:next,after:[]});
  }
  const undo = before.length ? () => setDraft({before:before.slice(0,-1),current:before[before.length-1],after:[space,...after]}) : null;
  const redo = after.length ? () => setDraft({before:[...before,space],current:after[0],after:after.slice(1)}) : null;
  function switchView(next: boolean) {
    if (next === review) return;
    if (next) offset.current = scroller.current?.scrollTop || 0;
    setReview(next);
    requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = next ? 0 : offset.current; });
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.target instanceof HTMLInputElement) return;
      if (event.key === "Escape" && review) switchView(false);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo?.(); else undo?.();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  return <div className="bench replica-shell" data-theme="dark">
    <BenchMenu actions={{Undo: undo, Redo: redo, "Reset space": () => { edit(initialSpace); switchView(false); },
      "Download space JSON": plan.environments ? () => download(space) : null}} />
    <main className="ll-scroller b-page" ref={scroller}>
      <div hidden={review}><SpaceEditor space={space} plan={plan} edit={edit}/></div>
      {review && <Review space={space} plan={plan} download={() => download(space)} />}
    </main>
    <nav className="b-bar" aria-label="Bench views">
      <button className="b-tag" aria-pressed={!review} onClick={() => switchView(false)}>Build</button>
      <button className="b-tag" aria-pressed={review} onClick={() => switchView(true)}>Review</button>
      <button className="b-count" aria-live="polite" onClick={() => switchView(!review)}>
        [ {plan.environments.toLocaleString("en-US")} {plan.environments === 1 ? "environment" : "environments"} ]
      </button>
    </nav>
  </div>;
}
