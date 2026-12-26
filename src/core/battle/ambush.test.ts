import { describe, expect, it } from 'vitest';
import {
  advanceBattle,
  chooseBattleCommand,
  createAmbushBattle,
  forecastBattleTimeline,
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

  it('keeps Cassim in Focus while Mahdi and the leader take the two turns before his +2 aptitude', () => {
    const battle = createAmbushBattle();
    expect(getBattleCommands(battle).find(({ id }) => id === 'ability'))
      .toMatchObject({ label: 'Frappe du calame', delay: 2, apCost: 6 });
    const preview = previewBattleCommand(battle, 'ability');

    expect(preview.slice(0, 4).map(({ id }) => id)).toEqual(['mahdi', 'al-ras-leader', 'cassim', 'al-ras-left']);
    expect(preview[2].pendingAction?.commandId).toBe('ability');
    expect(getBattleTimeline(battle)[0].id).toBe('cassim');

    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-leader');
    const cassim = confirmed.combatants.find(({ id }) => id === 'cassim');
    expect(cassim?.isFocused).toBe(true);
    expect(cassim?.mp).toBe(cassim?.maxMp);
    expect(confirmed.lastAction).toBeNull();
    expect(forecastBattleTimeline(confirmed).map(({ id, timelineTick }) => [id, timelineTick]))
      .toEqual(preview.map(({ id, timelineTick }) => [id, timelineTick]));
    expect(chooseBattleCommand(confirmed, 'attack', 'al-ras-leader')).toBe(confirmed);

    const mahdiTurn = advanceBattle(confirmed);
    expect(mahdiTurn.activeId).toBe('mahdi');
    expect(getBattleCommands(mahdiTurn).some(({ id }) => id === 'ability')).toBe(false);

    const afterMahdi = advanceBattle(chooseBattleCommand(mahdiTurn, 'attack', 'al-ras-leader'));
    const afterLeader = advanceBattle(afterMahdi);
    expect(afterLeader.lastAction?.actorId).toBe('al-ras-leader');
    expect(afterLeader.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ isFocused: true, mp: 24 });
    const afterCassim = advanceBattle(afterLeader);
    expect(afterCassim.lastAction).toMatchObject({
      actorId: 'cassim', commandId: 'ability', targetId: 'al-ras-leader', kind: 'damage', defeated: true,
    });
    expect(getBattleTimeline(afterCassim).some(({ id }) => id === 'al-ras-leader')).toBe(false);
    expect(afterCassim.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ isFocused: false, mp: 18 });
  });

  it.each([
    { isEnhanced: true, delay: 1, order: ['mahdi', 'cassim', 'al-ras-leader'], executionTick: 39 },
    { isEnhanced: false, delay: 2, order: ['mahdi', 'al-ras-leader', 'cassim'], executionTick: 42 },
  ])('moves Cassim by $delay position(s) even if the remaining turns are spaced apart', ({
    isEnhanced, delay, order, executionTick,
  }) => {
    const opening = createAmbushBattle();
    const battle: AmbushBattleState = {
      ...opening,
      combatants: opening.combatants.map((unit) => {
        if (unit.id === 'cassim') return { ...unit, timelineTick: 38, isEnhanced };
        if (unit.id === 'mahdi') return { ...unit, timelineTick: 39 };
        if (unit.id === 'al-ras-leader') return { ...unit, timelineTick: 42, hp: 37 };
        return { ...unit, hp: 0 };
      }),
    };
    expect(getBattleCommands(battle).find(({ id }) => id === 'ability')?.delay).toBe(delay);
    const preview = previewBattleCommand(battle, 'ability');
    expect(preview.slice(0, order.length).map(({ id }) => id)).toEqual(order);
    expect(preview.find(({ id }) => id === 'cassim')?.timelineTick).toBe(executionTick);
    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-leader');
    expect(forecastBattleTimeline(confirmed)).toEqual(preview);

    const mahdiTurn = advanceBattle(confirmed);
    expect(mahdiTurn.activeId).toBe('mahdi');
    let resolving = advanceBattle(chooseBattleCommand(mahdiTurn, 'defend'));
    const acted = [resolving.lastAction?.actorId];
    const turnsThroughAptitude = order.slice(0, order.indexOf('cassim') + 1);
    while (acted.length < turnsThroughAptitude.length) {
      resolving = advanceBattle(resolving);
      acted.push(resolving.lastAction?.actorId);
    }
    expect(acted).toEqual(turnsThroughAptitude);
    expect(resolving.lastAction).toMatchObject({ actorId: 'cassim', commandId: 'ability', targetId: 'al-ras-leader' });
  });

  it('inserts the aptitude between the intended turns when both enemies share a tick', () => {
    const opening = createAmbushBattle();
    const battle = {
      ...opening,
      combatants: opening.combatants.map((unit) => unit.id === 'al-ras-left' ? { ...unit, timelineTick: 14 } : unit),
    };
    const order = ['mahdi', 'al-ras-leader', 'cassim', 'al-ras-left'];
    expect(previewBattleCommand(battle, 'ability').slice(0, order.length).map(({ id }) => id)).toEqual(order);
    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-leader');
    expect(forecastBattleTimeline(confirmed).slice(0, order.length).map(({ id }) => id)).toEqual(order);
  });

  function duel(cassimHp: number): AmbushBattleState {
    const opening = createAmbushBattle();
    return {
      ...opening,
      combatants: opening.combatants.map((unit) => {
        if (unit.id === 'cassim') return { ...unit, hp: cassimHp };
        return unit.id === 'al-ras-leader' ? unit : { ...unit, hp: 0 };
      }),
    };
  }

  it('shows both enemy turns in a duel, then casts automatically and spends AP once', () => {
    const battle = duel(96);
    const preview = previewBattleCommand(battle, 'ability');
    expect(preview.slice(0, 3).map(({ id }) => id)).toEqual(['al-ras-leader', 'al-ras-leader', 'cassim']);
    expect(preview[2]).toMatchObject({ isFocused: true, pendingAction: { remainingTurns: 0, apCost: 6 } });
    expect(preview.find(({ id, isFocused }) => id === 'cassim' && !isFocused)).toBeDefined();

    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-leader');
    let activeBattle = confirmed;
    for (const remainingTurns of [1, 0]) {
      activeBattle = advanceBattle(activeBattle);
      expect(activeBattle).toMatchObject({ phase: 'resolving', activeId: null });
      expect(activeBattle.lastAction).toMatchObject({ sequence: 2 - remainingTurns, actorId: 'al-ras-leader' });
      expect(activeBattle.combatants.find(({ id }) => id === 'cassim'))
        .toMatchObject({ isFocused: true, mp: 24, pendingAction: { remainingTurns } });
    }

    const resolved = advanceBattle(activeBattle);
    expect(resolved.lastAction).toMatchObject({ sequence: 3, actorId: 'cassim', commandId: 'ability', kind: 'damage' });
    expect(resolved.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ isFocused: false, mp: 18, pendingAction: null });
    expect(advanceBattle(resolved).combatants.find(({ id }) => id === 'cassim')?.mp).toBe(18);
  });

  it('leaves AP intact if Cassim is defeated while preparing', () => {
    const confirmed = chooseBattleCommand(duel(1), 'ability', 'al-ras-leader');
    const defeated = advanceBattle(confirmed);
    expect(defeated).toMatchObject({ phase: 'defeat', lastAction: { actorId: 'al-ras-leader', defeated: true } });
    expect(defeated.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ mp: 24, pendingAction: null });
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
    expect(battle.lastAction?.actorId).toBe('al-ras-leader');
    battle = advanceBattle(battle);
    expect(battle.lastAction).toMatchObject({
      actorId: 'cassim', targetId: 'al-ras-leader', kind: 'damage',
    });
  });

  it('chooses enemy targets randomly among living party members rather than always facing opposite', () => {
    const leaderTargets = new Set<string>();
    const leftTargets = new Set<string>();

    for (let seed = 1; seed <= 40; seed += 1) {
      let battle = createAmbushBattle(seed * 7919);
      battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
      battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
      battle = advanceBattle(battle);
      if (battle.lastAction?.actorId === 'al-ras-leader') leaderTargets.add(battle.lastAction.targetId);
      battle = advanceBattle(battle);
      if (battle.lastAction?.actorId === 'al-ras-left') leftTargets.add(battle.lastAction.targetId);
    }

    expect([...leaderTargets].sort()).toEqual(['cassim', 'mahdi']);
    expect([...leftTargets].sort()).toEqual(['cassim', 'mahdi']);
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
