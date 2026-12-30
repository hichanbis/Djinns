import type { MouthPose } from '../../core/voice';
import { MathUtils, Mesh, Object3D } from 'three';

export type Expression = 'neutral' | 'serious' | 'pain' | 'smile';
const expressions = ['serious', 'pain', 'smile'] as const;

// Approximate French vowel groups on the subtitle clock. Punctuation leaves a gap.
export function articulation(text: string, progress: number) {
  const cursor = progress * text.length;
  let open = 0, round = 0;
  for (const match of text.normalize("NFD").replace(/\p{M}/gu, '').matchAll(/eau|au|ou|oi|ai|eu|[aeiouy\u0153]/giu)) {
    const vowel = match[0].toLowerCase();
    const distance = Math.abs(cursor - match.index! - vowel.length / 2);
    const weight = 1 - MathUtils.smoothstep(distance, 0, 1.25 + vowel.length * 0.24);
    const rounded = /[ou\u0153]/.test(vowel);
    const amplitude = (vowel === 'a' || vowel === 'oi') ? 0.84 : rounded ? 0.55 : 0.40;
    open = Math.max(open, weight * amplitude);
    if (rounded) round = Math.max(round, weight);
  }
  return { open, round };
}

export class FacialAnimation {
  private readonly faces: Mesh[] = [];
  private readonly mouthOverlay: Object3D | null;
  private mouthOpen = 0;
  private clock = 0;
  expression: Expression = 'neutral';
  speech?: MouthPose;
  private rounding = 0;
  wince = 0;
  intensity = 1;

  // null means no sound available. An undefined pose is silence or a pending decode.
  setDialogue(line: { text: string } | undefined, elapsed: number, pose: MouthPose | null | undefined) {
    if (line && pose === null) {
      const progress = elapsed / Math.max(1.2, line.text.length / 15);
      this.setSpeaking(progress < 1, line.text, progress);
    } else {
      this.speech = line ? pose ?? undefined : undefined;
    }
  }

  setSpeaking(active: boolean, text?: string, progress = 0) {
    this.speech = active ? (text ? articulation(text, progress) : { open: 0.4, round: 0 }) : undefined;
  }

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

    const restMouth = inPain ? 0.13 + 0.025 * Math.sin(3 * t) : 0;
    const targetMouth = this.speech?.open ?? restMouth;
    this.rounding = MathUtils.damp(this.rounding, this.speech?.round ?? 0, 30, dt);
    this.mouthOpen = MathUtils.damp(this.mouthOpen, targetMouth, 32, dt);

    if (this.mouthOverlay) {
      if (this.mouthOpen > 0.01) {
        this.mouthOverlay.visible = true;
        // Vary width subtly between rounded ("oh/oo") and open ("ah/eh") syllables.
        const vowelShape = (0.90 - 0.24 * this.rounding) * MathUtils.smoothstep(this.mouthOpen, 0, 0.16);
        const openScale = this.mouthOpen;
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
        const targetBlink = inPain ? Math.max(0.34 + 0.33 * this.wince, blink * 0.64) : blink;
        values[dict.blink] = targetBlink;
      }
      if (dict.mouth_round !== undefined) values[dict.mouth_round] = this.rounding;
      const mouth = dict.mouth_talk;
      if (mouth !== undefined) {
        values[mouth] = this.mouthOpen;
      }
      for (const name of expressions) {
        const index = dict['expr_' + name];
        if (index === undefined) continue;
        let target = 0;
        if (name === this.expression) {
          target = name === 'pain'
            ? 0.86 + 0.09 * this.wince + 0.05 * Math.sin(2.8 * t)
            : name === 'serious' && this.speech
              ? 0.86 + 0.14 * this.mouthOpen
              : 1;
        }
        values[index] = MathUtils.damp(values[index], target * this.intensity, 12, dt);
      }
    }
  }

  reset(): void {
    this.expression = 'neutral';
    this.speech = undefined;
    this.rounding = 0;
    this.mouthOpen = 0;
    this.clock = 0;
    this.wince = 0;
    this.intensity = 1;
    if (this.mouthOverlay) {
      this.mouthOverlay.visible = false;
      this.mouthOverlay.scale.set(0.001, 0.001, 0.001);
    }
    for (const mesh of this.faces) {
      for (const key of ['blink', 'mouth_talk', 'mouth_round', ...expressions.map(name => 'expr_' + name)]) {
        const index = mesh.morphTargetDictionary![key];
        if (index !== undefined) mesh.morphTargetInfluences![index] = 0;
      }
    }
  }
}
