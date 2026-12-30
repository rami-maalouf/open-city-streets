// the flags on the poles of a city. scene/street_set.py says where a pole stands and what it carries.
//
// the graphics card moves the cloth: a weak wind lets it hang and swing, a strong one stretches it.
import { canvasMap } from "./surfaces.js";
import { cellDistance } from "./cells.js";
import { mobile } from "./mobile.js";
import { polesLike } from "./props.js";
import { randomStream } from "./random.js";
import * as T from "./three.js";
import { wind } from "./wind.js";

const reach = mobile ? 160 : 320, most = mobile ? 40 : 220;
// the cloth in metres, and how high its upper edge is. deck/poles.js draws the pole.
const wide = 2.3, high = 1.35, top = 9.05;

const bands = (...colours) => (ctx, w, h) => colours.forEach((colour, i) => {
  ctx.fillStyle = colour;
  ctx.fillRect((i * w) / colours.length, 0, w / colours.length + 1, h);
});
const stripes = (...colours) => (ctx, w, h) => colours.forEach((colour, i) => {
  ctx.fillStyle = colour;
  ctx.fillRect(0, (i * h) / colours.length, w, h / colours.length + 1);
});
const cross = (ground, colour, inner) => (ctx, w, h) => {
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);
  for (const [tone, wide] of [[colour, inner ? 0.26 : 0.2], [inner, 0.12]]) if (tone) {
    ctx.fillStyle = tone;
    ctx.fillRect(0.36 * w - (wide * h) / 2, 0, wide * h, h);
    ctx.fillRect(0, h / 2 - (wide * h) / 2, w, wide * h);
  }
};
const sun = (ground, colour) => (ctx, w, h) => {
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, 0.3 * h, 0, 2 * Math.PI);
  ctx.fill();
};
// a shape around a middle, from one half of its outline. y grows downwards.
function mirrored(ctx, x, y, size, half, colour) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  for (const [u, v] of [...half, ...half.map(([u, v]) => [-u, v]).reverse()]) ctx.lineTo(x + u * size, y + v * size);
  ctx.fill();
}
const star = (ctx, x, y, r, colour) => mirrored(ctx, x, y, r, [[0, -1], [0.22, -0.31], [0.95, -0.31], [0.36, 0.12], [0.59, 0.81], [0, 0.38]], colour);
const maple = [
  [0, -1], [0.17, -0.66], [0.35, -0.75], [0.28, -0.3], [0.56, -0.58], [0.63, -0.44], [0.9, -0.48], [0.8, -0.17], [0.94, -0.08], [0.46, 0.3],
  [0.51, 0.47], [0.04, 0.4], [0.05, 0.9],
];
const cedar = [[0, -0.95], [0.3, -0.62], [0.16, -0.6], [0.56, -0.26], [0.28, -0.26], [0.78, 0.12], [0.36, 0.1], [0.98, 0.5], [0.12, 0.46], [0.2, 0.86]];

const pictures = {
  canada(ctx, w, h) {
    bands("#d3202c", "#f4f3ef", "#f4f3ef", "#d3202c")(ctx, w, h);
    mirrored(ctx, w / 2, 0.52 * h, 0.4 * h, maple, "#d3202c");
  },
  // the two towers of the city hall around a leaf.
  toronto(ctx, w, h) {
    stripes("#0f4c9c")(ctx, w, h);
    ctx.strokeStyle = "#f4f3ef";
    ctx.lineWidth = 0.075 * h;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(w / 2 + s * 0.1 * h, 0.02 * h);
      ctx.quadraticCurveTo(w / 2 + s * 0.42 * h, 0.5 * h, w / 2 + s * 0.42 * h, h);
      ctx.stroke();
    }
    mirrored(ctx, w / 2, 0.8 * h, 0.17 * h, maple, "#d3202c");
  },
  alberta(ctx, w, h) {
    stripes("#0b3d91")(ctx, w, h);
    const shield = [[0, -1], [0.72, -1], [0.72, 0.2], [0.4, 0.75], [0, 1]];
    mirrored(ctx, w / 2, h / 2, 0.3 * h, shield, "#f4f3ef");
    mirrored(ctx, w / 2, 0.51 * h, 0.25 * h, shield, "#8fb4dc");
    ctx.fillStyle = "#c9962c";
    ctx.fillRect(w / 2 - 0.17 * h, 0.55 * h, 0.34 * h, 0.12 * h);
  },
  usa(ctx, w, h) {
    stripes(...Array.from({ length: 13 }, (_, i) => (i % 2 ? "#f4f3ef" : "#b2263a")))(ctx, w, h);
    ctx.fillStyle = "#2b3264";
    ctx.fillRect(0, 0, 0.4 * w, (7 / 13) * h);
    for (let row = 0; row < 9; row++) for (let k = row % 2; k < 11; k += 2)
      star(ctx, (0.4 * w * (k + 1)) / 12, ((7 / 13) * h * (row + 1)) / 10, 0.031 * h, "#f4f3ef");
  },
  newyork: bands("#24408e", "#f4f3ef", "#ef6f1f"),
  // the bear walks below a red star.
  california(ctx, w, h) {
    stripes("#f4f3ef", "#f4f3ef", "#f4f3ef", "#f4f3ef", "#f4f3ef", "#b2263a")(ctx, w, h);
    star(ctx, 0.17 * w, 0.2 * h, 0.1 * h, "#b2263a");
    ctx.fillStyle = "#6b4a2c";
    for (const [x, y, u, v] of [[0.5, 0.42, 0.2, 0.13], [0.33, 0.41, 0.075, 0.09], [0.37, 0.58, 0.028, 0.12], [0.45, 0.57, 0.026, 0.12], [0.57, 0.57, 0.028, 0.12], [0.65, 0.55, 0.03, 0.13]]) {
      ctx.beginPath();
      ctx.ellipse(x * w, y * h, u * w, v * h, 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.fillStyle = "#5c7a3a";
    ctx.fillRect(0.28 * w, 0.68 * h, 0.44 * w, 0.045 * h);
  },
  lebanon(ctx, w, h) {
    stripes("#d3202c", "#f4f3ef", "#f4f3ef", "#d3202c")(ctx, w, h);
    mirrored(ctx, w / 2, 0.5 * h, 0.25 * h, cedar, "#1d7a45");
  },
  emirates(ctx, w, h) {
    stripes("#1b7a3d", "#f4f3ef", "#1a1a1c")(ctx, w, h);
    ctx.fillStyle = "#d3202c";
    ctx.fillRect(0, 0, 0.27 * w, h);
  },
};
// what flies in a long row, as in front of the united nations.
const nations = [
  bands("#22408f", "#f4f3ef", "#d3202c"), bands("#1b8a4b", "#f4f3ef", "#d3202c"), stripes("#1a1a1c", "#d3202c", "#f0c022"), sun("#f4f3ef", "#c81f3c"),
  cross("#1a5ba6", "#f3c41f"), stripes("#d3202c", "#f4f3ef", "#d3202c"), bands("#1b7f4a", "#f4f3ef", "#1b7f4a"), stripes("#f4f3ef", "#d3202c"),
  bands("#1a1a1c", "#f2cb2a", "#d3202c"), stripes("#f0c022", "#f0c022", "#22408f", "#d3202c"), cross("#d3202c", "#f4f3ef"), stripes("#2a62b8", "#f1cf2c"),
  bands("#1b8a4b", "#f4f3ef", "#ef8a1f"), cross("#b2263a", "#f4f3ef", "#22408f"), stripes("#c0283a", "#f4f3ef", "#2b4a9b"), pictures.canada, pictures.usa, pictures.lebanon,
  stripes("#1b7a3d", "#f4f3ef", "#1a1a1c"), sun("#1b7f4a", "#d3202c"),
];
const names = Object.keys(pictures), all = [...Object.values(pictures), ...nations];
// all of them in one picture, side by side with a margin that repeats the edge.
const across = 4, down = Math.ceil(all.length / across), tile = [256, 152];
// which part of the picture a flag shows. a pole of a long row draws its nation from its number.
export const slotOf = (name, id) => name === "nations" ? names.length + Math.floor(randomStream(id * 7919 + 13)() * nations.length) : names.indexOf(name);

function atlas(ctx) {
  all.forEach((draw, i) => {
    ctx.save();
    ctx.translate((i % across) * tile[0], Math.floor(i / across) * tile[1]);
    ctx.beginPath();
    ctx.rect(0, 0, ...tile);
    ctx.clip();
    draw(ctx, ...tile);
    ctx.restore();
  });
}

const cloth = `
  #include <wind>
  attribute vec4 pole;
  // the cloth at a place of it, u away from the pole and v down from the upper edge, in metres.
  vec3 clothAt(vec2 at, vec2 way, float push, float own) {
    float taut = smoothstep(.15, 1.1, push), u = at.x / ${wide.toFixed(2)};
    float hang = mix(1.2, .06, taut) * (.88 + .12 * sin(flutter * .9 + own)), swing = (.5 - .3 * taut) * sin(flutter * .7 + own * 2.) * u;
    // it leaves the pole outwards and then falls, more and more.
    float bent = hang * (.35 + .65 * u), wave = u * sin(at.x * mix(3.4, 4.6, taut) - flutter * mix(2., 7., taut) + at.y * .9 + own) * mix(.09, .15, taut);
    float out_ = at.x * cos(bent), fall = at.x * sin(bent);
    vec2 side = vec2(-way.y, way.x);
    vec2 flat_ = way * out_ + side * (wave + swing * at.x * .5 + .1 * (1. - taut) * sin(at.x * 7. + own) * u);
    return vec3(flat_.x, -fall - at.y * mix(1., .97, u), flat_.y);
  }`;

export function hoistFlags(parent, life, broken, texture = canvasMap) {
  const geometry = new T.InstancedBufferGeometry(), sheet = new T.PlaneGeometry(1, 1, mobile ? 8 : 12, mobile ? 3 : 5);
  geometry.setIndex(sheet.index);
  geometry.setAttribute("position", sheet.attributes.position);
  geometry.setAttribute("normal", sheet.attributes.normal);
  geometry.setAttribute("uv", sheet.attributes.uv);
  // where the pole stands, which flag it carries, and a number of its own.
  const poles = new T.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("pole", poles);
  geometry.instanceCount = 0;
  const map = texture(tile[0] * across, tile[1] * down, atlas);
  const material = new T.MeshStandardMaterial({ name: "flags", map, roughness: 0.85, side: T.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, wind);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + cloth)
      .replace("#include <uv_vertex>", `
        vec2 patch_ = vec2(mod(pole.z, ${across}.), floor(pole.z / ${across}.)) + mix(vec2(.012, .02), vec2(.988, .98), vec2(uv.x, 1. - uv.y));
        vMapUv = patch_ / vec2(${across}., ${down}.);`)
      .replace("#include <beginnormal_vertex>", `
        vec2 at = vec2(uv.x * ${wide.toFixed(2)}, (1. - uv.y) * ${high.toFixed(2)}), air_ = breeze * gust(pole.xy);
        float push = length(air_);
        vec2 way = air_ / max(push, .01);
        vec3 spot = clothAt(at, way, push, pole.w);
        vec3 along = clothAt(at + vec2(.05, 0.), way, push, pole.w) - spot, below = clothAt(at + vec2(0., .05), way, push, pole.w) - spot;
        vec3 objectNormal = normalize(cross(below, along));`)
      .replace("#include <begin_vertex>", `vec3 transformed = vec3(pole.x, ${top.toFixed(2)}, pole.y) + vec3(way.x, 0., way.y) * .05 + spot;`);
  };
  const mesh = new T.Mesh(geometry, material), cells = new Map(), eye = { x: Infinity, z: 0 };
  mesh.name = "flags";
  mesh.visible = mesh.frustumCulled = mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  life.use({
    add(cell) {
      const { props, names: words } = cell, list = polesLike(cell, "flag").map((i) => {
        const id = props.id[i];
        return [id, [props.x[i], props.z[i], slotOf(words[props.sign[i]], id), (id * 2.399) % 6.283]];
      });
      if (!list.length) return;
      cells.set(cell, list);
      eye.x = Infinity;
    },
    remove(cell) {
      if (cells.delete(cell)) eye.x = Infinity;
    },
  });
  let fallen = 0;
  return {
    follow({ x, z }) {
      if (Math.hypot(x - eye.x, z - eye.z) < 12 && fallen === broken.size) return;
      Object.assign(eye, { x, z });
      fallen = broken.size;
      const near = [];
      for (const [cell, list] of cells) if (cellDistance(cell.x, cell.z, x, z) < reach)
        for (const [id, row] of list) {
          const far = Math.hypot(row[0] - x, row[1] - z);
          // a flag goes with its pole.
          if (far < reach && !broken.has(id)) near.push([far, row]);
        }
      near.sort(([a], [b]) => a - b).splice(most);
      near.forEach(([, row], i) => poles.array.set(row, i * 4));
      poles.needsUpdate = true;
      geometry.instanceCount = near.length;
      mesh.visible = near.length > 0;
    },
    // so that the shader is ready before the first flag comes near.
    sample: () => new T.Mesh(geometry, material),
  };
}
