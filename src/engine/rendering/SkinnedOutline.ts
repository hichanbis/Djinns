import * as THREE from 'three';

export interface CelOutlineOptions {
  /** Screen-space outline thickness at 720p reference height (pixels). Default: 1.75. */
  widthPx?: number;
  /** Base dark sepia/night ink color. Default: 0x18111a. */
  color?: THREE.ColorRepresentation;
  /** Blend factor toward darkened surface albedo (0 = pure ink color, 1 = pure darkened albedo). Default: 0.36. */
  albedoTint?: number;
  /** Position weld tolerance for smooth normal averaging. Default: 1e-4. */
  weldTolerance?: number;
}

export interface CelOutlineUniforms {
  uOutlineWidthPx: { value: number };
  uOutlineColor: { value: THREE.Color };
  uOutlineAlbedoTint: { value: number };
  uResolution: { value: THREE.Vector2 };
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _faceNormal = new THREE.Vector3();
const _viewport = new THREE.Vector4();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes welded, corner-angle-weighted smooth vertex normals (`aSmoothNormal`, unit vec3)
 * and a razor-tip attenuation scalar (`aOutlineWeight`, float in [0.28, 1.0]) so that:
 * - hard UV / shading seams extrude seamlessly with zero split gaps,
 * - sharp pointed weapon tips never project detached double-point spikes.
 */
export function computeSmoothNormals(
  geometry: THREE.BufferGeometry,
  tolerance = 1e-4,
): THREE.BufferGeometry {
  if (geometry.getAttribute('aSmoothNormal') && geometry.getAttribute('aOutlineWeight')) {
    return geometry;
  }

  const position = geometry.getAttribute('position');
  if (!position || position.count === 0) return geometry;

  const invTol = 1 / Math.max(tolerance, 1e-7);
  const vertexCount = position.count;

  interface WeldBucket {
    nx: number;
    ny: number;
    nz: number;
    weightSum: number;
  }

  const buckets = new Map<string, WeldBucket>();
  const vertexKeys = new Array<string>(vertexCount);

  for (let i = 0; i < vertexCount; i += 1) {
    const key = `${Math.round(position.getX(i) * invTol)}_${Math.round(position.getY(i) * invTol)}_${Math.round(position.getZ(i) * invTol)}`;
    vertexKeys[i] = key;
    if (!buckets.has(key)) {
      buckets.set(key, { nx: 0, ny: 0, nz: 0, weightSum: 0 });
    }
  }

  const index = geometry.getIndex();
  const triCount = Math.floor((index ? index.count : vertexCount) / 3);
  const indexAt = (i: number): number => (index ? index.getX(i) : i);

  const accumulateCorner = (vertexIdx: number, p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3): void => {
    _e1.subVectors(q, p);
    _e2.subVectors(r, p);
    const len1 = _e1.length();
    const len2 = _e2.length();
    if (len1 < 1e-8 || len2 < 1e-8) return;
    const cosAngle = THREE.MathUtils.clamp(_e1.dot(_e2) / (len1 * len2), -1, 1);
    const angle = Math.acos(cosAngle);
    if (angle < 1e-7) return;
    const bucket = buckets.get(vertexKeys[vertexIdx]);
    if (!bucket) return;
    bucket.nx += _faceNormal.x * angle;
    bucket.ny += _faceNormal.y * angle;
    bucket.nz += _faceNormal.z * angle;
    bucket.weightSum += angle;
  };

  for (let t = 0; t < triCount; t += 1) {
    const iA = indexAt(t * 3);
    const iB = indexAt(t * 3 + 1);
    const iC = indexAt(t * 3 + 2);

    _vA.fromBufferAttribute(position, iA);
    _vB.fromBufferAttribute(position, iB);
    _vC.fromBufferAttribute(position, iC);

    _e1.subVectors(_vB, _vA);
    _e2.subVectors(_vC, _vA);
    _faceNormal.crossVectors(_e1, _e2);
    const area2 = _faceNormal.length();
    if (area2 < 1e-10) continue;
    _faceNormal.multiplyScalar(1 / area2);

    accumulateCorner(iA, _vA, _vB, _vC);
    accumulateCorner(iB, _vB, _vC, _vA);
    accumulateCorner(iC, _vC, _vA, _vB);
  }

  const smoothNormals = new Float32Array(vertexCount * 3);
  const outlineWeights = new Float32Array(vertexCount);
  const existingNormals = geometry.getAttribute('normal');

  for (let i = 0; i < vertexCount; i += 1) {
    const bucket = buckets.get(vertexKeys[i])!;
    const len = Math.hypot(bucket.nx, bucket.ny, bucket.nz);

    if (len > 1e-7) {
      smoothNormals[i * 3] = bucket.nx / len;
      smoothNormals[i * 3 + 1] = bucket.ny / len;
      smoothNormals[i * 3 + 2] = bucket.nz / len;
      const coherence = bucket.weightSum > 1e-7 ? len / bucket.weightSum : 1;
      outlineWeights[i] = THREE.MathUtils.clamp(smoothstep(0.06, 0.46, coherence), 0.28, 1.0);
    } else if (existingNormals) {
      const ex = existingNormals.getX(i);
      const ey = existingNormals.getY(i);
      const ez = existingNormals.getZ(i);
      const eLen = Math.hypot(ex, ey, ez) || 1;
      smoothNormals[i * 3] = ex / eLen;
      smoothNormals[i * 3 + 1] = ey / eLen;
      smoothNormals[i * 3 + 2] = ez / eLen;
      outlineWeights[i] = 0.5;
    } else {
      smoothNormals[i * 3] = 0;
      smoothNormals[i * 3 + 1] = 1;
      smoothNormals[i * 3 + 2] = 0;
      outlineWeights[i] = 0.5;
    }
  }

  geometry.setAttribute('aSmoothNormal', new THREE.Float32BufferAttribute(smoothNormals, 3));
  geometry.setAttribute('aOutlineWeight', new THREE.Float32BufferAttribute(outlineWeights, 1));
  return geometry;
}

const OUTLINE_PROJECT_REPLACEMENT = /* glsl */`
	vec3 smoothObjNormal = aSmoothNormal;
	#ifdef USE_SKINNING
		mat4 outlineSkinMat = mat4( 0.0 );
		outlineSkinMat += skinWeight.x * boneMatX;
		outlineSkinMat += skinWeight.y * boneMatY;
		outlineSkinMat += skinWeight.z * boneMatZ;
		outlineSkinMat += skinWeight.w * boneMatW;
		outlineSkinMat = bindMatrixInverse * outlineSkinMat * bindMatrix;
		smoothObjNormal = ( outlineSkinMat * vec4( smoothObjNormal, 0.0 ) ).xyz;
	#endif

	vec3 viewSmoothNormal = normalMatrix * smoothObjNormal;
	float smoothLen = length( viewSmoothNormal );
	viewSmoothNormal = smoothLen > 1e-5 ? ( viewSmoothNormal / smoothLen ) : vec3( 0.0, 0.0, 1.0 );

	vec4 mvPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		mvPosition = batchingMatrix * mvPosition;
	#endif
	#ifdef USE_INSTANCING
		mvPosition = instanceMatrix * mvPosition;
	#endif
	mvPosition = modelViewMatrix * mvPosition;
	gl_Position = projectionMatrix * mvPosition;

	vec2 projNormal = mat2( projectionMatrix ) * viewSmoothNormal.xy;
	float projLen = length( projNormal );
	vec2 screenDir = projLen > 1e-5 ? ( projNormal / projLen ) : vec2( 0.0 );

	float dpiScale = max( uResolution.y / 720.0, 0.5 );
	float distScale = clamp( 2.5 / max( -mvPosition.z, 0.7 ), 0.45, 1.30 );
	float tipGuard = smoothstep( 0.05, 0.30, projLen ) * aOutlineWeight;
	vec2 pixelOffset = screenDir * ( uOutlineWidthPx * dpiScale * distScale * tipGuard ) * 2.0 / max( uResolution, vec2( 1.0 ) );

	gl_Position.xy += pixelOffset * gl_Position.w;
	gl_Position.z += 0.00035 * gl_Position.w;
`;

const OUTLINE_FRAGMENT_TARGET = 'vec3 outgoingLight = reflectedLight.indirectDiffuse;';
const OUTLINE_FRAGMENT_REPLACEMENT = /* glsl */`
	vec3 tintedAlbedo = clamp( diffuseColor.rgb, vec3( 0.03 ), vec3( 1.0 ) );
	vec3 outgoingLight = mix( uOutlineColor, tintedAlbedo * 0.19, uOutlineAlbedoTint );
`;

export interface CelOutlineMaterialParameters extends THREE.MeshBasicMaterialParameters {
  widthPx?: number;
  outlineColor?: THREE.ColorRepresentation;
  albedoTint?: number;
}

/**
 * BackSide inverted-hull ink outline material extruded in clip space along `aSmoothNormal`.
 * Inherits Three.js skinning, morphTargets, fog, albedo map/vertexColors, toneMapping & sRGB handling.
 */
export class CelOutlineMaterial extends THREE.MeshBasicMaterial {
  public readonly isCelOutlineMaterial = true;
  public widthPx: number;
  public outlineColor: THREE.Color;
  public albedoTint: number;
  public readonly outlineUniforms: CelOutlineUniforms;

  constructor(params: CelOutlineMaterialParameters = {}) {
    const {
      widthPx = 1.75,
      outlineColor = 0x18111a,
      albedoTint = 0.36,
      ...basicParams
    } = params;

    super({
      side: THREE.BackSide,
      depthWrite: true,
      fog: true,
      ...basicParams,
    });

    this.widthPx = widthPx;
    this.outlineColor = new THREE.Color(outlineColor);
    this.albedoTint = albedoTint;
    this.outlineUniforms = {
      uOutlineWidthPx: { value: this.widthPx },
      uOutlineColor: { value: this.outlineColor },
      uOutlineAlbedoTint: { value: this.albedoTint },
      uResolution: { value: new THREE.Vector2(1280, 720) },
    };
    this.userData.isCelOutlineMaterial = true;
  }

  public override customProgramCacheKey(): string {
    return 'djinns-cel-outline-v1';
  }

  public override onBeforeCompile(
    shader: THREE.WebGLProgramParametersWithUniforms,
    _renderer: THREE.WebGLRenderer,
  ): void {
    this.outlineUniforms.uOutlineWidthPx.value = this.widthPx;
    this.outlineUniforms.uOutlineColor.value.copy(this.outlineColor);
    this.outlineUniforms.uOutlineAlbedoTint.value = this.albedoTint;
    Object.assign(shader.uniforms, this.outlineUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 aSmoothNormal;
attribute float aOutlineWeight;
uniform float uOutlineWidthPx;
uniform vec2 uResolution;`,
      )
      .replace('#include <project_vertex>', OUTLINE_PROJECT_REPLACEMENT);

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uOutlineColor;
uniform float uOutlineAlbedoTint;`,
      )
      .replace(OUTLINE_FRAGMENT_TARGET, OUTLINE_FRAGMENT_REPLACEMENT);
  }

  public override onBeforeRender(
    renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    _camera: THREE.Camera,
    _geometry: THREE.BufferGeometry,
    _object: THREE.Object3D,
    _group: THREE.Group,
  ): void {
    renderer.getCurrentViewport(_viewport);
    this.outlineUniforms.uResolution.value.set(Math.max(1, _viewport.z), Math.max(1, _viewport.w));
  }

  public override copy(source: this): this {
    super.copy(source);
    this.widthPx = source.widthPx;
    this.outlineColor.copy(source.outlineColor);
    this.albedoTint = source.albedoTint;
    this.outlineUniforms.uOutlineWidthPx.value = this.widthPx;
    this.outlineUniforms.uOutlineColor.value.copy(this.outlineColor);
    this.outlineUniforms.uOutlineAlbedoTint.value = this.albedoTint;
    this.userData.isCelOutlineMaterial = true;
    return this;
  }
}

/**
 * Static cel outline child mesh that ignores raycasts and survives Object3D.clone().
 */
export class CelOutlineMesh extends THREE.Mesh {
  public readonly isCelOutline = true;

  public override raycast(): void {
    // Outlines never block picking or sightline raycasts.
  }
}

/**
 * Skinned cel outline child mesh that ignores raycasts, shares its parent's skeleton
 * even after SkeletonUtils.clone(), and mirrors morphTargetInfluences automatically.
 */
export class CelOutlineSkinnedMesh extends THREE.SkinnedMesh {
  public readonly isCelOutline = true;

  public override raycast(): void {
    // Outlines never block picking or sightline raycasts.
  }

  public override onBeforeRender(
    _renderer: THREE.WebGLRenderer,
    _scene: THREE.Scene,
    _camera: THREE.Camera,
    _geometry: THREE.BufferGeometry,
    _material: THREE.Material,
    _group: THREE.Group,
  ): void {
    if (this.parent instanceof THREE.SkinnedMesh) {
      if (this.parent.skeleton && this.skeleton !== this.parent.skeleton) {
        if (this.skeleton) this.skeleton.dispose();
        this.bindMode = this.parent.bindMode;
        this.bind(this.parent.skeleton, this.parent.bindMatrix);
      }
      if (this.parent.morphTargetInfluences && this.morphTargetInfluences) {
        const count = Math.min(this.parent.morphTargetInfluences.length, this.morphTargetInfluences.length);
        for (let i = 0; i < count; i += 1) {
          this.morphTargetInfluences[i] = this.parent.morphTargetInfluences[i];
        }
      }
    }
  }
}

function extractPrimaryMaterial(mesh: THREE.Mesh): THREE.Material | null {
  return Array.isArray(mesh.material) ? (mesh.material[0] ?? null) : mesh.material;
}

/**
 * Attaches a screen-compensated welded-normal ink outline as a direct child of `mesh`.
 * Works identically on `THREE.SkinnedMesh` (bound to the exact same `skeleton` and `bindMatrix`)
 * and static `THREE.Mesh`, with zero uniform `scale()` pivot offset.
 */
export function attachCelOutline(
  mesh: THREE.Mesh,
  options: CelOutlineOptions = {},
): THREE.Mesh | null {
  if (mesh.userData?.isCelOutline) return null;
  if (mesh.children.some((child) => child.userData?.isCelOutline === true)) return null;
  if (!mesh.geometry || !mesh.geometry.getAttribute('position')) return null;

  computeSmoothNormals(mesh.geometry, options.weldTolerance ?? 1e-4);

  const srcMat = extractPrimaryMaterial(mesh) as
    | (THREE.Material & { color?: THREE.Color; map?: THREE.Texture | null; alphaTest?: number })
    | null;

  const outlineMat = new CelOutlineMaterial({
    widthPx: options.widthPx ?? 1.75,
    outlineColor: options.color ?? 0x18111a,
    albedoTint: options.albedoTint ?? 0.36,
    color: srcMat?.color ? srcMat.color.clone() : new THREE.Color(0xffffff),
    map: srcMat?.map ?? null,
    vertexColors: Boolean(mesh.geometry.attributes.color),
    alphaTest: srcMat?.alphaTest ?? 0,
  });

  let outline: THREE.Mesh;
  if (mesh instanceof THREE.SkinnedMesh) {
    const skinnedOutline = new CelOutlineSkinnedMesh(mesh.geometry, outlineMat);
    skinnedOutline.bindMode = mesh.bindMode;
    if (mesh.skeleton) {
      skinnedOutline.bind(mesh.skeleton, mesh.bindMatrix);
    }
    skinnedOutline.frustumCulled = false;
    if (mesh.morphTargetInfluences) {
      skinnedOutline.morphTargetInfluences = [...mesh.morphTargetInfluences];
    }
    outline = skinnedOutline;
  } else {
    outline = new CelOutlineMesh(mesh.geometry, outlineMat);
  }

  outline.name = `${mesh.name || 'Mesh'}__celOutline`;
  outline.userData.isCelOutline = true;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.position.set(0, 0, 0);
  outline.rotation.set(0, 0, 0);
  outline.scale.set(1, 1, 1);

  mesh.add(outline);
  return outline;
}
