import type { shadowPose } from '../core/damascus';

// Trace the unobscured profile in storyboard panel 02's pixel coordinates (2720 × 1530).
// Keep the pulley and its ropes out of the puppet.
const shadowPaths = {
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
    M548 221 Q558 236 574 253 Q552 251 548 221Z`,
  left: `M382 263 L349 223 Q333 248 306 264 Q282 276 275 292
    Q254 302 249 312 Q248 295 261 279 Q239 292 234 317 L232 305
    L217 346 L213 314 Q201 342 205 376 L198 367 L195 396
    Q181 406 177 447 L166 465 L224 469 Q232 417 256 405
    Q285 386 293 358 Q300 342 314 345 L347 347Z`,
  claw: `M188 428 L173 454 L157 463 L145 478 L134 483 L131 503
    L119 515 Q112 554 146 580 Q130 555 136 528 L148 519 L153 503 L165 497
    L159 517 L150 529 L148 557 Q158 592 193 589 Q162 574 170 539
    L181 521 L185 505 L193 505 Q181 569 237 573 Q198 547 213 501
    L227 484 Q266 483 257 539 Q279 512 272 495 L266 489 L260 463
    L234 451 L231 431Z`,
  right: `M520 383 L541 326 L576 373 Q594 387 602 367
    Q589 408 591 432 L608 439 Q609 469 626 485 L622 450
    Q646 488 643 522 L649 501 L651 538 L664 574 L628 586
    Q601 535 560 512 L572 517 L552 491 L561 496 L549 462 L540 457Z`,
  talon: `M615 556 Q634 581 593 584 Q578 620 586 637 L594 648
    Q587 621 610 605 Q631 603 637 627 Q642 667 605 664 Q624 682 644 663
    L653 650 L654 622 Q682 679 629 690 Q679 700 679 642 L687 655
    Q687 685 667 699 Q701 689 700 646 L691 623 L678 615 L671 585
    L663 576 L658 552Z`,
};

function makePuppet() {
  const body = new Path2D(shadowPaths.body);
  const head = new Path2D(shadowPaths.head);
  const left = new Path2D(shadowPaths.left);
  const claw = new Path2D(shadowPaths.claw);
  const right = new Path2D(shadowPaths.right);
  const talon = new Path2D(shadowPaths.talon);
  return (ink: CanvasRenderingContext2D, pose: ReturnType<typeof shadowPose>) => {
    ink.fillStyle = '#2a2030';
    ink.fill(body);
    function piece(shape: Path2D, x: number, y: number, angle: number) {
      ink.save();
      ink.translate(x, y);
      ink.rotate(angle);
      ink.translate(-x, -y);
      ink.fill(shape, 'evenodd');
      ink.restore();
    }
    piece(head, 492, 285, pose.head);
    ink.save();
    ink.translate(340, 280);
    ink.rotate(pose.arm);
    ink.translate(-340, -280);
    ink.fill(left);
    piece(claw, 205, 447, -pose.head);
    ink.restore();
    ink.translate(553, 385);
    ink.rotate(-pose.arm * 0.43);
    ink.translate(-553, -385);
    ink.fill(right);
    piece(talon, 644, 572, pose.head);
  };
}

// A jointed lantern puppet for panel 04. Paint the pieces into one silhouette before
// casting it, so its shoulders and neck never darken twice where the joints overlap.
export function createShadow() {
  const film = document.createElement('canvas');
  film.width = 224;
  film.height = 240;
  const ink = film.getContext('2d')!;
  const drawPuppet = makePuppet();
  // The wall stops at the screen. The curved sword lies in front of the projection.
  const wall = new Path2D(`M0 0 H614 V552 L590 603 L569 613 L540 565 L494 603
    L476 610 V707 H0Z
    M240 205 C151 387 323 570 384 710 L419 708
    C350 558 273 453 274 332 Q236 265 240 205Z
    M118 108 L155 59 L172 59 L210 108 L203 122 L203 179 L209 192
    L174 218 L165 244 L155 218 L120 194 L126 180 L126 120Z`);
  const penumbra = ink.createLinearGradient(0, 171, 0, 216);
  penumbra.addColorStop(0, '#000');
  penumbra.addColorStop(1, '#0000');

  return (ctx: CanvasRenderingContext2D, pose: ReturnType<typeof shadowPose>) => {
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, film.width, film.height);
    ink.scale(1 / 3, 1 / 3);
    ink.translate(334, 442 - pose.rise);
    ink.rotate(pose.tilt);
    ink.scale(0.84, 0.84);
    ink.translate(-394, -560);
    drawPuppet(ink, pose);
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.globalCompositeOperation = 'destination-in';
    ink.fillStyle = penumbra;
    ink.fillRect(0, 0, film.width, film.height);
    ctx.save();
    ctx.clip(wall, 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = pose.opacity;
    ctx.drawImage(film, 0, 0, 672, 720);
    ctx.restore();
  };
}

// Same jointed puppet cast onto panel 02's 1600 × 900 sandstone wall behind the
// hanging lantern and pulley wheel.
export function createCourtyardShadow() {
  const film = document.createElement('canvas');
  film.width = 450;
  film.height = 550;
  const ink = film.getContext('2d')!;
  const drawPuppet = makePuppet();
  // Sandstone wall mask on the 1600 × 900 stage, cutting out the hanging lantern & pulley wheel.
  const wall = new Path2D(`M0 0 H428 V550 H0 Z
    M74 106 L104 72 L134 106 L130 176 L104 202 L78 176 Z
    M192 42 A32 32 0 1 0 256 42 A32 32 0 1 0 192 42 Z`);
  const penumbra = ink.createLinearGradient(0, 310, 0, 468);
  penumbra.addColorStop(0, '#000');
  penumbra.addColorStop(0.55, 'rgba(0,0,0,0.42)');
  penumbra.addColorStop(1, '#0000');
  const scale = 1600 / 2720;

  return (ctx: CanvasRenderingContext2D, pose: ReturnType<typeof shadowPose>) => {
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, film.width, film.height);
    ink.scale(scale, scale);
    ink.translate(394, 560 - pose.rise);
    ink.rotate(pose.tilt);
    ink.translate(-394, -560);
    drawPuppet(ink, pose);
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.globalCompositeOperation = 'destination-in';
    ink.fillStyle = penumbra;
    ink.fillRect(0, 0, film.width, film.height);
    ctx.save();
    ctx.clip(wall, 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = pose.opacity;
    ctx.drawImage(film, 0, 0);
    ctx.restore();
  };
}
