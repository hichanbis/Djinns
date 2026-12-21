import * as THREE from 'three';

const seamDepth = 112;
const horizonDepth = 2950;
const nearTrailCenter = 1.7;
const { lerp, smoothstep } = THREE.MathUtils;

// Cel-shaded desert horizon palette with warm sunlit amber crests, cool lavender-umber
// lee shadows, and golden-sand aerial perspective matching DesertScene's sky dome.
const seamTint = new THREE.Color(0xdfb888);
const crestTint = new THREE.Color(0xe8bf82);
const midTint = new THREE.Color(0xcf935c);
const leeTint = new THREE.Color(0x8e6662);
const trailTint = new THREE.Color(0xedd2a6);
const horizonTint = new THREE.Color(0xebd0a8);

function trailCenter(depth: number, gate: THREE.Vector3): number {
  const approach = smoothstep(depth, seamDepth, -gate.z);
  const meanders = Math.sin((depth - seamDepth) * 0.016) * 18
    + Math.sin((depth - seamDepth) * 0.0058) * 29;
  const openValley = smoothstep(depth, seamDepth, 265) * (1 - smoothstep(depth, 1420, -gate.z - 65));
  return lerp(nearTrailCenter, gate.x, approach) + meanders * openValley;
}

function vistaHeight(x: number, depth: number, gate: THREE.Vector3): number {
  const grade = THREE.MathUtils.clamp((depth - seamDepth) / (-gate.z - seamDepth), 0, 1);
  const valley = lerp(2.0, gate.y, grade) - 1.30 * Math.sin(Math.PI * grade);
  const valleyRise = 0.72 * Math.sin((depth - seamDepth) * 0.026)
    * smoothstep(depth, 147, 213) * (1 - smoothstep(depth, 1320, -gate.z - 10));
  const fromTrail = Math.abs(x - trailCenter(depth, gate));
  const fromSightline = Math.abs(x - gate.x);
  const valleyWidth = 14 + (depth - seamDepth) * 0.051;
  const banks = smoothstep(fromTrail, 9, 94) * smoothstep(fromSightline, valleyWidth, valleyWidth + 63);
  const approach = smoothstep(depth, -gate.z - 145, -gate.z - 12) * (1 - smoothstep(depth, -gate.z + 200, -gate.z + 420));
  const shelter = 1 - (1 - smoothstep(fromSightline, 210, 345)) * approach;

  // Crests overlap at different depths and curve around the relatively flat road.
  const layers = 5 + 13 * smoothstep(depth, 125, 330) + 32 * smoothstep(depth, 310, 840)
    + 34 * smoothstep(depth, 900, 2350);
  const ridgeAngle = (depth + 0.79 * x + 22 * Math.sin(x * 0.008)) * 0.017;
  const broadCrests = Math.pow(0.5 + 0.5 * Math.sin(ridgeAngle), 2.4);
  const drifts = Math.pow(0.5 + 0.5 * Math.sin(depth * 0.012 - x * 0.023 + 1.7), 2);
  const outerShelf = smoothstep(fromSightline, 40, 260) * (0.32 + 0.68 * (0.5 + 0.5 * Math.sin(x * 0.004 - depth * 0.009)));
  return valley + valleyRise + banks * layers * (0.58 * broadCrests + 0.24 * drifts + 0.29 * outerShelf) * shelter;
}

/** Continues the visible desert from the playable terrain to the skyline. */
export function buildBalaVistaTerrain(
  gate: THREE.Vector3,
  nearHeight?: (x: number, z: number) => number,
): THREE.Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tone = new THREE.Color();
  const seamSampleCount = 42;
  const seamHeights = nearHeight
    ? Array.from({ length: seamSampleCount }, (_, column) => nearHeight(lerp(-82, 82, column / (seamSampleCount - 1)), -seamDepth) - 0.12)
    : undefined;
  const offsets = [-3, -1.7, -1, -0.56, 0, 0.56, 1, 1.7, 3];
  const outerColumns = 34;
  const stride = offsets.length + outerColumns * 2;
  const depths = [
    seamDepth, 117, 125, 137, 151, 168, 188, 208, 228, 250,
    ...Array.from({ length: 60 }, (_, row) => 276 + row * 25),
    -gate.z - 28, -gate.z, -gate.z + 42,
    ...Array.from({ length: 18 }, (_, row) => lerp(-gate.z + 55, horizonDepth, row / 17)),
  ].sort((a, b) => a - b);

  for (const [row, depth] of depths.entries()) {
    const center = trailCenter(depth, gate);
    const halfWidth = 81 + (depth - seamDepth) * 1.42;
    const halfTrail = lerp(1.75, 4.7, smoothstep(depth, seamDepth, 650));
    const seam = smoothstep(depth, seamDepth, 175);
    const blending = smoothstep(depth, 340, 2350) * 0.72;
    const route = smoothstep(depth, 123, 194) * (1 - smoothstep(depth, -gate.z, -gate.z + 22));
    const shoulderWidth = halfTrail * offsets.at(-1)!;
    const shoulderPositions = Array.from({ length: outerColumns }, (_, column) => {
      const ratio = (column + 1) / outerColumns;
      return lerp(shoulderWidth, halfWidth, ratio * ratio);
    });
    const lateralPositions = [
      ...shoulderPositions.slice().reverse().map((x) => -x),
      ...offsets.map((x) => x * halfTrail),
      ...shoulderPositions,
    ];
    for (const [column, offset] of lateralPositions.entries()) {
      const x = center + offset;
      const floor = vistaHeight(x, depth, gate);
      let y = floor;
      if (seamHeights && seam < 1) {
        const sample = THREE.MathUtils.clamp((x + 82) / 164, 0, 1) * (seamSampleCount - 1);
        const index = Math.min(Math.floor(sample), seamSampleCount - 2);
        y = lerp(lerp(seamHeights[index], seamHeights[index + 1], sample - index), floor, seam);
      }
      // Three-band stylized dune shading (lee shadow -> ochre midtone -> sunlit amber crest)
      const sunFacing = (vistaHeight(x - 1.5, depth + 1.6, gate) - vistaHeight(x + 1.5, depth - 1.6, gate)) / 3;
      const midBand = smoothstep(sunFacing, -0.34, -0.02);
      const highBand = smoothstep(sunFacing, 0.02, 0.24);
      tone.copy(leeTint).lerp(midTint, midBand).lerp(crestTint, highBand);
      tone.lerp(trailTint, route * (1 - smoothstep(Math.abs(offset), halfTrail * 0.52, halfTrail * 1.45)) * 0.78);
      tone.lerp(seamTint, (1 - seam) * 0.85);
      tone.lerp(horizonTint, blending);
      positions.push(x, y, -depth);
      colors.push(tone.r, tone.g, tone.b);

      if (row === 0 || column === 0) continue;
      const corner = row * stride + column;
      indices.push(corner - stride - 1, corner - stride, corner, corner - stride - 1, corner, corner - 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false });
  const terrain = new THREE.Mesh(geometry, material);
  terrain.name = 'Piste et dunes au loin';
  return terrain;
}
