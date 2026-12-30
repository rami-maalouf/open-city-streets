// what stands tall at the kerb of a street, as each city has it: the lamps and the traffic lights.
//
// x runs from the road to the houses, so an arm over the road has it below zero. y is the height, and z runs along
// the kerb. a traffic light faces +z, where its drivers come from.
import * as T from "./three.js";

const zinc = 0x9ba3a7, silver = 0xa9aeae, iron = 0x191b1d, white = 0xe9ebe8, yellow = 0xf3a90c, gold = 0xc0912f, glass = 0xf9f5de;
const up = new T.Vector3(0, 1, 0);
// metres between the lamps of a traffic light. deck/traffic.js lights them.
export const lensGap = 0.43;
// a flat cone is a round plate that looks up.
const disc = (r, sides) => new T.CylinderGeometry(0, r, 1e-4, sides, 1, true);

// give all corners of a shape one colour. what has colours at its corners shares the shader of the poles.
export function tint(shape, colour) {
  const rgb = new T.Color(colour), colours = new Float32Array(shape.attributes.position.count * 3);
  for (let i = 0; i < colours.length; i += 3) rgb.toArray(colours, i);
  return shape.setAttribute("color", new T.Float32BufferAttribute(colours, 3));
}

// a workshop takes down the shapes of one pole, what the road and a car can touch once it has fallen, and its lamps.
// its weight is at this height, and so far out from the pole.
function workshop(height, out = 0) {
  const shapes = [], contacts = [], rods = [], lenses = [], bulbs = [];
  let panel;
  const add = (shape, colour) => shapes.push(tint(shape, colour));
  // the places of contact count from the centre of the weight.
  const touch = (x, y, radius, z = 0) => contacts.push({ local: new T.Vector3(x - out, y - height, z), radius });
  const rod = (x, y, z, u, v, radius) =>
    rods.push({ start: new T.Vector3(x - out, y - height, z), delta: new T.Vector3(u - x, v - y, 0), radius });

  const kit = {
    // a round member through these places: x, y and the radius there. it is only there to see.
    trim(places, colour, sides = 8) {
      const cap = ([x, y, r], down) => r > 0.06 &&
        add(disc(r, sides).rotateX(down ? Math.PI : 0).translate(x, y, 0), colour);
      cap(places[0], true);
      places.slice(1).forEach(([x, y, r], i) => {
        const [u, v, s] = places[i], way = new T.Vector3(x - u, y - v, 0), long = way.length();
        const shape = new T.CylinderGeometry(r, s, long, sides, 1, true);
        add(shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, way.normalize())).translate((x + u) / 2, (y + v) / 2, 0), colour);
      });
      cap(places.at(-1));
    },
    post(places, colour, sides) {
      kit.trim(places, colour, sides);
      const [, high, top] = places.at(-1), [, , thick] = places.at(-2);
      rod(0, 0, 0, 0, high, thick);
      touch(0, places[0][2], places[0][2]);
      for (const t of [0.25, 0.5, 0.75]) touch(0, t * high, thick + (top - thick) * t);
      touch(0, high - 0.02, top);
    },
    arm(places, colour, sides = 6) {
      kit.trim(places, colour, sides);
      const [x, y, thick] = places[0], [u, v] = places.at(-1);
      rod(x, y, 0, u, v, thick);
      for (const t of [1 / 3, 2 / 3, 1]) touch(x + (u - x) * t, y + (v - y) * t, thick);
    },
    box: (wide, high, deep, x, y, z, colour) => add(new T.BoxGeometry(wide, high, deep).translate(x, y, z), colour),
    ball: (r, x, y, colour) => add(new T.SphereGeometry(r, 10, 7).translate(x, y, 0), colour),
    // the bars around the glass of a lantern, from one radius to another.
    cage(x, [low, r], [high, s], count, colour) {
      for (let i = 0; i < count; i++) {
        const turn = (i / count) * 2 * Math.PI, from = new T.Vector3(Math.sin(turn) * r, low, Math.cos(turn) * r), to = new T.Vector3(Math.sin(turn) * s, high, Math.cos(turn) * s);
        const way = to.clone().sub(from), shape = new T.CylinderGeometry(0.018, 0.018, way.length(), 4, 1, true);
        add(shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, way.normalize())).translate(x + (from.x + to.x) / 2, (low + high) / 2, (from.z + to.z) / 2), colour);
      }
    },
    // a lamp shines at night. warm ones are old, the others go by their block. the glass reaches so far around it.
    bulb(x, y, warm = true, room = 0.25) {
      bulbs.push({ x, y, warm });
      if (room) touch(x, y, room);
    },
    // the flat head of a lamp at the end of its arm, thinner at its tip, with the glass on its lower side.
    cobra(x, y, colour, { long = 1.15, wide = 0.42, high = 0.18, warm = false } = {}) {
      const shape = new T.BoxGeometry(long, high, wide), { array } = shape.attributes.position, tip = Math.sign(x);
      for (let i = 0; i < array.length; i += 3) if (array[i] * tip > 0) {
        if (array[i + 1] > 0) array[i + 1] *= 0.3;
        array[i + 2] *= 0.74;
      }
      shape.computeVertexNormals();
      add(shape.translate(x, y, 0), colour);
      add(new T.PlaneGeometry(0.76 * long, 0.66 * wide).rotateX(Math.PI / 2).translate(x, y - high / 2 - 0.004, 0), glass);
      for (const k of [-0.38, 0.38]) touch(x + k * long, y, 0.5 * wide);
      kit.bulb(x, y - high / 2 - 0.06, warm, 0);
    },
    // three lamps in their housing, with a plate behind it and a rim around that. flat lies on its side, red to the
    // left of the driver.
    head(x, y, { flat = false, body = iron, visor = iron, board, rim } = {}) {
      const plate = (wide, high, deep, z, colour) => kit.box(flat ? high : wide, flat ? wide : high, deep, x, y, z, colour);
      if (rim) plate(0.74, 1.66, 0.02, 0.15, rim);
      if (board) plate(0.66, 1.58, 0.02, 0.165, board);
      plate(0.42, 1.32, 0.2, 0.2, body);
      const [right, high] = flat ? [-lensGap, 0] : [0, lensGap];
      for (const k of [-1, 0, 1]) {
        const at = [x + k * right, y + k * high];
        add(disc(0.155, 10).rotateX(Math.PI / 2).translate(...at, 0.305), 0x15181c);
        // the visor is a pipe that is open below, seen from both sides.
        const pipe = () => new T.CylinderGeometry(0.175, 0.175, 0.2, 7, 1, true, 0.3 * Math.PI, 1.4 * Math.PI).rotateX(Math.PI / 2).translate(...at, 0.4);
        const inside = pipe(), { index, attributes: { normal } } = inside;
        index.array.reverse();
        for (let i = 0; i < normal.array.length; i++) normal.array[i] *= -1;
        add(pipe(), visor);
        add(inside, iron);
      }
      lenses.push({ at: new T.Vector3(x - right, y - high, 0.32), flat });
      const [u, v] = flat ? [0.55, 0] : [0, 0.55];
      for (const k of [-1, 1]) touch(x + k * u, y + k * v, 0.35, 0.31);
      rod(x - u, y - v, 0.31, x + u, y + v, 0.35);
    },
    // the plate with the name of the street, see streetSigns in deck/props.js.
    name({ x, y, z, wide, high }) {
      for (const k of [-1, 1]) touch(x + k * wide / 2, y, high / 2, z);
      rod(x - wide / 2, y, z, x + wide / 2, y, high / 2);
    },
    // a cloth with a picture on both sides.
    banner(wide, high, x, y) {
      const front = new T.PlaneGeometry(wide, high).translate(x, y, 0.001);
      panel = tint(T.mergeGeometries([front, new T.PlaneGeometry(wide, high).rotateY(Math.PI).translate(x, y, -0.001)]), 0xffffff);
    },
  };
  const finish = () => ({
    metal: T.mergeGeometries(shapes), panel, lenses, bulbs, contacts, rods, centre: height,
    radius: Math.max(...contacts.map(({ local, radius }) => local.length() + radius)),
    balance: new T.Vector3(out, height, 0),
  });
  return { kit, finish };
}

// the foot of an old post of cast iron: a wide base, a ring and the shaft above it, up to this height.
const cast = (wide, thin, high) => [
  [0, 0, wide], [0, 0.14, wide], [0, 0.2, 0.74 * wide], [0, 0.9, 0.62 * wide], [0, 0.98, 0.84 * wide], [0, 1.08, 0.84 * wide], [0, 1.18, thin * 1.2], [0, high, thin],
];
const plain = (thick, thin, high) => [[0, 0, thick + 0.03], [0, 0.32, thick + 0.025], [0, 0.38, thick], [0, high, thin]];

const amber = { body: yellow, board: iron }, dark = { body: iron, board: 0x23272a }, framed = { body: iron, board: iron, rim: white };
// it holds the wire over a track beside the street.
const mast = (colour) => [[4.4, -0.6], (k) => {
  k.post(plain(0.13, 0.1, 7.7), colour);
  k.arm([[0, 6.35, 0.045], [-2.55, 6.35, 0.035]], colour);
  k.trim([[0, 7.5, 0.018], [-2.2, 6.4, 0.018]], colour, 5);
  k.trim([[-2.35, 6.35, 0.03], [-2.35, 5.64, 0.03]], iron, 5);
}];
// it carries a flag, see deck/flags.js.
const flagpole = [[3.6], (k) => {
  k.post([[0, 0, 0.16], [0, 0.1, 0.16], [0, 0.14, 0.075], [0, 9.2, 0.04]], white);
  k.ball(0.1, 0, 9.28, gold);
}];
const twice = (first, x, y, look) => [first[0], (k) => { first[1](k); k.head(x, y, look); }];
// each design has the place of its weight and what the workshop has to do. the first one of a kind is the ordinary one.
const designs = {
  toronto: () => {
    const sign = { x: 0, y: 5.92, z: 0.2, wide: 2.76, high: 0.6 };
    const lamp = (k) => {
      k.post(plain(0.12, 0.07, 9.4), zinc);
      k.arm([[0, 9.1, 0.06], [-0.7, 9.46, 0.055], [-1.7, 9.66, 0.05], [-2.9, 9.74, 0.045]], zinc);
      k.cobra(-3.36, 9.71, zinc);
    };
    const signal = [[5.05, -2.15], (k) => {
      k.post(plain(0.145, 0.08, 7.45), zinc);
      k.arm([[0, 7.18, 0.11], [-7.3, 7.1, 0.065]], zinc);
      k.name(sign);
      k.head(-6.6, 6.25, amber);
    }];
    const bark = 0x6d6152, glazed = 0x55483f;
    const wood = (k) => {
      k.post([[0, 0, 0.17], [0, 11, 0.115]], bark, 9);
      k.box(2.4, 0.12, 0.1, 0, 10.42, 0.13, 0x7b6f5f);
      for (const x of [-1.05, 1.05]) k.trim([[x, 10.48, 0.05], [x, 10.64, 0.03]], glazed, 6);
      k.trim([[0, 11, 0.05], [0, 11.22, 0.03]], glazed, 6);
      k.arm([[0, 8.1, 0.04], [-1.2, 8.75, 0.035], [-2.3, 8.86, 0.03]], zinc);
      k.cobra(-2.7, 8.84, zinc, { long: 0.9, wide: 0.34 });
    };
    return {
      sign,
      lamp: {
        plain: [[4.9, -0.58], lamp],
        // the lamps of bremner boulevard carry the colours of the city.
        banner: [[4.9, -0.58], (k) => {
          lamp(k);
          k.trim([[0, 0, 0.205], [0, 0.48, 0.205]], 0x252b31, 10);
          for (const y of [4.55, 6.55]) k.trim([[0, y, 0.036], [0.96, y, 0.036]], 0x252b31);
          k.banner(0.78, 1.98, 0.52, 5.55);
        }],
        // the streets of houses, see scene/overhead.py. some of the poles carry a transformer.
        wood: [[5.3, -0.3], wood],
        can: [[5.6, -0.2], (k) => {
          wood(k);
          k.trim([[0.44, 9.06, 0.24], [0.44, 9.9, 0.24], [0.44, 9.96, 0.16]], 0x8f979b, 10);
          for (const y of [9.3, 9.75]) k.box(0.3, 0.06, 0.09, 0.22, y, 0, iron);
        }],
        mast: mast(zinc),
        flag: flagpole,
      },
      signal: { plain: signal, wide: twice(signal, 0, 4.6, amber) },
    };
  },
  midtown: () => {
    const sign = { x: -1.5, y: 5.76, z: 0.09, wide: 2.3, high: 0.5 }, lit = { body: yellow, visor: yellow };
    const signal = [[3.9, -1.5], (k) => {
      k.post([[0, 0, 0.21], [0, 0.55, 0.2], [0, 0.62, 0.125], [0, 6.9, 0.08]], silver);
      // rods hold the thin arm.
      k.arm([[0, 5.95, 0.06], [-2.8, 6.35, 0.05], [-5.7, 6.46, 0.045]], silver);
      k.trim([[0, 6.84, 0.018], [-3.7, 6.41, 0.018]], silver, 4);
      k.trim([[0, 6.84, 0.018], [-2.0, 6.24, 0.018]], silver, 4);
      // the boxes that tell people when to walk.
      for (const x of [-0.36, 0.36]) {
        k.box(0.44, 0.46, 0.22, x, 2.75, 0, yellow);
        k.box(0.36, 0.38, 0.02, x, 2.75, 0.112, 0x101214);
      }
      k.name(sign);
      k.head(-5.6, 5.68, lit);
    }];
    return {
      sign,
      lamp: {
        plain: [[4.9, -0.6], (k) => {
          k.post([[0, 0, 0.21], [0, 0.55, 0.2], [0, 0.62, 0.12], [0, 9.1, 0.07]], silver);
          k.arm([[0, 8.9, 0.055], [-0.5, 9.45, 0.05], [-1.5, 9.8, 0.045], [-2.9, 9.95, 0.04]], silver);
          k.trim([[0, 8, 0.03], [-1.5, 9.78, 0.03]], silver, 5);
          k.cobra(-3.3, 9.93, silver);
        }],
        // the bishop's crook, with its scroll and a bell of glass.
        crook: [[3.1, -0.2], (k) => {
          k.post(cast(0.24, 0.07, 5.05), iron);
          k.trim([[0, 4.86, 0.12], [0, 5.02, 0.12]], iron);
          k.arm([[0, 5, 0.055], [0, 5.55, 0.05], [-0.07, 5.85, 0.048], [-0.26, 6.07, 0.046], [-0.52, 6.15, 0.044], [-0.78, 6.07, 0.042], [-0.97, 5.85, 0.04], [-1.04, 5.58, 0.038]], iron);
          k.trim([[0, 5.16, 0.028], [-0.12, 5.45, 0.028], [-0.3, 5.56, 0.026], [-0.43, 5.43, 0.024], [-0.35, 5.27, 0.022]], iron, 5);
          k.trim([[-1.04, 5.6, 0.05], [-1.04, 5.5, 0.1], [-1.04, 5.3, 0.29]], iron, 10);
          k.trim([[-1.04, 5.29, 0.23], [-1.04, 5.08, 0.22], [-1.04, 4.88, 0.07]], glass, 10);
          k.bulb(-1.04, 5.06);
        }],
        // it leads steam away over the heads of the people, see deck/steam.js.
        stack: [[1.4], (k) => {
          const orange = 0xdd4f14;
          k.post([[0, 0, 0.42], [0, 0.08, 0.42], [0, 0.5, 0.21], [0, 3.5, 0.2]], orange, 14);
          for (const y of [0.72, 1.42, 2.12, 2.82]) k.trim([[0, y, 0.214], [0, y + 0.35, 0.212]], 0xeceae2, 14);
          k.trim([[0, 3.47, 0.18], [0, 3.504, 0.18]], 0x121315, 14);
        }],
        flag: flagpole,
      },
      signal: { plain: signal, wide: twice(signal, -0.42, 3.95, lit) },
    };
  },
  sf: () => {
    const sign = { x: 0, y: 4.9, z: 0.1, wide: 2.3, high: 0.5 }, grey = 0x8f9896, navy = 0x1b2032, bronze = 0x7a5f33, jade = 0x1d4b3b, red = 0xa02a20;
    // the light of a small crossing stands low at its corner.
    const corner = (k) => {
      k.head(-0.34, 3.2, dark);
      k.box(0.4, 0.42, 0.2, 0.3, 2.65, 0, iron);
      k.name(sign);
    };
    return {
      sign,
      lamp: {
        plain: [[4.6, -0.5], (k) => {
          k.post(plain(0.11, 0.07, 8.3), grey);
          k.arm([[0, 8.2, 0.06], [-0.25, 8.75, 0.055], [-0.8, 9.1, 0.05], [-1.6, 9.25, 0.045], [-2.3, 9.25, 0.04]], grey);
          k.cobra(-2.7, 9.22, grey);
        }],
        // the lanterns of chinatown. two dragons climb each post.
        dragon: [[2.9], (k) => {
          k.post(cast(0.25, 0.075, 3.9), jade);
          k.trim([[0, 0.97, 0.215], [0, 1.09, 0.215]], gold, 10);
          for (const s of [-1, 1])
            k.trim([[0.1 * s, 2.7, 0.03], [0.27 * s, 3, 0.045], [0.14 * s, 3.3, 0.05], [0.31 * s, 3.62, 0.052], [0.47 * s, 3.95, 0.05], [0.44 * s, 4.24, 0.045], [0.6 * s, 4.38, 0.02]], gold, 5);
          k.trim([[0, 3.9, 0.1], [0, 4.02, 0.32], [0, 4.09, 0.34]], red, 6);
          k.trim([[0, 4.09, 0.25], [0, 4.76, 0.32]], 0xf6dfae, 6);
          k.cage(0, [4.09, 0.265], [4.76, 0.335], 6, red);
          k.trim([[0, 4.76, 0.56], [0, 4.82, 0.52], [0, 4.98, 0.3], [0, 5.2, 0.13]], jade, 6);
          k.trim([[0, 5.2, 0.24], [0, 5.32, 0.1], [0, 5.42, 0.07]], red, 6);
          k.trim([[0, 5.42, 0.06], [0, 5.72, 0.012]], gold, 6);
          k.bulb(0, 4.42);
        }],
        // the twin lamps around union square.
        golden: [[3.2], (k) => {
          k.post(cast(0.26, 0.085, 4.2), navy);
          k.trim([[0, 0.97, 0.225], [0, 1.09, 0.225]], gold, 10);
          k.arm([[-0.44, 4.25, 0.06], [0.44, 4.25, 0.06]], navy);
          k.trim([[0, 4.28, 0.05], [0, 4.52, 0.15], [0, 4.92, 0.015]], gold, 6);
          for (const x of [-0.44, 0.44]) {
            k.ball(0.07, x, 3.86, gold);
            k.trim([[x, 3.9, 0.05], [x, 4.1, 0.1], [x, 4.22, 0.07], [x, 4.84, 0.09], [x, 4.95, 0.16]], navy);
            k.trim([[x, 4.96, 0.15], [x, 5.2, 0.22], [x, 5.42, 0.17], [x, 5.56, 0.06]], glass, 10);
            k.trim([[x, 5.54, 0.07], [x, 5.74, 0.012]], navy);
            k.bulb(x, 5.24);
          }
        }],
        // the path of gold along market street.
        gold: [[4.4], (k) => {
          k.post(cast(0.27, 0.1, 6.9), bronze);
          k.arm([[-0.56, 7, 0.06], [0.56, 7, 0.06]], bronze);
          for (const [x, y] of [[-0.56, 7], [0.56, 7], [0, 7.5]]) {
            k.trim([[x, y - 0.2, 0.05], [x, y + 0.1, 0.09], [x, y + 0.2, 0.16]], bronze);
            k.trim([[x, y + 0.2, 0.15], [x, y + 0.5, 0.23], [x, y + 0.78, 0.15], [x, y + 0.9, 0.05]], 0xf3cf86, 10);
            k.bulb(x, y + 0.5);
          }
        }],
        // along the embarcadero.
        mast: mast(0x3b4a43),
        flag: flagpole,
      },
      signal: {
        plain: [[2.4], (k) => {
          k.post(plain(0.075, 0.055, 5.2), grey);
          corner(k);
        }],
        wide: [[4.6, -1.5], (k) => {
          // a second one hangs over the road from an arm.
          k.post(plain(0.13, 0.08, 7), grey);
          k.arm([[0, 6.35, 0.085], [-5.5, 6.72, 0.055]], grey);
          k.head(-5.1, 5.84, dark);
          corner(k);
        }],
      },
    };
  },
  calgary: () => {
    // the lights over the road lie on their side.
    const sign = { x: -1.95, y: 6.24, z: 0.16, wide: 2.4, high: 0.5 }, flat = { flat: true, body: yellow, board: yellow }, red = 0xb3202a;
    const signal = [[4.9, -2], (k) => {
      k.post(plain(0.15, 0.1, 6.6), zinc);
      k.arm([[0, 6.1, 0.1], [-6.7, 6.56, 0.06]], zinc);
      k.name(sign);
      k.head(-6.05, 6.5, flat);
    }];
    return {
      sign,
      lamp: {
        plain: [[5, -0.5], (k) => {
          k.post(plain(0.11, 0.075, 7.6), zinc);
          k.arm([[0, 7.5, 0.07], [-0.1, 8.4, 0.066], [-0.45, 9.1, 0.06], [-1.05, 9.55, 0.055], [-1.8, 9.72, 0.05], [-2.5, 9.72, 0.045]], zinc);
          k.cobra(-2.95, 9.69, zinc);
        }],
        globe: [[2.4], (k) => {
          k.post(cast(0.22, 0.062, 3.96), iron);
          k.trim([[0, 3.92, 0.08], [0, 4.04, 0.15]], iron);
          k.ball(0.25, 0, 4.25, glass);
          k.trim([[0, 4.46, 0.11], [0, 4.6, 0.02]], iron);
          k.bulb(0, 4.25);
        }],
        // the red posts of chinatown.
        red: [[3], (k) => {
          k.trim([[0, 0, 0.27], [0, 0.17, 0.24]], 0xa9a59c, 10);
          k.post([[0, 0.17, 0.15], [0, 0.6, 0.14], [0, 0.68, 0.085], [0, 4.9, 0.075]], red);
          k.trim([[0, 4.88, 0.1], [0, 5, 0.25]], red, 4);
          k.trim([[0, 5, 0.17], [0, 5.44, 0.25]], glass, 4);
          k.cage(0, [5, 0.18], [5.44, 0.262], 4, red);
          k.trim([[0, 5.44, 0.45], [0, 5.58, 0.21], [0, 5.8, 0.04]], red, 4);
          for (const x of [-0.42, 0.42]) {
            k.box(0.56, 1.3, 0.015, x, 3.9, 0, 0xa81f2a);
            k.box(0.4, 0.5, 0.018, x, 4.05, 0, 0xe8dcc0);
            for (const y of [3.24, 4.56]) k.trim([[0, y, 0.016], [1.7 * x, y, 0.016]], red, 4);
          }
          k.bulb(0, 5.22);
        }],
        mast: mast(zinc),
        flag: flagpole,
      },
      signal: { plain: signal, wide: twice(signal, 0, 3.7, { body: yellow, board: yellow }) },
    };
  },
  beirut: () => {
    const sign = { x: 0, y: 4.4, z: 0.13, wide: 2.1, high: 0.5 }, mast = 0x83888a, green = 0x1c2b28;
    const signal = [[4.4, -1.4], (k) => {
      k.post(plain(0.11, 0.075, 6.1), green);
      k.arm([[0, 5.7, 0.07], [-0.5, 6, 0.065], [-4.9, 6.15, 0.05]], green);
      k.name(sign);
      k.head(-4.6, 5.3, dark);
    }];
    return {
      sign,
      lamp: {
        plain: [[4.4, -0.35], (k) => {
          k.post([[0, 0, 0.13], [0, 8.2, 0.065]], mast);
          k.arm([[0, 8.1, 0.05], [-0.5, 8.45, 0.045], [-1.7, 8.7, 0.04]], mast);
          k.cobra(-2.1, 8.68, mast, { long: 0.9, wide: 0.34, warm: true });
        }],
        // the lanterns of the corniche.
        lantern: [[2.6, -0.2], (k) => {
          k.post([[0, 0, 0.18], [0, 0.95, 0.165], [0, 1.03, 0.11], [0, 1.72, 0.1], [0, 1.79, 0.14], [0, 1.88, 0.14], [0, 1.96, 0.08], [0, 5, 0.06]], iron);
          k.arm([[0, 4.6, 0.045], [-0.15, 4.9, 0.045], [-0.5, 5.05, 0.04], [-1.02, 5.07, 0.035]], iron);
          k.trim([[-0.95, 5.06, 0.03], [-0.95, 4.92, 0.05], [-0.95, 4.76, 0.28]], iron, 4);
          k.trim([[-0.95, 4.15, 0.13], [-0.95, 4.75, 0.23]], glass, 4);
          k.cage(-0.95, [4.15, 0.14], [4.76, 0.24], 4, iron);
          k.trim([[-0.95, 3.98, 0.02], [-0.95, 4.15, 0.15]], iron, 4);
          k.bulb(-0.95, 4.48);
        }],
        flag: flagpole,
      },
      signal: { plain: signal, wide: twice(signal, -0.36, 3.2, dark) },
    };
  },
  dubai: () => {
    const sign = { x: 0, y: 4.95, z: 0.14, wide: 2.4, high: 0.54 }, pearl = 0xd8d6cf, blade = { long: 1, wide: 0.34, high: 0.09 };
    const signal = [[4.6, -2], (k) => {
      k.post(plain(0.13, 0.09, 6.5), iron);
      k.arm([[0, 6.05, 0.085], [-6.3, 6.4, 0.055]], iron);
      k.name(sign);
      k.head(-5.9, 5.52, framed);
    }];
    return {
      sign,
      lamp: {
        plain: [[5.8, -0.3], (k) => {
          k.post(plain(0.13, 0.07, 11.2), 0xc4c8c7);
          k.arm([[0, 11.1, 0.05], [-2.3, 11.36, 0.04]], 0xc4c8c7);
          k.arm([[0, 11.1, 0.05], [1.2, 11.25, 0.04]], 0xc4c8c7);
          k.cobra(-2.72, 11.37, 0xc4c8c7, blade);
          k.cobra(1.6, 11.27, 0xc4c8c7, blade);
        }],
        // the slim lamps of the boulevard around the lake.
        boulevard: [[4.6, -0.5], (k) => {
          k.post([[0, 0, 0.16], [0, 0.5, 0.15], [0, 6.4, 0.085]], pearl);
          k.arm([[0, 6.4, 0.085], [-0.2, 7.3, 0.075], [-0.7, 8.1, 0.065], [-1.5, 8.65, 0.055], [-2.5, 8.86, 0.045]], pearl);
          k.cobra(-2.9, 8.85, pearl, { long: 1, wide: 0.26, high: 0.07 });
        }],
        flag: flagpole,
      },
      signal: { plain: signal, wide: twice(signal, 0, 3.55, framed) },
    };
  },
};

const cities = new Map();
// the poles of a city, by its key. look is the name of a design or its number in the files of the city.
export function polesOf(key) {
  if (cities.has(key)) return cities.get(key);
  const own = designs[key.replace("-drive", "")](), models = new Map();
  const names = (kind) => Object.keys(own[kind]);
  function number(kind, look = 0) {
    const i = typeof look === "string" ? names(kind).indexOf(look) : look;
    if (!names(kind)[i]) throw Error("no " + kind + " looks like " + look);
    return i;
  }
  const nameOf = (kind, look) => (number(kind, look) ? names(kind)[number(kind, look)] + "-" : "") + kind;
  function model(kind, look) {
    const name = nameOf(kind, look);
    if (!models.has(name)) {
      const [place, build] = own[kind][names(kind)[number(kind, look)]], { kit, finish } = workshop(...place);
      build(kit);
      models.set(name, { name, ...finish() });
    }
    return models.get(name);
  }
  // a place on a pole, from where it stands and how it is turned.
  const stand = ({ x, z, angle = 0, side = 1 }) => {
    const yaw = angle + (side === -1 ? Math.PI : 0), c = Math.cos(yaw), s = Math.sin(yaw);
    return { way: { dx: -s, dz: -c }, at: (p) => ({ x: x + c * p.x + s * (p.z ?? 0), y: p.y, z: z - s * p.x + c * (p.z ?? 0) }) };
  };
  const poles = {
    kinds: ["lamp", "signal"], sign: own.sign, number, model, nameOf,
    looks: (kind) => names(kind).map((_, i) => i),
    // the lights of a pole in its street: where the lowest lens is, and which way its drivers look.
    heads(prop) {
      const { at, way } = stand(prop);
      return model("signal", prop.look).lenses.map(({ at: lens, flat }) => ({ ...at(lens), ...way, flat }));
    },
    bulbs(prop) {
      const { at } = stand(prop);
      return model("lamp", prop.look).bulbs.map(({ warm, ...bulb }) => ({ ...at(bulb), warm }));
    },
  };
  cities.set(key, poles);
  return poles;
}
