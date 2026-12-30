// how a road and its pavement look, written for one city from the numbers in
// street-surface.js. a pixel far away covers more ground than a joint is wide, so every
// edge and every line says which share of the pixel it fills. it thins out by itself and
// never flickers.
import { marks, railed } from "./street-map.js";
import { eachWork, groove, num, section, vec } from "./street-surface.js";

// the pictures of every street are the layers of one: three grounds, and the wear on them.
export const scans = ["Worn", "Smooth", "Concrete", "Wear"];
export const scanCode = `
  uniform mediump sampler2DArray streetScans;
  const float ${scans.map((name, i) => `${name.toUpperCase()} = ${i}.`).join(", ")};
  vec3 scan(float layer, vec2 at) { return texture(streetScans, vec3(at, layer)).rgb; }
  vec3 scan(float layer, vec2 at, vec2 dx, vec2 dy) { return textureGrad(streetScans, vec3(at, layer), dx, dy).rgb; }
`;

// lines and joints that stay calm when they are thinner than a pixel.
export const lineCode = `
  float cover(float inside, float size, float px) { return clamp(inside + px * .5, 0., min(size, px)) / px; }
  float stripe(float off, float wide, float px) { return cover(wide * .5 - abs(off), wide, px); }
  float painted(float x, float every, float wide) { float e = x / every; return floor(e) * wide + min(fract(e) * every, wide); }
  float stripes(float x, float every, float wide, float px) {
    return (painted(x + px * .5, every, wide) - painted(x - px * .5, every, wide)) / px;
  }
  // a line every so many metres.
  float joints(float x, float every, float wide, float px) { return stripe((fract(x / every + .5) - .5) * every, wide, px); }
`;
const laneCode = `
  // the size of a pixel on the ground, along the road and across it.
  vec2 pixelOn(vec2 way, vec2 gx, vec2 gy) {
    return vec2(abs(dot(gx, way)) + abs(dot(gy, way)), abs(dot(gx, way.yx * vec2(-1., 1.))) + abs(dot(gy, way.yx * vec2(-1., 1.)))) + 1e-4;
  }

  // metres past the middle of the crossing at the nearer end of the block.
  float pastLine(Street street, out bool ahead) {
    float behind = street.lines.x - 4.2 - street.along, before = street.along - street.lines.y - 4.2;
    ahead = before > behind;
    return max(before, behind);
  }
`;

export const lookCode = `
  ${scanCode}
  ${lineCode}
  ${laneCode}

  // rows of stones. returns the metres to the joints and leaves the number of the stone.
  ivec2 stone;
  vec2 laid(vec2 at, vec2 size, float shift) {
    float row = floor(at.y / size.y), across = at.x / size.x + shift * row;
    stone = ivec2(floor(across), row);
    return (.5 - abs(fract(vec2(across, at.y / size.y)) - .5)) * size;
  }
  // stones twice as long as wide that lean on each other in steps.
  vec2 herringbone(vec2 at, float wide) {
    vec2 cell = floor(at / wide), in_ = at / wide - cell;
    int turn = int(cell.x - cell.y) & 3;
    bool lying = turn < 2;
    stone = ivec2(cell) - (lying ? ivec2(turn, 0) : ivec2(0, 3 - turn));
    vec2 inside = lying ? vec2(in_.x + float(turn), in_.y) : vec2(in_.y + float(3 - turn), in_.x);
    vec2 gap = min(inside, vec2(2., 1.) - inside) * wide;
    return lying ? gap : gap.yx;
  }

  // how much a pixel lies flat although its mesh stands, like the kerb of a ramp, is its level.
  struct Look { vec3 colour; float rough, metal; vec2 lean; float level; };

  // rain darkens what drinks it and smooths the rest. where it stands, only water shows.
  float standing = 0.;
  Look soaked(Look look, float drinks, float water) {
    float film = min(1., wetness * 1.8);
    standing = water;
    look.colour *= (1. - drinks * film) * (1. - .4 * water);
    look.rough = mix(mix(look.rough, min(look.rough, .34), film), .05, water);
    look.metal *= 1. - water;
    look.lean *= (1. - .5 * film) * (1. - water);
    return look;
  }
`;

// the metal in a road is the same in its pavement.
const iron = `
      vec2 stud = abs(fract(at.xy / .075) - .5);
      float raised = smoothstep(.12, .2, max(stud.x, stud.y));
      colour = mix(colour, vec3(.125, .115, .103) * mix(.8, .45 + .75 * raised, near), whole);
      metal = mix(metal, .55, whole);
      rough = mix(rough, .52, whole);
      plain = max(plain, whole);`;
const steel = `
      colour = mix(colour, mix(vec3(.15, .147, .142), vec3(.17, .125, .09), wear.g * .8) * (.7 + .6 * wear.b), whole);
      metal = mix(metal, .7, whole);
      rough = mix(rough, .5, whole);
      plain = max(plain, whole);`;
const square = `
      vec2 inner = at.zw - abs(at.xy);
      float whole = cover(inner.x, at.z * 2., px.x) * cover(inner.y, at.w * 2., px.y);`;
const grate = () => `${square}
      if (whole > 0.) {
        float bars = max(1. - stripes(at.x + 60., .05, .032, px.x), max(joints(at.x + at.z, 1.5, .1, px.x), stripe(inner.y, .08, px.y)));
        colour = mix(colour, vec3(.15, .14, .125) * bars + .006, whole);
        metal = mix(metal, .6 * bars, whole);
        rough = mix(rough, .5, whole);
        lean *= 1. - whole;
        plain = max(plain, whole);
      }`;

const roadWorks = {
  patch: ({ radius }) => `
      vec2 inner = ${radius ? "vec2(at.z - length(at.xy))" : "at.zw - abs(at.xy)"} + ragged;
      float whole = cover(inner.x, at.z * 2., px.x) * cover(inner.y, at.w * 2., px.y);
      if (whole > 0.) {
        float seal = 1. - smoothstep(.015, .04 + max(px.x, px.y), min(inner.x, inner.y));
        colour = mix(colour, vec3(.056, .056, .058) * (.75 + 1.1 * rolled(8)) * (.86 + .28 * years.b) * (1. - .4 * seal), whole);
        rough = mix(rough, .8, whole);
        lean *= 1. - whole;
        fresh = mix(fresh, 1., whole);
        pale *= 1. - whole;
        crack *= 1. - whole;
      }`,
  seal: () => `
      vec2 inner = at.zw - abs(at.xy);
      float whole = cover(inner.x + (wear.g - .5) * .03, at.z * 2., px.x) * cover(inner.y, at.w * 2., px.y);
      colour = mix(colour, vec3(.03), whole * .85);
      rough = mix(rough, .5, whole);
      fresh = max(fresh, whole);`,
  concrete: () => `${square}
      if (whole > 0.) {
        float gap = max(joints(at.x + at.z, 4.5, .03, px.x), stripe(min(inner.x, inner.y), .05, max(px.x, px.y)));
        colour = mix(colour, vec3(.243, .231, .208) * (.82 + .3 * rolled(8)) * (.82 + .36 * years.b) * (1. - .6 * gap), whole);
        lean *= 1. - whole;
        fresh *= 1. - whole;
        crack *= 1. - whole;
        pale = max(pale, whole);
      }`,
  // a ring of fresh asphalt holds the cover.
  iron: ({ radius }) => `
      float wide = max(px.x, px.y), inner = ${radius ? "at.z - length(at.xy)" : "min(at.z - abs(at.x), at.w - abs(at.y))"};
      float whole = cover(inner, at.z * 2., wide), collar = cover(inner + .2, at.z * 2.4, wide);
      if (collar > 0.) {
        colour = mix(colour, vec3(.066, .066, .067), collar * .75);
        lean *= 1. - collar;
        fresh = mix(fresh, 1., collar);
        ${iron}
        colour *= 1. - .6 * stripe(inner, .03, wide);
      }`,
  steel: () => `${square}
      float ramp = cover(inner.x + .3 + ragged, at.z * 2.6, px.x) * cover(inner.y + .3 + ragged, at.w * 2.6, px.y);
      if (ramp > 0.) {
        colour = mix(colour, vec3(.05), ramp);
        lean *= 1. - ramp;
        fresh = mix(fresh, 1., ramp);
        ${steel}
      }`,
  grate,
};
const walkWorks = {
  iron: () => `${square}
      if (whole > 0.) {${iron}
        colour *= 1. - .6 * stripe(min(inner.x, inner.y), .03, max(px.x, px.y));
      }`,
  // two leaves over the stairs to a cellar.
  steel: () => `${square}
      if (whole > 0.) {${steel}
        colour *= 1. - .7 * max(stripe(at.x, .025, px.x), stripe(min(inner.x, inner.y), .05, max(px.x, px.y)));
      }`,
  grate,
};

const concreteRoad = ({ slab, steep }) => `
    if (street.kind == 1${steep ? " || street.kind == 4" : ""}) {
      uint poured = dice(street.number, int(floor(street.along / ${num(slab)})) * 16 + lane);
      colour = vec3(.25, .238, .215) * (.84 + .3 * float(poured & 255u) / 255.);
      fresh = 0.;
      pale = 1.;
      joint = max(joints(street.along, ${num(slab)}, .022, px.x), stripe(abs(off) - laneWide * .5, .022, px.y));${steep ? `
      if (street.kind == 4) {
        // the grooves of a steep street hold the tyres, and keep the dirt.
        float ridge = fract(street.along / ${num(groove)}), clear = clamp(2. - px.x / ${num(groove / 4)}, 0., 1.);
        colour *= 1. - .4 * mix(.2, 1. - smoothstep(.02, .2, ridge) * (1. - smoothstep(.8, .98, ridge)), clear);
        lean = clear * ((1. - smoothstep(.02, .2, ridge)) - smoothstep(.8, .98, ridge)) * .4 * street.way * vec2(-1., 1.);
      }` : ""}
    }`;
const settsRoad = `
    if (street.kind == 2) {
      vec2 gap = laid(vec2(street.aside, street.along), vec2(.16, .11), .5);
      float one = float(dice(street.number + stone.y, stone.x) & 255u) / 255.;
      colour = vec3(.165, .16, .15) * mix(1., .55 + .9 * one, near);
      joint = max(stripe(gap.x, .02, px.y), stripe(gap.y, .02, px.x));
      lean = near * (.5 - smoothstep(.0, .045, gap.yx)) * sign(fract(vec2(street.along / .11, street.aside / .16 + .5 * float(stone.y))) - .5);
      rough = .62;
      fresh = 0.;
      plain = 1.;
    }`;

// steel worn bright by the wheels, the groove inside it, and slabs of concrete around.
// the pavement shows only the tracks that have a way of their own.
const trackLook = ({ slab, cable }, here) => `
    Track track;
    if ((street.works >> ${railed} & 1) == 1) track = trackAt(at);
    else track.bed = -1.;
    if (track.bed > -.2 && ${here}) {
      vec2 fine = pixelOn(track.way, gx, gy);
      float whole = cover(track.bed, 3.5, max(px.x, px.y)) * track.near;
      uint block = dice(track.number, int(floor(track.along / ${num(slab)})));
      float gap = max(joints(track.along, ${num(slab)}, .022, fine.x), stripe(track.bed, .05, fine.y));
      vec3 slabs = vec3(.25, .237, .211) * (.84 + .3 * float(block & 255u) / 255.) * (.8 + .4 * years.b) * (1. - .3 * smoothstep(.4, .9, wear.g));
      // steel dust and oil darken the middle of the way.
      slabs *= 1. - .22 * exp(-pow(track.off / .45, 2.));
      colour = mix(colour, slabs * (1. - .6 * gap), whole);
      rough = mix(rough, .82, whole);
      metal *= 1. - whole;
      lean *= 1. - whole;
      plain *= 1. - whole;
      fresh *= 1. - whole;
      crack *= 1. - whole;
      pale = max(pale, whole);
      float groove = stripe(track.rail + .052, .046, fine.y), steel = stripe(track.rail, .058, fine.y);
      ${cable ? `if (track.cable == 1) {
        // the cable runs under a slot between two strips of steel.
        groove = max(groove, stripe(track.off, .02, fine.y));
        steel = max(steel, stripe(track.off - .05, .06, fine.y));
      }` : ""}
      groove *= track.near;
      steel *= track.near;
      colour = mix(colour * (1. - .85 * groove), vec3(.57, .55, .52), steel);
      metal = mix(metal, 1., steel);
      rough = mix(rough, .3, steel);
      plain = max(plain, steel);
    }`;

const centreLine = ({ singleYellow }) => `stripe(${singleYellow ? "street.aside" : "abs(street.aside) - .11"}, .105, px.y)`;

export function roadLook(city) {
  const { old, grit, polish, cracks, sand, kinds = {}, dash, quiet, bars, rails, yellow, yellowEdge, gutter, tracks } = city;
  const has = (name) => Object.values(kinds).includes(name);
  return `
  // px is the size of the pixel along the road and across it.
  Look roadOn(Street street, vec2 px, vec3 world) {
    vec2 at = world.xz, gx = dFdx(at), gy = dFdy(at);
    float near = 1. - smoothstep(.05, .16, max(length(gx), length(gy)));

    bool highway = (street.marks & 8) != 0;
    float laneWide = 2. * street.wide / float(street.lanes);
    if (highway) laneWide = min(3.6, (2. * street.wide - .45) / float(street.lanes));
    float paved = .5 * laneWide * float(street.lanes), edge = street.aside + paved;
    int lane = clamp(int(floor(edge / laneWide)), 0, street.lanes - 1);
    float off = edge - (float(lane) + .5) * laneWide;
    float open = cover(min(street.along - street.lines.x, street.lines.y - street.along), 1e3, px.x);

    vec3 wear = scan(WEAR, at / 5.3), years = scan(WEAR, at.yx / 37.);
    vec3 grain = scan(WORN, at / 1.7);
    float ragged = (grain.b - .5) * .06 + (wear.g - .5) * .06;

    // each section went down in its own year.
    float stage = street.along / ${num(section)};
    uint past = dice(street.number, int(floor(stage)) * 16 + 15);
    float age = float(past & 255u) / 255., fresh = smoothstep(.8, .82, age);
    vec3 colour = mix(${vec(old)} * (.86 + .3 * fract(age * 7.)), vec3(.06, .06, .062), fresh);
    // how much of the pixel is concrete, and how much shows no stones at all.
    float rough = mix(.86, .78, fresh), metal = 0., pale = 0., plain = 0.;
    // how the ground leans, before its stones.
    vec2 lean = vec2(0.);
    // the joints between two lanes and two sections open with the years.
    float joint = stripe((fract(stage + .5) - .5) * ${num(section)}, .04, px.x);
    if (street.lanes > 1 && abs(street.aside) < street.wide - .5)
      joint = max(joint, stripe(abs(off + .14) - laneWide * .5, .025, px.y) * smoothstep(.2, .5, years.b + .5 * (wear.b - .5)));
    ${has("concrete") ? concreteRoad(city) : ""}
    ${has("setts") ? settsRoad : ""}
    colour *= .94 + .12 * float(dice(street.number, lane + 77) & 255u) / 255.;
    colour *= .8 + .4 * years.b;
    colour *= 1. - .3 * smoothstep(.5, .95, wear.g) * smoothstep(.3, .7, years.g);

    // tyres polish two bands and drop their oil between them, most of all where they wait.
    float queue = float(street.marks >> 2 & 1) * (1. - smoothstep(0., 26., street.lines.y - street.along));
    float rut = (abs(off) - .82) / .3, bands = exp(-rut * rut) * open, oil = exp(-off * off * 5.7) * open;
    colour *= 1. + ${num(polish)} * bands - (.12 + .25 * queue) * oil * (.5 + wear.g);
    // dry asphalt is never a mirror. more than this looks wet against the light.
    rough -= ${num(polish)} * .5 * bands + .08 * oil;

    // fine cracks open where a section is old and tired.
    float tired = smoothstep(.42, .7, years.g + .3 * (age - .5)) * (1. - fresh);
    // a road breaks in places, and first where the tyres press on it.
    tired *= .08 + .92 * smoothstep(.5, .72, wear.b + .14 * bands);
    float crack = wear.r * tired * ${num(cracks)} * (highway ? .5 : 1.);
    colour *= 1. - .8 * crack;
    colour *= 1. - .5 * joint;

    // the works, from the oldest to the newest. their edges follow the stones.
    ${eachWork(city, true, roadWorks)}
    ${gutter ? `
    // a pan of concrete carries the water to the drains.
    float pan = highway ? 0. : cover(${num(gutter)} - street.kerb, ${num(gutter)}, px.y) * step(-1., street.kerb);
    if (pan > 0.) {
      float gap = max(joints(street.along, 3., .015, px.x), stripe(street.kerb - ${num(gutter)}, .03, px.y));
      colour = mix(colour, vec3(.268, .255, .232) * (.78 + .4 * years.b) * (1. - .55 * gap), pan * (1. - plain));
      fresh *= 1. - pan;
      pale = max(pale, pan);
    }` : ""}

    // dust and grit gather where no wheel passes, and dirt in the corner of the kerb.
    float dust = (1. - smoothstep(.1, ${num(sand ?? 1.3)}, street.kerb)) * step(-3., street.kerb);
    colour = mix(colour, ${sand ? "vec3(.33, .245, .155)" : "vec3(.135, .125, .108)"}, dust * (.25 + ${sand ? ".9" : ".4"} * years.g) * ${sand ? "(.4 + wear.b)" : "(1. - .7 * pale)"});
    if (!highway) colour *= 1. - .45 * (1. - smoothstep(.0, .12, street.kerb)) * step(-1., street.kerb);
    // a tyre on the shoulder of a highway runs over grooves, and the driver wakes up.
    else {
      float groove = cover(.15 - abs(abs(street.aside) - paved - .42), .3, px.y) * open;
      if (groove > 0.) {
        float phase = street.along / .3, dip = stripes(street.along, .3, .17, px.x);
        colour *= 1. - .3 * groove * dip;
        lean += street.way * vec2(1., -1.) * groove * near * .16 * sin(phase * 6.2832);
      }
    }

    ${tracks ? trackLook(tracks, "street.kerb > 0.") : ""}

    // the stones and their gaps.
    if (near > 0. && fresh > 0.) grain = mix(grain, scan(SMOOTH, at / 1.7, gx / 1.7, gy / 1.7), fresh);
    if (near > 0. && pale > 0.) grain = mix(grain, scan(CONCRETE, at / 1.9, gx / 1.9, gy / 1.9), pale);
    float flakes = grain.b * grain.b * 4.;
    lean += (grain.rg * 2. - 1.) * near * (1. - plain);
    colour *= mix(1., flakes, .8 * near * (1. - plain) * min(1., ${num(grit)}));
    ${grit > 1 ? `lean *= ${num(grit)};` : ""}

    // paint wears off the high stones first, and where the wheels pass.
    float line = 0.;
    vec3 ink = vec3(.66, .65, .61);
    if (street.kerb > 0. && street.wide > 1.) {
      if (open > 0. && (highway || street.wide > ${num(quiet / 2)})) {
        bool both = (street.marks & 1) == 0;
        if (both) line = ${centreLine(city)} * open;
        ${yellowEdge ? `line = max(line, stripe(street.kerb - .4, .12, px.y) * open);` : ""}
        // a highway has a line at each edge, and the left one is yellow.
        float side = highway ? stripe(abs(street.aside) - paved, .14, px.y) * open : 0.;
        if (street.aside < 0.) line = max(line, side);
        if (line > 0.) ink = ${vec(yellow)};
        else line = side;
        // the middle of a road with two directions has its own line.
        float lines = stripe(abs(off) - laneWide * .5, .12, px.y) * open;
        if (lines > 0. && street.lanes > 1 && !(both && abs(street.aside) < laneWide * .5) && abs(street.aside) < paved - .6)
          line = max(line, lines * stripes(street.along - street.lines.x, ${num(dash[1])}, ${num(dash[0])}, px.x));
      }
      // the crossing at the nearer end, and the bar where the cars stop.
      bool ahead;
      float past = pastLine(street, ahead);
      if (abs(past) < 3.1 + px.x && (street.marks & (ahead ? ${marks.crossingAhead} : ${marks.crossingBehind})) != 0) {
        float walk = cover(1.85 - abs(past), 3.7, px.x);
        if (walk > 0.) line = max(line, walk * stripes(street.aside + 60.25, ${num(bars[1])}, ${num(bars[0])}, px.y));
        ${rails ? `line = max(line, stripe(abs(past) - 1.78, .15, px.x));` : ""}
        float held = ahead ? street.aside : -street.aside;
        float from = (street.marks & 1) == 1 ? -street.wide : 0.;
        if (ahead || (street.marks & 1) == 0)
          line = max(line, stripe(past + 2.77, .46, px.x) * cover(min(held - from, street.wide - held) - .17, 9., px.y));
      }
    }
    #ifdef PAST
    line *= smoothstep(1924., 1938., yearNow);
    #endif
    if (line > 0.) {
      float hold = .78 + .5 * (years.b - .5) - .3 * bands - .5 * crack + .3 * (flakes - 1.) * near - .35 * smoothstep(.45, .9, wear.g);
      line *= (.12 + .88 * smoothstep(.18, .62, hold)) * (1. - plain);
      colour = mix(colour, ink * (.86 + .28 * wear.b) * mix(1., flakes, .4 * near), line);
      rough = mix(rough, .62, line);
      lean *= 1. - .6 * line;
    }
    Look look = Look(colour, rough, metal, lean, 0.);
    // water runs to the kerb, and stands there, in the ruts and in the hollows.
    if (wetness > 0.) {
      float deep = pooled(street.kerb, bands, years.b) + (flakes - 1.) * .12 * near;
      look = soaked(look, mix(.5, .4, pale) * (1. - metal) * (1. - .5 * line), smoothstep(0., .16, deep));
    }
    return look;
  }
  Look roadAt(vec3 world, int deck) {
    Street street = streetAt(world.xz, deck);
    return roadOn(street, pixelOn(street.way, dFdx(world.xz), dFdy(world.xz)), world);
  }
`;
}

// a tree stands in bare soil or below an iron grate, with a rim of stone around it.
const pitLook = ({ size, grate, soil = [0.062, 0.046, 0.031], rim }, where) => `
    vec2 root = vec2(dot(fromTree, street.way), dot(fromTree, side)), hole = ${vec(size.map((x) => x / 2))} - abs(root);
    float depth = min(hole.x, hole.y);
    if (${where}depth > -${num(rim ? 0.12 : 0.05)} - fine) {
      float open = cover(depth, ${num(Math.min(...size))}, fine);
      ${rim ? `colour = mix(colour, ${vec(rim)} * (.7 + .6 * wear.b) * (1. - .5 * joints(root.x + root.y, .24, .014, fine)), cover(depth + .11, 1., fine));` : ""}
      vec3 earth = ${vec(soil)} * (.35 + 1.3 * scan(WORN, at / .83, gx / .83, gy / .83).b) * (.7 + .6 * wear.b);
      // the edge around it is higher, and keeps the sun off the soil.
      earth *= .45 + .55 * smoothstep(.0, .11, depth);
      ${grate ? `float ring = length(root), bars = max(stripes(ring + .01, .062, .036, fine), max(joints(root.x, ${num(size[0] / 2)}, .06, fine), joints(root.y, ${num(size[1] / 2)}, .06, fine)));
      bars = max(bars, stripe(depth, .12, fine)) * smoothstep(.24, .25 + fine, ring);
      earth = mix(earth * .5, vec3(.105, .088, .072) * (.7 + .6 * wear.b), bars);
      metal = mix(metal, .5 * bars, open);
      plain = mix(plain, bars, open);` : ""}
      colour = mix(colour, earth, open);
      rough = mix(rough, ${grate ? ".6" : ".95"}, open);
      bare = open;
    }`;

// the turf of a lawn or a park, seen from any distance. wide shades and a second, turned copy hide where its
// picture ends. dx and dy are the steps of a place from pixel to pixel.
export const turfCode = `
  vec3 tended(sampler2D turf, vec2 at, vec2 dx, vec2 dy) {
    const mat2 turned = mat2(.83, -.56, .56, .83) * .047;
    float high = smoothstep(.03, .3, max(length(dx), length(dy))), wide = streetNoise(at * .037 + 2.), patches = streetNoise(at.yx * .12);
    vec3 blades = mix(textureGrad(turf, at / 5., dx / 5., dy / 5.).rgb, textureGrad(turf, turned * at, turned * dx, turned * dy).rgb, .35 + .4 * high);
    return blades * (.78 + .28 * wide + .14 * patches) * mix(vec3(.86, .9, 1.02), vec3(1.05, .97, .82), .45 * smoothstep(.4, 1., patches));
  }`;

// between gardens grass lies on both sides of the footpath, and hangs a little over it. here and there concrete leads through
// it to the street, and at a corner it ends.
const gardenLook = ([near, far], wide, green) => `
    if (leafy) {
      float stretch = floor(street.along / 19.);
      uint door = dice(street.number * 2 + (street.aside > 0. ? 1 : 0), int(stretch) + 7919);
      float way = abs(street.along - (stretch + .5) * 19. - (float(door >> 8 & 63u) / 63. - .5) * 13.) - ((door & 7u) == 0u ? 1.5 : .6);
      if ((door & 48u) == 0u) way = 9.;
      float ends = min(street.along - street.lines.x, street.lines.y - street.along) - 1.;
      float deep = min(max(min(min(out_ - ${num(wide)}, ${num(near)} - out_), way), out_ - ${num(far)}), ends);
      vec3 blades = tended(turf, at, gx, gy);
      deep += .1 * near * (blades.g * 2.4 - .8);
      // an iron cover lies in the grass too.
      float grass = smoothstep(-.5 * fine, .5 * fine + .02, deep) * (1. - plain);
      // bare soil shows along its edge.
      colour = mix(colour, mix(vec3(.105, .085, .06), ${green} * blades, .35 + .65 * smoothstep(0., .1 + fine, deep)), grass);
      rough = mix(rough, .95, grass);
      metal *= 1. - grass;
      bare = max(bare, grass);
      plain = max(plain, grass);
    }`;

// a pavement belongs to its road: the flags count from the kerb, and turn with it. green is the colour of the turf, for a
// material that has a picture of it.
export function walkLook(city, green) {
  const { kerb, flags, tactile, tracks, pit, gum = 0, leaf } = city, footpath = green && city.footpath, block = kerb.block ?? 3, { strip = 0, paint = [] } = kerb;
  const size = flags.size ?? [flags.herringbone * 2, flags.herringbone], large = !flags.herringbone;
  return `
  Look walkOn(Street street, vec3 world) {
    vec2 at = world.xz;
    vec3 dx = dFdx(world), dy = dFdy(world);
    float out_ = -street.kerb;
    // away from the roads the paving follows the map.
    bool square = out_ > 7.;
    if (square) street.way = vec2(1., 0.);
    // the grain runs on down the face of the kerb.
    vec2 side = street.way.yx * vec2(-1., 1.), down = side * (street.aside > 0. ? -1. : 1.), gx = dx.xz + down * dx.y, gy = dy.xz + down * dy.y;
    at += down * world.y;
    vec2 px = pixelOn(street.way, gx, gy), grid = square ? at : vec2(street.along, out_ - ${num(kerb.wide + strip)});
    float near = 1. - smoothstep(.05, .16, max(length(gx), length(gy))), fine = max(px.x, px.y);
    vec3 wear = scan(WEAR, at / 5.3), years = scan(WEAR, at.yx / 37.);
    // from the air one would see this picture repeat. there a wider and turned one takes its place.
    float high = smoothstep(.1, .4, fine);
    if (high > 0.) years = mix(years, scan(WEAR, mat2(.94, -.34, .34, .94) * at / 331., gx / 331., gy / 331.), high);
    vec3 grain = near > 0. ? scan(CONCRETE, at / 1.9, gx / 1.9, gy / 1.9) : vec3(.5);

    ${footpath ? `
    bool leafy = !square && (street.marks & ${marks.leafy}) != 0;
    vec2 flag = ${vec(size)};
    if (leafy) {
      flag.y = ${num(+(footpath[1] - footpath[0]).toFixed(2))};
      grid.y = out_ - ${num(footpath[0])};
    }` : ""}
    vec2 gap = ${large ? `laid(grid, ${footpath ? "flag" : vec(size)}, ${num(flags.shift ?? 0)})` : `herringbone(grid, ${num(flags.herringbone)})`};
    uint cut = dice(street.number + stone.y * 2 + (street.aside > 0. ? 1 : 0), stone.x);
    float one = float(cut & 255u) / 255., apart = clamp(${num(Math.min(...size))} / fine - .5, 0., 1.);
    vec3 colour = ${flags.other ? `mix(${vec(flags.tone)}, ${vec(flags.other)}, mix(.45, step(.55, fract(one * 7.)), apart))` : vec(flags.tone)};
    colour *= 1. + ${num(flags.swing)} * (one - .5) * apart;
    ${large ? `
    // every flag went down in its own year. new ones are pale, and old ones break.
    float age = float(cut >> 8 & 255u) / 255.;
    colour *= mix(vec3(1.), mix(vec3(1.05, 1., .92), vec3(.95, 1., 1.07), float(cut >> 16 & 255u) / 255.) * (.9 + .22 * smoothstep(.8, .84, age)), apart);
    colour *= 1. - .6 * smoothstep(.3, .85, wear.r) * smoothstep(.25, .6, wear.b) * apart * step(age, ${num(flags.broken ?? 0)});
    // dirt stays along the joints.
    colour *= 1. - .2 * near * (1. - smoothstep(.0, .09, min(gap.x, gap.y))) * wear.b;` : ""}
    colour *= .82 + .36 * years.b;
    // what people dropped, and what the rain left.
    colour *= 1. - .28 * smoothstep(.45, .95, wear.g);
    colour *= 1. - .55 * max(stripe(gap.x, .014, px.x), stripe(gap.y, .014, px.y));
    float rough = .84, metal = 0., plain = 0., bare = 0., level = 0.${tracks ? ", fresh = 0., crack = 0., pale = 0." : ""};
    vec2 lean = vec2(0.);
    ${pit ? pitLook(pit, footpath ? "!leafy && " : "") : ""}

    if (!square) {
      float laneWide = 1.;
      ${eachWork(city, false, walkWorks)}
      ${strip ? `
      // a strip of its own lies between the kerb and the flags.
      float band = cover(${num(kerb.wide + strip)} - out_, ${num(strip)}, px.y) * (1. - bare);
      colour = mix(colour, ${vec(kerb.tone)} * (.72 + .5 * years.b) * (1. - .28 * smoothstep(.45, .95, wear.g)) * (1. - .5 * joints(street.along, ${num(size[0])}, .014, px.x)), band);
      colour *= 1. - .5 * stripe(out_ - ${num(kerb.wide + strip)}, .014, px.y);` : ""}
    }
    ${footpath ? gardenLook(footpath, kerb.wide, vec(green)) : ""}
    ${gum || leaf ? `
    // gum that went flat and black, and leaves where the wind leaves them.
    if (near > 0.) {
      vec2 tile = floor(at / .11), spot = at - (tile + .5) * .11;
      uint what = dice(int(tile.x), int(tile.y));
      float kind = float(what & 255u) / 255.;
      spot -= (vec2(what >> 8 & 63u, what >> 14 & 63u) / 63. - .5) * .06;
      if (kind < ${num(gum)} * (.03 + .4 * years.g * years.g)) {
        float wide = .006 + .014 * float(what >> 20 & 15u) / 15.;
        colour = mix(colour, vec3(.066, .064, .061), .75 * near * (1. - bare) * cover(wide - length(spot), 2. * wide, fine));
      }${leaf ? ` else if (kind > .992 - .3 * (1. - smoothstep(.5, 1.7, length(fromTree))) - .07 * (1. - smoothstep(.2, .6, out_)) * step(.17, out_)) {
        // a leaf has two sharp ends, and is green or dry.
        float turn = float(what >> 20 & 63u) * .1;
        vec2 axis = vec2(cos(turn), sin(turn));
        spot = abs(vec2(dot(spot, axis), dot(spot, axis.yx * vec2(-1., 1.))));
        colour = mix(colour, mix(${vec(leaf)}, vec3(.085, .068, .034), float(what >> 26) / 63.), near * cover(.017 - 9. * spot.x * spot.x - spot.y, .03, fine));
      }` : ""}
    }` : ""}
    if (!square) {
      // the kerb, with its joints and the dirt at its foot.
      float edge = cover(${num(kerb.wide)} - out_, 1., px.y);
      if (edge > 0.) {
        vec3 rim = ${kerb.turns ? `mix(${vec(kerb.turns)}, ${vec(kerb.tone)}, stripes(street.along + 90., ${num(block * 2)}, ${num(block)}, px.x))` : vec(kerb.tone)};
        ${paint.length ? `
        // its paint says who may stop here.
        uint zone = dice(street.number * 2 + (street.aside > 0. ? 1 : 0), int(floor(street.along / 6.7)));
        float who = float(zone & 255u) / 255.;
        ${paint.map(({ share, tone }, i) => `${i ? "else " : ""}if (who < ${num(+paint.slice(0, i + 1).reduce((sum, { share }) => sum + share, 0).toFixed(2))}) rim = mix(rim, ${vec(tone)}, 1. - smoothstep(.45, .75, wear.g + .3 * wear.r));`).join("\n        ")}` : ""}
        rim *= (.78 + .44 * years.b) * (1. - .4 * smoothstep(.45, .9, wear.g)) * (1. - .5 * joints(street.along, ${num(block)}, .016, px.x));
        rim *= .55 + .45 * smoothstep(-.02, .1, world.y);
        colour = mix(colour, rim, edge);
        colour *= 1. - .4 * stripe(out_ - ${num(kerb.wide)}, .016, px.y);
        metal *= 1. - edge;
      }
      // where people cross, the kerb goes down to the road between two flares.
      bool ahead;
      float past = pastLine(street, ahead);
      if ((street.marks & (ahead ? ${marks.crossingAhead} : ${marks.crossingBehind})) != 0) {
        float rise = 1.4 - out_, flare = abs(past) - 1.25;
        float ramp = cover(rise, 1.4, px.y) * cover(.62 * rise - flare, 2.5, fine);
        if (ramp > 0.) {
          float slope = smoothstep(-fine, fine, flare);
          vec3 poured = ${vec(kerb.tone)} * (.8 + .4 * years.b) * (1. - .25 * smoothstep(.45, .95, wear.g));
          poured *= 1. - .45 * max(stripe(flare, .016, fine), max(stripe(rise, .02, px.y), stripe(.62 * rise - flare, .02, fine)));
          colour = mix(colour, poured, ramp);
          metal *= 1. - ramp;
          level = ramp;
          lean = (down * mix(.13, .05, slope) + street.way * sign(ahead ? -past : past) * .17 * slope) * ramp;
          ${tactile ? `
          // a plate with studs says where to cross.
          float plate = cover(1.2 - abs(past), 2.4, px.x) * cover(min(out_ - .2, .8 - out_), .6, px.y);
          float stud = 1. - smoothstep(.2, .3, length(fract(vec2(street.along, out_) / .06) - .5));
          colour = mix(colour, ${vec(tactile)} * (.8 + .3 * wear.b) * mix(1., .8 + .7 * stud, near), plate);` : ""}
        }
      }
    }
    ${tracks ? trackLook(tracks, "track.apart == 1") : ""}
    float flakes = grain.b * grain.b * 4.;
    colour *= mix(1., flakes, .55 * near * (1. - plain));
    Look look = Look(colour, rough, metal, (grain.rg * 2. - 1.) * .7 * near * (1. - plain) + lean * vec2(1., -1.), level);
    if (wetness > 0.) look = soaked(look, .42 * (1. - metal), smoothstep(.2, .34, pooled(9., 0., years.b)));
    return look;
  }
  Look walkAt(vec3 world) { return walkOn(streetAt(world.xz, 0), world); }
`;
}

// a mirror on a car shows the lines, the crossings and the edge of the road, and nothing
// finer. the numbers are those of the road itself.
export function mirrorLook(city) {
  const { old, dash, quiet, bars, yellow, yellowEdge, flags, kerb } = city;
  return `
  ${lineCode}
  ${laneCode}
  vec3 streetTone(vec2 at, int deck) {
    Street street = streetAt(at, deck);
    vec2 px = pixelOn(street.way, dFdx(at), dFdy(at));
    if (street.wide <= 1.) return ${vec(old)};
    bool highway = (street.marks & 8) != 0, both = (street.marks & 1) == 0;
    float laneWide = 2. * street.wide / float(street.lanes);
    if (highway) laneWide = min(3.6, (2. * street.wide - .45) / float(street.lanes));
    float paved = .5 * laneWide * float(street.lanes), away = abs(street.aside);
    float open = cover(min(street.along - street.lines.x, street.lines.y - street.along), 1e3, px.x);
    float line = 0., middle = 0.;
    if (highway || street.wide > ${num(quiet / 2)}) {
      if (both) middle = ${centreLine(city)};
      ${yellowEdge ? "middle = max(middle, stripe(street.kerb - .4, .12, px.y));" : ""}
      float edge = away + (street.lanes % 2 == 0 ? 0. : .5 * laneWide), off = abs(fract(edge / laneWide + .5) - .5) * laneWide;
      if (away < paved - .6 && !(both && away < laneWide * .5))
        line = stripe(off, .12, px.y) * stripes(street.along - street.lines.x, ${num(dash[1])}, ${num(dash[0])}, px.x);
    }
    bool ahead;
    float past = pastLine(street, ahead), walk = 0.;
    if (abs(past) < 3.1 + px.x && (street.marks & (ahead ? ${marks.crossingAhead} : ${marks.crossingBehind})) != 0)
      walk = cover(1.85 - abs(past), 3.7, px.x) * stripes(street.aside + 60.25, ${num(bars[1])}, ${num(bars[0])}, px.y);
    vec3 tone = mix(${vec(old)}, vec3(.5, .49, .46), max(line * open, walk) * .7);
    tone = mix(tone, .8 * ${vec(yellow)}, middle * open * .7);
    return mix(${vec(flags.tone ?? kerb.tone)}, tone, cover(street.kerb, 1e3, px.y));
  }
`;
}
