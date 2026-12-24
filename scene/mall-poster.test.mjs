import { afterAll, beforeEach, expect, test } from "bun:test";
import { designs, hanging, keep, mallScreen, show, wide } from "../deck/mall-poster.js";
import { posterOf } from "../deck/poster-panel.js";
import { packedCourses } from "./packed.mjs";

// a canvas that remembers its words and the pictures that it got.
const canvas = () => {
  const words = [], pictures = [], held = {};
  const c = new Proxy(held, {
    get: (_, key) => key === "fillText" ? (word) => words.push(word)
      : key === "drawImage" ? (...how) => pictures.push(how)
      : /Gradient$/.test(String(key)) ? () => ({ addColorStop() {} })
      : key in held ? held[key] : () => {},
  });
  return { words, pictures, getContext: () => c };
};
const flats = [], saved = new Map();
// the other tests in this process have a page of their own.
const { document, localStorage } = globalThis;
const page = {
  document: { createElement: () => flats[flats.push(canvas()) - 1] },
  localStorage: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: (key) => saved.delete(key) },
};
afterAll(() => Object.assign(globalThis, { document, localStorage }));
const { courses } = await packedCourses(), course = courses.find((c) => c.id === "eaton");
const finished = { phase: "complete", elapsed: 7421, record: true, course };

let screen;
const canvasMap = (width, height, draw) => {
  const image = Object.assign(canvas(), { width, height });
  draw(image.getContext("2d"), width, height);
  return { image };
};
const mall = "Toronto Eaton";
beforeEach(() => {
  Object.assign(globalThis, page);
  keep(null);
  screen = mallScreen(canvasMap);
  screen.image.words.length = screen.image.pictures.length = flats.length = 0;
});

test("only a run that the player finished gets a poster, with the time of that run", () => {
  for (const phase of ["ready", "running", "missed"]) expect(posterOf({ ...finished, phase }, "#0b3d91")).toBeNull();
  expect(posterOf(null, "#0b3d91")).toBeNull();
  const poster = posterOf({ ...finished, sectors: { total: 6000 } }, "#0b3d91");
  expect(poster).toMatchObject({ time: "2:03.68", record: true, paint: "#0b3d91", name: course.name });
  expect(poster.line.length).toBeLessThan(130);
  // north is up and the start comes first.
  expect(poster.line[0]).toEqual([Math.round(-course.route.points[0][1]), Math.round(course.route.points[0][0])]);
});

test("every design names the course and the time, and each part of the bend shows its true share", () => {
  for (let design = 0; design < designs.length; design++) {
    flats.length = screen.image.pictures.length = 0;
    show({ ...posterOf(finished, "#e8e4da"), design });
    const { words } = flats[0], strips = screen.image.pictures;
    expect(words).toContain("2:03.68");
    expect(words.join(" ")).toContain(course.name.toUpperCase());
    expect(strips).toHaveLength(6);
    expect(strips.reduce((sum, [, , , long]) => sum + long, 0)).toBeCloseTo(wide, 6);
    for (const [, from, , long, , to, , w] of strips) {
      expect(w).toBe(256);
      expect(Math.abs(from / wide - to / 1536)).toBeLessThan(0.04);
      expect(long / wide).toBeGreaterThan(0.14);
    }
  }
});

test("a draft goes away, a kept poster stays, and the old picture comes back on the same screen", () => {
  const poster = posterOf(finished, "#0b3d91"), version = () => screen.image.words.filter((word) => word === mall).length;
  show(poster);
  expect(screen.needsUpdate).toBe(true);
  expect(hanging()).toBeNull();
  expect(saved.size).toBe(0);
  show(hanging());
  expect(version()).toBe(1);
  keep({ ...poster, design: 2 });
  expect(hanging().design).toBe(2);
  expect(JSON.parse([...saved.values()][0]).time).toBe("2:03.68");
  expect(version()).toBe(1);
  // a look at another design does not touch the poster that hangs.
  const kept = flats.at(-1).words;
  show({ ...poster, design: 0 });
  expect(flats.at(-1).words).not.toEqual(kept);
  show(hanging());
  expect(flats.at(-1).words).toEqual(kept);
  keep(null);
  expect(version()).toBe(2);
  expect(saved.size).toBe(0);
});
