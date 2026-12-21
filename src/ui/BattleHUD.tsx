import { useEffect, useRef, useState, type CSSProperties, type FocusEvent } from 'react';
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
import portraitSheet from '../../references/concept-art/storyboard-scene1.1-panel - Chapitre 1 Acte  2.jpeg';
import './battleHUD.css';

interface BattleHUDProps {
  battle: AmbushBattleState;
  onChooseCommand: (commandId: BattleCommandId, targetId?: string) => void;
  onRetry: () => void;
  onContinue: () => void;
  onExitToTitle: () => void;
  muted: boolean;
  onToggleSound: () => void;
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

const commandOrder: BattleCommandId[] = ['attack', 'defend', 'ability', 'item'];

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

function memberStatus(member: AmbushCombatant, active: boolean) {
  if (member.hp <= 0) return 'K.O.';
  if (active) return 'Choix de commande';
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

function CommandCost({ command }: { command: BattleCommand }) {
  return (
    <span className="battle-command-cost">
      {command.delay > 0 ? `Délai +${command.delay}` : 'Délai 0'}
      {command.apCost > 0 ? ` · ${command.apCost} AP` : ''}
    </span>
  );
}

export function BattleHUD({
  battle, onChooseCommand, onRetry, onContinue, onExitToTitle, muted, onToggleSound, onHighlightTarget, preparing = null,
}: BattleHUDProps) {
  const [menu, setMenu] = useState<BattleMenu | null>(null);
  const [preview, setPreview] = useState<{ actorId: string; commandId: BattleCommandId } | null>(null);
  const [attackTargetId, setAttackTargetId] = useState<string | null>(null);
  const [menuTargetId, setMenuTargetId] = useState<string | null>(null);
  const controlsRef = useRef<HTMLElement | null>(null);

  const actor = battle.combatants.find(({ id }) => id === battle.activeId);
  const activeMenu = menu?.actorId === actor?.id ? menu : null;
  const activePreview = preview?.actorId === actor?.id ? preview : null;
  const commands = getBattleCommands(battle);
  const selectedCommand = commands.find(({ id }) => id === activeMenu?.commandId);
  const previewCommand = selectedCommand ?? commands.find(({ id }) => id === activePreview?.commandId);
  const isPreviewing = Boolean(previewCommand?.enabled && previewCommand.delay > 0);
  const timeline = previewCommand && isPreviewing
    ? previewBattleCommand(battle, previewCommand.id)
    : forecastBattleTimeline(battle);
  const plannedIndex = isPreviewing
    ? timeline.findIndex((member) => member.id === actor?.id && member.pendingAction?.commandId === previewCommand?.id)
    : -1;
  const activeIndex = isPreviewing ? -1 : timeline.findIndex(({ id }) => id === actor?.id);
  const turnOccurrences = new Map<string, number>();
  const party = battle.combatants.filter(({ team }) => team === 'player');
  const targets = activeMenu?.stage === 'targets' && selectedCommand
    ? getBattleTargets(battle, selectedCommand.id) : [];
  const attackTargets = getBattleTargets(battle, 'attack');
  const attackTarget = attackTargets.find(({ id }) => id === attackTargetId) ?? attackTargets[0];
  const highlightedTarget = targets.find(({ id }) => id === menuTargetId) ?? targets[0] ?? attackTarget;
  const highlightedTargetId = highlightedTarget?.id ?? null;
  const inspectedEnemy = highlightedTarget?.team === 'enemy' ? highlightedTarget : null;
  const canCycleTargets = !activeMenu && attackTargets.length > 1;
  const summary = actionSummary(battle, preparing);
  const finished = battle.phase === 'victory' || battle.phase === 'defeat';
  const menuKey = `${battle.phase}:${actor?.id ?? ''}:${activeMenu?.commandId ?? ''}:${activeMenu?.stage ?? ''}`;

  useEffect(() => {
    onHighlightTarget?.(highlightedTargetId);
  }, [highlightedTargetId, onHighlightTarget]);

  useEffect(() => () => onHighlightTarget?.(null), [onHighlightTarget]);

  const useGamepadLegend = useBattleControls(controlsRef, menuKey, cycleTarget);

  function cycleTarget(direction: -1 | 1) {
    if (!canCycleTargets) return;
    setAttackTargetId((current) => {
      const currentIndex = Math.max(0, attackTargets.findIndex(({ id }) => id === current));
      return attackTargets[(currentIndex + direction + attackTargets.length) % attackTargets.length].id;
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
    setMenu({ actorId: actor.id, commandId, stage: 'details' });
  }

  function commit(commandId: BattleCommandId, target?: string) {
    setMenu(null);
    setPreview(null);
    setMenuTargetId(null);
    onChooseCommand(commandId, target);
  }

  function goBack() {
    if (activeMenu?.stage === 'targets') {
      setMenu({ ...activeMenu, stage: 'details' });
    } else {
      setMenu(null);
      setPreview(null);
    }
    setMenuTargetId(null);
  }

  function handleCommandBlur(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setPreview(null);
  }

  return (
    <div className="battle-hud">
      {!finished && (
        <>
          <section className="battle-timeline" aria-label={isPreviewing ? 'Ordre d’action simulé' : 'Ordre d’action'}>
            <ol className="battle-timeline-order" style={{ '--turn-count': timeline.length } as CSSProperties}>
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
            {actor && !battle.lastAction && !activeMenu && !isPreviewing && (
              <p className="battle-timeline-guide">La frise indique les prochains tours. Une attaque simple frappe sans délai.</p>
            )}
            {previewCommand && plannedIndex >= 0 && (
              <span className="battle-preview-label" role="status">
                Focus · {previewCommand.label} après {previewCommand.delay} {previewCommand.delay === 1 ? 'tour' : 'tours'}
              </span>
            )}
          </section>

          {inspectedEnemy && (
            <section className="battle-enemy" aria-label="Cible actuelle">
              {canCycleTargets && (
                <button type="button" className="battle-target-step battle-target-step--previous"
                  aria-label="Cible précédente" aria-keyshortcuts="ArrowLeft" onClick={() => cycleTarget(-1)}>‹</button>
              )}
              <span className="battle-enemy-mark" aria-hidden="true" />
              <div className="battle-enemy-stats">
                <strong aria-live="polite">{inspectedEnemy.name}</strong>
                <Gauge label="PV" value={inspectedEnemy.hp} max={inspectedEnemy.maxHp} />
              </div>
              {canCycleTargets && (
                <button type="button" className="battle-target-step battle-target-step--next"
                  aria-label="Cible suivante" aria-keyshortcuts="ArrowRight" onClick={() => cycleTarget(1)}>›</button>
              )}
            </section>
          )}
        </>
      )}

      <div className="battle-toolbar">
        <button type="button" className="battle-toolbar-button opening-sound" onClick={onToggleSound} aria-label="Couper le son" aria-pressed={muted}>
          <span className="opening-sound-icon" aria-hidden="true" />
        </button>
        <button type="button" className="battle-toolbar-button" onClick={onExitToTitle}>Menu</button>
      </div>

      <div className="battle-action-slot" role="status" aria-atomic="true">
        {summary && !finished && (
          <div className="battle-action" key={summary.sequence}>
            <strong>{summary.command}</strong><span>{summary.detail}</span>
          </div>
        )}
      </div>

      {!finished && (
        <>
          <section className="battle-controls" ref={controlsRef} aria-label="Commandes de combat"
            data-commanding={Boolean(actor && !activeMenu) || undefined} onBlur={handleCommandBlur}>
            {actor && !activeMenu && (
              <div className="battle-commands" onPointerLeave={() => setPreview(null)}>
                {commandOrder.map((id) => {
                  const command = commands.find((entry) => entry.id === id);
                  const binding = battleCommandBindings[id];
                  const available = command?.enabled ?? false;
                  return (
                    <button key={id} type="button" className={`battle-command battle-command--${id}`} data-battle-option
                      data-battle-command={id} data-unavailable={!available || undefined} aria-keyshortcuts={binding.key}
                      onPointerEnter={() => setPreview({ actorId: actor.id, commandId: id })}
                      onFocus={() => setPreview({ actorId: actor.id, commandId: id })}
                      onClick={() => chooseMenu(id)}>
                      <span className="battle-command-paper">{commandLabels[id]}</span>
                      <span className={`battle-command-emblem battle-command-emblem--${id}`} aria-hidden="true">
                        <i />
                      </span>
                      <span className="battle-command-shortcuts" aria-hidden="true">
                        {useGamepadLegend ? <span>{binding.gamepadLabel}</span> : <kbd>{binding.key}</kbd>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {actor && activeMenu && (
              <div className="battle-submenu" key={`${actor.id}-${activeMenu.stage}`}>
                <header className="battle-submenu-heading">
                  <h2>{activeMenu.stage === 'targets' ? 'Choisir une cible' : commandLabels[activeMenu.commandId]}</h2>
                  <button type="button" className="battle-back" data-battle-back onClick={goBack} aria-keyshortcuts="Escape">
                    Retour {useGamepadLegend ? <span className="battle-back-pad" aria-hidden="true">○</span> : <kbd aria-hidden="true">Échap</kbd>}
                  </button>
                </header>
                {!selectedCommand ? (
                  <p className="battle-command-information">{actor.name} ne dispose d’aucune aptitude dans ce combat.</p>
                ) : activeMenu.stage === 'details' ? (
                  <button type="button" className="battle-option" data-battle-option disabled={!selectedCommand.enabled}
                    onClick={() => {
                      setMenuTargetId(selectedCommand.id === 'ability' ? attackTarget?.id ?? null : null);
                      setMenu({ ...activeMenu, stage: 'targets' });
                    }}>
                    <span>
                      <strong>{selectedCommand.label}</strong><small>{selectedCommand.description}</small>
                      {selectedCommand.id === 'item' && battle.items > 0 && !selectedCommand.enabled && <small>L’équipe a tous ses PV.</small>}
                      {selectedCommand.id === 'ability' && !selectedCommand.enabled && <small>AP insuffisants.</small>}
                    </span>
                    <span className="battle-option-end">
                      {selectedCommand.id === 'item' && <strong>×{battle.items}</strong>}
                      <CommandCost command={selectedCommand} />
                    </span>
                  </button>
                ) : (
                  <>
                    <div className="battle-target-action"><span>{selectedCommand.label}</span><CommandCost command={selectedCommand} /></div>
                    <div className="battle-targets">
                      {targets.map((target) => (
                        <button key={target.id} type="button" className="battle-option" data-battle-option
                          data-targeted={highlightedTargetId === target.id || undefined}
                          onPointerEnter={() => setMenuTargetId(target.id)} onFocus={() => setMenuTargetId(target.id)}
                          onClick={() => commit(selectedCommand.id, target.id)}>
                          <span className="battle-target-name"><Portrait member={target} /><strong>{target.name}</strong></span>
                          <span className="battle-target-hp">{target.hp}/{target.maxHp} PV</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          <ul className="battle-party" aria-label="Équipe">
            {party.map((member) => (
              <li className="battle-party-member" key={member.id} data-active={member.id === actor?.id || undefined}
                data-targeted={member.id === highlightedTargetId || undefined} data-fallen={member.hp <= 0 || undefined}>
                <div className="battle-party-data">
                  <Portrait member={member} />
                  <div className="battle-party-stats">
                    <strong>{member.name}</strong>
                    <Gauge label="PV" value={member.hp} max={member.maxHp} />
                    <Gauge label="AP" value={member.mp} max={member.maxMp} />
                  </div>
                </div>
                <span className="battle-party-status">{memberStatus(member, member.id === actor?.id)}</span>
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
                {battle.phase === 'victory' ? 'Continuer' : 'Réessayer'}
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
