import { mkdir, cp } from 'node:fs/promises';
import { join } from 'node:path';
import { carAssets } from './assets.mjs';

const source = import.meta.dir;
const site = join(source, '../public');
const out = join(source, '../../.exact/launch/choices');
await mkdir(out, { recursive: true });

// keep this local gallery outside the web root. share the current site's film, legal copy and key guide.
const home = await Bun.file(join(site, 'index.html')).text();
function section(from, through) {
  const start = home.indexOf(from);
  const end = home.indexOf(through, start);
  if (start < 0 || end < 0) throw Error('Missing launch markup for ' + from);
  return home.slice(start, end + through.length);
}
const captions = await Bun.file(join(site, 'media/trailer.vtt')).text();
const shared = section('<svg xmlns=', '</svg>') + section('<dialog id="cinema"', '</audio>')
  .replace('media/trailer.vtt', 'data:text/vtt;charset=utf-8,' + encodeURIComponent(captions))
  .replace('</p>\n  </dialog>\n  <audio', `</p>
    <p>Cover art and map stickers are illustrations. Map drawn from the Toronto game data. The showroom uses a custom studio lighting setup and previews paint locally.</p>
    <p><a href="anton-license.txt">Anton</a> · <a href="three-license.txt">Three.js</a> · <a href="meshopt-license.txt">meshoptimizer</a> · <a href="vehicle-credits.txt">Vehicle credits</a></p>
  </dialog>
  <audio`);
const game = new URL(process.env.GAME_URL || 'http://127.0.0.1:8765/');
if (!['http:', 'https:'].includes(game.protocol) || game.username || game.password) throw Error('Invalid game URL');
for (const name of ['cover', 'garage', 'map']) {
  const template = await Bun.file(join(source, name + '.html')).text();
  const html = template.replace('<!-- shared -->', () => shared)
    .replaceAll('href="./play/"', () => 'target="_blank" rel="noopener" href="' + game.href + '"');
  await Bun.write(join(out, name + '.html'), html);
}
for (const file of ['index.html','common.css','common.js','cover.css','cover.js','anton-license.txt','anton.woff2','car.webp']) {
  await cp(join(source, file), join(out, file));
}
for (const file of ['fonts','wordmark.svg','mark.svg','media']) {
  await cp(join(site, file), join(out, file), { recursive: true });
}
await cp(join(source, 'scenes'), join(out, 'media'), { recursive: true });
for (const file of ['three-license.txt','meshopt-license.txt','vehicle-credits.txt']) {
  await cp(join(source, '../../deck', file), join(out, file));
}
const build = await Bun.build({
  entrypoints: [join(source, 'garage.js')],
  plugins: [carAssets],
  format: 'iife',
  target: 'browser',
  outdir: out,
  minify: true,
});
if (!build.success) throw new AggregateError(build.logs, 'Could not build the showroom');
const logo = await Bun.file(join(site, 'wordmark.svg')).text();
await Bun.write(join(out, 'ink.svg'), logo.replaceAll('#fffaf0', '#102c40').replaceAll('#102444','#102c40'));
if (process.argv.includes('--poster')) {
  const { renderPoster } = await import('./poster.mjs');
  await renderPoster(join(out, 'garage.html'), join(source, 'car.webp'));
  await cp(join(source, 'car.webp'), join(out, 'car.webp'));
}
console.log(join(out, 'index.html'));
