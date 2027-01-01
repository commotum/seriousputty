"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { MenuBar } from "../site/src/components/site-shell";
import { initialSpace, restoreSpace, spacePlan, specification } from "./space";
import type { Space } from "./space";
import { Disclosure } from "./Disclosure";
import { Gallery } from "./Gallery";
import { Shape } from "./Figures";
import { BoundaryCards, RankCards, samples } from "./Choices";
import { added, leave, type CardRow, type Slot } from "./Cards";
import { ShapeCards } from "./Sizes";
import { Review } from "./Review";

const storageKey = "seriousputty.bench.space.v1";
const fields = ["Boundary", "Rank", "Shape"] as const;
type Field = typeof fields[number];
type Rows = Record<Field, Slot[]>;
const blankRows: Rows = {Boundary:[], Rank:[], Shape:[]};

function leaveRows(rows: Rows, keep?: string) {
  let next = rows;
  for (const name of fields) {
    if (name === keep || !rows[name].length) continue;
    const slots = leave(rows[name]);
    if (slots.length !== rows[name].length) next = {...next, [name]:slots};
  }
  return next;
}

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

type Edit = (next: Space, group?: string) => void;

function SpaceEditor({space, edit, rows, setRows}: {
  space: Space; edit: Edit; rows: Rows; setRows: React.Dispatch<React.SetStateAction<Rows>>;
}) {
  const [open, setOpen] = useState(true);
  const [focus, setFocus] = useState<Field | null>(null);
  const [folded, setFolded] = useState<Field[]>(fields.slice(1));
  // Finish a row on an outside click or keyboard navigation. A drag, a
  // picker losing focus, or moving between its fields is still the same edit.
  const hasDrafts = fields.some(name => rows[name].length > 0);
  useEffect(() => {
    if (!hasDrafts) return;
    function outside(event: Event) {
      const field = event.target instanceof Element
        ? event.target.closest<HTMLElement>(".b-field")?.dataset.field : undefined;
      setRows(prev => leaveRows(prev, field));
    }
    function tab(event: KeyboardEvent) {
      if (event.key === "Tab") document.addEventListener("focusin", outside, {once:true});
    }
    document.addEventListener("click", outside, true);
    document.addEventListener("keydown", tab);
    return () => {
      document.removeEventListener("click", outside, true);
      document.removeEventListener("keydown", tab);
      document.removeEventListener("focusin", outside);
    };
  }, [hasDrafts, setRows]);

  function expand() {
    setRows(prev => leaveRows(prev));
    setFocus(null);
    setOpen(!open);
  }
  const saved = {
    Boundary: space.boundaries.length,
    Rank: space.ranks.length,
    Shape: space.ranks.reduce<number>((n, rank) => n + (rank ? space.sizes[rank].length : 0), 0),
  };
  function reveal(name: Field) {
    setFolded(prev => prev.filter(f => f !== name));
  }
  // The trailing + is a hint in the gutter once three squares are in use.
  // Grow from the fourth square, easing onto the full grid at eight.
  const count = (name: Field) => saved[name] + (folded.includes(name) ? 0 : added(rows[name]));
  // A schedule spans two squares, but its initial rank picker only uses one.
  const shapes = 2 * count("Shape") - rows.Shape.filter(s => s.form.kind === "picker").length;
  const longest = Math.max(count("Boundary"), count("Rank"), shapes);
  const t = Math.min(1, Math.max(0, (longest - 3) / 5));
  const growth = t * (1 + t * (1 - t));
  return <Disclosure open={open} className="b-config" aria-label="Space" style={{"--bench-growth":growth} as CSSProperties}>
    <div className="b-head ll-grid" data-compact={!open}>
      <h1 className="ll-heading-6">
        <button onClick={expand} aria-expanded={open} aria-controls="b-space">Space</button>
      </h1>
      <div className="b-tags">
        {fields.map(name => <button key={name} className="b-tag" aria-pressed={focus === name}
          onClick={() => {
            setRows(prev => leaveRows(prev));
            setOpen(true);
            if (focus !== name) reveal(name);
            setFocus(focus === name ? null : name);
          }}>{name}</button>)}
      </div>
      <button className="b-sign" aria-label={open ? "Collapse Space" : "Expand Space"} aria-expanded={open}
        onClick={expand} aria-controls="b-space">{open ? "( − )" : "( + )"}</button>
      {!open && space.ranks.length > 0 && <div className="b-field-content">
        <Gallery label="Space preview">
          {space.ranks.map(r =>
            <button key={r} className="b-option b-mini" data-card={r} onClick={expand} aria-label={"Expand Space preview " + r + "D"}>
              <Shape values={samples[r]} scale={samples[r][0] || 1} />
            </button>)}
        </Gallery>
      </div>}
    </div>
    <div id="b-space" hidden={!open}>
      {fields.map(name => {
        const compact = folded.includes(name);
        const fold = () => {
          setRows(prev => leaveRows(prev));
          if (compact) reveal(name);
          else setFolded(prev => [...prev, name]);
        };
        const row: CardRow = {
          compact, expand: () => reveal(name),
          slots: rows[name],
          update: slots => setRows(prev => ({...prev, [name]:slots})),
        };
        return <Disclosure open={!compact} key={name} className={"b-field ll-grid b-" + name.toLowerCase()}
          data-field={name} data-compact={compact} hidden={focus !== null && name !== focus}>
          <h2 className="ll-heading-6">
            <button aria-expanded={!compact} aria-controls={"b-" + name} onClick={fold}>{name}</button>
          </h2>
          <button className="b-sign" aria-expanded={!compact} aria-controls={"b-" + name} onClick={fold}
            aria-label={(compact ? "Expand " : "Collapse ") + name}>{compact ? "( + )" : "( − )"}</button>
          <div id={"b-" + name} className="b-field-content" hidden={compact && !saved[name]}>
            {name === "Boundary" ? <BoundaryCards {...row} items={space.boundaries}
              change={boundaries => edit({...space, boundaries})} /> :
              name === "Rank" ? <RankCards {...row} selected={space.ranks}
                change={ranks => edit({...space, ranks})} /> :
              <ShapeCards {...row} space={space} change={edit} />}
          </div>
        </Disclosure>;
      })}
    </div>
  </Disclosure>;
}

type Draft = { before: Space[]; current: Space; after: Space[] };
function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function savedSpace() {
  try { return localStorage.getItem(storageKey); } catch { return null; }
}

export function Bench() {
  const [draft, setDraft] = useState<Draft | null>(null);
  // Unfinished cards never enter the saved plan or undo history.
  const [rows, setRows] = useState<Rows>(blankRows);
  const [project, setProject] = useState(0);
  const [review, setReview] = useState(false);
  const saved = useSyncExternalStore(subscribe, savedSpace, () => null);
  const previous = useMemo(() => draft ? null : restoreSpace(saved), [draft, saved]);
  const scroller = useRef<HTMLDivElement>(null);
  const offset = useRef(0);
  const {before, current:space, after} = draft ?? {before:[], current:initialSpace, after:[]};
  const plan = useMemo(() => spacePlan(space), [space]);

  useEffect(() => {
    if (!draft) return;
    try { localStorage.setItem(storageKey, JSON.stringify(draft.current)); } catch { /* In-memory editing still works. */ }
  }, [draft]);

  const typing = useRef<string | undefined>(undefined);
  function edit(next: Space, group?: string) {
    if (JSON.stringify(space) === JSON.stringify(next)) return;
    const merge = group !== undefined && group === typing.current;
    typing.current = group;
    setDraft({before:merge ? before : [...before.slice(-49),space], current:next, after:[]});
  }
  function restore(state: Draft) {
    typing.current = undefined;
    setRows(blankRows);
    setDraft(state);
  }
  const undo = before.length ? () => restore({before:before.slice(0,-1),current:before[before.length-1],after:[space,...after]}) : null;
  const redo = after.length ? () => restore({before:[...before,space],current:after[0],after:after.slice(1)}) : null;
  function switchView(next: boolean) {
    if (next === review) return;
    if (next) offset.current = scroller.current?.scrollTop || 0;
    setRows(prev => leaveRows(prev));
    setReview(next);
    requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = next ? 0 : offset.current; });
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || (event.target instanceof Element && event.target.closest("input"))) return;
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
    <BenchMenu actions={{
      ...(previous && (previous.ranks.length || previous.boundaries.length)
        ? {"Resume last space": () => { setRows(blankRows); edit(previous); switchView(false); }} : {}),
      Undo: undo, Redo: redo,
      "Reset space": draft ? () => {
        switchView(false);
        edit(initialSpace);
        setRows(blankRows);
        setProject(n => n + 1);
      } : null,
      "Download space JSON": plan.environments ? () => download(space) : null}} />
    <main className="ll-scroller b-page" ref={scroller} onBlurCapture={() => { typing.current = undefined; }}>
      <div hidden={review}><SpaceEditor key={project} space={space} edit={edit} rows={rows} setRows={setRows} /></div>
      {review && <Review plan={plan} download={() => download(space)} />}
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
