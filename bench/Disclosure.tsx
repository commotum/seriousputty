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
  const card = element.closest<HTMLElement>(".b-track > *");
  const next = card?.nextElementSibling;
  const shapes = element.closest(".b-shape")?.parentElement?.querySelector(".b-shapes-head");
  const end = Math.max(next?.matches(".b-slot") ? next.getBoundingClientRect().bottom : box.bottom,
    shapes?.getBoundingClientRect().bottom ?? 0);
  const edge = end - box.top <= bottom - top ? Math.max(box.bottom, end) : box.bottom;
  // Keep the first line's title tappable below the menu if there's room.
  const first = card?.parentElement?.firstElementChild;
  const title = first instanceof HTMLElement && first.offsetTop === card?.offsetTop
    ? card.closest(".b-field")?.querySelector("h2") : null;
  const start = title ? Math.max(title.getBoundingClientRect().top, edge - (bottom - top)) : box.top;
  const delta = Math.min(start - top, Math.max(edge - bottom, wrappedHeadings(element, pane, bottom)));
  if (Math.abs(delta) >= 1) pane.scrollTop += delta;
}

type Props = ComponentPropsWithoutRef<"section"> & {open: boolean; layout: string};

function parts(row: HTMLElement) {
  const head = row.querySelector<HTMLElement>(":scope > .b-head");
  return Array.from((head ?? row).querySelectorAll<HTMLElement>(head
    ? ":scope > h1, :scope > .b-sign, :scope > .b-tags, .b-track"
    : ":scope > h2, :scope > .b-sign, .b-track > *"));
}

function position(node: HTMLElement) {
  const {left, right} = node.getBoundingClientRect();
  return {left, right, line:node.offsetTop};
}

type Layout = {height: number; right: number; positions: Map<HTMLElement, ReturnType<typeof position>>};

// Lay out the final grid once. Animating its actual width would wrap the last
// card onto a temporary line and mask it while the editor is still growing.
export class Disclosure extends Component<Props, object, Layout | null> {
  private row = createRef<HTMLElement>();
  private stop?: () => void;
  private slides: Animation[] = [];

  getSnapshotBeforeUpdate(prev: Props): Layout | null {
    const row = this.row.current!;
    if ((prev.open === this.props.open && prev.layout === this.props.layout) || !row.offsetHeight) return null;
    const {height} = row.getBoundingClientRect();
    const {right} = (row.querySelector(".b-head") ?? row).getBoundingClientRect();
    return {height, right, positions:new Map(parts(row).map(node => [node,position(node)]))};
  }

  private slide(row: HTMLElement, first: Layout) {
    const right = (row.querySelector(".b-head") ?? row).getBoundingClientRect().right;
    const timing = {duration:550, easing:"cubic-bezier(.16,1,.3,1)"};
    const nodes = parts(row).map(node => ({node, ...position(node)}));
    const slot = nodes.find(({node}) => node.matches(".b-slot"));
    const sign = nodes.find(({node}) => node.matches(".b-sign"));
    for (const {node, left, line} of nodes) {
      // Reveal the Space thumbnails behind the moving + as it makes room.
      if (node.matches(".b-track")) {
        const shift = first.right - right;
        const edge = sign && first.positions.get(sign.node)?.right;
        const inset = Math.max(0, (edge ?? 0) - left - shift);
        this.slides.push(node.animate([
          {translate:shift + "px", clipPath:"inset(0 0 0 " + inset + "px)"},
          {translate:"0px", clipPath:"inset(0)"},
        ], timing));
        continue;
      }
      // The picker takes over the square the user just pressed.
      const old = first.positions.get(node) ??
        (slot && node.matches(".b-picker") ? first.positions.get(slot.node) : undefined);
      const card = node.parentElement?.classList.contains("b-track");
      // A fresh + or a card crossing a line break shouldn't sweep across inputs.
      if (card && old && (old.line !== line || (node === slot?.node && left > old.left))) {
        this.slides.push(node.animate([{opacity:0},{opacity:1}], {delay:old.line === line ? 120 : 0, duration:180, fill:"backwards"}));
        continue;
      }
      const delta = old ? old.left - left : card && !this.props.open ? first.right - right : 0;
      if (Math.abs(delta) < .5) continue;
      this.slides.push(node.animate([{translate:delta + "px"}, {translate:"0px"}], timing));
    }
  }

  componentWillUnmount() {
    this.stop?.();
    this.slides.forEach(animation => animation.cancel());
  }

  componentDidUpdate(prev: Props, _state: object, first?: Layout | null) {
    const toggle = prev.open !== this.props.open;
    if (!toggle && prev.layout === this.props.layout && prev.hidden === this.props.hidden) return;
    this.slides.forEach(animation => animation.cancel());
    this.slides = [];
    const row = this.row.current!;
    if (!row.offsetHeight) { this.stop?.(); return; }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (first && !reduced) this.slide(row, first);
    // Inner disclosures own height changes when a card wraps to a new line.
    if (!toggle && !row.classList.contains("b-field")) return;
    this.stop?.();
    const {open} = this.props;
    const body = row.querySelector<HTMLElement>(":scope > .b-field-content, :scope > #b-space");
    const track = body?.querySelector<HTMLElement>(".b-track[data-current]");
    const target = track?.children[Number(track.dataset.current)];
    const follow = () => {
      if (open && row.classList.contains("b-field")) revealInPane(target instanceof HTMLElement ? target : row);
    };
    const to = row.getBoundingClientRect().height;
    if (!first || Math.abs(to - first.height) < 1 || reduced) {
      if (toggle || prev.hidden) follow();
      return;
    }

    const empty = !body?.querySelector("[data-card], .b-length-card");
    const duration = !toggle ? 270 : !open ? 140 : empty ? 160 : 210;
    const height = row.animate(
      [{height: first.height + "px", overflowY: "clip"}, {height: to + "px", overflowY: "clip"}],
      {duration, easing:"cubic-bezier(.165,.84,.44,1)"},
    );
    // Make room before revealing the contents. Clip only during the motion
    // so even an interrupted open cannot paint over the neighboring header.
    const fade = toggle && body && !body.hidden ? body.animate(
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
    const {open, layout, ...props} = this.props;
    return <section {...props} data-layout={layout} data-compact={!open} ref={this.row} />;
  }
}
