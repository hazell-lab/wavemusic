// global keyboard shortcuts. they stay out of the way while typing and
// leave native keys alone on focused controls.

export const SHORTCUTS = [
  ["Space or K", "Play or pause"],
  ["Shift + Right", "Next track"],
  ["Shift + Left", "Previous track or restart"],
  ["Right / Left", "Seek forward or back 5 seconds"],
  ["M", "Mute or unmute"],
  ["S", "Shuffle on or off"],
  ["R", "Cycle repeat: off, all, one"],
  ["Q", "Open the player and queue"],
  ["F", "Open or leave the listening room"],
  ["/", "Search"],
  ["1 to 4", "Pick an answer in Needle Drop"],
  ["Ctrl + Z", "Undo a removal, for 30 seconds"],
  ["?", "Show these shortcuts"],
  ["Esc", "Close menus, dialogs and the player sheet"]
];

// letters and signs can be switched off, for people who use voice control or
// press keys by accident. space, arrows and escape always work
export function createShortcutSetting(storage) {
  let on = storage.read("shortcuts.v1", true) !== false;
  const show = () => (document.documentElement.dataset.shortcuts = on ? "on" : "off");
  show();
  return {
    get on() {
      return on;
    },
    set(next) {
      on = next;
      storage.write("shortcuts.v1", on);
      show();
    }
  };
}

const isCharacter = (event) => event.key.length === 1 && event.code !== "Space";

function isTyping(el) {
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  if (el.tagName === "INPUT") return !["button", "checkbox", "radio", "submit", "reset"].includes(el.type);
  return false;
}

// keys a focused control already uses for itself
function ownsKey(el, event) {
  if (!el) return false;
  const tag = el.tagName;
  if (event.code === "Space" && (tag === "BUTTON" || tag === "A" || tag === "SUMMARY" || el.type === "radio" || el.type === "checkbox")) return true;
  if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && (el.type === "range" || el.type === "radio" || el.getAttribute("role") === "menuitem")) {
    return true;
  }
  return false;
}

export function wireKeyboard({ player, setting, onShortcuts, onSearch, onQueue, onRoom, onUndo, onEscape, onGame }) {
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z") {
      // text fields keep their own undo
      if (!isTyping(document.activeElement) && !document.getElementById("dialog").open && onUndo()) event.preventDefault();
      return;
    }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    const active = document.activeElement;

    if (event.key === "Escape") {
      onEscape();
      return;
    }
    if (!setting.on && isCharacter(event)) return;
    if (isTyping(active) || ownsKey(active, event)) return;
    if (document.getElementById("dialog").open) return;

    if (onGame(event)) {
      event.preventDefault();
      return;
    }

    const key = event.key;
    let handled = true;
    if (event.code === "Space" || key === "k" || key === "K") player.togglePlay();
    else if (key === "ArrowRight" && event.shiftKey) player.next();
    else if (key === "ArrowLeft" && event.shiftKey) player.previous();
    else if (key === "ArrowRight") player.seekBy(5);
    else if (key === "ArrowLeft") player.seekBy(-5);
    else if (key === "m" || key === "M") player.toggleMute();
    else if (key === "s" || key === "S") onShortcutToggle("shuffle");
    else if (key === "r" || key === "R") onShortcutToggle("repeat");
    else if (key === "q" || key === "Q") onQueue();
    else if (key === "f" || key === "F") onRoom();
    else if (key === "/") onSearch();
    else if (key === "?") onShortcuts();
    else handled = false;

    if (handled) event.preventDefault();
  });

  function onShortcutToggle(which) {
    const button = document.getElementById(which === "shuffle" ? "shuffle-btn" : "repeat-btn");
    if (button) button.click();
  }
}
