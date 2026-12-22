import { MathUtils, Mesh, Object3D } from 'three';

export type Expression = 'neutral' | 'serious' | 'pain' | 'smile';
const expressions = ['serious', 'pain', 'smile'] as const;

export class FacialAnimation {
  private readonly faces: Mesh[] = [];
  private clock = 0;
  expression: Expression = 'neutral';
  speaking = false;

  constructor(root: Object3D, private readonly blinkOffset: number) {
    root.traverse(node => {
      if (node instanceof Mesh && node.morphTargetDictionary && node.morphTargetInfluences && !node.userData.isCelOutline) {
        this.faces.push(node);
      }
    });
  }

  update(dt: number): void {
    this.clock += dt;
    const t = this.clock;
    const blinkTime = (t + 1.4 + this.blinkOffset) % 3.8;
    const blink = MathUtils.smoothstep(blinkTime, 0, 0.065) * (1 - MathUtils.smoothstep(blinkTime, 0.065, 0.18));
    const syllable = 0.46 + 0.31 * Math.sin(29 * t) + 0.19 * Math.sin(17 * t);
    for (const mesh of this.faces) {
      const dict = mesh.morphTargetDictionary!;
      const values = mesh.morphTargetInfluences!;
      if (dict.blink !== undefined) values[dict.blink] = blink;
      const mouth = dict.mouth_talk;
      if (mouth !== undefined) values[mouth] = MathUtils.damp(values[mouth], this.speaking ? syllable : 0, 32, dt);
      for (const name of expressions) {
        const index = dict['expr_' + name];
        if (index !== undefined) values[index] = MathUtils.damp(values[index], name === this.expression ? 1 : 0, 13, dt);
      }
    }
  }

  reset(): void {
    this.expression = 'neutral';
    this.speaking = false;
    this.clock = 0;
    for (const mesh of this.faces) {
      for (const key of ['blink', 'mouth_talk', ...expressions.map(name => 'expr_' + name)]) {
        const index = mesh.morphTargetDictionary![key];
        if (index !== undefined) mesh.morphTargetInfluences![index] = 0;
      }
    }
  }
}
