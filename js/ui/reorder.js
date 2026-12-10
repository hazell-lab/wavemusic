// drag to reorder, for playlist rows and the queue. it adds to the move up and
// move down buttons and never replaces them: dragging needs a pointer, the
// buttons work from the keyboard and with assistive technology (wcag 2.5.7).

// where an item dropped at pointer height y lands, given the vertical
// midpoints of the other items in order. returns the new index, 0..mids.length
export function dropIndex(y, mids) {
  let index = 0;
  while (index < mids.length && y > mids[index]) index += 1;
  return index;
}

// handleSelector: the grip inside an item. itemSelector: the items.
// onDrop(item, fromIndex, toIndex) runs only when the position changed.
export function wireReorder({ root = document, handleSelector, itemSelector, onDrop }) {
  let drag = null;

  function clearMarks() {
    if (!drag) return;
    drag.others.forEach((other) => other.classList.remove("is-drop-before", "is-drop-after"));
  }

  function end(commit) {
    if (!drag) return;
    const { item, from, to, handle, pointerId } = drag;
    clearMarks();
    item.classList.remove("is-dragging");
    item.style.removeProperty("--drag-y");
    document.documentElement.classList.remove("is-reordering");
    if (handle.hasPointerCapture && handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    drag = null;
    if (commit && to !== from) onDrop(item, from, to);
  }

  root.addEventListener("pointerdown", (event) => {
    const handle = event.target.closest(handleSelector);
    if (!handle || event.button > 0) return;
    const item = handle.closest(itemSelector);
    const list = item && item.parentElement;
    if (!list) return;
    event.preventDefault();
    const items = [...list.children].filter((el) => el.matches(itemSelector));
    const from = items.indexOf(item);
    const others = items.filter((el) => el !== item);
    drag = { item, handle, from, to: from, others, startY: event.clientY, pointerId: event.pointerId };
    try {
      handle.setPointerCapture(event.pointerId);
    } catch {
      // no live pointer (a synthetic event): moves still arrive through the document
    }
    item.classList.add("is-dragging");
    document.documentElement.classList.add("is-reordering");
  });

  root.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.item.style.setProperty("--drag-y", event.clientY - drag.startY + "px");
    const mids = drag.others.map((el) => {
      const box = el.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    drag.to = dropIndex(event.clientY, mids);
    clearMarks();
    // mark the gap the item would land in
    if (drag.to !== drag.from) {
      if (drag.to < drag.others.length) drag.others[drag.to].classList.add("is-drop-before");
      else drag.others[drag.others.length - 1].classList.add("is-drop-after");
    }
  });

  root.addEventListener("pointerup", (event) => {
    if (drag && event.pointerId === drag.pointerId) end(true);
  });
  root.addEventListener("pointercancel", () => end(false));
  root.addEventListener("keydown", (event) => {
    if (drag && event.key === "Escape") {
      event.stopPropagation();
      end(false);
    }
  }, true);
}
