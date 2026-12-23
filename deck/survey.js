// look at streets that the player is not near, for the open map and for a place to arrive.
//
// it reads the same files as the game around the player and keeps the latest of them. nothing
// here loads or stays unless somebody looks.
import { cellNumber, cellOf } from "./cells.js";
import { createLife } from "./life.js";

// milliseconds until a file that did not arrive gets another chance.
export const patience = 2000;

export function createSurvey({ files, open, life, most, signal, changed }) {
  const known = new Map(files.map((file) => [cellNumber(file.x, file.z), file]));
  const cells = createLife(), asked = new Map();
  let version = 0;

  function around([north, east, south, west]) {
    const list = [];
    for (let x = cellOf(north); x <= cellOf(south); x++) for (let z = cellOf(east); z <= cellOf(west); z++) {
      const file = known.get(cellNumber(x, z));
      if (file) list.push(file);
    }
    return list;
  }

  async function fetchCell(file) {
    const { life: cell } = await open(file, {}, signal);
    // nobody may look any more.
    if (asked.has(file)) {
      cells.add(cell);
      version++;
      changed();
    } else cell.picture?.close();
    return cell;
  }

  // the last one asked for is at the end of the list.
  function ask(file) {
    const job = asked.get(file) ?? fetchCell(file).catch((error) => {
      if (signal.aborted) return;
      console.warn("the map will ask again for", file.name, error);
      setTimeout(() => asked.delete(file), patience);
    });
    asked.delete(file);
    asked.set(file, job);
    return job;
  }

  function forget(count) {
    for (const file of asked.keys()) {
      if (asked.size <= count) return;
      asked.delete(file);
      const cell = cells.cell(file.x, file.z);
      if (cell) cells.remove(file.x, file.z);
      cell?.picture?.close();
    }
  }

  return {
    // a new number whenever the answer of over may be another one.
    get version() { return version; },
    // the cells of a box that are here. the others are on their way. a box with too many of
    // them gets no answer, so the memory has a limit at any size of the screen.
    over(box) {
      const files = around(box);
      if (files.length > most) return null;
      for (const file of files) ask(file);
      forget(most);
      return cells.over(...box);
    },
    // the life of a box once all of it is here.
    async load(box) {
      const files = around(box);
      if (files.every(({ x, z }) => life.cell(x, z))) return life;
      const found = createLife();
      for (const cell of await Promise.all(files.map(ask))) if (cell) found.add(cell);
      return found;
    },
    clear: () => forget(0),
  };
}
