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
    tile: 1, x: 1190, y: 100, size: 400, blinks: [0.87, 2.82],
    eyes: 'M126 117 L168 110 L177 135 L158 174 L126 170 Z M194 131 Q215 100 262 122 L268 165 L214 181 Z',
    mouth: 'M126 232 Q155 179 231 226 L240 271 L226 307 L224 285 L215 311 L203 293 L197 317 L188 295 L172 324 L166 299 L147 316 L151 292 L134 309 L135 276 Z',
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
  tile: 5, x: 120, y: 80, size: 400, blinks: [2.26],
  eyes: 'M228 144 L264 129 L302 145 L290 186 L251 183 Z',
  mouth: 'M146 265 L221 236 L318 234 L318 326 L234 350 L160 313 Z',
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
    // The original drawing supplies the toothy smile. The two cels supply
    // the open vowel and the uneasy pause, with the gaze timed separately.
    function overlay(mask: Path2D, column: number) {
      ctx.save();
      ctx.clip(mask);
      ctx.drawImage(mahdi, column * 240, 0, 240, 220, 520, 155, 120, 110);
      ctx.restore();
    }
    if (!teeth) {
      overlay(new Path2D('M551 234 Q579 230 613 231 L609 246 L596 264 L565 264 Z'), open ? 0 : 1);
    }
    if (phase > 0.71 && (still || Math.abs(phase - 0.91) > 0.008)) {
      const eyes = new Path2D();
      eyes.ellipse(553, 199, 20, 20, -0.3, 0, Math.PI * 2);
      eyes.moveTo(631, 187);
      eyes.ellipse(613, 187, 17, 17, -0.3, 0, Math.PI * 2);
      overlay(eyes, 1);
    }
  };
}
