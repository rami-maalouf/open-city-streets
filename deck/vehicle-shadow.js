import * as T from "./three.js";
import { light } from "./air.js";

// the city shadow map is cached between blocks. keep the moving car out of
// that map and project its two main volumes onto the local road plane.
export function vehicleShadow(scene, { body, wheels, radius }) {
  const rear = wheels[0].position;
  const front = wheels[2].position;
  const shell = body.getObjectByName("Paint").geometry;
  if (!shell.boundingBox) shell.computeBoundingBox();
  const { min, max } = shell.boundingBox;
  const [rearWidth, frontWidth] = body.userData.widths;
  // what the shader reads until the sun has drawn its map. the empty map of three.js has no depth.
  const noDepth = new T.DepthTexture(1, 1);
  noDepth.compareFunction = T.LessEqualCompare;
  noDepth.needsUpdate = true;
  const halfWidth = Math.max(Math.abs(rear.x) + rearWidth / 2, Math.abs(front.x) + frontWidth / 2);
  const uniforms = {
    ...light,
    sunRay: { value: new T.Vector3() },
    strength: { value: 0 },
    cityMatrix: { value: new T.Matrix4() },
    cityDepth: { value: noDepth },
    size: { value: new T.Vector2(halfWidth, (max.z - min.z) / 2) },
    roof: { value: max.y },
    belt: { value: radius * 2.25 },
    treadWidth: { value: new T.Vector2(rearWidth / 2, frontWidth / 2) },
    rear: { value: new T.Vector2(Math.abs(rear.x), rear.z) },
    front: { value: new T.Vector2(Math.abs(front.x), front.z) },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    // it takes a part of the light of the road away, and more of the red than of the blue.
    blending: T.CustomBlending,
    blendSrc: T.ZeroFactor,
    blendDst: T.SrcColorFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    vertexShader: `
      uniform vec3 sunRay;
      uniform mat4 cityMatrix;
      uniform float roof;
      varying vec2 ground, slope;
      varying vec3 city, here;
      void main() {
        vec3 beam = sunRay * mat3(modelMatrix);
        slope = -beam.xz / max(.32, beam.y);
        ground = (uv - .5) * vec2(1.,-1.) * (vec2(3.6,6.2) + abs(slope) * roof) + slope * roof * .5;
        vec4 world = modelMatrix * vec4(ground.x, 0., ground.y, 1.);
        city = (cityMatrix * world).xyz;
        here = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      #include <light>
      uniform highp sampler2DShadow cityDepth;
      uniform float strength, roof, belt;
      uniform vec2 size, rear, front, treadWidth;
      varying vec2 ground, slope;
      varying vec3 city, here;

      float rounded(vec2 p, vec2 halfSize, float r) {
        vec2 q = abs(p) - halfSize + r;
        return length(max(q, 0.)) + min(max(q.x,q.y),0.) - r;
      }

      // clip the two outer corners parallel to the projected sun ray.
      float projectHull(vec2 centre, vec2 extent, float low, float high, float radius) {
        vec2 p = ground - centre - slope * (.5 * (high + low));
        vec2 side = vec2(-slope.y, slope.x) / max(.001,length(slope));
        float edge = abs(dot(p,side)) - dot(extent - radius,abs(side)) - radius;
        return max(edge, rounded(p, extent + abs(slope) * (.5 * (high - low)), radius));
      }

      void main() {
        float under = rounded(ground,size - vec2(.17,.19),.38);
        vec2 wheel = vec2(abs(ground.x), ground.y);
        float tread = min(rounded(wheel-rear,vec2(treadWidth.x,.16),.06),rounded(wheel-front,vec2(treadWidth.y,.16),.06));
        float contact = .72 * (1. - smoothstep(-.37,.58,under));
        contact = mix(.96,contact,smoothstep(-.04,.15,tread));
        float castShadow = 0.;
        if (strength > 0.) {
          float hull = projectHull(vec2(0.),size,.12,belt,.48);
          float cabin = projectHull(vec2(0.,-.16),size * vec2(.84,.57),belt,roof,.42);
          float soft = .058 + .038 * length(slope);
          float sunlit = texture(cityDepth,city - vec3(0.,0.,.00021));
          castShadow = strength * sunlit * (1.-smoothstep(-soft,soft,min(hull,cabin)));
        }
        // under the car stays what the sky and the street send in from the sides.
        vec3 open = indoors > .5 ? skyAbove : ambient(vec3(0.,1.,0.),here), all = open + sunlight*max(sun.y,0.);
        gl_FragColor = vec4(pow(1. - contact,1.7) * mix(vec3(1.),open/max(all,vec3(1e-5)),castShadow),1.);
      }`,
  });
  const patch = new T.Mesh(new T.PlaneGeometry(), material);
  patch.name = "vehicle-shadow";
  patch.frustumCulled = false;
  patch.position.y = 0.018;
  // the parking bay markings are a transparent overlay on the concrete.
  patch.renderOrder = 1;
  let sun;
  patch.onBeforeRender = () => {
    sun ??= scene.children.find((node) => node.isDirectionalLight);
    const depth = sun?.shadow.map?.depthTexture;
    if (!depth || patch.userData.indoors) {
      uniforms.strength.value = 0;
      uniforms.sunRay.value.set(0, 1, 0);
      return;
    }
    uniforms.cityDepth.value = depth;
    uniforms.cityMatrix.value = sun.shadow.matrix;
    uniforms.strength.value = sun.shadow.intensity;
    uniforms.sunRay.value.subVectors(sun.position, sun.target.position).normalize();
  };
  return patch;
}
