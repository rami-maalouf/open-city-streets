// decide which files of the city to hold, fetch them in the best order and copy them to
// the graphics card a slice at a time.
//
// a file is away until its memory is set aside. then it is coming, while the worker
// fetches and unpacks it, landing, while its numbers go to the graphics card, and here.
// the memory has a fixed size, so what the player left behind stays until something
// nearer needs its place. turning back costs nothing then.
import { pagesFor } from "./arena.js";

const patience = 1500;

export function createStream({ files, arena, open, show, hide, changed, signal }) {
  const held = new Map(), failed = new Map();
  let wanted = [], landing = [], limit = Infinity, coming = 0, retry;
  for (const file of files) file.need = pagesFor(file);

  function release(file) {
    const { state, pages, control } = held.get(file);
    if (state === "coming") coming--;
    control.abort();
    landing = landing.filter(job => job.file !== file);
    if (state === "here") hide(file);
    arena.give(pages);
    held.delete(file);
  }

  // rate says how many metres a file lies outside its reach. below zero it is needed, and
  // the lowest comes first. the nearest files get the memory when there is not enough.
  function aim(rate) {
    for (const file of files) file.rate = rate(file, held.has(file));
    const left = { ...arena.size };
    let full = false;
    wanted = files.filter(file => file.rate <= 0).sort((a, b) => a.rate - b.rate).filter(({ need }) => {
      for (const key in need) full ||= (left[key] -= need[key]) < 0;
      return !full;
    });
    const keep = new Set(wanted);
    // what takes no graphics memory does not wait until its place is needed.
    for (const [file, { state }] of [...held]) if (!keep.has(file) && (state !== "here" || !file.vertices)) release(file);
    for (const file of failed.keys()) if (!keep.has(file)) failed.delete(file);
    landing.sort((a, b) => a.file.rate - b.file.rate);
    request();
  }

  // everything wanted fits, so there is always something left behind to give way.
  function reserve(file) {
    let pages;
    while (!(pages = arena.take(file.need))) {
      let last;
      for (const [other, { state }] of held) {
        if (state === "here" && !wanted.includes(other) && !(other.rate < last?.rate)) last = other;
      }
      if (!last) return;
      release(last);
    }
    return pages;
  }

  function request() {
    if (signal.aborted) return;
    clearTimeout(retry);
    let next = Infinity;
    for (const file of wanted) {
      if (coming >= limit) break;
      if (held.has(file)) continue;
      const wait = failed.get(file)?.until - performance.now();
      if (wait > 0) {
        next = Math.min(next, wait);
        continue;
      }
      const pages = reserve(file);
      if (!pages) break;
      fetchFile(file, pages);
    }
    if (Number.isFinite(next)) retry = setTimeout(request, next + 1);
  }

  async function fetchFile(file, pages) {
    const control = new AbortController(), entry = { state: "coming", pages, control };
    held.set(file, entry);
    coming++;
    try {
      const data = await open(file, pages, control.signal);
      if (control.signal.aborted) return;
      coming--;
      entry.state = "landing";
      failed.delete(file);
      landing.push({ file, data, steps: arena.copy(pages, data) });
    } catch (error) {
      if (control.signal.aborted) return;
      const attempts = (failed.get(file)?.attempts ?? 0) + 1;
      failed.set(file, { attempts, until: performance.now() + Math.min(30000, patience * 2 ** (attempts - 1)) });
      release(file);
      console.warn("scenery will retry", file.name, error);
    }
    request();
    changed();
  }

  signal.addEventListener("abort", () => {
    clearTimeout(retry);
    for (const { control } of held.values()) control.abort();
    landing = [];
  }, { once: true });

  return {
    aim,
    // copy at most this many bytes. true when there was something to copy.
    land(bytes) {
      const busy = landing.length > 0;
      while (landing.length && bytes > 0) {
        const { file, data, steps } = landing[0], { value, done } = steps.next();
        if (!done) {
          bytes -= value;
          continue;
        }
        landing.shift();
        held.get(file).state = "here";
        show(file, data);
      }
      return busy;
    },
    // how many files to ask for at once.
    limit(most) {
      limit = most;
      request();
    },
    // the memory of a file that is here.
    pages: (file) => (held.get(file)?.state === "here" ? held.get(file).pages : null),
    // the files that a view still waits for.
    missing: test => wanted.filter(file => held.get(file)?.state !== "here" && test(file)),
    count: () => ({
      here: [...held.values()].filter(({ state }) => state === "here").length,
      pending: wanted.filter(file => held.get(file)?.state !== "here").length,
      errors: failed.size, attempts: Math.max(0, ...[...failed.values()].map(({ attempts }) => attempts)),
    }),
  };
}
