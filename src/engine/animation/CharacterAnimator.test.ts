import { articulation } from './FacialAnimation';
import { AnimationClip, Group, MathUtils, Mesh, NumberKeyframeTrack } from 'three';
import { describe, expect, it } from 'vitest';
import { CharacterAnimator, type PhaseEvent } from './CharacterAnimator';

function fixture() {
  const root = new Group();
  const model = new Group();
  root.add(model);
  const face = new Mesh();
  face.morphTargetDictionary = { blink: 0, mouth_talk: 1, expr_smile: 2, expr_pain: 3, expr_serious: 4, mouth_round: 5 };
  const weights = face.morphTargetInfluences = [0, 0, 0, 0, 0, 0];
  model.add(face);
  const clips = new Map(['Idle', 'Walk', 'Run', 'TurnLeft90', 'TurnRight90', 'Hit', 'Attack'].map((name, i) => {
    const duration = name === 'Walk' ? 2 : 1;
    return [name, new AnimationClip(name, duration, [new NumberKeyframeTrack('.position[y]', [0, duration], [i, i])])];
  }));
  const animator = new CharacterAnimator(model, clips, root);
  const events: PhaseEvent[] = [];
  animator.onPhase = event => events.push(event);
  return { root, model, weights, animator, events };
}

describe('CharacterAnimator', () => {
  it('uses a bounded smoothstep and keeps the mixed pose when a fade is interrupted', () => {
    const { animator, model } = fixture();
    const idle = animator.play('cinematic', 'Idle')!;
    const walk = animator.play('cinematic', 'Walk', { fade: 0.01 })!;
    animator.update(0.04);
    expect(model.position.y).toBeCloseTo(0.15625);
    const run = animator.play('cinematic', 'Run', { fade: 1 })!;
    animator.update(0);
    expect(model.position.y).toBeCloseTo(0.15625);
    animator.update(0.14);
    expect(run.getEffectiveWeight()).toBeCloseTo(0.5);
    expect(idle.getEffectiveWeight() + walk.getEffectiveWeight()).toBeCloseTo(0.5);
    animator.update(0.14);
    expect(idle.isScheduled()).toBe(false);
    expect(walk.isScheduled()).toBe(false);
    expect(model.position.y).toBeCloseTo(2);
  });

  it('maintains normalized stride phase in both directions, including a fast reversal', () => {
    const { animator } = fixture();
    animator.locomote(1.1, 0);
    animator.update(0.9);
    const walk = animator.action!;
    animator.locomote(4.1, 0);
    animator.update(0.08);
    const run = animator.action!;
    expect(run.time).toBeCloseTo(0.53);
    expect(walk.time / 2).toBeCloseTo(run.time);
    animator.locomote(1.1, 0);
    animator.update(0.08);
    expect(animator.action).toBe(walk);
    expect(walk.time / 2).toBeCloseTo(run.time);
  });

  it('keeps phase over a short stop, settles on a sustained stop and turns immediately', () => {
    const { animator, events } = fixture();
    animator.locomote(4.1, 0);
    animator.update(0.31);
    animator.locomote(0, 0);
    for (let frame = 0; frame < 5; frame++) animator.update(1 / 30);
    expect(animator.state.clip).toBe('Walk');
    expect(animator.action!.time).toBeCloseTo(0.62);
    expect(events).toHaveLength(0);
    animator.locomote(4.1, 0);
    animator.update(0.04);
    expect(animator.action!.time).toBeCloseTo(0.35);
    animator.locomote(0, 0);
    animator.update(0.2);
    expect(animator.state.clip).toBe('Idle');
    animator.locomote(1, 0);
    animator.update(0.1);
    animator.locomote(0, Math.PI / 2);
    animator.update(1 / 30);
    expect(animator.state.clip).toBe('TurnLeft90');
  });

  it.each([1, -1])('turns only past 50 degrees, then retains heading (%i)', sign => {
    const { root, animator } = fixture();
    animator.locomote(0, sign * MathUtils.degToRad(50));
    animator.update(0);
    expect(animator.state.clip).toBe('Idle');
    animator.locomote(0, sign * Math.PI / 2);
    animator.update(0.5);
    expect(animator.state.clip).toBe(sign > 0 ? 'TurnLeft90' : 'TurnRight90');
    expect(root.rotation.y).toBeCloseTo(sign * Math.PI / 4);
    animator.update(0.5);
    animator.update(0.3);
    expect(root.rotation.y).toBeCloseTo(sign * Math.PI / 2);
    expect(animator.state).toEqual({ mode: 'locomotion', clip: 'Idle' });
  });

  it('wraps heading across pi, banks into the curve and releases on combat entry', () => {
    const { animator, root, model } = fixture();
    root.rotation.y = Math.PI - 0.1;
    animator.locomote(4, -Math.PI + 0.1);
    animator.update(0.1);
    expect(root.rotation.y).toBeGreaterThan(Math.PI);
    expect(model.rotation.z).toBeLessThan(0);
    animator.play('combat', 'Hit', { once: true });
    animator.update(0.2);
    expect(model.rotation.z).toBeCloseTo(0);
    expect(animator.state.mode).toBe('combat');
  });

  it('holds the whole pose and emits one contact and one completion across a partial frozen frame', () => {
    const { animator, weights, events } = fixture();
    const attack = animator.play('combat', 'Attack', { once: true, markers: [{ type: 'impact', phase: 0.5 }] })!;
    animator.setSpeaking(true);
    animator.setExpression('serious');
    animator.update(0.48);
    const before = weights.slice();
    animator.freeze(0.078);
    animator.update(0.05);
    expect(weights).toEqual(before);
    expect(events).toHaveLength(0);
    animator.update(0.06);
    expect(attack.time).toBeCloseTo(0.512);
    animator.update(1);
    animator.update(1);
    expect(events.map(e => e.type)).toEqual(['impact', 'finished']);
  });

  it('includes crossed footfalls over multiple loops without counting the outgoing clip', () => {
    const { animator, events } = fixture();
    animator.play('locomotion', 'Walk');
    animator.update(0.6);
    animator.play('locomotion', 'Run');
    animator.update(2.2);
    expect(events.map(e => e.type)).toEqual(['rightFoot', 'leftFoot', 'rightFoot', 'leftFoot', 'rightFoot']);
    expect(events.every(e => e.clip === 'Run')).toBe(true);
  });

  it('uses the voice pose even after the estimated subtitle time and closes on interruption', () => {
    const { animator, weights } = fixture();
    animator.setDialogue({ text: 'Ah' }, 3, { open: 0.85, round: 0.46 });
    animator.sample([['Idle', 0.1]], 0.2);
    expect(weights[1]).toBeCloseTo(0.85);
    expect(weights[5]).toBeCloseTo(0.46);
    animator.setDialogue(undefined, 0, { open: 1, round: 1 });
    animator.sample([['Idle', 0.2]], 0.15);
    expect(weights[1]).toBeLessThan(0.01);
  });

  it('follows the current line on a cut and releases rounding during silence', () => {
    const { animator, weights } = fixture();
    animator.setSpeaking(true, 'ou', 0.5);
    animator.sample([['Idle', 0.1]], 0.2);
    expect(weights[5]).toBeGreaterThan(0.95);
    animator.setSpeaking(true, 'Ah...', 0.8);
    animator.sample([['Idle', 0.3]], 0.2);
    expect(weights[5]).toBeLessThan(0.03);
    expect(weights[1]).toBeLessThan(0.03);
    animator.setExpression('pain', 1);
    animator.sample([['Idle', 0.4]], 0.1);
    expect(weights[0]).toBeGreaterThan(0.6);
    animator.reset();
    expect(weights.every(weight => weight === 0)).toBe(true);
  });

  it('blinks, articulates and releases expressions on sampled and ordinary playback', () => {
    const { animator, weights } = fixture();
    animator.setSpeaking(true);
    animator.setExpression('smile');
    animator.sample([['Idle', 0.3]], 0.25);
    expect(weights[1]).toBeGreaterThan(0);
    expect(weights[2]).toBeGreaterThan(0.9);
    animator.setSpeaking(false);
    animator.setExpression('pain');
    animator.play('cinematic', 'Idle');
    animator.update(1);
    expect(weights[0]).toBeGreaterThanOrEqual(0.33);
    expect(weights[1]).toBeGreaterThan(0.1);
    expect(weights[2]).toBeLessThan(0.05);
    expect(weights[3]).toBeGreaterThan(0.75);
    expect(weights[3]).toBeLessThanOrEqual(1);
    expect(weights[4]).toBe(0);
    animator.reset();
    expect(weights).toEqual([0, 0, 0, 0, 0, 0]);
    expect(animator.action).toBeUndefined();
  });
});

it('rests on pauses and rounds the lips for French ou', () => {
  expect(articulation('Ah... ou', 0.45).open).toBe(0);
  expect(articulation('\u00e9', 0.5).open).toBeGreaterThan(0);
  expect(articulation('?', 0.5).open).toBe(0);
  expect(articulation('ou', 0.5).round).toBe(1);
  expect(articulation('a', 0.5).open).toBeGreaterThan(articulation('i', 0.5).open);
});
