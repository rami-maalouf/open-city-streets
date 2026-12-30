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
// weather, look(region) lets them follow the player, prepare(parts) brings them to the graphics card, and
// arrive(region, models, airports) says that everything stands.
export function surroundings({ context, scene, open, dress, look, prepare, arrive }) {
  const { view, signal } = context;
  const pace = createPace(signal), dock = atlasDock(), early = new AbortController();
  let here = false, coming;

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
    const ready = [];
    for (const parts of kinds.values()) {
      ready.push(prepare(parts));
      await pace.rest();
    }
    await Promise.all([...ready, models.prepareAircraft(context.renderer)]);
    signal.throwIfAborted();
    here = true;
    early.abort();
    Object.assign(scene.userData, stage.userData);
    scene.add(...waiting.children);
    arrive(region, models, world.airports);
  }
  // after an error the next try begins again.
  const begin = () => (coming ??= bring().catch((error) => {
    coming = undefined;
    throw error;
  }));
  return {
    patience: 60000,
    words: (why) => words[why](),
    here: () => here,
    // nobody waits for it yet.
    prepare: () => begin().catch((error) => signal.aborted || console.error(error)),
    // somebody waits behind the dialog, so the steps are longer.
    load(attempt) {
      pace.hurry = true;
      attempt.addEventListener("abort", () => (pace.hurry = false), { once: true });
      return begin();
    },
    rest() {},
    dispose() {},
  };
}
