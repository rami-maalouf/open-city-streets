import { afterEach, beforeEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { reportVoice, voicePaused, reportRaceVoice, raceVoicePaused } from "./voice-reports.js";

const read = file => Bun.file(import.meta.dir + "/" + file).text();
const day = 86400;
let db, d1, now;

// the real tables, a clock that the test turns, and the interface of d1.
beforeEach(async () => {
  db = new Database(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  now = 1_800_000_000;
  db.function("unixepoch", () => now);
  for (const migration of ["0001_better_auth", "0002_players", "0003_driver_profiles", "0010_voice_reports", "0011_race_voice_reports"]) {
    db.exec(await read("migrations/" + migration + ".sql"));
  }
  for (const id of ["ana", "bo", "cy", "di", "eli"]) {
    db.run("INSERT INTO user(id, name, email, emailVerified, createdAt, updatedAt) VALUES (?1,?1,?1,1,1,1)", [id]);
    db.run("INSERT INTO players(id, auth_user_id, name) VALUES (?1,?1,?1)", [id]);
  }
  const statement = (sql, args = []) => ({
    bind: (...args) => statement(sql, args),
    first: async () => db.query(sql).get(...args),
    all: () => ({ results: db.query(sql).all(...args) }),
  });
  d1 = { prepare: sql => statement(sql), batch: async statements => db.transaction(() => statements.map(s => s.all()))() };
});
afterEach(() => db.close());

test("race reports count distinct drivers, expire and never pause city voice", async () => {
  for (const by of ["a", "a", "b", "c"]) await reportRaceVoice(d1, by, "bo");
  expect(await raceVoicePaused(d1, "bo")).toBeTrue();
  expect(await voicePaused(d1, "bo")).toBeFalse();
  expect(db.query("SELECT count(*) AS n FROM race_voice_reports").get().n).toBe(3);
  now += 7 * day;
  expect(await raceVoicePaused(d1, "bo")).toBeFalse();
  now += 84 * day;
  await raceVoicePaused(d1, "a");
  expect(db.query("SELECT count(*) AS n FROM race_voice_reports").get().n).toBe(0);
});

test("three different people pause a voice for a week, and one person counts once", async () => {
  // bo has the second plate.
  for (let i = 0; i < 4; i++) expect(await reportVoice(d1, "ana", 2)).toEqual({ player: "bo", paused: false });
  now += 3 * day;
  expect((await reportVoice(d1, "cy", 2)).paused).toBe(false);
  expect(await voicePaused(d1, "bo")).toBe(false);
  expect((await reportVoice(d1, "di", 2)).paused).toBe(true);
  expect(await voicePaused(d1, "bo")).toBe(true);
  expect(await voicePaused(d1, "ana")).toBe(false);
  // the first report is a week old, so two are left.
  now += 4 * day;
  expect(await voicePaused(d1, "bo")).toBe(false);
  expect((await reportVoice(d1, "eli", 2)).paused).toBe(true);
});

test("nobody reports a plate that does not exist or their own", async () => {
  expect(await reportVoice(d1, "ana", 99)).toBeUndefined();
  expect(await reportVoice(d1, "ana", 1)).toBeUndefined();
  expect(db.query("SELECT COUNT(*) AS n FROM voice_reports").get().n).toBe(0);
});

test("the list names plates without accounts, and old reports and deleted players disappear", async () => {
  db.run("UPDATE driver_profiles SET username = 'LoudOne' WHERE player_id = 'bo'");
  await reportVoice(d1, "ana", 2);
  now += 20 * day;
  await reportVoice(d1, "cy", 2);
  await reportVoice(d1, "bo", 3);
  const list = async () => db.query(await read("voice-reports.sql")).all();
  expect(await list()).toEqual([
    { plate: 2, name: "LoudOne", reporters_last_7_days: 1, reporters_last_90_days: 2, last_report_utc: "2027-02-04 08:00:00" },
    { plate: 3, name: "cy", reporters_last_7_days: 1, reporters_last_90_days: 1, last_report_utc: "2027-02-04 08:00:00" },
  ]);
  now += 71 * day;
  await voicePaused(d1, "eli");
  expect((await list()).map(row => [row.plate, row.reporters_last_90_days])).toEqual([[2, 1], [3, 1]]);
  db.run("DELETE FROM user WHERE id = 'bo'");
  expect(await list()).toEqual([]);
});
