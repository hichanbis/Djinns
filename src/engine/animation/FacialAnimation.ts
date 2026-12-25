import { MathUtils, Mesh, Object3D } from 'three';

export type Expression = 'neutral' | 'serious' | 'pain' | 'smile';
const expressions = ['serious', 'pain', 'smile'] as const;

export class FacialAnimation {
  private readonly faces: Mesh[] = [];
  private readonly mouthOverlay: Object3D | null;
  private mouthOpen = 0;
  private clock = 0;
  expression: Expression = 'neutral';
  speaking = false;

  constructor(root: Object3D, private readonly blinkOffset: number) {
    this.mouthOverlay = root.getObjectByName('MouthOverlay') ?? null;
    if (this.mouthOverlay) {
      this.mouthOverlay.visible = false;
      this.mouthOverlay.scale.set(0.001, 0.001, 0.001);
      this.mouthOverlay.frustumCulled = false;
    }
    root.traverse(node => {
      if (node instanceof Mesh && node.morphTargetDictionary && node.morphTargetInfluences && !node.userData.isCelOutline) {
        this.faces.push(node);
      }
    });
  }

  update(dt: number): void {
    this.clock += dt;
    const t = this.clock;
    const inPain = this.expression === 'pain';

    // Natural irregular blinking with subtle cadence variation and pained squint floor.
    const blinkCycle = (t + 1.4 + this.blinkOffset + 0.35 * Math.sin(0.55 * t)) % 3.6;
    const blink = MathUtils.smoothstep(blinkCycle, 0, 0.065) * (1 - MathUtils.smoothstep(blinkCycle, 0.065, 0.18));

    // Natural syllable-cadenced lip-sync: opens and closes cleanly on syllables with brief word pauses.
    const phrase = 0.5 + 0.5 * Math.sin(3.4 * t + 0.65 * Math.sin(1.25 * t));
    const wordGate = MathUtils.smoothstep(phrase, 0.16, 0.42);
    const syllableWave = Math.max(0, 0.54 * Math.sin(14.5 * t) + 0.32 * Math.sin(22.5 * t + 1.1) + 0.24);
    const speechMouth = MathUtils.clamp(wordGate * syllableWave * 1.1, 0, 0.90);
    const restMouth = inPain ? 0.18 + 0.05 * Math.sin(3.0 * t) : 0;
    const targetMouth = this.speaking ? speechMouth : restMouth;

    this.mouthOpen = MathUtils.damp(this.mouthOpen, targetMouth, 26, dt);

    if (this.mouthOverlay) {
      if (this.mouthOpen > 0.06) {
        this.mouthOverlay.visible = true;
        // Vary width subtly between rounded ("oh/oo") and open ("ah/eh") syllables.
        const vowelShape = 0.72 + 0.34 * (0.5 + 0.5 * Math.sin(9.2 * t + 0.8));
        const openScale = MathUtils.clamp(this.mouthOpen * 1.15, 0.14, 1.12);
        this.mouthOverlay.scale.set(vowelShape, openScale, 1);
      } else {
        this.mouthOverlay.visible = false;
        this.mouthOverlay.scale.set(0.001, 0.001, 0.001);
      }
    }

    for (const mesh of this.faces) {
      const dict = mesh.morphTargetDictionary!;
      const values = mesh.morphTargetInfluences!;
      if (dict.blink !== undefined) {
        const targetBlink = inPain ? Math.max(0.34, blink) : blink;
        values[dict.blink] = MathUtils.damp(values[dict.blink], targetBlink, 18, dt);
      }
      const mouth = dict.mouth_talk;
      if (mouth !== undefined) {
        values[mouth] = MathUtils.damp(values[mouth], targetMouth, 26, dt);
      }
      for (const name of expressions) {
        const index = dict['expr_' + name];
        if (index === undefined) continue;
        let target = 0;
        if (name === this.expression) {
          target = name === 'pain'
            ? 1.12 + 0.06 * Math.sin(2.8 * t)
            : name === 'serious' && this.speaking
              ? 0.92 + 0.14 * wordGate
              : 1;
        }
        values[index] = MathUtils.damp(values[index], target, 12, dt);
      }
    }
  }

  reset(): void {
    this.expression = 'neutral';
    this.speaking = false;
    this.mouthOpen = 0;
    this.clock = 0;
    if (this.mouthOverlay) {
      this.mouthOverlay.visible = false;
      this.mouthOverlay.scale.set(0.001, 0.001, 0.001);
    }
    for (const mesh of this.faces) {
      for (const key of ['blink', 'mouth_talk', ...expressions.map(name => 'expr_' + name)]) {
        const index = mesh.morphTargetDictionary![key];
        if (index !== undefined) mesh.morphTargetInfluences![index] = 0;
      }
    }
  }
}
