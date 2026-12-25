// the paint, the metal, the glass and the rubber of an aircraft: one shader for all of it.
//
// one table says how each finish looks, and one picture holds the livery. the seams, the
// dents between the rivets and the dirt come out of arithmetic, so they stay sharp beside
// a window seat and cost no memory. you read them from the way the skin shines.
import * as T from "./three.js";
import { light } from "./air.js";

export const jointCount = 60;

// the colour under the livery, how metallic, how rough, and the size of one sheet of metal
// in metres. the livery has a region for some of them.
export const finishes = {
  body: { rough: 0.15, plate: [1.52, 0.94] },
  wing: { rough: 0.27, plate: [0.72, 0.61] },
  tail: { rough: 0.24, plate: [0.72, 0.53] },
  fin: { rough: 0.13, plate: [0.84, 1.1] },
  pod: { rough: 0.15, plate: [1.24, 0.9] },
  tip: { rough: 0.2 },
  fence: { rough: 0.2 },
  blade: { rough: 0.44 },
  white: { colour: 0xf4f5f3, rough: 0.18, plate: [1.4, 0.8] },
  trim: { colour: 0x0b1d45, rough: 0.2 },
  metal: { colour: 0xcdd3d8, metal: 1, rough: 0.22 },
  steel: { colour: 0x8f989c, metal: 0.55, rough: 0.42 },
  strut: { colour: 0xb4bcbf, rough: 0.34 },
  // a wheel has holes in its rim instead of sheets.
  rim: { colour: 0xd6d9da, metal: 0.3, rough: 0.42, plate: [-10, 0] },
  gloss: { colour: 0x16181b, rough: 0.2 },
  rubber: { colour: 0x17191b, rough: 0.62 },
  soot: { colour: 0x14110f, rough: 0.85 },
};
const names = Object.keys(finishes);

export const vertexPose = `
  attribute vec4 trait;
  uniform vec4 joints[${3 * jointCount}];
  uniform vec4 bend;
  uniform float bladePitch, solidBlades;
  void posed(out vec3 place, out vec3 face) {
    vec3 p = position, n = normal.xyz;
    if (trait.z > 0.) {
      // a blade turns about its own length, then takes its place around the hub.
      p *= solidBlades;
      float c = cos(bladePitch), s = sin(bladePitch);
      p.xz = mat2(c, -s, s, c) * p.xz;
      n.xz = mat2(c, -s, s, c) * n.xz;
      float around = (trait.z - 1.) * 1.0471976;
      c = cos(around); s = sin(around);
      p.xy = mat2(c, s, -s, c) * p.xy;
      n.xy = mat2(c, s, -s, c) * n.xy;
    }
    int j = int(trait.x) * 3;
    vec4 at = vec4(p, 1.);
    place = vec3(dot(joints[j], at), dot(joints[j + 1], at), dot(joints[j + 2], at));
    face = vec3(dot(joints[j].xyz, n), dot(joints[j + 1].xyz, n), dot(joints[j + 2].xyz, n));
    // the load bends the wings upwards, ever more towards the tips.
    float reach = max(0., abs(place.x) - bend.x) * bend.y;
    if (reach > 0. && place.z < bend.w) {
      place.y += bend.z * reach * reach;
      face = normalize(face - vec3(sign(place.x) * 2. * bend.z * bend.y * reach * face.y, 0., 0.));
    }
  }`;

// the aircraft seen from the sun: how near the skin lies, and whether there is any.
export const shadeRead = `
  uniform sampler2D shade;
  uniform mat3 shadeFrame;
  uniform vec3 shadeCentre;
  float ownShade(vec3 place, vec3 face) {
    vec3 q = shadeFrame * (place + face * .055 - shadeCentre);
    vec2 at = (q.xy * .5 + .5) * vec2(textureSize(shade, 0)), part = fract(at);
    // a passenger sits close to these shadows. three by three soft weights round their steps.
    vec2 before = .5 * (1. - part) * (1. - part), after = .5 * part * part, middle = 1. - before - after;
    ivec2 cell = ivec2(at);
    float open = 0.;
    for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
      float share = (x < 0 ? before.x : x > 0 ? after.x : middle.x) * (y < 0 ? before.y : y > 0 ? after.y : middle.y);
      open += share * step(texelFetch(shade, cell + ivec2(x, y), 0).r, q.z + 2.002);
    }
    return open;
  }`;

const blank = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;

// the front edges wear a boot of black rubber or a strip of bare metal, this many metres wide.
export function skinUniforms(livery, spec, jet) {
  const table = new Float32Array(names.length * 8);
  for (const [i, name] of names.entries()) {
    const { colour = 0xffffff, metal = 0, rough, plate = [0, 0] } = finishes[name];
    table.set([...new T.Color(colour).toArray(), metal, rough, ...plate, spec.edges[name] ?? 0], i * 8);
  }
  return {
    ...light,
    livery: { value: livery },
    finishes: { value: table },
    edge: { value: new Float32Array(jet ? [0.62, 0.65, 0.68, 1, 0.24] : [0.013, 0.014, 0.016, 0, 0.33]) },
    joints: { value: new Float32Array(12 * jointCount) },
    bend: { value: new Float32Array([1, 0.1, 0, 1e3]) },
    bladePitch: { value: 1.45 },
    solidBlades: { value: 1 },
    openness: { value: blank },
    shade: { value: blank },
    shadeFrame: { value: new Float32Array(9) },
    shadeCentre: { value: new T.Vector3() },
    below: { value: new T.Color(1, 1, 1) },
    lamps: { value: new Float32Array(16) },
    lampColour: { value: new Float32Array(12) },
    glow: { value: new Float32Array(15) },
  };
}

// the same skin for the shadow map of the streets.
export const depthMaterial = (uniforms) => new T.ShaderMaterial({
  uniforms,
  side: T.DoubleSide,
  vertexShader: `${vertexPose}
    void main() {
      vec3 place, face;
      posed(place, face);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.);
    }`,
  fragmentShader: "void main() { gl_FragColor = vec4(1.); }",
});

export function skinMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      #include <common>
      ${vertexPose}
      attribute vec2 sheet, coat;
      uniform vec4 finishes[${2 * names.length}];
      uniform vec3 glow[5];
      uniform sampler2D openness;
      varying vec3 world, place, face, turned;
      varying vec4 spot;
      varying vec2 open;
      flat varying vec4 colour, make;
      flat varying vec3 own;
      void main() {
        posed(place, face);
        int row = int(trait.y) * 2;
        colour = finishes[row];
        make = finishes[row + 1];
        own = trait.w > 0. ? glow[int(trait.w)] : vec3(0.);
        spot = vec4(coat, sheet);
        int wide = textureSize(openness, 0).x;
        vec4 seen = texelFetch(openness, ivec2(gl_VertexID % wide, gl_VertexID / wide), 0);
        open = seen.xy / max(seen.zw, .001);
        turned = mat3(modelMatrix) * face;
        world = (modelMatrix * vec4(place, 1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 1.);
      }`,
    fragmentShader: `
      #include <common>
      #include <light>
      ${shadeRead}
      uniform sampler2D livery;
      uniform float edge[5];
      uniform vec3 below;
      uniform vec4 lamps[4];
      uniform vec3 lampColour[4];
      varying vec3 world, place, face, turned;
      varying vec4 spot;
      varying vec2 open;
      flat varying vec4 colour, make;
      flat varying vec3 own;

      float speck(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float cloudy(vec2 p) {
        vec2 low = floor(p), part = p - low;
        part *= part * (3. - 2. * part);
        return mix(mix(speck(low), speck(low + vec2(1., 0.)), part.x),
          mix(speck(low + vec2(0., 1.)), speck(low + vec2(1., 1.)), part.x), part.y);
      }

      void main() {
        vec3 up = normalize(turned) * (gl_FrontFacing ? 1. : -1.), eye = normalize(cameraPosition - world);
        vec4 paint = texture2D(livery, spot.xy);
        vec3 skin = paint.rgb * colour.rgb * .68;
        float metal = colour.a, rough = make.x, glass = 1. - smoothstep(.6, .95, paint.a);

        // every sheet lies a hair out of true between its rivets and shines a little
        // differently. from far away they are one surface.
        vec2 at = spot.zw;
        vec3 dx = dFdx(world), dy = dFdy(world);
        float pixel = max(length(dx), length(dy));
        if (make.y < 0.) {
          // holes in the rim show whether the wheel turns.
          vec2 way = vec2((fract(at.y * -make.y) - .5) / -make.y * 6.2831853 * at.x, at.x - .64);
          float hole = 1. - smoothstep(.1, .12 + pixel * 3., length(way));
          skin *= 1. - .93 * hole;
          metal *= 1. - hole;
        } else if (make.y > 0. && glass < .5) {
          vec2 plate = at / make.yz;
          // the sheets of a tube stand like bricks.
          if (make.y > 1.) plate.x += .5 * mod(floor(plate.y), 2.);
          vec2 id = floor(plate), part = plate - id;
          float near = 1. - smoothstep(.02, .22, pixel);
          vec2 tilt = (sin(part * 6.2831853) * .5 + vec2(speck(id), speck(id + 7.3)) - .5) * .011 * near;
          vec2 sx = dFdx(at), sy = dFdy(at);
          vec3 along = dx * sy.y - dy * sx.y, across = dy * sx.x - dx * sy.x;
          float size = inversesqrt(max(max(dot(along, along), dot(across, across)), 1e-20));
          up = normalize(up + (along * tilt.x + across * tilt.y) * size);
          vec2 gap = min(part, 1. - part) * make.yz;
          float width = max(.0022, pixel * .7);
          float seam = (1. - smoothstep(0., width, min(gap.x, gap.y))) * .0022 / width;
          // dirt sits in the sealant along a seam, and no two sheets have aged the same.
          float broad = .03 + pixel * .5, age = (1. - smoothstep(0., broad, min(gap.x, gap.y))) * .03 / broad;
          age = .24 * age * (.4 + speck(id + 5.9)) + .05 * speck(id + 1.7);
          // two rows of rivets run beside every seam.
          float rivet = 0.;
          if (pixel < .006) {
            vec2 row = abs(gap - .016), bead = abs(fract(at / .026) - .5) * .026;
            float dots = min(length(vec2(row.x, bead.y)), length(vec2(row.y, bead.x)));
            rivet = 1. - smoothstep(.0022, .0022 + pixel, dots);
          }
          // dirt runs back along the air, most of it under the belly.
          float streak = cloudy(vec2(at.x * .55, at.y * 7.)) * cloudy(vec2(at.x * 2.1, at.y * 23.) + 5.);
          float under = 1. - smoothstep(-.9, .35, face.y);
          float dirt = streak * (.1 + .5 * under);
          skin *= (1. - .5 * seam - .12 * rivet - age) * mix(vec3(1.), vec3(.68, .63, .56), dirt);
          rough = clamp(rough + (speck(id + 3.1) - .5) * .09 * near + dirt * .3 + seam * .3, .08, 1.);
        }
        if (make.w > 0.) {
          float front = 1. - smoothstep(make.w - pixel * .6 - .002, make.w + pixel * .6 + .002, at.y);
          skin = mix(skin, vec3(edge[0], edge[1], edge[2]), front);
          metal = mix(metal, edge[3], front);
          rough = mix(rough, edge[4], front);
        }
        if (glass > 0.) {
          skin = mix(skin, skin * .35, glass);
          rough = mix(rough, .06, glass);
        }
        rough *= 1. - .35 * wetness;

        float sky = open.x, ground = open.y;
        // what lies below lights the belly: a pale runway close by, dark land from high up.
        vec3 around = ambient(up, world) * mix(ground, sky, .5 + .5 * up.y) * mix(below, vec3(1.), smoothstep(-.6, .5, up.y));
        float facing = dot(up, sun);
        float lit = facing > 0. && sunlight.r > 0. ? sunReach(world) * ownShade(place, face) : 0.;
        vec3 matte = skin * (1. - metal) * (around + sunlight * max(0., facing) * lit);

        // the sky and the ground in the polish of the paint.
        float level = clamp(dot(up, eye), .001, 1.);
        vec3 base = mix(vec3(.045), skin, metal);
        vec3 fresnel = base + (max(vec3(1. - rough), base) - base) * pow(1. - level, 5.);
        vec3 ray = reflect(-eye, up);
        float clear = mix(ground, sky, smoothstep(-.4, .4, ray.y));
        vec3 shine = mirrored(world, ray, rough) * fresnel * clear * clear;
        if (lit > 0.) {
          // widen the glint where the skin curves inside one pixel, so it does not sparkle.
          vec3 bent = fwidth(up);
          float alpha = rough * rough, wide = alpha * alpha + min(.1, dot(bent, bent) * .3);
          vec3 middle = normalize(eye + sun);
          float peak = max(0., dot(up, middle)), slope = peak * peak * (wide - 1.) + 1.;
          float shadow = .25 / mix(level * facing + .01, 1., alpha * .5 + .1);
          shine += sunlight * lit * facing * min(wide / (slope * slope) * shadow, 60.)
            * (base + (1. - base) * pow(1. - clamp(dot(middle, sun), 0., 1.), 5.));
        }

        // a lens that burns, and the lamps of the aircraft on its own skin.
        matte += own;
        for (int i = 0; i < 4; i++) {
          if (lamps[i].w <= 0.) continue;
          vec3 way = lamps[i].xyz - place;
          float far = dot(way, way) + .02;
          matte += skin * lampColour[i] * lamps[i].w * max(0., dot(normalize(face), way)) / (far * sqrt(far));
        }
        // the cabin behind its windows.
        if (glass > 0.) matte += glass * lamplight * vec3(1., .72, .42) * (.5 + .4 * speck(floor(at.xx / .54)));

        // picture.js knows by an alpha of two that this skin has its own shade already.
        gl_FragColor = vec4(air(matte + shine, world), 2.);
      }`,
  });
}
