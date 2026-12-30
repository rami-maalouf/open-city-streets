import { period, read } from "./report.mjs";
import { regions } from "./worlds.js";

export function cityReport(args) {
  const { mode, hours } = period("city-report", args);

  // use the database clock for both the inclusive hour buckets and their labels.
  const sql = `
    WITH bounds AS (
      SELECT unixepoch() / 3600 * 3600 - ${(hours - 1) * 3600} AS start, unixepoch() AS cutoff
    ), activity AS (
      SELECT world, country, NULL AS site, NULL AS source, NULL AS homepage_loads,
        SUM(CASE WHEN event = 'hub_select' THEN total ELSE 0 END) AS hub_select,
        SUM(CASE WHEN event = 'toronto_select' THEN total ELSE 0 END) AS toronto_select,
        SUM(CASE WHEN event = 'launch' THEN total ELSE 0 END) AS launch
      FROM bounds JOIN city_activity ON hour BETWEEN start AND cutoff
      GROUP BY world, country
      UNION ALL
      SELECT NULL, country, site, source, SUM(total), NULL, NULL, NULL
      FROM bounds JOIN site_activity ON hour BETWEEN start AND cutoff
      GROUP BY site, source, country
    )
    SELECT datetime(start, 'unixepoch') AS start_utc, datetime(cutoff, 'unixepoch') AS cutoff_utc,
      activity.*
    FROM bounds LEFT JOIN activity ON 1
    ORDER BY world, launch DESC, country`;
  return { mode, sql };
}

export function summarize(rows) {
  const loads = { hub: 0, toronto: 0 };
  const audience = rows.filter(row => row.site);
  for (const row of audience) loads[row.site] += row.homepage_loads;

  function breakdown(key) {
    const groups = new Map();
    for (const row of audience) {
      const name = row[key];
      if (!groups.has(name)) groups.set(name, { [key]: name, hub: 0, toronto: 0 });
      groups.get(name)[row.site] += row.homepage_loads;
    }
    return [...groups.values()].sort((a, b) =>
      (b.hub + b.toronto) - (a.hub + a.toronto) || a[key].localeCompare(b[key]));
  }

  const cities = new Map(["toronto", ...Object.keys(regions)].map(world =>
    [world, { world, hub_select: 0, toronto_select: 0, launch: 0 }]));
  const countries = [];
  for (const { world, country, hub_select, toronto_select, launch } of rows) {
    if (world === null) continue;
    const city = cities.get(world);
    city.hub_select += hub_select;
    city.toronto_select += toronto_select;
    city.launch += launch;
    countries.push({ world, country, hub_select, toronto_select, launch });
  }
  return { loads, sources: breakdown("source"), origins: breakdown("country"), cities: [...cities.values()], countries };
}

if (import.meta.main) {
  const { mode, sql } = cityReport(Bun.argv.slice(2));
  const [rows] = read(mode, sql);
  const { start_utc, cutoff_utc } = rows[0];
  const { loads, sources, origins, cities, countries } = summarize(rows);
  console.log(`Activity (${mode.slice(2)}) from ${start_utc} to ${cutoff_utc} UTC`);
  console.log(`Homepage loads · Open City Streets (hub) ${loads.hub} · Play the 6ix (toronto) ${loads.toronto}`);
  if (sources.length) console.table(sources);
  if (origins.length) console.table(origins);
  console.log("City selections and game launches");
  console.table(cities);
  if (countries.length) console.table(countries);
}
