import * as THREE from 'three';

/**
 * Shared shader uniforms and `onBeforeCompile` PBR physical injections for
 * animated wet-puddle raindrop ripples, clearcoat water films, and tactile cavity depth.
 */
export class PbrShaders {
  public static readonly sharedUniforms = {
    uRainRippleTime: { value: 0 },
    uRainRippleWeight: { value: 1.0 }
  };

  public static setRainState(elapsed: number, rainWeight: number): void {
    PbrShaders.sharedUniforms.uRainRippleTime.value = elapsed;
    PbrShaders.sharedUniforms.uRainRippleWeight.value = rainWeight;
  }

  /**
   * Injects puddle-localized concentric raindrop normal ripples and wet micro-cavity
   * contrast into any `MeshPhysicalMaterial` with a `normalMap` + `roughnessMap`.
   */
  public static applyWetFloorRealism(mat: THREE.MeshPhysicalMaterial, rippleAmp: number = 0.26): void {
    mat.customProgramCacheKey = () => `ghostloop_wet_floor_${rippleAmp.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRainRippleTime = PbrShaders.sharedUniforms.uRainRippleTime;
      shader.uniforms.uRainRippleWeight = PbrShaders.sharedUniforms.uRainRippleWeight;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <normalmap_pars_fragment>',
          /* glsl */ `
#include <normalmap_pars_fragment>
uniform float uRainRippleTime;
uniform float uRainRippleWeight;

vec2 ghostHash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec2 computeRainRippleOffset(vec2 uv, float t) {
  vec2 accum = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 7.5 : 13.0;
    vec2 p = uv * scale;
    vec2 cell = floor(p);
    vec2 local = fract(p) - 0.5;
    vec2 rnd = ghostHash22(cell + float(layer) * 19.37);
    vec2 center = (rnd - 0.5) * 0.42;
    vec2 dVec = local - center;
    float d = length(dVec);
    float phase = fract(t * 1.45 + rnd.x * 6.283 + rnd.y * 1.7);
    float radius = phase * 0.46;
    float ring = exp(-pow((d - radius) * 28.0, 2.0)) * (1.0 - phase);
    float wave = sin((d - radius) * 42.0) * ring;
    accum += normalize(dVec + vec2(1e-4)) * wave;
  }
  return accum;
}
`
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
#ifdef USE_NORMALMAP_OBJECTSPACE
  normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  #ifdef FLIP_SIDED
    normal = - normal;
  #endif
  #ifdef DOUBLE_SIDED
    normal = normal * faceDirection;
  #endif
  normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
  vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  mapN.xy *= normalScale;
  #ifdef USE_ROUGHNESSMAP
    float puddleRough = texture2D( roughnessMap, vRoughnessMapUv ).g;
    float puddleMask = 1.0 - smoothstep( 0.08, 0.38, puddleRough );
    if ( uRainRippleWeight > 0.01 && puddleMask > 0.01 ) {
      vec2 ripple = computeRainRippleOffset( vNormalMapUv, uRainRippleTime );
      mapN.xy += ripple * ( puddleMask * uRainRippleWeight * ${rippleAmp.toFixed(3)} );
    }
  #endif
  normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
  normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif
`
        );
    };
    mat.needsUpdate = true;
  }
}
