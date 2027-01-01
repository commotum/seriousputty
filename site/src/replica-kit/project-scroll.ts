// Project rows and Bench share the same free scroll and drag momentum.
// Interactive strips delay pointer capture until a drag so clicks reach the cards.
export function attachProjectScroll(slider: HTMLElement, { interactive = false } = {}) {
  const originalDraggingClass = slider.classList.contains("is-replica-dragging");
  let dragging = false;
  let dragStartX = 0;
  let dragStartScrollLeft = 0;
  let dragged = false;
  let activePointerId: number | null = null;
  let lastPointerX = 0;
  let lastPointerTime = 0;
  let dragVelocity = 0;
  let momentumFrame = 0;
  const cancelMomentum = () => {
    if (momentumFrame) cancelAnimationFrame(momentumFrame);
    momentumFrame = 0;
  };
  const capture = (id: number) => {
    slider.setPointerCapture(id);
    slider.classList.add("is-replica-dragging");
  };
  const pointerDown = (event: PointerEvent) => {
    cancelMomentum();
    dragged = false;
    if (event.button !== 0 || event.pointerType !== "mouse") return;
    if (interactive && (slider.scrollWidth <= slider.clientWidth || event.target instanceof HTMLInputElement)) return;
    dragging = true;
    activePointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartScrollLeft = slider.scrollLeft;
    lastPointerX = event.clientX;
    lastPointerTime = performance.now();
    dragVelocity = 0;
    if (!interactive) capture(event.pointerId);
  };
  const pointerMove = (event: PointerEvent) => {
    if (!dragging || event.pointerId !== activePointerId || !event.buttons) return;
    const delta = event.clientX - dragStartX;
    if (interactive && !dragged && Math.abs(delta) <= 3) return;
    if (Math.abs(delta) > 3) {
      if (interactive && !dragged) capture(event.pointerId);
      dragged = true;
    }
    slider.scrollLeft = dragStartScrollLeft - delta;
    const now = performance.now();
    const elapsed = Math.max(1, now - lastPointerTime);
    const instantaneousVelocity = (lastPointerX - event.clientX) / elapsed;
    dragVelocity = dragVelocity * 0.55 + instantaneousVelocity * 0.45;
    lastPointerX = event.clientX;
    lastPointerTime = now;
  };
  const pointerUp = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    activePointerId = null;
    if (slider.hasPointerCapture(event.pointerId)) {
      slider.releasePointerCapture(event.pointerId);
    }
    slider.classList.remove("is-replica-dragging");
    if (!dragged || Math.abs(dragVelocity) < 0.02) return;
    if (interactive && (performance.now() - lastPointerTime > 80 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    let previous = performance.now();
    const glide = (now: number) => {
      const elapsed = Math.min(32, now - previous);
      previous = now;
      const before = slider.scrollLeft;
      slider.scrollLeft += dragVelocity * elapsed;
      dragVelocity *= 0.94 ** (elapsed / 16.667);
      const atEdge = Math.abs(slider.scrollLeft - before) < 0.1;
      if (!atEdge && Math.abs(dragVelocity) >= 0.02) {
        momentumFrame = requestAnimationFrame(glide);
      } else {
        momentumFrame = 0;
      }
    };
    momentumFrame = requestAnimationFrame(glide);
  };
  const suppressDraggedClick = (event: MouseEvent) => {
    if (!dragged || !event.detail) return;
    event.preventDefault();
    event.stopPropagation();
    dragged = false;
  };
  const wheel = (event: WheelEvent) => {
    const horizontalDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.shiftKey
        ? event.deltaY
        : 0;
    if (horizontalDelta === 0 || event.ctrlKey) return;
    cancelMomentum();
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 40
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? 800
        : 1;
    const previous = slider.scrollLeft;
    slider.scrollLeft += horizontalDelta * unit;
    const moved = Math.abs(slider.scrollLeft - previous) > 0.5;
    if (moved) event.preventDefault();
  };
  const preventNativeDrag = (event: DragEvent) => event.preventDefault();
  slider.addEventListener("pointerdown", pointerDown);
  slider.addEventListener("pointermove", pointerMove);
  slider.addEventListener("pointerup", pointerUp);
  slider.addEventListener("pointercancel", pointerUp);
  slider.addEventListener("lostpointercapture", pointerUp);
  slider.addEventListener("click", suppressDraggedClick, true);
  slider.addEventListener("wheel", wheel, { passive: false });
  slider.addEventListener("dragstart", preventNativeDrag);

  return () => {
    slider.removeEventListener("pointerdown", pointerDown);
    slider.removeEventListener("pointermove", pointerMove);
    slider.removeEventListener("pointerup", pointerUp);
    slider.removeEventListener("pointercancel", pointerUp);
    slider.removeEventListener("lostpointercapture", pointerUp);
    slider.removeEventListener("click", suppressDraggedClick, true);
    slider.removeEventListener("wheel", wheel);
    slider.removeEventListener("dragstart", preventNativeDrag);
    cancelMomentum();
    if (activePointerId !== null && slider.hasPointerCapture(activePointerId)) {
      slider.releasePointerCapture(activePointerId);
    }
    slider.classList.toggle("is-replica-dragging", originalDraggingClass);
  };
}
