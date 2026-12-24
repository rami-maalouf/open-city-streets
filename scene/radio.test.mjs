import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { $ } from "bun";
import { dials } from "../deck/radio-dial.js";
import recordings from "./music/recordings.json";
import { cities, radioFiles, radioFolder } from "./music/library.mjs";

const songs = Object.values(dials).flatMap(({ stations }) => stations.flatMap(({ tracks }) => tracks));

test("every city has a dial of its own", async () => {
  expect(Object.keys(dials).sort()).toEqual(Object.values(cities).sort());
  for (const [city, key] of Object.entries(cities)) {
    const file = city === "toronto" ? "../deck/location.js" : `./${city}/location.js`;
    expect(await Bun.file(join(import.meta.dir, file)).text()).toContain(`key: "${key}"`);
    const { brand, stations } = dials[key];
    expect(brand).toBeTruthy();
    expect(stations.length).toBeGreaterThanOrEqual(3);
    for (const field of ["id", "name", "fm"]) expect(new Set(stations.map((s) => s[field])).size).toBe(stations.length);
    for (const { colors, tracks } of stations) {
      expect(tracks.length).toBeGreaterThanOrEqual(2);
      expect(colors.filter((color) => /^#[\da-f]{6}$/.test(color))).toHaveLength(4);
    }
  }
});

test("every song names its artist, home, open licence and source", () => {
  for (const { title, artist, home, licence, source } of songs) {
    expect(title && artist && home).toBeTruthy();
    // no non-commercial or no-derivatives terms: the songs are levelled, encoded and published.
    expect(licence).toMatch(/^by(-sa)?\/[34]\.0$/);
    expect(new URL(source).protocol).toBe("https:");
  }
});

test("the hits of every city are only references to videos", () => {
  const videos = Object.values(dials).flatMap(({ hits }) => {
    expect(hits.length).toBeGreaterThanOrEqual(5);
    expect(hits.length).toBeLessThanOrEqual(8);
    return hits;
  });
  for (const { video, title, artist, channel, ...rest } of videos) {
    expect(video).toMatch(/^[\w-]{11}$/);
    expect(title && artist && channel).toBeTruthy();
    // no recording, and nothing that could stand for one.
    expect(Object.keys(rest).filter((key) => key !== "native")).toEqual([]);
  }
  expect(new Set(videos.map(({ video }) => video)).size).toBe(videos.length);
});

test("the folders hold exactly the songs of the dials, and the notices credit them", async () => {
  const notices = await Bun.file(join(import.meta.dir, "../NOTICES.md")).text();
  for (const city of Object.keys(cities)) {
    expect(readdirSync(radioFolder(city)).sort()).toEqual(radioFiles(city).sort());
  }
  expect(songs.map(({ file }) => file).sort()).toEqual(Object.keys(recordings).sort());
  for (const { title, artist, licence, source } of songs) {
    const row = notices.split("\n").find((line) => line.includes(source));
    for (const text of [title, artist, `https://creativecommons.org/licenses/${licence}/`]) expect(row).toContain(text);
  }
});

test.skipIf(!Bun.which("ffmpeg"))("every song decodes to its end", async () => {
  const files = Object.keys(cities).flatMap((city) => radioFiles(city).map((name) => join(radioFolder(city), name)));
  const lengths = [];
  await Promise.all([0, 1, 2, 3].map(async (lane) => {
    for (const file of files.filter((_, i) => i % 4 === lane)) {
      const { stdout } = await $`ffmpeg -nostdin -v error -xerror -i ${file} -f s16le -ac 1 -ar 8000 -`.quiet();
      lengths.push(stdout.length / 16000);
    }
  }));
  expect(lengths).toHaveLength(songs.length);
  expect(Math.min(...lengths)).toBeGreaterThan(90);
}, 60000);
