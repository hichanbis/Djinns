import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { createAmbushBattle, type BattleActionEvent } from '../core/battle/ambush';
import { BattleHUD } from './BattleHUD';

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
