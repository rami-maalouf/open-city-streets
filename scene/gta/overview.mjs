// a small street map to show while the full road graph is on its way.
// use the same projection, land cover and road classifications at every zoom.
import { join } from "node:path";
import sharp from "sharp";
import { carriageways } from "../../deck/carriageways.js";
import { isFreeway } from "../../deck/street-name.js";
import { Roads, readSurvey } from "../editions/world/region-survey.js";

const file = (name) => join(import.meta.dir, "../../deck/gta", name);
const survey = await Bun.file(file("region.bin")).bytes();
const { columns, rest } = readSurvey(Bun.gunzipSync(survey));
const meta = Object.fromEntries(rest);
const [north, east, south, west] = JSON.parse(meta.bounds);
const scale = 3 / 256;
const width = (west - east) * scale, height = (south - north) * scale;
const { data, info } = await sharp(file("chart.webp")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
for (let i = 0; i < data.length; i += 3) {
  const r = data[i], g = data[i + 1], b = data[i + 2];
  const water = b > r + 12;
  // use the cover survey's green and blue bands to distinguish woodland,
  // built-up land, and the farmland between the cities.
  const colour = water ? [23, 73, 104] : g > r + 12 ? [32, 67, 60] : b > r - 31 ? [36, 55, 73] : [20, 35, 52];
  const relief = water ? 0 : Math.round((g - 130) / 10);
  for (let j = 0; j < 3; j++) data[i + j] = colour[j] + relief;
}
const base = sharp(data, { raw: info });
await base.clone().webp({ quality: 80 }).toFile(file("base.webp"));

const streets = [], highways = [], expressways = [];
function trace(path, line) {
  for (let i = 0; i < line.length; i += 2) {
    const u = Math.round((west - line[i + 1]) * scale * 10) / 10;
    const v = Math.round((line[i] - north) * scale * 10) / 10;
    path.push((i ? " " : "M") + u + "," + v);
  }
}
for (const [name, size, , , line] of new Roads(columns)) {
  if (isFreeway(name)) trace(/^Highway (?!4\d\d)/.test(name) ? highways : expressways, line);
  else if (size >= 10) trace(streets, line);
}
for (const lane of carriageways) trace(expressways, lane.flatMap(([x, z]) => [x, z]));
const roads = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"
  fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path stroke="#adbfce" stroke-width="1.6" opacity=".66" d="${streets.join("")}"/>
  <path stroke="#d1b07f" stroke-width="2.7" d="${highways.join("")}"/>
  <path stroke="#122537" stroke-width="7" d="${expressways.join("")}"/>
  <path stroke="#ffcd80" stroke-width="4.6" d="${expressways.join("")}"/>
</svg>`);
const result = await base.resize(width, height).composite([{ input: roads }]).webp({ quality: 88 })
  .toFile(file("overview.webp"));
console.log(result.size, "bytes in the gta overview");
