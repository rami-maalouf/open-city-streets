import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { countries, playReport, races, stays } from "./play-report.mjs";

async function fixture() {
  const db = new Database(":memory:");
  db.function("unixepoch", () => Date.parse("2026-12-30T14:20:31Z") / 1000);
  db.exec(await Bun.file(new URL("./migrations/0012_play_activity.sql", import.meta.url)).text());
  return db;
}
const now = "unixepoch() / 3600 * 3600";
const report = (db, ...args) => playReport(args).statements.map(sql => db.query(sql).all());

test("read production by default and refuse anything but a number of hours", () => {
  expect(playReport([])).toEqual(playReport(["24"]));
  expect(playReport([]).mode).toBe("--remote");
  expect(playReport(["7", "--local"]).mode).toBe("--local");
  for (const args of [["0"], ["-1"], ["1.5"], ["1; DROP TABLE play_activity"], ["1", "2"], ["--unknown"], ["--local", "--local"]])
    expect(() => playReport(args)).toThrow("Usage: bun run play-report");
});

test("an empty period shows its boundaries and no rows", async () => {
  using db = await fixture();
  const [[times], ...rest] = report(db);
  expect(times).toEqual({ start_utc: "2026-12-29 15:00:00", cutoff_utc: "2026-12-30 14:20:31" });
  expect(rest).toEqual([[], [], []]);
  expect(stays([])).toEqual([]);
});

test("show for each game who began, who stayed and for how long at least", async () => {
  using db = await fixture();
  db.exec(`INSERT INTO play_activity VALUES
    (${now} - 7200, 'toronto', 'guest', 0, 'CA', 99),
    (${now} - 3600, 'toronto', 'guest', 0, 'CA', 6), (${now}, 'toronto', 'guest', 0, 'US', 4),
    (${now}, 'toronto', 'guest', 1, 'CA', 8), (${now}, 'toronto', 'guest', 2, 'CA', 5), (${now}, 'toronto', 'guest', 5, 'CA', 2),
    (${now}, 'toronto', 'member', 0, 'CA', 1),
    (${now}, 'racing', 'guest', 0, 'US', 20), (${now}, 'racing', 'guest', 1, 'US', 20), (${now}, 'racing', 'guest', 60, 'US', 1),
    (${now} + 3600, 'racing', 'guest', 0, 'US', 99);
    INSERT INTO race_visits VALUES (${now}, 'US', 'x', 21), (${now}, 'CA', 'x', 2), (${now}, 'CA', 'direct', 4)`);
  const [, visits, plays] = report(db, "2");
  expect(visits).toEqual([{ source: "x", n: 23 }, { source: "direct", n: 4 }]);
  const none = { "5 min": 0, "10 min": 0, "20 min": 0, "30 min": 0, "60 min": 0 };
  expect(stays(plays)).toEqual([
    { game: "racing", player: "guest", starts: 20, "1 min": 20, "2 min": 0, ...none, "60 min": 1, "half stay": "1 min", "hours, at least": 0.8 },
    // eight visits played one minute, five of them a second one and two of those three more.
    { game: "toronto", player: "guest", starts: 10, "1 min": 8, "2 min": 5, ...none, "5 min": 2, "half stay": "2 min", "hours, at least": 0.3 },
    { game: "toronto", player: "member", starts: 1, "1 min": 0, "2 min": 0, ...none, "half stay": "under 1 min", "hours, at least": 0 },
  ]);
  expect(countries(plays)).toEqual([
    { country: "US", starts: 24, cities: 4, racing: 20 }, { country: "CA", starts: 7, cities: 7, racing: 0 },
  ]);
});

test("separate finished, retired and restarted races from the ones that their drivers left", async () => {
  using db = await fixture();
  db.exec(`INSERT INTO race_activity VALUES
    (${now} - 3600, 'start', 'solo', 'spa', 'guest', 99),
    (${now}, 'first', 'solo', 'spa', 'guest', 5),
    (${now}, 'start', 'solo', 'spa', 'guest', 9), (${now}, 'start', 'solo', 'monza', 'member', 3),
    (${now}, 'restart', 'solo', 'spa', 'guest', 4), (${now}, 'finish', 'solo', 'spa', 'guest', 2), (${now}, 'finish', 'solo', 'monza', 'member', 3),
    (${now}, 'start', 'public', 'spa', 'guest', 2), (${now}, 'retire', 'public', 'spa', 'guest', 1)`);
  const rows = report(db, "1")[3];
  expect(races(rows, "mode")).toEqual([
    { mode: "solo", starts: 12, finished: 5, retired: 0, restarted: 4, left: 3 },
    { mode: "public", starts: 2, finished: 0, retired: 1, restarted: 0, left: 1 },
  ]);
  expect(races(rows, "circuit")).toEqual([
    { circuit: "spa", starts: 11, finished: 2, retired: 1, restarted: 4, left: 4 },
    { circuit: "monza", starts: 3, finished: 3, retired: 0, restarted: 0, left: 0 },
  ]);
});
