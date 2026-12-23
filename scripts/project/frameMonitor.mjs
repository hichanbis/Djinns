// Executed inside the game page, with the native browser clock and no encoder.
export function startFrameMonitor() {
  const viewport = document.querySelector('main.game-viewport');
  const gl = viewport.querySelector('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
  const intervals = {};
  const slowFrames = [];
  let previousBeat;
  let previous;
  let previousPhase;
  function sample(time) {
    const phase = viewport.querySelector('.pm') ? 'menu' : viewport.dataset.phase;
    const beat = viewport.dataset.beat;
    if (previous !== undefined && time > previous) {
      const ms = time - previous;
      (intervals[previousPhase] ??= []).push(ms);
      if (ms > 50) slowFrames.push({
        from: previousBeat ?? previousPhase, to: beat ?? phase, ms: Number(ms.toFixed(2)),
      });
    }
    previousBeat = beat;
    previousPhase = phase;
    previous = time;
    id = requestAnimationFrame(sample);
  }
  let id = requestAnimationFrame(sample);
  window.__frameMonitor = () => {
    cancelAnimationFrame(id);
    return { intervals, renderer, slowFrames };
  };
}

export function measureFrameIntervals(intervals) {
  return Object.fromEntries(Object.entries(intervals).map(([phase, times]) => {
    if (!times.length || times.some(t => !Number.isFinite(t) || t <= 0)) {
      throw new Error('Intervalles de rendu invalides pour ' + phase);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const durationMs = times.reduce((sum, t) => sum + t, 0);
    const round = n => Number(n.toFixed(2));
    return [phase, {
      samples: times.length,
      durationMs: round(durationMs),
      averageFps: round(times.length * 1000 / durationMs),
      p95Ms: round(sorted[Math.ceil(times.length * 0.95) - 1]),
      maxMs: round(sorted.at(-1)),
      over50Ms: times.filter(t => t > 50).length,
    }];
  }));
}
