import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export interface LocalHeat {
  head: THREE.Vector3;
  tail: THREE.Vector3;
  radius: number;
  strength: number;
}

export interface DjinnsPostPipelineOptions {
  localHeat?: LocalHeat;
  compactRendering?: boolean;
  reducedMotion?: boolean;
  bloomThreshold?: number;
  bloomStrength?: number;
  bloomRadius?: number;
  creaseOpacity?: number;
  contactAoStrength?: number;
  mirageStrength?: number;
}

const CREASE_AO_VERTEX = /* glsl */`
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`;

function buildCreaseAoFragment(aoSamples: number): string {
  return /* glsl */`
#include <packing>

uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec2 uTexelSize;
uniform float uCameraNear;
uniform float uCameraFar;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uCreaseOpacity;
uniform float uAoStrength;
uniform float uTime;
uniform float uMirageStrength;
uniform vec4 uHeat;
uniform vec2 uHeatTail;
uniform vec3 uCreaseInkColor;
uniform vec3 uAoTintColor;
uniform vec3 uMirageHazeColor;

varying vec2 vUv;

float readViewZ( vec2 uv ) {
	float d = textureLod( tDepth, clamp( uv, vec2( 0.0005 ), vec2( 0.9995 ) ), 0.0 ).x;
	return perspectiveDepthToViewZ( d, uCameraNear, uCameraFar );
}

float readFarMask( vec2 uv ) {
	float d = textureLod( tDepth, clamp( uv, vec2( 0.0005 ), vec2( 0.9995 ) ), 0.0 ).x;
	if ( d >= 0.9999 ) return 1.0;
	float dist = -perspectiveDepthToViewZ( d, uCameraNear, uCameraFar );
	return smoothstep( 260.0, 950.0, dist );
}

vec3 viewPosFromDepth( vec2 uv, float viewZ ) {
	vec2 ndc = uv * 2.0 - 1.0;
	return vec3( ndc.x * ( -viewZ ) * uTanHalfFov * uAspect, ndc.y * ( -viewZ ) * uTanHalfFov, viewZ );
}

vec3 reconstructNormal( vec2 uv, float zc, vec3 pc ) {
	float zl = readViewZ( uv - vec2( uTexelSize.x, 0.0 ) );
	float zr = readViewZ( uv + vec2( uTexelSize.x, 0.0 ) );
	float zd = readViewZ( uv - vec2( 0.0, uTexelSize.y ) );
	float zu = readViewZ( uv + vec2( 0.0, uTexelSize.y ) );

	vec3 pl = viewPosFromDepth( uv - vec2( uTexelSize.x, 0.0 ), zl );
	vec3 pr = viewPosFromDepth( uv + vec2( uTexelSize.x, 0.0 ), zr );
	vec3 pd = viewPosFromDepth( uv - vec2( 0.0, uTexelSize.y ), zd );
	vec3 pu = viewPosFromDepth( uv + vec2( 0.0, uTexelSize.y ), zu );

	vec3 dPdx = abs( zr - zc ) < abs( zc - zl ) ? ( pr - pc ) : ( pc - pl );
	vec3 dPdy = abs( zu - zc ) < abs( zc - zd ) ? ( pu - pc ) : ( pc - pd );

	vec3 n = cross( dPdx, dPdy );
	float len = length( n );
	return len > 1e-6 ? ( n / len ) : vec3( 0.0, 0.0, 1.0 );
}

float readMirageWeight( vec2 uv ) {
	float d = textureLod( tDepth, clamp( uv, vec2( 0.0005 ), vec2( 0.9995 ) ), 0.0 ).x;
	if ( d >= 0.9999 ) return 0.0;
	float dist = -perspectiveDepthToViewZ( d, uCameraNear, uCameraFar );
	return smoothstep( 320.0, 1250.0, dist );
}

void main() {
	vec4 base = texture2D( tDiffuse, vUv );
	float rawDepth = texture2D( tDepth, vUv ).x;

	float zc = rawDepth >= 0.9999 ? -uCameraFar : perspectiveDepthToViewZ( rawDepth, uCameraNear, uCameraFar );
	float dist = -zc;

	// A narrow wake in flight, then a rising plume. Displace only the
	// colour lookup. Depth, silhouettes and HUD anchors stay untouched.
	if ( uHeat.w > 0. ) {
		vec2 aspect = vec2(uAspect,1.);
		vec2 p = (vUv-uHeat.xy)*aspect;
		vec2 axis = (uHeatTail-uHeat.xy)*aspect;
		float along = clamp(dot(p,axis)/max(dot(axis,axis),.000001),0.,1.);
		float r = length(p-axis*along)/uHeat.z;
		if ( r < 1. ) {
			float wave = sin(p.y*254.-uTime*25.+sin(p.x*95.+uTime*12.)*2.);
			vec2 ripple = vec2(wave,cos(p.x*209.-uTime*16.+wave)*.46);
			float strength = uHeat.w*(1.-smoothstep(.2,1.,r))*(1.-along*.86);
			base = textureLod(tDiffuse, vUv+ripple*strength*uTexelSize, 0.);
		}
	}

	// Distant desert mirage heat-haze distortion & atmospheric softening (e.g. Bala skyline at ~2 km),
	// including sky halo pixels directly bordering distant silhouettes so towers/domes shimmer into the sky.
	float centerFar = rawDepth >= 0.9999 ? 0.0 : smoothstep( 320.0, 1250.0, dist );
	float mirageMask = centerFar;
	if ( rawDepth >= 0.9999 && uMirageStrength > 0.001 ) {
		vec2 haloX = vec2( uTexelSize.x * 5.5, 0.0 );
		vec2 haloY = vec2( 0.0, uTexelSize.y * 4.5 );
		float neighFar = max(
			max( readMirageWeight( vUv + haloX ), readMirageWeight( vUv - haloX ) ),
			max( readMirageWeight( vUv + haloY ), readMirageWeight( vUv - haloY ) )
		);
		mirageMask = neighFar;
	}
	mirageMask *= uMirageStrength;

	if ( mirageMask > 0.002 ) {
		float waveA = sin( vUv.y * 195.0 - uTime * 3.6 + sin( vUv.x * 32.0 + uTime * 1.1 ) * 1.9 );
		float waveB = sin( vUv.y * 380.0 - uTime * 5.8 + vUv.x * 68.0 );
		float waveC = cos( vUv.y * 135.0 - uTime * 2.8 + vUv.x * 39.0 );
		vec2 refractOff = vec2(
			( waveA * 0.68 + waveB * 0.32 ) * uTexelSize.x * 6.2,
			( waveC * 0.65 + waveB * 0.35 ) * uTexelSize.y * 3.6
		) * mirageMask;
		vec2 sampleCenter = clamp( vUv + refractOff, vec2( 0.001 ), vec2( 0.999 ) );
		if ( readFarMask( sampleCenter ) < 0.35 ) {
			sampleCenter = vUv;
		}
		// Depth-guarded multi-tap atmospheric blur softens sharp distant silhouettes into heat haze.
		float blurPx = ( 1.85 + 2.35 * mirageMask );
		vec2 bx = vec2( uTexelSize.x * blurPx, 0.0 );
		vec2 by = vec2( 0.0, uTexelSize.y * blurPx * 1.2 );
		vec3 acc = texture2D( tDiffuse, sampleCenter ).rgb * 1.6;
		float wSum = 1.6;
		vec2 taps[8];
		taps[0] = sampleCenter + bx;
		taps[1] = sampleCenter - bx;
		taps[2] = sampleCenter + by;
		taps[3] = sampleCenter - by;
		taps[4] = sampleCenter + ( bx + by ) * 1.35;
		taps[5] = sampleCenter + ( bx - by ) * 1.35;
		taps[6] = sampleCenter + ( -bx + by ) * 1.35;
		taps[7] = sampleCenter + ( -bx - by ) * 1.35;
		for ( int i = 0; i < 8; i++ ) {
			vec2 tuv = clamp( taps[i], vec2( 0.001 ), vec2( 0.999 ) );
			float fw = readFarMask( tuv );
			if ( fw > 0.25 ) {
				float wt = ( i < 4 ? 1.0 : 0.72 ) * fw;
				acc += texture2D( tDiffuse, tuv ).rgb * wt;
				wSum += wt;
			}
		}
		vec3 mirageColor = acc / wSum;
		float shimmerVeil = ( 0.18 + 0.07 * ( 0.5 + 0.5 * waveA ) ) * centerFar * uMirageStrength;
		mirageColor = mix( mirageColor, uMirageHazeColor, clamp( shimmerVeil, 0.0, 0.40 ) );
		gl_FragColor = vec4( mix( base.rgb, mirageColor, clamp( mirageMask, 0.0, 1.0 ) ), base.a );
		return;
	}

	// Skip sky / far background pixels that do not write depth.
	if ( rawDepth >= 0.9999 ) {
		gl_FragColor = base;
		return;
	}

	vec3 pc = viewPosFromDepth( vUv, zc );
	vec3 nc = reconstructNormal( vUv, zc, pc );

	// Distance fade so distant horizon dunes stay smooth and painterly.
	float nearMask = 1.0 - smoothstep( 14.0, 68.0, dist );

	// 1) Depth/Normal Crease Outlines for environment sandstone strata, cliffs & props
	vec2 offX = vec2( uTexelSize.x * 1.15, 0.0 );
	vec2 offY = vec2( 0.0, uTexelSize.y * 1.15 );

	float zl = readViewZ( vUv - offX );
	float zr = readViewZ( vUv + offX );
	float zd = readViewZ( vUv - offY );
	float zu = readViewZ( vUv + offY );

	float grazing = max( abs( nc.z ), 0.24 );
	float depthLap = ( abs( zl + zr - 2.0 * zc ) + abs( zd + zu - 2.0 * zc ) ) / max( dist * 0.085 / grazing, 0.04 );
	float depthEdge = smoothstep( 0.85, 1.65, depthLap );

	vec3 nl = reconstructNormal( vUv - offX, zl, viewPosFromDepth( vUv - offX, zl ) );
	vec3 nr = reconstructNormal( vUv + offX, zr, viewPosFromDepth( vUv + offX, zr ) );
	vec3 nd = reconstructNormal( vUv - offY, zd, viewPosFromDepth( vUv - offY, zd ) );
	vec3 nu = reconstructNormal( vUv + offY, zu, viewPosFromDepth( vUv + offY, zu ) );

	float relDiffX = abs( zr - zl ) / max( dist, 0.5 );
	float relDiffY = abs( zu - zd ) / max( dist, 0.5 );
	float normalCreaseX = ( 1.0 - max( dot( nl, nr ), 0.0 ) ) * ( 1.0 - smoothstep( 0.06, 0.18, relDiffX ) );
	float normalCreaseY = ( 1.0 - max( dot( nd, nu ), 0.0 ) ) * ( 1.0 - smoothstep( 0.06, 0.18, relDiffY ) );
	float normalEdge = smoothstep( 0.22, 0.48, max( normalCreaseX, normalCreaseY ) );

	float crease = max( depthEdge * 0.75, normalEdge ) * nearMask * uCreaseOpacity;

	// 2) Screen-space Contact AO (warm umber grounding for boots, hooves & rocks)
	float ao = 0.0;
	if ( nearMask > 0.01 && uAoStrength > 0.001 ) {
		float worldRadius = 0.36;
		float screenRadiusPx = clamp( ( worldRadius / max( dist * uTanHalfFov, 0.1 ) ) * ( 0.5 / max( uTexelSize.y, 1e-5 ) ), 2.0, 18.0 );
		float noiseAngle = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) * 6.2831853;
		float occlusion = 0.0;

		const int SAMPLE_COUNT = ${aoSamples};
		for ( int i = 0; i < SAMPLE_COUNT; i++ ) {
			float fi = ( float( i ) + 0.5 ) / float( SAMPLE_COUNT );
			float angle = float( i ) * 2.3999632 + noiseAngle;
			float radius = sqrt( fi ) * screenRadiusPx;
			vec2 sampleUv = vUv + vec2( cos( angle ), sin( angle ) ) * radius * uTexelSize;
			float sz = readViewZ( sampleUv );
			vec3 sp = viewPosFromDepth( sampleUv, sz );
			vec3 diff = sp - pc;
			float dLen = length( diff );
			if ( dLen > 0.015 && dLen < worldRadius * 1.45 ) {
				float ndotd = dot( nc, diff / dLen );
				float rangeWeight = 1.0 - smoothstep( worldRadius * 0.45, worldRadius * 1.45, dLen );
				occlusion += max( 0.0, ndotd - 0.14 ) * rangeWeight;
			}
		}
		ao = clamp( ( occlusion / float( SAMPLE_COUNT ) ) * 2.15 * uAoStrength * nearMask, 0.0, 0.52 );
	}

	// Preserve HDR emissive/spark brightness so selective bloom is never darkened by crease ink or AO.
	float luma = dot( base.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	float hdrPreserve = 1.0 - smoothstep( 0.86, 1.12, luma );

	vec3 color = base.rgb * mix( vec3( 1.0 ), uAoTintColor, ao * hdrPreserve );
	// Darken-only crease ink ensures dark hair and black cloth are never lightened by tan ink.
	vec3 inkTarget = min( color, uCreaseInkColor );
	color = mix( color, inkTarget, clamp( crease * hdrPreserve, 0.0, 0.55 ) );

	gl_FragColor = vec4( color, base.a );
}
`;
}

/**
 * Combined screen-space Depth/Normal Crease Outlines + Contact AO pass operating directly
 * on the main linear HDR render target and its 32-bit Float DepthTexture (zero extra scene pass).
 */
export class DjinnsCreaseAoPass extends Pass {
  private readonly projected = new THREE.Vector3();
  private readonly localHeat?: LocalHeat;
  public readonly material: THREE.ShaderMaterial;
  private readonly fsQuad: FullScreenQuad;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    options: { compactRendering: boolean; creaseOpacity: number; contactAoStrength: number; mirageStrength: number; localHeat?: LocalHeat },
  ) {
    super();
    this.needsSwap = true;
    this.localHeat = options.localHeat;

    const aoSamples = options.compactRendering ? 4 : 8;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
        uCameraNear: { value: camera.near },
        uCameraFar: { value: camera.far },
        uTanHalfFov: { value: Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) },
        uAspect: { value: camera.aspect },
        uCreaseOpacity: { value: options.creaseOpacity },
        uAoStrength: { value: options.contactAoStrength },
        uTime: { value: 0 },
        uMirageStrength: { value: options.mirageStrength },
        uHeat: { value: new THREE.Vector4(0, 0, 0, 0) },
        uHeatTail: { value: new THREE.Vector2() },
        uCreaseInkColor: { value: new THREE.Color(0.11, 0.075, 0.058) },
        uAoTintColor: { value: new THREE.Color(0.46, 0.34, 0.28) },
        uMirageHazeColor: { value: new THREE.Color(0.95, 0.80, 0.62) },
      },
      vertexShader: CREASE_AO_VERTEX,
      fragmentShader: buildCreaseAoFragment(aoSamples),
      depthTest: false,
      depthWrite: false,
    });
    this.fsQuad = new FullScreenQuad(this.material);
  }

  public override setSize(width: number, height: number): void {
    this.material.uniforms.uTexelSize.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  public override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    this.material.uniforms.tDepth.value = readBuffer.depthTexture;
    this.material.uniforms.uTexelSize.value.set(
      1 / Math.max(1, readBuffer.width),
      1 / Math.max(1, readBuffer.height),
    );
    this.material.uniforms.uCameraNear.value = this.camera.near;
    this.material.uniforms.uCameraFar.value = this.camera.far;
    this.material.uniforms.uTanHalfFov.value = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    this.material.uniforms.uAspect.value = this.camera.aspect;
    const heat = this.localHeat;
    const uniform = this.material.uniforms.uHeat.value;
    uniform.w = 0;
    if (heat && heat.strength > 0) {
      const p = this.projected.copy(heat.head).applyMatrix4(this.camera.matrixWorldInverse);
      if (-p.z > this.camera.near) {
        const radius = heat.radius / (-2 * p.z * this.material.uniforms.uTanHalfFov.value);
        p.applyMatrix4(this.camera.projectionMatrix);
        uniform.set(.5 + p.x * .5, .5 + p.y * .5, radius, heat.strength);
        p.copy(heat.tail).project(this.camera);
        this.material.uniforms.uHeatTail.value.set(.5 + p.x * .5, .5 + p.y * .5);
      }
    }

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this.fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
      this.fsQuad.render(renderer);
    }
  }

  public override dispose(): void {
    this.material.dispose();
    this.fsQuad.dispose();
  }
}

const WarmColorGradeShader = {
  name: 'DjinnsWarmColorGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uWarmLift: { value: new THREE.Vector3(1.018, 1.002, 0.989) },
    uShadowBalance: { value: new THREE.Vector3(0.91, 0.985, 1.15) },
    uSaturation: { value: 1.025 },
    uContrast: { value: 1.018 },
  },
  vertexShader: /* glsl */`
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}
`,
  fragmentShader: /* glsl */`
uniform sampler2D tDiffuse;
uniform vec3 uWarmLift;
uniform vec3 uShadowBalance;
uniform float uSaturation;
uniform float uContrast;
varying vec2 vUv;

void main() {
	vec4 texel = texture2D( tDiffuse, vUv );
	vec3 color = max( texel.rgb, vec3( 0.0 ) );

	float luma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	float highlightWeight = smoothstep( 0.14, 0.65, luma );
	vec3 gradeTint = mix( uShadowBalance, uWarmLift, highlightWeight );
	color *= gradeTint;

	// Subtle vibrance & S-contrast in linear space prior to ACES Filmic OutputPass.
	float gradedLuma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	color = max( mix( vec3( gradedLuma ), color, uSaturation ), vec3( 0.0 ) );
	color = max( ( color - 0.18 ) * uContrast + 0.18, vec3( 0.0 ) );

	gl_FragColor = vec4( color, texel.a );
}
`,
};

/**
 * Full JRPG post-processing stack for Djinns:
 * RenderPass (linear HDR + Float DepthTexture) -> DjinnsCreaseAoPass (decor creases + Contact AO)
 * -> UnrealBloomPass (selective HDR >= 0.92) -> Warm desert color grading -> OutputPass (ACES + sRGB).
 */
export class DjinnsPostPipeline {
  public readonly composer: EffectComposer;
  public readonly renderPass: RenderPass;
  public readonly creaseAoPass: DjinnsCreaseAoPass;
  public readonly bloomPass: UnrealBloomPass;
  public readonly colorGradePass: ShaderPass;
  public readonly outputPass: OutputPass;
  public readonly compactRendering: boolean;
  public readonly reducedMotion: boolean;
  public readonly samples: number;
  private elapsedTime = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    options: DjinnsPostPipelineOptions = {},
  ) {
    this.compactRendering = options.compactRendering ?? false;
    this.reducedMotion = options.reducedMotion ?? false;
    this.samples = this.compactRendering ? 0 : 4;

    const size = renderer.getSize(new THREE.Vector2());
    const pixelRatio = renderer.getPixelRatio();
    const width = Math.max(1, Math.round(size.width || 1280));
    const height = Math.max(1, Math.round(size.height || 720));
    const rtWidth = Math.max(1, Math.round(width * pixelRatio));
    const rtHeight = Math.max(1, Math.round(height * pixelRatio));

    const depthTexture = new THREE.DepthTexture(rtWidth, rtHeight, THREE.FloatType);
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;

    const renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture,
      samples: this.samples,
    });
    renderTarget.texture.name = 'DjinnsPostPipeline.rt1';

    this.composer = new EffectComposer(renderer, renderTarget);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.creaseAoPass = new DjinnsCreaseAoPass(camera, {
      compactRendering: this.compactRendering,
      creaseOpacity: options.creaseOpacity ?? 0.28,
      contactAoStrength: options.contactAoStrength ?? (this.compactRendering ? 0.52 : 0.68),
      mirageStrength: options.mirageStrength ?? 1.0,
      localHeat: this.reducedMotion ? undefined : options.localHeat,
    });
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      options.bloomStrength ?? (this.compactRendering ? 0.30 : 0.38),
      options.bloomRadius ?? 0.32,
      options.bloomThreshold ?? 0.92,
    );
    this.colorGradePass = new ShaderPass(WarmColorGradeShader);
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.creaseAoPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.colorGradePass);
    this.composer.addPass(this.outputPass);
  }

  public setSize(width: number, height: number, pixelRatio?: number): void {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    if (pixelRatio !== undefined) {
      this.composer.setPixelRatio(pixelRatio);
    }
    this.composer.setSize(safeWidth, safeHeight);
  }

  public render(dt?: number): void {
    if (!this.reducedMotion && dt && dt > 0) {
      this.elapsedTime += dt;
      this.creaseAoPass.material.uniforms.uTime.value = this.elapsedTime;
    }
    this.composer.render(dt);
  }

  public dispose(): void {
    this.creaseAoPass.dispose();
    this.bloomPass.dispose();
    this.colorGradePass.dispose();
    this.outputPass.dispose();
    this.composer.renderTarget1.depthTexture?.dispose();
    this.composer.renderTarget2.depthTexture?.dispose();
    this.composer.dispose();
  }
}
