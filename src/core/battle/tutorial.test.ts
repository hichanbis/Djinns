import { describe, expect, it } from 'vitest';
import {
  advanceBattle,
  chooseBattleCommand,
  createAmbushBattle,
  getBattleItems,
  getBattleTargets,
} from './ambush';
import {
  advanceBattleTutorialDialogue,
  createBattleTutorial,
  getBattleTutorialGuide,
  getBattleTutorialLine,
  isBattleTutorialDialogue,
  notifyBattleTutorialCommand,
  notifyBattleTutorialTargetCycled,
  shouldHighlightTutorialTimeline,
  syncBattleTutorialWithBattle,
} from './tutorial';

function advanceUntilCommand(state: ReturnType<typeof createAmbushBattle>) {
  let current = state;
  let guard = 0;
  while (current.phase === 'resolving' && guard < 20) {
    current = advanceBattle(current);
    guard += 1;
  }
  return current;
}

describe('battle tutorial state machine', () => {
  it('starts completed when disabled (direct battle mode)', () => {
    const tutorial = createBattleTutorial(false);
    expect(tutorial.step).toBe('complete');
    expect(getBattleTutorialLine(tutorial)).toBeNull();
    expect(getBattleTutorialGuide(tutorial)).toBeNull();
    expect(isBattleTutorialDialogue(tutorial)).toBe(false);
  });

  it('walks deterministically through all 4 tutorial steps and unlocks free combat across all target choices', () => {
    const targetCombos: Array<[string, string]> = [
      ['al-ras-leader', 'al-ras-leader'],
      ['al-ras-leader', 'al-ras-left'],
      ['al-ras-left', 'al-ras-leader'],
      ['al-ras-left', 'al-ras-left'],
    ];

    for (const [mahdiTarget, cassimTarget] of targetCombos) {
      let battle = createAmbushBattle();
      let tutorial = createBattleTutorial(true);

      // Step 1 dialogue (2 Cassim lines, timeline highlighted)
      expect(battle.activeId).toBe('mahdi');
      expect(tutorial.step).toBe('step1_dialogue');
      expect(shouldHighlightTutorialTimeline(tutorial)).toBe(true);
      expect(getBattleTutorialLine(tutorial)?.speaker).toBe('Cassim');
      expect(getBattleTutorialLine(tutorial)?.text).toContain('Surveille la frise');

      tutorial = advanceBattleTutorialDialogue(tutorial);
      expect(tutorial.step).toBe('step1_dialogue');
      expect(getBattleTutorialLine(tutorial)?.text).toContain('Choisis ta cible');

      // Step 1a: target cycling only
      tutorial = advanceBattleTutorialDialogue(tutorial);
      expect(tutorial.step).toBe('step1_target');
      expect(getBattleTutorialGuide(tutorial)).toMatchObject({
        step: 'step1_target',
        allowedCommands: [],
        highlightTarget: true,
      });

      // Step 1b: cycling target unlocks Attack
      tutorial = notifyBattleTutorialTargetCycled(tutorial);
      expect(tutorial.step).toBe('step1_attack');
      expect(getBattleTutorialGuide(tutorial)).toMatchObject({
        step: 'step1_attack',
        allowedCommands: ['attack'],
        highlightCommand: 'attack',
      });

      // Mahdi attacks -> wait for Cassim's turn
      battle = chooseBattleCommand(battle, 'attack', mahdiTarget);
      tutorial = notifyBattleTutorialCommand(tutorial, 'attack');
      expect(tutorial.step).toBe('wait_step2');

      battle = advanceUntilCommand(battle);
      expect(battle.activeId).toBe('cassim');

      // Step 2 dialogue (4 lines, timeline highlighted)
      tutorial = syncBattleTutorialWithBattle(tutorial, battle, false);
      expect(tutorial.step).toBe('step2_dialogue');
      expect(shouldHighlightTutorialTimeline(tutorial)).toBe(true);
      const step2Speakers: string[] = [];
      while (isBattleTutorialDialogue(tutorial)) {
        step2Speakers.push(getBattleTutorialLine(tutorial)!.speaker);
        tutorial = advanceBattleTutorialDialogue(tutorial);
      }
      expect(step2Speakers).toEqual(['Cassim', 'Cassim', 'Mahdi', 'Cassim']);

      // Step 2 guided action: Aptitudes -> Frappe du calame
      expect(tutorial.step).toBe('step2_ability');
      expect(getBattleTutorialGuide(tutorial)).toMatchObject({
        step: 'step2_ability',
        allowedCommands: ['ability'],
        allowedAbilityIds: ['frappe_du_calame'],
        highlightCommand: 'ability',
      });

      battle = chooseBattleCommand(battle, 'ability', cassimTarget, { abilityId: 'frappe_du_calame' });
      tutorial = notifyBattleTutorialCommand(tutorial, 'ability', { abilityId: 'frappe_du_calame' });
      expect(tutorial.step).toBe('wait_step3');

      // Enemies act + Frappe du calame triggers -> Mahdi's turn 2
      battle = advanceUntilCommand(battle);
      expect(battle.activeId).toBe('mahdi');
      expect(getBattleItems(battle).find((item) => item.id === 'remedy_weak')?.enabled).toBe(true);

      // Step 3 dialogue & Remède faible
      tutorial = syncBattleTutorialWithBattle(tutorial, battle, false);
      expect(tutorial.step).toBe('step3_dialogue');
      expect(shouldHighlightTutorialTimeline(tutorial)).toBe(false);
      expect(getBattleTutorialLine(tutorial)?.text).toContain('Essaye un remède');

      tutorial = advanceBattleTutorialDialogue(tutorial);
      expect(tutorial.step).toBe('step3_remedy');
      expect(getBattleTutorialGuide(tutorial)).toMatchObject({
        step: 'step3_remedy',
        allowedCommands: ['item'],
        allowedItemIds: ['remedy_weak'],
        highlightCommand: 'item',
      });

      const remedyTarget = getBattleTargets(battle, 'item', { itemId: 'remedy_weak' })[0];
      expect(remedyTarget).toBeDefined();
      battle = chooseBattleCommand(battle, 'item', remedyTarget.id, { itemId: 'remedy_weak' });
      tutorial = notifyBattleTutorialCommand(tutorial, 'item', { itemId: 'remedy_weak' });
      expect(tutorial.step).toBe('wait_step4');

      // Mahdi heals + enemy may act -> Cassim's turn 2
      battle = advanceUntilCommand(battle);
      expect(battle.activeId).toBe('cassim');
      expect(getBattleItems(battle).find((item) => item.id === 'stasis_hourglass')?.enabled).toBe(true);

      // Step 4 dialogue & Sablier de stase
      tutorial = syncBattleTutorialWithBattle(tutorial, battle, false);
      expect(tutorial.step).toBe('step4_dialogue');
      expect(getBattleTutorialLine(tutorial)?.text).toContain('retarder l’attaque adverse');

      tutorial = advanceBattleTutorialDialogue(tutorial);
      expect(tutorial.step).toBe('step4_stasis');
      expect(getBattleTutorialGuide(tutorial)).toMatchObject({
        step: 'step4_stasis',
        allowedCommands: ['item'],
        allowedItemIds: ['stasis_hourglass'],
        highlightCommand: 'item',
      });

      const stasisTarget = getBattleTargets(battle, 'item', { itemId: 'stasis_hourglass' })[0];
      expect(stasisTarget).toBeDefined();
      battle = chooseBattleCommand(battle, 'item', stasisTarget.id, { itemId: 'stasis_hourglass' });
      tutorial = notifyBattleTutorialCommand(tutorial, 'item', { itemId: 'stasis_hourglass' });
      expect(tutorial.step).toBe('wait_outro');

      // Resolve only the Sablier de stase action
      battle = advanceBattle(battle);
      expect(battle.lastAction?.itemId).toBe('stasis_hourglass');
      // Still playing animation -> stays wait_outro
      expect(syncBattleTutorialWithBattle(tutorial, battle, true).step).toBe('wait_outro');

      // Animation completes -> outro dialogue triggers before next combatant acts
      tutorial = syncBattleTutorialWithBattle(tutorial, battle, false);
      expect(tutorial.step).toBe('outro_dialogue');
      expect(shouldHighlightTutorialTimeline(tutorial)).toBe(true);
      expect(getBattleTutorialLine(tutorial)?.text).toContain('nous laisser du temps pour gagner');

      // Continue -> tutorial complete & free combat unlocked
      tutorial = advanceBattleTutorialDialogue(tutorial);
      expect(tutorial.step).toBe('complete');
      expect(getBattleTutorialGuide(tutorial)).toBeNull();
      expect(isBattleTutorialDialogue(tutorial)).toBe(false);
    }
  });

  it('gracefully skips step 3 remedy if no ally is injured instead of softlocking', () => {
    const healthyBattle = createAmbushBattle();
    const skipped = syncBattleTutorialWithBattle({ step: 'wait_step3', lineIndex: 0 }, healthyBattle, false);
    expect(skipped.step).toBe('wait_step4');
  });

  it('completes immediately if the battle ends early', () => {
    const battle = { ...createAmbushBattle(), phase: 'victory' as const, activeId: null };
    expect(syncBattleTutorialWithBattle({ step: 'wait_step3', lineIndex: 0 }, battle, false).step).toBe('complete');
  });
});
