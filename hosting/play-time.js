// count how many visits begin to play and how long the city stays on their screen. the page only sends its own
// name and a fixed step. the server keeps hourly totals and nothing about the visitor, see analytics.js.
(() => {
  // a check that drives the game is not a visit.
  if (navigator.webdriver) return;
  const steps = [1, 2, 5, 10, 20, 30, 60];
  const count = minutes => fetch("/api/activity", {
    method: "POST", headers: { "Content-Type": "text/plain" },
    body: location.pathname + " " + minutes, redirect: "error", keepalive: true,
  }).catch(() => {});

  function begin() {
    count(0);
    let quarters = 0;
    // a quarter of a minute counts only while the city is visible. a tab in the background or a closed laptop adds nothing.
    const clock = setInterval(() => {
      if (document.hidden) return;
      const minutes = ++quarters / 4;
      if (steps.includes(minutes)) count(minutes);
      if (minutes === steps.at(-1)) clearInterval(clock);
    }, 15000);
  }

  // the city has finished loading and drawn a frame, by the same signs as in world-ready.js.
  const observer = new MutationObserver(check);
  function check() {
    const view = document.querySelector(".road-view");
    if (!view || view.querySelector(".loading") || !view.querySelector(".events")) return;
    observer.disconnect();
    clearTimeout(timeout);
    begin();
  }
  const timeout = setTimeout(() => observer.disconnect(), 300000);
  observer.observe(document.body, { subtree: true, childList: true });
  check();
})();
