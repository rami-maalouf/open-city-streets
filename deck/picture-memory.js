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
