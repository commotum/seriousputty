import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { attachProjectScroll } from "../site/src/replica-kit/project-scroll";
import { revealInPane } from "./Disclosure";

export function Gallery({label, children, current}: {
  label: string; children: ReactNode; current?: number;
}) {
  const rail = useRef<HTMLDivElement>(null);

  // A picker and the input that replaces it share an index, but may
  // land on different lines. Follow the new element once, never each edit.
  const revealed = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const track = rail.current!;
    const item = current === undefined ? null : track.children.item(current);
    if (item === revealed.current) return;
    revealed.current = item;
    if (!(item instanceof HTMLElement) || !item.offsetHeight) return;
    if (item.matches(".b-length-card, .b-boundary-card[data-editing]") && !item.contains(document.activeElement)) {
      item.querySelector("input")?.focus({preventScroll:true});
    } else if (document.activeElement === document.body) {
      // Selecting or cancelling a picker removes the focused button. Leave
      // Tab at the replacement card (or +) without taking focus from a click.
      const value = item.querySelector<HTMLInputElement>("input.b-value");
      if (value) {
        value.focus({preventScroll:true});
        value.setSelectionRange(value.value.length, value.value.length);
      } else {
        const button = item instanceof HTMLButtonElement ? item : item.querySelector<HTMLButtonElement>(".b-face");
        button?.focus({preventScroll:true});
      }
    }
    revealInPane(item);
  });
  return <div className="b-gallery">
    <div className="b-track" ref={rail} role="group" aria-label={label} data-current={current}>
      {children}
    </div>
  </div>;
}

// The largest shape sweeps exceed browsers' maximum scroll widths. Slide this
// span along the sequence as needed, keeping the visible cards in place.
const span = 8192;
const buffer = 16;
function spacing(track: HTMLElement) {
  const card = track.firstElementChild!;
  const next = card.nextElementSibling;
  return next ? next.getBoundingClientRect().left - card.getBoundingClientRect().left :
    card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap);
}

export function ShapeGallery({total, header, children}: {
  total: number; header: ReactNode; children: (index: number, tabIndex: number) => ReactNode;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({base:0, first:0, last:buffer * 2, start:0, back:false, more:false});
  const pendingFocus = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    rail.current?.querySelector<HTMLElement>(`[data-index="${pendingFocus.current}"]`)?.focus({preventScroll:true});
    pendingFocus.current = null;
  }, [range]);

  useLayoutEffect(() => {
    if (!total) return;
    const track = rail.current!;
    const detach = attachProjectScroll(track, {interactive:true});
    const maxBase = Math.max(0, total - span);
    const size = Math.min(total, span);
    let base = 0;
    let pitch = 0;
    function update() {
      if (!pitch || !track.clientWidth) return;
      const index = Math.floor(track.scrollLeft / pitch);
      const visible = Math.ceil(track.clientWidth / pitch);
      if (maxBase > 0 && (index < buffer || index + visible + buffer >= span)) {
        const next = Math.max(0, Math.min(maxBase, base + index - span / 2));
        if (next !== base) {
          track.scrollLeft += (base - next) * pitch;
          base = next;
        }
      }
      const left = Math.floor(track.scrollLeft / pitch);
      const first = Math.max(0, left - buffer);
      const last = Math.min(size, left + visible + buffer);
      // Move focus before the focused card is recycled. Otherwise the browser
      // can clamp scrollLeft while the old window is being removed.
      const active = document.activeElement;
      if (active instanceof HTMLElement && active.parentElement === track) {
        const index = Number(active.dataset.index);
        if (index < base + first || index >= base + last) track.focus({preventScroll:true});
      }
      const start = base + Math.round(track.scrollLeft / pitch);
      const back = base > 0 || track.scrollLeft > 1;
      const more = base < maxBase || track.scrollWidth - track.clientWidth - track.scrollLeft > 1;
      const next = {base, first, last, start, back, more};
      setRange(prev => prev.first === first && prev.last === last && prev.base === next.base &&
        prev.start === start && prev.back === back && prev.more === more
        ? prev : next);
    }
    function measure() {
      const card = track.firstElementChild;
      if (!card || !track.clientWidth) return;
      // Use the browser's actual subpixel spacing for the omitted cards.
      // A fraction of a pixel per slot adds up across the 8192-slot window.
      pitch = spacing(track);
      track.style.setProperty("--pitch", pitch + "px");
      update();
    }
    function jump(event: KeyboardEvent) {
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        if (!(event.target instanceof HTMLElement)) return;
        // Adjacent shapes are already in the rendered buffer.
        const index = Number(event.target.dataset.index) + (event.key === "ArrowLeft" ? -1 : 1);
        track.querySelector<HTMLElement>(`[data-index="${index}"]`)?.focus();
        return;
      }
      if (event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      const end = event.key === "End";
      base = end ? maxBase : 0;
      track.scrollLeft = end ? track.scrollWidth : 0;
      const index = end ? total - 1 : 0;
      const rendered = track.querySelector<HTMLElement>(`[data-index="${index}"]`);
      if (rendered) rendered.focus({preventScroll:true});
      else pendingFocus.current = index;
      update();
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    track.addEventListener("scroll", update, {passive:true});
    track.addEventListener("keydown", jump);
    measure();
    return () => {
      detach();
      observer.disconnect();
      track.removeEventListener("scroll", update);
      track.removeEventListener("keydown", jump);
    };
  }, [total]);

  function page(direction: number) {
    const track = rail.current!;
    const gap = parseFloat(getComputedStyle(track).columnGap);
    const pitch = spacing(track);
    const count = Math.max(1, Math.floor((track.clientWidth + gap + 1) / pitch));
    track.scrollLeft = (Math.round(track.scrollLeft / pitch) + direction * count) * pitch;
  }
  // Reserve the omitted squares' exact width, including the gaps between them.
  const size = Math.min(total, span);
  const base = Math.min(range.base, total - size);
  const first = Math.min(range.first, Math.max(0, size - buffer));
  const last = Math.min(size, range.last);

  return <div className="b-gallery">
    <div className="b-inspect-head">
      {header}
      {(range.back || range.more) && <div className="b-pages">
        <button type="button" className="b-tag" aria-label="Previous shapes" disabled={!range.back} onClick={() => page(-1)}>←</button>
        <button type="button" className="b-tag" aria-label="Next shapes" disabled={!range.more} onClick={() => page(1)}>→</button>
      </div>}
    </div>
    <div className="b-track" ref={rail} role="group" aria-label="Shapes" tabIndex={-1}
      style={{
        "--before": first, "--after": size - last,
      } as CSSProperties}>
      {Array.from({length:last-first}, (_,i) => {
        const index = base + first + i;
        return children(index, index === range.start ? 0 : -1);
      })}
    </div>
  </div>;
}
