import { expect, test } from "bun:test";
import { createProgress } from "../deck/progress.js";
import { career } from "../deck/events.js";
import { mergeGarage } from "../deck/garage.js";
import { fasterRecord } from "../deck/sprint.js";
import { bestSectors } from "../deck/sector-results.js";
import { startTrial } from "./editions/world/trial.js";

function browser() {
  const data = new Map();
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key),
  };
  return {
    data, storage,
    guest: () => createProgress({ storage, guest: true }),
    member: number => createProgress({ storage, number }),
  };
}
const courses = ["race", "delivery", "drift"].map(id => ({ id }));
const read = (book, key) => JSON.parse(book.getItem(key));

test("guest progress lasts for one game and never touches browser storage", () => {
  const { guest, data } = browser();
  const session = guest();
  const events = career(courses, session);
  events.save({ course: courses[0], stars: 3, elapsed: 12, tier: "club" });
  session.setItem("poster", '{"record":true}');
  expect(career(courses, session).stars()).toBe(3);
  expect(read(session, "poster").record).toBeTrue();
  session.removeItem("poster");
  expect(session.getItem("poster")).toBeNull();
  expect(career(courses, guest()).stars()).toBe(0);
  expect(() => session.saveGuestProgress(0)).toThrow();
  expect(data.size).toBe(0);
});

test("one account can adopt the browser's old results and improve them without losing better runs", () => {
  const { guest, member, storage } = browser();
  const old = career(courses, storage);
  old.save({ course: courses[0], stars: 3, elapsed: 123, tier: "nightmare" });
  old.save({ course: courses[1], stars: 2, elapsed: 100 });
  const session = guest();
  const events = career(courses, session);
  expect(events.stars()).toBe(0);
  events.save({ course: courses[0], stars: 3, elapsed: 100, tier: "rookie" });
  events.save({ course: courses[1], stars: 2, elapsed: 80 });
  events.save({ course: courses[2], stars: 1, elapsed: 150 });
  session.saveGuestProgress(7);
  const loaded = career(courses, member(7));
  expect(loaded.stars()).toBe(6);
  expect(loaded.results.get("race")).toMatchObject({ ticks: 123, tier: "nightmare" });
  expect(loaded.results.get("delivery").ticks).toBe(80);
  expect(career(courses, member(8)).stars()).toBe(0);
  expect(career(courses, storage).stars()).toBe(5);
  expect(() => session.saveGuestProgress(8)).toThrow();
});

test("the garage keeps purchases and custom paints, and an old poster stays removed", () => {
  const { guest, member, storage } = browser();
  storage.setItem("poster", '{"time":"1:23.45"}');
  expect(read(member(4), "poster").time).toBe("1:23.45");
  member(4).removeItem("poster");
  expect(read(member(4), "poster")).toBeNull();
  expect(read(member(5), "poster")).toBeNull();
  member(4).setItem("garage", JSON.stringify({ owned: true, paint: { gt: "#2852db" } }));
  const session = guest();
  session.setItem("garage", JSON.stringify({ owned: false, paint: { gt: "#343b48", sedan: "#ffca28" } }), mergeGarage);
  session.saveGuestProgress(4);
  expect(read(member(4), "garage")).toMatchObject({ owned: true, paint: { gt: "#2852db", sedan: "#ffca28" } });
  expect(read(member(5), "garage")).toBeNull();
  expect(guest().getItem("garage")).toBeNull();
});

test("a driver's faster recording stays intact while guest sector improvements carry over", () => {
  const { guest, member } = browser();
  const session = guest();
  const record = ticks => ({ ticks, frames: [[0, 0, 0, 0], [ticks, 8, 2, 0]] });
  member(5).setItem("ghost", JSON.stringify(record(100)));
  member(5).setItem("sectors", "[50,50]");
  session.setItem("ghost", JSON.stringify(record(110)), fasterRecord);
  session.setItem("sectors", "[65,45]", bestSectors);
  session.saveGuestProgress(5);
  expect(read(member(5), "ghost")).toEqual(record(100));
  expect(read(member(5), "sectors")).toEqual([50, 45]);
  session.setItem("ghost", JSON.stringify(record(80)), fasterRecord);
  session.saveGuestProgress(5);
  expect(read(member(5), "ghost")).toEqual(record(80));
});

test("a regional time trial carries the quicker time into the correct city", () => {
  const { guest, member } = browser();
  function finish(book, city, ms) {
    const path = { points: [[10, 0], [130, 0]], remaining: [120, 0] };
    const pose = x => ({ x, z: 0, speed: 10 });
    const tick = startTrial(city, path, pose(10), book);
    tick(pose(11), 119, 0, 0);
    tick(pose(70), 60, 0, ms / 2);
    return tick(pose(130), 0, 0, ms).detail;
  }
  const session = guest();
  finish(member(5), "beirut", 8000);
  expect(finish(session, "beirut", 9500)).toBe("New personal best");
  finish(session, "dubai", 9000);
  session.saveGuestProgress(5);
  expect(finish(member(5), "beirut", 11000)).toBe("Best · 0:08.0");
  expect(finish(member(5), "dubai", 11000)).toBe("Best · 0:09.0");
});

test("a failed save can be retried without losing the session or crossing profiles", () => {
  const { member, storage, guest } = browser();
  const session = guest();
  session.setItem("first", "1");
  session.setItem("second", "2");
  const write = storage.setItem;
  storage.setItem = (key, value) => {
    if (value === "2") throw Error("quota exceeded");
    write(key, value);
  };
  expect(() => session.saveGuestProgress(7)).toThrow("quota exceeded");
  expect(session.getItem("second")).toBe("2");
  expect(() => session.saveGuestProgress(8)).toThrow();
  storage.setItem = write;
  session.saveGuestProgress(7);
  expect(member(7).getItem("first")).toBe("1");
  expect(member(7).getItem("second")).toBe("2");
  expect(member(8).getItem("first")).toBeNull();
});
