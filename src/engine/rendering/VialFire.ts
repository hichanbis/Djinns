// Linear HDR colours for the glass vial and its sloshing molten liquid.
export const glassVertex = /* glsl */ `
  varying vec3 local, n, sight;
  void main() {
    local = position;
    n = normalMatrix * normal;
    vec4 view = modelViewMatrix * vec4(position, 1.);
    sight = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

export const glassFragment = /* glsl */ `
  varying vec3 local, n, sight;
  uniform float seconds;
  uniform vec3 liquidUp;
  void main() {
    vec3 normal = normalize(n);
    float facing = abs(dot(normal,normalize(sight)));
    float rim = pow(1.-facing, 2.);
    vec3 reflected = reflect(-normalize(sight),normal);
    float shine = smoothstep(.91,.97, dot(reflected,normalize(vec3(-.6,.38,.76))));
    // The fill line lags behind the bottle's roll. Offset the back
    // meniscus through the thick wall to give the liquid a visible depth.
    float level = dot(local,liquidUp) + .005*sin(seconds*19.+local.x*51.-local.z*35.);
    level -= .005*rim;
    float liquid = 1.-smoothstep(.011,.015,level);
    float back = 1.-smoothstep(.013,.023,level-.009*reflected.y);
    float hot = facing * exp(-abs(level+.014)*29.);
    vec3 molten = mix(vec3(.42,.004,.001),vec3(1.34,.079,.001),hot);
    molten += vec3(1.,.51,.05)*smoothstep(.66,.93,hot);
    molten += vec3(1.,.51,.05)*(1.-smoothstep(.0,.004,abs(level-.011)));
    vec3 glass = mix(vec3(.068,.023,.008),vec3(.39,.29,.21),normal.y*.5+.5);
    glass = mix(glass,vec3(.78,.087,.002),back);
    float stripe = smoothstep(.96,.995,reflected.x)*smoothstep(.6,.9,facing);
    vec3 colour = vec3(.91,.83,.62)*stripe + mix(glass,molten,liquid) + vec3(1.5,1.1,.8)*(shine+.36*rim);
    float outline = max(1.-smoothstep(.06,.32,facing),smoothstep(.045,.069,local.y)*.65);
    colour = mix(colour,vec3(.094,.026,.008),outline*(1.-shine));
    gl_FragColor = vec4(colour,clamp(.37+.26*back+.42*liquid+outline+rim+shine,0.,1.));
    #include <colorspace_fragment>
  }
`;
