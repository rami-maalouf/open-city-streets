// the photographs of the surfaces. a slow line must not hold back the first street, so a picture
// comes twice: half as wide with the start, and in full once the start has all its files. the card
// has room for the full one from the beginning, and reads the half until the rest is there.
import { mobile } from "./mobile.js";
import * as T from "./three.js";

// a phone keeps the half of a photograph for good.
export const photograph = (name) =>
  mobile ? { full: "materials/mobile/" + name } : { full: "materials/" + name, half: "materials/mobile/" + name };
export const wide = mobile ? 512 : 1024;

// free comes true when the line has room for them, and send(bytes, run) says when the card takes
// the next one, see deck/warmup.js.
export function createPhotographs(renderer, signal, free, send) {
  const gl = renderer.getContext(), first = [], later = [];

  // the browser takes a picture apart beside the page. its fourth channel can be a measurement.
  async function read(file, priority) {
    const response = await fetch(new URL(file, import.meta.url), { signal, priority });
    if (!response.ok) throw Error(`${file}: ${response.status}`);
    return createImageBitmap(await response.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
  }
  // the card makes the smaller copies from this level on, and reads nothing above it.
  function show(map, level) {
    const target = map.isDataArrayTexture ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    renderer.state.bindTexture(target, renderer.properties.get(map).__webglTexture);
    gl.texParameteri(target, gl.TEXTURE_BASE_LEVEL, level);
    gl.generateMipmap(target);
    renderer.state.unbindTexture();
  }
  // set the memory of all levels aside, without a copy of it on the page.
  function make(map, width, height) {
    if (!map.isDataArrayTexture) map.image = { width, height };
    map.source.dataReady = false;
    map.generateMipmaps = map.needsUpdate = true;
    renderer.initTexture(map);
    map.generateMipmaps = false;
  }
  // level 1 is half as wide as level 0. the squares of a sheet lie four in a row, and fill the
  // layers of the map one after the other.
  async function fill(map, sheets, level) {
    const images = await Promise.all(sheets.map(({ full, half }) => read(level ? half : full, half && !level ? "low" : "auto")));
    if (signal.aborted) return;
    const squares = sheets.flatMap(({ many, seen }, k) => {
      const image = images[k], from = Object.assign(new T.Texture(image), { flipY: false });
      const width = many ? image.width / 4 : image.width, height = many ? width : image.height;
      return Array.from({ length: many ?? 1 }, (_, i) => {
        const at = new T.Vector2((i % 4) * width, Math.floor(i / 4) * height);
        const done = i + 1 < many ? null : () => (seen?.(image), image.close());
        return { from, part: new T.Box2(at, at.clone().add({ x: width, y: height })), width, height, done };
      });
    });
    let left = squares.length;
    await Promise.all(squares.map(({ from, part, width, height, done }, layer) =>
      send(width * height * (map.format === T.RedFormat ? 1 : 4), () => {
        if (!map.version) make(map, width << level, height << level);
        renderer.copyTextureToTexture(from, map, part, new T.Vector3(0, 0, layer), 0, level);
        done?.();
        if (!--left) show(map, level);
      })));
  }

  return {
    // sheets: the files of a map, see fill. it resolves when the map shows something.
    load(map, ...sheets) {
      const halves = sheets.every(({ half }) => half);
      if (halves) later.push(() => fill(map, sheets, 0));
      const shown = free.then(() => fill(map, sheets, halves ? 1 : 0));
      first.push(shown);
      return shown;
    },
    loaded: () => Promise.all(first),
    // three at a time, so that the streets ahead still find room on the line. a picture that does
    // not arrive stays as it is.
    async sharpen() {
      await Promise.all([1, 2, 3].map(async () => {
        while (later.length) await later.shift()().catch(() => {});
      }));
    },
  };
}
