import { damascusShot } from '../core/damascus';
import { panelFile, panels, type Frame, type Panel, type Sequence } from '../core/damascusSequence';
import type { MouthPose } from '../core/voice';
import { animateEscape, backdrops } from './DamascusEscape';
import { acting } from './DamascusActing';
import { createPanelRenderer } from './DamascusPanel';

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
    case '02': zoom = 1.09 - 0.07 * p; x = 66; y = 165; break;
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
  const names = [...panels.map(panelFile), ...Object.values(backdrops), blink, smile, speaking, 'acting.jpg', 'mahdi.png'];
  const images = await Promise.all(names.map(async name => {
    const img = new Image();
    img.src = import.meta.env.BASE_URL + damascusShot.directory + name;
    await img.decode();
    return [name, img] as const;
  }));
  return Object.fromEntries(images);
}

export function createScene(canvas: HTMLCanvasElement, images: Record<string, HTMLImageElement>, scene: Sequence) {
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const faces = damascusShot.faces;
  const closeup = createPanelRenderer(canvas, images[damascusShot.image], {
    blink: images[faces.blink], smile: images[faces.smile], speaking: images[faces.speaking],
  }, scene.closeup);
  const escape = animateEscape(ctx, images);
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
    ctx.scale(width / 1600, height / 900);
    ctx.translate(dx, dy);
    ctx.scale(zoom, zoom);
    if (still || !escape(frame, art)) {
      ctx.save();
      const scale = Math.max(1600 / art.naturalWidth, 900 / art.naturalHeight);
      ctx.translate((1600 - art.naturalWidth * scale) / 2, 0);
      ctx.scale(scale, scale);
      ctx.drawImage(art, 0, 0);
      animate(ctx, frame, pose, still);
      ctx.restore();
    }
    effects(ctx, id, still ? 0 : time, still);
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
      glow(105, 142, 156, flicker * 0.53);
      glow(224, 586, 290, flicker * 0.7);
      glow(1415, 65, 158, 0.16, '#92cdff');
      for (let i = 0; i < 10; i++) {
        const p = (t / 4 + i / 10) % 1;
        glow(180 + 54 * Math.sin(9 * p - t), 655 - p * 445, 84, Math.sin(p * Math.PI) * 0.25, '#bcdfff');
      }
      haze(801, 0.32);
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
