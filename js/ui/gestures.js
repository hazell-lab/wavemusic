// touch gestures on the player: pull the sheet down to close it, and swipe the
// cover to change track. each one has a button that does the same.

const CLOSE_AT = 120;
const SWIPE_AT = 70;
const FLICK = 0.5; // px per ms

// follows one pointer along an axis and reports how far and how fast it went
function drag(node, { axis, when, move, end }) {
  let id = null;
  let start = 0;
  let last = 0;
  let lastTime = 0;
  let speed = 0;
  const at = (event) => (axis === "x" ? event.clientX : event.clientY);

  node.addEventListener("pointerdown", (event) => {
    if (id !== null || event.pointerType === "mouse" || event.target.closest("button, a, input") || !when()) return;
    id = event.pointerId;
    start = last = at(event);
    lastTime = event.timeStamp;
    speed = 0;
    node.setPointerCapture(id);
  });
  node.addEventListener("pointermove", (event) => {
    if (event.pointerId !== id) return;
    const now = at(event);
    const elapsed = event.timeStamp - lastTime;
    if (elapsed > 0) speed = (now - last) / elapsed;
    last = now;
    lastTime = event.timeStamp;
    move(now - start);
  });
  const finish = (event) => {
    if (event.pointerId !== id) return;
    id = null;
    const cancelled = event.type === "pointercancel";
    end(cancelled ? 0 : last - start, cancelled ? 0 : speed);
  };
  node.addEventListener("pointerup", finish);
  node.addEventListener("pointercancel", finish);
}

export function wirePullToClose({ sheet, handle, isOpen, onClose }) {
  drag(handle, {
    axis: "y",
    when: isOpen,
    move(distance) {
      sheet.style.transition = "none";
      sheet.style.transform = "translateY(" + Math.max(0, distance) + "px)";
    },
    end(distance, speed) {
      // without the inline styles the sheet's own transition takes over from here
      sheet.style.transition = "";
      if (distance > CLOSE_AT || (distance > 20 && speed > FLICK)) onClose();
      sheet.style.transform = "";
    }
  });
}

export function wireSwipe({ frame, cover, when, onNext, onPrevious }) {
  drag(frame, {
    axis: "x",
    when,
    move(distance) {
      cover.style.transform = "translateX(" + distance + "px)";
    },
    end(distance, speed) {
      const far = Math.abs(distance) > SWIPE_AT || (Math.abs(distance) > 20 && Math.abs(speed) > FLICK);
      if (far) (distance < 0 ? onNext : onPrevious)();
      // no new cover took over (the track restarted, or the queue ended), so it goes back
      if (cover.style.transform) {
        const from = cover.style.transform;
        cover.style.transform = "";
        cover.animate([{ transform: from }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      }
    }
  });
}
