import { useEffect, useRef, useState, type FocusEvent } from 'react';
import {
  getBattleCommands,
  getBattleTargets,
  getBattleTimeline,
  previewBattleCommand,
  type AmbushBattleState,
  type AmbushCombatant,
  type BattleCommand,
  type BattleCommandId,
} from '../core/battle/ambush';
import portraitSheet from '../../references/concept-art/Cassim et Mahdi contre les hommes d\'Al Ras.jpeg';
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
  commandId: BattleCommandId;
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
  const command = action.commandId === 'ability' ? 'Frappe puissante'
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
  const [preview, setPreview] = useState<Pick<BattleMenu, 'actorId' | 'commandId'> | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const controlsRef = useRef<HTMLElement | null>(null);
  const previousPadButtons = useRef(0);

  const actor = battle.combatants.find(({ id }) => id === battle.activeId);
  const activeMenu = menu?.actorId === actor?.id ? menu : null;
  const activePreview = preview?.actorId === actor?.id ? preview : null;
  const commands = getBattleCommands(battle);
  const selectedCommand = commands.find(({ id }) => id === activeMenu?.commandId);
  const previewCommand = selectedCommand ?? commands.find(({ id }) => id === activePreview?.commandId);
  const isPreviewing = Boolean(previewCommand?.enabled && previewCommand.delay !== 0);
  const timeline = previewCommand?.enabled
    ? previewBattleCommand(battle, previewCommand.id)
    : getBattleTimeline(battle);
  const party = battle.combatants.filter(({ team }) => team === 'player');
  const enemies = battle.combatants.filter(({ team }) => team === 'enemy');
  const targets = activeMenu?.stage === 'targets' && selectedCommand
    ? getBattleTargets(battle, selectedCommand.id) : [];
  const highlightedTargetId = targets.find(({ id }) => id === targetId)?.id ?? targets[0]?.id ?? null;
  const summary = actionSummary(battle, preparing);
  const finished = battle.phase === 'victory' || battle.phase === 'defeat';
  const menuKey = `${battle.phase}:${actor?.id ?? ''}:${activeMenu?.commandId ?? ''}:${activeMenu?.stage ?? ''}`;

  useEffect(() => {
    onHighlightTarget?.(highlightedTargetId);
  }, [highlightedTargetId, onHighlightTarget]);

  useEffect(() => () => onHighlightTarget?.(null), [onHighlightTarget]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    const getOptions = () => [...controls.querySelectorAll<HTMLButtonElement>('[data-battle-option]:not(:disabled)')];
    const getBack = () => controls.querySelector<HTMLButtonElement>('[data-battle-back]');
    const activeElement = document.activeElement;
    if (!activeElement || activeElement === document.body || !activeElement.isConnected) {
      (getOptions()[0] ?? getBack())?.focus({ preventScroll: true });
    }

    function moveFocus(direction: number) {
      const options = getOptions();
      const currentIndex = options.findIndex((option) => option === document.activeElement);
      if (options.length === 0) return;
      options[(currentIndex < 0 ? 0 : (currentIndex + direction + options.length) % options.length)]?.focus();
    }

    function keyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      const focus = document.activeElement;
      if (focus !== document.body && !controls?.contains(focus)) return;
      if (event.key === 'Escape' && !event.repeat && getBack()) {
        getBack()?.click();
        event.preventDefault();
      } else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
        moveFocus(event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1);
        event.preventDefault();
      }
    }

    function readGamepad() {
      const pad = navigator.getGamepads().find((device) => device?.mapping === 'standard');
      if (!pad) {
        previousPadButtons.current = 0;
      } else {
        const down = pad.buttons[13]?.pressed || pad.buttons[15]?.pressed || pad.axes[0] > 0.6 || pad.axes[1] > 0.6;
        const up = pad.buttons[12]?.pressed || pad.buttons[14]?.pressed || pad.axes[0] < -0.6 || pad.axes[1] < -0.6;
        const pressed = (down ? 1 : 0) | (up ? 2 : 0)
          | (pad.buttons[0]?.pressed ? 4 : 0) | (pad.buttons[1]?.pressed ? 8 : 0);
        const justPressed = pressed & ~previousPadButtons.current;
        previousPadButtons.current = pressed;
        if (document.hasFocus()) {
          if (justPressed & 8) getBack()?.click();
          else if (justPressed & 4) {
            const options = getOptions();
            (options.find((option) => option === document.activeElement) ?? options[0])?.click();
          } else if (justPressed & 1) moveFocus(1);
          else if (justPressed & 2) moveFocus(-1);
        }
      }
      frame = requestAnimationFrame(readGamepad);
    }

    let frame = typeof navigator.getGamepads === 'function' ? requestAnimationFrame(readGamepad) : 0;
    window.addEventListener('keydown', keyDown);
    return () => {
      window.removeEventListener('keydown', keyDown);
      cancelAnimationFrame(frame);
    };
  }, [menuKey]);

  function chooseMenu(command: BattleCommand) {
    if (!actor) return;
    if (command.id === 'defend') {
      commit(command.id);
      return;
    }
    setTargetId(null);
    setMenu({ actorId: actor.id, commandId: command.id, stage: command.id === 'attack' ? 'targets' : 'details' });
  }

  function commit(commandId: BattleCommandId, target?: string) {
    setMenu(null);
    setPreview(null);
    setTargetId(null);
    onChooseCommand(commandId, target);
  }

  function goBack() {
    if (activeMenu?.stage === 'targets' && activeMenu.commandId !== 'attack') {
      setMenu({ ...activeMenu, stage: 'details' });
    } else {
      setMenu(null);
      setPreview(null);
    }
    setTargetId(null);
  }

  function handleCommandBlur(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget)) setPreview(null);
  }

  return (
    <div className="battle-hud">
      {!finished && (
        <div className="battle-top">
          <section className="battle-timeline" aria-label={isPreviewing ? 'Ordre d’action simulé' : 'Ordre d’action'}>
            <header><span>Ordre d’action</span>{isPreviewing && <span className="battle-preview-label">Aperçu</span>}</header>
            <ol className="battle-timeline-order">
              {timeline.map((member, index) => (
                <li key={member.id}
                  className={`battle-turn battle-turn--${member.team}${member.id === actor?.id ? ' battle-turn--active' : ''}`}
                  title={`${index + 1}. ${member.name}${member.isFocused ? ' · Focus' : ''}`}
                  aria-current={member.id === actor?.id ? 'step' : undefined}
                >
                  <span className="battle-turn-frame"><Portrait member={member} /></span>
                  <span className="battle-sr-only">{member.name}{member.isFocused ? ', Focus' : ''}</span>
                </li>
              ))}
            </ol>
          </section>

          <ul className="battle-enemies" aria-label="Adversaires">
            {enemies.map((member) => (
              <li key={member.id} className={member.id === highlightedTargetId ? 'battle-enemy--targeted' : ''}
                data-fallen={member.hp <= 0 || undefined}>
                <span className="battle-enemy-mark" aria-hidden="true" />
                <div>
                  <span>{member.name}</span>
                  {member.hp > 0 ? <Gauge label="PV" value={member.hp} max={member.maxHp} /> : <small>K.O.</small>}
                </div>
              </li>
            ))}
          </ul>
        </div>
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
        <div className="battle-bottom">
          <section className="battle-controls" ref={controlsRef} aria-label="Commandes de combat"
            data-targeting={targets.length > 0 || undefined} onBlur={handleCommandBlur}>
            {actor && !activeMenu && (
              <>
                {!battle.lastAction && <p className="battle-tip">La frise indique l’ordre des prochains tours.</p>}
                <div className="battle-commands" onPointerLeave={() => setPreview(null)}>
                  {commandOrder.map((id) => commands.find((command) => command.id === id)).map((command) => command && (
                    <button key={command.id} type="button" className="battle-command" data-battle-option title={command.description}
                      onPointerEnter={() => setPreview({ actorId: actor.id, commandId: command.id })}
                      onFocus={() => setPreview({ actorId: actor.id, commandId: command.id })}
                      onClick={() => chooseMenu(command)}>
                      <span className={`battle-command-emblem battle-command-emblem--${command.id}`} aria-hidden="true"><i /></span>
                      <span className="battle-command-paper">{commandLabels[command.id]}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {actor && activeMenu && selectedCommand && (
              <div className="battle-submenu" key={`${actor.id}-${activeMenu.stage}`}>
                <header className="battle-submenu-heading">
                  <h2>{activeMenu.stage === 'targets' ? 'Choisir une cible' : commandLabels[selectedCommand.id]}</h2>
                  <button type="button" className="battle-back" data-battle-back onClick={goBack} aria-keyshortcuts="Escape">Retour</button>
                </header>
                {activeMenu.stage === 'details' ? (
                  <button type="button" className="battle-option" data-battle-option disabled={!selectedCommand.enabled}
                    onClick={() => setMenu({ ...activeMenu, stage: 'targets' })}>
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
                          onPointerEnter={() => setTargetId(target.id)} onFocus={() => setTargetId(target.id)}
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
        </div>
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
