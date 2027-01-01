import { Component, createRef, type ComponentPropsWithoutRef } from "react";

// When controls wrap, keep the following headings within reach.
// A heading beside the floating bar can use the full height of the page.
function wrappedHeadings(element: HTMLElement, pane: HTMLElement, bottom: number) {
  const row = element.closest(".b-field");
  if (!row?.nextElementSibling) return 0;
  const track = row.querySelector(".b-track");
  const first = track?.firstElementChild, last = track?.lastElementChild;
  if (!(first instanceof HTMLElement) || !(last instanceof HTMLElement) || last.offsetTop <= first.offsetTop) return 0;
  // Don't pull the page down when revisiting an earlier input.
  if (element !== row && element !== last && element.nextElementSibling !== last) return 0;
  const bar = pane.parentElement?.querySelector(".b-bar")?.getBoundingClientRect();
  let shift = 0;
  for (let sibling: Element | null = row.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
    if (sibling.hasAttribute("hidden")) continue;
    if (!sibling.classList.contains("b-field")) break;
    const title = sibling.querySelector("h2")!.getBoundingClientRect();
    const sign = sibling.querySelector(".b-sign")!.getBoundingClientRect();
    const beside = bar && (sign.right <= bar.left || title.left >= bar.right);
    shift = Math.max(shift, Math.max(title.bottom, sign.bottom) - (beside ? bar.bottom : bottom));
    if (sibling.getAttribute("data-compact") !== "true") break;
  }
  return shift;
}

// Scroll just the page, giving the active input priority on short screens.
export function revealInPane(element: HTMLElement, activePart?: HTMLElement): void {
  const pane = element.closest<HTMLElement>(".b-page");
  if (!pane || !element.offsetHeight) return;
  const box = element.getBoundingClientRect();
  const frame = pane.getBoundingClientRect();
  const style = getComputedStyle(pane);
  const top = frame.top + parseFloat(style.scrollPaddingTop);
  const bottom = frame.bottom - parseFloat(style.scrollPaddingBottom);
  if (activePart && box.height > bottom - top) return revealInPane(activePart);
  // Keep a wrapped + with the active card when both fit.
  const next = element.closest(".b-track > *")?.nextElementSibling;
  const shapes = element.closest(".b-length, .b-rank")?.parentElement?.querySelector(".b-shapes-head");
  const end = Math.max(next?.matches(".b-slot") ? next.getBoundingClientRect().bottom : box.bottom,
    shapes?.getBoundingClientRect().bottom ?? 0);
  const edge = end - box.top <= bottom - top ? Math.max(box.bottom, end) : box.bottom;
  const delta = Math.min(box.top - top, Math.max(edge - bottom, wrappedHeadings(element, pane, bottom)));
  if (Math.abs(delta) >= 1) pane.scrollTop += delta;
}

type Props = ComponentPropsWithoutRef<"section"> & { open: boolean };

// Measure both sides of React replacing a summary with an editor. Only the
// row changes height. No scaling or reparenting of interactive controls.
export class Disclosure extends Component<Props, object, number | null> {
  private row = createRef<HTMLElement>();
  private stop?: () => void;

  getSnapshotBeforeUpdate(prev: Props) {
    const row = this.row.current!;
    return prev.open !== this.props.open && row.offsetHeight ? row.getBoundingClientRect().height : null;
  }

  componentWillUnmount() { this.stop?.(); }

  componentDidUpdate(prev: Props, _state: object, from?: number | null) {
    if (prev.open === this.props.open && prev.hidden === this.props.hidden) return;
    this.stop?.();
    const row = this.row.current!;
    if (!row.offsetHeight) return;
    const {open} = this.props;
    const body = row.querySelector<HTMLElement>(":scope > .b-field-content, :scope > #b-space");
    const track = body?.querySelector<HTMLElement>(".b-track[data-current]");
    const target = track?.children[Number(track.dataset.current)];
    const follow = () => {
      if (open && row.classList.contains("b-field")) revealInPane(target instanceof HTMLElement ? target : row);
    };
    const to = row.getBoundingClientRect().height;
    if (from == null || Math.abs(to - from) < 1 || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      follow();
      return;
    }

    const empty = !body?.querySelector("[data-card], .b-length-card");
    const duration = !open ? 140 : empty ? 160 : 210;
    const height = row.animate(
      [{height: from + "px", overflow: "clip"}, {height: to + "px", overflow: "clip"}],
      {duration, easing:"cubic-bezier(.165,.84,.44,1)"},
    );
    // Make room before revealing the contents. Clip only during the motion
    // so even an interrupted open cannot paint over the neighboring header.
    const fade = body && !body.hidden ? body.animate(
      [{opacity:0}, {opacity:0, offset:open && empty ? .44 : .28}, {opacity:1}],
      {duration, easing:"linear"},
    ) : null;
    const observer = new ResizeObserver(follow);
    if (open) observer.observe(row);
    const finish = () => {
      if (this.stop !== finish) return;
      this.stop = undefined;
      observer.disconnect();
      height.cancel();
      fade?.cancel();
      row.removeEventListener("pointerdown", finish, true);
      row.removeEventListener("wheel", finish, true);
      row.removeEventListener("focusin", finish, true);
    };
    this.stop = finish;
    row.addEventListener("pointerdown", finish, true);
    row.addEventListener("wheel", finish, true);
    row.addEventListener("focusin", finish, true);
    height.onfinish = () => {
      if (this.stop !== finish) return;
      finish();
      follow();
    };
  }

  render() {
    const {open, ...props} = this.props;
    return <section {...props} data-compact={!open} ref={this.row} />;
  }
}
