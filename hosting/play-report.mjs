import { steps } from "./analytics.js";
import { period, read } from "./report.mjs";

export function playReport(args) {
  const { mode, hours } = period("play-report", args);
  // use the database clock for both the inclusive hour buckets and their labels.
  const start = `unixepoch() / 3600 * 3600 - ${(hours - 1) * 3600}`;
  const during = `WHERE hour BETWEEN ${start} AND unixepoch()`;
  return { mode, statements: [
    `SELECT datetime(${start}, 'unixepoch') AS start_utc, datetime(unixepoch(), 'unixepoch') AS cutoff_utc`,
    // the homepages count their own links to a city. for the city these are visits from our sites.
    `SELECT page, source, SUM(total) AS n FROM (
      SELECT hour, CASE site WHEN 'hub' THEN 'opencitystreets.com' ELSE 'playthe6ix.com' END AS page, source, total FROM site_activity
      UNION ALL SELECT hour, game, source, total FROM game_visits
      UNION ALL SELECT hour, world, 'internal', total FROM city_activity WHERE event <> 'launch'
    ) ${during} GROUP BY page, source`,
    `SELECT game, player, minutes, country, SUM(total) AS n FROM play_activity ${during} GROUP BY game, player, minutes, country`,
    `SELECT event, mode, circuit, SUM(total) AS n FROM race_activity ${during} GROUP BY event, mode, circuit`,
  ] };
}

const minutes = steps.map(Number);
// add up the rows that share a name.
function group(rows, name, add) {
  const groups = new Map();
  for (const row of rows) {
    const key = name(row);
    if (!groups.has(key)) groups.set(key, {});
    const sums = groups.get(key), column = add(row);
    sums[column] = (sums[column] ?? 0) + row.n;
  }
  return [...groups];
}
const most = (a, b) => b.starts - a.starts;

const sources = ["direct", "internal", "x", "linkedin", "google", "instagram", "github", "other"];
export function arrivals(visits) {
  return group(visits, row => row.page, row => row.source).map(([page, sums]) => ({
    page, visits: Object.values(sums).reduce((total, n) => total + n, 0),
    ...Object.fromEntries(sources.map(source => [source === "internal" ? "our sites" : source, sums[source] ?? 0])),
  })).sort((a, b) => b.visits - a.visits);
}

// a visit that reached a step has played at least that long. so the hours are a lower bound, and at least half
// of the visits stayed for as long as "half stay" says.
export function stays(plays) {
  return group(plays, row => row.game + " " + row.player, row => row.minutes).map(([key, sums]) => {
    const [game, player] = key.split(" "), starts = sums[0] ?? 0;
    const reached = minutes.slice(1).map(step => [step + " min", sums[step] ?? 0]);
    const half = minutes.findLast(step => step && starts && sums[step] >= starts / 2);
    const played = minutes.slice(1).reduce((total, step, i) => total + (sums[step] ?? 0) * (step - minutes[i]), 0);
    return { game, player, starts, ...Object.fromEntries(reached), "half stay": half ? half + " min" : "under 1 min",
      "hours, at least": Math.round(played / 6) / 10 };
  }).sort(most);
}

// a race that neither ended nor began again was left by its driver.
export function races(rows, by) {
  return group(rows, row => row[by], row => row.event).map(([key, { start: starts = 0, finish = 0, retire = 0, restart = 0 }]) => ({
    [by]: key, starts, finished: finish, retired: retire, restarted: restart, left: Math.max(0, starts - finish - retire - restart),
  })).sort(most);
}

export function countries(plays) {
  return group(plays.filter(row => row.minutes === 0), row => row.country, row => row.game === "racing" ? "racing" : "cities")
    .map(([country, { cities = 0, racing = 0 }]) => ({ country, starts: cities + racing, cities, racing })).sort(most);
}

if (import.meta.main) {
  const { mode, statements } = playReport(Bun.argv.slice(2));
  const [[{ start_utc, cutoff_utc }], visits, plays, events] = read(mode, ...statements);
  const sum = rows => rows.reduce((total, row) => total + row.n, 0);
  console.log(`Play (${mode.slice(2)}) from ${start_utc} to ${cutoff_utc} UTC`);
  console.log("\nVisits to the homepages, the cities and racing, and what led there");
  console.table(arrivals(visits));
  console.log("\nGames that started, and how many stayed on screen for so long");
  console.table(stays(plays));
  if (plays.length) console.table(countries(plays));
  const ready = sum(plays.filter(row => row.game === "racing" && !row.minutes));
  const began = sum(events.filter(row => row.event === "first"));
  console.log(`\nRacing · ${ready} ready to race · ${began} began a race`);
  for (const by of ["mode", "circuit"]) if (events.length) console.table(races(events, by));
}
