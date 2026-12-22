// the sixteen shops use three frame layouts. share one transparent strip of
// frames and keep the original shop atlas for the signs, sills and displays.
function frames(c, layout) {
  const metal = layout ? "#1e2021" : "#35322e";
  function rect(color, x, y, w, h) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function mullion(x, y, w, h) {
    rect("#11151380", x + 3, y + 2, w, h);
    rect(metal, x, y, w, h);
    rect("#bfc9c766", x, y, 1, h);
    rect("#bfc9c74a", x, y, w, 1);
  }
  c.save();
  c.translate(0, layout * 320);
  c.beginPath();
  c.rect(0, 68, 768, 252);
  c.clip();
  const lintel = c.createLinearGradient(0, 68, 0, 115);
  lintel.addColorStop(0, "#090d12ab");
  lintel.addColorStop(1, "#090d1200");
  rect(lintel, 0, 68, 768, 47);
  for (const x of [0, 464]) {
    mullion(x, 285, 304, 7);
    const panes = 2 + ((layout + (x ? 1 : 0)) % 3);
    for (let j = 1; j < panes; j++) mullion(x + (304 * j) / panes, 68, 6, 219);
    mullion(x, 68, 12, 252);
    mullion(x + 292, 68, 12, 252);
  }
  mullion(0, 129, 768, 6);
  mullion(380, 134, 8, 178);
  mullion(304, 301, 160, 15);
  rect("#a0a19b", 304, 315, 160, 3);
  for (const x of [366, 398]) {
    rect("#0008", x - 1, 216, 6, 48);
    const handle = c.createLinearGradient(x - 3, 0, x + 2, 0);
    handle.addColorStop(0, "#6b6353");
    handle.addColorStop(0.5, "#f3eddb");
    handle.addColorStop(1, "#a39582");
    rect(handle, x - 3, 214, 5, 48);
  }
  c.restore();
}

// project the view ray about 60 cm behind the glass. the atlas has roughly
// 75 pixels per metre. keep the frame fixed as the shelves pass behind it.
// explicit gradients keep mip selection stable across the fascia and sill.
const windowSurface = `
  vec2 tile = floor(vMapUv * 4.);
  vec2 size = vec2(768., 320.);
  vec2 front = fract(vMapUv * 4.) * size;
  vec3 up = viewMatrix[1].xyz;
  vec3 right = cross(up, normal);
  vec3 eye = normalize(vViewPosition);
  vec2 ray = vec2(-dot(eye, right), dot(eye, up)) / max(.25, dot(eye, normal));
  float sill = abs(front.x - 384.) < 80. ? 301. : 285.;
  float glass = step(68., front.y) * (1. - step(sill, front.y));
  vec2 back = front + glass * ray * 45.;
  vec2 border = min(back - vec2(4., 68.), vec2(764., 285.) - back);
  float reveal = smoothstep(0., 12., min(border.x, border.y));
  vec2 photo = mix(front, clamp(back, vec2(7., 74.), vec2(761., 281.)), glass);
  vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
  vec3 display = textureGrad(map, (tile + photo / size) * .25, dx, dy).rgb;
  vec3 lining = mix(vec3(.012, .01, .009), vec3(.065, .05, .04), smoothstep(68., 285., front.y));
  display = mix(display, lining, glass * (1. - reveal));
  float frameIndex = mod(tile.y * 4. + tile.x, 3.);
  vec2 trim = (front / size + vec2(0., frameIndex)) / vec2(1., 3.);
  vec2 stretch = vec2(4., 4./3.);
  vec4 frame = textureGrad(emissiveMap, trim, dx * stretch, dy * stretch);
  diffuseColor.rgb *= mix(display * (1. - .46 * glass), frame.rgb, frame.a);
  totalEmissiveRadiance *= mix(display, .12 * frame.rgb, frame.a);
  roughnessFactor = mix(.48, .12, glass * (1. - frame.a));
  metalnessFactor = mix(metalnessFactor, .56, frame.a);
`;

export function shopWindows(settings, canvasMap) {
  settings.emissiveMap = canvasMap(768, 960, (c) => {
    for (let i = 0; i < 3; i++) frames(c, i);
  });
  settings.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <map_fragment>", "")
      .replace("#include <emissivemap_fragment>", windowSurface);
  };
}
