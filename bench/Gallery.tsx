import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { attachProjectScroll } from "../site/src/replica-kit/project-scroll";

type GalleryProps = {label: string} & (
  {children: ReactNode; current?: number; total?: never} |
  {children: (index: number) => ReactNode; total: number; current?: never}
);

// The largest shape sweeps exceed browsers' maximum scroll widths. Slide this
// span along the sequence as needed, keeping the visible cards in place.
const span = 8192;
const buffer = 16;

export function Gallery({label, children, current, total}: GalleryProps) {
  const rail = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({base:0, first:0, last:buffer * 2});

  useLayoutEffect(() => attachProjectScroll(rail.current!, {interactive:true}), []);

  useLayoutEffect(() => {
    if (current === undefined) return;
    const track = rail.current!;
    const origin = track.scrollLeft;
    const reveal = () => {
      const item = track.children[current];
      if (!item || !track.clientWidth) return;
      const box = item.getBoundingClientRect();
      const viewport = track.getBoundingClientRect();
      const style = getComputedStyle(track);
      const left = viewport.left + parseFloat(style.paddingLeft);
      const right = viewport.right - parseFloat(style.paddingRight);
      // Reveal the card being edited. Scrolling all the way to the following
      // add button would hide the partial card in the right gutter.
      // Recalculate from the original offset as the editor widens. A
      // temporary scroll on the first frame should not hide the first card.
      const start = track.scrollLeft + box.left - left;
      const end = track.scrollLeft + box.right - right;
      track.scrollLeft = Math.min(start, Math.max(origin, end));
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(track);
    reveal();
    return () => observer.disconnect();
  }, [current]);

  useLayoutEffect(() => {
    if (total === undefined || !total) return;
    const track = rail.current!;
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
      const next = {base, first, last};
      setRange(prev => prev.first === first && prev.last === last && prev.base === next.base
        ? prev : next);
    }
    function measure() {
      const card = track.firstElementChild;
      if (!card || !track.clientWidth) return;
      pitch = card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap);
      update();
    }
    function jump(event: KeyboardEvent) {
      if (event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      const end = event.key === "End";
      base = end ? maxBase : 0;
      track.scrollLeft = end ? track.scrollWidth : 0;
      update();
      track.focus({preventScroll:true});
    }
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    track.addEventListener("scroll", update, {passive:true});
    track.addEventListener("keydown", jump);
    measure();
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
      track.removeEventListener("keydown", jump);
    };
  }, [total]);

  // Reserve the omitted squares' exact width, including the gaps between them.
  const size = Math.min(total ?? 0, span);
  const base = Math.min(range.base, (total ?? 0) - size);
  const first = Math.min(range.first, Math.max(0, size - buffer));
  const last = Math.min(size, range.last);

  return <div className="b-gallery">
    <div className="b-track" ref={rail} role="group" aria-label={label}
      tabIndex={total === undefined ? undefined : 0}
      style={total === undefined ? undefined : {
        "--before": first, "--after": size - last,
      } as CSSProperties}>
      {typeof children === "function"
        ? Array.from({length:last-first}, (_,i) => children(base + first + i))
        : children}
    </div>
  </div>;
}
