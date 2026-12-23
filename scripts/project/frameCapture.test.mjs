import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { expect, it } from 'vitest';
import { captureViewport, createEncoder, installFrameClock } from './frameCapture.mjs';

it('rechecks a repeated screenshot once and preserves a real pause', async () => {
  const renders = ['a', 'a', 'b', 'b', 'b'];
  const cdp = { send: async () => ({ data: Buffer.from(renders.shift()).toString('base64') }) };
  const frames = [];
  const encoder = { write: jpeg => frames.push(jpeg.toString()) };
  for (let frame = 0; frame < 3; frame++) await captureViewport(cdp, encoder);
  expect(frames).toEqual(['a', 'b', 'b']);
  expect(renders).toHaveLength(0);
});

// Opt in on machines equipped with Chrome and FFmpeg. Decode a binary frame
// counter to catch repeated renders even when container timestamps are perfect.
it.runIf(process.env.DJINNS_CAPTURE_TEST === '1')('preserves all 300 renders and the game clock over ten seconds', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'djinns-clock-'));
  const output = path.join(dir, 'counter.webm');
  let browser, encoder;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 180, height: 60 } });
    await page.setContent('<body style="margin:0"><canvas width="180" height="60"></canvas></body>');
    const tick = await installFrameClock(page);
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => {
      const ctx = document.querySelector('canvas').getContext('2d');
      const start = performance.now();
      window.count = 0;
      window.setTimeout(() => { window.timer = true; }, 10000);
      requestAnimationFrame(function draw(t) {
        window.elapsed = t - start;
        const id = ++window.count;
        for (let bit = 0; bit < 9; bit++) {
          ctx.fillStyle = id & (1 << bit) ? 'white' : 'black';
          ctx.fillRect(bit * 20, 0, 20, 60);
        }
        requestAnimationFrame(draw);
      });
    });
    encoder = createEncoder(output);
    for (let index = 0; index < 300; index++) {
      await tick();
      await captureViewport(cdp, encoder);
    }
    const { timing } = await encoder.finish();
    encoder = undefined;
    expect(timing).toMatchObject({ durationMs: 10000, frameCount: 300, maxGapMs: 34 });
    expect(await page.evaluate(() => [window.count, window.elapsed, window.timer])).toEqual([300, 10000, true]);

    const player = await browser.newPage();
    const ids = await player.evaluate(async base64 => {
      const video = document.createElement('video');
      const data = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      video.src = URL.createObjectURL(new Blob([data], { type: 'video/webm' }));
      await new Promise(resolve => { video.onloadeddata = resolve; });
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const ids = [];
      for (let i = 0; i < 300; i++) {
        await new Promise(resolve => {
          video.onseeked = resolve;
          video.currentTime = (i + 0.5) / 30;
        });
        ctx.drawImage(video, 0, 0);
        let id = 0;
        for (let bit = 0; bit < 9; bit++) {
          if (ctx.getImageData(bit * 20 + 10, 30, 1, 1).data[0] > 128) id |= 1 << bit;
        }
        ids.push(id);
      }
      return ids;
    }, (await readFile(output)).toString('base64'));
    ids.forEach((id, i) => expect(id, `frame ${i + 1}`).toBe(i + 1));
  } finally {
    encoder?.abort();
    await browser?.close();
    await rm(dir, { recursive: true, force: true });
  }
}, 120000);

it.runIf(process.env.DJINNS_CAPTURE_TEST === '1')('keeps the road visible on handover and fades only at the halt', async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ reducedMotion: 'no-preference' });
    await page.setContent('<main class="game-viewport" data-phase="intro"><div class="canvas-host"></div></main>');
    await page.addStyleTag({ content: await readFile(new URL('../../src/styles/theme.css', import.meta.url), 'utf8') });
    const animation = () => page.locator('.canvas-host').evaluate(node => getComputedStyle(node).animationName);
    await page.locator('main').evaluate(node => { node.dataset.phase = 'exploration'; });
    expect(await animation()).toBe('none');
    await page.locator('main').evaluate(node => {
      node.dataset.phase = 'cinematic';
      node.dataset.beat = 'return';
    });
    expect(await animation()).toBe('road-fade');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await animation()).toBe('none');
  } finally {
    await browser.close();
  }
});
