// the towns of lebanon that are built house by house. the game asks one district, and each town answers for itself.
import { sidon } from "./sidon.js";
import { zahle } from "./zahle.js";

export async function towns(context) {
  const list = await Promise.all([zahle(context), sidon(context)]);
  const all = (name) => (...rest) => { for (const town of list) town[name]?.(...rest); };
  return {
    // their streets are like all others of the country.
    replaces: () => false,
    residential: () => false,
    trafficSpeed: () => undefined,
    reserved: (x, z) => list.some((town) => town.reserved(x, z)),
    banks: (...square) => list.flatMap((town) => town.banks(...square)),
    drawMap: all("drawMap"),
    sketch: all("sketch"),
    update: all("update"),
    dispose: all("dispose"),
  };
}
