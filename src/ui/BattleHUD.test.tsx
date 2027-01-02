import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import {
  advanceBattle,
  chooseBattleCommand,
  createAmbushBattle,
  type BattleActionEvent,
} from '../core/battle/ambush';
import { createBattleTutorial } from '../core/battle/tutorial';
import { BattleHUD } from './BattleHUD';

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderAction(element: BattleActionEvent['element'], kind: BattleActionEvent['kind']) {
  const action: BattleActionEvent = {
    sequence: 1, actorId: 'cassim', targetId: 'al-ras-leader', commandId: kind === 'heal' ? 'item' : 'ability',
    element, kind, amount: 12, defeated: false, blocked: false,
  };
  const battle = createAmbushBattle();
  const noop = () => {};
  return renderToStaticMarkup(
    <BattleHUD battle={{ ...battle, phase: 'resolving', activeId: null, lastAction: action }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
}

it('reserves the fire banner for fire attacks, including misses', () => {
  for (const element of [undefined, 'earth', 'water', 'wind'] as const) {
    const markup = renderAction(element, 'damage');
    expect(markup).toContain('class="battle-action"');
    expect(markup).not.toContain('data-element="fire"');
  }
  expect(renderAction('fire', 'damage')).toContain('data-element="fire"');
  expect(renderAction('fire', 'miss')).toContain('data-element="fire"');
  expect(renderAction('fire', 'heal')).not.toContain('data-element="fire"');
});

it('does not show a +2 timeline preview before an aptitude is selected', () => {
  const battle = createAmbushBattle();
  const noop = () => {};
  const markup = renderToStaticMarkup(
    <BattleHUD battle={battle} onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop}
      muted onToggleSound={noop} />,
  );
  expect(markup).not.toContain('battle-turn--planned');
  expect(markup).not.toContain('+2');
});

it('hides keyboard key hints when the primary pointer is coarse (touch)', () => {
  vi.stubGlobal('window', {
    matchMedia: (query: string) => ({ matches: query === '(pointer: coarse)' }),
  });
  const battle = createAmbushBattle();
  const noop = () => {};
  const markup = renderToStaticMarkup(
    <BattleHUD battle={battle} onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop}
      muted onToggleSound={noop} />,
  );
  expect(markup).not.toContain('<kbd>');
  expect(markup).not.toContain('battle-command-shortcuts');
});

it('displays Objet amplifié and Fiole de Feu action summaries with fire styling', () => {
  const battle = createAmbushBattle();
  const noop = () => {};
  const action: BattleActionEvent = {
    sequence: 2,
    actorId: 'mahdi',
    commandId: 'ability',
    abilityId: 'objet_amplifie',
    itemId: 'fire_vial',
    amplified: true,
    element: 'fire',
    targetId: 'al-ras-left',
    kind: 'damage',
    amount: 18,
    defeated: false,
    blocked: false,
  };
  const markup = renderToStaticMarkup(
    <BattleHUD battle={{ ...battle, phase: 'resolving', activeId: null, lastAction: action }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(markup).toContain('data-element="fire"');
  expect(markup).toContain('Objet amplifié');
  expect(markup).toContain('Fiole de Feu (+20 %) : Sbire d’Al Ras perd 18 PV.');
});

it('displays Sablier de stase delay summary', () => {
  const battle = createAmbushBattle();
  const noop = () => {};
  const action: BattleActionEvent = {
    sequence: 3,
    actorId: 'cassim',
    commandId: 'item',
    itemId: 'stasis_hourglass',
    targetId: 'al-ras-leader',
    kind: 'delay',
    amount: 2,
    defeated: false,
    blocked: false,
  };
  const markup = renderToStaticMarkup(
    <BattleHUD battle={{ ...battle, phase: 'resolving', activeId: null, lastAction: action }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(markup).toContain('Sablier de stase');
  expect(markup).toContain('Homme d’Al Ras est retardé de 2 tours sur la timeline.');

  const focusMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...battle, phase: 'resolving', activeId: null, lastAction: { ...action, delayedFocus: true } }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(focusMarkup).toContain('Le Focus de Homme d’Al Ras est repoussé de 2 tours.');
});

function extractTimelineItems(markup: string) {
  return [...markup.matchAll(/<li class="([^"]*battle-turn[^"]*)" title="([^"]*)"([^>]*)>/g)].map(([, className, title, rest]) => ({
    className,
    title,
    current: rest.includes('aria-current="step"'),
  }));
}

it('shows the executing actor as the first active diamond in the timeline before and after impact', () => {
  const noop = () => {};
  const opening = createAmbushBattle();
  const confirmed = chooseBattleCommand(opening, 'item', 'al-ras-leader', { itemId: 'fire_vial' });

  // Brief pre-resolution state before advanceBattle: Mahdi remains active at slot 0 without a Focus badge.
  const pendingMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...confirmed, lastAction: null }} onChooseCommand={noop} onRetry={noop} onContinue={noop}
      onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  const pendingItems = extractTimelineItems(pendingMarkup);
  expect(pendingItems).toHaveLength(6);
  expect(pendingItems[0]).toMatchObject({ title: '1. Mahdi', current: true });
  expect(pendingItems[0].className).toContain('battle-turn--active');
  expect(pendingItems[0].className).not.toContain('battle-turn--focused');

  const resolved = advanceBattle(confirmed);
  const action = resolved.lastAction!;

  // Before impact: preparing carries the executing action while hudBattle has lastAction: null.
  const preparingMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...resolved, phase: 'resolving', activeId: null, lastAction: null }} preparing={action}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  const preparingItems = extractTimelineItems(preparingMarkup);
  expect(preparingItems).toHaveLength(6);
  expect(preparingItems[0]).toMatchObject({ title: '1. Mahdi', current: true });
  expect(preparingItems[0].className).toContain('battle-turn--player');
  expect(preparingItems[0].className).toContain('battle-turn--active');
  expect(preparingItems[1]).toMatchObject({ title: '2. Cassim', current: false });
  expect(preparingItems.filter((item) => item.className.includes('battle-turn--active'))).toHaveLength(1);

  // After impact: lastAction stays active until the beat completes.
  const postImpactMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...resolved, phase: 'resolving', activeId: null }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  const postImpactItems = extractTimelineItems(postImpactMarkup);
  expect(postImpactItems).toHaveLength(6);
  expect(postImpactItems[0]).toMatchObject({ title: '1. Mahdi', current: true });
  expect(postImpactItems[0].className).toContain('battle-turn--active');
  expect(postImpactItems[1]).toMatchObject({ title: '2. Cassim', current: false });
});

it('shows an executing enemy as the first active diamond in the timeline', () => {
  const noop = () => {};
  let battle = createAmbushBattle();
  battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
  battle = advanceBattle(chooseBattleCommand(battle, 'defend'));
  const enemyResolved = advanceBattle(battle);
  expect(enemyResolved.lastAction?.actorId).toBe('al-ras-leader');

  const markup = renderToStaticMarkup(
    <BattleHUD battle={{ ...enemyResolved, phase: 'resolving', activeId: null }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  const items = extractTimelineItems(markup);
  expect(items).toHaveLength(6);
  expect(items[0]).toMatchObject({ title: '1. Homme d’Al Ras', current: true });
  expect(items[0].className).toContain('battle-turn--enemy');
  expect(items[0].className).toContain('battle-turn--active');
});

it('shows the enemy target HP panel only during target selection and hides it during action execution', () => {
  const noop = () => {};
  const opening = createAmbushBattle();

  // Command / target selection phase: target HP panel is displayed.
  const commandMarkup = renderToStaticMarkup(
    <BattleHUD battle={opening} onChooseCommand={noop} onRetry={noop} onContinue={noop}
      onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(commandMarkup).toContain('class="battle-target"');
  expect(commandMarkup).toContain('aria-label="Choisir la cible"');

  // Player action executing (before and after impact): target HP panel is hidden.
  const afterPlayer = advanceBattle(chooseBattleCommand(opening, 'item', 'al-ras-leader', { itemId: 'fire_vial' }));
  const preparingMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...afterPlayer, phase: 'resolving', activeId: null, lastAction: null }}
      preparing={afterPlayer.lastAction} onChooseCommand={noop} onRetry={noop} onContinue={noop}
      onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(preparingMarkup).not.toContain('class="battle-target"');

  const postImpactMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...afterPlayer, phase: 'resolving', activeId: null }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(postImpactMarkup).not.toContain('class="battle-target"');

  // Enemy action executing: target HP panel is hidden.
  const afterCassim = advanceBattle(chooseBattleCommand(afterPlayer, 'defend'));
  const afterEnemy = advanceBattle(afterCassim);
  const enemyMarkup = renderToStaticMarkup(
    <BattleHUD battle={{ ...afterEnemy, phase: 'resolving', activeId: null }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(enemyMarkup).not.toContain('class="battle-target"');
});

it('renders minimalist exploration-style dialogue and hides combat UI during tutorial dialogue steps', () => {
  const noop = () => {};
  const battle = createAmbushBattle();
  const tutorial = createBattleTutorial(true);

  const markup = renderToStaticMarkup(
    <BattleHUD
      battle={battle}
      tutorial={tutorial}
      onChooseCommand={noop}
      onRetry={noop}
      onContinue={noop}
      onExitToTitle={noop}
      muted
      onToggleSound={noop}
    />,
  );

  // Minimalist dialogue is visible with Cassim's first tutorial line
  expect(markup).toContain('battle-tutorial-dialogue');
  expect(markup).toContain('Cassim');
  expect(markup).toContain('Surveille la frise en haut, Mahdi.');
  // Timeline stays visible and highlighted during step 1 dialogue
  expect(markup).toContain('class="battle-timeline"');
  expect(markup).toContain('data-tutorial-highlight="true"');
  // Combat commands, target panel, and party cards are hidden
  expect(markup).not.toContain('class="battle-commands"');
  expect(markup).not.toContain('class="battle-party"');
  expect(markup).not.toContain('class="battle-target"');

  // Step 3 dialogue hides even the timeline for a completely uncluttered screen
  const step3Markup = renderToStaticMarkup(
    <BattleHUD
      battle={battle}
      tutorial={{ step: 'step3_dialogue', lineIndex: 0 }}
      onChooseCommand={noop}
      onRetry={noop}
      onContinue={noop}
      onExitToTitle={noop}
      muted
      onToggleSound={noop}
    />,
  );
  expect(step3Markup).toContain('Essaye un remède.');
  expect(step3Markup).not.toContain('class="battle-timeline"');
});

it('locks all commands during step1_target and unlocks only the guided command on subsequent tutorial steps', () => {
  const noop = () => {};
  const battle = createAmbushBattle();

  const targetMarkup = renderToStaticMarkup(
    <BattleHUD
      battle={battle}
      tutorial={{ step: 'step1_target', lineIndex: 0 }}
      onChooseCommand={noop}
      onRetry={noop}
      onContinue={noop}
      onExitToTitle={noop}
      muted
      onToggleSound={noop}
    />,
  );
  expect(targetMarkup).toContain('Choisis ta cible via');
  expect(targetMarkup).toContain('class="battle-target" aria-label="Choisir la cible" data-tutorial-highlight="true"');
  expect(targetMarkup.match(/data-tutorial-locked="true"/g)).toHaveLength(4);

  const attackMarkup = renderToStaticMarkup(
    <BattleHUD
      battle={battle}
      tutorial={{ step: 'step1_attack', lineIndex: 0 }}
      onChooseCommand={noop}
      onRetry={noop}
      onContinue={noop}
      onExitToTitle={noop}
      muted
      onToggleSound={noop}
    />,
  );
  expect(attackMarkup).toContain('Attaque via');
  expect(attackMarkup).toContain('data-battle-command="attack" data-targeted="true" data-tutorial-highlight="true"');
  expect(attackMarkup.match(/data-tutorial-locked="true"/g)).toHaveLength(3);

  const abilityMarkup = renderToStaticMarkup(
    <BattleHUD
      battle={battle}
      tutorial={{ step: 'step2_ability', lineIndex: 0 }}
      onChooseCommand={noop}
      onRetry={noop}
      onContinue={noop}
      onExitToTitle={noop}
      muted
      onToggleSound={noop}
    />,
  );
  expect(abilityMarkup).toContain('Frappe du calame');
  expect(abilityMarkup).toContain('data-battle-command="ability" data-targeted="true" data-tutorial-highlight="true"');
  expect(abilityMarkup).toContain('<kbd>S</kbd>');
  expect(abilityMarkup.match(/data-tutorial-locked="true"/g)).toHaveLength(3);

  const remedyMarkup = renderToStaticMarkup(
    <BattleHUD
      battle={battle}
      tutorial={{ step: 'step3_remedy', lineIndex: 0 }}
      onChooseCommand={noop}
      onRetry={noop}
      onContinue={noop}
      onExitToTitle={noop}
      muted
      onToggleSound={noop}
    />,
  );
  expect(remedyMarkup).toContain('Remède faible');
  expect(remedyMarkup).toContain('data-battle-command="item" data-targeted="true" data-tutorial-highlight="true"');
  expect(remedyMarkup).toContain('<kbd>O</kbd>');
});
