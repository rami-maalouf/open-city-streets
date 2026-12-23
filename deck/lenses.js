import * as T from "./three.js";

// a single billboard batch keeps the four lenses legible beyond the distance
// where the actual light strips are smaller than a pixel.
export function lensGlow() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { brightness: { value: 0 } },
    vertexShader: `
      varying vec2 point;
      varying vec3 tint;
      void main() {
        mat4 model = modelViewMatrix * instanceMatrix;
        vec4 centre = model[3];
        float side = instanceColor.b > .3 ? 1. : -1.;
        float facing = dot(model[2].xyz*side, -normalize(centre.xyz));
        float distanceFade = smoothstep(5.,25.,-centre.z);
        tint = instanceColor * smoothstep(.05,.62,facing)*mix(.06,1.,distanceFade);
        point = position.xy*2.;
        centre.xy += position.xy * max(mix(.68,1.25,distanceFade),-centre.z*.023);
        gl_Position = projectionMatrix * centre;
      }`,
    fragmentShader: `
      varying vec2 point;
      varying vec3 tint;
      uniform float brightness;
      void main() {
        float glow = pow(max(0.,1.-length(point)),3.)*.52;
        float core = 1.-smoothstep(.08,.24,length(point*vec2(.73,1.5)));
        gl_FragColor = vec4(tint, brightness*(pow(glow,2.2)*1.6+core*7.));
      }`,
  });
}

// select a point on the outer running-light strip. the depth bias favours
// forward-facing diodes over side repeaters and high centre brake lights.
export function lampPosition(geometry, sign, lateral = 0.63) {
  const { index, attributes: { position: positions } } = geometry;
  // traffic parts share one vertex buffer, with a separate index per lamp group.
  let closest = Infinity,
    diode;
  for (let j = 0; j < (index ?? positions).count; j++) {
    const i = index ? index.getX(j) : j;
    const x = positions.getX(i);
    if (x < 0) continue;
    const score = Math.abs(x - lateral) - sign * positions.getZ(i) * 0.3;
    if (score < closest) {
      closest = score;
      diode = i;
    }
  }
  return new T.Vector3(positions.getX(diode), positions.getY(diode), positions.getZ(diode) + sign * 0.02);
}

// attach to the visible car so the glow disappears with the body in driver view.
export function playerLenses(car) {
  const glow = new T.InstancedMesh(new T.PlaneGeometry(), lensGlow(), 4);
  glow.name = "player-lenses";
  glow.visible = false;
  glow.frustumCulled = false;
  // the shader reads the colours, so they are there before it gets ready.
  glow.setColorAt(0, new T.Color());
  car.add(glow);
  const matrix = new T.Matrix4();
  const head = new T.Color(0xe2f7ff);
  const tail = new T.Color(0xff1726);
  let last, front, rear, version;
  return (body, brightness) => {
    glow.visible = Boolean(body) && brightness > 0;
    if (!glow.visible) return;
    glow.material.uniforms.brightness.value = brightness;
    glow.quaternion.copy(body.quaternion);
    if (body !== last) {
      last = body;
      front = body.getObjectByName("Headlight");
      rear = body.getObjectByName("Brakelight");
      version = -1;
    }
    // damage and repair replace the lens positions, even on the same body.
    const lights = front.geometry.attributes.position;
    if (version === lights.version) return;
    version = lights.version;
    let i = 0;
    for (const lamp of [front, rear]) {
      const sign = lamp === front ? 1 : -1;
      const led = lampPosition(lamp.geometry, sign);
      for (const side of [-1, 1]) {
        glow.setMatrixAt(i, matrix.makeTranslation(side * led.x, led.y, led.z));
        glow.setColorAt(i++, sign > 0 ? head : tail);
      }
    }
    glow.instanceMatrix.needsUpdate = true;
    glow.instanceColor.needsUpdate = true;
  };
}
