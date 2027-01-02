import { describe, expect, it, vi } from 'vitest';
import { shadowPose } from '../core/damascus';
import {
  createCourtyardShadow,
  createShadow,
  multiplyMatrix,
  panelFourWallPath,
  panelTwoWallPath,
  pivotMatrix,
  puppetPartMatrices,
  shadowPaths,
  translateMatrix,
  type Matrix2D,
} from './DamascusShadow';

function signedAreas(path: string): number[] {
  const tokens = path.match(/[MLHVQCZ]|-?\d+(?:\.\d+)?/g) ?? [];
  const subpaths: [number, number][][] = [];
  let pts: [number, number][] = [];
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let i = 0;
  let cmd = '';
  const num = () => Number(tokens[i++]);

  while (i < tokens.length) {
    if (/^[A-Z]$/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'M') {
      if (pts.length > 0) subpaths.push(pts);
      x = num();
      y = num();
      sx = x;
      sy = y;
      pts = [[x, y]];
      cmd = 'L';
    } else if (cmd === 'L') {
      x = num();
      y = num();
      pts.push([x, y]);
    } else if (cmd === 'H') {
      x = num();
      pts.push([x, y]);
    } else if (cmd === 'V') {
      y = num();
      pts.push([x, y]);
    } else if (cmd === 'Q') {
      const cx = num(), cy = num(), nx = num(), ny = num();
      for (let t = 0.25; t <= 1; t += 0.25) {
        const u = 1 - t;
        pts.push([u * u * x + 2 * u * t * cx + t * t * nx, u * u * y + 2 * u * t * cy + t * t * ny]);
      }
      x = nx;
      y = ny;
    } else if (cmd === 'C') {
      const c1x = num(), c1y = num(), c2x = num(), c2y = num(), nx = num(), ny = num();
      for (let t = 0.25; t <= 1; t += 0.25) {
        const u = 1 - t;
        pts.push([
          u ** 3 * x + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t ** 3 * nx,
          u ** 3 * y + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t ** 3 * ny,
        ]);
      }
      x = nx;
      y = ny;
    } else if (cmd === 'Z') {
      pts.push([sx, sy]);
      x = sx;
      y = sy;
    } else {
      break;
    }
  }
  if (pts.length > 0) subpaths.push(pts);

  return subpaths.map((poly) => {
    let twiceArea = 0;
    for (let j = 0; j < poly.length - 1; j++) {
      twiceArea += poly[j][0] * poly[j + 1][1] - poly[j + 1][0] * poly[j][1];
    }
    return twiceArea / 2;
  });
}

function applyMatrix(m: Matrix2D, x: number, y: number) {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

describe('DamascusShadow', () => {
  it('orients all puppet outer silhouettes clockwise and the eye cutout counter-clockwise for nonzero union fill', () => {
    expect(signedAreas(shadowPaths.body)).toEqual([expect.any(Number)]);
    expect(signedAreas(shadowPaths.body)[0]).toBeGreaterThan(0);

    const headAreas = signedAreas(shadowPaths.head);
    expect(headAreas).toHaveLength(2);
    expect(headAreas[0]).toBeGreaterThan(0);
    expect(headAreas[1]).toBeLessThan(0);

    for (const part of [shadowPaths.left, shadowPaths.claw, shadowPaths.right, shadowPaths.talon]) {
      const areas = signedAreas(part);
      expect(areas).toHaveLength(1);
      expect(areas[0]).toBeGreaterThan(0);
    }
  });

  it('orients wall clipping paths clockwise with counter-clockwise cutouts for nonzero clipping', () => {
    const p4 = signedAreas(panelFourWallPath);
    expect(p4).toHaveLength(3);
    expect(p4[0]).toBeGreaterThan(0); // wall
    expect(p4[1]).toBeLessThan(0); // curved sword cutout
    expect(p4[2]).toBeLessThan(0); // hanging lantern cutout

    // Panel 02 wall starts with rect (CW) and lantern (CCW) before the CCW pulley arc.
    const p2Polygons = panelTwoWallPath.split('M192 42')[0];
    const p2 = signedAreas(p2Polygons);
    expect(p2).toHaveLength(2);
    expect(p2[0]).toBeGreaterThan(0);
    expect(p2[1]).toBeLessThan(0);
  });

  it('keeps every puppet joint pinned to its pivot point under arbitrary pose rotations', () => {
    const root = translateMatrix(100, -50);
    const pose = { tilt: 0.04, rise: 12, head: 0.14, arm: -0.2, opacity: 0.87 };
    const mats = puppetPartMatrices(root, pose);

    const headJoint = applyMatrix(mats.head, 492, 285);
    expect(headJoint.x).toBeCloseTo(592);
    expect(headJoint.y).toBeCloseTo(235);

    const leftJoint = applyMatrix(mats.left, 340, 280);
    expect(leftJoint.x).toBeCloseTo(440);
    expect(leftJoint.y).toBeCloseTo(230);

    const clawJointFromLeft = applyMatrix(mats.left, 205, 447);
    const clawJointFromClaw = applyMatrix(mats.claw, 205, 447);
    expect(clawJointFromClaw.x).toBeCloseTo(clawJointFromLeft.x);
    expect(clawJointFromClaw.y).toBeCloseTo(clawJointFromLeft.y);

    const rightJoint = applyMatrix(mats.right, 553, 385);
    expect(rightJoint.x).toBeCloseTo(653);
    expect(rightJoint.y).toBeCloseTo(335);

    const talonJointFromRight = applyMatrix(mats.right, 644, 572);
    const talonJointFromTalon = applyMatrix(mats.talon, 644, 572);
    expect(talonJointFromTalon.x).toBeCloseTo(talonJointFromRight.x);
    expect(talonJointFromTalon.y).toBeCloseTo(talonJointFromRight.y);

    const identity = multiplyMatrix(pivotMatrix(10, 20, 0.5), pivotMatrix(10, 20, -0.5));
    expect(identity.a).toBeCloseTo(1);
    expect(identity.b).toBeCloseTo(0);
    expect(identity.c).toBeCloseTo(0);
    expect(identity.d).toBeCloseTo(1);
    expect(identity.e).toBeCloseTo(0);
    expect(identity.f).toBeCloseTo(0);
  });

  it('draws panel 04 and panel 02 shadows directly with source-over and no multiply or destination-in', () => {
    const addedPaths: { path: unknown; matrix: unknown }[] = [];
    class FakePath2D {
      constructor(public d?: string) {}
      addPath(path: unknown, matrix?: unknown) {
        addedPaths.push({ path, matrix });
      }
    }
    vi.stubGlobal('Path2D', FakePath2D);

    try {
      const ops: string[] = [];
      const gradientStops: [number, string][] = [];
      const fakeGradient = {
        addColorStop: vi.fn((offset: number, color: string) => {
          gradientStops.push([offset, color]);
        }),
      };
      let gco = 'source-over';
      const fakeCtx = {
        save: vi.fn(),
        restore: vi.fn(),
        clip: vi.fn(),
        fill: vi.fn(),
        createLinearGradient: vi.fn(() => fakeGradient),
        fillStyle: null as unknown,
        globalAlpha: 1,
        get globalCompositeOperation() {
          return gco;
        },
        set globalCompositeOperation(value: string) {
          gco = value;
          ops.push(value);
        },
      } as unknown as CanvasRenderingContext2D;

      const drawPanel04 = createShadow();
      const drawPanel02 = createCourtyardShadow();
      const pose = shadowPose(2.4, false);

      drawPanel04(fakeCtx, pose);
      drawPanel02(fakeCtx, pose);

      expect(fakeCtx.clip).toHaveBeenCalledTimes(2);
      expect(fakeCtx.fill).toHaveBeenCalledTimes(2);
      expect(addedPaths).toHaveLength(12); // 6 puppet pieces × 2 renders
      expect(ops).toEqual(['source-over', 'source-over']);
      expect(fakeCtx.globalAlpha).toBeGreaterThan(0.6);
      expect(fakeCtx.globalAlpha).toBeLessThanOrEqual(1);
      expect(gradientStops.length).toBeGreaterThanOrEqual(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
