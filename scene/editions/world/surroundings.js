// the land around a district, with its airports, its maps and its railways. the first street does not show
// any of it, so it comes after the first picture, in short steps between the pictures of the running game.
// whoever flies, opens the atlas or leaves the district before that waits behind a dialog, see
// aerial-scenery.js.
import { activityAt } from "./activity-profile.js";
import { drawn, flightModels } from "./aerial-scenery.js";
import { atlasDock } from "./atlas-dock.js";
import { place } from "./location.js";
import { createPace } from "./pace.js";
import * as T from "./three.js";

// traffic and people follow the hours of the city from the first street on.
place.activityAt = activityAt;

const words = {
  flight: () => ["Preparing your flight", `Loading ${place.city} and its airports…`],
  outside: () => ["Leaving " + place.district, `Loading the roads around ${place.city}…`],
  link: () => ["On the way", `Loading the roads beyond ${place.city}…`],
  atlas: () => ["Opening the atlas", `Loading the map of ${place.city}…`],
};

// context: what the parts of the region share, see world.js. dress(parts) gives them the light and the
// weather, look(region) lets them follow the player, and prepare(parts) brings them to the graphics card.
// arrive(region) says that the land stands, and fly(models, airports) that an aircraft can start. where() is
// the place of the player.
export function surroundings({ context, scene, open, dress, look, prepare, where, arrive, fly }) {
  const { view, signal } = context;
  const pace = createPace(signal), dock = atlasDock(), early = new AbortController();
  let here = false, settled = false, aloft = false;

  // the button is there from the start, and so is its key. the atlas listens to both as soon as it is built,
  // but it hears nothing until everything stands.
  view.append(dock);
  const listen = { capture: true, signal: AbortSignal.any([signal, early.signal]) };
  dock.addEventListener("click", (event) => {
    event.stopPropagation();
    open();
  }, listen);
  window.addEventListener("keydown", (event) => {
    if (event.code !== "KeyO" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!view.parentElement.contains(event.target) && event.target !== document.body) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) open();
  }, listen);

  async function bring() {
    const [{ loadWorld }, models] = await Promise.all([import("./world.js"), flightModels()]);
    const world = await loadWorld(signal, pace);
    // the parts wait in a group of their own until the card has their shaders and their pictures.
    const waiting = new T.Group();
    const stage = {
      userData: {},
      // while nobody sees it, nothing has to stand there at once.
      get early() {
        return !here;
      },
      getObjectByName: (name) => scene.getObjectByName(name),
      add: (...parts) => void (here ? scene : waiting).add(...parts),
    };
    const region = await world.mount({
      ...context, scene: stage, pace, dock,
      settled: () => settled,
      // what grows later has its light and its weather before the card gets it.
      prepare(root) {
        dress(root);
        return prepare(drawn(root));
      },
    });
    dress(waiting);
    // also what stands around the player, until nothing new comes.
    await pace.settle(() => {
      const { length } = waiting.children;
      look(region);
      return waiting.children.length !== length;
    }, region.busy);
    const kinds = new Map();
    for (const node of drawn(waiting)) {
      const known = [node.material].flat()[0];
      if (!kinds.has(known)) kinds.set(known, []);
      kinds.get(known).push(node);
    }
    const ready = settled ? [skins(models)] : [];
    for (const parts of kinds.values()) {
      ready.push(prepare(parts));
      await pace.rest();
    }
    await Promise.all(ready);
    signal.throwIfAborted();
    here = true;
    early.abort();
    Object.assign(scene.userData, stage.userData);
    scene.add(...waiting.children);
    arrive(region);
    return { region, models, airports: world.airports };
  }
  // the shader of the aircraft is the largest of all, and the picture stops for it. so it comes when nobody drives,
  // and with it the airports around the city, where aircraft stand. for a flight that somebody waits for, both come
  // together with the land.
  async function rise({ region, models, airports }) {
    await pace.calm(where);
    settled = true;
    await skins(models);
    // what grows around the player comes first, but no flight waits for it without end.
    const end = performance.now() + 10000;
    do {
      look(region);
      await pace.rest();
    } while (region.busy() && performance.now() < end);
    signal.throwIfAborted();
    aloft = true;
    fly(models, airports);
  }
  // whoever asks again gets the same work. after an error the next try begins again.
  function once(work) {
    let running;
    return (given) => (running ??= work(given).catch((error) => {
      running = undefined;
      throw error;
    }));
  }
  const bringLand = once(bring), bringAir = once(() => bringLand().then(rise));
  const skins = once((models) => models.prepareAircraft(context.renderer));
  const flying = (why) => why === "flight" || why === "arrival";
  return {
    patience: 60000,
    words: (why) => words[why](),
    here: (why) => (flying(why) ? aloft : here),
    // nobody waits for it yet.
    prepare: () => bringAir().catch((error) => signal.aborted || console.error(error)),
    // somebody waits behind the dialog, so the steps are longer.
    load(attempt, why) {
      const relax = () => (pace.hurry = false);
      pace.hurry = true;
      settled ||= flying(why);
      attempt.addEventListener("abort", relax, { once: true });
      return (flying(why) ? bringAir() : bringLand()).finally(relax);
    },
    rest() {},
    dispose() {},
  };
}
