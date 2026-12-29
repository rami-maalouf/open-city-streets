import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { createReplies, greetingFiles } from "../deck/greetings.js";
import { place } from "../deck/location.js";
import { playReply } from "../deck/street-audio.js";

const downtown = { x: -1300, z: -630, sky: "clear", speed: 0 };
const replies = (pose = downtown, hour = 15) => {
  const all = new Map(), reply = createReplies(place);
  for (const kind of ["men", "women"]) {
    for (let style = 0; style < 4096; style++) {
      const { text, clip } = reply(pose, { style }, hour, kind);
      all.set(clip, text);
    }
  }
  return all;
};

test("the spoken Toronto lines are reachable, captioned and shipped one per file", () => {
  const day = replies();
  const rain = replies({ ...downtown, sky: "rain" });
  const snow = replies({ ...downtown, sky: "snow", cold: true });
  const morning = replies(downtown, 8);
  const night = replies(downtown, 23);
  const waterfront = replies({ ...downtown, x: 150, z: -1000 });
  const tower = replies({ ...downtown, x: place.start[0], z: place.start[1], speed: 5.6 }, 22);
  const all = new Map([...day, ...rain, ...snow, ...morning, ...night, ...waterfront, ...tower]);
  const files = readdirSync(new URL("../deck/greetings/", import.meta.url)).map(file => "greetings/" + file);
  expect(files.sort()).toEqual([...greetingFiles].sort());
  expect([...all.keys()].map(clip => "greetings/" + clip + ".mp3").sort()).toEqual(files);
  expect([...all.values()].every(text => text.length > 0 && text.length <= 60)).toBeTrue();
  expect([...day.values()].join(" ")).toMatch(/brodie/i);
  expect([...day.values()].join(" ")).toMatch(/two twos/i);
  for (const [set, clip] of [[rain, "stepped-out"], [snow, "ice"], [morning, "tims"],
    [night, "last-train"], [waterfront, "ferry"], [tower, "jays"], [tower, "tower"], [tower, "slow-down"]]) {
    expect(set.has(clip)).toBeTrue();
    expect(day.has(clip)).toBeFalse();
  }
  expect(rain.has("ice")).toBeFalse();
  expect(snow.has("stepped-out")).toBeFalse();
  expect(night.has("tower")).toBeFalse();
});

test("the first encounter opens with a local greeting before the stories", () => {
  for (let style = 0; style < 12; style++) {
    for (const kind of ["men", "women"]) {
      const first = createReplies(place)(downtown, { style: style * 913 }, 15, kind);
      expect(first.text).toMatch(/brodie|wagwan|fam|bud|ahlie/i);
    }
  }
});

test("a repeat greeting keeps the speaker and varies their reply, including groups of friends", () => {
  const reply = createReplies(place);
  for (let style = 0; style < 48; style++) {
    const person = { style, talk: { size: 3, seed: 1 } };
    for (const kind of ["men", "women"]) {
      let previous = reply(downtown, person, 15, kind);
      for (let i = 0; i < 6; i++) {
        const next = reply(downtown, person, 15, kind);
        expect(next.name).toBe(previous.name);
        expect(next.clip).not.toBe(previous.clip);
        previous = next;
      }
    }
  }
});

test("the driver speaks once per question and other cities keep their own silent greetings", () => {
  let turns = 0;
  const driver = { style: 0, talk: () => ++turns === 1 ? "Call a tow." : "Thank you!" };
  const reply = createReplies(place);
  expect(reply(downtown, driver, 15, "men")).toEqual({ name: "Ali", text: "Call a tow." });
  expect(reply(downtown, driver, 15, "men")).toEqual({ name: "Ali", text: "Thank you!" });
  expect(turns).toBe(2);
  const elsewhere = createReplies({ key: "midtown-drive" });
  expect(elsewhere(downtown, { style: 0 }, 15, "men")).toEqual({ name: "Ali", text: "Hey! How’s your day going?" });
  expect(elsewhere({ sky: "rain" }, { style: 5 << 8 }, 15, "women").text).toContain("umbrella");
});

test("voices follow the caption delay, stop on dismissal and never start after a late decode", async () => {
  const original = globalThis.fetch;
  const output = {}, played = [];
  let done;
  const context = {
    currentTime: 2,
    decodeAudioData: () => new Promise(resolve => { done = resolve; }),
    createBufferSource: () => ({
      connect: node => played.push(node),
      start: at => played.push(at),
      stop: () => played.push("stopped"),
    }),
  };
  globalThis.fetch = async () => new Response("clip");
  try {
    for (const action of ["play", "dismiss", "late"]) {
      const stop = playReply(context, output, "mandem", 0.36);
      await Bun.sleep(0);
      if (action === "dismiss") stop();
      if (action === "late") context.currentTime += 2;
      done({});
      await Bun.sleep(0);
      if (action === "play") stop();
    }
    expect(played).toEqual([output, 2.36, "stopped"]);
  } finally {
    globalThis.fetch = original;
  }
});
