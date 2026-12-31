import { Children, useEffect, useRef, useState, type ReactNode } from "react";

type Page = {
  first: number;
  last: number;
  total: number;
  move: (direction: number) => void;
};

// Native touch and trackpad scrolling, plus mouse dragging for long rows.
export function Gallery({label, page, children, current}: {
  label: string; page?: Page; children: ReactNode; current?: number;
}) {
  const count = Children.count(children);
  const rail = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const back = !edges.start || (page && page.first > 0);
  const next = !edges.end || (page && page.last < page.total);

  useEffect(() => {
    const track = rail.current!;
    function measure() {
      const start = track.scrollLeft <= 1;
      const end = track.scrollWidth - track.clientWidth - track.scrollLeft < 2;
      setEdges(prev => prev.start === start && prev.end === end ? prev : { start, end });
    }
    // Keep the active slot in view across disclosure and viewport changes.
    const observer = new ResizeObserver(() => {
      const target = current === undefined ? null : track.children[current];
      if (target) {
        const box = target.getBoundingClientRect();
        const viewport = track.getBoundingClientRect();
        if (box.left < viewport.left) track.scrollLeft += box.left - viewport.left;
        else if (box.right > viewport.right) track.scrollLeft += box.right - viewport.right;
      }
      measure();
    });
    observer.observe(track);
    track.addEventListener("scroll", measure);
    measure();
    return () => { observer.disconnect(); track.removeEventListener("scroll", measure); };
  }, [page?.first, page?.last, current, count]);

  function move(direction: number) {
    const el = rail.current!;
    if (page && (direction > 0 ? edges.end : edges.start)) {
      page.move(direction);
      requestAnimationFrame(() => { el.scrollLeft = direction > 0 ? 0 : el.scrollWidth; });
    } else {
      el.scrollBy({ left: direction * el.clientWidth * .86,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }

  return <div className="b-gallery" role="group" aria-label={label}>
    <div className="b-track" ref={rail}
      onPointerDown={event => {
        const el = event.currentTarget;
        drag.current = !(event.target instanceof HTMLInputElement) && event.pointerType === "mouse" && event.button === 0 && el.scrollWidth > el.clientWidth
          ? {x:event.clientX, left:el.scrollLeft, moved:false} : null;
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (!start || !event.buttons) return;
        const distance = event.clientX - start.x;
        const el = event.currentTarget;
        if (!start.moved) {
          if (Math.abs(distance) < 6) return;
          el.setPointerCapture(event.pointerId);
          start.moved = true;
          el.classList.add("is-dragging");
        }
        el.scrollLeft = start.left - distance;
      }}
      onLostPointerCapture={event => event.currentTarget.classList.remove("is-dragging")}
      onClickCapture={event => {
        if (event.detail && drag.current?.moved) event.stopPropagation();
      }}>
      {children}
    </div>
    {(back || next) && <div className="b-scroll">
      {page && <span>{page.first + 1}–{page.last} / {page.total.toLocaleString("en-US")}</span>}
      <button type="button" aria-label={"Previous " + label.toLowerCase()} disabled={!back} onClick={() => move(-1)}>←</button>
      <button type="button" aria-label={"Next " + label.toLowerCase()} disabled={!next} onClick={() => move(1)}>→</button>
    </div>}
  </div>;
}
