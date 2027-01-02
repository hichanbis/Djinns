import { damascusShot } from '../core/damascus';
import { panelFile, panels, type Frame, type Panel, type Sequence } from '../core/damascusSequence';
import type { MouthPose } from '../core/voice';
import { animateEscape, backdrops } from './DamascusEscape';
import { acting } from './DamascusActing';
import { createPanelRenderer } from './DamascusPanel';
import { createCourtyardShadow } from './DamascusShadow';

const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const p = clamp(x);
  return p * p * (3 - 2 * p);
}

// Coordinates for lighting/camera are on a 1600 × 900 stage. The book can be
// re-exported at a higher resolution without moving the lights.
export function camera(frame: Pick<Frame, 'shot' | 'time'>, still: boolean) {
  const { shot: { id, length }, time: t } = frame;
  const p = ease(t / length);
  let zoom = 1, x = 800, y = 450, dx = 0, dy = 0;
  if (!still) switch (id) {
    case '01': zoom = 1 + 0.13 * p; x = 1010; y = 570; break;
    case '02': zoom = 1.088 - 0.033 * p; x = 1560 * p; y = 188; break;
    case '03': zoom = 1.1 + 0.48 * p; x = 1100; y = 570; break;
    case '05': zoom = 2 - 0.98 * ease((t - 0.47) / 0.74); x = 1580; y = 84; break;
    case '06': zoom = 1.24 - 0.23 * ease(t / 1.12); x = 1100; y = 125; break;
    // Keep both the pulley and the foot of the screen in shot. Match the lens
    // and pivot across the break so the masonry does not jump on impact.
    case '07a':
    case '07b':
      zoom = 1.02 + 0.045 * (id === '07a' ? p : 1 - p);
      x = 815;
      y = 210;
      break;
    case '08': zoom = 1.16 - 0.12 * ease(t / 0.65); x = 440; y = 680; break;
    case '09': zoom = 1.02 + 0.38 * p + 0.19 * ease((t / length - 0.64) / 0.2); x = 700; y = 125; break;
    case '10': {
      // Hold the framing through the breath. Push in on “Gardes !”.
      const cue = frame.shot.cues[0];
      const phase = (t - cue.at) / cue.length;
      zoom = 1.02 + 0.1 * ease(t / 0.24) + 0.08 * ease((phase - 0.44) / 0.08)
        + 0.17 * ease((phase - 0.81) / 0.065);
      y = 300;
      break;
    }
    case '11': zoom = 1.19 + 0.09 * p - 0.2 * ease((t / length - 0.77) * 6); x = 770; y = 245; break;
    case '12a': zoom = 1.04 + 0.1 * p; x = 270; dy = 2 * Math.sin(t * 15); break;
    case '12b':
      dy = -1301 + 828 * ease(t / 2.47) + 473 * ease((t - 3.06) / 2.14);
      break;
    case '13': zoom = 1 + 0.075 * (1 - p); y = 670; break;
  }
  if (still && id === '12b') dy = -604;
  if (!still && (id === '07b' || id === '08' || id === '11')) {
    const kick = (id === '08' ? 32 : 16) * Math.exp(-5 * t);
    dx = kick * Math.sin(61 * t);
    dy = kick * Math.sin(43 * t);
  }
  return { zoom, dx: x * (1 - zoom) + dx, dy: y * (1 - zoom) + dy };
}

export async function loadIllustrations() {
  const { blink, smile, speaking } = damascusShot.faces;
  const names = [...panels.map(panelFile), ...Object.values(backdrops), 'backdrop-02.jpg', blink, smile, speaking, 'acting.jpg', 'mahdi.png'];
  const images = await Promise.all(names.map(async name => {
    const img = new Image();
    img.src = import.meta.env.BASE_URL + damascusShot.directory + name;
    await img.decode();
    return [name, img] as const;
  }));
  return Object.fromEntries(images);
}

export function createScene(canvas: HTMLCanvasElement, images: Record<string, HTMLImageElement>, scene: Sequence) {
  const ctx = canvas.getContext('2d')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const faces = damascusShot.faces;
  const closeup = createPanelRenderer(canvas, images[damascusShot.image], {
    blink: images[faces.blink], smile: images[faces.smile], speaking: images[faces.speaking],
  }, scene.closeup);
  const escape = animateEscape(ctx, images);
  const courtyardShadow = createCourtyardShadow();
  const animate = acting(images['acting.jpg'], images['mahdi.png']);
  const outgoing = document.createElement('canvas');
  let last: Panel | undefined;

  return (frame: Frame, pose: MouthPose | undefined | null) => {
    const { shot: { id, dissolve }, time } = frame;
    if (last !== id) {
      if (dissolve) {
        outgoing.width = canvas.width;
        outgoing.height = canvas.height;
        outgoing.getContext('2d')!.drawImage(canvas, 0, 0);
      }
      last = id;
      canvas.dataset.panel = id;
    }
    if (id === '04') return closeup(time, pose);
    const still = motion.matches;
    const art = images[panelFile(id)];
    const width = Math.min(3200, Math.round(Math.min(canvas.clientWidth, canvas.clientHeight * 16 / 9) * devicePixelRatio));
    const height = Math.round(width * 9 / 16);
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    const { zoom, dx, dy } = camera(frame, still);
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.scale(width / 1600, height / 900);
    ctx.translate(dx, dy);
    ctx.scale(zoom, zoom);
    if (still || !escape(frame, art)) {
      const base = id === '02' && !still ? images['backdrop-02.jpg'] : art;
      ctx.save();
      const scale = Math.max(1600 / base.naturalWidth, 900 / base.naturalHeight);
      ctx.translate((1600 - base.naturalWidth * scale) / 2, 0);
      ctx.scale(scale, scale);
      ctx.drawImage(base, 0, 0);
      animate(ctx, frame, pose, still);
      ctx.restore();
      if (id === '02' && !still) courtyardShadow(ctx, panelTwoShadowPose(time, false));
    }
    effects(ctx, id, still ? 0 : time, still);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    if (time < dissolve) {
      const progress = time / dissolve;
      ctx.save();
      if (id === '13') {
        // Dip through the night sky so the two views of the riders never overlap.
        if (progress < 0.5) ctx.drawImage(outgoing, 0, 0, width, height);
        ctx.fillStyle = '#061635';
        ctx.globalAlpha = ease(1 - Math.abs(2 * progress - 1));
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.globalAlpha = 1 - ease(progress);
        ctx.drawImage(outgoing, 0, 0, width, height);
      }
      ctx.restore();
    }
  };
}

function effects(ctx: CanvasRenderingContext2D, id: Panel, t: number, still: boolean) {
  const flicker = 0.78 + 0.14 * Math.sin(7 * t) + 0.08 * Math.sin(18 * t);
  ctx.globalCompositeOperation = 'screen';
  function glow(x: number, y: number, r: number, strength: number, color = '#ffae45') {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color + '00');
    ctx.fillStyle = gradient;
    ctx.globalAlpha = clamp(strength);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function glint(x: number, y: number, at: number) {
    const p = Math.sin(Math.PI * clamp((t - at) / 0.55));
    if (p <= 0) return;
    glow(x, y, 76, p);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 0.75);
    ctx.scale(p, p);
    ctx.fillStyle = '#fffbee';
    ctx.fill(new Path2D('M0 -43 L3 -3 L28 0 L3 3 L0 43 L-3 3 L-28 0 L-3 -3Z'));
    ctx.restore();
  }
  function haze(y: number, alpha: number) {
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(1, 0.42);
    for (let i = 0; i < 13; i++) {
      const x = (310 * i + t * (44 + i % 3 * 20)) % 2400 - 360;
      glow(x, 150 * Math.sin(i * 4 + t), 310, alpha * (0.66 + 0.34 * Math.sin(i + t)), '#9cbff6');
    }
    ctx.restore();
  }
  function embers(x: number, y: number, radius: number, rise: number, speed: number) {
    if (still) return;
    ctx.fillStyle = '#ffcb68';
    for (let i = 1; i <= 65; i++) {
      const p = (i * 0.381966 + t * speed * (1 + i % 6 * 0.15)) % 1;
      const drift = radius * Math.sin(78 * i) * (0.2 + p) + Math.sin(i + t * 5) * 18;
      ctx.globalAlpha = Math.sin(Math.PI * p) * flicker;
      ctx.beginPath();
      ctx.ellipse(x + drift, y - rise * p, 1 + i % 2, 2 + i % 5, drift / radius, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  function burst(x: number, y: number) {
    if (still || t >= 1.28) return;
    glow(x, y, 570, 0.93 * Math.exp(-7 * t));
    ctx.lineWidth = 2.8;
    for (let i = 1; i <= 78; i++) {
      const vx = 660 * Math.cos(i * 2.4) * (0.35 + i % 7 / 8);
      const vy = -680 * Math.abs(Math.sin(i * 3.12)) - 80;
      ctx.globalAlpha = 0.94 * (1 - t / 1.28);
      ctx.strokeStyle = i % 4 ? '#ffb54d' : '#ffffbe';
      ctx.beginPath();
      ctx.moveTo(x + t * vx, y + t * (vy + 550 * t));
      ctx.lineTo(x + (t - 0.023) * vx, y + (t - 0.023) * (vy + 550 * (t - 0.023)));
      ctx.stroke();
    }
  }

  switch (id) {
    case '01':
      glow(986, 125, 172, 0.26, '#b7deff');
      for (const [x, y] of [[114, 616], [271, 750], [480, 695], [528, 531], [1020, 756], [1127, 796]]) {
        glow(x, y, 100, 0.5 * flicker + 0.14 * Math.sin(x + t * 5));
      }
      haze(552, 0.065);
      break;
    case '02':
      panelTwoEffects(ctx, t, still, flicker, glow, glint, haze);
      break;
    case '03':
      glow(1174, 163, 245, flicker * 0.43);
      glow(177, 298, 114, flicker * 0.52);
      haze(765, 0.18);
      glint(995, 316, 0.72);
      break;
    case '05':
      glow(95, 137, 215, flicker * 0.6);
      glow(941, 597, 96, flicker * 0.38);
      glow(590, 526, 190, 0.45 * Math.exp(-3 * Math.abs(t - 1.31)));
      glint(563, 475, 1.08);
      break;
    case '06':
      glint(1436, 53, 1.17);
      glow(1510, 586, 151, flicker * 0.52);
      glow(416, 630, 135, flicker * 0.48);
      haze(840, 0.24);
      break;
    case '07a':
      // Small moving cores follow the painted flame, without moving the puppet's outline.
      for (let i = 0; i < 13; i++) {
        const p = (t * 1.57 + i * 0.381966) % 1;
        const x = 731 + 36 * p + (i % 2 ? 1 : -1) * (96 * Math.sin(Math.PI * p) + 12 * Math.sin(22 * p + t));
        glow(x, 504 - p * 414, 35 + p * 22, Math.sin(p * Math.PI) * 0.77, '#ffc324');
      }
      glow(731, 503, 224, flicker * 0.77);
      glow(764, 254, 314, flicker * 0.34);
      glow(651, 644, 72, flicker * 0.84, '#89d8ff');
      glow(823, 650, 72, flicker * 0.84, '#89d8ff');
      embers(731, 505, 198, 538, 0.76);
      if (!still) glow(768, 192, 60, ease((t - 1.73) / 0.4));
      break;
    case '07b':
      burst(738, 556);
      embers(773, 547, 170, 408, 0.78);
      break;
    case '08':
      burst(1120, 722);
      glow(1120, 740, 284, flicker * 0.8);
      haze(795, 0.39);
      break;
    case '09':
      for (const x of [348, 1082, 1410]) {
        for (let i = 0; i < 7; i++) {
          const p = (i / 7 + t / 5) % 1;
          glow(x + Math.sin(p * 9 + t + x) * 48, 463 - 528 * p, 73 + p * 90,
            Math.sin(Math.PI * p) * 0.15, '#cfcbcc');
        }
      }
      glint(651, 224, 2.64);
      glow(200, 562, 155, flicker * 0.28);
      break;
    case '10':
      glint(1285, 297, 0.56);
      glint(364, 270, 2.23);
      glow(237, 114, 177, flicker * 0.6);
      glow(1222, 114, 177, flicker * 0.6);
      break;
    case '11':
      glow(383, 122, 216, flicker * 0.52);
      glint(156, 330, 2.68);
      break;
    case '12a':
      embers(981, 370, 45, 122, 0.64);
      haze(884, 0.17);
      break;
    case '12b':
      glow(1266, 319, 360, 0.24, '#c6eaff');
      haze(1920, 0.27);
      break;
    case '13':
      glow(790, 442, 280, 0.18, '#ffdc86');
      break;
  }
}

const panelTwoBladePath = 'M750 582 Q715 538 702 478';

// Subtle lantern-puppet sway & claw flex for the giant projected demon shadow on panel 02.
export function panelTwoShadowPose(seconds: number, reducedMotion: boolean) {
  if (reducedMotion) return { tilt: 0, rise: 0, head: 0, arm: 0, opacity: 0.9 };
  const t = seconds;
  const reach = ease((t - 1.15) / 1.35) - ease((t - 3.25) / 1.15);
  return {
    tilt: 0.03 * Math.sin(t * 1.95) + 0.011 * Math.sin(t * 3.6),
    rise: 9 * Math.sin(t * 2.35) + 14 * reach,
    head: 0.075 * Math.sin(t * 2.65) + 0.06 * reach,
    arm: 0.13 * Math.sin(t * 2.15) + 0.11 * reach,
    opacity: 0.9 + 0.04 * Math.sin(t * 6.8) + 0.02 * Math.sin(t * 14.1),
  };
}

function panelTwoEffects(
  ctx: CanvasRenderingContext2D,
  t: number,
  still: boolean,
  flicker: number,
  glow: (x: number, y: number, r: number, strength: number, color?: string) => void,
  glint: (x: number, y: number, at: number) => void,
  haze: (y: number, alpha: number) => void,
) {
  const sway = still ? 0 : Math.sin(t * 2.7) * 12 + Math.sin(t * 6.3) * 4;
  ctx.globalCompositeOperation = 'screen';

  // 1. Volumetric amber projection cone rising from Mahdi's lantern onto the wall
  // (starts above the lantern glass and tapers cleanly inside the stone corner).
  ctx.save();
  const beam = ctx.createLinearGradient(294, 600, 195 + sway, 48);
  beam.addColorStop(0, 'rgba(255, 206, 102, 0.28)');
  beam.addColorStop(0.5, 'rgba(255, 174, 72, 0.13)');
  beam.addColorStop(1, 'rgba(255, 160, 56, 0)');
  ctx.fillStyle = beam;
  ctx.globalAlpha = 0.54 + 0.24 * flicker;
  ctx.beginPath();
  ctx.moveTo(284, 602);
  ctx.lineTo(314, 594);
  ctx.lineTo(404 + sway * 0.45, 36);
  ctx.lineTo(18 + sway * 0.85, 92);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 2. All six courtyard lanterns with staggered flame flickers.
  glow(104, 146, 172, flicker * 0.54);
  glow(104, 146, 54, flicker * 0.72, '#ffdf88');
  glow(303, 626, 185, flicker * 0.36);
  glow(303, 626, 56, flicker * 0.76, '#ffe699');
  const archLanterns: readonly [number, number, number, number][] = [
    [566, 405, 118, 0.44],
    [777, 405, 128, 0.46],
    [1311, 405, 118, 0.44],
    [1496, 178, 215, 0.56],
  ];
  for (const [lx, ly, r, base] of archLanterns) {
    const f = still ? 0.82 : 0.76 + 0.15 * Math.sin(6.3 * t + lx * 0.03) + 0.09 * Math.sin(15.7 * t + ly * 0.04);
    glow(lx, ly, r, base * f);
    glow(lx, ly, r * 0.3, base * 1.15 * f, '#ffe292');
  }

  // 4. Active glowing blue smoke machine (vials, nozzle jet, chimney & floor mist).
  const machinePulse = still ? 0.85 : 0.76 + 0.24 * Math.sin(t * 5.2);
  glow(93, 677, 68, 0.62 * machinePulse, '#62d4ff');
  glow(228, 695, 58, 0.58 * machinePulse, '#62d4ff');
  glow(192, 745, 96, 0.74 * machinePulse, '#7de0ff');
  glow(162, 622, 64, 0.26 * flicker, '#ffcf76');

  // Rising bluish-white smoke curling out of the brass chimney stack.
  for (let i = 0; i < 11; i++) {
    const p = (t / 3.4 + i / 11) % 1;
    const sx = 160 + 46 * Math.sin(p * 7.5 - t * 1.4 + i) + p * 34;
    const sy = 548 - p * 315;
    glow(sx, sy, 46 + p * 68, Math.sin(p * Math.PI) * 0.3, '#b8ddff');
  }

  // Horizontal billowing smoke jet pouring out of the circular nozzle across the tiles.
  for (let i = 0; i < 14; i++) {
    const p = (t / 2.9 + i / 14) % 1;
    const sx = 192 + p * 1240;
    const sy = 758 + 38 * Math.sin(p * 11 - t * 2.1 + i * 1.3) + p * 38;
    const r = 44 + p * 135;
    glow(sx, sy, r, Math.sin(p * Math.PI) * (0.34 - 0.12 * p), '#a8d6ff');
  }

  // Delicate drifting wisps curling along the courtyard floor.
  if (!still) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#cbe7ff';
    for (let i = 0; i < 8; i++) {
      const p = (t / 3.8 + i / 8) % 1;
      const x = 185 + p * 1360;
      const y = 780 + 26 * Math.sin(i * 2.7 + t * 1.6);
      const w = 68 + p * 95;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.24;
      ctx.lineWidth = 4 + p * 5;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.5, y + 10);
      ctx.bezierCurveTo(x - w * 0.15, y - 22, x + w * 0.2, y + 18, x + w * 0.5, y - 14);
      ctx.stroke();
    }
    ctx.restore();
  }
  haze(804, 0.36);

  // 5. Floating golden dust motes in the lantern-lit air (continuity with panel 04).
  if (!still) {
    ctx.fillStyle = '#ffdf96';
    for (let i = 1; i <= 36; i++) {
      const p = (i * 0.381966 + t * (0.045 + (i % 5) * 0.011)) % 1;
      const mx = 22 + 405 * ((i * 0.754878) % 1) + 12 * Math.sin(t * 1.4 + i);
      const my = 655 - 615 * p;
      ctx.globalAlpha = Math.sin(Math.PI * p) * (0.42 + 0.26 * Math.sin(i + t * 2.4));
      ctx.beginPath();
      ctx.arc(mx, my, 1.1 + (i % 4) * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 6. Cassim's raised scimitar traveling blade gleam + star glint, plus merchant glint.
  const sweep = (t - 1.45) / 0.8;
  if (!still && sweep > 0 && sweep < 1) {
    const sy = 582 - 104 * sweep;
    const band = ctx.createLinearGradient(0, sy - 42, 0, sy + 42);
    band.addColorStop(0, '#fff4d600');
    band.addColorStop(0.5, '#fffef4');
    band.addColorStop(1, '#fff4d600');
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = band;
    ctx.lineWidth = 5;
    ctx.shadowBlur = 16;
    ctx.shadowColor = '#ffe09c';
    ctx.stroke(new Path2D(panelTwoBladePath));
    ctx.restore();
  }
  glint(708, 496, 2.05);
  glint(1144, 462, 3.25);

  // 7. Corrected crescent moon halo, distant dome moonlight, and twinkling stars.
  glow(1160, 62, 165, 0.22, '#a7d6ff');
  glow(1390, 175, 115, 0.11, '#8ec2ff');
  if (!still) {
    const stars: readonly [number, number][] = [
      [495, 58], [670, 38], [745, 96], [890, 72], [1030, 34], [1235, 86], [1340, 42],
    ];
    for (const [sx, sy] of stars) {
      const tw = Math.max(0, Math.sin(t * 3.1 + sx * 0.05));
      if (tw <= 0.15) continue;
      glow(sx, sy, 12, 0.45 * tw, '#dff0ff');
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(0.18 * tw, 0.18 * tw);
      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.85 * tw;
      ctx.fill(new Path2D('M0 -28 L3 -3 L22 0 L3 3 L0 28 L-3 3 L-22 0 L-3 -3Z'));
      ctx.restore();
    }
  }
}
