// what stands, grows and lives around the player.
//
// the tables of a cell arrive with its life file. a system that shows some of them gives
// add(cell) and remove(cell), and never sees the whole city. both may be generators: they
// pause at every yield, so a frame only spends a slice of its time on a new street.
import { cellNumber, cellOf, cellSize } from "./cells.js";
import { lifeTile } from "./life-file.js";

const side = cellSize / lifeTile, shift = Math.log2(side);

export function createLife() {
  const cells = new Map(), systems = [], jobs = [];
  let version = 0;

  function queue(system, task, cell) {
    // a cell that leaves before its turn never came.
    const early = jobs.findIndex(job => job.system === system && job.cell === cell && !job.steps);
    if (early >= 0) jobs.splice(early, 1);
    else if (system[task]) jobs.push({ system, task, cell });
  }

  return {
    // a new number whenever a cell comes or goes.
    get version() { return version; },
    cell: (x, z) => cells.get(cellNumber(x, z)),
    // the cells here that share ground with a box.
    over(x0, z0, x1, z1) {
      const list = [];
      for (let i = cellOf(x0); i <= cellOf(x1); i++) for (let j = cellOf(z0); j <= cellOf(z1); j++) {
        const cell = cells.get(cellNumber(i, j));
        if (cell) list.push(cell);
      }
      return list;
    },
    // let a system know every cell that is here, comes or goes.
    use(system) {
      systems.push(system);
      for (const cell of cells.values()) queue(system, "add", cell);
      return system;
    },
    add(cell) {
      version++;
      cells.set(cellNumber(cell.x, cell.z), cell);
      for (const system of systems) queue(system, "add", cell);
    },
    remove(x, z) {
      version++;
      const id = cellNumber(x, z), cell = cells.get(id);
      cells.delete(id);
      for (const system of systems) queue(system, "remove", cell);
    },
    // go on with the queue for some milliseconds. true while something is left.
    work(patience = Infinity) {
      const end = performance.now() + patience;
      while (jobs.length && performance.now() < end) {
        const job = jobs[0];
        job.steps ??= job.system[job.task](job.cell) ?? [].values();
        if (job.steps.next().done) jobs.shift();
      }
      return jobs.length > 0;
    },
    // visit the rows of a table that share a tile with this box. a row may come more than once.
    near(name, x0, z0, x1, z1, visit) {
      const bottom = Math.floor(x1 / lifeTile), right = Math.floor(z1 / lifeTile);
      for (let i = Math.floor(x0 / lifeTile); i <= bottom; i++) {
        for (let j = Math.floor(z0 / lifeTile); j <= right; j++) {
          const table = cells.get(cellNumber(i >> shift, j >> shift))?.[name];
          if (!table) continue;
          const tile = (i & side - 1) * side + (j & side - 1);
          for (let k = table.first[tile]; k < table.first[tile + 1]; k++) visit(table, table.items[k]);
        }
      }
    },
  };
}
