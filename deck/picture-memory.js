// the memory of a picture on the graphics card, for pictures that arrive in parts.
import * as T from "./three.js";

// set the memory of all levels aside, without a copy of it on the page.
export function reserve(renderer, map, width, height) {
  if (!map.isDataArrayTexture) map.image = { width, height };
  map.source.dataReady = false;
  map.generateMipmaps = map.needsUpdate = true;
  renderer.initTexture(map);
  map.generateMipmaps = false;
}

// the card makes the smaller copies from this level on, and reads nothing above it.
export function complete(renderer, map, level = 0) {
  const gl = renderer.getContext(), target = map.isDataArrayTexture ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
  renderer.state.bindTexture(target, renderer.properties.get(map).__webglTexture);
  gl.texParameteri(target, gl.TEXTURE_BASE_LEVEL, level);
  gl.generateMipmap(target);
  renderer.state.unbindTexture();
}

// a large drawing of the page in bands: how many bytes each has and what sends it. the last one makes the
// smaller copies. nothing for a small drawing, and for one that the page cannot read quickly. to send it
// at once would stop the page for two milliseconds with each megabyte.
export function bandsOf(renderer, map, most = 1e6) {
  const { image, version, generateMipmaps } = map, { width, height } = image, { source } = map;
  if (!map.isCanvasTexture || map.flipY || map.premultiplyAlpha || 4 * width * height < 2 * most) return null;
  if (renderer.properties.get(map).__version === version) return null;
  const page = image.getContext("2d");
  if (!page?.getContextAttributes().willReadFrequently) return null;
  const rows = Math.max(1, Math.floor(most / (4 * width))), bands = [];
  for (let top = 0; top < height; top += rows) {
    const tall = Math.min(rows, height - top);
    bands.push({
      bytes: 4 * width * tall,
      run() {
        // three.js sets the memory aside, and leaves the content to the bands.
        if (!top) {
          source.dataReady = false;
          renderer.initTexture(map);
          map.generateMipmaps = false;
        }
        const { data } = page.getImageData(0, top, width, tall);
        renderer.copyTextureToTexture(new T.DataTexture(data, width, tall), map, null, new T.Vector2(0, top));
        if (top + tall < height) return;
        source.dataReady = true;
        map.generateMipmaps = generateMipmaps;
        // whoever drew on it meanwhile gets it sent once more.
        if (map.version !== version) map.needsUpdate = true;
        else if (generateMipmaps) complete(renderer, map);
      },
    });
  }
  return bands;
}

// send a large picture in bands, so that no frame waits for all of it. send(bytes, run) says when the card
// takes the next one, see warmup.js. the picture on the page is gone afterwards.
export async function sendInBands(renderer, send, map, image, most = 1e6) {
  const { width, height } = image, rows = Math.max(1, Math.floor(most / (4 * width)));
  const from = Object.assign(new T.Texture(image), { flipY: false }), bands = [];
  for (let top = 0; top < height; top += rows) {
    const at = new T.Vector2(0, top), part = new T.Box2(at, new T.Vector2(width, Math.min(height, top + rows)));
    bands.push(send(4 * width * (part.max.y - top), () => {
      if (!map.version) reserve(renderer, map, width, height);
      renderer.copyTextureToTexture(from, map, part, at);
    }));
  }
  await Promise.all(bands);
  complete(renderer, map);
  image.close();
}
