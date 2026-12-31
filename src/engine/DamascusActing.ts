import type { Frame, Panel } from '../core/damascusSequence';
import type { MouthPose } from '../core/voice';

// Each tile is registered against a square on the original drawing. Only the ink inside
// the two masks changes. Keep the nose, jaw, turban and glasses on the master drawing.
type Cel = {
  tile: number; x: number; y: number; size: number;
  eyes: string; mouth: string; blinks: number[];
};
const faces: Partial<Record<Panel, Cel>> = {
  '03': {
    tile: 0, x: 1500, y: 510, size: 360, blinks: [1.32, 3.46],
    eyes: 'M110 149 L158 134 L177 178 L157 196 L116 191 Z M211 134 L279 146 L289 185 L227 190 Z',
    mouth: 'M127 274 Q186 232 245 253 L285 294 Q269 367 198 365 Q133 358 127 302 Z',
  },
  '05': {
    tile: 1, x: 240, y: 110, size: 320, blinks: [0.87, 2.82],
    eyes: 'M91 166 L158 144 L172 202 L110 216 Z M205 148 L252 138 L262 193 L226 204 Z',
    mouth: 'M118 306 L174 259 L232 256 L268 285 Q291 367 224 380 L153 386 L111 349 Z',
  },
  '10': {
    tile: 2, x: 640, y: 180, size: 400, blinks: [1.68, 3.28],
    eyes: 'M104 141 L134 122 L194 161 L157 183 L112 168 Z M219 161 L282 122 L313 157 L263 183 Z',
    mouth: 'M101 288 Q201 201 298 281 L306 358 Q199 425 105 359 Z',
  },
  '06': {
    tile: 3, x: 650, y: 115, size: 260, blinks: [0.31],
    eyes: 'M189 151 L269 153 L265 187 L215 185 Z M284 157 L336 157 L331 193 L292 188 Z',
    mouth: 'M215 263 L229 232 L298 232 L301 262 L280 311 L236 310 Z',
  },
  '11': {
    tile: 4, x: 930, y: 130, size: 260, blinks: [0.61, 3.44],
    eyes: 'M89 133 L153 123 L153 159 L108 172 Z',
    mouth: 'M74 224 L120 223 L163 244 L156 292 L92 302 L71 263 Z',
  },
};
const catcher: Cel = {
  tile: 5, x: 1210, y: 105, size: 330, blinks: [2.26],
  eyes: 'M101 142 L164 131 L154 178 L113 192 Z',
  mouth: 'M78 262 L109 248 L167 274 L152 318 L87 313 Z',
};

export function acting(atlas: HTMLImageElement, mahdi: HTMLImageElement) {
  let open = false;
  let teeth = false;
  let changed = -1;
  let previous: Panel | undefined;
  function paint(ctx: CanvasRenderingContext2D, cel: Cel, t: number, blink: boolean, speaking: boolean, clenched = false) {
    const { tile, x, y, size, mouth, eyes, blinks } = cel;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 400, size / 400);
    function detail(path: string, row: number) {
      ctx.save();
      ctx.clip(new Path2D(path));
      ctx.drawImage(atlas, tile % 3 * 512, Math.floor(tile / 3) * 512 + row, 512, 512, 0, 0, 400, 400);
      ctx.restore();
    }
    if (!speaking || clenched) detail(mouth, clenched ? 1024 : 0);
    if (blink && blinks.some(at => Math.abs(t - at) < 0.075)) detail(eyes, 0);
    ctx.restore();
  }

  return (ctx: CanvasRenderingContext2D, frame: Frame, pose: MouthPose | undefined | null, still: boolean) => {
    const { time, shot: { id }, cue } = frame;
    if (previous !== id || !pose || time - changed >= 1 / 12) {
      open = (pose?.open ?? 0) > (open ? 0.14 : 0.27);
      teeth = open && (pose?.open ?? 0) < (teeth ? 0.5 : 0.39);
      changed = time;
      previous = id;
    }
    const cel = faces[id];
    if (cel) paint(ctx, cel, time, !still, open, teeth);
    if (id === '05') paint(ctx, catcher, time, !still, false);
    if (id !== '09') return;
    const phase = cue ? (time - cue.at) / cue.length : 0;
    ctx.save();
    const mask = new Path2D(open ? '' : 'M687 296 L733 291 L774 290 L766 320 L744 340 L700 331 Z');
    if (phase > 0.71 && (still || Math.abs(phase - 0.91) > 0.008)) {
      mask.ellipse(693, 253, 29, 28, -0.3, 0, Math.PI * 2);
      mask.moveTo(800, 231);
      mask.ellipse(773, 237, 25, 27, -0.3, 0, Math.PI * 2);
    }
    ctx.clip(mask);
    ctx.drawImage(mahdi, 640, 180);
    ctx.restore();
  };
}
