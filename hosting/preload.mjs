// name every file of the start in the page. a browser finds the imports of a module only when it
// has the module, so six levels of imports would cost six trips to the server before the city
// begins. with the list it asks for all of them at once.
import { dirname, join } from "node:path";

const scan = new Bun.Transpiler({ loader: "js" }), city = "deck/city.js";
const script = `<script type="module" src="./${city}"></script>`;

// the modules that must be there before the first line of this one runs. read(name) gives the text.
async function modulesOf(entry, read) {
  const found = new Set([entry]);
  for (const name of found) for (const { path, kind } of scan.scanImports(await read(name)))
    if (kind === "import-statement" && path.startsWith(".")) found.add(join(dirname(name), path));
  return [...found];
}

export async function namePreloads(html, read) {
  if (html.split(script).length !== 2) throw Error("the page has to load " + city + " once");
  const links = (await modulesOf(city, read)).map((name) => `<link rel="modulepreload" href="./${name}">`);
  // the two lists that say what else to load, see deck/opening.js.
  for (const name of ["city/index.json", "facades.json"]) links.push(`<link rel="preload" href="./deck/${name}" as="fetch" crossorigin>`);
  return html.replace(script, () => links.join("\n") + "\n" + script);
}
