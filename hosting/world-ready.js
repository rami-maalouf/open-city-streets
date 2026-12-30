(() => {
  // a game left open in another tab must stop saving as the previous driver.
  if ("BroadcastChannel" in window) {
    const account = new BroadcastChannel("six-account");
    account.onmessage = event => {
      if (event.data !== "signed-out") return;
      const menu = new URL(location.href);
      menu.searchParams.delete("online");
      location.replace(menu);
    };
  }
  addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });

  // count a launch only when the city has finished loading and drawn a frame.
  const observer = new MutationObserver(check);
  function check() {
    const view = document.querySelector(".road-view");
    if (!view || view.querySelector(".loading") || !view.querySelector(".events")) return;
    observer.disconnect();
    clearTimeout(timeout);
    fetch("/api/world-ready", {
      method: "POST", headers: { "Content-Type": "text/plain" },
      body: location.pathname, redirect: "error", keepalive: true,
    }).catch(() => {});
  }
  const timeout = setTimeout(() => observer.disconnect(), 300000);
  observer.observe(document.body, { subtree: true, childList: true });
  check();
})();
