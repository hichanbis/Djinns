import { useLayoutEffect, useRef } from 'react';

const duration = 1120;
const coveredAt = 0.48;
const textureSize = 128;

function smooth(start: number, end: number, value: number): number {
  const fraction = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return fraction * fraction * (3 - 2 * fraction);
}

function noise(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function cloudNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const sx = smooth(0, 1, x - ix);
  const sy = smooth(0, 1, y - iy);
  return (noise(ix, iy) * (1 - sx) + noise(ix + 1, iy) * sx) * (1 - sy)
    + (noise(ix, iy + 1) * (1 - sx) + noise(ix + 1, iy + 1) * sx) * sy;
}

function makeCloudTexture(seed: number, tint: number) {
  const texture = document.createElement('canvas');
  texture.width = texture.height = textureSize;
  const context = texture.getContext('2d');
  if (!context) return texture;

  const image = context.createImageData(textureSize, textureSize);
  for (let y = 0; y < textureSize; y++) {
    for (let x = 0; x < textureSize; x++) {
      const u = x / textureSize;
      const v = y / textureSize;
      const broad = cloudNoise(u * 5 + seed, v * 5 + seed * 0.37);
      const wisps = cloudNoise(u * 12 + broad * 1.6 + seed, v * 12 + seed) * 0.31;
      const grain = cloudNoise(u * 28 + seed, v * 28) * 0.10;
      const radius = Math.hypot((u - 0.5) * 2, (v - 0.5) * 2.2);
      const density = broad * 0.59 + wisps + grain;
      const alpha = (1 - smooth(0.25, 0.98, radius)) * smooth(0.13, 0.75, density);
      // Layered sand and indigo with a sunlit rim on each billow.
      const light = (1 - v) * 22 + Math.floor(density * 5) * 6;
      const rim = smooth(0.45, 0.64, density) * (1 - smooth(0.64, 0.70, density)) * (1 - v);
      const pixel = (y * textureSize + x) * 4;
      image.data[pixel] = 16 + light + tint + 129 * rim;
      image.data[pixel + 1] = 24 + light + tint * 0.47 + 81 * rim;
      image.data[pixel + 2] = 48 + light - tint * 0.32 + 28 * rim;
      image.data[pixel + 3] = alpha * 255;
    }
  }
  context.putImageData(image, 0, 0);
  return texture;
}

const clouds = Array.from({ length: 22 }, (_, index) => ({
  x: (index * 0.618) % 1,
  y: (index * 0.271) % 1,
  size: 0.51 + (index % 5) * 0.088,
  depth: (index % 3) * 0.25,
  angle: (index * 1.37) % (2 * Math.PI),
}));

interface BattleSmokeProps {
  onCovered: () => void;
  onFinish: () => void;
}

export function BattleSmoke({ onCovered, onFinish }: BattleSmokeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const length = reduced ? 240 : duration;
    const textures = !reduced && context ? [makeCloudTexture(1, 0), makeCloudTexture(19, 35), makeCloudTexture(33, 78)] : [];
    let started = performance.now();
    let covered = false;
    let frame = 0;

    function render(now: number) {
      if (!canvas) return;
      let time = Math.min(1, (now - started) / length);
      const coverFrame = !covered && time >= coveredAt;
      if (coverFrame) {
        // Even when a frame is delayed, swap the scene with the viewport fully covered.
        started = now - coveredAt * length;
        time = coveredAt;
      }
      const opacity = smooth(0.03, coveredAt - 0.04, time) * (1 - smooth(0.54, 0.91, time));
      canvas.style.backgroundColor = `rgba(18, 24, 48, ${opacity})`;
      if (context && textures.length > 0) {
        const width = Math.max(1, Math.round(canvas.clientWidth * 0.66));
        const height = Math.max(1, Math.round(canvas.clientHeight * 0.66));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        context.clearRect(0, 0, width, height);
        const scale = Math.max(width, height * 1.2);
        for (const [index, cloud] of clouds.entries()) {
          const density = smooth(cloud.depth * 0.2, 0.32 + cloud.depth * 0.18, time)
            * (1 - smooth(0.59 + cloud.depth * 0.13, 1, time));
          if (density < 0.01) continue;
          const drift = smooth(0, 1, time) - 0.44;
          const size = cloud.size * scale * (0.65 + time * 0.26);
          context.save();
          context.globalAlpha = density * (0.88 - cloud.depth * 0.22);
          context.translate(width * cloud.x + drift * scale * (0.48 + cloud.depth), height * cloud.y - drift * scale * 0.18);
          context.rotate(cloud.angle + drift * 0.62);
          context.drawImage(textures[index % textures.length], -size / 2, -size / 2, size, size);
          context.restore();
        }
      }

      if (coverFrame) {
        covered = true;
        onCovered();
      }
      if (time < 1) frame = requestAnimationFrame(render);
      else onFinish();
    }

    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [onCovered, onFinish]);

  return <canvas ref={canvasRef} className="battle-smoke" aria-hidden="true" />;
}
