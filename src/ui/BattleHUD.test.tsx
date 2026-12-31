import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { createAmbushBattle, type BattleActionEvent } from '../core/battle/ambush';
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
    amount: 24,
    defeated: false,
    blocked: false,
  };
  const markup = renderToStaticMarkup(
    <BattleHUD battle={{ ...battle, phase: 'resolving', activeId: null, lastAction: action }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(markup).toContain('data-element="fire"');
  expect(markup).toContain('Objet amplifié');
  expect(markup).toContain('Fiole de Feu (+20 %) : Sbire d’Al Ras perd 24 PV.');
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
    amount: 1,
    defeated: false,
    blocked: false,
  };
  const markup = renderToStaticMarkup(
    <BattleHUD battle={{ ...battle, phase: 'resolving', activeId: null, lastAction: action }}
      onChooseCommand={noop} onRetry={noop} onContinue={noop} onExitToTitle={noop} muted onToggleSound={noop} />,
  );
  expect(markup).toContain('Sablier de stase');
  expect(markup).toContain('Homme d’Al Ras est retardé d’un tour sur la timeline.');
});
