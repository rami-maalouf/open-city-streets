// send less from each vertex to the pixels of its triangles.
//
// a phone shades more vertices of the city than it has pixels, and pays for every
// value they pass on. three.js sends the distance for the fog, a position in the
// shadow map and a second set of texture coordinates. each of them follows from
// the view position or the first coordinates, so work them out once per pixel.
import { ShaderChunk } from "./three.js";

export const worldPoint = "(cameraPosition - vViewPosition * mat3(viewMatrix))";

function edit(text, changes) {
  for (const [from, to] of changes) {
    if (!text.includes(from)) throw Error("three.js moved " + from);
    text = text.replace(from, () => to);
  }
  return text;
}

const normalUv = ["uniform mat3 normalMapTransform;\n\tvarying vec2 vNormalMapUv;", ""];
const ownNormalUv = ["vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;", ""];

// the normal map repeats with the colour map, or at a fixed scale of it.
export function shareNormalUv(shader, expression) {
  const pars = edit(ShaderChunk.uv_pars_vertex, [normalUv]);
  shader.vertexShader = edit(shader.vertexShader, [
    ["#include <uv_pars_vertex>", pars],
    ["#include <uv_vertex>", edit(ShaderChunk.uv_vertex, [ownNormalUv])],
  ]);
  shader.fragmentShader = edit(shader.fragmentShader, [
    ["#include <uv_pars_fragment>", edit(ShaderChunk.uv_pars_fragment, [["varying vec2 vNormalMapUv;", ""]])],
  ]);
  shader.fragmentShader = `#define vNormalMapUv ${expression}\n` + shader.fragmentShader;
}

const shadowLoop = `vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;`;
const shadowVarying = "varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];";
const shadowVertex = edit(ShaderChunk.shadowmap_vertex, [[shadowLoop, ""]]);
const shadowPars = edit(ShaderChunk.shadowmap_pars_vertex, [[shadowVarying, ""]]);
const shadowRead = edit(ShaderChunk.shadowmap_pars_fragment, [
  [shadowVarying, "uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];"],
]);
const fogRead = edit(ShaderChunk.fog_pars_fragment, [["varying float vFogDepth;", "#define vFogDepth vViewPosition.z"]]);

// three.js looks the shadow up inside a conditional, so pixels out of its reach
// never do this work. the offset follows the surface itself, not its normal map.
export const shadowCoord = ["vDirectionalShadowCoord[ i ]", `( directionalShadowMatrix[ i ] * vec4( ${worldPoint}
  + normalize( vNormal ) * mat3( viewMatrix ) * directionalLightShadow.shadowNormalBias, 1. ) )`];

export function lean(shader) {
  shader.vertexShader = edit(shader.vertexShader, [
    ["#include <fog_pars_vertex>", ""],
    ["#include <fog_vertex>", ""],
    ["#include <shadowmap_pars_vertex>", shadowPars],
    ["#include <shadowmap_vertex>", shadowVertex],
  ]);
  shader.fragmentShader = edit(shader.fragmentShader, [
    ["#include <fog_pars_fragment>", fogRead],
    ["#include <shadowmap_pars_fragment>", shadowRead],
  ]);
}

export const sameRepeat = ({ map, normalMap }) =>
  !!map && !!normalMap && map.channel === normalMap.channel && map.repeat.equals(normalMap.repeat) &&
  map.offset.equals(normalMap.offset) && map.rotation === normalMap.rotation && map.center.equals(normalMap.center);
