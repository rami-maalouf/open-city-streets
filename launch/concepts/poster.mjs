// keep the offline fallback in sync with the real camera, paint and car.
// only the capture process keeps its drawing buffer between frames.
import { chromium } from "../../.exact/checkout/node_modules/playwright-core/index.mjs";
import { pathToFileURL } from "node:url";

export async function renderPoster(html, file) {
  const browser = await chromium.launch({ channel: "chromium", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1680, height: 1000 },
      deviceScaleFactor: 2,
      reducedMotion: "reduce",
      offline: true,
    });
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, options) {
        if (type === "webgl2") options = { ...options, preserveDrawingBuffer: true };
        return original.call(this, type, options);
      };
    });
    await page.goto(pathToFileURL(html).href);
    await page.addStyleTag({ content: ".model { width: 1300px; height: 563px }" });
    const selector = ".model canvas[data-ready]";
    await page.waitForFunction((selector) => {
      const canvas = document.querySelector(selector);
      return canvas?.width === 2600 && canvas.height === 1126;
    }, selector);
    const image = await page.locator(selector).evaluate((canvas) => {
      const gl = canvas.getContext("webgl2");
      const pixel = new Uint8Array(4);
      gl.readPixels(1300, 563, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (pixel[3] < 240) throw Error("empty showroom frame");
      return canvas.toDataURL("image/webp", 0.88);
    });
    if (!image.startsWith("data:image/webp;base64,")) throw Error("WebP unavailable");
    await Bun.write(file, Buffer.from(image.split(",")[1], "base64"));
  } finally {
    await browser.close();
  }
}
