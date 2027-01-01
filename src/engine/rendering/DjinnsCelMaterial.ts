import { addEyeShading, type EyeSurface } from './EyeShading';
import * as THREE from 'three';

export interface DjinnsCelMaterialOptions extends THREE.MeshToonMaterialParameters {
  roughness?: number;
  metalness?: number;
  roughnessMap?: THREE.Texture | null;
  shadowTint?: THREE.ColorRepresentation;
  shadowFloor?: number;
  rimColor?: THREE.ColorRepresentation;
  rimIntensity?: number;
  focusRimBoost?: number;
  faceSoften?: number;
  faceRadius?: number;
}

export interface DjinnsCelUniforms {
  uCelRoughness: { value: number };
  uCelMetalness: { value: number };
  uCelRoughnessMap: { value: THREE.Texture | null };
  uShadowTint: { value: THREE.Color };
  uShadowFloor: { value: number };
  uRimColor: { value: THREE.Color };
  uRimIntensity: { value: number };
  uFocusRimBoost: { value: number };
  uFaceSoften: { value: number };
  uFaceCenterView: { value: THREE.Vector3 };
  uFaceRadius: { value: number };
}

interface HeadRigCacheEntry {
  head: THREE.Bone | null;
  neck: THREE.Bone | null;
}

const headRigCache = new WeakMap<THREE.Skeleton, HeadRigCacheEntry>();
const _headWorld = new THREE.Vector3();
const _neckWorld = new THREE.Vector3();
const _headUp = new THREE.Vector3();

function findHumanoidHeadBones(skeleton: THREE.Skeleton): HeadRigCacheEntry {
  let cached = headRigCache.get(skeleton);
  if (cached !== undefined) return cached;

  // Case-sensitive lookup intentionally excludes lowercase camel 'head'.
  const head = skeleton.getBoneByName('mixamorigHead') ?? skeleton.getBoneByName('Head') ?? null;
  const neck = skeleton.getBoneByName('mixamorigNeck') ?? skeleton.getBoneByName('Neck') ?? null;
  cached = { head, neck };
  headRigCache.set(skeleton, cached);
  return cached;
}

const TOON_PARS_REPLACEMENT = /* glsl */`
varying vec3 vViewPosition;
#ifdef DJINNS_USE_ROUGHNESSMAP
	varying vec2 vDjinnsUv;
	uniform sampler2D uCelRoughnessMap;
#endif
uniform float uCelRoughness;
uniform float uCelMetalness;
uniform vec3 uShadowTint;
uniform float uShadowFloor;
uniform vec3 uRimColor;
uniform float uRimIntensity;
uniform float uFocusRimBoost;
uniform float uFaceSoften;
uniform vec3 uFaceCenterView;
uniform float uFaceRadius;

struct ToonMaterial {
	vec3 diffuseColor;
	float roughness;
	float metalness;
	float faceMask;
};

void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {

	float nl = dot( geometryNormal, directLight.direction );
	float halfNl = nl * 0.5 + 0.5;
	float fw = clamp( fwidth( halfNl ) * 1.15, 0.008, 0.075 );

	// One designed terminator over a continuous form gradient. A wider,
	// warmer transition on faces keeps the eyes legible against backlight.
	float edge = 0.52 - material.faceMask * 0.045;
	float width = max(fw, mix(0.028, 0.075, material.faceMask));
	float lightShape = smoothstep(edge - width, edge + width, halfNl);
	vec3 shade = mix(uShadowTint * 0.36, vec3(0.44, 0.30, 0.32), material.faceMask);
	vec3 halftone = mix(shade, vec3(0.86, 0.83, 0.79), lightShape);
	vec3 toonRamp = halftone * (0.72 + 0.5 * halfNl);
	toonRamp += vec3(0.085, 0.027, 0.013) * (1.0 - smoothstep(0.0, 0.11, abs(halfNl - edge)));

	reflectedLight.directDiffuse += directLight.color * toonRamp * BRDF_Lambert( material.diffuseColor );

	// Directional warm Fresnel rim light aligned to sun-lit silhouette
	if ( uRimIntensity > 0.001 ) {
		float fresnel = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
		float rimFw = clamp( fwidth( fresnel ) * 1.3, 0.02, 0.12 );
		float rimBand = smoothstep( 0.78 - rimFw, 0.78 + rimFw, fresnel );
		float lightAlign = smoothstep( -0.20, 0.55, nl );
		float faceAtten = mix( 1.0, 0.45, material.faceMask );
		reflectedLight.directDiffuse += directLight.color * RECIPROCAL_PI * uRimColor * ( rimBand * lightAlign * faceAtten * uRimIntensity );
	}

	// GGX distribution and height-correlated Smith visibility. Retain the
	// graphic highlight edge on polished metal without pinpricks on fabric.
	float gloss = 1. - material.roughness;
	float nv = saturate(dot(geometryNormal, geometryViewDir));
	vec3 halfDir = normalize(directLight.direction + geometryViewDir);
	float nh = saturate(dot(geometryNormal, halfDir));
	float a2 = pow4(max(material.roughness, .24));
	float distribution = RECIPROCAL_PI * a2 / pow2(1. + (a2 - 1.) * nh * nh);
	float nlPos = saturate(nl);
	float gv = nlPos * sqrt(a2 + (1. - a2) * nv * nv);
	float gl = nv * sqrt(a2 + (1. - a2) * nlPos * nlPos);
	float visibility = .5 / max(gv + gl, .0001);
	vec3 f0 = mix(vec3(.04), material.diffuseColor, material.metalness);
	vec3 fresnel = F_Schlick(f0, 1., saturate(dot(geometryViewDir, halfDir)));
	float lobe = distribution * visibility * nlPos;
	float glint = smoothstep(.5, .85, lobe) * material.metalness;
	vec3 specular = fresnel * (lobe * .68 + glint * .30);
	specular *= smoothstep(.08, .55, gloss) * (1. - .75 * material.faceMask);
	reflectedLight.directSpecular += directLight.color * specular / (1. + specular);

}

void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {

	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );

	// Reflect the scene's sky and sand hemispheres even on the shaded side.
	vec3 reflected = reflect(-geometryViewDir, geometryNormal);
	vec3 radiance = getIndirectLightRadiance(reflected, geometryNormal, material.roughness);
	float nv = saturate(dot(geometryNormal, geometryViewDir));
	vec3 f0 = mix(vec3(.04), material.diffuseColor, material.metalness);
	vec3 fresnel = F_Schlick(f0, 1. - material.roughness, nv);
	reflectedLight.indirectSpecular += radiance * fresnel * (1. - material.roughness * .7)
		* (.1 + 1.32 * material.metalness);

}

#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon
`;

const FACE_SOFTEN_SNIPPET = /* glsl */`
	#include <normal_fragment_maps>
	float djinnsFaceMask = 0.0;
	if ( uFaceSoften > 0.001 ) {
		vec3 toHeadFrag = ( -vViewPosition ) - uFaceCenterView;
		float headDist = length( toHeadFrag );
		djinnsFaceMask = 1.0 - smoothstep( uFaceRadius * 0.62, uFaceRadius * 1.28, headDist );
		if ( djinnsFaceMask > 0.001 ) {
			vec3 proxyNormal = normalize( toHeadFrag + vec3( 0.0, 0.02, 0.055 ) );
			vec3 mapDetail = normal - nonPerturbedNormal;
			normal = normalize( mix( nonPerturbedNormal, proxyNormal, uFaceSoften * djinnsFaceMask ) + mapDetail * ( 1.0 - 0.55 * uFaceSoften * djinnsFaceMask ) );
		}
	}
`;

const TOON_MATERIAL_INIT_REPLACEMENT = /* glsl */`
	ToonMaterial material;
	material.diffuseColor = diffuseColor.rgb;
	material.roughness = uCelRoughness;
	material.metalness = uCelMetalness;
	material.faceMask = djinnsFaceMask;
	#ifdef DJINNS_USE_ROUGHNESSMAP
		#ifdef USE_MAP
			vec2 djinnsRoughUv = vMapUv;
		#elif defined( USE_NORMALMAP )
			vec2 djinnsRoughUv = vNormalMapUv;
		#else
			vec2 djinnsRoughUv = vDjinnsUv;
		#endif
		vec4 mrSample = texture2D( uCelRoughnessMap, djinnsRoughUv );
		material.roughness = clamp( material.roughness * mrSample.g, 0.04, 1.0 );
		material.metalness = clamp( material.metalness * mrSample.b, 0.0, 1.0 );
	#endif
`;

const OUTGOING_LIGHT_TARGET = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';
const OUTGOING_LIGHT_REPLACEMENT = /* glsl */`
	vec3 baseDiffuseLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse)
		* (1. - .75 * material.metalness);
	vec3 albedoFloor = max( diffuseColor.rgb, vec3( 0.048, 0.038, 0.044 ) );
	vec3 minChromaticShadow = albedoFloor * uShadowTint * uShadowFloor;
	baseDiffuseLight = max( baseDiffuseLight, minChromaticShadow );
	// Preserve the folds of dark fabrics through the filmic toe. Weight the
	// cool skylight by albedo so black ink and facial features stay dark.
	float cloth = 1.0 - smoothstep(0.01, 0.18, dot(diffuseColor.rgb, vec3(0.25, 0.60, 0.15)));
	baseDiffuseLight += sqrt(max(diffuseColor.rgb, vec3(0.0))) * vec3(0.077, 0.088, 0.12) * cloth;
	baseDiffuseLight += diffuseColor.rgb * vec3(0.18, 0.13, 0.1) * djinnsFaceMask;

	// Soft rational shoulder keeps non-emissive sunlit diffuse below the 0.92 selective HDR bloom threshold.
	float diffPeak = max( baseDiffuseLight.r, max( baseDiffuseLight.g, baseDiffuseLight.b ) );
	if ( diffPeak > 0.72 ) {
		float excess = diffPeak - 0.72;
		float compressedPeak = 0.72 + ( 0.16 * excess ) / ( 0.16 + excess );
		baseDiffuseLight *= compressedPeak / diffPeak;
	}

	vec3 focusRim = vec3( 0.0 );
	if ( uFocusRimBoost > 0.001 ) {
		float fView = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
		float fBand = smoothstep( 0.48, 0.78, fView );
		focusRim = uRimColor * ( fBand * uFocusRimBoost * 1.35 );
	}

	vec3 outgoingLight = baseDiffuseLight + reflectedLight.directSpecular + reflectedLight.indirectSpecular + focusRim + totalEmissiveRadiance;
`;

/**
 * Modern JRPG cel-shading material (SMT V / Persona 5 inspired) built on MeshToonMaterial.
 * Preserves Three.js skinning, morphTargets, normalMap, shadowMap, vertexColors and fog,
 * while adding derivative anti-aliased painted shadow shapes, chromatic shadow floor, facial normal
 * softening, roughness-driven GGX highlights, and directional / Focus Fresnel rim lighting.
 */
export class DjinnsCelMaterial extends THREE.MeshToonMaterial {
  public readonly isDjinnsCelMaterial = true;
  public roughness: number;
  public metalness: number;
  public roughnessMap: THREE.Texture | null;
  public shadowTint: THREE.Color;
  public shadowFloor: number;
  public rimColor: THREE.Color;
  public rimIntensity: number;
  public focusRimBoost: number;
  public faceSoften: number;
  public faceRadius: number;
  public readonly celUniforms: DjinnsCelUniforms;

  constructor(options: DjinnsCelMaterialOptions = {}) {
    const {
      roughness = 0.74,
      metalness = 0.0,
      roughnessMap = null,
      shadowTint = 0x9488b1,
      shadowFloor = 0.26,
      rimColor = 0xffe3b3,
      rimIntensity = 0.34,
      focusRimBoost = 0.0,
      faceSoften = 0.0,
      faceRadius = 0.145,
      ...toonParams
    } = options;

    super(toonParams);

    this.roughness = roughness;
    this.metalness = metalness;
    this.roughnessMap = roughnessMap;
    this.shadowTint = new THREE.Color(shadowTint);
    this.shadowFloor = shadowFloor;
    this.rimColor = new THREE.Color(rimColor);
    this.rimIntensity = rimIntensity;
    this.focusRimBoost = focusRimBoost;
    this.faceSoften = faceSoften;
    this.faceRadius = faceRadius;

    this.celUniforms = {
      uCelRoughness: { value: this.roughness },
      uCelMetalness: { value: this.metalness },
      uCelRoughnessMap: { value: this.roughnessMap },
      uShadowTint: { value: this.shadowTint },
      uShadowFloor: { value: this.shadowFloor },
      uRimColor: { value: this.rimColor },
      uRimIntensity: { value: this.rimIntensity },
      uFocusRimBoost: { value: this.focusRimBoost },
      uFaceSoften: { value: this.faceSoften },
      uFaceCenterView: { value: new THREE.Vector3(0, 0, -2) },
      uFaceRadius: { value: this.faceRadius },
    };

    this.userData.isDjinnsCelMaterial = true;
    this.syncDefines();
  }

  private syncDefines(): void {
    if (!this.defines) this.defines = {};
    if (this.roughnessMap) {
      this.defines.DJINNS_USE_ROUGHNESSMAP = '';
    } else {
      delete this.defines.DJINNS_USE_ROUGHNESSMAP;
    }
  }

  public setFocusRimBoost(boost: number): void {
    this.focusRimBoost = Math.max(0, boost);
    this.celUniforms.uFocusRimBoost.value = this.focusRimBoost;
  }

  public eyeSurface?: EyeSurface;
  private readonly gaze = new THREE.Vector3();

  public override customProgramCacheKey(): string {
    const key = `djinns-cel-v1:${this.roughnessMap ? 'rmap' : 'flat'}`;
    return this.eyeSurface ? `${key}:${this.eyeSurface}` : key;
  }

  public override onBeforeCompile(
    shader: THREE.WebGLProgramParametersWithUniforms,
    _renderer: THREE.WebGLRenderer,
  ): void {
    this.syncDefines();
    this.celUniforms.uCelRoughness.value = this.roughness;
    this.celUniforms.uCelMetalness.value = this.metalness;
    this.celUniforms.uCelRoughnessMap.value = this.roughnessMap;
    this.celUniforms.uShadowTint.value.copy(this.shadowTint);
    this.celUniforms.uShadowFloor.value = this.shadowFloor;
    this.celUniforms.uRimColor.value.copy(this.rimColor);
    this.celUniforms.uRimIntensity.value = this.rimIntensity;
    this.celUniforms.uFocusRimBoost.value = this.focusRimBoost;
    this.celUniforms.uFaceSoften.value = this.faceSoften;
    this.celUniforms.uFaceRadius.value = this.faceRadius;

    Object.assign(shader.uniforms, this.celUniforms);
    if (this.eyeSurface) addEyeShading(shader, this.eyeSurface, this.gaze);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
#ifdef DJINNS_USE_ROUGHNESSMAP
	varying vec2 vDjinnsUv;
#endif`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#ifdef DJINNS_USE_ROUGHNESSMAP
	vDjinnsUv = uv;
#endif`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_toon_pars_fragment>', TOON_PARS_REPLACEMENT)
      .replace('#include <normal_fragment_maps>', FACE_SOFTEN_SNIPPET)
      .replace('#include <lights_toon_fragment>', TOON_MATERIAL_INIT_REPLACEMENT)
      .replace(OUTGOING_LIGHT_TARGET, OUTGOING_LIGHT_REPLACEMENT);
  }

  public override onBeforeRender(
    _renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    camera: THREE.Camera,
    _geometry: THREE.BufferGeometry,
    object: THREE.Object3D,
    _group: THREE.Group,
  ): void {
    if (this.eyeSurface && object instanceof THREE.SkinnedMesh) {
      const head = findHumanoidHeadBones(object.skeleton).head;
      const blink = object.morphTargetDictionary?.blink;
      this.gaze.set(head?.userData.eyeX ?? 0, head?.userData.eyeY ?? 0,
        blink === undefined ? 0 : object.morphTargetInfluences?.[blink] ?? 0);
    }
    if (this.faceSoften <= 0.001) {
      this.celUniforms.uFaceSoften.value = 0;
      return;
    }

    if (object instanceof THREE.SkinnedMesh && object.skeleton) {
      const { head, neck } = findHumanoidHeadBones(object.skeleton);
      if (head) {
        head.getWorldPosition(_headWorld);
        if (neck) {
          neck.getWorldPosition(_neckWorld);
          _headUp.subVectors(_headWorld, _neckWorld);
          if (_headUp.lengthSq() > 1e-6) {
            _headUp.normalize();
          } else {
            _headUp.set(0, 1, 0);
          }
        } else {
          _headUp.set(0, 1, 0);
        }
        _headWorld.addScaledVector(_headUp, 0.07);
        this.celUniforms.uFaceCenterView.value.copy(_headWorld).applyMatrix4(camera.matrixWorldInverse);
        this.celUniforms.uFaceSoften.value = this.faceSoften;
        return;
      }
    }

    this.celUniforms.uFaceSoften.value = 0;
  }

  public override copy(source: this): this {
    super.copy(source);
    this.eyeSurface = source.eyeSurface;
    this.roughness = source.roughness;
    this.metalness = source.metalness;
    this.roughnessMap = source.roughnessMap;
    this.shadowTint.copy(source.shadowTint);
    this.shadowFloor = source.shadowFloor;
    this.rimColor.copy(source.rimColor);
    this.rimIntensity = source.rimIntensity;
    this.focusRimBoost = source.focusRimBoost;
    this.faceSoften = source.faceSoften;
    this.faceRadius = source.faceRadius;

    this.celUniforms.uCelRoughness.value = this.roughness;
    this.celUniforms.uCelMetalness.value = this.metalness;
    this.celUniforms.uCelRoughnessMap.value = this.roughnessMap;
    this.celUniforms.uShadowTint.value.copy(this.shadowTint);
    this.celUniforms.uShadowFloor.value = this.shadowFloor;
    this.celUniforms.uRimColor.value.copy(this.rimColor);
    this.celUniforms.uRimIntensity.value = this.rimIntensity;
    this.celUniforms.uFocusRimBoost.value = this.focusRimBoost;
    this.celUniforms.uFaceSoften.value = this.faceSoften;
    this.celUniforms.uFaceRadius.value = this.faceRadius;
    this.userData.isDjinnsCelMaterial = true;
    this.syncDefines();
    return this;
  }
}

export function createDjinnsCelMaterial(options: DjinnsCelMaterialOptions = {}): DjinnsCelMaterial {
  return new DjinnsCelMaterial(options);
}

/**
 * Dynamically modulates the Focus / Calame HDR rim glow across all DjinnsCelMaterial meshes on an actor.
 */
export function setActorFocusGlow(root: THREE.Object3D, boost: number): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || obj.userData?.isCelOutline) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof DjinnsCelMaterial) {
        mat.setFocusRimBoost(boost);
      }
    }
  });
}
