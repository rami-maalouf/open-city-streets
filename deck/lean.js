// the same picture for less work.
//
// every material here is three.js's standard one, and its pixels take a good part
// of each frame. the edits below leave out work that cannot change them.
//
// a phone also shades more vertices of the city than it has pixels, and pays for
// every value they pass on. three.js sends the distance for the fog, a position in
// the shadow map and a second set of texture coordinates. each of them follows from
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

// these hold for every material, so change the shared source once. a surface that
// faces away from the light, or stands in its shadow, takes nothing from it.
const improve = (chunk, changes) => ShaderChunk[chunk] = edit(ShaderChunk[chunk], changes);

// the colour of a metal comes back from between its own bumps. nothing else needs
// the second set of lookups.
improve("lights_physical_pars_fragment", [
  ["vec3 singleScatter = BRDF_GGX( lightDir, viewDir, normal, material );",
    "$&\n\tif ( material.metalness <= 0.0 ) return singleScatter;"],
  ["vec3 irradiance = dotNL * directLight.color;",
    "$&\n\t#ifndef USE_CLEARCOAT\n\t\tif ( max3( irradiance ) <= 0.0 ) return;\n\t#endif"],
  ["computeMultiscattering( geometryNormal, geometryViewDir, material.diffuseColor,",
    "if ( material.metalness > 0.0 ) $&"],
].map(([from, to]) => [from, to.replace("$&", from)]));

// the five shadow samples are one fixed pattern, turned by a different angle in
// every pixel. turn it once instead of working out ten sines.
const samples = Array.from({ length: 5 }, (_, i) => {
  const reach = Math.sqrt((i + 0.5) / 5), angle = i * 2.399963229728653;
  return [`vogelDiskSample( ${i}, 5, phi ) * radius`,
    `turn * vec2( ${(reach * Math.cos(angle)).toFixed(8)}, ${(reach * Math.sin(angle)).toFixed(8)} )`];
});
improve("shadowmap_pars_fragment", [
  ["float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;",
    `float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				vec2 aim = radius * vec2( cos( phi ), sin( phi ) );
				mat2 turn = mat2( aim, - aim.y, aim.x );`],
  ...samples,
]);

// a reflection blends two sharpness levels of the same spot. find the spot once.
improve("cube_uv_reflection_fragment", [
  ["vec4 textureCubeUV(", `vec3 levelCubeUV( sampler2D envMap, vec2 spot, vec2 tile, float mipInt ) {
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		float faceSize = exp2( max( mipInt, cubeUV_minMipLevel ) );
		highp vec2 uv = spot * ( faceSize - 2.0 ) + 1.0 + tile * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		return textureLod( envMap, uv * vec2( CUBEUV_TEXEL_WIDTH, CUBEUV_TEXEL_HEIGHT ), 0.0 ).rgb;
	}
	vec4 textureCubeUV(`],
  ["vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );", `float face = getFace( sampleDir );
		vec2 spot = getUV( sampleDir, face );
		vec2 tile = face > 2.0 ? vec2( face - 3.0, 1.0 ) : vec2( face, 0.0 );
		vec3 color0 = levelCubeUV( envMap, spot, tile, mipInt );`],
  ["vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );", "vec3 color1 = levelCubeUV( envMap, spot, tile, mipInt + 1.0 );"],
]);

// from far away the bumps of a surface average out to flat. stop looking for them
// where a pixel covers dozens of texels.
improve("normal_fragment_begin", [
  ["#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )",
    `#if defined( USE_NORMALMAP_TANGENTSPACE ) && ! defined( USE_TANGENT ) && ! defined( USE_CLEARCOAT_NORMALMAP ) && ! defined( USE_ANISOTROPY )
	#define USE_NEAR_NORMALMAP
#elif defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )`],
]);
improve("normal_fragment_maps", [
  ["#elif defined( USE_NORMALMAP_TANGENTSPACE )", `#elif defined( USE_NEAR_NORMALMAP )
	vec2 bumpTexels = fwidth( vNormalMapUv ) * vec2( textureSize( normalMap, 0 ) );
	float bump = 1.0 - smoothstep( 16.0, 32.0, min( bumpTexels.x, bumpTexels.y ) );
	if ( bump > 0.0 ) {
		mat3 tbn = getTangentFrame( - vViewPosition, normal, vNormalMapUv );
		vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
		mapN.xy *= normalScale * bump;
		#ifdef DOUBLE_SIDED
			mapN.xy *= faceDirection;
		#endif
		normal = normalize( tbn * mapN );
	}
#elif defined( USE_NORMALMAP_TANGENTSPACE )`],
]);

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
