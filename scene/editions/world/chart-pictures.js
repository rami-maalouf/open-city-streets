// the pictures of a region from space. one can lie on the ground, and the maps show them, each with the land that
// it shows.
import { beside } from "./beside.js";

// wish: how the picture has to be taken apart, and the longest side that anybody needs, see picture-worker.js.
export const fromSpace = (name, wish, signal) =>
  beside("picture-worker.js", { url: new URL(name, import.meta.url).href, ...wish }, signal).then(({ image }) => image);

// these are the largest files of a city, so each one comes when a map first shows the land between two lines
// that it belongs to. changed() tells that it is there. a map is never sharper than the screen.
export function chartPictures(files, signal, changed) {
  const here = [], waiting = new Set(files);
  async function load([name, bounds]) {
    here.push({ image: await fromSpace(name, { most: 2560 }, signal), bounds });
    changed();
  }
  return (from, to) => {
    for (const file of waiting) {
      const [, [, east, , west]] = file;
      if (west < from || east > to) continue;
      waiting.delete(file);
      load(file).catch((error) => {
        if (signal.aborted) return;
        console.warn("The picture of the chart is not there yet", error);
        setTimeout(() => waiting.add(file), 4000);
      });
    }
    return here;
  };
}
