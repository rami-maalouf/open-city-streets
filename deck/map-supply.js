// bring the simulation the map around the player.
//
// the simulation decides what the player can touch, so it needs the walls, the streets and the
// roofs near the player. it keeps them in cells and says which ones it needs next. each is a small file,
// and its text goes to the simulation as it is. so nothing here waits for what a street looks
// like, and a larger city costs neither a longer start nor more memory.
import { pieceFile, readText } from "./cell-file.js";
import { givePiece } from "./drive-controls.js";

// milliseconds until a cell that is still asked for comes again, and twice as long each time.
const patience = 1000;

// asked(kind) gives the cells that the simulation waits for, "-7_2 -7_1", the nearest first.
// call what comes back when they may have changed.
// region(x, z) gives the text of the land beyond the streets, or a promise of it. other brings the text of a
// kind that has no files of its own.
export function supplyMap({ pieces, directory, asked, signal, region, give = givePiece, other = {} }) {
  const kinds = [...Object.keys(pieces), ...Object.keys(other)], last = {}, jobs = new Map();
  const files = new Map(Object.keys(pieces).flatMap((kind) => pieces[kind].map(([x, z, hash]) => [`${kind} ${x} ${z}`, pieceFile(kind, x, z, hash)])));

  if (region) kinds.push("region");
  async function bring(id) {
    const job = {}, file = files.get(id);
    jobs.set(id, job);
    for (let wait = patience; ; wait *= 2) {
      try {
        // the lake has neither walls nor roofs, and the simulation must hear that too.
        const [kind, x, z] = id.split(" ");
        const text = kind === "region" ? await region(+x, +z)
          : other[kind] ? await other[kind](`${x}_${z}`)
          : file ? await readText(new URL(file, directory), signal) : "";
        if (jobs.get(id) === job) give(`${id} ${text}`);
      } catch (error) {
        if (!signal.aborted) console.warn("the simulation still waits for", file || id, error);
      }
      await new Promise((done) => setTimeout(done, wait));
      if (signal.aborted || jobs.get(id) !== job) return;
    }
  }

  return () => {
    let news = false;
    for (const kind of kinds) {
      const cells = asked(kind);
      news ||= cells !== last[kind];
      last[kind] = cells;
    }
    if (!news) return;
    const wanted = new Set(kinds.flatMap((kind) => last[kind].split(" ").filter(Boolean).map((cell) => `${kind} ${cell.replace("_", " ")}`)));
    for (const id of jobs.keys()) if (!wanted.has(id)) jobs.delete(id);
    for (const id of wanted) if (!jobs.has(id)) bring(id);
  };
}
