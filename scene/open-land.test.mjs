import { expect, test } from "bun:test";
import { openLand } from "../deck/open-land.js";
import { castsShadow } from "../deck/surfaces.js";
import * as T from "../deck/three.js";

const compiled = ({ onBeforeCompile }) => {
  const { meshphysical_vert: vertexShader, meshphysical_frag: fragmentShader } = T.ShaderChunk;
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  onBeforeCompile(shader);
  return shader;
};

test("earth and scrub run one shader, and only a number says how much grows", () => {
  const [earth, scrub] = [0.36, 0.56].map((grown) => compiled(openLand(new T.Texture(), grown)));
  // materials with the same text share a program, so a number in the text would be lost.
  expect(earth.fragmentShader).toBe(scrub.fragmentShader);
  expect([earth, scrub].map(({ uniforms }) => uniforms.grown.value)).toEqual([0.36, 0.56]);
  expect(earth.fragmentShader).not.toMatch(/undefined|NaN/);
  for (const part of ["streetScans", "streetNoise", "turf"]) expect(earth.fragmentShader).toContain(part);
});

test("the ground that scene/land.py lays throws no shade on itself", async () => {
  const source = await Bun.file(new URL("land.py", import.meta.url)).text();
  const kinds = new Set([...source.match(/^KINDS = (.*)$/m)[1].matchAll(/: "(\w+)"/g)].map(([, name]) => name));
  expect([...kinds].sort()).toEqual(["earth", "grass", "scrub"]);
  for (const name of [...kinds, "track"]) expect(castsShadow(name)).toBe(false);
});
