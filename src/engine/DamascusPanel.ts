import { damascusShot, sampleShot, type shotTiming } from '../core/damascus';
import type { MouthPose } from '../core/voice';
import { createShadow } from './DamascusShadow';

// All effects live in the same coordinate system as the original ink, including the sword edge.
export function createPanelRenderer(canvas: HTMLCanvasElement, art: HTMLImageElement,
  faces: Record<'blink' | 'smile' | 'speaking', HTMLImageElement>, timing: ReturnType<typeof shotTiming>) {
  const ctx = canvas.getContext('2d')!;
  const { camera, effects: { lights, dust, glint, smoke } } = damascusShot;
  const shadow = createShadow();
  const eyes = new Path2D('M783 221 Q807 185 846 197 L880 202 L909 193 L916 210 L913 253 L880 254 L870 242 L853 259 L789 254Z');
  // Keep the original irises, eyelids, nose and jaw registered through the change of tone.
  const brows = new Path2D('M784 222 L796 199 L854 194 L868 205 L911 194 L917 216 L879 224 L850 225 L809 218Z');
  const lips = new Path2D('M823 294 Q852 290 889 293 L885 325 L869 341 L844 340 L825 322Z');
  let mouthOpen = false;
  let lastCel = -1;
  const blade = new Path2D(glint.edge);
  const w = art.naturalWidth;
  const h = art.naturalHeight;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  function light(x: number, y: number, radius: number, strength: number) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, '#ffcb65');
    glow.addColorStop(1, '#ff993300');
    ctx.globalAlpha = strength;
    ctx.fillStyle = glow;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function overlay(image: HTMLImageElement, mask: Path2D) {
    ctx.save();
    ctx.clip(mask);
    ctx.drawImage(image, damascusShot.faces.x, damascusShot.faces.y);
    ctx.restore();
  }

  return (time: number, voice: MouthPose | undefined | null) => {
    const still = motion.matches;
    const frame = sampleShot(time, still, timing);
    const density = Math.min(2, Math.min(canvas.clientWidth / w, canvas.clientHeight / h) * devicePixelRatio);
    const width = Math.round(w * density);
    const height = Math.round(h * density);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.scale(width / w, height / h);
    ctx.translate(camera.x * (1 - frame.zoom), camera.y * (1 - frame.zoom));
    ctx.scale(frame.zoom, frame.zoom);
    ctx.drawImage(art, 0, 0);
    shadow(ctx, frame.shadow);
    if (frame.blinking) overlay(faces.blink, eyes);
    else if (frame.smiling) overlay(faces.smile, brows);
    // Hold each drawing for two frames at 24 fps. Hysteresis avoids chatter on consonants.
    if (time - lastCel >= 1 / 12 || !voice) {
      mouthOpen = (voice?.open ?? 0) > (mouthOpen ? 0.13 : 0.27);
      lastCel = time;
    }
    if (frame.smiling) overlay(mouthOpen ? faces.speaking : faces.smile, lips);
    else if (!mouthOpen) overlay(faces.blink, lips);
    ctx.globalCompositeOperation = 'screen';

    const flicker = still ? 0.75 : 0.65 + 0.24 * Math.sin(5.1 * time) + 0.1 * Math.sin(12.3 * time);
    for (const lamp of lights) light(lamp.x, lamp.y, lamp.radius, lamp.strength * flicker);

    // Low-discrepancy starting positions. Fade out at the edges before wrapping.
    ctx.fillStyle = '#ffdb91';
    for (let i = 1; !still && i <= dust.count; i++) {
      const phase = (i * 0.381966 + time * (0.034 + (i % 5) * 0.008)) % 1;
      const x = dust.x + dust.width * ((i * 0.754878) % 1) + 9 * Math.sin(time + i);
      const y = dust.y + dust.height * (1 - phase);
      ctx.globalAlpha = Math.sin(Math.PI * phase) * (0.44 + 0.26 * Math.sin(i + time * 2));
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 4) * 0.56, 0, 2 * Math.PI);
      ctx.fill();
    }

    const sweep = (time - glint.at) / glint.duration;
    if (!still && sweep > 0 && sweep < 1) {
      const y = glint.fromY + (glint.toY - glint.fromY) * sweep;
      const band = ctx.createLinearGradient(0, y - 90, 0, y + 90);
      band.addColorStop(0, '#fff3d300');
      band.addColorStop(0.5, '#fffdf1');
      band.addColorStop(1, '#fff3d300');
      ctx.save();
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = band;
      ctx.lineWidth = 6;
      ctx.shadowBlur = 20;
      ctx.shadowColor = '#ffe1a3';
      ctx.stroke(blade);
      ctx.restore();
    }

    // Blue stage smoke rolls along the bottom of the courtyard.
    ctx.scale(1, 0.45);
    const drift = still ? 0 : time;
    for (let i = 0; i < 13; i++) {
      const x = (310 * i + drift * smoke.speed * (1 + i % 3 * 0.35)) % 2400 - 360;
      const y = 1760 + 165 * Math.sin(i * 4 + drift * 0.85);
      const haze = ctx.createRadialGradient(x, y, 0, x, y, 330);
      haze.addColorStop(0, '#afdcff');
      haze.addColorStop(1, '#759adc00');
      ctx.globalAlpha = smoke.opacity * (0.62 + 0.34 * Math.sin(i + drift));
      ctx.fillStyle = haze;
      ctx.fillRect(x - 330, y - 330, 660, 660);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    return frame;
  };
}
