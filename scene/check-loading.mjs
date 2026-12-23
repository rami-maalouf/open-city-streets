// hold the start of a city to its number of shaders. a shader that is new costs the card about
// fifty milliseconds while the player waits, and a jerk when it comes later. a plain surface
// needs none of its own, see deck/shader-families.js.
// usage: bun scene/check-loading.mjs [url of the city]
import assert from "node:assert/strict";
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";

const most = { start: 86, different: 76, later: 0 };
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 820 } });
  await page.addInitScript(() => {
    const { linkProgram, attachShader, shaderSource } = WebGL2RenderingContext.prototype;
    const sources = new WeakMap(), fragments = new WeakMap(), links = (window.links = []);
    Object.assign(WebGL2RenderingContext.prototype, {
      shaderSource(shader, text) {
        sources.set(shader, text);
        shaderSource.call(this, shader, text);
      },
      attachShader(program, shader) {
        if (this.getShaderParameter(shader, this.SHADER_TYPE) === this.FRAGMENT_SHADER) fragments.set(program, sources.get(shader));
        attachShader.call(this, program, shader);
      },
      linkProgram(program) {
        // the name of a shader is not a part of its work.
        links.push(fragments.get(program).replace(/^#define SHADER_NAME.*$/m, ""));
        linkProgram.call(this, program);
      },
    });
  });
  await page.goto(process.argv[2] || "http://127.0.0.1:8765/");
  await page.locator(".quick-menu").waitFor();
  await page.locator(".loading").waitFor({ state: "detached", timeout: 60000 });
  const count = () => page.evaluate(() => [window.links.length, new Set(window.links).size]);
  const [start, different] = await count();
  await page.getByTestId("world").focus();
  await page.keyboard.down("w");
  await page.waitForFunction(() => Number(document.querySelector("[data-testid=speed]").textContent) > 40, null, { timeout: 60000 });
  await page.keyboard.up("w");
  const later = (await count())[0] - start;
  console.log(`${start} shaders at the start, ${different} of them different, ${later} more on the first drive`);
  assert(start <= most.start, `the start builds ${start} shaders`);
  assert(different <= most.different, `the start builds ${different} different shaders`);
  assert(later <= most.later, `the first drive builds ${later} shaders`);
} finally {
  await browser.close();
}
