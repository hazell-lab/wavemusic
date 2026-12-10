// registers the offline shell (sw.js) where the browser allows it. failing to
// register is fine: the app works the same, just not offline.

export function registerOffline() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
