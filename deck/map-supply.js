// give the simulation the parts of the map that it asks for, see logic/src/ground.rs.
//
// the files of the city bring them: a life file has the walls, poles and streets of its cell,
// a base file its roofs. so the simulation never holds more of the city than the page does.
import { givePiece } from "./drive-controls.js";

// milliseconds after which a piece counts as lost, for example with a race that starts again.
const lost = 1000;

// asked is the hidden text of the simulation. find(x, z) gives the piece of a cell: a text that
// can be empty, or nothing while its file is on the way.
export function supply(kind, asked, find, give = givePiece) {
  const given = new Map();
  return (now = performance.now()) => {
    const cells = asked.textContent ? asked.textContent.split(" ") : [];
    for (const key of given.keys()) if (!cells.includes(key)) given.delete(key);
    for (const key of cells) {
      if (now - (given.get(key) ?? -Infinity) < lost) continue;
      const [x, z] = key.split("_").map(Number), piece = find(x, z);
      if (piece === undefined) continue;
      given.set(key, now);
      give([kind, x, z, piece].join(" "));
    }
  };
}
