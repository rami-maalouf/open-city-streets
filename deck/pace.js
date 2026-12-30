// long work beside the running game, in steps of a few milliseconds. after each step the page draws its
// next picture first. while a dialog covers the city nobody drives, and the steps are longer.
const drawn = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
const soon = () => new Promise((done) => setTimeout(done));

// long work is a generator that stops after each short step. this does all of its steps at once.
export function whole(steps) {
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
  }
}

// things grow near the player, one at a time. this goes on with one until the time is over, and gives it
// back once it stands. if another one is nearer by now, what stood there half begins again later.
export function createGrowth() {
  let id, steps;
  return (name, begin, end) => {
    if (id !== name) [id, steps] = [name, begin()];
    do {
      const { done, value } = steps.next();
      if (!done) continue;
      id = undefined;
      return value;
    } while (performance.now() < end);
  };
}

export function createPace(signal, short = 4, long = 40) {
  let end = 0;
  const pace = {
    hurry: false,
    // ask often. it costs nothing until a step is over.
    async rest() {
      if (performance.now() >= end) await pace.wait();
    },
    // the next step begins after the next picture, also when this one still has time.
    async wait() {
      await (pace.hurry ? soon() : drawn());
      signal?.throwIfAborted();
      end = performance.now() + (pace.hurry ? long : short);
    },
    // look again until three looks in a row find nothing new and nothing is on its way. what is on its way
    // then comes from a file, the card or a worker, and none of them can answer before the next picture.
    async settle(look, busy) {
      for (let still = 0; still < 3 || busy(); still = look() ? 0 : still + 1) await (still < 3 ? pace.rest() : pace.wait());
    },
    // and this does them between the pictures.
    async walk(steps) {
      for (;;) {
        const { done, value } = steps.next();
        if (done) return value;
        await pace.rest();
      }
    },
  };
  return pace;
}
