// name every file of the start in the page. a browser finds the imports of a module only when it
// has the module, so six levels of imports would cost six trips to the server before the city
// begins. with the list it asks for all of them at once. the engine asks for its own files in
// four steps, and only after the longest one is there.
import { dirname, join } from "node:path";

const scan = new Bun.Transpiler({ loader: "js" }), city = "deck/city.js";
const script = `<script type="module" src="./${city}"></script>`;

export const engine = ["gpu-glue.js", "gpu.js", "timer-glue.js", "documents-glue.js", "input-glue.js", "frames.js"];

// the modules that must be there before the first line of these runs. read(name) gives the text.
async function modulesOf(entries, read) {
  const found = new Set(entries);
  for (const name of found) for (const { path, kind } of scan.scanImports(await read(name)))
    if (kind === "import-statement" && path.startsWith(".")) found.add(join(dirname(name), path));
  return [...found];
}

export async function namePreloads(html, read) {
  if (html.split(script).length !== 2) throw Error("the page has to load " + city + " once");
  const links = (await modulesOf([city, ...engine], read)).map((name) => `<link rel="modulepreload" href="./${name}">`);
  // the two lists that say what else to load, see deck/opening.js, and the painter of the engine.
  for (const name of ["deck/city/index.json", "deck/facades.json", "gpu_bg.wasm"]) links.push(`<link rel="preload" href="./${name}" as="fetch" crossorigin>`);
  // the soft picture behind the word loading, see scene/stills.mjs. the style sheet asks for one of them.
  for (const [name, side] of [["still", "min"], ["still-tall", "max"]])
    links.push(`<link rel="preload" href="./deck/${name}.webp" as="image" media="(${side}-aspect-ratio: 3/4)">`);
  return html.replace(script, () => links.join("\n") + "\n" + script);
}
