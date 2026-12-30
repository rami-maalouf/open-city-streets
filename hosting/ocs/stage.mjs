import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { stageMusicCaptions } from "../trailer.mjs";
import { fingerprint } from "./fingerprint.mjs";

const root = import.meta.dir;
const out = join(root, ".build/assets");
const launch = join(root, "../../launch/public");
const three = join(root, "../../scene/node_modules/three");

async function stage(source, files) {
  for (const file of files) {
    const target = join(out, file);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(source, file), target);
  }
}

// copy only the public artwork, fonts and waitlist, never the game bundle.
await rm(out, { recursive: true, force: true });
await stage(join(root, "public"), [
  "index.html", "styles.css", "app.js", "favicon.svg", "media/calgary.webp", "media/race.webp", "media/swoosh.svg", "media/planet.webp",
  "fonts/fredoka.woff2", "fonts/fredoka-license.txt", "fonts/nunito.woff2", "fonts/nunito-license.txt",
]);
await stage(launch, [
  "cities.js", "media/toronto-day.webp", "media/cities.webp", "media/driver-river.webp", "media/trailer.vtt",
]);
// the hub streams toronto's release, even when previewed locally.
await stageMusicCaptions(out);
await copyFile(join(three, "LICENSE"), join(out, "media/three-license.txt"));
const result = await Bun.build({
  entrypoints: [join(root, "world/globe.js")],
  outdir: out,
  target: "browser",
  minify: true,
  plugins: [{
    name: "scene-three",
    setup(build) {
      build.onResolve({ filter: /^three$/ }, () => ({ path: join(three, "build/three.module.js") }));
    },
  }],
});
if (!result.success) throw new AggregateError(result.logs, "globe build failed");

// build a hub matching the routes supported by the worker receiving it.
if (!Bun.argv.includes("--waitlist")) {
  const page = Bun.file(join(out, "index.html"));
  const html = new HTMLRewriter()
    .on(".destinations a[data-city]", { element(el) {
      const path = el.getAttribute("href");
      if (path.startsWith("#")) el.setAttribute("href", "/" + path.slice(1));
      el.removeAttribute("aria-haspopup");
    } })
    .on(".destinations use", { element(el) { el.setAttribute("href", "#play"); } })
    .on(".row p", { element(el) { el.setInnerContent("Play solo in all six cities or meet other drivers in Toronto."); } })
    .on("#lighting", { element(el) { el.after('<a href="/account" id="account">Sign in</a>', {html:true}); } })
    .on("#city-waitlist", { element(el) { el.setAttribute("aria-label","Request a city"); } })
    .on(".city-postcard", { element(el) { el.setAttribute("data-city","other"); } })
    .on(".city-postcard span", { element(el) { el.setInnerContent("Your city"); } })
    .on("#city-waitlist fieldset", { element(el) { el.remove(); } })
    .on(".city-field", { element(el) { el.removeAttribute("hidden"); } })
    .on(".city-field input", { element(el) { el.removeAttribute("disabled"); } })
    .on(".city-panel form h2", { element(el) { el.setInnerContent("Request a city"); } })
    .on(".city-panel form button span", { element(el) { el.setInnerContent("Send request"); } })
    .on(".city-success h2", { element(el) { el.setInnerContent("Request received!"); } })
    .transform(new Response(await page.text()));
  await Bun.write(page, await html.text());
}
await fingerprint(out);
