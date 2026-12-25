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
import { edit, worldPoint } from "./air.js";

export { worldPoint };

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

// the five shadow samples are one fixed pattern, turned by a different angle in every
// pixel and in every frame. turn it once instead of working out ten sines. the spiral of
// three.js is heavier on one side, and that draws fine lines along the soft edges of a road
// that goes by. five samples on a ring have a third of that grain, and with this reach the
// same soft edge.
const samples = Array.from({ length: 5 }, (_, i) => {
  const reach = 0.68, angle = (i * 2 * Math.PI) / 5;
  return [`vogelDiskSample( ${i}, 5, phi ) * radius`,
    `spin * vec2( ${(reach * Math.cos(angle)).toFixed(8)}, ${(reach * Math.sin(angle)).toFixed(8)} )`];
});
improve("shadowmap_pars_fragment", [
  ["float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;",
    `float phi = grain( gl_FragCoord.xy ) * PI2;
				vec2 aim = radius * vec2( cos( phi ), sin( phi ) );
				mat2 spin = mat2( aim, - aim.y, aim.x );`],
  ...samples,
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

// the place in the shadow map follows from the place in the world. three.js looks it up
// inside a conditional, so pixels out of its reach never do this work. the offset follows
// the surface itself, not its normal map. in shade, or on a side that looks away from the
// sun, there is nothing left to look up.
improve("shadowmap_vertex", [
  ["vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;", ""],
]);
const shadowVarying = "varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];";
improve("shadowmap_pars_vertex", [[shadowVarying, ""]]);
improve("shadowmap_pars_fragment", [[shadowVarying, ""]]);
improve("lights_fragment_begin", [
  ["directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap", `directLight.visible && receiveShadow && directionalLightShadow.shadowIntensity > 0. && sunlit > 0.
		#ifndef USE_CLEARCOAT
			&& dot( geometryNormal, directLight.direction ) > 0.
		#endif
		) ? getShadow( directionalShadowMap`],
  ["vDirectionalShadowCoord[ i ]", `( sunLens * vec4( ${worldPoint}
			+ nonPerturbedNormal * mat3( viewMatrix ) * directionalLightShadow.shadowNormalBias, 1. ) )`],
]);

export const sameRepeat = ({ map, normalMap }) =>
  !!map && !!normalMap && map.channel === normalMap.channel && map.repeat.equals(normalMap.repeat) &&
  map.offset.equals(normalMap.offset) && map.rotation === normalMap.rotation && map.center.equals(normalMap.center);
