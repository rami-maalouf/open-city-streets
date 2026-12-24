import { expect, test } from "bun:test";
import { join } from "node:path";
import { code } from "./editions/runtime.mjs";

// the shader language does not say what smoothstep(high, low, x) gives. write 1. - smoothstep(low, high, x).
test("every step of a shader goes from its low edge to its high one", async () => {
  const wrong = [];
  for (const folder of ["deck", "scene/editions/world", "scene/sf", "scene/nyc", "scene/beirut", "scene/dubai", "scene/calgary"]) {
    for (const name of await code(folder)) {
      if (name === "three.js" || name.endsWith(".css")) continue;
      const text = await Bun.file(join(import.meta.dir, "..", folder, name)).text();
      for (const [call, low, high] of text.matchAll(/smoothstep\(\s*([^,()]+?)\s*,\s*([^,()]+?)\s*,/g)) {
        if (Number(low) > Number(high) || high === "-" + low) wrong.push(`${folder}/${name}: ${call}`);
      }
    }
  }
  expect(wrong).toEqual([]);
});
