import { expect, test } from "bun:test";
import { join } from "node:path";
import { code } from "./editions/runtime.mjs";

// the edges are numbers, or the same middle with something added and taken away.
function turned(low, high) {
  if (high === "-" + low || Number(low) > Number(high)) return true;
  if (Number(high) === 0) return !low.startsWith("-") && Number(low) !== 0;
  return (low.includes("+") && high === low.replace("+", "-")) || (low.startsWith("${") && high.startsWith(low.replace(/\}\.?$/, " -")));
}

// the shader language does not say what smoothstep(high, low, x) gives. write 1. - smoothstep(low, high, x).
test("every step of a shader goes from its low edge to its high one", async () => {
  const folders = ["deck", "scene/editions/world", "scene/sf", "scene/nyc", "scene/beirut", "scene/dubai", "scene/calgary"];
  const names = (await Promise.all(folders.map(async (folder) => (await code(folder)).map((name) => `${folder}/${name}`)))).flat();
  // the files are read together, so a busy disk does not add up.
  const wrong = await Promise.all(
    names
      .filter((name) => !name.endsWith("/three.js") && !name.endsWith(".css"))
      .map(async (name) => {
        const text = await Bun.file(join(import.meta.dir, "..", name)).text();
        const calls = [...text.matchAll(/smoothstep\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,/g)];
        return calls.filter(([, low, high]) => turned(low, high)).map(([call]) => `${name}: ${call}`);
      }),
  );
  expect(wrong.flat()).toEqual([]);
}, 30000);
