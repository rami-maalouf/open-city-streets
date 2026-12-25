// the button of the regional map, and the guide of a route.
export function atlasDock() {
  const dock = document.createElement("div");
  dock.className = "journey-dock";
  dock.innerHTML = `
    <button class="journey-open" type="button" aria-haspopup="dialog" title="Open regional map (O)" aria-label="Open regional map">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17"/></svg>
      <span>Atlas</span><kbd>O</kbd>
    </button>
    <button class="journey-guide" type="button" hidden><strong></strong><small></small></button>
    <button class="journey-stop" type="button" aria-label="Cancel route" hidden>×</button>`;
  return dock;
}
