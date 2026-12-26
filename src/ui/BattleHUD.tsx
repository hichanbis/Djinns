import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  CASSIM_ABILITY_LABEL,
  forecastBattleTimeline,
  getBattleCommands,
  getBattleTargets,
  previewBattleCommand,
  type AmbushBattleState,
  type AmbushCombatant,
  type BattleCommand,
  type BattleCommandId,
} from '../core/battle/ambush';
import { battleCommandBindings, useBattleControls } from '../platform/battleControls';
import { useInputMode } from '../platform/inputMode';
import type { BattleUiSound } from '../platform/audio';
import portraitSheet from '../../references/concept-art/storyboard-scene1.1-panel - Chapitre 1 Acte  2.jpeg';
import { BattleSeal, Crest, Sight } from './BattleOrnaments';
import './battleHUD.css';

interface BattleHUDProps {
  battle: AmbushBattleState;
  onChooseCommand: (commandId: BattleCommandId, targetId?: string) => void;
  onRetry: () => void;
  onContinue: () => void;
  onExitToTitle: () => void;
  muted: boolean;
  onToggleSound: () => void;
  onUiSound?: (cue: BattleUiSound) => void;
  onHighlightTarget?: (targetId: string | null) => void;
  preparing?: AmbushBattleState['lastAction'];
}

interface BattleMenu {
  actorId: string;
  commandId: 'ability' | 'item';
  stage: 'details' | 'targets';
}

const commandLabels: Record<BattleCommandId, string> = {
  attack: 'Attaque',
  defend: 'Garde',
  ability: 'Aptitudes',
  item: 'Objet',
};

const commandOrder: BattleCommandId[] = ['ability', 'defend', 'attack', 'item'];

function Portrait({ member }: { member: AmbushCombatant }) {
  return (
    <span
      aria-hidden="true"
      className={`battle-portrait battle-portrait--${member.id}`}
      style={{ backgroundImage: `url("${portraitSheet}")` }}
    />
  );
}

function Gauge({ label, value, max }: { label: 'PV' | 'AP'; value: number; max: number }) {
  return (
    <div className={`battle-gauge battle-gauge--${label}`}>
      <div className="battle-gauge-values"><span>{label}</span> <span>{value}/{max}</span></div>
      <span className="battle-gauge-track" aria-hidden="true">
        <span style={{ width: `${max > 0 ? Math.max(0, Math.min(100, 100 * value / max)) : 0}%` }} />
      </span>
    </div>
  );
}

function TargetPanel({ member, resolving, children }: {
  member: AmbushCombatant; resolving?: boolean; children?: ReactNode;
}) {
  return (
    <section className="battle-target" data-resolving={resolving || undefined}
      aria-label={resolving ? 'Adversaire' : 'Choisir la cible'}>
      <strong aria-live="polite">{member.name}</strong>
      <Gauge label="PV" value={member.hp} max={member.maxHp} />
      {children}
    </section>
  );
}

// The calame strike is the physical ability available in the Bala ambush.
function ActionSeal({ id }: { id: BattleCommandId }) {
  return <BattleSeal id={id === 'ability' ? 'attack' : id} />;
}

function memberStatus(member: AmbushCombatant, active: boolean) {
  if (member.hp <= 0) return 'K.O.';
  if (active) return 'Choix commande';
  if (member.brokenTurns > 0) return 'Rupture';
  if (member.isGuarding) return 'Garde';
  return member.isFocused ? 'Focus' : 'Prêt';
}

function actionSummary(battle: AmbushBattleState, preparing: AmbushBattleState['lastAction']) {
  const action = preparing ?? battle.lastAction;
  if (!action) return null;

  const actor = battle.combatants.find(({ id }) => id === action.actorId)?.name;
  const target = battle.combatants.find(({ id }) => id === action.targetId)?.name;
  const command = action.commandId === 'ability' ? CASSIM_ABILITY_LABEL
    : action.commandId === 'item' ? 'Remède' : commandLabels[action.commandId];

  const title = { sequence: action.sequence, command };
  if (preparing) return { ...title, detail: actor };
  if (action.kind === 'guard') return { ...title, detail: `${actor} se met en garde.` };
  if (action.kind === 'miss') return { ...title, detail: `${target} esquive l’attaque de ${actor}.` };
  if (action.kind === 'heal') return { ...title, detail: `${target} récupère ${action.amount} PV.` };
  const detail = `${target}${action.blocked ? ' bloque le coup et perd' : ' perd'} ${action.amount} PV.${action.defeated ? ' K.O.' : ''}`;
  return { ...title, detail };
}

function Cost({ command }: { command: BattleCommand }) {
  return (
    <span className="battle-cost">
      <span aria-label={`Délai de ${command.delay} tours`}><i aria-hidden="true" /> +{command.delay}</span>
      {command.apCost > 0 && <b>{command.apCost} AP</b>}
    </span>
  );
}

function InputHint({ pad, touch, back = false }: { pad: boolean; touch: boolean; back?: boolean }) {
  if (!pad && touch) return null;
  return <kbd className={pad ? 'battle-pad' : undefined}>{pad ? (back ? '○' : '✕') : (back ? 'Échap' : 'E')}</kbd>;
}

export function BattleHUD({
  battle, onChooseCommand, onRetry, onContinue, onExitToTitle, muted, onToggleSound, onUiSound, onHighlightTarget, preparing = null,
}: BattleHUDProps) {
  const [menu, setMenu] = useState<BattleMenu | null>(null);
  const [focusedCommand, setFocusedCommand] = useState<{ actorId: string; commandId: BattleCommandId } | null>(null);
  const [attackTargetId, setAttackTargetId] = useState<string | null>(null);
  const [menuTargetId, setMenuTargetId] = useState<string | null>(null);
  const controlsRef = useRef<HTMLElement | null>(null);
  const isTouch = useInputMode() === 'touch';

  const actor = battle.combatants.find(({ id }) => id === battle.activeId);
  const activeMenu = menu?.actorId === actor?.id ? menu : null;
  const activeFocus = focusedCommand?.actorId === actor?.id ? focusedCommand : null;
  const commands = getBattleCommands(battle);
  const selectedCommand = commands.find(({ id }) => id === activeMenu?.commandId);
  const targeting = activeMenu?.stage === 'targets';
  // Only preview delayed turn order after the player selects an aptitude/command and enters target selection.
  const previewCommand = targeting ? selectedCommand : undefined;
  const isPreviewing = Boolean(previewCommand?.enabled && previewCommand.delay > 0);
  const timeline = actor && previewCommand && isPreviewing
    ? [actor, ...previewBattleCommand(battle, previewCommand.id)]
    : forecastBattleTimeline(battle);
  const plannedIndex = isPreviewing
    ? timeline.findIndex((member) => member.id === actor?.id && member.pendingAction?.commandId === previewCommand?.id)
    : -1;
  const activeIndex = timeline.findIndex(({ id }) => id === actor?.id);
  const turnOccurrences = new Map<string, number>();
  const party = battle.combatants.filter(({ team }) => team === 'player');
  const targets = targeting && selectedCommand
    ? getBattleTargets(battle, selectedCommand.id) : [];
  const attackTargets = getBattleTargets(battle, 'attack');
  const attackTarget = attackTargets.find(({ id }) => id === attackTargetId) ?? attackTargets[0];
  const highlightedTarget = targets.find(({ id }) => id === menuTargetId) ?? targets[0] ?? attackTarget;
  const highlightedTargetId = highlightedTarget?.id ?? null;
  const choices = targeting ? targets : attackTargets;
  const summary = !actor ? actionSummary(battle, preparing) : null;
  const action = preparing ?? battle.lastAction;
  const acting = summary && action?.actorId;
  const actionEnemy = action && !actor && battle.combatants.find(unit =>
    unit.team === 'enemy' && (unit.id === action.targetId || unit.id === action.actorId));
  const preferred = activeFocus?.commandId ?? 'attack';
  const finished = battle.phase === 'victory' || battle.phase === 'defeat';
  const menuKey = `${battle.phase}:${actor?.id ?? ''}:${activeMenu?.commandId ?? ''}:${activeMenu?.stage ?? ''}`;

  useEffect(() => {
    onHighlightTarget?.(highlightedTargetId);
  }, [highlightedTargetId, onHighlightTarget]);

  useEffect(() => () => onHighlightTarget?.(null), [onHighlightTarget]);

  const useGamepadLegend = useBattleControls(controlsRef, menuKey, cycleTarget);

  function cycleTarget(direction: -1 | 1) {
    if (choices.length < 2) return;
    const setTarget = targeting ? setMenuTargetId : setAttackTargetId;
    setTarget((current) => {
      const currentIndex = Math.max(0, choices.findIndex(({ id }) => id === current));
      return choices[(currentIndex + direction + choices.length) % choices.length].id;
    });
  }

  function chooseMenu(commandId: BattleCommandId) {
    if (!actor) return;
    if (commandId === 'attack') {
      if (attackTarget) commit(commandId, attackTarget.id);
      return;
    }
    if (commandId === 'defend') {
      commit(commandId);
      return;
    }
    setMenuTargetId(null);
    onUiSound?.('confirm');
    setMenu({ actorId: actor.id, commandId, stage: 'details' });
  }

  function commit(commandId: BattleCommandId, target?: string) {
    onUiSound?.('confirm');
    setMenu(null);
    setFocusedCommand(null);
    setMenuTargetId(null);
    onChooseCommand(commandId, target);
  }

  function goBack() {
    onUiSound?.('cancel');
    if (activeMenu?.stage === 'targets') {
      setMenu({ ...activeMenu, stage: 'details' });
    } else {
      setMenu(null);
      setFocusedCommand(activeMenu ? { actorId: activeMenu.actorId, commandId: activeMenu.commandId } : null);
    }
    setMenuTargetId(null);
  }

  function openTargets() {
    if (!activeMenu || !selectedCommand?.enabled) return;
    onUiSound?.('confirm');
    setMenuTargetId(selectedCommand.id === 'ability' ? attackTarget?.id ?? null : null);
    setMenu({ ...activeMenu, stage: 'targets' });
  }

  const steps = choices.length > 1 && ([-1, 1] as const).map(direction => (
    <button key={direction} type="button" className="battle-target-step"
      aria-label={direction === -1 ? 'Cible précédente' : 'Cible suivante'}
      aria-keyshortcuts={direction === -1 ? 'ArrowLeft' : 'ArrowRight'}
      onClick={() => cycleTarget(direction)}>{direction === -1 ? '‹' : '›'}</button>
  ));
  const back = (
    <button type="button" className="battle-back" data-battle-back onClick={goBack} aria-keyshortcuts="Escape">
      <InputHint pad={useGamepadLegend} touch={isTouch} back /> Retour
    </button>
  );
  const validate = <><InputHint pad={useGamepadLegend} touch={isTouch} /> Valider</>;

  return (
    <div className="battle-hud">
      {!finished && (
        <>
          <section className="battle-timeline" aria-label={isPreviewing ? 'Ordre d’action simulé' : 'Ordre d’action'}>
            <ol className="battle-timeline-order">
              {timeline.map((member, index) => {
                const occurrence = (turnOccurrences.get(member.id) ?? 0) + 1;
                turnOccurrences.set(member.id, occurrence);
                const active = index === activeIndex;
                const planned = index === plannedIndex;
                const focused = member.isFocused && !planned;
                return (
                  <li key={`${member.id}-${occurrence}`}
                    className={`battle-turn battle-turn--${member.team}${active ? ' battle-turn--active' : ''}${planned ? ' battle-turn--planned' : ''}${focused ? ' battle-turn--focused' : ''}`}
                    title={`${index + 1}. ${member.name}${focused ? ' · Focus' : ''}`}
                    aria-current={active ? 'step' : undefined}
                  >
                    <span className="battle-turn-frame"><Portrait member={member} /></span>
                    <span className="battle-sr-only">{member.name}</span>
                    {planned && <span className="battle-turn-note">+{previewCommand?.delay}</span>}
                    {focused && <span className="battle-turn-note">Focus</span>}
                  </li>
                );
              })}
            </ol>
          </section>
          {actionEnemy && <TargetPanel member={actionEnemy} resolving />}
        </>
      )}

      <div className="battle-toolbar">
        <button type="button" className="battle-toolbar-button opening-sound" onClick={onToggleSound} aria-label="Couper le son" aria-pressed={muted}>
          <span className="opening-sound-icon" aria-hidden="true" />
        </button>
        <button type="button" className="battle-toolbar-button" onClick={onExitToTitle}>Menu</button>
      </div>

      <div className="battle-action-slot" role="status" aria-atomic="true">
        {summary && action && !finished && (
          <div className="battle-action" key={summary.sequence}
            data-element={action.kind === 'damage' || action.kind === 'miss' ? action.element : undefined}>
            <strong><ActionSeal id={action.commandId} />{summary.command}</strong>
            {!preparing && <span>{summary.detail}</span>}
          </div>
        )}
      </div>

      {!finished && (
        <>
          <section className="battle-controls" ref={controlsRef} aria-label="Commandes de combat"
            data-targeting={targeting || undefined}>
            {actor && !activeMenu && (
              <div className="battle-commands">
                {commandOrder.map((id) => {
                  const command = commands.find((entry) => entry.id === id);
                  const binding = battleCommandBindings[preferred === id ? 'attack' : id];
                  const available = command?.enabled ?? false;
                  return (
                    <button key={id} type="button" className={`battle-command battle-command--${id}`} data-battle-option
                      data-battle-command={id} data-targeted={preferred === id || undefined} data-unavailable={!available || undefined} aria-keyshortcuts={id === 'attack' && preferred !== id ? undefined : binding.key}
                      onPointerMove={event => {
                        if (event.pointerType === 'mouse' && document.activeElement !== event.currentTarget) event.currentTarget.focus();
                      }}
                      onFocus={() => setFocusedCommand({ actorId: actor.id, commandId: id })}
                      onClick={() => chooseMenu(id)}>
                      <span className="battle-command-paper">{commandLabels[id]}</span>
                      <span className="battle-command-emblem" aria-hidden="true">
                        <BattleSeal id={id} />
                      </span>
                      {(useGamepadLegend || !isTouch) && (
                        <span className="battle-command-shortcuts" aria-hidden="true">
                          {(id !== 'attack' || preferred === id) && (useGamepadLegend ? <span>{binding.gamepadLabel}</span> : <kbd>{binding.key}</kbd>)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {actor && activeMenu && !targeting && (
              <div className="battle-submenu" key={activeMenu.commandId}>
                <Crest />
                <h2>{commandLabels[activeMenu.commandId]}</h2>
                <div className="battle-subtitle">{actor.name} — AP {actor.mp}/{actor.maxMp}</div>
                {selectedCommand ? (
                  <>
                    <div className="battle-options">
                      <button type="button" className="battle-option" data-battle-option aria-keyshortcuts="E"
                        disabled={!selectedCommand.enabled} aria-describedby="battle-description"
                        onClick={openTargets}>
                        <ActionSeal id={selectedCommand.id} />
                        <strong>{selectedCommand.label}{selectedCommand.id === 'item' && ` ×${battle.items}`}</strong>
                        <Cost command={selectedCommand} />
                      </button>
                    </div>
                    <p id="battle-description">
                      <b>{selectedCommand.label}</b> — {selectedCommand.description}
                      {selectedCommand.id === 'item' && battle.items > 0 && !selectedCommand.enabled && ' L’équipe a tous ses PV.'}
                      {selectedCommand.id === 'ability' && !selectedCommand.enabled && ' AP insuffisants.'}
                    </p>
                  </>
                ) : <p>{actor.name} ne dispose d’aucune aptitude dans ce combat.</p>}
                <footer>{selectedCommand?.enabled && <button type="button" onClick={openTargets}>{validate}</button>}{back}</footer>
              </div>
            )}
            {actor && (!activeMenu || targeting) && highlightedTarget && (
              <>
                <Sight />
                {targeting && selectedCommand && (
                  <div className="battle-chosen">
                    <ActionSeal id={selectedCommand.id} />
                    <strong>{selectedCommand.label}</strong><Cost command={selectedCommand} />
                  </div>
                )}
                <TargetPanel member={highlightedTarget}>
                  {steps}
                  {targeting && selectedCommand && (
                    <footer>
                      <button type="button" data-battle-option data-targeted aria-keyshortcuts="E"
                        onClick={() => commit(selectedCommand.id, highlightedTarget.id)}>{validate}</button>
                      {back}
                    </footer>
                  )}
                </TargetPanel>
              </>
            )}
          </section>

          <ul className="battle-party" aria-label="Équipe">
            {party.map((member) => (
              <li className="battle-party-member" key={member.id} data-active={member.id === (actor?.id ?? acting) || undefined}
                data-targeted={member.id === highlightedTargetId || undefined} data-fallen={member.hp <= 0 || undefined}>
                <div className="battle-party-data">
                  <Portrait member={member} />
                  <div className="battle-party-stats">
                    <strong>{member.name}</strong>
                    <Gauge label="PV" value={member.hp} max={member.maxHp} />
                    <Gauge label="AP" value={member.mp} max={member.maxMp} />
                  </div>
                </div>
                <span className="battle-party-status">{member.id === acting && summary ? summary.command
                  : member.id === actor?.id && activeMenu ? commandLabels[activeMenu.commandId]
                  : memberStatus(member, member.id === actor?.id)}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {finished && (
        <div className="battle-result-overlay">
          <section className="battle-result" ref={controlsRef} aria-labelledby="battle-result-heading">
            <h2 id="battle-result-heading">{battle.phase === 'victory' ? 'Victoire' : 'Défaite'}</h2>
            <div className="battle-result-actions">
              <button type="button" className="btn-hud btn-hud-accent" data-battle-option
                onClick={battle.phase === 'victory' ? onContinue : onRetry}>
                <InputHint pad={useGamepadLegend} touch={isTouch} /> {battle.phase === 'victory' ? 'Continuer' : 'Réessayer'}
              </button>
              {battle.phase === 'defeat' && (
                <button type="button" className="btn-hud" data-battle-option onClick={onExitToTitle}>Menu principal</button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
