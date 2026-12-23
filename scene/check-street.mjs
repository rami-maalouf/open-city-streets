// the pixels and the wheels must read the same street. ask the shader and the javascript
// of deck/street-map.js and deck/street-surface.js for the same places, and compare.
// usage: bun scene/check-street.mjs [district.json] [city key]
import { chromium } from "../.exact/checkout/node_modules/playwright-core/index.mjs";
import assert from "node:assert/strict";
import { byCell, cellSize, roadRows, streetCode, streetMap, streetSize, trackCode, trackMap, trackRows, trackSize } from "../deck/street-map.js";
import { cities, eachWork, kindOf, surfaceAt, touch, workCode } from "../deck/street-surface.js";

const [file = new URL("../deck/district.json", import.meta.url), key = "toronto-drive"] = process.argv.slice(2);
const { roads, tracks = [] } = await Bun.file(file).json(), city = cities[key];
const map = streetMap(), rails = trackMap(), side = 256;

// the square of cells with the most tracks, or else the most roads.
const roadCells = byCell(roadRows(roads, kindOf(city))), railCells = byCell(trackRows(tracks, city.tracks), 0);
const [middle] = [...(tracks.length ? railCells : roadCells)].sort((a, b) => b[1].length - a[1].length)[0];
const corner = (size) => middle.split(",").map((n) => +n - size.side / 2);
for (const [table, size, cells, works] of [[map, streetSize, roadCells, touch(city)], [rails, trackSize, railCells, null]]) {
  const [i, j] = corner(size);
  for (let a = i; a < i + size.side; a++) for (let b = j; b < j + size.side; b++) table.add(a, b, cells.get(a + "," + b) ?? [], works);
}

// half of the places lie anywhere, and half close to a road or a rail.
const [i, j] = corner(trackSize), reach = trackSize.side * cellSize, rolls = new Float32Array(side * side * 2);
let seed = 7;
const random = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32;
for (let n = 0; n < side * side; n++) {
  const cells = n % 4 === 1 ? railCells : n % 4 === 3 ? roadCells : null;
  const rows = cells?.get(`${i + Math.floor(random() * trackSize.side)},${j + Math.floor(random() * trackSize.side)}`);
  if (!rows?.length) rolls.set([(i + random() * trackSize.side) * cellSize, (j + random() * trackSize.side) * cellSize], n * 2);
  else {
    const [ax, az, bx, bz, , half] = rows[Math.floor(random() * rows.length)], t = random(), off = (random() - 0.5) * 2 * (half + 1);
    const long = Math.hypot(bx - ax, bz - az);
    rolls.set([ax + (bx - ax) * t - ((bz - az) / long) * off, az + (bz - az) * t + ((bx - ax) / long) * off], n * 2);
  }
}

const inside = ({ radius }, k) => `if (${radius ? "length(at.xy) < at.z" : "all(lessThan(abs(at.xy), at.zw))"}) hit = ${k};`;
const draw = Object.fromEntries(city.works.map(({ ground }) => [ground, (work) => inside(work, city.works.indexOf(work))]));
const code = `#version 300 es
  precision highp float; precision highp int;
  uniform highp sampler2D places;
  layout(location = 0) out vec4 road; layout(location = 1) out vec4 track;
  const float wetness = 1.;
  ${streetCode}${trackCode}${workCode}
  void main() {
    vec2 world = texelFetch(places, ivec2(gl_FragCoord.xy), 0).xy;
    Street street = streetAt(world, 0);
    vec2 px = vec2(0.);
    float laneWide = 2. * street.wide / float(street.lanes);
    int lane = clamp(int(floor((street.aside + street.wide) / laneWide)), 0, street.lanes - 1), hit = -1;
    ${eachWork(city, true, draw)}
    ${eachWork(city, false, draw)}
    road = vec4(street.along, street.aside, street.kerb, float(hit));
    Track rail = trackAt(world);
    track = vec4(rail.along, rail.rail, rail.bed, float(rail.apart));
  }`;

const browser = await chromium.launch({ channel: "chromium" });
const seen = await (await browser.newPage()).evaluate(({ code, side, pictures, corners }) => {
  const gl = Object.assign(document.createElement("canvas"), { width: side, height: side }).getContext("webgl2");
  gl.getExtension("EXT_color_buffer_float");
  const program = gl.createProgram();
  const vertex = "#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }";
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, code]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  pictures.forEach(({ name, data, width, height, layers, whole }, unit) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer, target = layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const [inner, format, type, list] = whole ? [gl.RGBA16UI, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, new Uint16Array(bytes)]
      : layers ? [gl.RGBA32F, gl.RGBA, gl.FLOAT, new Float32Array(bytes)] : [gl.RG32F, gl.RG, gl.FLOAT, new Float32Array(bytes)];
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, gl.createTexture());
    for (const end of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(target, end, gl.NEAREST);
    if (layers) gl.texImage3D(target, 0, inner, width, height, layers, 0, format, type, list);
    else gl.texImage2D(target, 0, inner, width, height, 0, format, type, list);
    gl.uniform1i(gl.getUniformLocation(program, name), unit);
  });
  for (const [name, [x, y]] of Object.entries(corners)) gl.uniform2i(gl.getUniformLocation(program, name), x, y);
  gl.activeTexture(gl.TEXTURE0 + pictures.length);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  const targets = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1];
  for (const at of targets) {
    const picture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, side, side);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, picture, 0);
  }
  gl.drawBuffers(targets);
  gl.viewport(0, 0, side, side);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return targets.map((at) => {
    const list = new Float32Array(side * side * 4);
    gl.readBuffer(at);
    gl.readPixels(0, 0, side, side, gl.RGBA, gl.FLOAT, list);
    return [...list];
  });
}, {
  code, side,
  corners: { streetCorner: corner(streetSize), trackCorner: corner(trackSize) },
  pictures: [["places", rolls, side, side], ["streetIndex", map.index, streetSize.texels, streetSize.texels, streetSize.layers, true], ["streetRows", map.rows, streetSize.across, streetSize.down, streetSize.layers],
    ["trackIndex", rails.index, trackSize.texels, trackSize.texels, trackSize.layers, true], ["trackRows", rails.rows, trackSize.across, trackSize.down, trackSize.layers]]
    .map(([name, data, width, height, layers = 0, whole = false]) => ({ name, width, height, layers, whole, data: Buffer.from(data.buffer).toString("base64") })),
});
await browser.close();

const [road, track] = seen, spot = {}, rail = {}, found = {}, same = (a, b, most = 0.02) => Math.abs(a - b) < most;
const count = { places: side * side, onRoads: 0, onWorks: 0, onRails: 0 }, apart = { road: 0, work: 0, rail: 0 };
for (let n = 0; n < side * side; n++) {
  const x = rolls[n * 2], z = rolls[n * 2 + 1], [along, aside, kerb, hit] = road.slice(n * 4, n * 4 + 4);
  if (map.at(x, z, spot).row >= 0) {
    count.onRoads += spot.kerb > 0;
    apart.road += !(same(along, spot.along) && same(aside, spot.aside) && same(kerb, spot.kerb));
    const { piece } = surfaceAt(city, map.rows, spot, found), work = piece >= 0x1000000 && piece < 0x2000000 ? (piece - 0x1000000) >> 16 : -1;
    count.onWorks += work >= 0;
    apart.work += work !== hit;
  } else apart.road += kerb > -1e8;
  rails.at(x, z, rail);
  if (rail.bed < 0) continue;
  count.onRails += Math.abs(rail.rail) < 0.05;
  apart.rail += !(same(track[n * 4 + 1], rail.rail, 0.004) && same(track[n * 4 + 2], rail.bed) && track[n * 4 + 3] === rail.apart);
}
console.log(key, JSON.stringify(count), "different", JSON.stringify(apart));
// a place on the very edge of two pieces may fall to either of them.
for (const [name, places] of Object.entries(apart)) assert(places < 0.001 * count.places, `${name} differs in ${places} places`);
assert(count.onWorks > 300);
