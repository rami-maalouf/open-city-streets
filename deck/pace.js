// long work beside the running game, in steps of a few milliseconds. after each step the page draws its
// next picture first. while a dialog covers the city nobody drives, and the steps are longer.
const drawn = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
const soon = () => new Promise((done) => setTimeout(done));

export function createPace(signal, short = 4, long = 40) {
  let end = 0;
  const pace = {
    hurry: false,
    // ask often. it costs nothing until a step is over.
    async rest() {
      if (performance.now() < end) return;
      await (pace.hurry ? soon() : drawn());
      signal?.throwIfAborted();
      end = performance.now() + (pace.hurry ? long : short);
    },
  };
  return pace;
}
