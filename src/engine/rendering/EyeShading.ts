import type { Vector3, WebGLProgramParametersWithUniforms } from 'three';

export type EyeSurface = 'cassim' | 'mahdi';

// Coordinates are millimetres in the unposed GLB. Interpolating the rest
// position keeps the artwork attached to the lid and cheek morphs.
export function addEyeShading(shader: WebGLProgramParametersWithUniforms, surface: EyeSurface, gaze: Vector3) {
  shader.uniforms.uGaze = { value: gaze };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vEyeRest;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEyeRest = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vEyeRest;
      uniform vec3 uGaze;
      #define ${surface === 'cassim' ? 'CASSIM_EYES' : 'MAHDI_EYES'}
      ${eyeColor}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = shadeEyes(diffuseColor.rgb);');
}

const eyeColor = /* glsl */ `
float eyeCoverage(float edge, float distanceToCentre, float aa) {
  return 1.0 - smoothstep(edge - aa, edge + aa, distanceToCentre);
}
vec3 shadeEyes(vec3 base) {
  vec3 p = vEyeRest * 1000.0;
  float side = sign(p.x);
  float aa = clamp(0.52 * length(fwidth(p.xy)), 0.28, 2.5);
  #ifdef CASSIM_EYES
    vec2 local = vec2(abs(p.x) - 34.0, p.y - 1530.0);
    if (p.z < 107.0 || abs(local.x) > 20.0 || abs(local.y) > 12.0) return base;
    float u = local.x / 16.0;
    float arc = max(0.0, 1.0 - u * u);
    float top = 1.2 + 5.3 * arc + 0.9 * u;
    float bottom = 1.2 - 7.6 * arc + 0.9 * u;
    float opening = min(min(top - local.y, local.y - bottom), 16.0 - abs(local.x));
    float mask = smoothstep(-aa, aa, opening);
    float lash = eyeCoverage(0.95, abs(local.y - top), aa) * eyeCoverage(16.1, abs(local.x), aa);
    vec3 iris = vec3(0.125, 0.063, 0.039);
    float radius = 7.15;
  #else
    vec2 local = vec2(abs(p.x) - 34.8, p.y - 1423.4);
    float mask = 1.0;
    float lash = 0.0;
    vec3 iris = vec3(0.215, 0.126, 0.078);
    float radius = 6.4;
  #endif
  vec2 q = (vec2(local.x * side, local.y - 0.65) - uGaze.xy) / radius;
  float r = length(q);
  float feather = aa / radius;
  vec3 sclera = vec3(0.78, 0.72, 0.67) * (0.84 - 0.33 * smoothstep(0.5, 6.0, local.y));
  vec3 ring = iris * (0.65 + 0.65 * smoothstep(-0.2, 0.8, -q.y));
  ring *= 1.0 - 0.79 * smoothstep(0.74, 1.0, r);
  ring = mix(ring, vec3(0.009, 0.005, 0.005), eyeCoverage(0.47, r, feather));
  vec3 eye = mix(sclera, ring, eyeCoverage(1.0, r, feather));
  float glint = eyeCoverage(0.19, length(q - vec2(-0.32, 0.36)), feather);
  eye = mix(eye, vec3(1.0, 0.96, 0.87), glint * (1.0 - uGaze.z));
  #ifdef CASSIM_EYES
    // Close the painted aperture as the underlying lids converge.
    float close = smoothstep(0.32, 0.95, uGaze.z);
    float edge = mix(top - 1.65 * arc, bottom + 0.6, close);
    eye = mix(eye, vec3(0.66, 0.34, 0.225), smoothstep(edge - aa, edge + aa, local.y));
    lash = max(lash * (1.0 - close), mask * eyeCoverage(1.15, abs(local.y - edge), aa));
  #endif
  return mix(mix(base, eye, mask), vec3(0.035, 0.015, 0.013), lash);
}
`;
