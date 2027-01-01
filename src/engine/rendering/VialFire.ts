// Linear HDR colours. Keep white confined to glints and the ignition flash.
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

export const effectVertex = /* glsl */ `
  varying vec2 coord;
  void main(){
    coord = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }
`;

const fire = /* glsl */ `
  uniform float age, boost, seconds;
  varying vec2 coord;

  // Continuous noise in moving flame coordinates. Warp the large rolls
  // before adding the smaller eddies so the rim breaks into curling tips.
  float hash(vec2 p){
    vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float vialNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float eddies(vec2 p) {
    mat2 turn = mat2(1.62,1.41,-1.41,1.62);
    float v = vialNoise(p)*.57;
    p = turn*p + 9.7;
    v += .29*vialNoise(p);
    return v + .14*vialNoise(turn*p);
  }
  vec3 heat(float v) {
    vec3 colour = mix(vec3(.26,.003,.001),vec3(1.14,.033,.001),smoothstep(.0,.25,v));
    colour = mix(colour,vec3(1.72,.29,.003),smoothstep(.28,.52,v));
    return mix(colour,vec3(2.8,1.46,.31),smoothstep(.65,1.05,v));
  }
`;

export const wakeFragment = /* glsl */ `
  varying vec2 coord;
  uniform float age, seconds, boost;
  void main() {
    float x = coord.x, y = coord.y*2.-1.;
    float stroke = 0.;
    // Separate hairlines catch the light briefly as the wrist turns.
    for(int i=0;i<3;i++) {
      float id = float(i);
      float bend = sin(x*3.1+id*2.35+seconds*4.);
      float offset = (.13+.48*x)*bend;
      float d = y-offset;
      float aa = max(fwidth(d),.015);
      float w = (.035-.009*id)*(1.-x*x);
      float line = 1.-smoothstep(0.,w+aa,abs(d));
      float taper = smoothstep(.01,.13+.08*id,x)*(1.-smoothstep(.42-.1*id,1.-.12*id,x));
      stroke += line*min(1.,2.*w/aa)*taper;
    }
    float whip = 1.-smoothstep(-.5,-.32,age);
    vec3 tint = mix(vec3(1.,.72,.41),vec3(1.54,.56,.11),whip+boost*.15);
    gl_FragColor = vec4(tint, min(.82,stroke*(.69+.22*whip))*(1.-smoothstep(0.,.11,age)));
    #include <colorspace_fragment>
  }
`;

export const auraFragment = fire + /* glsl */ `
  void main() {
    vec2 p = coord*2.-1.;
    float r = length(p);
    float a = atan(p.y,p.x);
    float pulse = .9+.1*sin(seconds*19.);
    float halo = (1.-smoothstep(.05,.96,r))*exp(-r*2.)*pulse;
    float glint = pow(abs(cos(a*2.+seconds)),18.) * exp(-r*6.);
    float swirl = .53 + .11*sin(3.*a-seconds*9.+r*5.);
    float arc = (1.-smoothstep(.0,.055,abs(r-swirl)))*max(.0,sin(3.*a-seconds*9.));
    float alpha = halo*.8 + glint*.26 + boost*arc;
    gl_FragColor = vec4(vec3(1.6,.14,.01)+boost*vec3(.55,.41,.035),min(.9,alpha));
    #include <colorspace_fragment>
  }
`;

// Short pressure flash and fine arcs in front of the 3D splash.
export const detonationFragment = fire + /* glsl */ `
  void main() {
    vec2 p = coord*2.-1.;
    float r = length(p);
    float a = atan(p.y,p.x);
    float flash = exp(-age*23.);
    float expansion = 1.-exp(-age*9.);
    float halo = exp(-r*6.)*(1.-smoothstep(.13,.5,age));
    float flare = exp(-abs(p.y+.14*p.x)*49.-abs(p.x)*3.);
    float rays = pow(max(0.,cos(11.*a+sin(7.*a)*2.)),26.)*exp(-r*3.5);
    float arcs = 0.;
    for(int i=0;i<2;i++) {
      float side = i==0 ? -1. : 1.;
      vec2 uv = vec2(p.x,(p.y+side*p.x*.42)*2.65);
      float angle = atan(uv.y,uv.x);
      float taper = pow(max(0.,cos(angle*2.+side*(age*8.+.8))),2.);
      float line = length(uv)-(.16+expansion*(.54+.05*side))+.04*sin(angle*3.+age*9.);
      arcs += taper*exp(-abs(line)*62.);
    }
    float streak = arcs*(1.-smoothstep(.1,.4,age));
    vec3 color = vec3(1.48,.21,.006)*(.52*halo+1.6*streak)
               + vec3(2.4,.84,.11)*flash*(halo+flare+rays);
    gl_FragColor = vec4(color,1.-smoothstep(.78,.97,r));
    #include <colorspace_fragment>
  }
`;

export const splashVertex = /* glsl */ `
  attribute vec3 fuel;
  varying vec3 surface, params;
  varying float facing;
  uniform float age;
  void main() {
    // fuel.x is the seed, y the burn progress and z the shape (0-2).
    params = fuel;
    float seed = fuel.x;
    float rise = .5+.5*position.y;
    float phase = age*13.+seed*21.;
    vec3 q = position;
    float roll = sin(phase+q.y*5.+q.z*3.)*cos(q.x*4.-q.z*3.+phase*.6);
    q *= 1.+.14*roll;
    if(fuel.z < .5) {
      // A curling, scalloped edge on each expanding pocket of fire.
      q.y += .29*rise*sin(q.x*7.+phase);
      q.x += .24*rise*cos(phase+q.z*4.);
    } else if(fuel.z < 1.5) {
      // A stretched drop with a hook and a thin stream trailing it.
      q.xz *= .24+rise*rise;
      q.x += .64*sin(rise*3.14+seed)*sin(phase*.4);
    } else {
      q.xz *= 1.2-rise;
      q.x += rise*(.46*sin(phase*1.6-q.y*4.)+.32*sin(phase));
      q.y += rise*.3*cos(q.z*6.+phase);
    }
    surface = position;
    mat3 axes = mat3(instanceMatrix);
    vec3 n = normalMatrix * axes * (normal / vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2])));
    vec4 view = modelViewMatrix * instanceMatrix * vec4(q,1.);
    facing = abs(dot(normalize(n),normalize(view.xyz)));
    gl_Position = projectionMatrix * view;
  }
`;

export const splashFragment = fire + /* glsl */ `
  varying vec3 surface, params;
  varying float facing;
  void main() {
    float t = params.y;
    vec2 uv = surface.xy*vec2(2.4,1.65)+surface.z*.67+params.x*47.;
    uv.y -= age*4.4;
    float grain = eddies(uv+vialNoise(uv*1.35)*.8);
    float roll = (grain-.49)*.84;
    float edge = facing+roll;
    float ember = smoothstep(.55,.96,t);
    float density = edge+.16-ember*.97;
    if(abs(params.z-1.) > .5) density -= smoothstep(.36,.8,t)*(.9-grain)*1.12;
    if(density<.0) discard;
    float temperature = -.09+.81*facing+roll-.38*t-.21*surface.y;
    float smoke = 0.;
    if(params.z < .5){
      temperature += .18-.46*t + .18*(1.-smoothstep(.08,.51,t));
      smoke = smoothstep(.4,.83,t+.25*(1.-facing)-.14*grain);
    } else if(params.z < 1.5) {
      temperature += .015;
    } else {
      temperature -= .22*surface.y;
    }
    // Stepped orange and yellow bands keep the silhouettes distinct in full sun.
    vec3 color = heat(temperature);
    color = mix(vec3(.22,.009,.001),color,smoothstep(.06,.32,edge));
    color = mix(color,vec3(.068,.037,.026)*(.55+grain+facing*.6),smoke);
    float alpha = (1.-.58*smoke)*(1.-smoothstep(.72,1.,t))*smoothstep(.0,.11,density);
    gl_FragColor = vec4(color,alpha);
    #include <colorspace_fragment>
  }
`;
