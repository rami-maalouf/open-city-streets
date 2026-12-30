// prepare the songs of the car radios from the sources in deck/radio-dial.js.
// needs ffmpeg and yt-dlp. pass a directory of cached downloads to work offline.
// a finished song stays as it is. delete its mp3 to prepare it again.
import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { $ } from "bun";
import { dials } from "../../deck/radio-dial.js";
import { cities, radioFolder } from "./library.mjs";

const directory = process.argv[2] || join(import.meta.dir, "../../.exact/radio-recordings");
const receipts = join(import.meta.dir, "recordings.json");
// a digest pins each download, so a changed upload never replaces a song unseen.
const digests = await Bun.file(receipts).json().catch(() => ({}));
await mkdir(directory, { recursive: true });

const songs = Object.keys(cities).flatMap((city) =>
  dials[cities[city]].stations.flatMap(({ tracks }) =>
    tracks.map((track) => ({ ...track, folder: radioFolder(city), raw: join(directory, track.file + ".source") })),
  ),
);

async function page(url) {
  for (let wait = 1500; ; wait *= 2) {
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
    if (response.ok) return response;
    if (wait > 12000) throw Error(`${url} returned ${response.status}`);
    await Bun.sleep(wait);
  }
}

async function download({ source, licence, file, raw }) {
  if (await Bun.file(raw).exists()) return;
  const { hostname } = new URL(source);
  if (hostname === "www.youtube.com") {
    const stated = await $`yt-dlp --no-warnings --print license ${source}`.text();
    if (!stated.startsWith("Creative Commons Attribution")) throw Error("check the licence of " + source);
    await $`yt-dlp --no-warnings -q -f 251 -o ${raw} ${source}`;
  } else {
    const text = await (await page(source)).text();
    if (!text.includes("creativecommons.org/licenses/" + licence)) throw Error("check the licence of " + source);
    if (hostname === "freemusicarchive.org") {
      // the page's public player. the archive's download button asks for an account.
      const url = text.match(/https:\\\/\\\/freemusicarchive\.org\\\/track\\\/[^"&]+?\\\/stream\\\//)[0];
      const audio = await page(url.replaceAll("\\", ""));
      if (audio.headers.get("content-type") !== "audio/mpeg") throw Error("no public audio at " + source);
      await Bun.write(raw, audio);
    } else await $`yt-dlp --no-warnings -q -f mp3-128 -o ${raw} ${source}`;
    await Bun.sleep(900);
  }
  console.log("downloaded", file);
}

async function check({ file, raw }) {
  const digest = new Bun.CryptoHasher("sha256").update(await Bun.file(raw).bytes()).digest("hex");
  if ((digests[file] ??= digest) !== digest) throw Error("check the source recording for " + file);
}

async function encode({ title, artist, source, licence, file, folder, raw }) {
  const output = join(folder, file);
  if (await Bun.file(output).exists()) return;
  const probe = await $`ffmpeg -nostdin -hide_banner -i ${raw} -map 0:a:0 -af ebur128 -f null -`.quiet();
  const loudness = Number([...probe.stderr.toString().matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1]);
  // one gain for the whole song keeps its dynamics. the limiter only catches the few peaks above it.
  const filter = `volume=${(-15.4 - loudness).toFixed(2)}dB,aresample=44100,alimiter=limit=0.84:level=false`;
  const tags = [
    "title=" + title,
    "artist=" + artist,
    `copyright=${artist}, https://creativecommons.org/licenses/${licence}/`,
    "comment=" + source,
  ].flatMap((tag) => ["-metadata", tag]);
  const flags = ["-map_metadata", "-1", "-map_chapters", "-1", "-map", "0:a:0", "-ac", "2", "-b:a", "128k"];
  await $`ffmpeg -nostdin -v error -y -i ${raw} ${flags} -codec:a libmp3lame -af ${filter} -fflags +bitexact ${tags} ${output}`;
}

// be gentle with each host, and with this machine.
async function lanes(groups, work) {
  await Promise.all(groups.map(async (group) => { for (const song of group) await work(song); }));
}
await lanes(Object.values(Object.groupBy(songs, ({ source }) => new URL(source).hostname)), download);
for (const song of songs) await check(song);
const listed = Object.fromEntries(songs.map(({ file }) => [file, digests[file]]));
await Bun.write(receipts, JSON.stringify(listed, null, 2) + "\n");

for (const city of Object.keys(cities)) {
  const folder = radioFolder(city);
  await mkdir(folder, { recursive: true });
  const kept = new Set(songs.filter((song) => song.folder === folder).map(({ file }) => file));
  for (const name of await readdir(folder)) if (name.endsWith(".mp3") && !kept.has(name)) await rm(join(folder, name));
}
await lanes([0, 1, 2, 3].map((lane) => songs.filter((_, i) => i % 4 === lane)), encode);
console.log("prepared", songs.length, "songs");
