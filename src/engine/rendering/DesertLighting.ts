// The directional PCF map is already populated by RenderPass. Sample it along
// each camera ray in world metres, stopping at the first opaque surface.
export const desertLighting = (steps: number) => /* glsl */ `
#ifdef DESERT_SUN
uniform highp sampler2DShadow tSunDepth;
uniform mat4 uViewToShadow;
uniform vec3 uSunView;

float spatialNoise() {
    return fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
}

vec3 dustLight(vec3 color, vec3 viewPoint) {
    float distanceM = length(viewPoint);
    vec3 ray = viewPoint / distanceM;
    float extent = min(distanceM, 36.);
    vec3 segment = ray * extent;
    vec3 start = uViewToShadow[3].xyz;
    vec3 span = mat3(uViewToShadow) * segment;
    float height = uViewToWorld[3].y;
    float rise = (mat3(uViewToWorld) * segment).y;

    // Thin, low-lying layer. Jitter remains fixed on screen, even during dialogue.
    float lit = 0.;
    float mass = 0.;
    float jitter = spatialNoise();
    #pragma unroll_loop_start
    for (int i = 0; i < ${steps}; i++) {
      {
        float t = (float(UNROLLED_LOOP_INDEX) + jitter) / float(${steps});
        vec3 p = start + span * t;
        float density = exp2(-max(height + rise * t, 0.) * .32);
        float edge = max(max(abs(p.x - .5), abs(p.y - .5)), abs(p.z - .5));
        float visibility = textureLod(tSunDepth, p, 0.);
        lit += density * mix(visibility, 1., smoothstep(.46, .5, edge));
        mass += density;
      }
    }
    #pragma unroll_loop_end
    float opacity = 1. - exp(-.0075 * extent * mass / float(${steps}));
    float forward = max(dot(ray, uSunView), 0.);
    vec3 scatter = vec3(.15, .16, .21) + vec3(.73, .50, .26)
        * (1. + 2.4 * pow(forward, 6.)) * lit / max(mass, .0001);
    // Keep fine ink and deep folds intact within the first few metres.
    return mix(color, scatter, opacity * smoothstep(2., 9., distanceM));
}

#ifndef COMPACT
// Trace towards the sun for details smaller than the filtered shadow map footprint.
float contactShadow(vec3 point, vec3 normal) {
    float facing = smoothstep(.08, .45, dot(normal, uSunView));
    if (facing == 0. || point.z < -17.) return 0.;
    float contact = 0.;
    for (int i = 0; i < 5; ++i) {
        float t = (float(i) + .75) / 5.;
        vec3 p = point + normal * .009 + uSunView * (.21 * t * t);
        vec2 uv = .5 - .5 * p.xy / (p.z * uTanHalfFov * vec2(uAspect, 1.));
        if (any(lessThan(uv, vec2(0.))) || any(greaterThan(uv, vec2(1.)))) break;
        float gap = readViewZ(uv) - p.z;
        contact = max(contact, smoothstep(.006, .024, gap) * (1. - smoothstep(.06, .16, gap)) * (1. - .6*t));
    }
    return contact * facing * (1. - smoothstep(10., 17., -point.z));
}
#endif
#endif
`;

// Far field only. Keep the entire subject and foreground silhouettes sharp,
// and reject any disk sample whose own blur circle cannot reach this pixel.
export const portraitLens = /* glsl */ `
#include <packing>
uniform sampler2D tDepth;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uFocus;
uniform vec2 uTexelSize;

float blurRadius(vec2 uv) {
    float d = -perspectiveDepthToViewZ(textureLod(tDepth, uv, 0.).x, uCameraNear, uCameraFar);
    return smoothstep(.12, .83, 1. - uFocus / d);
}

vec3 portrait(vec3 center, vec2 uv) {
    if (uFocus <= 0.) return center;
    float radius = blurRadius(uv);
    if (radius < .02) return center;
    vec2 scale = vec2(uTexelSize.x / uTexelSize.y, 1.) * (.0058 * radius);
    vec3 sum = center;
    float weights = 1.;
    vec2 dir = vec2(1., 0.);
    for (int i = 0; i < LENS_SAMPLES; ++i) {
        float r = sqrt((float(i) + .5) / float(LENS_SAMPLES));
        vec2 tap = uv + dir * scale * r;
        float weight = smoothstep(.0, .15, blurRadius(tap) - radius * r + .09);
        sum += textureLod(tDiffuse, tap, 0.).rgb * weight;
        weights += weight;
        dir = mat2(-.73737, .67549, -.67549, -.73737) * dir;
    }
    return sum / weights;
}
`;

// The gate lies two kilometres down the valley. Project onto a distant
// shell so the dust follows the horizon through camera pans and lens cuts.
export const desertHorizon = /* glsl */ `
vec3 distantSand(vec3 color, vec3 point) {
    float distanceM = -point.z;
    if (distanceM < 350.) return color;
    vec3 ray = mat3(uViewToWorld) * normalize(point);
    vec3 p = uViewToWorld[3].xyz + ray * 2000.;
    float farWeight = smoothstep(350., 1750., distanceM);
    float band = 1. - smoothstep(95., 205., abs(p.y));
    float blur = farWeight * band;
    if (blur < .001) return color;

    // Low wind-blown sheets cover the gate more often than the domes.
    // Motion can stop entirely without losing optical depth or defocus.
    float wind = p.x - uTime * 12.;
    float drift = sin(wind * .019 + p.z * .013);
    float height = p.y + drift * 5. + sin(wind * .042 + p.y * .09) * 2.;
    float bank = 1. - smoothstep(10., 67., abs(height - 8.));
    float streak = sin(height * .32 + wind * .016 + drift * 2.);
    float dust = .09 + (.54 + .08 * streak + .08 * drift) * bank;
    vec2 wave = vec2(sin(p.y * .53 + uTime * 3. + drift), streak);
    vec2 scale = vec2(1. / uAspect, 1.) * blur;
    vec2 centre = vUv + wave * scale * .003 * uMirageStrength;

    // Gather both sides of the sky line, rejecting near silhouettes.
    // Radii are fractions of frame height, independent of supersampling.
    vec3 sum = vec3(0.);
    float weight = 0.;
    vec2 axis = vec2(1., 0.);
    for (int i = 0; i < HORIZON_SAMPLES; i++) {
        float r2 = (float(i) + .5) / float(HORIZON_SAMPLES);
        vec2 uv = centre + axis * sqrt(r2) * scale * vec2(.008, .0065);
        float w = smoothstep(300., 850., -readViewZ(uv)) * (1. - .82 * r2);
        sum += textureLod(tDiffuse, uv, 0.).rgb * w;
        weight += w;
        axis = mat2(-.73737, .67549, -.67549, -.73737) * axis;
    }
    vec3 blurred = weight > .001 ? sum / weight : color;
    return mix(color, mix(blurred, uMirageHazeColor, dust), blur);
}
`;
