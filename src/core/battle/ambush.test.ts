import { describe, expect, it } from 'vitest';
import {
  advanceBattle,
  chooseBattleCommand,
  createAmbushBattle,
  getBattleCommands,
  getBattleTargets,
  getBattleTimeline,
  previewBattleCommand,
  type AmbushBattleState,
} from './ambush';

describe('L’embuscade sur la route de Bala', () => {
  it('starts with the two brothers, the leader and his henchman in agility order', () => {
    const battle = createAmbushBattle();

    expect(battle.phase).toBe('command');
    expect(battle.activeId).toBe('cassim');
    expect(getBattleTimeline(battle).map(({ id }) => id)).toEqual([
      'cassim', 'mahdi', 'al-ras-leader', 'al-ras-left',
    ]);
    expect(getBattleCommands(battle).find(({ id }) => id === 'item')?.enabled).toBe(false);
  });

  it('previews Cassim’s +2 delay and gives Mahdi a command while Cassim stays in Focus', () => {
    const battle = createAmbushBattle();
    const originalTick = getBattleTimeline(battle)[0].timelineTick;
    const preview = previewBattleCommand(battle, 'ability');

    expect(preview[0].id).toBe('mahdi');
    expect(preview.find(({ id }) => id === 'cassim')?.timelineTick).toBe(originalTick + 2);
    expect(getBattleTimeline(battle)[0].id).toBe('cassim');

    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-leader');
    const cassim = confirmed.combatants.find(({ id }) => id === 'cassim');
    expect(cassim?.isFocused).toBe(true);
    expect(cassim?.mp).toBe((cassim?.maxMp ?? 0) - 6);
    expect(confirmed.lastAction).toBeNull();
    expect(chooseBattleCommand(confirmed, 'attack', 'al-ras-leader')).toBe(confirmed);

    const mahdiTurn = advanceBattle(confirmed);
    expect(mahdiTurn.activeId).toBe('mahdi');
    expect(getBattleCommands(mahdiTurn).some(({ id }) => id === 'ability')).toBe(false);

    const afterMahdi = advanceBattle(chooseBattleCommand(mahdiTurn, 'attack', 'al-ras-leader'));
    const afterCassim = advanceBattle(afterMahdi);
    expect(afterCassim.lastAction).toMatchObject({
      actorId: 'cassim', commandId: 'ability', targetId: 'al-ras-leader', kind: 'damage', defeated: true,
    });
    expect(getBattleTimeline(afterCassim).some(({ id }) => id === 'al-ras-leader')).toBe(false);
    expect(afterCassim.combatants.find(({ id }) => id === 'cassim')?.isFocused).toBe(false);
  });

  it('rejects invalid targets and preserves Cassim’s calame damage bonus', () => {
    const battle = createAmbushBattle();
    expect(chooseBattleCommand(battle, 'attack', 'mahdi')).toBe(battle);
    expect(chooseBattleCommand(battle, 'item', 'mahdi')).toBe(battle);

    const confirmed = chooseBattleCommand(battle, 'attack', 'al-ras-leader');
    expect(confirmed.combatants.find(({ id }) => id === 'cassim')?.isFocused).toBe(true);
    const afterAttack = advanceBattle(confirmed);
    expect(afterAttack.lastAction).toMatchObject({
      actorId: 'cassim', commandId: 'attack', targetId: 'al-ras-leader', kind: 'damage', amount: Math.round(32 * 1.10),
    });
  });

  it('halves damage in guard and ends guard when its next command opens', () => {
    let battle = createAmbushBattle();
    battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
    expect(battle.lastAction?.kind).toBe('guard');
    expect(battle.combatants.find(({ id }) => id === 'cassim')?.isGuarding).toBe(true);

    battle = advanceBattle(chooseBattleCommand(battle, 'attack', 'al-ras-leader'));
    battle = advanceBattle(battle);
    expect(battle.lastAction).toMatchObject({
      actorId: 'al-ras-leader', targetId: 'cassim', kind: 'damage', amount: 12,
      blocked: true,
    });
    battle = advanceBattle(battle);
    expect(battle.activeId).toBe('cassim');
    expect(battle.combatants.find(({ id }) => id === 'cassim')?.isGuarding).toBe(false);
  });

  it('consumes one remedy and applies Mahdi’s 20% item bonus', () => {
    let battle = createAmbushBattle();
    battle = advanceBattle(chooseBattleCommand(battle, 'attack', 'al-ras-leader'));
    battle = {
      ...battle,
      combatants: battle.combatants.map((unit) => unit.id === 'cassim'
        ? { ...unit, hp: unit.maxHp - 40 }
        : unit),
    };

    expect(getBattleTargets(battle, 'item').map(({ id }) => id)).toEqual(['cassim']);
    battle = advanceBattle(chooseBattleCommand(battle, 'item', 'cassim'));
    expect(battle.items).toBe(2);
    expect(battle.lastAction).toMatchObject({
      actorId: 'mahdi', targetId: 'cassim', kind: 'heal', amount: 36,
    });
  });

  it('redirects a delayed hit when its original target is defeated first', () => {
    let battle = createAmbushBattle();
    battle = {
      ...battle,
      combatants: battle.combatants.map((unit) => unit.id === 'al-ras-left' ? { ...unit, hp: 20 } : unit),
    };
    battle = advanceBattle(chooseBattleCommand(battle, 'ability', 'al-ras-left'));
    battle = advanceBattle(chooseBattleCommand(battle, 'attack', 'al-ras-left'));
    expect(battle.lastAction?.defeated).toBe(true);
    battle = advanceBattle(battle);
    expect(battle.lastAction).toMatchObject({
      actorId: 'cassim', targetId: 'al-ras-leader', kind: 'damage',
    });
  });

  it('can be won with normal attacks, or lost by only guarding', () => {
    function finish(guardOnly: boolean): AmbushBattleState {
      let battle = createAmbushBattle();
      for (let turn = 0; turn < 80; turn += 1) {
        if (battle.phase === 'resolving') {
          battle = advanceBattle(battle);
        } else if (battle.phase === 'command') {
          const target = getBattleTargets(battle, 'attack')[0];
          battle = guardOnly
            ? chooseBattleCommand(battle, 'defend')
            : chooseBattleCommand(battle, 'attack', target.id);
        } else {
          break;
        }
      }
      return battle;
    }

    const won = finish(false);
    expect(won.phase).toBe('victory');
    expect(won.lastAction?.defeated).toBe(true);
    expect(advanceBattle(won)).toBe(won);

    const lost = finish(true);
    expect(lost.phase).toBe('defeat');
    expect(getBattleTimeline(lost).every(({ team }) => team === 'enemy')).toBe(true);
  });
});
