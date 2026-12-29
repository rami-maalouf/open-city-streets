import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { arrivals, countries, playReport, races, stays } from "./play-report.mjs";

async function fixture() {
  const db = new Database(":memory:");
  db.function("unixepoch", () => Date.parse("2026-12-30T14:20:31Z") / 1000);
  for (const name of ["0007_city_analytics", "0012_play_activity"])
    db.exec(await Bun.file(new URL("./migrations/" + name + ".sql", import.meta.url)).text());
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
  expect([stays([]), arrivals([])]).toEqual([[], []]);
});

test("show for each game who began, who stayed and for how long at least", async () => {
  using db = await fixture();
  db.exec(`INSERT INTO play_activity VALUES
    (${now} - 7200, 'toronto', 'guest', 0, 'CA', 99),
    (${now} - 3600, 'toronto', 'guest', 0, 'CA', 6), (${now}, 'toronto', 'guest', 0, 'US', 4),
    (${now}, 'toronto', 'guest', 1, 'CA', 8), (${now}, 'toronto', 'guest', 2, 'CA', 5), (${now}, 'toronto', 'guest', 5, 'CA', 2),
    (${now}, 'toronto', 'member', 0, 'CA', 1),
    (${now}, 'racing', 'guest', 0, 'US', 20), (${now}, 'racing', 'guest', 1, 'US', 20), (${now}, 'racing', 'guest', 60, 'US', 1),
    (${now} + 3600, 'racing', 'guest', 0, 'US', 99)`);
  const plays = report(db, "2")[2];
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

test("show for each homepage, city and racing what led people there", async () => {
  using db = await fixture();
  db.exec(`INSERT INTO site_activity VALUES (${now}, 'hub', 'CA', 'x', 9), (${now}, 'toronto', 'CA', 'google', 3), (${now}, 'toronto', 'US', 'google', 2);
    INSERT INTO city_activity VALUES (${now}, 'hub_select', 'toronto', 'CA', 4), (${now}, 'toronto_select', 'toronto', 'CA', 5),
      (${now}, 'hub_select', 'dubai', 'US', 1), (${now}, 'launch', 'dubai', 'US', 99);
    INSERT INTO game_visits VALUES (${now} - 3600, 'racing', 'CA', 'x', 99), (${now}, 'racing', 'US', 'x', 21), (${now}, 'racing', 'CA', 'x', 2),
      (${now}, 'racing', 'CA', 'internal', 4), (${now}, 'toronto', 'CA', 'direct', 2), (${now}, 'dubai', 'CA', 'linkedin', 1)`);
  const none = { direct: 0, "our sites": 0, x: 0, linkedin: 0, google: 0, instagram: 0, github: 0, other: 0 };
  expect(arrivals(report(db, "1")[1])).toEqual([
    { page: "racing", visits: 27, ...none, "our sites": 4, x: 23 },
    // four clicks on the hub, five on the homepage of toronto and two people with a link of their own.
    { page: "toronto", visits: 11, ...none, direct: 2, "our sites": 9 },
    { page: "opencitystreets.com", visits: 9, ...none, x: 9 },
    { page: "playthe6ix.com", visits: 5, ...none, google: 5 },
    { page: "dubai", visits: 2, ...none, "our sites": 1, linkedin: 1 },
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
