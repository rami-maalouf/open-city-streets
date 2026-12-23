// search the streets of the whole city away from the page, see deck/directions.js.
import { readText } from "./cell-file.js";
import { line, lines, readTables } from "./life-file.js";
import { streetSearch } from "./route.js";

let source, search;

async function load() {
  const { names, streets } = readTables(await readText(source));
  lines(streets);
  return streetSearch(Array.from({ length: streets.count }, (_, i) =>
    ({ name: names[streets.name[i]], one: Boolean(streets.one[i]), points: line(streets, i) })));
}

onmessage = async ({ data: { url, id, stops } }) => {
  if (url) return void (source = url);
  try {
    // a broken line gets another chance with the next question.
    search ??= load().catch((error) => {
      search = null;
      throw error;
    });
    postMessage({ id, line: (await search)(...stops) });
  } catch (error) {
    postMessage({ id, error: String(error?.message ?? error) });
  }
};
