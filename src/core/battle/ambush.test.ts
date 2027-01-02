import { describe, expect, it } from 'vitest';
import {
  advanceBattle,
  chooseBattleCommand,
  createAmbushBattle,
  forecastBattleTimeline,
  getAvailableItemCount,
  getBattleAbilities,
  getBattleCommands,
  getBattleItems,
  getBattleTargets,
  getBattleTimeline,
  previewBattleCommand,
  type AmbushBattleState,
} from './ambush';

describe('L’embuscade sur la route de Bala', () => {
  it('starts with Mahdi acting first by agility, Cassim as the 10-across baseline, and 3 remedies + 2 fire vials + 5 stasis hourglasses', () => {
    const battle = createAmbushBattle();

    expect(battle.phase).toBe('command');
    expect(battle.activeId).toBe('mahdi');
    expect(battle.inventory).toEqual({ remedy_weak: 3, fire_vial: 2, stasis_hourglass: 5 });
    expect(getBattleTimeline(battle).map(({ id }) => id)).toEqual([
      'mahdi', 'cassim', 'al-ras-leader', 'al-ras-left',
    ]);
    expect(battle.combatants.find(({ id }) => id === 'cassim')).toMatchObject({
      vitality: 10, strength: 10, agility: 10, intelligence: 10, willpower: 10, maxHp: 60, maxMp: 30,
    });
    expect(battle.combatants.find(({ id }) => id === 'mahdi')).toMatchObject({
      vitality: 9, strength: 8, agility: 12, intelligence: 10, willpower: 9, maxHp: 54, maxMp: 27,
    });
    // Remède faible is disabled at full HP, while Fiole de Feu and Sablier de stase are usable immediately.
    expect(getBattleItems(battle).find(({ id }) => id === 'remedy_weak')?.enabled).toBe(false);
    expect(getBattleItems(battle).find(({ id }) => id === 'fire_vial')?.enabled).toBe(true);
    expect(getBattleItems(battle).find(({ id }) => id === 'stasis_hourglass')?.enabled).toBe(true);
    expect(getBattleCommands(battle).find(({ id }) => id === 'item')?.enabled).toBe(true);
  });

  it('keeps Cassim in Focus while both enemies take the two turns before his +2 aptitude', () => {
    const opening = createAmbushBattle();
    expect(opening.activeId).toBe('mahdi');
    expect(getBattleAbilities(opening)).toMatchObject([
      { id: 'objet_amplifie', label: 'Objet amplifié', delay: 2, apCost: 5, requiresItem: true, enabled: true },
    ]);

    const battle = advanceBattle(chooseBattleCommand(opening, 'attack', 'al-ras-left'));
    expect(battle.activeId).toBe('cassim');
    expect(getBattleCommands(battle).find(({ id }) => id === 'ability'))
      .toMatchObject({ label: 'Frappe du calame', delay: 2, apCost: 6 });
    const preview = previewBattleCommand(battle, 'ability');

    expect(preview.slice(0, 4).map(({ id }) => id)).toEqual(['al-ras-leader', 'al-ras-left', 'cassim', 'mahdi']);
    expect(preview[2].pendingAction?.commandId).toBe('ability');
    expect(getBattleTimeline(battle)[0].id).toBe('cassim');

    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-left');
    const cassim = confirmed.combatants.find(({ id }) => id === 'cassim');
    expect(cassim?.isFocused).toBe(true);
    expect(cassim?.mp).toBe(cassim?.maxMp);
    expect(confirmed.lastAction?.actorId).toBe('mahdi');
    expect(forecastBattleTimeline(confirmed).map(({ id, timelineTick }) => [id, timelineTick]))
      .toEqual(preview.map(({ id, timelineTick }) => [id, timelineTick]));
    expect(chooseBattleCommand(confirmed, 'attack', 'al-ras-left')).toBe(confirmed);

    const afterLeader = advanceBattle(confirmed);
    expect(afterLeader.lastAction?.actorId).toBe('al-ras-leader');
    const afterLeft = advanceBattle(afterLeader);
    expect(afterLeft.lastAction?.actorId).toBe('al-ras-left');
    expect(afterLeft.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ isFocused: true, mp: 30 });
    const afterCassim = advanceBattle(afterLeft);
    expect(afterCassim.lastAction).toMatchObject({
      actorId: 'cassim', commandId: 'ability', abilityId: 'frappe_du_calame', targetId: 'al-ras-left', kind: 'damage', defeated: true,
    });
    expect(getBattleTimeline(afterCassim).some(({ id }) => id === 'al-ras-left')).toBe(false);
    expect(afterCassim.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ isFocused: false, mp: 24 });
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
      activeId: 'cassim',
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
      combatants: opening.combatants.map((unit) => unit.id === 'al-ras-left' ? { ...unit, timelineTick: 16 } : unit),
    };
    const order = ['cassim', 'al-ras-leader', 'mahdi', 'al-ras-left'];
    expect(previewBattleCommand(battle, 'ability').slice(0, order.length).map(({ id }) => id)).toEqual(order);
    const confirmed = chooseBattleCommand(battle, 'ability', 'al-ras-leader', { itemId: 'fire_vial' });
    expect(forecastBattleTimeline(confirmed).slice(0, order.length).map(({ id }) => id)).toEqual(order);
  });

  function duel(cassimHp: number): AmbushBattleState {
    const opening = createAmbushBattle();
    return {
      ...opening,
      activeId: 'cassim',
      combatants: opening.combatants.map((unit) => {
        if (unit.id === 'cassim') return { ...unit, hp: cassimHp };
        return unit.id === 'al-ras-leader' ? unit : { ...unit, hp: 0 };
      }),
    };
  }

  it('shows both enemy turns in a duel, then casts automatically and spends AP once', () => {
    const battle = duel(60);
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
        .toMatchObject({ isFocused: true, mp: 30, pendingAction: { remainingTurns } });
    }

    const resolved = advanceBattle(activeBattle);
    expect(resolved.lastAction).toMatchObject({ sequence: 3, actorId: 'cassim', commandId: 'ability', kind: 'damage' });
    expect(resolved.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ isFocused: false, mp: 24, pendingAction: null });
    expect(advanceBattle(resolved).combatants.find(({ id }) => id === 'cassim')?.mp).toBe(24);
  });

  it('leaves AP intact if Cassim is defeated while preparing', () => {
    const confirmed = chooseBattleCommand(duel(1), 'ability', 'al-ras-leader');
    const defeated = advanceBattle(confirmed);
    expect(defeated).toMatchObject({ phase: 'defeat', lastAction: { actorId: 'al-ras-leader', defeated: true } });
    expect(defeated.combatants.find(({ id }) => id === 'cassim')).toMatchObject({ mp: 30, pendingAction: null });
  });

  it('rejects invalid targets and preserves Cassim’s calame damage bonus', () => {
    const opening = createAmbushBattle();
    const battle = advanceBattle(chooseBattleCommand(opening, 'defend'));
    expect(battle.activeId).toBe('cassim');
    expect(chooseBattleCommand(battle, 'attack', 'mahdi')).toBe(battle);
    expect(chooseBattleCommand(battle, 'item', 'mahdi', { itemId: 'remedy_weak' })).toBe(battle);
    expect(chooseBattleCommand(battle, 'item', 'mahdi', { itemId: 'fire_vial' })).toBe(battle);

    const confirmed = chooseBattleCommand(battle, 'attack', 'al-ras-leader');
    expect(confirmed.combatants.find(({ id }) => id === 'cassim')?.isFocused).toBe(true);
    const afterAttack = advanceBattle(confirmed);
    expect(afterAttack.lastAction).toMatchObject({
      actorId: 'cassim', commandId: 'attack', targetId: 'al-ras-leader', kind: 'damage', amount: Math.round(20 * 1.10),
    });
  });

  it('halves damage in guard and ends guard when its next command opens', () => {
    let battle = createAmbushBattle();
    battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
    expect(battle.lastAction?.kind).toBe('guard');
    expect(battle.combatants.find(({ id }) => id === 'mahdi')?.isGuarding).toBe(true);

    battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
    expect(battle.combatants.find(({ id }) => id === 'cassim')?.isGuarding).toBe(true);

    battle = advanceBattle(battle);
    expect(battle.lastAction).toMatchObject({
      actorId: 'al-ras-leader', kind: 'damage', amount: 8,
      blocked: true,
    });
    battle = advanceBattle(battle);
    expect(battle.activeId).toBe('mahdi');
    expect(battle.combatants.find(({ id }) => id === 'mahdi')?.isGuarding).toBe(false);
  });

  it('uses Remède faible at base 30 HP on normal Objet for Mahdi, and +20% (36 HP) only via Objet amplifié (+2, 5 AP)', () => {
    const opening = createAmbushBattle();
    const battle: AmbushBattleState = {
      ...opening,
      combatants: opening.combatants.map((unit) => unit.id === 'cassim'
        ? { ...unit, hp: unit.maxHp - 40 }
        : unit),
    };

    expect(battle.activeId).toBe('mahdi');
    expect(getBattleTargets(battle, 'item', { itemId: 'remedy_weak' }).map(({ id }) => id)).toEqual(['cassim']);

    // Normal Objet on Mahdi: immediate, 0 AP, base 30 HP (no passive +20%)
    const normalHeal = advanceBattle(chooseBattleCommand(battle, 'item', 'cassim', { itemId: 'remedy_weak' }));
    expect(normalHeal.inventory.remedy_weak).toBe(2);
    expect(normalHeal.combatants.find(({ id }) => id === 'mahdi')?.mp).toBe(27);
    expect(normalHeal.lastAction).toMatchObject({
      actorId: 'mahdi', commandId: 'item', itemId: 'remedy_weak', targetId: 'cassim', kind: 'heal', amount: 30,
    });

    // Objet amplifié on Mahdi: Focus +2, 5 AP spent on execution, 36 HP (+20%)
    const preview = previewBattleCommand(battle, 'ability', { abilityId: 'objet_amplifie', itemId: 'remedy_weak' });
    expect(preview.slice(0, 3).map(({ id }) => id)).toEqual(['cassim', 'al-ras-leader', 'mahdi']);

    let amplified = chooseBattleCommand(battle, 'ability', 'cassim', {
      abilityId: 'objet_amplifie',
      itemId: 'remedy_weak',
    });
    expect(amplified.inventory.remedy_weak).toBe(3);
    expect(getAvailableItemCount(amplified, 'remedy_weak')).toBe(2);
    expect(amplified.combatants.find(({ id }) => id === 'mahdi')).toMatchObject({ isFocused: true, mp: 27 });

    // Cassim and al-ras-leader resolve while Mahdi focuses
    amplified = advanceBattle(amplified);
    expect(amplified.activeId).toBe('cassim');
    amplified = advanceBattle(chooseBattleCommand(amplified, 'defend'));
    amplified = advanceBattle(amplified);
    // Mahdi executes Objet amplifié
    amplified = advanceBattle(amplified);
    expect(amplified.inventory.remedy_weak).toBe(2);
    expect(amplified.combatants.find(({ id }) => id === 'mahdi')).toMatchObject({ isFocused: false, mp: 22 });
    expect(amplified.lastAction).toMatchObject({
      actorId: 'mahdi',
      commandId: 'ability',
      abilityId: 'objet_amplifie',
      itemId: 'remedy_weak',
      amplified: true,
      targetId: 'cassim',
      kind: 'heal',
      amount: 36,
    });
  });

  it('throws Fiole de Feu with fire element, weakness Break, and +20% boost under Objet amplifié', () => {
    const base = createAmbushBattle();
    const withWeakness: AmbushBattleState = {
      ...base,
      combatants: base.combatants.map((unit) => unit.id === 'al-ras-leader'
        ? { ...unit, weaknesses: ['fire'], breakGauge: 1, maxBreakGauge: 1 }
        : unit),
    };

    // Mahdi uses Objet amplifié with Fiole de Feu on non-weak enemy -> 18 fire damage (reserves 1 vial)
    let mahdiAmp = chooseBattleCommand(withWeakness, 'ability', 'al-ras-left', {
      abilityId: 'objet_amplifie',
      itemId: 'fire_vial',
    });
    expect(getAvailableItemCount(mahdiAmp, 'fire_vial')).toBe(1);

    // Cassim throws the other Fiole de Feu immediately on fire-weak leader -> 19 fire damage + Break
    const cassimTurn = advanceBattle(mahdiAmp);
    expect(cassimTurn.activeId).toBe('cassim');
    const afterFire = advanceBattle(chooseBattleCommand(cassimTurn, 'item', 'al-ras-leader', { itemId: 'fire_vial' }));
    expect(afterFire.inventory.fire_vial).toBe(1);
    expect(getAvailableItemCount(afterFire, 'fire_vial')).toBe(0);
    expect(afterFire.lastAction).toMatchObject({
      actorId: 'cassim',
      commandId: 'item',
      itemId: 'fire_vial',
      element: 'fire',
      kind: 'damage',
      amount: 19,
      weakness: true,
      broken: true,
    });
    expect(afterFire.combatants.find(({ id }) => id === 'al-ras-leader')?.brokenTurns).toBe(1);

    // Advance until Mahdi's amplified fire vial triggers
    mahdiAmp = afterFire;
    for (let step = 0; step < 6; step++) {
      if (mahdiAmp.phase === 'command') {
        expect(getBattleItems(mahdiAmp).find(({ id }) => id === 'fire_vial')?.enabled).toBe(false);
        mahdiAmp = chooseBattleCommand(mahdiAmp, 'defend');
      } else {
        mahdiAmp = advanceBattle(mahdiAmp);
        if (mahdiAmp.lastAction?.actorId === 'mahdi' && mahdiAmp.lastAction.itemId === 'fire_vial') break;
      }
    }
    expect(mahdiAmp.inventory.fire_vial).toBe(0);
    expect(mahdiAmp.lastAction).toMatchObject({
      actorId: 'mahdi',
      commandId: 'ability',
      abilityId: 'objet_amplifie',
      itemId: 'fire_vial',
      amplified: true,
      element: 'fire',
      kind: 'damage',
      amount: 18,
    });
  });

  it('keeps both AP and item intact if Mahdi is K.O. while focusing Objet amplifié', () => {
    const opening = createAmbushBattle();
    const mahdiDuel: AmbushBattleState = {
      ...opening,
      activeId: 'mahdi',
      combatants: opening.combatants.map((unit) => {
        if (unit.id === 'mahdi') return { ...unit, hp: 1, timelineTick: 10 };
        if (unit.id === 'al-ras-leader') return { ...unit, timelineTick: 12 };
        return { ...unit, hp: 0 };
      }),
    };
    const focusing = chooseBattleCommand(mahdiDuel, 'ability', 'al-ras-leader', {
      abilityId: 'objet_amplifie',
      itemId: 'fire_vial',
    });
    expect(focusing.inventory.fire_vial).toBe(2);
    const defeated = advanceBattle(focusing);
    expect(defeated.phase).toBe('defeat');
    expect(defeated.inventory.fire_vial).toBe(2);
    expect(defeated.combatants.find(({ id }) => id === 'mahdi')?.mp).toBe(27);
  });

  it('delays an enemy by +2 turns with Sablier de stase, prevents stacking until their next turn, and disallows Mahdi amplification', () => {
    const battle = createAmbushBattle();

    // Not amplifiable by Mahdi's Objet amplifié (GDD §2.7: discrete timeline delay)
    expect(getBattleItems(battle, { amplified: true }).find(({ id }) => id === 'stasis_hourglass')?.enabled).toBe(false);
    expect(chooseBattleCommand(battle, 'ability', 'al-ras-left', {
      abilityId: 'objet_amplifie',
      itemId: 'stasis_hourglass',
    })).toBe(battle);

    // Preview shows al-ras-leader pushed behind al-ras-left AND Mahdi's next turn (+2 slots)
    const preview = previewBattleCommand(battle, 'item', { itemId: 'stasis_hourglass' }, 'al-ras-leader');
    expect(preview.slice(0, 4).map(({ id }) => id)).toEqual(['cassim', 'al-ras-left', 'mahdi', 'al-ras-leader']);

    // Execute Sablier de stase on al-ras-leader
    let next = advanceBattle(chooseBattleCommand(battle, 'item', 'al-ras-leader', { itemId: 'stasis_hourglass' }));
    expect(next.inventory.stasis_hourglass).toBe(4);
    expect(next.lastAction).toMatchObject({
      actorId: 'mahdi',
      commandId: 'item',
      itemId: 'stasis_hourglass',
      targetId: 'al-ras-leader',
      kind: 'delay',
      amount: 2,
    });
    expect(getBattleTimeline(next).map(({ id }) => id)).toEqual(['cassim', 'al-ras-left', 'mahdi', 'al-ras-leader']);

    // Non-stackable before al-ras-leader's next turn; only al-ras-left remains a valid stasis target
    expect(next.activeId).toBe('cassim');
    expect(getBattleTargets(next, 'item', { itemId: 'stasis_hourglass' }).map(({ id }) => id)).toEqual(['al-ras-left']);
    expect(chooseBattleCommand(next, 'item', 'al-ras-leader', { itemId: 'stasis_hourglass' })).toBe(next);

    // Cassim, al-ras-left, and Mahdi all act BEFORE al-ras-leader, then al-ras-leader acts and clears stasisDelayed
    next = advanceBattle(chooseBattleCommand(next, 'defend'));
    expect(next.lastAction?.actorId).toBe('cassim');
    next = advanceBattle(next);
    expect(next.lastAction?.actorId).toBe('al-ras-left');
    expect(next.activeId).toBe('mahdi');
    expect(getBattleTargets(next, 'item', { itemId: 'stasis_hourglass' }).map(({ id }) => id)).toEqual(['al-ras-left']);
    next = advanceBattle(chooseBattleCommand(next, 'defend'));
    expect(next.lastAction?.actorId).toBe('mahdi');
    next = advanceBattle(next);
    expect(next.lastAction?.actorId).toBe('al-ras-leader');
    expect(next.combatants.find(({ id }) => id === 'al-ras-leader')?.stasisDelayed).toBe(false);
    expect(next.activeId).toBe('cassim');
    expect(getBattleTargets(next, 'item', { itemId: 'stasis_hourglass' }).map(({ id }) => id))
      .toEqual(['al-ras-leader', 'al-ras-left']);
  });

  it('gives two consecutive turns in a 1v1 duel before the enemy acts after Sablier de stase (+2)', () => {
    const battle = duel(60);
    const preview = previewBattleCommand(battle, 'item', { itemId: 'stasis_hourglass' }, 'al-ras-leader');
    expect(preview.slice(0, 3).map(({ id }) => id)).toEqual(['cassim', 'cassim', 'al-ras-leader']);

    let next = advanceBattle(chooseBattleCommand(battle, 'item', 'al-ras-leader', { itemId: 'stasis_hourglass' }));
    expect(next.activeId).toBe('cassim');
    expect(getBattleTargets(next, 'item', { itemId: 'stasis_hourglass' })).toEqual([]);

    // First consecutive turn
    next = advanceBattle(chooseBattleCommand(next, 'defend'));
    expect(next.lastAction?.actorId).toBe('cassim');
    expect(next.activeId).toBe('cassim');

    // Second consecutive turn
    next = advanceBattle(chooseBattleCommand(next, 'defend'));
    expect(next.lastAction?.actorId).toBe('cassim');

    // Enemy finally acts and becomes eligible for stasis again
    next = advanceBattle(next);
    expect(next.lastAction?.actorId).toBe('al-ras-leader');
    expect(next.combatants.find(({ id }) => id === 'al-ras-leader')?.stasisDelayed).toBe(false);
    expect(next.activeId).toBe('cassim');
    expect(getBattleTargets(next, 'item', { itemId: 'stasis_hourglass' }).map(({ id }) => id)).toEqual(['al-ras-leader']);
  });

  it('pushes back an enemy Focus by +2 turns without cancelling it', () => {
    const base = createAmbushBattle();
    const withEnemyFocus: AmbushBattleState = {
      ...base,
      combatants: base.combatants.map((unit) => unit.id === 'al-ras-leader'
        ? {
          ...unit,
          isFocused: true,
          pendingAction: { commandId: 'ability', targetId: 'cassim', remainingTurns: 1, apCost: 0 },
        }
        : unit),
    };

    const afterStasis = advanceBattle(
      chooseBattleCommand(withEnemyFocus, 'item', 'al-ras-leader', { itemId: 'stasis_hourglass' }),
    );
    expect(afterStasis.lastAction).toMatchObject({
      itemId: 'stasis_hourglass',
      kind: 'delay',
      amount: 2,
      delayedFocus: true,
    });
    expect(afterStasis.combatants.find(({ id }) => id === 'al-ras-leader')).toMatchObject({
      isFocused: true,
      stasisDelayed: true,
      pendingAction: { commandId: 'ability', targetId: 'cassim', remainingTurns: 2 },
    });
  });

  it('redirects a delayed hit when its original target is defeated first', () => {
    let battle = createAmbushBattle();
    battle = {
      ...battle,
      combatants: battle.combatants.map((unit) => unit.id === 'al-ras-left' ? { ...unit, hp: 15 } : unit),
    };
    battle = advanceBattle(chooseBattleCommand(battle, 'ability', 'al-ras-left', { itemId: 'fire_vial' }));
    battle = advanceBattle(chooseBattleCommand(battle, 'attack', 'al-ras-left'));
    expect(battle.lastAction?.defeated).toBe(true);
    battle = advanceBattle(battle);
    expect(battle.lastAction?.actorId).toBe('al-ras-leader');
    battle = advanceBattle(battle);
    expect(battle.lastAction).toMatchObject({
      actorId: 'mahdi', targetId: 'al-ras-leader', kind: 'damage',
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
