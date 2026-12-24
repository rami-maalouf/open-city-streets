// ttc flexity outlook. all dimensions in metres with the model centre on the track.
import * as T from "./three.js";
import { canvasMap } from "./surfaces.js";
import { buildStreetcarBody, hinges } from "./streetcar-body.js";
import { follow } from "./motion.js";

const lines = {
  501: "QUEEN",
  503: "KINGSTON RD",
  504: "KING",
  505: "DUNDAS",
  506: "CARLTON",
  509: "HARBOURFRONT",
  510: "SPADINA",
  511: "BATHURST",
  512: "ST CLAIR",
  301: "QUEEN",
  304: "KING",
  305: "DUNDAS",
  306: "CARLTON",
  310: "SPADINA",
};
function graphics(route, destination, number) {
  return canvasMap(1024, 512, (ctx, w, h) => {
    const red = "#d41126",
      white = "#f3f2eb",
      ink = "#0b1015";
    function rect(color, x, y, width, height) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, width, height);
    }
    function type(color, label, x, y, size, width) {
      ctx.fillStyle = color;
      ctx.font = "bold " + size + "px Arial";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x, y, width);
    }
    rect("#ffffff", 0, 0, w, h);
    // amber led display with a separate route, line and terminus.
    rect("#060609", 0, 0, w, 145);
    const amber = "#ffa030";
    const name = lines[parseInt(route)] ?? "STREETCAR";
    const dest = String(destination)
      .trim()
      .toUpperCase()
      .replace(/^TO /, "")
      .replace(/ STATION$/, " STN");
    type(amber, String(route).toUpperCase(), 167, 77, 121, 297);
    type(amber, name, 673, 39, 64, 654);
    type(amber, "TO " + dest, 673, 108, 64, 662);
    for (let x = 1; x < w; x += 6) rect("#05060680", x, 0, 1, 145);
    for (let y = 1; y < 145; y += 6) rect("#05060680", 0, y, w, 1);
    rect(red, 0, 147, 249, 101);
    rect(white, 250, 147, 250, 101);
    type(white, number, 123, 201, 91, 207);
    type(ink, number, 376, 201, 91, 207);
    rect(ink, 511, 147, 204, 101);
    type("#ff8e21", String(number).slice(-2), 613, 201, 88, 140);
    rect(white, 0, 251, 481, 116);
    type(ink, number, 356, 311, 91, 205);
    // winged badge and white keyline, painted directly on the car.
    ctx.beginPath();
    const outline = [
      [6, 281],
      [68, 281],
      [76, 263],
      [154, 263],
      [163, 281],
      [226, 281],
      [198, 319],
      [162, 319],
      [150, 341],
      [116, 362],
      [80, 341],
      [68, 319],
      [30, 319],
    ];
    for (const p of outline) ctx.lineTo(...p);
    ctx.closePath();
    ctx.fillStyle = red;
    ctx.fill();
    rect(white, 18, 289, 44, 4);
    rect(white, 169, 289, 44, 4);
    rect(white, 24, 301, 37, 4);
    rect(white, 170, 301, 37, 4);
    type("#fff", "TTC", 115, 309, 57, 91);
    rect(ink, 480, 254, 514, 130);
    type(white, "DO NOT PASS", 731, 295, 54, 422);
    type(white, "OPEN DOORS", 731, 351, 54, 422);
    rect(ink, 0, 377, 253, 135);
    rect("#ffd217", 11, 393, 226, 27);
    type(ink, "CAUTION", 120, 408, 26, 160);
    type(white, "DOORS OPEN", 123, 452, 34, 205);
    type(white, "OUTWARD", 123, 487, 34, 192);
    // elongated, soft contact reaches under both rounded ends.
    ctx.save();
    ctx.clearRect(497, 388, 406, 124);
    for (let j = 0; j < 98; j++) {
      const t = Math.abs(j - 48.5) / 48.5;
      const radius = 186 - 54 * Math.pow(t, 16);
      const grad = ctx.createLinearGradient(700 - radius, 0, 700 + radius, 0);
      grad.addColorStop(0, "#fff0");
      grad.addColorStop(0.2, "#ffffffea");
      grad.addColorStop(0.5, "white");
      grad.addColorStop(0.8, "#ffffffea");
      grad.addColorStop(1, "#fff0");
      ctx.globalAlpha = Math.min(1, (1 - t) * 11);
      ctx.fillStyle = grad;
      ctx.fillRect(514, 396 + j, 372, 1);
    }
    ctx.restore();
    // use the remaining sign atlas space for a soft beam footprint and lens flares.
    ctx.save();
    ctx.translate(868, 198);
    ctx.scale(138, 51);
    ctx.clearRect(-1, -1, 2, 2);
    const lamp = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    lamp.addColorStop(0, "#fff");
    lamp.addColorStop(0.37, "#ffffff88");
    lamp.addColorStop(1, "#fff0");
    ctx.fillStyle = lamp;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  });
}

// two neighbouring rigid transforms skin each gangway. door leaves slide along
// their own car's side after plugging outwards. the fleet shares the vertex data.
function articulate(material, state, shadow) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, state);
    shader.vertexShader =
      `
      attribute vec3 joint;
      attribute vec2 finish;
      varying vec2 paint;
      uniform vec4 sections[5];
      uniform float opening;
      vec4 placement(){
        int n = int(joint.x);
        return mix(sections[n],sections[min(n+1,4)],joint.y);
      }
      vec2 rotateCar(vec2 p, vec2 cs) {
        return vec2(p.x*cs.x+p.y*cs.y,p.y*cs.x-p.x*cs.y);
      }
    ` +
      shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          `
        #include <beginnormal_vertex>
        objectNormal.xz=rotateCar(objectNormal.xz,placement().zw);
      `,
        )
        .replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        vec4 car=placement();
        if(abs(joint.z)>.01){
          transformed.x += .102*min(opening*6.,1.);
          transformed.z += joint.z*max(opening*1.12-.12,0.);
        }
        transformed.xz=rotateCar(transformed.xz,car.zw)+car.xy;
        paint=finish;
      `,
        );
    if (shadow) {
      shader.fragmentShader =
        `
        varying vec2 paint;
        uniform float dusk;
        uniform float opening;
        uniform float braking;
      ` +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `
        #include <color_fragment>
        if(paint.y>3.5) diffuseColor.a*=mix(.09,.42,braking)*(.4+.6*dusk);
        else if(paint.y>2.5) diffuseColor.a*=.47*dusk;
        else if(paint.y>1.5) diffuseColor.a*=.48*opening*(.27+.73*dusk);
        else if(paint.y>.5) diffuseColor.a*=.44*dusk;
      `,
        );
      return;
    }
    shader.fragmentShader =
      `
      varying vec2 paint;
      uniform float dusk;
      uniform float braking;
      uniform float opening;
    ` +
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `
        #include <roughnessmap_fragment>
        roughnessFactor=paint.x;
      `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
        #include <emissivemap_fragment>
        float light=paint.y;
        if(light< -3.5)light=opening>.01?2.1:0.;
        else if(light< -2.5)light=.35+1.65*dusk;
        else if(light< -1.5)light=.32+dusk*.27+braking*1.08;
        else if(light< -.5)light=.093+.34*dusk;
        totalEmissiveRadiance+=diffuseColor.rgb*(light+.074*dusk);
      `,
        )
        .replace(
          "#include <lights_fragment_end>",
          `
        #include <lights_fragment_end>
        reflectedLight.indirectSpecular*=paint.x<.1?10.5:2.2;
        if(paint.x<.1) diffuseColor.a*=1.-.18*dusk;
      `,
        );
  };
}

let geometry,
  users = 0;
export function createStreetcar({ route = "501", destination = "Long Branch", number = 4410 } = {}) {
  geometry ??= buildStreetcarBody();
  users++;
  const group = new T.Object3D();
  group.name = "flexity-" + number;
  const map = graphics(route, destination, number);
  const common = { side: T.DoubleSide, vertexColors: true, map };
  const materials = [
    new T.MeshStandardMaterial({ ...common, metalness: 0.14, alphaTest: 0.3 }),
    new T.MeshStandardMaterial({ ...common, transparent: true, depthWrite: false, metalness: 0.19 }),
    new T.MeshBasicMaterial({ ...common, transparent: true, depthWrite: false, opacity: 0.89 }),
  ];
  const transforms = new Float32Array(20);
  const state = {
    sections: { value: transforms },
    opening: { value: 0 },
    braking: { value: 0 },
    dusk: { value: 0 },
  };
  for (let i = 0; i < 3; i++) {
    materials[i].forceSinglePass = true;
    articulate(materials[i], state, i === 2);
    const mesh = new T.Mesh(geometry[i], materials[i]);
    mesh.receiveShadow = i < 2;
    mesh.renderOrder = i === 2 ? -2 : 0;
    group.add(mesh);
  }
  let disposed = false;
  function update(sample, doors = 0, hour = 15, braking = false) {
    const origin = sample(0);
    group.position.set(origin.x, group.position.y, origin.z);
    placeSections(sample, origin, transforms);
    state.opening.value = Math.min(1, Math.max(0, doors));
    state.braking.value = Number(braking);
    state.dusk.value = Math.min(1, Math.max(0, 6.5 - hour, hour - 19.95));
  }
  const parts = shapes.map(() => ({}));
  const ride = () => rideSections(parts, group.position, transforms);
  function dispose() {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    for (const m of materials) m.dispose();
    map.dispose();
    if (--users === 0) {
      for (const g of geometry) g.dispose();
      geometry = undefined;
    }
  }
  return { group, update, ride, dispose };
}

// each section goes its own way through a curve, and the picture has to know them all.
const shapes = hinges.slice(1).map((end, i) => [[0, 1.8, (hinges[i] + end) / 2], [1.35, 1.85, (end - hinges[i]) / 2 + 0.2]]);
const place = new T.Matrix4();
export function rideSections(parts, { x, y, z }, transforms) {
  for (const [i, [centre, half]] of shapes.entries()) {
    const [u, v, cos, sin] = transforms.subarray(4 * i);
    place.set(cos, 0, sin, x + u, 0, 1, 0, y, -sin, 0, cos, z + v, 0, 0, 0, 1);
    follow(parts[i], place, centre, half);
  }
}

// solve each rigid section on the chord between its pivots in track space.
export function placeSections(sample, origin, transforms) {
  let front = sample(-hinges[0]);
  for (let i = 0; i < 5; i++) {
    const rear = sample(-hinges[i + 1]);
    const dx = rear.x - front.x,
      dz = rear.z - front.z;
    const length = Math.hypot(dx, dz);
    const sin = length > 1e-6 ? dx / length : 0,
      cos = length > 1e-6 ? dz / length : 1;
    const at = (hinges[i] + hinges[i + 1]) / 2;
    transforms[i * 4] = (front.x + rear.x) / 2 - origin.x - at * sin;
    transforms[i * 4 + 1] = (front.z + rear.z) / 2 - origin.z - at * cos;
    transforms[i * 4 + 2] = cos;
    transforms[i * 4 + 3] = sin;
    front = rear;
  }
}
