// the look of the ferry building: pale blocks of sandstone, dark halls behind its glass, the clocks,
// and what stands on its roof. its shape is in landmarks.py.
import { edit, worldPoint } from "./air.js";
import { canvasMap } from "./surfaces.js";
import * as T from "./three.js";

// where a point lies on a wall. the walls run in two directions.
const onWall = `
  highp vec3 spot = ${worldPoint};
  float footprint = max(length(dFdx(spot)), length(dFdy(spot)));
  vec3 faces = normalize(vNormal) * mat3(viewMatrix);
  float turned = abs(faces.x * .806 - faces.z * .592);
  float along = dot(spot.xz, turned > .5 ? vec2(.592, .806) : vec2(.806, -.592));
`;
const chance = "float chance(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.55); }\n";

// courses of blocks with joints between them. after dark, lamps shine up from the foot of the walls
// and from the roof around the tower.
function blocks(shader) {
  shader.fragmentShader = chance + edit(shader.fragmentShader, [
    ["#include <map_fragment>", `#include <map_fragment>
      ${onWall}
      if (abs(turned - .5) > .48 && abs(faces.y) < .1) {
        vec2 block = vec2(along / 1.46, spot.y / .73);
        block.x += .5 * mod(floor(block.y), 2.);
        vec2 joint = clamp((.014 - (.5 - abs(fract(block) - .5)) * vec2(1.46, .73)) / footprint + .5, 0., 1.);
        diffuseColor.rgb *= 1. - .5 * max(joint.x, joint.y) * min(1., .028 / footprint);
        diffuseColor.rgb *= 1. + (chance(floor(block)) - .5) * .13 * (1. - smoothstep(.05, .4, footprint));
      }
      diffuseColor.rgb *= mix(.78, 1., smoothstep(0., 1.3, spot.y));`],
    ["#include <emissivemap_fragment>", `
      float lift = spot.y - 18.9, pools = 1. + .4 * cos(along * 1.366) * exp(-.16 * spot.y);
      vec3 lamps = lift < 0. ? vec3(1., .6, .3) * exp(-.09 * spot.y) * pools : vec3(.9, .78, .6) * exp(-.012 * lift);
      totalEmissiveRadiance += diffuseColor.rgb * lamps * (1. - faces.y) * .95 * lamplight;`],
  ]);
}

// the market in the arcade, the offices above it and the lamps in the tower. by day the glass is dark.
function halls(shader) {
  shader.fragmentShader = chance + edit(shader.fragmentShader, [
    ["#include <emissivemap_fragment>", `
      ${onWall}
      bool market = spot.y < 5.2, office = spot.y > 6. && spot.y < 14.;
      float shine = .3 + .7 * chance(vec2(floor(along / (market ? 2.3 : 4.6)), office));
      if (market) {
        // stalls stand in front of a lit wall, and bars divide the glass.
        float stall = .7 + 1.1 * chance(vec2(floor(along / .9), 7.));
        shine *= mix(.12, .4 + .6 * smoothstep(.8, 4.2, spot.y), smoothstep(-.1, .1, spot.y - stall));
        shine *= step(.07, abs(mod(along, 1.15) - .575)) * step(.06, abs(spot.y - 2.7));
      }
      totalEmissiveRadiance = vec3(1., .62, .27) * shine * mix(.012, .7, lamplight);`],
  ]);
}

const disc = (c, radius, tone) => {
  c.fillStyle = tone;
  c.beginPath();
  c.arc(0, 0, radius, 0, 2 * Math.PI);
  c.fill();
};

function clock(c) {
  c.translate(256, 256);
  disc(c, 253, "#77746a");
  disc(c, 238, "#1d1f20");
  disc(c, 230, "#efece0");
  disc(c, 136, "#1d1f20");
  disc(c, 131, "#9db0ab");
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#1d1f20";
  c.font = "bold 54px Georgia";
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) c.fillText(["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"][i / 5], 0, -176);
    c.fillRect(-2, -226, 4, i % 5 ? 10 : 18);
    c.rotate(Math.PI / 30);
  }
  c.rotate(-1.03);
  c.fillRect(-13, -136, 26, 166);
  c.rotate(2.12);
  c.fillRect(-8, -190, 16, 222);
  disc(c, 20, "#1d1f20");
}

// red letters that greet the ships, so the street sees them from behind, and the flags in a row below:
// the country, the state, the city, the port and a plain one.
function roof(c, w, h) {
  const row = h / 2;
  c.textAlign = "center";
  c.font = "bold 124px Arial";
  c.fillStyle = "#d8301f";
  c.fillText("PORT OF", w / 6, row * 0.86, w * 0.32);
  c.fillText("SAN FRANCISCO", (w * 2) / 3, row * 0.86, w * 0.64);
  const flag = (i, ...stripes) => stripes.forEach((tone, k) => {
    c.fillStyle = tone;
    c.fillRect(i * 256, row + (k * row) / stripes.length, 256, row / stripes.length + 1);
  });
  flag(0, ...Array.from({ length: 13 }, (_, i) => (i % 2 ? "#dcd9d2" : "#9c1c2b")));
  c.fillStyle = "#1c2447";
  c.fillRect(0, row, 102, (row * 7) / 13);
  c.fillStyle = "#dcd9d2";
  for (let i = 0; i < 50; i++) c.fillRect(6 + (i % 10) * 10, row + 6 + Math.floor(i / 10) * 13 + (i % 2) * 6, 4, 4);
  flag(1, "#dcd9d2", "#dcd9d2", "#dcd9d2", "#dcd9d2", "#a3271f");
  c.fillStyle = "#5a3d28";
  c.fillRect(256 + 92, row + 44, 74, 30);
  flag(2, "#c08a1e", "#dcd9d2", "#dcd9d2", "#dcd9d2", "#c08a1e");
  flag(3, "#dcd9d2");
  c.fillStyle = "#1d3f86";
  c.fillRect(3 * 256 + 88, row + 34, 80, 60);
  flag(4, "#1d3f86");
}

export function ferryBuilding(rock) {
  const time = canvasMap(512, 512, clock), top = canvasMap(1536, 256, roof);
  return {
    ferrystone: { ...rock(0.43, 0.425, 0.375), onBeforeCompile: blocks },
    ferryglass: { color: 0x11150f, roughness: 0.1, onBeforeCompile: halls },
    ferrylight: { color: 0xffdeac, emissive: 0xffbf65 },
    portclock: { map: time, emissive: 0xffefc4, emissiveMap: time, emissiveIntensity: 0.4, alphaTest: 0.5 },
    portname: { map: top, emissive: 0xffffff, emissiveMap: top, emissiveIntensity: 0.6, alphaTest: 0.5, side: T.DoubleSide },
  };
}
