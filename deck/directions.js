// ask for the way along the streets. the network of the whole city only loads when somebody
// needs it, and a worker searches it, so neither the start nor a frame waits for it.
import { route } from "./route.js";

export function createDirections(url, signal) {
  const jobs = new Map();
  let worker, last = 0;
  function start() {
    worker = new Worker(new URL("./directions-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: { id, line, error } }) => {
      if (error) console.warn("no directions", error);
      jobs.get(id)?.(line ? route(line) : null);
      jobs.delete(id);
    };
    worker.onerror = (event) => {
      console.warn("no directions", event.message);
      for (const answer of jobs.values()) answer(null);
      jobs.clear();
      // the next question starts a new one.
      worker.terminate();
      worker = null;
    };
    worker.postMessage({ url: url.href });
  }
  signal?.addEventListener("abort", () => worker?.terminate(), { once: true });
  // a route through these stops, or null where no street leads there.
  return (...stops) => new Promise((resolve) => {
    if (signal?.aborted) return;
    if (!worker) start();
    jobs.set(++last, resolve);
    worker.postMessage({ id: last, stops });
  });
}
