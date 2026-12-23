import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { measureWebmTiming } from './webmTiming.mjs';

export const FPS = 30;

function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  const root = path.dirname(createRequire(import.meta.url).resolve('playwright-core'));
  const { browsers } = JSON.parse(readFileSync(path.join(root, 'browsers.json'), 'utf8'));
  const { revision } = browsers.find(b => b.name === 'ffmpeg');
  const cache = chromium.executablePath().split(/[\\/]chromium-\d+[\\/]/)[0];
  const file = { win32: 'ffmpeg-win64.exe', darwin: 'ffmpeg-mac', linux: 'ffmpeg-linux' }[process.platform];
  const bundled = path.join(cache, 'ffmpeg-' + revision, file);
  return existsSync(bundled) ? bundled : 'ffmpeg';
}

// One JPEG per simulation step. Never enqueue the next step until the pipe accepts this one.
export function createEncoder(output) {
  const child = spawn(ffmpegPath(), [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS),
    '-c:v', 'mjpeg', '-i', 'pipe:0', '-an', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p',
    '-deadline', 'realtime', '-cpu-used', '5', '-threads', '4', '-b:v', '0', '-crf', '22',
    '-lag-in-frames', '0', '-auto-alt-ref', '0', '-f', 'webm', output,
  ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let frames = 0;
  let diagnostic = '';
  child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-2000); });
  child.on('error', error => { diagnostic = error.message + ' — node node_modules/playwright-core/cli.js install ffmpeg'; });
  child.stdin.on('error', error => { diagnostic ||= error.message; });
  const closed = new Promise(resolve => child.once('close', resolve));
  return {
    async write(jpeg) {
      const error = await new Promise(resolve => child.stdin.write(jpeg, resolve));
      if (error) {
        child.kill();
        await closed;
        throw new Error(diagnostic || error.message);
      }
      frames++;
    },
    async finish() {
      child.stdin.end();
      if (await closed !== 0) throw new Error('FFmpeg : ' + diagnostic);
      const data = await readFile(output);
      return { bytes: data.length, frames, timing: measureWebmTiming(data, frames) };
    },
    abort() { child.kill(); },
  };
}

const previousCapture = new WeakMap();

// Capture the compositor so React menus, dialogue and smoke are present too.
export async function captureViewport(cdp, encoder) {
  const capture = () => cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95 });
  let { data } = await capture();
  // A busy compositor can still present the preceding frame. Retry once
  // without advancing the simulation, retaining genuine static frames.
  if (data === previousCapture.get(encoder)) ({ data } = await capture());
  previousCapture.set(encoder, data);
  await encoder.write(Buffer.from(data, 'base64'));
}

// Playwright runs JS timers on integer milliseconds. Drive rAF separately so that
// Three.Clock and the combat timeline see exactly one tick per output frame.
export async function installFrameClock(page) {
  const epoch = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: epoch });
  await page.clock.pauseAt(new Date(epoch.getTime() + 60_000));
  await page.evaluate(() => {
    const pending = new Map();
    const animationStart = new WeakMap();
    let serial = 0;
    const origin = performance.now();
    let now = origin;
    performance.now = () => now;
    window.requestAnimationFrame = callback => {
      pending.set(++serial, callback);
      return serial;
    };
    window.cancelAnimationFrame = id => pending.delete(id);
    window.__stepRender = ms => {
      now = origin + ms;
      if (!pending.size) throw new Error('Aucun rendu programmé.');
      for (const [id, callback] of [...pending]) {
        if (pending.delete(id)) callback(now);
      }
    };
    window.__stepCss = ms => {
      for (const animation of document.getAnimations()) {
        if (!animationStart.has(animation)) {
          animation.pause();
          animationStart.set(animation, ms);
        }
        animation.currentTime = ms - animationStart.get(animation);
      }
      return document.querySelector('main.game-viewport')?.dataset.phase;
    };
  });
  let frame = 0;
  return async () => {
    const previous = Math.round(frame * 1000 / FPS);
    const ms = ++frame * 1000 / FPS;
    await page.clock.runFor(Math.round(ms) - previous);
    await page.evaluate(t => window.__stepRender(t), ms);
    return page.evaluate(t => window.__stepCss(t), ms);
  };
}
