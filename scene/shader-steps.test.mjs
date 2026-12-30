import { expect, test } from "bun:test";
import { join } from "node:path";
import { code } from "./editions/runtime.mjs";

// the edges are numbers, or the same middle with something added and taken away.
function turned(low, high) {
  if (high === "-" + low || Number(low) > Number(high)) return true;
  if (Number(high) === 0) return !low.startsWith("-") && Number(low) !== 0;
  return (low.includes("+") && high === low.replace("+", "-")) || (low.startsWith("${") && high.startsWith(low.replace(/\}\.?$/, " -")));
}

// all calls in the files of the game that look like this. the files are read together, so a busy disk does not add up.
async function calls(like) {
  const folders = ["deck", "scene/editions/world", "scene/sf", "scene/nyc", "scene/beirut", "scene/dubai", "scene/calgary"];
  const names = (await Promise.all(folders.map(async (folder) => (await code(folder)).map((name) => `${folder}/${name}`)))).flat();
  const found = await Promise.all(
    names
      .filter((name) => !name.endsWith("/three.js") && !name.endsWith(".css"))
      .map(async (name) => {
        const text = await Bun.file(join(import.meta.dir, "..", name)).text();
        return [...text.matchAll(like)].map(([call, ...parts]) => [`${name}: ${call}`, ...parts]);
      }),
  );
  return found.flat();
}

// the shader language does not say what smoothstep(high, low, x) gives. write 1. - smoothstep(low, high, x).
test("every step of a shader goes from its low edge to its high one", async () => {
  const steps = await calls(/smoothstep\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,/g);
  expect(steps.length).toBeGreaterThan(100);
  expect(steps.filter(([, low, high]) => turned(low, high))).toEqual([]);
}, 30000);

// fromArray also reads mixed lists. one matrix that goes through it is enough, and chrome keeps the numbers of nearly all
// matrices of the game as objects: each frame takes a tenth of a millisecond longer. read the elements one by one.
test("no file hands the numbers of a matrix to fromArray", async () => {
  expect(await calls(/setFromMatrix3?Column\(|fromArray\([^)]*\.elements/g)).toEqual([]);
}, 30000);
