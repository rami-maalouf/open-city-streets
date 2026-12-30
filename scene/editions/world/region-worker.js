// read the survey of the region beside the page, and find what lies in each chunk of the ground.
import { readSurvey } from "./region-survey.js";

onmessage = async ({ data: url }) => {
  try {
    const response = await fetch(url);
    if (!response.ok) throw Error(url + " returned " + response.status);
    const plain = response.body.pipeThrough(new DecompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(plain).arrayBuffer());
    const { columns, chunks, rest } = readSurvey(bytes, { indexed: true });
    const parts = [...Object.values(columns), ...Object.values(chunks)].filter(ArrayBuffer.isView);
    postMessage({ columns, chunks, rest }, parts.map(({ buffer }) => buffer));
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
