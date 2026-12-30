// zahlé in the bekaa: the berdawni between its walls, the bridges over it, the trees along it and the tower of our
// lady of zahlé above the town. its houses stand in the survey of the region, see scene/beirut/region/zahle.py.
import { light } from "./air.js";
import { masonry, opening, squares, surface } from "./berdawni.js";
import * as T from "./three.js";
import { sunlight } from "./time.js";
import { sea } from "./water.js";

const load = async (name) => {
  const response = await fetch(new URL(name, import.meta.url));
  if (!response.ok) throw Error("Missing " + name);
  return response;
};

// rough courses of limestone, a cap of long slabs, and plain concrete below a street.
function stoneMaterial() {
  const material = new T.MeshStandardMaterial({ name: "berdawni walls", flatShading: true, side: T.DoubleSide, roughness: 0.92 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 stone;\nvarying vec4 vStone;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStone = stone;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec4 vStone;
        float dot2(vec2 p) { return fract(sin(dot(mod(p, 289.), vec2(12.9898, 78.233))) * 43758.5453); }
        float cloudy(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f *= f * (3. - 2. * f);
          return mix(mix(dot2(i), dot2(i + vec2(1., 0.)), f.x), mix(dot2(i + vec2(0., 1.)), dot2(i + 1.), f.x), f.y);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          vec2 at = vStone.xy;
          float grit = cloudy(at * 9.) * .6 + cloudy(at * 31.) * .4, stain = cloudy(at * .7);
          vec3 lime = vec3(.47, .425, .35);
          if (vStone.w < .5) {
            // the courses are a hand high, and every second one begins half a stone further on.
            float row = floor(at.y * 3.3), along = at.x * (1.5 + .5 * dot2(vec2(row, 3.))) + .5 * mod(row, 2.);
            vec2 cell = vec2(along, at.y * 3.3), edge = min(fract(cell), 1. - fract(cell)) / vec2(1.7, 3.3);
            float fine = max(fwidth(at.x), fwidth(at.y)), joint = (1. - smoothstep(.008, .022 + fine, min(edge.x, edge.y))) * (1. - smoothstep(.03, .12, fine));
            float tone = dot2(floor(cell));
            diffuseColor.rgb = lime * (.74 + .34 * tone + .3 * (grit - .5)) * (1. - .5 * joint) * (.82 + .3 * stain);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .14, .07), .5 * smoothstep(.62, .9, stain) * (1. - smoothstep(.3, 1.7, vStone.z)));
          } else if (vStone.w < 1.5) {
            float slab = fract(at.x / 1.1), seam = 1. - smoothstep(.008, .02 + fwidth(at.x), min(slab, 1. - slab));
            diffuseColor.rgb = lime * (1.06 + .14 * dot2(vec2(floor(at.x / 1.1), 7.)) + .22 * (grit - .5)) * (1. - .35 * seam);
          } else if (vStone.w < 2.5) diffuseColor.rgb = vec3(.29, .28, .26) * (.85 + .25 * grit + .15 * stain);
          else diffuseColor.rgb = vec3(.006);
          // the foot of the wall is wet and green.
          diffuseColor.rgb *= mix(vec3(.38, .46, .36), vec3(1.), smoothstep(.1, .55 + .3 * stain, vStone.z));
        }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (vStone.w < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8), snowfall * smoothstep(.6, .9, (vec4(normal, 0.) * viewMatrix).y));`);
  };
  material.customProgramCacheKey = () => "berdawni walls";
  return material;
}

// shallow and quick. it is dark below the walls and white where the bed falls.
function waterMaterial() {
  return new T.ShaderMaterial({
    name: "berdawni",
    uniforms: { ...light, ...sea },
    vertexShader: `
      attribute vec3 flow;
      varying vec3 world, vFlow;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        vFlow = flow;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      #include <water>
      varying vec3 world, vFlow;
      void main() {
        float side = abs(vFlow.y) / 3.75, fall = smoothstep(.012, .09, vFlow.z), quick = mix(.55, 1.5, fall);
        highp float down = vFlow.x - seaTime * quick;
        // streaks are long in the way of the water, and it runs slower along the walls.
        float a = texture2D(waveMap, vec2(vFlow.y * .16, down * .035)).x, b = texture2D(waveMap, vec2(vFlow.y * .31 + .4, (down + .3 * seaTime * side) * .083)).y;
        float streak = smoothstep(.5, .78, .5 * (a + b) + .16 * fall);
        vec3 bed = mix(vec3(.052, .07, .043), vec3(.1, .098, .062), smoothstep(.35, .65, texture2D(waveMap, world.xz / 6.1).x));
        bed *= mix(1., .45, smoothstep(.72, 1., side));
        float direct = cloudReach(world) * roofReach(world);
        vec3 lit = water(world, bed, 3., 0., direct);
        float foam = streak * mix(.1, .8, fall) * (1. - .5 * smoothstep(.9, 1., side));
        lit = mix(lit, vec3(.6) * (ambient(vec3(0., 1., 0.)) + sunlight * max(0., sun.y) * direct), foam);
        gl_FragColor = vec4(air(lit, world), 1.);
      }`,
  });
}

function geometryOf({ position, index, ...more }) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  for (const [name, list] of Object.entries(more)) geometry.setAttribute(name, new T.BufferAttribute(list, (list.length * 3) / position.length));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

// the marble tower with its terrace and the statue of bronze, from the 3d map of maalouf.family.
async function buildTower([x, z], height, night) {
  const packed = await load("zahle-tower.bin"), bytes = await new Response(packed.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const [count, ...parts] = new Uint32Array(bytes, 0, 5);
  const position = Float32Array.from(new Int16Array(bytes, 20, count * 3), (v) => v / 100), index = new Uint16Array(bytes, 20 + count * 6);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.BufferAttribute(position, 3));
  geometry.setIndex(new T.BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  let from = 0;
  for (const [k, long] of parts.entries()) geometry.addGroup(from, long, k), (from += long);
  const stone = (color) => {
    const material = new T.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true, side: T.DoubleSide, emissive: 0xffd9a0 });
    material.emissiveIntensity = 0;
    // lamps stand around its foot, so the light fades on the way up, and no two sides get the same.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vHigh;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHigh = position.y;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHigh;").replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        vec3 side = (vec4(normal, 0.) * viewMatrix).xyz;
        totalEmissiveRadiance *= (.5 + .5 * dot(side.xz, vec2(.8, .6))) * (1. - .6 * abs(side.y)) * mix(1., .4, smoothstep(4., 56., vHigh));`);
    };
    material.customProgramCacheKey = () => "floodlit marble";
    night.push(material);
    return material;
  };
  const metal = (color, roughness) => new T.MeshStandardMaterial({ color, roughness, metalness: 0.4 });
  const tower = new T.Mesh(geometry, [stone(0xe2dbc9), stone(0xf3ecdc), metal(0x53695c, 0.55), metal(0xc59c52, 0.35)]);
  // its terrace is level, and the highest ground around it still lies below the edge.
  const ring = Array.from({ length: 16 }, (_, k) => height(x + 18 * Math.cos((k * Math.PI) / 8), z + 18 * Math.sin((k * Math.PI) / 8)));
  tower.position.set(x, Math.max(...ring) - 0.35, z);
  tower.name = "our lady of zahlé";
  tower.castShadow = tower.receiveShadow = true;
  return tower;
}

export async function zahle({ scene, height, trees, land }) {
  const { river, shrine, trees: grove } = await (await load("zahle.json")).json();
  const [south, west] = [0, 1].map((k) => river.course.map((p) => p[k]));
  const box = [Math.min(...south), Math.min(...west), Math.max(...south), Math.max(...west)];
  const beside = (p) => Math.hypot(Math.max(box[0] - p.x, 0, p.x - box[2]), Math.max(box[1] - p.z, 0, p.z - box[3]));
  const hole = opening(river), night = [], gone = new AbortController();
  let blocks, stone, water, map, tower;

  // how far a place is from the edge of the opening, in halves of a byte. nothing may stand below a half.
  function reserved(x, z) {
    const [z0, x0, wide, long] = hole.at, r = Math.floor((x - x0) * long * hole.rows), c = Math.floor((z - z0) * wide * hole.cols);
    return r >= 0 && c >= 0 && r < hole.rows && c < hole.cols && hole.data[r * hole.cols + c] < 150;
  }
  function arrive() {
    blocks = squares(river, height);
    [stone, water] = [stoneMaterial(), waterMaterial()];
    map = new T.DataTexture(hole.data, hole.cols, hole.rows, T.RedFormat);
    Object.assign(map, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, unpackAlignment: 1, needsUpdate: true });
    land.open?.(map, hole.at);
    trees.plant(river, grove.map(([x, z, kind, high]) => [x, height(x, z) - 0.25, z, kind, high || undefined]));
    if (tower === undefined) {
      tower = null;
      buildTower(shrine, height, night).then((mesh) => {
        if (gone.signal.aborted) return;
        scene.add((tower = mesh));
      }, (error) => console.error(error));
    }
  }
  function clear(block) {
    for (const mesh of block.meshes ?? []) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    block.meshes = null;
  }
  function leave() {
    blocks.forEach(clear);
    blocks = null;
    land.open?.(null);
    trees.clear(river);
    for (const thing of [stone, water, map]) thing.dispose();
  }
  function build(block) {
    const add = (parts, material, name) => {
      if (!parts.index.length) return null;
      const mesh = new T.Mesh(geometryOf(parts), material);
      mesh.position.set(block.x, 0, block.z);
      mesh.name = name;
      scene.add(mesh);
      return mesh;
    };
    const walls = add(masonry(block, river.width, height), stone, "berdawni walls");
    if (walls) walls.receiveShadow = walls.castShadow = true;
    block.meshes = [walls, add(surface(block, river.width), water, "berdawni")].filter(Boolean);
  }
  return {
    // its streets are like all others of the country.
    replaces: () => false,
    residential: () => false,
    trafficSpeed: () => undefined,
    reserved,
    // pieces of the opening in a square, for the ground around it.
    banks(x0, z0, x1, z1) {
      const rows = [], { course, width } = river, spare = width, [south, west] = shrine;
      // nothing grows on the terrace of the tower.
      if (south > x0 - 40 && south < x1 + 40 && west > z0 - 40 && west < z1 + 40) rows.push(south - x0, z1 - west, south - x0 + 0.1, z1 - west, 40, 0);
      if (x1 < box[0] - spare || z1 < box[1] - spare || x0 > box[2] + spare || z0 > box[3] + spare) return rows;
      for (let i = 1; i < course.length; i++) {
        const [a, b] = course[i - 1], [c, d] = course[i];
        if (Math.max(a, c) < x0 - spare || Math.min(a, c) > x1 + spare || Math.max(b, d) < z0 - spare || Math.min(b, d) > z1 + spare) continue;
        if (reserved((a + c) / 2, (b + d) / 2)) rows.push(a - x0, z1 - b, c - x0, z1 - d, width + 2.4, 0);
      }
      return rows;
    },
    drawMap(pen, x, z, wide, high, scale) {
      if (scale < 0.05 || x > box[2] || z < box[1] || x + high < box[0] || z - wide > box[3]) return;
      pen.save();
      pen.setTransform(scale, 0, 0, scale, z * scale, -x * scale);
      pen.strokeStyle = "#4f7f96";
      pen.lineWidth = Math.max(river.width, 1.5 / scale);
      pen.lineJoin = "round";
      pen.beginPath();
      for (const [a, b] of river.course) pen.lineTo(-b, a);
      pen.stroke();
      pen.restore();
    },
    // the same line on the small map in the corner.
    sketch(pen, across, down, scale) {
      if (!blocks) return;
      pen.strokeStyle = "#4f8fae";
      pen.lineWidth = Math.max(2.5, river.width * scale);
      pen.beginPath();
      for (const [a, b] of river.course) pen.lineTo(across(b), down(a));
      pen.stroke();
    },
    update(p, flight, hour) {
      // a car sees two kilometres. from the air the whole river shows.
      const far = beside(p), reach = flight ? Infinity : 2100;
      if (!blocks && far < 3600) arrive();
      else if (blocks && far > 6500) leave();
      if (!blocks) return;
      // the closest square first, and one for each picture.
      let next, least = reach;
      for (const block of blocks) {
        const away = Math.hypot(p.x - block.x, p.z - block.z);
        if (block.meshes) {
          if (away > reach + 700) clear(block);
        } else if (away < least) [next, least] = [block, away];
      }
      if (next) build(next);
      const { lights } = sunlight(hour);
      for (const material of night) material.emissiveIntensity = 0.2 * lights;
    },
    dispose() {
      gone.abort();
      if (blocks) leave();
      if (!tower) return;
      tower.removeFromParent();
      tower.geometry.dispose();
      for (const material of tower.material) material.dispose();
    },
  };
}
