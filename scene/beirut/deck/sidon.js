// sidon on the coast: the old city with its lanes, the castle in the sea and its causeway, mosques and churches, the
// quays with their boats and our lady of mantara on the hill of maghdouche. all other houses stand in the survey of
// the region, see scene/beirut/region/sidon.py.
import { belfry, boat, castle, dome, edge, hall, house, luck, mantara, middle, minaret, pairs, paving, quarry, square, within, kinds } from "./sidon-stone.js";
import { kerbside } from "./kerbside.js";
import { works as quarter } from "./sidon-quarter.js";
import { signs } from "./shopnames.js";
import { storefront } from "./storefront.js";
import * as T from "./three.js";
import { sunlight } from "./time.js";

const load = async (name) => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw Error("Missing " + name);
  return response.json();
};

// every surface of the town in one material: sandstone in courses, plaster, windows and doors, wood, rocks, bronze.
function townMaterial(lamps) {
  const material = new T.MeshStandardMaterial({ name: "sidon", flatShading: true, side: T.DoubleSide, roughness: 0.93, emissive: 0xffffff });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lamps = lamps;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 stone;\nattribute vec3 wall;\nvarying vec4 vStone;\nvarying vec3 vWall;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStone = stone;\nvWall = wall;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec4 vStone;
        varying vec3 vWall;
        uniform float lamps;
        float dot2(vec2 p) { return fract(sin(dot(mod(p, 289.), vec2(12.9898, 78.233))) * 43758.5453); }
        float cloudy(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f *= f * (3. - 2. * f);
          return mix(mix(dot2(i), dot2(i + vec2(1., 0.)), f.x), mix(dot2(i + vec2(0., 1.)), dot2(i + 1.), f.x), f.y);
        }
        vec3 lampLight = vec3(0.);
        vec3 unpack(float n) { return pow(vec3(floor(n / 1024.), floor(mod(n, 1024.) / 32.), mod(n, 32.)) / 31., vec3(2.2)); }
        float shiny = 0., gloss = 0.;
        // blocks of sandstone in courses. from far away only their mean is left.
        vec3 ashlar(vec2 at, float high, float wide, vec3 tint, float worn) {
          float fine = max(fwidth(at.x), fwidth(at.y)), row = floor(at.y / high);
          float along = at.x / wide * (.8 + .4 * dot2(vec2(row, 3.))) + .5 * mod(row, 2.) + dot2(vec2(row, 9.));
          vec2 cell = vec2(along, at.y / high), edge = min(fract(cell), 1. - fract(cell)) * vec2(wide, high);
          float joint = (1. - smoothstep(.004, .016 + .014 * worn + fine, min(edge.x, edge.y))) * (1. - smoothstep(.05, .2, fine));
          float tone = mix(dot2(floor(cell)), .5, smoothstep(.15, .5, fine)), pits = cloudy(at * 13.) * (.4 + .6 * cloudy(at * 1.7 + 5.));
          float stain = cloudy(at * vec2(.35, .16) + tone);
          return tint * (.8 + .3 * tone) * (1. - .42 * joint) * (1. - worn * .3 * smoothstep(.28, .7, pits)) * (.76 + .44 * stain);
        }
        // how far a place lies inside an opening with an arch: one is inside.
        float opened(vec2 at, float halfWide, float low, float spring, float arch, float fine) {
          float up = at.y - spring, reach = up > 0. ? halfWide * sqrt(max(0., 1. - pow(up / max(.01, halfWide * arch), 2.))) : halfWide;
          float over = arch < .1 ? step(up, 0.) : step(up, halfWide * arch);
          return smoothstep(-fine, fine, reach - abs(at.x)) * smoothstep(-fine, fine, at.y - low) * over;
        }
        vec3 facade(vec2 at, float tone, vec2 size, bool windows) {
          float fine = max(.012, max(fwidth(at.x), fwidth(at.y))), pick = dot2(vec2(tone * 251., 1.)), shade = dot2(vec2(tone * 251., 2.));
          vec3 sand = mix(vec3(.53, .405, .255), vec3(.47, .385, .28), shade), coat = sand;
          if (pick < .58) coat = ashlar(at, .34, .62, sand, .7);
          else {
            vec3 lime = pick < .7 ? vec3(.6, .53, .41) : pick < .78 ? vec3(.55, .39, .29) : pick < .84 ? vec3(.4, .47, .5) : pick < .92 ? vec3(.56, .46, .28) : vec3(.45, .43, .39);
            float worn = smoothstep(.56, .68, cloudy(at * .55 + tone * 40.) + .3 * (1. - smoothstep(0., 1.6, at.y)));
            coat = mix(lime * (.84 + .22 * cloudy(at * vec2(1.4, .5)) + .06 * cloudy(at * 14.)), ashlar(at, .34, .62, sand, .7), worn);
          }
          // rain and hands: dark at the foot and below the edge of the roof.
          coat *= mix(.72, 1., smoothstep(0., 1.1, at.y + .4 * cloudy(at * 1.7))) * mix(1., .8, (1. - smoothstep(.2, 1.6, size.y - at.y)) * cloudy(vec2(at.x * 2.6, 1.)));
          if (!windows || size.x < 1.9) return coat;
          float n = max(1., floor(size.x / 2.7)), wide = size.x / n, bay = floor(at.x / wide), floors = floor(at.y / 3.3);
          vec2 in_ = vec2((fract(at.x / wide) - .5) * wide, at.y - floors * 3.3);
          float seed = dot2(vec2(bay + tone * 97., floors * 7. + size.x)), other = dot2(vec2(bay * 3. + tone * 31., floors + 11.));
          if (at.y < 0. || (floors + 1.) * 3.3 > size.y + .4) return coat;
          vec3 paint = other < .3 ? vec3(.2, .13, .075) : other < .5 ? vec3(.07, .15, .12) : other < .66 ? vec3(.09, .18, .26) : other < .82 ? vec3(.17, .18, .17) : vec3(.3, .25, .18);
          if (floors < 1.) {
            if (seed > .66) return coat;
            // shops and doors: a wide arch with a shutter, or a small one with a wooden leaf.
            float shop = step(.3, seed), halfWide = mix(.56, min(1.15, wide * .4), shop), spring = mix(1.75, 1.6, shop);
            float hole = opened(in_, halfWide, -.2, spring, .9, fine), frame = opened(in_, halfWide + .2, -.2, spring, .95, fine);
            float wedge = step(.5, fract(atan(in_.y - spring, in_.x) * 3.2));
            coat = mix(coat, sand * (tone < .3 ? mix(.55, 1.25, wedge) : 1.16), frame);
            float slats = .82 + .18 * smoothstep(.2, .4, abs(fract(mix(in_.x * 6., in_.y * 9., shop)) - .5));
            vec3 leaf = paint * slats;
            if (shop > .5 && other > .45) {
              // an open shop is dark by day and bright in the evening.
              leaf = vec3(.022) + .05 * cloudy(in_ * 6. + seed * 50.);
              lampLight += hole * vec3(1., .74, .42) * lamps * (.3 + .6 * cloudy(in_ * 4. + seed * 70.)) * step(.72, other);
            }
            return mix(coat, leaf, hole);
          }
          if (seed < .2) return coat;
          float tall = step(.75, other), halfWide = .44 + .08 * tall, low = mix(.95, .25, tall), arch = step(.45, dot2(vec2(tone * 53., 8.)));
          float hole = opened(in_, halfWide, low, 2.1, arch, fine), frame = opened(in_, halfWide + .13, low - .13, 2.12, arch * .98, fine);
          coat = mix(coat, sand * 1.2, frame);
          float bars = 1. - smoothstep(.035, .035 + fine, min(abs(in_.x), abs(in_.y - 1.62)));
          vec3 glass = mix(vec3(.03, .04, .045), paint, bars);
          if (other < .5) glass = paint * (.75 + .3 * smoothstep(.15, .45, abs(fract(in_.y * 11.) - .5)));
          else if (dot2(vec2(seed * 91., bay)) < .5) lampLight += hole * (1. - bars) * vec3(1., .7, .36) * lamps * (.35 + .4 * seed);
          return mix(coat, glass, hole);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec2 at = vStone.xy, size = vWall.xy;
          float tone = vStone.z, kind = floor(vStone.w + .5), grit = .6 * cloudy(at * 9.) + .4 * cloudy(at * 31.);
          vec3 own;
          if (kind < .5) {
            // the walls of the castle: large blocks that wind and salt have eaten, dark and green where the sea reaches.
            own = ashlar(at, .46, .82, mix(vec3(.47, .375, .25), vec3(.42, .33, .215), cloudy(at * .21)), 1.);
            own = mix(own, vec3(.1, .1, .055), .75 * (1. - smoothstep(.1, 1.1, at.y + .5 * cloudy(at * .9))) * step(.9, vWall.z));
          } else if (kind < 1.5) own = facade(at, tone, size, true);
          else if (kind < 2.5) own = facade(at, tone, size, false);
          else if (kind < 3.5) own = mix(vec3(.4, .37, .32), vec3(.5, .47, .42), dot2(vec2(tone * 77., 1.))) * (.72 + .3 * cloudy(at * .45) + .16 * grit) * (1. - .3 * smoothstep(.62, .8, cloudy(at * .23 + tone * 9.)));
          else if (kind < 4.5) {
            // smooth slabs, laid without much order.
            own = tone < .6 ? ashlar(at.yx, .42, .7, vec3(.37, .325, .26), .35) * (.85 + .2 * grit)
              : ashlar(at.yx, .6, .6, vec3(.42, .4, .36), .1) * (.8 + .2 * grit) * (.8 + .3 * cloudy(at * .13));
          } else if (kind < 5.5) own = mix(vec3(.14, .085, .05), vec3(.34, .23, .14), tone) * (.8 + .3 * cloudy(vec2(at.x * 1.5, at.y * 22.))) ;
          else if (kind < 6.5) own = ashlar(at, .4, .8, mix(vec3(.6, .52, .39), vec3(.66, .61, .51), tone), .15);
          else if (kind < 7.5) {
            float wave = abs(fract(at.x * 4.) - .5), fine = fwidth(at.x) * 4.;
            own = mix(vec3(.36, .13, .07), vec3(.46, .2, .11), dot2(floor(vec2(at.x * 4., at.y * 3.)))) * mix(.72 + .7 * wave, 1., smoothstep(.3, 1., fine));
          } else if (kind < 8.5) { own = vec3(.24, .145, .075) * (.75 + .5 * cloudy(at * 1.3)); shiny = .5; }
          else if (kind < 9.5) own = vec3(.012, .011, .01);
          else if (kind < 10.5) own = mix(vec3(.3, .27, .22), vec3(.45, .4, .31), tone) * (.62 + .6 * cloudy(at * 1.9) + .2 * grit);
          else if (kind < 11.5) own = vec3(.76, .74, .69) * (tone * .55 + .45) * (.86 + .14 * cloudy(at * .8) + .06 * grit);
          else if (kind < 12.5) own = (tone < .3 ? vec3(.2, .36, .3) : tone < .7 ? vec3(.62, .57, .47) : vec3(.5, .42, .3)) * (.85 + .25 * cloudy(at * 1.1));
          else if (kind < 13.5) {
            // a house of prayer: smooth stone and one row of tall windows.
            own = ashlar(at, .42, .85, mix(vec3(.6, .5, .36), vec3(.66, .59, .47), tone), .2);
            float n = floor(size.x / 3.8), fine = max(.012, max(fwidth(at.x), fwidth(at.y)));
            if (n > .5) {
              vec2 in_ = vec2((fract(at.x * n / size.x) - .5) * size.x / n, at.y);
              float top = size.y * .62, hole = opened(in_, .5, 1.5, top, 1.4, fine), frame = opened(in_, .72, 1.3, top, 1.38, fine);
              own = mix(mix(own, own * 1.25, frame), vec3(.03, .045, .05), hole);
              lampLight += hole * vec3(1., .78, .45) * lamps * .45;
            }
          } else if (kind < 14.5) own = tone < .1 ? vec3(.03, .15, .42) : tone < .28 ? vec3(.5, .05, .035) : tone < .44 ? vec3(.02, .28, .16) : tone < .6 ? vec3(.05, .33, .5) : tone < .78 ? vec3(.6, .33, .03) : vec3(.65);
          else if (kind < 15.5) { own = mix(vec3(.12), vec3(.62, .66, .68), tone); shiny = .6; }
          else if (kind < 16.5) {
            // the render of a block of flats. rain has washed dust down from its edges.
            float wash = cloudy(vec2(at.x * 2.3, at.y * .12)) * cloudy(vec2(at.x * .4, at.y * .3 + 7.));
            own = mix(vec3(.7, .64, .53), vec3(.58, .47, .335), tone) * (.9 + .1 * cloudy(at * .5) + .05 * grit) * (1. - .3 * smoothstep(.3, .75, wash));
          } else if (kind < 17.5) {
            // a window in its frame, with curtains and the dark of the room. in the evening somebody is at home.
            float fine = max(fwidth(at.x), fwidth(at.y)), rim = min(min(at.x, size.x - at.x), min(at.y, size.y - at.y));
            float bars = 1. - smoothstep(.04, .04 + fine, min(rim, abs(at.x - .5 * size.x) + .012)), seed = dot2(vec2(tone * 251., 5.)), home = dot2(vec2(tone * 97., 3.));
            float drawn = tone > .99 ? 0. : step(min(at.x, size.x - at.x), size.x * (seed < .7 ? .08 + .22 * seed : .5));
            vec3 cloth = mix(vec3(.66, .62, .54), vec3(.5, .4, .3), home) * (.75 + .25 * sin(at.x * 46.) * (1. - smoothstep(.02, .08, fine)));
            own = mix(mix(vec3(.018, .024, .03) + .02 * cloudy(at * 2.), cloth * .55, drawn), vec3(.3, .29, .27), bars);
            lampLight += (1. - bars) * lamps * (tone > .99 ? vec3(1., .82, .55) * .55 : step(.42, home) * mix(vec3(1., .72, .4), cloth * vec3(1.5, 1., .55), drawn) * (.25 + .4 * seed));
            gloss = 1. - bars;
          } else if (kind < 18.5) {
            // slats of blinds and shutters lie, and the stripes of a cloth hang.
            float hang = step(.8, tone), run = hang > .5 ? at.x * 3.2 : at.y * 14., fine = fwidth(run), stripe = mix(smoothstep(.1, .3, abs(fract(run) - .5)), .75, smoothstep(.3, 1., fine));
            vec3 paint = tone < .2 ? vec3(.58, .55, .48) : tone < .4 ? vec3(.2, .15, .1) : tone < .6 ? vec3(.1, .2, .15) : vec3(.36, .38, .38);
            own = hang > .5 ? mix(vec3(.18, .27, .22), vec3(.62, .58, .47), stripe) * (.84 + .16 * sin(at.x * 21.)) : paint * (.62 + .38 * stripe);
          } else if (kind > 20.5) {
            // what somebody has seen from the street has the colour it has there.
            vec3 hue = unpack(floor(tone + .5)), other = unpack(floor(vWall.z + .5));
            float fine = max(fwidth(at.x), fwidth(at.y));
            if (kind < 21.5) {
              float wash = cloudy(vec2(at.x * 2.3, at.y * .12)) * cloudy(vec2(at.x * .4, at.y * .3 + 7.));
              own = hue * (.92 + .1 * cloudy(at * .5) + .05 * grit) * (1. - .3 * smoothstep(.3, .75, wash));
            } else if (kind < 22.5) {
              // cloth hangs in folds, and the sun has bleached it here and there.
              float run = at.x * 4.4, stripe = mix(smoothstep(.2, .3, abs(fract(run) - .5)), .5, smoothstep(.3, 1.2, fine * 4.4));
              own = mix(hue, other, stripe) * (.88 + .14 * sin(at.x * 7. + 3. * cloudy(at * .8))) * (.84 + .24 * cloudy(at * vec2(1.6, .4)));
            } else if (kind < 23.5) own = hue * (.93 + .1 * cloudy(at * 1.7));
            else if (kind < 24.5) {
              float run = at.y * 11.;
              own = hue * (.7 + .3 * mix(smoothstep(.05, .3, abs(fract(run) - .5)), .7, smoothstep(.3, 1., fine * 11.))) * (.86 + .2 * cloudy(at * .9));
            } else if (kind < 26.5) {
              // bars stand before the dark, and in a mesh others lie across them.
              vec2 pitch = kind < 25.5 ? vec2(.15, .95) : vec2(.13, .13), thin = kind < 25.5 ? vec2(.035, .05) : vec2(.04, .04);
              vec2 line = 1. - smoothstep(thin * .5, thin * .5 + fine, abs(fract(at / pitch + .5) - .5) * pitch), far = smoothstep(.25, .8, fine / pitch);
              line = mix(line, thin / pitch, far);
              own = mix(other * (.6 + .5 * cloudy(at * vec2(1.4, .5))), hue, 1. - (1. - line.x) * (1. - line.y));
            } else own = 1.12 * ashlar(at, .3, .62, hue, .12);
          } else if (kind > 19.5) {
            // what covers the ground of a quarter and its roofs. each has its own dust, cracks and seams.
            float n = floor(tone * 32. + .5), fine = max(fwidth(at.x), fwidth(at.y)), wide_ = cloudy(at * .17), spots = cloudy(at * .8 + 3.), sharp = 1. - smoothstep(.02, .12, fine);
            vec2 seam = abs(fract(at / 3.4) - .5) * 3.4;
            float joint = (1. - smoothstep(.012, .03 + fine, 1.7 - max(seam.x, seam.y))) * (1. - smoothstep(.1, .5, fine));
            float crack = (1. - smoothstep(0., .035, abs(cloudy(at * .55 + 9.) - .5))) * step(.52, cloudy(at * .21 + 31.)) * sharp;
            if (n < .5) own = mix(vec3(.105, .102, .1), vec3(.15, .145, .14), wide_) * (.86 + .28 * grit) * (1. - .3 * crack) * (1. - .16 * smoothstep(.62, .8, spots));
            else if (n < 1.5) own = mix(vec3(.25, .24, .22), vec3(.34, .325, .29), wide_) * (.84 + .22 * grit) * (1. - .22 * joint) * (1. - .22 * crack) * (1. - .2 * smoothstep(.6, .82, spots));
            else if (n < 2.5) own = vec3(.66, .625, .56) * (.84 + .16 * wide_) * (.95 + .08 * grit) * (1. - .2 * smoothstep(.58, .85, spots));
            else if (n < 3.5) own = mix(vec3(.5, .235, .15), vec3(.56, .3, .2), wide_) * (.88 + .16 * grit) * (1. - .12 * joint);
            else if (n < 4.5) own = mix(vec3(.47, .385, .27), vec3(.55, .46, .34), wide_) * (.82 + .26 * grit);
            else if (n < 5.5) own = mix(vec3(.62, .61, .57), vec3(.2, .19, .18), .75 * smoothstep(.55, .75, cloudy(at * 5.)));
            else if (n < 6.5) own = mix(vec3(.36, .38, .35), vec3(.46, .47, .43), wide_) * (.88 + .16 * grit) * (1. - .18 * joint);
            else if (n < 7.5) own = vec3(.62, .47, .39) * (.88 + .14 * wide_ + .06 * grit);
            else if (n < 8.5) own = mix(vec3(.17, .125, .08), vec3(.28, .215, .14), wide_) * (.7 + .45 * grit) + vec3(-.01, .022, -.005) * smoothstep(.35, .9, spots) * smoothstep(.3, .7, grit);
            else if (n < 9.5) own = mix(vec3(.12, .17, .06), vec3(.22, .25, .1), wide_) * (.7 + .5 * grit);
            else if (n < 10.5) { own = vec3(.05, .2, .38) * (.85 + .3 * wide_); gloss = .5; }
            else if (n < 11.5) own = mix(vec3(.46, .44, .4), vec3(.56, .53, .48), wide_) * (.88 + .16 * grit) * (1. - .2 * smoothstep(.55, .8, spots));
            else own = ashlar(at.yx, .12, .22, vec3(.33, .2, .16), .3);
          } else {
            // solar panels: dark cells in pale frames.
            vec2 one = vec2(1.07, 1.95), cell = fract(at / one) * one, edge = min(cell, one - cell);
            float fine = max(fwidth(at.x), fwidth(at.y)), rim = min(edge.x, edge.y);
            vec2 grid = abs(fract(cell / .17) - .5);
            own = mix(vec3(.012, .02, .05) * (1. + .9 * step(.46, max(grid.x, grid.y)) * (1. - smoothstep(.01, .05, fine))), vec3(.42, .44, .46), mix(1. - smoothstep(.025, .025 + fine, rim), .09, smoothstep(.06, .3, fine)));
            gloss = .55;
          }
          diffuseColor.rgb = own;
          // lamps at the foot of the old walls, and lanterns over the lanes.
          float from = kind > 20.5 ? 0. : vWall.z * (kind < .5 ? .13 + .95 * exp(-max(0., at.y) / 5.) * (.5 + .5 * cos(at.x * .62)) : .55 * exp(-max(0., at.y) / 14.) + .15);
          lampLight += own * lamps * from * vec3(1., .66, .27) * 2.2;
          if (kind > .5 && kind < 2.5 && at.y < 7.) {
            vec2 way = vec2(mod(at.x + tone * 30., 11.) - 5.5, at.y - 3.1);
            lampLight += own * lamps * vec3(1., .68, .32) * 2.6 * exp(-dot(way, way) / 4.5) * step(4., size.x);
          }
        }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .38, shiny), .1, gloss);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = shiny;")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8), snowfall * step(-.5, vWall.y) * smoothstep(.6, .9, (vec4(normal, 0.) * viewMatrix).y));`)
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance = lampLight;");
  };
  material.customProgramCacheKey = () => "sidon";
  return material;
}

function geometryOf({ position, stone, wall, index }) {
  const geometry = new T.BufferGeometry();
  for (const [name, list, size] of [["position", position, 3], ["stone", stone, 4], ["wall", wall, 3]]) geometry.setAttribute(name, new T.BufferAttribute(list, size));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

// the town in squares, each with a list of the works that build it.
export function works(town, height) {
  const map = new Map(), old = pairs(town.old), port = pairs(town.castle.outline);
  const near = (x, z, work, far = 2300) => {
    const i = Math.floor(x / square), j = Math.floor(z / square), id = i + "," + j;
    if (!map.has(id)) map.set(id, { x: (i + 0.5) * square, z: (j + 0.5) * square, works: [], far: 0 });
    const block = map.get(id);
    block.works.push(work);
    block.far = Math.max(block.far, far);
  };
  quarter(town.quarter, height, town.bounds, near);
  for (const one of town.houses) near(...one[3][0][0].slice(0, 2), (q) => house(q, one, height));
  // a stone arch frames each mouth of a lane that runs below a house.
  for (const [x, z, turn, high] of town.arches)
    near(x, z, (q) => {
      const ground = height(x, z), dx = -Math.sin(turn) * 1.35, dz = Math.cos(turn) * 1.35;
      q.arched([x - dx, z - dz], [x + dx, z + dz], 0.5, ground, ground + high + 0.05, [{ at: 1.35, wide: 2.2, spring: high - 1.2, rise: 1 }], { kind: kinds.smooth, tone: 0.2, ground });
    });
  const tops = town.halls.map((one) => [one.ring.map(pairs)[0], one.high]);
  for (const one of town.halls) near(...one.ring[0].slice(0, 2), (q) => hall(q, one, height));
  // a dome sits on the roof of its hall, wherever the ground below it lies.
  const roofOf = (x, z, foot) => {
    const under = tops.filter(([ring]) => within([x, z], ring)).sort((a, b) => b[1] - a[1])[0];
    if (!under) return height(x, z) + foot;
    return under[0].reduce((sum, p) => sum + height(...p), 0) / under[0].length + Math.max(foot, under[1]) - 0.7;
  };
  for (const [x, z, r, foot] of town.domes) near(x, z, (q) => dome(q, x, z, roofOf(x, z, foot), r));
  for (const [x, z, r, high, kind] of town.towers) near(x, z, (q) => (kind === "minaret" ? minaret(q, x, z, height(x, z), Math.max(1, r), high, Math.hypot(x - 36866, z - 12369) < 4) : belfry(q, x, z, height(x, z), r, high)), 3200);
  for (const [low, flat] of town.ruins)
    near(flat[0], flat[1], (q) => {
      const ring = pairs(flat), ground = ring.map((p) => height(...p));
      // of the smaller halls and basins only the lowest courses are left.
      if (low < 2) {
        for (const [i, a] of ring.entries()) {
          const b = ring[(i + 1) % ring.length], foot = Math.min(...ground), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (long < 0.8) continue;
          const at = (s) => height(a[0] + ((b[0] - a[0]) * s) / long, a[1] + ((b[1] - a[1]) * s) / long);
          q.arched(a, b, 0.8, foot - 0.5, (s) => at(s) + low * (0.7 + 1.1 * luck(Math.floor(s / 1.6) + i * 9, low)), [], { kind: kinds.rough, tone: 0.4, ground: foot });
        }
        return;
      }
      q.extrude([ring], Math.min(...ground) - 0.5, ground.reduce((a, b) => a + b) / ground.length + low, { kind: kinds.rough, tone: 0.4, foot: height, ragged: Math.min(0.8, low * 0.4), roof: kinds.paving });
    });
  // the old castle on its hill is a ruin: broken walls around the mound, and a tower in the middle.
  for (const [n, flat] of town.landCastle.entries()) {
    const ring = pairs(flat);
    if (n) near(flat[0], flat[1], (q) => q.extrude([ring], Math.min(...ring.map((p) => height(...p))) - 1, height(...middle(ring)) + (n === 1 ? 7 : 3), { kind: kinds.rough, roof: kinds.rough, tone: 0.4, foot: height, ragged: 2, glow: 0.4 }));
    else
      for (const [i, a] of ring.entries()) {
        const b = ring[(i + 1) % ring.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (long < 1 || old.some((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) < 1)) continue;
        const ground = Math.min(height(...a), height(...b));
        near(...a, (q) => q.arched(a, b, 1.4, ground - 1, (s) => ground + 1.4 + 2.6 * luck(Math.floor((s + i * 7) / 2.4), i), [], { kind: kinds.rough, tone: 0.4, ground, glow: 0.4 }));
      }
  }
  // the promenade and the quays of the port are paved.
  for (const flat of town.quays) near(flat[0], flat[1], (q) => paving(q, pairs(flat), height, town.bounds, 0.02), 1500);
  for (const [kind, rail, side, flat] of town.edges) {
    // a long edge belongs to many squares, so each builds its own part of it.
    const ids = new Set(), line = pairs(flat);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, id = Math.floor(x / square) + "," + Math.floor(z / square);
      if (ids.has(id)) continue;
      ids.add(id);
      near(x, z, (q) => edge(q, [kind, rail, side, flat], height, (u, v) => Math.floor(u / square) + "," + Math.floor(v / square) === id));
    }
  }
  near(...port[0], (q) => castle(q, town.castle), 5200);
  near(town.mantara[0], town.mantara[1], (q) => mantara(q, town.mantara, height), 6500);
  const [u, v] = town.lighthouse;
  near(u, v, (q) => {
    q.lathe(u, v, 0.4, [[2.4, -1.5], [2.4, 1], [1.5, 1], [1.2, 8], [1.9, 8.1], [1.9, 8.3], [0.8, 8.3], [0.8, 9.8], [1, 9.8], [0, 10.6]], 14, { kind: kinds.white, tone: 0.9 });
  }, 4000);
  return [...map.values()];
}

export async function sidon({ scene, height, trees, cars }) {
  const town = await load("sidon.json"), old = pairs(town.old), lamps = { value: 0 };
  const [n, e, s, w] = town.bounds, box = [0, 1].flatMap((k) => old.map((p) => p[k])), size = old.length;
  const [x0, x1, z0, z1] = [Math.min(...box.slice(0, size)), Math.max(...box.slice(0, size)), Math.min(...box.slice(size)), Math.max(...box.slice(size))];
  const beside = (p) => Math.hypot(Math.max(n - p.x, 0, p.x - s), Math.max(e - p.z, 0, p.z - w));
  const port = middle(town.boats.map(([x, z]) => [x, z]));
  const [, doorX, doorZ] = town.shop.at, frame = pairs(town.quarter.frame), [frameX, frameZ] = middle(frame);
  let blocks, stone, ground, floor, fleet, shop, parked, names;
  // a wall in a low sun would throw stripes of shade on itself. its shade starts a little behind it.
  const shade = new T.MeshDepthMaterial({ side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 4 });

  // no tree, lamp or parked car of the region stands in the lanes, on the castle or where a monument is.
  const reserved = (x, z) => (x > x0 && x < x1 && z > z0 && z < z1 && within([x, z], old)) || Math.hypot(x - town.mantara[0], z - town.mantara[1]) < 24 || (x > 36250 && x < 36400 && z > 12030 && z < 12130) || within([x, z], frame);
  const mesh = (q, x, z, material, name) => {
    const one = new T.Mesh(geometryOf(q.done()), material);
    one.position.set(x, 0, z);
    one.name = name;
    one.castShadow = one.receiveShadow = true;
    one.customDepthMaterial = shade;
    scene.add(one);
    return one;
  };
  const drop = (one) => {
    one.removeFromParent();
    one.geometry.dispose();
  };
  function arrive() {
    blocks = works(town, height);
    stone = townMaterial(lamps);
    ground = townMaterial(lamps);
    Object.assign(ground, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    trees.plant(town, town.trees.map(([x, z, kind, high]) => [x, height(x, z) - 0.25, z, kind, high]));
  }
  function leave() {
    for (const block of blocks) if (block.mesh) drop(block.mesh);
    for (const one of [floor, fleet]) if (one) drop(one);
    shop?.dispose();
    parked?.dispose();
    names?.dispose();
    blocks = floor = fleet = shop = parked = names = null;
    trees.clear(town);
    stone.dispose();
    ground.dispose();
  }
  return {
    reserved,
    // the old city has no bare ground and no gardens, and the hill below our lady is paved.
    banks(ax, az, bx, bz) {
      const rows = [], room = 120;
      if (bx > x0 - room && ax < x1 + room && bz > z0 - room && az < z1 + room)
        for (const [, flat] of town.lanes) {
          const line = pairs(flat);
          for (let i = 1; i < line.length; i++) rows.push(line[i - 1][0] - ax, bz - line[i - 1][1], line[i][0] - ax, bz - line[i][1], 26, 0);
        }
      // the promenade between the sea road and the water is paved.
      for (const [kind, rail, side, flat] of town.edges) {
        if (!rail && kind !== "quay") continue;
        const line = pairs(flat);
        for (let i = 1; i < line.length; i++) {
          const [[a, b], [c, d]] = [line[i - 1], line[i]];
          if (Math.max(a, c) < ax - 30 || Math.min(a, c) > bx + 30 || Math.max(b, d) < az - 30 || Math.min(b, d) > bz + 30) continue;
          const long = Math.hypot(c - a, d - b) || 1, x = (-(d - b) / long) * side * 9, z = ((c - a) / long) * side * 9;
          rows.push(a + x - ax, bz - b - z, c + x - ax, bz - d - z, 18, 0);
        }
      }
      // nothing grows on what is left of the temple.
      for (const [, flat] of town.ruins) {
        const [a, b] = middle(pairs(flat));
        if (a > ax - 30 && a < bx + 30 && b > az - 30 && b < bz + 30) rows.push(a - ax, bz - b, a - ax + 0.1, bz - b, Math.min(48, 14 + 2 * Math.hypot(flat[0] - a, flat[1] - b)), 0);
      }
      // the ground of the measured quarter is known: asphalt, slabs, sand and the soil of its garden.
      const [southward, westward] = [0, 1].map((k) => frame.map((p) => p[k])).map((list) => [Math.min(...list), Math.max(...list)]);
      if (southward[1] > ax - 30 && southward[0] < bx + 30 && westward[1] > az - 30 && westward[0] < bz + 30)
        for (let z = westward[0] + 20; z < westward[1]; z += 38) rows.push(southward[0] + 22 - ax, bz - z, southward[1] - 22 - ax, bz - z, 46, 0);
      const [x, z] = town.mantara;
      if (x > ax - 40 && x < bx + 40 && z > az - 40 && z < bz + 40) rows.push(x - ax, bz - z, x - ax + 0.1, bz - z, 44, 0);
      return rows;
    },
    drawMap(pen, x, z, wide, high, scale) {
      if (scale < 0.12 || x > x1 || x + high < 36200 || z < z0 || z - wide > z1) return;
      pen.save();
      pen.setTransform(scale, 0, 0, scale, z * scale, -x * scale);
      const shape = (ring) => {
        pen.beginPath();
        for (const [a, b] of ring) pen.lineTo(-b, a);
        pen.closePath();
        pen.fill();
      };
      pen.fillStyle = "#cdb48e";
      for (const [low, , , loops] of town.houses) if (!low) shape(pairs(loops[0][0]));
      pen.fillStyle = "#a98a5c";
      shape(pairs(town.castle.outline));
      shape(pairs(town.castle.bridge));
      for (const { ring } of town.quarter.houses) shape(pairs(ring));
      for (const { ring } of town.halls) shape(pairs(ring[0]));
      pen.restore();
    },
    // the lanes and the castle on the small map in the corner.
    sketch(pen, across, down, scale) {
      if (!blocks) return;
      pen.strokeStyle = "#b9a98d";
      pen.lineWidth = Math.max(1, 2.4 * scale);
      pen.beginPath();
      for (const [, flat] of town.lanes) for (const [k, [a, b]] of pairs(flat).entries()) pen[k ? "lineTo" : "moveTo"](across(b), down(a));
      pen.stroke();
      pen.fillStyle = "#b9965f";
      for (const flat of [town.castle.outline, town.castle.bridge]) {
        pen.beginPath();
        for (const [a, b] of pairs(flat)) pen.lineTo(across(b), down(a));
        pen.fill();
      }
    },
    update(p, flight, hour) {
      const far = beside(p);
      if (!blocks && far < 3000) arrive();
      else if (blocks && far > 6500) leave();
      if (!blocks) return;
      // from the air everything shows. a car sees some kilometres, and the high places from further away.
      let next, least = Infinity;
      for (const block of blocks) {
        const away = Math.hypot(p.x - block.x, p.z - block.z), reach = flight ? Infinity : block.far;
        if (block.mesh) {
          if (away > reach + 700) block.mesh = drop(block.mesh);
        } else if (away < Math.min(least, reach)) [next, least] = [block, away];
      }
      // one square for each picture, the closest first.
      if (next) {
        const q = quarry(next.x, next.z);
        for (const work of next.works) work(q);
        next.mesh = mesh(q, next.x, next.z, stone, "sidon");
      } else if (!floor) {
        const [x, z] = middle(old), q = quarry(x, z);
        paving(q, old, height, town.bounds, -0.03);
        floor = mesh(q, x, z, ground, "lanes of sidon");
        floor.castShadow = false;
      } else if (!fleet) {
        const q = quarry(...port);
        for (const one of town.boats) boat(q, one);
        fleet = mesh(q, ...port, stone, "boats of sidon");
      }
      // the front of the shop comes with its street.
      const door = Math.hypot(p.x - doorX, p.z - doorZ);
      if (!shop && door < 900) scene.add((shop = storefront(town.shop.at, town.shop.signs, height)).group);
      else if (shop && door > 1300) shop = shop.dispose();
      const quarterAway = Math.hypot(p.x - frameX, p.z - frameZ);
      if (!parked && quarterAway < 900) scene.add((parked = kerbside(town.quarter.cars, cars, height)).group);
      else if (parked && quarterAway > 1300) parked = parked.dispose();
      parked?.update(p);
      if (!names && quarterAway < 900) scene.add((names = signs(town.quarter.houses, height)).mesh);
      else if (names && quarterAway > 1300) names = names.dispose();
      // the water of a harbour hardly moves.
      if (fleet) fleet.position.y = 0.05 * Math.sin(performance.now() / 900) + 0.02;
      lamps.value = sunlight(hour).lights;
      shop?.light(lamps.value);
      names?.light(lamps.value);
    },
    dispose() {
      if (blocks) leave();
    },
  };
}
