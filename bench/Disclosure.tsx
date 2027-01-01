import { Component, createRef, type ComponentPropsWithoutRef } from "react";

// Local copy of the Work project row's motion (enhance-case-items.ts).
const EXPO_EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";
const POWER4_EASE_OUT = "cubic-bezier(0.165, 0.84, 0.44, 1)";
function animationFinished(animation: Animation): Promise<void> {
  return animation.finished.then(
    () => undefined,
    () => undefined,
  );
}

function animateFlip(
  element: HTMLElement,
  first: DOMRect,
  duration: number,
  delay: number,
  animations: Set<Animation>,
  flipAnimations: WeakMap<HTMLElement, Animation>,
): Promise<void> | null {
  const last = element.getBoundingClientRect();
  if (
    first.width <= 0 ||
    first.height <= 0 ||
    last.width <= 0 ||
    last.height <= 0
  ) {
    return null;
  }

  const translateX = first.left - last.left;
  const translateY = first.top - last.top;
  const scaleX = first.width / last.width;
  const scaleY = first.height / last.height;
  element.style.transformOrigin = "0 0";
  element.style.willChange = "transform";
  const animation = element.animate(
    [
      {
        transform: `translate(${translateX}px, ${translateY}px) scale(${scaleX}, ${scaleY})`,
      },
      { transform: "translate(0, 0) scale(1, 1)" },
    ],
    {
      duration,
      delay,
      easing: EXPO_EASE_OUT,
      fill: "both",
    },
  );
  animations.add(animation);
  flipAnimations.set(element, animation);
  const finished = animationFinished(animation);
  void finished.finally(() => {
    animation.cancel();
    animations.delete(animation);
    if (flipAnimations.get(element) === animation) {
      flipAnimations.delete(element);
      element.style.removeProperty("transform-origin");
      element.style.removeProperty("will-change");
    }
  });
  return finished;
}

function animateHeight(
  element: HTMLElement,
  from: number,
  to: number,
  duration: number,
  easing: string,
  animations: Set<Animation>,
): Promise<void> {
  element.style.height = `${to}px`;
  const animation = element.animate(
    [{ height: `${from}px` }, { height: `${to}px` }],
    {
      duration,
      easing,
      fill: "both",
    },
  );
  animations.add(animation);
  const finished = animationFinished(animation);
  void finished.finally(() => {
    animation.cancel();
    animations.delete(animation);
  });
  return finished;
}

function animateOpacity(
  elements: HTMLElement[],
  opacity: number,
  duration: number,
  animations: Set<Animation>,
): Promise<void>[] {
  const motions: Promise<void>[] = [];
  for (const element of elements) {
    const from = Number.parseFloat(getComputedStyle(element).opacity) || 0;
    element.style.opacity = String(opacity);
    element.style.pointerEvents = opacity > 0 ? "auto" : "none";
    const animation = element.animate(
      [{ opacity: from }, { opacity }],
      {
        duration,
        easing: POWER4_EASE_OUT,
        fill: "both",
      },
    );
    animations.add(animation);
    const finished = animationFinished(animation);
    motions.push(finished);
    void finished.finally(() => {
      animation.cancel();
      animations.delete(animation);
    });
  }
  return motions;
}

type Props = ComponentPropsWithoutRef<"section"> & {open: boolean};
type Layout = {height: number; cards: Map<string, DOMRect>};

// Space previews its ranks. Each inner row previews its own saved cards.
function trackFor(row: HTMLElement, open: boolean) {
  const scope = row.classList.contains("b-config")
    ? row.querySelector(open ? ".b-rank" : ".b-head") : row;
  return scope?.querySelector<HTMLElement>(".b-track");
}

function visibleCards(track?: HTMLElement | null) {
  if (!track) return [];
  const viewport = track.getBoundingClientRect();
  return Array.from(track.querySelectorAll<HTMLElement>(":scope > [data-card]")).filter(card => {
    const rect = card.getBoundingClientRect();
    return rect.width && rect.right > viewport.left && rect.left < viewport.right;
  });
}

// Read the outgoing row before React replaces its editors with previews.
export class Disclosure extends Component<Props, object, Layout | null> {
  private row = createRef<HTMLElement>();
  private animations = new Set<Animation>();
  private flips = new WeakMap<HTMLElement, Animation>();
  private restore?: () => void;

  getSnapshotBeforeUpdate(prev: Props): Layout | null {
    const row = this.row.current!;
    if (prev.open === this.props.open || !row.offsetHeight ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const cards = visibleCards(trackFor(row, prev.open));
    return {
      height: row.getBoundingClientRect().height,
      cards: new Map(cards.map(card => [card.dataset.card!, card.getBoundingClientRect()])),
    };
  }

  private stop = () => {
    for (const animation of this.animations) animation.cancel();
    this.restore?.();
  };

  componentWillUnmount() { this.stop(); }

  componentDidUpdate(_prev: Props, _state: object, first?: Layout | null) {
    this.stop();
    const row = this.row.current!;
    if (!first || !row.offsetHeight) return;
    const {open} = this.props;
    const track = trackFor(row, open);
    const cards = visibleCards(track);
    const height = row.getBoundingClientRect().height;
    const scroll = track?.scrollLeft ?? 0;
    const motions: Promise<void>[] = [];
    if (track && cards.length && first.cards.size) {
      // Let cards travel outside the scroller, as Work does. Keep the
      // scrolled position of a preview opened partway along a long row.
      track.dataset.moving = "";
      if (scroll) track.style.translate = -scroll + "px";
      let index = 0;
      for (const card of cards) {
        const start = first.cards.get(card.dataset.card!);
        if (!start) continue;
        const motion = animateFlip(card, start, open ? 950 : 750,
          index++ * (open ? 100 : 80), this.animations, this.flips);
        if (motion) motions.push(motion);
      }
    }
    // The add slot has no preview. Treat it like Work's open-row buttons.
    const slot = open && track?.querySelector<HTMLElement>(":scope > .b-slot");
    if (slot) {
      slot.style.opacity = "0";
      motions.push(...animateOpacity([slot], 1, 750, this.animations));
    }
    motions.push(animateHeight(row, first.height, height, open ? 1050 : 950,
      open ? POWER4_EASE_OUT : EXPO_EASE_OUT, this.animations));
    const restore = () => {
      if (this.restore !== restore) return;
      this.restore = undefined;
      row.style.removeProperty("height");
      if (slot) {
        slot.style.removeProperty("opacity");
        slot.style.removeProperty("pointer-events");
      }
      if (track?.hasAttribute("data-moving")) {
        delete track.dataset.moving;
        track.style.removeProperty("translate");
        track.scrollLeft = scroll;
      }
      track?.removeEventListener("pointerdown", this.stop, true);
      row.removeEventListener("wheel", this.stop, true);
    };
    this.restore = restore;
    track?.addEventListener("pointerdown", this.stop, true);
    row.addEventListener("wheel", this.stop, true);
    void Promise.all(motions).then(restore);
  }

  render() {
    const {open, ...props} = this.props;
    return <section {...props} ref={this.row} />;
  }
}
