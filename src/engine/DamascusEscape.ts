import { hoofInterval, type Frame } from '../core/damascusSequence';
import { street, night, dawn } from './DamascusLayers';

type Context = CanvasRenderingContext2D;
const { sin, cos, PI } = Math;
const tau = PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const p = clamp(x);
  return p * p * (3 - 2 * p);
}

export const backdrops = { '12a': 'backdrop-12a.jpg', '12b': 'backdrop-12b.jpg', '13': 'backdrop-13.jpg' };
type Escape = keyof typeof backdrops;

// One pair of alternating contacts per stride. The moon shot ends on a
// complete stride, so neither the sand nor the foley needs a separate clock.
export function ride(time: number, second: boolean) {
  const phase = tau * (time / (2 * hoofInterval) + (second ? 0.5 : 0));
  return {
    lift: (1 - cos(phase)) / 2,
    swing: sin(phase),
    pitch: sin(phase - 0.65),
  };
}

export function recede(progress: number, right: boolean) {
  // Perspective along two tracks converging on the pass below the sun.
  const scale = 1 / (1 + clamp(progress) * (right ? 0.93 : 1.18));
  return { scale, x: (1 - scale) * (right ? 706 : 604), y: (1 - scale) * 389 };
}

function pivot(ctx: Context, x: number, y: number, angle: number) {
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.translate(-x, -y);
}

// Rasterise the hand-traced ink once per shot, at the resolution of the
// source. All the moving pieces share the very same pixels as the still.
function cut(ctx: Context, image: HTMLImageElement, width: number) {
  const cache = new Map<string, { canvas: HTMLCanvasElement; x: number; y: number }>();
  const scale = image.naturalWidth / width;
  return (path: string, px = 0, py = 0, angle = 0) => {
    let sprite = cache.get(path);
    if (!sprite) {
      const shape = new Path2D(path);
      const canvas = document.createElement('canvas');
      const temp = canvas.getContext('2d')!;
      // Paths use absolute points. Compute the bounds of their control hull.
      const values = path.match(/-?\d+/g)!.map(Number);
      const xs = values.filter((_, i) => i % 2 === 0);
      const ys = values.filter((_, i) => i % 2 === 1);
      const x = Math.min(...xs) - 2, y = Math.min(...ys) - 2;
      canvas.width = (Math.max(...xs) - x + 2) * scale;
      canvas.height = (Math.max(...ys) - y + 2) * scale;
      temp.scale(scale, scale);
      temp.translate(-x, -y);
      temp.clip(shape, 'evenodd');
      temp.drawImage(image, 0, 0, width, image.naturalHeight / scale);
      sprite = { canvas, x, y };
      cache.set(path, sprite);
    }
    const { canvas, x, y } = sprite;
    ctx.save();
    if (angle) pivot(ctx, px, py, angle);
    ctx.drawImage(canvas, x, y, canvas.width / scale, canvas.height / scale);
    ctx.restore();
  };
}
type Paint = ReturnType<typeof cut>;

function pool(ctx: Context, x: number, y: number, w: number, h: number, color: string, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(0.55, color + '91');
  g.addColorStop(1, color + '00');
  ctx.fillStyle = g;
  ctx.globalAlpha = alpha;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Layered puffs with an inked sunward edge. Grains fall away from the rising dust.
function trail(ctx: Context, x: number, y: number, side: number, t: number, wide: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side * wide, wide);
  for (let i = 0; i < 13; i++) {
    const age = (i / 13 + t / 1.18) % 1;
    const dx = 151 * age + 37 * cos(i * 2.4);
    const dy = -age * (44 + 41 * sin(i * 9));
    const r = 9 + age * (36 + i % 4 * 6);
    const opacity = sin(PI * age) * 0.43;
    pool(ctx, dx, dy, r * 1.6, r, i % 2 ? '#d79054' : '#ffe4a8', opacity);
    if (i % 3 === 0) {
      ctx.fillStyle = '#ffdb99';
      ctx.globalAlpha = opacity * 0.22;
      ctx.beginPath();
      ctx.arc(dx, dy, r * 0.68, 0, tau);
      ctx.fill();
      ctx.globalAlpha = opacity * 0.74;
      ctx.strokeStyle = '#fff0bd';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(dx, dy, r * 0.68, 3.64, 5.36);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 38; i++) {
    const u = (t / (2 * hoofInterval) + i * 0.381966) % 1;
    const speed = 34 + i % 8 * 12;
    ctx.globalAlpha = 0.9 * sin(PI * u);
    ctx.fillStyle = i % 3 ? '#ffda8b' : '#955136';
    ctx.beginPath();
    ctx.ellipse((35 + i % 11 * 12) * u, -speed * u * (1 - u) * 2.4, 1 + i % 3, 1.3, u * 5, 0, tau);
    ctx.fill();
  }
  ctx.restore();
}

function shine(ctx: Context, x: number, y: number, size: number, intensity: number) {
  if (intensity <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  pool(ctx, x, y, size, size, '#ffdc88', 0.76 * intensity);
  ctx.translate(x, y);
  ctx.rotate(intensity * 0.62);
  ctx.scale(size * intensity, size * intensity);
  ctx.fillStyle = '#fff8d5';
  ctx.fill(new Path2D('M0 -1 Q.04 -.05 .65 0 Q.04 .05 0 1 Q-.04 .05 -.65 0 Q-.04 -.05 0 -1'));
  ctx.restore();
}

// Rotate the shank separately from the upper leg. Both pieces include the
// knee so the joint stays inked when it folds during the recovery.
function stride(ctx: Context, paint: Paint, path: string, hipX: number, hipY: number,
  kneeX: number, kneeY: number, swing: number, bend: number, overlap = 8) {
  ctx.save();
  pivot(ctx, hipX, hipY, swing);
  ctx.save();
  pivot(ctx, kneeX, kneeY, bend);
  ctx.clip(new Path2D(`M0 ${kneeY - overlap} h1344 v1000 H0 Z`));
  paint(path);
  ctx.restore();
  ctx.beginPath();
  ctx.rect(0, 0, 1344, kneeY + overlap);
  ctx.clip();
  paint(path);
  ctx.restore();
}

function reins(ctx: Context, path: string) {
  ctx.save();
  ctx.lineCap = 'round';
  const lines = new Path2D(path);
  for (const [weight, color] of [[4.4, '#211322'], [2, '#683928']] as const) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = color;
    ctx.stroke(lines);
  }
  ctx.restore();
}

// Cassim's rear feet leave the original panel at its bottom edge. Continue
// the two silhouettes beneath the cropped fetlocks as they recede.
function rearFoot(ctx: Context, near: boolean, angle: number, bend: number) {
  ctx.save();
  pivot(ctx, near ? 1026 : 1086, near ? 528 : 525, angle);
  pivot(ctx, near ? 1023 : 1097, 696, bend);
  ctx.translate(near ? 999 : 1089, 750);
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#281521';
  ctx.fillStyle = near ? '#96512e' : '#653723';
  const step = new Path2D('M-8 -8 L-12 5 Q-16 21 -10 28 Q-6 33 0 29 Q8 35 13 27 Q20 9 10 -5 Z');
  ctx.fill(step);
  ctx.stroke(step);
  ctx.fillStyle = '#462726';
  ctx.fill(new Path2D('M-12 14 Q-9 5 -1 9 Q10 6 14 15 L11 27 L3 29 L0 19 L-1 29 L-9 27 Z'));
  ctx.restore();
}

function torches(ctx: Context, t: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  pool(ctx, 318, 142, 125, 137, '#ffc24a', 0.44 + 0.1 * sin(8 * t));
  for (const [x, y] of [[822, 311], [913, 329], [1177, 316]]) {
    const flutter = sin(x + t * 16);
    const h = 47 + 13 * flutter;
    pool(ctx, x, y, 113, 123, '#ff9625', 0.46 + flutter * 0.13);
    ctx.fillStyle = '#ffb330';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x - 29, y - 25, x + 24 * flutter, y - 31, x + 13 * flutter, y - h);
    ctx.bezierCurveTo(x + 21 * flutter, y - 19, x + 14, y - 16, x, y);
    ctx.fill();
  }
  ctx.restore();
}

function chase(ctx: Context, paint: Paint, t: number, p: number) {
  // A single stretched action beat: guards first, the purse, then the blade
  // sweeping past the camera. The two brothers do not land simultaneously.
  const rush = 0.6 * p + 0.4 * p ** 3;
  const reach = 2 * rush - 1;
  ctx.save();
  ctx.translate(682, 470);
  ctx.scale(0.82 + 0.37 * rush, 0.82 + 0.37 * rush);
  ctx.translate(-682 + 97 - 180 * rush, -470 + 43 * reach ** 2);
  pool(ctx, 675, 668, 215, 26, '#110e2a', 0.68);
  trail(ctx, 810, 634, 1, t + 0.36, 0.66);
  paint(street.foot, 745, 481, 0.25 * reach);
  stride(ctx, paint, street.sandal, 695, 487, 662, 565, -0.15 * reach, -0.26 * reach, 14);
  paint(street.bag, 833, 441, -0.27 * cos(4.5 * p) - 0.05);
  paint(street.mahdi);
  shine(ctx, 857, 458, 38, sin(PI * clamp((t - 0.85) / 0.63)));
  ctx.restore();

  for (let i = 0; i < 3; i++) {
    const u = clamp((t - 0.39 - 0.28 * i) / 2.4);
    const x = 611 + (i % 2 ? 300 : -265) * u + 20 * i;
    const floor = 530 + 224 * u;
    const bounce = 105 * Math.abs(sin(PI * (2 * u + u * u))) * (1 - u);
    pool(ctx, x, floor, 20, 6, '#2f1524', 0.62);
    ctx.save();
    ctx.translate(x, floor - bounce - 12);
    ctx.scale(1 + u, 1 + u);
    ctx.rotate(12 * u);
    ctx.translate(-614, -567);
    paint(street.orange);
    ctx.restore();
  }

  ctx.save();
  const scale = 0.83 + 0.52 * rush;
  ctx.translate(417 + 128 - 261 * rush, 444 + 30 * reach ** 2);
  ctx.scale(scale, scale);
  ctx.translate(-417, -444);
  pool(ctx, 396, 692, 191, 26, '#100b26', 0.78);
  trail(ctx, 473, 658, 1, t, 0.57);
  paint(street.heel, 434, 470, 0.25 * reach);
  stride(ctx, paint, street.boot, 423, 463, 401, 585, -0.14 * reach, -0.25 * reach, 14);
  paint(street.cassim);
  const gleam = clamp((t - 1.57) / 0.62);
  shine(ctx, 309 - 122 * gleam, 399 + 111 * gleam, 47, sin(PI * gleam));
  ctx.restore();

  // A loose page lifted off the cobbles by the rush.
  const paper = ease((t - 0.62) / 2.25);
  ctx.save();
  ctx.translate(216 - 350 * paper, 637 - 128 * sin(PI * paper));
  ctx.rotate(-paper * 5.2);
  ctx.scale(1 + paper, 0.25 + 0.75 * Math.abs(cos(paper * 8)));
  ctx.translate(-211, -632);
  paint(street.paper);
  ctx.restore();

  // Tapered marginal ink strokes along the street's vanishing lines.
  ctx.save();
  ctx.translate(829, 375);
  for (let i = 0; i < 44; i++) {
    const age = (i * 0.618 + t * 1.7) % 1;
    const dx = i % 2 ? 515 : -829;
    const dy = 470 * sin(i * 2.17);
    const r = 0.78 + age * 0.42;
    ctx.fillStyle = i % 3 ? '#ffebc5' : '#140e2a';
    ctx.globalAlpha = sin(PI * age) * (0.13 + 0.47 * rush);
    ctx.beginPath();
    ctx.moveTo(dx * r, dy * r);
    ctx.lineTo(dx * (r + 0.26), dy * (r + 0.26) - 1.7);
    ctx.lineTo(dx * (r + 0.26), dy * (r + 0.26) + 1.7);
    ctx.fill();
  }
  ctx.restore();
}

function moonRide(ctx: Context, paint: Paint, t: number, p: number) {
  // Follow the pair from the ground up. The closer mount crosses the
  // foreground faster and obscures the other animal's tail.
  for (const right of [true, false]) {
    const { lift, pitch, swing } = ride(t, right);
    const x = right ? 544 : 145;
    const ground = right ? 1010 : 1092;
    ctx.save();
    ctx.translate((right ? -45 : -71) * (1 - ease(p * 1.27)) - (right ? 0 : 14), 0);
    pool(ctx, x + 24, ground, 240, 32, '#301633', 0.72 - 0.28 * lift);
    ctx.save();
    ctx.translate(0, -17 * lift);
    pivot(ctx, x, ground - 310, 0.035 * pitch);
    if (right) {
      paint(night.tail, 369, 710, -0.16 * pitch);
      stride(ctx, paint, night.back, 448, 781, 437, 880, 0.24 * swing, -0.25 * pitch);
      stride(ctx, paint, night.hind, 395, 748, 338, 846, -0.24 * swing - 0.08, -0.23 * pitch);
      stride(ctx, paint, night.straight, 629, 765, 665, 889, 0.27 * swing + 0.12, -0.24 * pitch + 0.09);
      paint(night.mahdi);
      stride(ctx, paint, night.bent, 560, 766, 581, 899, -0.34 * swing, 0.27 * pitch - 0.17);
    } else {
      paint(night.sash, 78, 518, 0.19 * sin(19 * t));
      paint(night.rear, 62, 786, 0.25 * swing);
      stride(ctx, paint, night.far, 227, 758, 280, 888, 0.28 * swing, -0.32 * pitch);
      paint(night.cassim);
      stride(ctx, paint, night.near, 140, 777, 172, 939, -0.28 * swing, 0.31 * pitch + 0.16);
    }
    // Reins hang in shallow arcs from the original hands to the bit.
    const sag = 5 * pitch;
    reins(ctx, right
      ? `M610 564 Q681 ${626 + sag} 772 584 M596 561 Q655 ${665 + sag} 772 584 M739 642 Q772 632 783 582`
      : `M210 526 Q293 ${592 + sag} 361 534 M180 540 Q255 ${615 + sag} 361 534 M345 610 Q379 595 385 532`);
    ctx.restore();
    trail(ctx, x - 76, ground - 7, -1, t + (right ? hoofInterval : 0), 1.12);
    ctx.restore();
  }
}

function sunrise(ctx: Context, paint: Paint, t: number, p: number) {
  // The sun remains between the riders as the tracks converge.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const light = ease((t - 0.56) / 3);
  ctx.fillStyle = '#fff8cb';
  ctx.globalAlpha = light * 0.95;
  ctx.beginPath();
  ctx.arc(663, 382 - 18 * light, 20, PI, tau);
  ctx.fill();
  pool(ctx, 663, 371, 183 + light * 120, 115 + light * 55, '#ffb048', 0.47 * light);
  pool(ctx, 663, 368, 355, 14, '#ffe489', light * 0.62);
  ctx.restore();
  for (const right of [false, true]) {
    const { scale, x, y } = recede(p, right);
    const { lift, pitch, swing } = ride(t, right);
    const center = right ? 1004 : 357;
    const floor = right ? 773 : 711;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.translate(center, floor);
    ctx.rotate(right ? 0.78 : -0.78);
    pool(ctx, right ? 135 : -135, 0, 278, 51, '#4e2132', 0.54);
    ctx.restore();
    pool(ctx, center, floor, 182, 38, '#42192a', 0.67 - 0.18 * lift);
    ctx.save();
    ctx.translate(0, -18 * lift);
    pivot(ctx, center, 505, 0.027 * pitch);
    if (right) {
      paint(dawn.sash, 1040, 291, 0.22 * sin(t * 19));
      paint(dawn.left, 896, 536, -0.16 * swing);
      paint(dawn.right, 945, 558, 0.15 * swing);
      rearFoot(ctx, false, -0.087 * swing, -0.39 * pitch);
      stride(ctx, paint, dawn.back, 1086, 525, 1097, 696, -0.087 * swing, -0.39 * pitch);
      rearFoot(ctx, true, 0.115 * swing, 0.37 * pitch);
      stride(ctx, paint, dawn.hind, 1026, 528, 1023, 696, 0.115 * swing, 0.37 * pitch);
      paint(dawn.cassim);
      reins(ctx, `M890 317 Q858 ${375 + 5 * pitch} 811 346 M894 315 Q898 371 916 340`);
      paint(dawn.swish, 1075, 463, 0.12 * pitch);
    } else {
      paint(dawn.scarf, 381, 195, 0.2 * sin(t * 20));
      paint(dawn.inner, 405, 526, 0.18 * swing);
      paint(dawn.fore, 462, 509, -0.17 * swing);
      stride(ctx, paint, dawn.far, 265, 506, 214, 609, 0.11 * swing, -0.34 * pitch);
      stride(ctx, paint, dawn.near, 327, 505, 327, 633, -0.18 * swing, 0.35 * pitch);
      paint(dawn.mahdi);
      reins(ctx, `M471 324 Q520 ${399 + 5 * pitch} 555 342 M468 320 Q470 399 419 311`);
      paint(dawn.tail, 274, 453, 0.15 * pitch);
    }
    ctx.restore();
    trail(ctx, center - 47, floor, -1, t, 1.24);
    trail(ctx, center + 6, floor, 1, t + hoofInterval, 1.29);
    ctx.restore();
  }
}

export function animateEscape(ctx: Context, images: Record<string, HTMLImageElement>) {
  let current: Escape | undefined;
  let paint: Paint;
  return (frame: Frame, art: HTMLImageElement) => {
    const { shot: { id, length }, time: t } = frame;
    if (id !== '12a' && id !== '12b' && id !== '13') return false;
    const width = id === '12b' ? 864 : 1344;
    if (id !== current) {
      current = id;
      paint = cut(ctx, art, width);
    }
    const p = clamp(t / length);
    const bg = images[backdrops[id]];
    ctx.save();
    ctx.scale(1600 / width, 1600 / width);
    if (id === '12a') {
      ctx.drawImage(bg, 0, 0, 1344, 756);
      torches(ctx, t);
      chase(ctx, paint, t, p);
    } else if (id === '12b') {
      // Track the dunes horizontally, settling on the moon as the camera rises.
      const drift = ease(p * 1.65);
      const extra = 122 * (1 - drift);
      ctx.drawImage(bg, -extra * drift, -extra * 1191 / 864, 864 + extra, 1191 + extra * 1191 / 864);
      for (const [x, y] of [[90, 139], [392, 241], [773, 330], [317, 37], [513, 239]]) {
        shine(ctx, x, y, 11, Math.max(0, sin(t * 3 + x)));
      }
      moonRide(ctx, paint, t, p);
    } else {
      ctx.drawImage(bg, 0, 0, 1344, 756);
      sunrise(ctx, paint, t, p);
    }
    ctx.restore();
    return true;
  };
}
