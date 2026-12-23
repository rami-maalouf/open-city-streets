import * as T from "./three.js";
import { roadway } from "./street-finish.js";

// measure along and across the curved carriageway in its own coordinates.
// adjacent levels can cross at the same x,z and still get independent light.
const spill = `
  if (roadNight > .001) {
    float width = abs(vLamp.z);
    float paired = step(8., width);
    float phase = vLamp.x;
    float across = vLamp.y;
    float arm = mix(min(2.35,width),3.55,paired);
    vec2 along = fract(phase + vec2(.25,-.25)*paired) - .5;
    vec2 side = (vec2(across)+vec2(1.,-1.)*(width-arm)) / (width*.48+4.);
    vec2 r2 = along*along*12. + side*side;
    vec2 pools = 1./(1.+r2*(1.+.55*r2));
    float pool = pools.x*paired+pools.y;
    vec3 tint = vLamp.z>0. ? vec3(2.28,1.14,.38) : vec3(1.76,1.27,.76);
    vec3 light = tint * (.11+pool*1.07);
    vec3 delta = vRoad - vehicle;
    float distanceAhead = dot(delta.xz, direction.xy);
    float lateral = abs(dot(delta.xz,vec2(-direction.y,direction.x)));
    float level = delta.y - distanceAhead*direction.z;
    float reach = max(0.,distanceAhead);
    float sameDeck = 1.-smoothstep(1.,2.2,abs(level));
    float headlamp = smoothstep(1.4,4.,reach)*(1.-smoothstep(8.,46.,reach));
    headlamp *= 1.-smoothstep(.31+.08*reach,1.62+.22*reach,abs(lateral-.72));
    float brake = smoothstep(1.7,2.7,-distanceAhead)*(1.-smoothstep(2.7,6.7,-distanceAhead));
    brake *= 1.-smoothstep(.15,1.35,abs(lateral-.66));
    light += sameDeck*(headlamp*vec3(2.15,2.46,2.98)+brake*tail*vec3(1.8,.016,.004));
    totalEmissiveRadiance += diffuseColor.rgb * light * vLamp.w * roadNight;
  }
`;

// a carriageway tells the road shader how far along and across it a pixel lies, how many
// lanes it has, below nought where it shares them with another one, and its number.
const carriageway = `Street(vec2(1., 0.), vAlong, vLamp.y, abs(vLamp.z), abs(vLamp.z) - abs(vLamp.y),
  vLanes.x > 0. ? vec2(0., 1e6) : vec2(1e6, 0.), int(vLanes.y), 9, int(abs(vLanes.x)), 0, 1)`;

function lightSurface(material, uniforms, road = false) {
  material.customProgramCacheKey = () => "dubai-road-light" + road;
  material.onBeforeCompile = (shader) => {
    if (road) roadway(shader, carriageway, "fwidth(vec2(vAlong, vLamp.y)) + 1e-4");
    Object.assign(shader.uniforms, uniforms);
    const varyings = `varying vec4 vLamp; varying vec3 vRoad;\n${road ? "varying float vAlong; flat varying vec2 vLanes;\n" : ""}`;
    shader.vertexShader =
      varyings +
      `attribute vec4 lamp;\n${road ? "attribute vec3 carriageway;\n" : ""}` +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>\n vLamp=lamp; vRoad=transformed;${road ? " vAlong=carriageway.x; vLanes=carriageway.yz;" : ""}`,
      );
    shader.fragmentShader =
      varyings +
      "uniform float roadNight, tail; uniform vec3 vehicle, direction;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" + spill,
      );
  };
}

// batch the led cores, amber coronae and small retroreflectors into the existing
// lamp draw. each quad faces the eye; its encoded radius selects the optic.
function optics(roadNight) {
  return new T.ShaderMaterial({
    uniforms: { roadNight },
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 local;
      varying vec3 light;
      varying float lamp;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float dist=length(p.xyz);
        lamp=step(.5,abs(uv.x));
        local=sign(uv);
        float radius=max(abs(uv.x),dist*mix(.0028,.012,lamp));
        float fade=1.-smoothstep(mix(66.,260.,lamp),mix(150.,730.,lamp),dist);
        light=color*fade;
        p.xy+=local*radius;
        p.z+=mix(.04,.15,lamp);
        gl_Position=projectionMatrix*p;
      }
    `,
    fragmentShader: `
      varying vec2 local;
      varying vec3 light;
      varying float lamp;
      uniform float roadNight;
      void main(){
        float d=dot(local,local);
        float core=1.-smoothstep(.001,.012,dot(local*vec2(.71,1.56),local*vec2(.71,1.56)));
        float glow=max(0.,1.-d)/(1.+22.*d);
        float stud=1.-smoothstep(.05,.68,dot(local*vec2(.8,1.35),local*vec2(.8,1.35)));
        vec3 tint=mix(light*stud,light*glow*.87+vec3(1.1)*core*light.r,lamp);
        gl_FragColor=vec4(tint*tint*mix(1.,3.,lamp),roadNight);
      }
    `,
  });
}

export function motorwayLighting(asphalt, structures) {
  const roadNight = { value: 0 },
    vehicle = new T.Vector3(),
    direction = new T.Vector3();
  const uniforms = {
    roadNight,
    vehicle: { value: vehicle },
    direction: { value: direction },
    tail: { value: 0 },
  };
  lightSurface(asphalt, uniforms, true);
  lightSurface(structures, uniforms);
  const lamps = optics(roadNight);
  return {
    lamps,
    update(p, flight, darkness) {
      roadNight.value = darkness;
      lamps.visible = darkness > 0.001;
      if (flight || p.walking || p.roadY == null) {
        vehicle.set(0, -1000, 0);
        direction.set(0, 0, 0);
        return;
      }
      vehicle.set(p.x, p.roadY, p.z);
      direction.set(Math.sin(p.heading), -Math.cos(p.heading), Math.tan(p.roadPitch || 0));
      uniforms.tail.value = 0.37 + 0.8 * (p.brake || 0);
    },
  };
}
