// One scheduler per mounted workspace. Keep the cooldown across case switches.
export function observeJira(
  win: Window,
  doc: Document,
  refresh: () => Promise<void> | undefined,
) {
  let last = Date.now(),
    pending = false;
  function check() {
    if (
      pending ||
      doc.visibilityState !== "visible" ||
      Date.now() - last < 20000
    )
      return;
    const operation = refresh();
    if (!operation) return;
    last = Date.now();
    pending = true;
    void operation.finally(() => {
      pending = false;
    });
  }
  const timer = win.setInterval(check, 60000);
  win.addEventListener("focus", check);
  doc.addEventListener("visibilitychange", check);
  return () => {
    win.clearInterval(timer);
    win.removeEventListener("focus", check);
    doc.removeEventListener("visibilitychange", check);
  };
}
