// take the soft picture that stands on the screen until a city is there: its own start, small and
// out of focus. it weighs a few kilobytes. run it when the first street of a city looks different.
// usage: bun scene/stills.mjs <url of the city> <deck folder of the city, such as scene/nyc/deck>
import { join } from "node:path";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const [url, folder] = process.argv.slice(2), browser = await chromium.launch({ channel: "chromium" });
// wide enough for every window, which shows the middle of it, where the car stands. the lens of the
// game is wider on an upright phone, so that gets its own.
const kinds = [
  { name: "still.webp", small: [240, 100], view: { viewport: { width: 1680, height: 700 } } },
  { name: "still-tall.webp", small: [104, 225], view: { viewport: { width: 416, height: 900 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
];
async function take({ name, small, view }) {
  const page = await browser.newPage(view);
  await page.goto(url, { timeout: 60000 });
  await page.locator(".loading").waitFor({ state: "detached", timeout: 90000 });
  await page.waitForTimeout(1500);
  await page.addStyleTag({ content: ".road-view > :not(canvas), [data-testid] > :not(.road-view) { visibility: hidden !important }" });
  const sharp = "data:image/png;base64," + (await page.screenshot()).toString("base64");
  const soft = await page.evaluate(async ([sharp, [width, height]]) => {
    const image = await createImageBitmap(await (await fetch(sharp)).blob());
    const small = Object.assign(document.createElement("canvas"), { width, height }), ink = small.getContext("2d");
    ink.imageSmoothingQuality = "high";
    // the sharp picture fills the edge, where the soft one fades out.
    for (const filter of ["none", "blur(1.6px)"]) {
      ink.filter = filter;
      ink.drawImage(image, 0, 0, width, height);
    }
    return small.toDataURL("image/webp", 0.72);
  }, [sharp, small]);
  const bytes = Buffer.from(soft.split(",")[1], "base64");
  if (bytes.length < 1000) throw Error("an empty picture");
  await Bun.write(join(folder, name), bytes);
  console.log(join(folder, name), bytes.length, "bytes");
}
try {
  await Promise.all(kinds.map(take));
} finally {
  await browser.close();
}
