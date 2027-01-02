import type { shadowPose } from '../core/damascus';

// Trace the unobscured profile in storyboard panel 02's pixel coordinates (2720 × 1530).
// Keep the pulley and its ropes out of the puppet. All outer silhouettes use clockwise
// winding and interior cutouts use counter-clockwise winding so a single nonzero Path2D
// union renders without overlapping joints darkening twice and without offscreen canvases
// or blend modes that drop out on mobile GPUs.
export const shadowPaths = {
  body: `M347 209 L370 227 Q360 171 405 162
    C380 178 388 211 416 220 L425 207 Q457 214 490 230 L513 218
    L532 302 L565 362 L581 408 L533 425 Q508 463 479 480
    Q455 499 456 536 L476 519 Q464 551 482 574 L483 552
    Q489 589 515 602 C552 630 548 684 584 721 L523 855 L402 874
    L470 698 L387 832 L138 795 L205 666 L155 690
    Q205 621 231 602 Q276 584 278 554 L307 539 L273 545
    Q304 524 313 491 L300 506 Q349 464 352 426 Q353 397 338 346 L306 312Z`,
  head: `M489 320 L484 229 Q467 207 470 171 Q476 191 505 204
    C506 177 468 166 474 126 Q479 101 510 91 Q536 84 517 53
    C555 96 506 103 505 127 Q503 146 538 170 L534 160 L556 168 L550 154
    L575 176 L573 166 L591 193 L591 182 L596 200
    Q618 201 600 163 Q585 135 615 119 Q596 143 617 167
    C641 199 626 219 614 226 L611 240 L623 232 L603 258
    Q600 268 605 276 L598 282 L592 281 L580 311 L580 292
    L567 304 L569 284 L555 296 L551 272 L546 284 L532 259
    L536 293 L544 285 L543 311 L552 296 L556 322 L565 308 L565 327
    L574 312 L573 331 L584 316 L577 341 Q592 340 594 312
    Q608 355 589 379 L551 392Z
    M548 221 Q552 251 574 253 Q558 236 548 221Z`,
  left: `M382 263 L347 347 L314 345 Q300 342 293 358 Q285 386 256 405
    Q232 417 224 469 L166 465 L177 447 Q181 406 195 396 L198 367
    L205 376 Q201 342 213 314 L217 346 L232 305 L234 317
    Q239 292 261 279 Q248 295 249 312 Q254 302 275 292
    Q282 276 306 264 Q333 248 349 223Z`,
  claw: `M188 428 L231 431 L234 451 L260 463 L266 489 L272 495
    Q279 512 257 539 Q266 483 227 484 L213 501 Q198 547 237 573
    Q181 569 193 505 L185 505 L181 521 L170 539 Q162 574 193 589
    Q158 592 148 557 L150 529 L159 517 L165 497 L153 503 L148 519
    L136 528 Q130 555 146 580 Q112 554 119 515 L131 503 L134 483
    L145 478 L157 463 L173 454Z`,
  right: `M520 383 L541 326 L576 373 Q594 387 602 367
    Q589 408 591 432 L608 439 Q609 469 626 485 L622 450
    Q646 488 643 522 L649 501 L651 538 L664 574 L628 586
    Q601 535 560 512 L572 517 L552 491 L561 496 L549 462 L540 457Z`,
  talon: `M615 556 L658 552 L663 576 L671 585 L678 615 L691 623
    L700 646 Q701 689 667 699 Q687 685 687 655 L679 642
    Q679 700 629 690 Q682 679 654 622 L653 650 L644 663
    Q624 682 605 664 Q642 667 637 627 Q631 603 610 605
    Q587 621 594 648 L586 637 Q578 620 593 584 Q634 581 615 556Z`,
};

export interface Matrix2D {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

export function multiplyMatrix(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

export function translateMatrix(x: number, y: number): Matrix2D {
  return { a: 1, b: 0, c: 0, d: 1, e: x, f: y };
}

export function scaleMatrix(s: number): Matrix2D {
  return { a: s, b: 0, c: 0, d: s, e: 0, f: 0 };
}

export function pivotMatrix(x: number, y: number, angle: number): Matrix2D {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    a: cos,
    b: sin,
    c: -sin,
    d: cos,
    e: x - cos * x + sin * y,
    f: y - sin * x - cos * y,
  };
}

// Compute the affine matrix of each jointed puppet piece from a root transform.
export function puppetPartMatrices(root: Matrix2D, pose: ReturnType<typeof shadowPose>) {
  const head = multiplyMatrix(root, pivotMatrix(492, 285, pose.head));
  const left = multiplyMatrix(root, pivotMatrix(340, 280, pose.arm));
  const claw = multiplyMatrix(left, pivotMatrix(205, 447, -pose.head));
  const right = multiplyMatrix(root, pivotMatrix(553, 385, -pose.arm * 0.43));
  const talon = multiplyMatrix(right, pivotMatrix(644, 572, pose.head));
  return { body: root, head, left, claw, right, talon };
}

function toDomMatrix(m: Matrix2D): DOMMatrix2DInit {
  return typeof DOMMatrix === 'function' ? new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]) : m;
}

function makeSilhouette() {
  const body = new Path2D(shadowPaths.body);
  const head = new Path2D(shadowPaths.head);
  const left = new Path2D(shadowPaths.left);
  const claw = new Path2D(shadowPaths.claw);
  const right = new Path2D(shadowPaths.right);
  const talon = new Path2D(shadowPaths.talon);
  return (root: Matrix2D, pose: ReturnType<typeof shadowPose>) => {
    const m = puppetPartMatrices(root, pose);
    const silhouette = new Path2D();
    silhouette.addPath(body, toDomMatrix(m.body));
    silhouette.addPath(head, toDomMatrix(m.head));
    silhouette.addPath(left, toDomMatrix(m.left));
    silhouette.addPath(claw, toDomMatrix(m.claw));
    silhouette.addPath(right, toDomMatrix(m.right));
    silhouette.addPath(talon, toDomMatrix(m.talon));
    return silhouette;
  };
}

// Dark violet-charcoal tint matching multiply(#2a2030) over the warm lantern-lit
// sandstone wall while using only standard source-over compositing.
const SHADOW_COLOR_SOLID = 'rgba(10, 4, 14, 1)';
const SHADOW_COLOR_CLEAR = 'rgba(10, 4, 14, 0)';
const SHADOW_ALPHA_SCALE = 0.85;

// Panel 04 wall mask: clockwise outer boundary with counter-clockwise cutouts for the
// curved sword blade and hanging lantern so default nonzero clipping excludes both.
export const panelFourWallPath = `M0 0 H614 V552 L590 603 L569 613 L540 565 L494 603
  L476 610 V707 H0Z
  M240 205 C151 387 323 570 384 710 L419 708
  C350 558 273 453 274 332 Q236 265 240 205Z
  M118 108 L126 120 L126 180 L120 194 L155 218 L165 244 L174 218
  L209 192 L203 179 L203 122 L210 108 L172 59 L155 59Z`;

// Panel 02 wall mask on the 1600 × 900 stage: clockwise outer boundary with
// counter-clockwise cutouts for the hanging lantern and pulley wheel.
export const panelTwoWallPath = `M0 0 H428 V550 H0 Z
  M74 106 L78 176 L104 202 L130 176 L134 106 L104 72 Z
  M192 42 A32 32 0 1 0 256 42 A32 32 0 1 0 192 42 Z`;

// A jointed lantern puppet for panel 04. Combine the pieces into one Path2D union and
// fill directly with source-over + a wall-space vertical penumbra gradient so mobile
// GPUs never drop the shadow on offscreen destination-in or multiply passes.
export function createShadow() {
  const buildSilhouette = makeSilhouette();
  const wall = new Path2D(panelFourWallPath);
  const offset = translateMatrix(-394, -560);
  const scale = scaleMatrix(0.84);
  let penumbra: CanvasGradient | null = null;
  let penumbraCtx: CanvasRenderingContext2D | null = null;

  return (ctx: CanvasRenderingContext2D, pose: ReturnType<typeof shadowPose>) => {
    if (penumbraCtx !== ctx) {
      penumbraCtx = ctx;
      penumbra = ctx.createLinearGradient(0, 513, 0, 648);
      penumbra.addColorStop(0, SHADOW_COLOR_SOLID);
      penumbra.addColorStop(1, SHADOW_COLOR_CLEAR);
    }
    const root = multiplyMatrix(
      multiplyMatrix(
        multiplyMatrix(translateMatrix(334, 442 - pose.rise), pivotMatrix(0, 0, pose.tilt)),
        scale,
      ),
      offset,
    );
    const silhouette = buildSilhouette(root, pose);
    ctx.save();
    ctx.clip(wall);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, pose.opacity * SHADOW_ALPHA_SCALE);
    ctx.fillStyle = penumbra!;
    ctx.fill(silhouette);
    ctx.restore();
  };
}

// Same jointed puppet cast onto panel 02's 1600 × 900 sandstone wall behind the
// hanging lantern and pulley wheel.
export function createCourtyardShadow() {
  const buildSilhouette = makeSilhouette();
  const wall = new Path2D(panelTwoWallPath);
  const scale = scaleMatrix(1600 / 2720);
  const offset = translateMatrix(-394, -560);
  let penumbra: CanvasGradient | null = null;
  let penumbraCtx: CanvasRenderingContext2D | null = null;

  return (ctx: CanvasRenderingContext2D, pose: ReturnType<typeof shadowPose>) => {
    if (penumbraCtx !== ctx) {
      penumbraCtx = ctx;
      penumbra = ctx.createLinearGradient(0, 310, 0, 468);
      penumbra.addColorStop(0, SHADOW_COLOR_SOLID);
      penumbra.addColorStop(0.55, 'rgba(10, 4, 14, 0.42)');
      penumbra.addColorStop(1, SHADOW_COLOR_CLEAR);
    }
    const root = multiplyMatrix(
      scale,
      multiplyMatrix(
        multiplyMatrix(translateMatrix(394, 560 - pose.rise), pivotMatrix(0, 0, pose.tilt)),
        offset,
      ),
    );
    const silhouette = buildSilhouette(root, pose);
    ctx.save();
    ctx.clip(wall);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, pose.opacity * SHADOW_ALPHA_SCALE);
    ctx.fillStyle = penumbra!;
    ctx.fill(silhouette);
    ctx.restore();
  };
}
