import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  CASSIM_ABILITY_LABEL,
  forecastBattleTimeline,
  getBattleAbilities,
  getBattleCommands,
  getBattleItems,
  getBattleTargets,
  previewBattleCommand,
  type AmbushBattleState,
  type AmbushCombatant,
  type BattleAbilityOption,
  type BattleCommandId,
  type BattleCommandSelection,
  type BattleItemOption,
} from '../core/battle/ambush';
import {
  getBattleTutorialGuide,
  getBattleTutorialLine,
  shouldHighlightTutorialTimeline,
  type BattleTutorialGuide,
  type BattleTutorialState,
  type TutorialDialogueLine,
} from '../core/battle/tutorial';
import { confirmDialogue, dialogueOffset, dialogueOffsets } from '../core/dialogue';
import { BATTLE_ITEMS, getAptitudeById, type BattleItemId } from '../core/party/catalog';
import { battleCommandBindings, useBattleControls } from '../platform/battleControls';
import { useInputMode } from '../platform/inputMode';
import type { BattleUiSound } from '../platform/audio';
import portraitSheet from '../../references/concept-art/storyboard-scene1.1-panel - Chapitre 1 Acte  2.jpeg';
import { BattleSeal, Crest, LockSeal, Sight } from './BattleOrnaments';
import './battleHUD.css';

interface BattleHUDProps {
  battle: AmbushBattleState;
  onChooseCommand: (commandId: BattleCommandId, targetId?: string, selection?: BattleCommandSelection) => void;
  onRetry: () => void;
  onContinue: () => void;
  onExitToTitle: () => void;
  muted: boolean;
  onToggleSound: () => void;
  onUiSound?: (cue: BattleUiSound) => void;
  onHighlightTarget?: (targetId: string | null) => void;
  preparing?: AmbushBattleState['lastAction'];
  tutorial?: BattleTutorialState;
  onAdvanceTutorial?: () => void;
  onTutorialTargetCycled?: () => void;
}

interface BattleMenu {
  actorId: string;
  commandId: 'ability' | 'item';
  stage: 'details' | 'items' | 'targets';
  abilityId?: string;
  itemId?: BattleItemId;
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

function TargetPanel({ member, highlighted = false, children }: {
  member: AmbushCombatant; highlighted?: boolean; children?: ReactNode;
}) {
  return (
    <section className="battle-target" aria-label="Choisir la cible" data-tutorial-highlight={highlighted || undefined}>
      <strong aria-live="polite">{member.name}</strong>
      <Gauge label="PV" value={member.hp} max={member.maxHp} />
      {children}
    </section>
  );
}

function ActionSeal({ id, item }: { id: BattleCommandId; item?: boolean }) {
  if (item || id === 'item') return <BattleSeal id="item" />;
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
  const ability = action.abilityId ? getAptitudeById(action.abilityId) : undefined;
  const item = action.itemId ? BATTLE_ITEMS[action.itemId] : undefined;
  const command = action.commandId === 'ability'
    ? (ability?.name ?? CASSIM_ABILITY_LABEL)
    : action.commandId === 'item'
      ? (item?.name ?? 'Remède faible')
      : commandLabels[action.commandId];

  const title = { sequence: action.sequence, command };
  if (preparing) return { ...title, detail: actor };
  if (action.kind === 'guard') return { ...title, detail: `${actor} se met en garde.` };
  if (action.kind === 'miss') return { ...title, detail: `${target} esquive l’attaque de ${actor}.` };
  const amplifiedPrefix = action.amplified && item ? `${item.name} (+20 %) : ` : '';
  if (action.kind === 'heal') {
    return { ...title, detail: `${amplifiedPrefix}${target} récupère ${action.amount} PV.` };
  }
  if (action.kind === 'delay') {
    const turnPhrase = action.amount === 1 ? 'd’un tour' : `de ${action.amount} tours`;
    return {
      ...title,
      detail: action.delayedFocus
        ? `Le Focus de ${target} est repoussé ${turnPhrase}.`
        : `${target} est retardé ${turnPhrase} sur la timeline.`,
    };
  }
  const weaknessSuffix = action.broken ? ' Rupture !' : action.weakness ? ' Faiblesse !' : '';
  const detail = `${amplifiedPrefix}${target}${action.blocked ? ' bloque le coup et perd' : ' perd'} ${action.amount} PV.${weaknessSuffix}${action.defeated ? ' K.O.' : ''}`;
  return { ...title, detail };
}

function Cost({ delay, apCost }: { delay: number; apCost: number }) {
  return (
    <span className="battle-cost">
      <span aria-label={`Délai de ${delay} tours`}><i aria-hidden="true" /> +{delay}</span>
      {apCost > 0 && <b>{apCost} AP</b>}
    </span>
  );
}

function InputHint({ pad, touch, back = false }: { pad: boolean; touch: boolean; back?: boolean }) {
  if (!pad && touch) return null;
  return <kbd className={pad ? 'battle-pad' : undefined}>{pad ? (back ? '○' : '✕') : (back ? 'Échap' : 'E')}</kbd>;
}

function TutorialBanner({ guide, pad, touch }: {
  guide: BattleTutorialGuide;
  pad: boolean;
  touch: boolean;
}) {
  const keyBadge = (label: string, isPad = false) => (
    <kbd className={isPad ? 'battle-pad' : undefined}>{label}</kbd>
  );

  let content: ReactNode;
  switch (guide.step) {
    case 'step1_target':
      content = touch
        ? <>Choisis ta cible avec <b>‹</b> ou <b>›</b></>
        : pad
          ? <>Choisis ta cible via {keyBadge('◀', true)} ou {keyBadge('▶', true)}</>
          : <>Choisis ta cible via {keyBadge('←')} ou {keyBadge('→')}</>;
      break;
    case 'step1_attack':
      content = touch
        ? <>Appuie sur <b>Attaque</b></>
        : <>Attaque via {keyBadge(pad ? battleCommandBindings.attack.gamepadLabel : battleCommandBindings.attack.key, pad)}</>;
      break;
    case 'step2_ability':
      content = touch
        ? <>Ouvre <b>Aptitudes</b> puis choisis <b>Frappe du calame</b></>
        : <>Ouvre <b>Aptitudes</b> via {keyBadge(pad ? battleCommandBindings.ability.gamepadLabel : battleCommandBindings.ability.key, pad)} puis choisis <b>Frappe du calame</b></>;
      break;
    case 'step3_remedy':
      content = touch
        ? <>Ouvre <b>Objet</b> et utilise un <b>Remède faible</b></>
        : <>Ouvre <b>Objet</b> via {keyBadge(pad ? battleCommandBindings.item.gamepadLabel : battleCommandBindings.item.key, pad)} et utilise un <b>Remède faible</b></>;
      break;
    case 'step4_stasis':
      content = touch
        ? <>Ouvre <b>Objet</b> et utilise un <b>Sablier de stase</b></>
        : <>Ouvre <b>Objet</b> via {keyBadge(pad ? battleCommandBindings.item.gamepadLabel : battleCommandBindings.item.key, pad)} et utilise un <b>Sablier de stase</b></>;
      break;
    default:
      return null;
  }

  return (
    <div className="battle-tutorial-banner" role="status" aria-live="polite">
      <span>{content}</span>
    </div>
  );
}

function BattleTutorialDialogue({ line, pad, touch, onAdvance }: {
  line: TutorialDialogueLine;
  pad: boolean;
  touch: boolean;
  onAdvance: () => void;
}) {
  const [count, setCount] = useState(0);
  const offsets = useMemo(() => dialogueOffsets(line.text), [line.text]);
  const complete = confirmDialogue(line.text, count) === 'advance';
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (complete) return;
    const start = performance.now();
    let frame = 0;
    function reveal(now: number) {
      setCount((current) => dialogueOffset(offsets, now - start, current));
      frame = requestAnimationFrame(reveal);
    }
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [complete, offsets]);

  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code !== 'KeyE' && event.code !== 'Enter' && event.code !== 'Space') return;
      event.preventDefault();
      buttonRef.current?.click();
    }
    const pressed = () => navigator.getGamepads?.().some((device) => device?.connected && device.buttons[0]?.pressed);
    let held = pressed();
    let frame = 0;
    function poll() {
      const down = pressed();
      if (down && !held) buttonRef.current?.click();
      held = down;
      frame = requestAnimationFrame(poll);
    }
    if (typeof navigator.getGamepads === 'function') frame = requestAnimationFrame(poll);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <section className="opening-dialogue battle-tutorial-dialogue" data-visible="true" aria-label="Dialogue de combat">
      <div className="opening-subtitles" aria-live="polite" aria-atomic="true">
        <p className="opening-speaker">{line.speaker}</p>
        <p className="opening-line">
          <span className="sr-only">{line.text}</span>
          <span aria-hidden="true">
            {line.text.slice(0, count)}
            <span style={{ visibility: 'hidden' }}>{line.text.slice(count)}</span>
          </span>
        </p>
      </div>
      <button
        ref={buttonRef}
        type="button"
        className="btn-hud opening-dialogue-advance"
        aria-keyshortcuts="E Enter Space"
        onClick={() => (complete ? onAdvance() : setCount(line.text.length))}
      >
        {complete ? 'Continuer' : 'Afficher'}
        {!touch && (pad ? <kbd className="hud-key battle-pad" aria-hidden="true">✕</kbd> : <kbd className="hud-key" aria-hidden="true">E</kbd>)}
      </button>
    </section>
  );
}

interface SubmenuChoice {
  id: string;
  label: string;
  displayLabel: string;
  description: string;
  disabledNote?: string;
  delay: number;
  apCost: number;
  enabled: boolean;
  tutorialLocked?: boolean;
  tutorialHighlight?: boolean;
  sealCommand: BattleCommandId;
  sealItem?: boolean;
  onSelect: () => void;
}

export function BattleHUD({
  battle,
  onChooseCommand,
  onRetry,
  onContinue,
  onExitToTitle,
  muted,
  onToggleSound,
  onUiSound,
  onHighlightTarget,
  preparing = null,
  tutorial,
  onAdvanceTutorial,
  onTutorialTargetCycled,
}: BattleHUDProps) {
  const [menu, setMenu] = useState<BattleMenu | null>(null);
  const [focusedCommand, setFocusedCommand] = useState<{ actorId: string; commandId: BattleCommandId } | null>(null);
  const [focusedSubOption, setFocusedSubOption] = useState<string | null>(null);
  const [attackTargetId, setAttackTargetId] = useState<string | null>(null);
  const [menuTargetId, setMenuTargetId] = useState<string | null>(null);
  const controlsRef = useRef<HTMLElement | null>(null);
  const isTouch = useInputMode() === 'touch';

  const actor = battle.combatants.find(({ id }) => id === battle.activeId);
  const tutorialLine = tutorial ? getBattleTutorialLine(tutorial) : null;
  const tutorialGuide = tutorial ? getBattleTutorialGuide(tutorial) : null;
  const highlightTimeline = tutorial ? shouldHighlightTutorialTimeline(tutorial) : false;
  const inTutorialDialogue = tutorialLine !== null;
  const activeMenu = !inTutorialDialogue && menu?.actorId === actor?.id ? menu : null;
  const activeFocus = focusedCommand?.actorId === actor?.id ? focusedCommand : null;
  const commands = getBattleCommands(battle);
  const isCommandAllowed = (id: BattleCommandId) => !tutorialGuide || tutorialGuide.allowedCommands.includes(id);
  const abilities = getBattleAbilities(battle);
  const selectedAbility = activeMenu?.abilityId
    ? abilities.find(({ id }) => id === activeMenu.abilityId)
    : abilities[0];
  const isAmplifiedFlow = activeMenu?.commandId === 'ability' && Boolean(selectedAbility?.requiresItem);
  const items = getBattleItems(
    battle,
    isAmplifiedFlow && selectedAbility
      ? { amplified: true, delay: selectedAbility.delay, apCost: selectedAbility.apCost }
      : {},
  );
  const selectedItem = activeMenu?.itemId
    ? items.find(({ id }) => id === activeMenu.itemId)
    : undefined;
  const targeting = activeMenu?.stage === 'targets';
  const selection: BattleCommandSelection | undefined = activeMenu
    ? { abilityId: activeMenu.abilityId, itemId: activeMenu.itemId }
    : undefined;

  const chosenDelay = activeMenu?.commandId === 'ability' ? (selectedAbility?.delay ?? 0) : 0;
  const chosenApCost = activeMenu?.commandId === 'ability' ? (selectedAbility?.apCost ?? 0) : 0;
  const chosenLabel = activeMenu?.commandId === 'ability'
    ? (selectedAbility?.requiresItem && selectedItem
      ? `${selectedAbility.label} · ${selectedItem.label}`
      : (selectedAbility?.label ?? ''))
    : (selectedItem?.label ?? '');

  const targets = targeting && activeMenu
    ? getBattleTargets(battle, activeMenu.commandId, selection) : [];
  const attackTargets = getBattleTargets(battle, 'attack');
  const attackTarget = attackTargets.find(({ id }) => id === attackTargetId) ?? attackTargets[0];
  const highlightedTarget = targets.find(({ id }) => id === menuTargetId) ?? targets[0] ?? attackTarget;
  const highlightedTargetId = highlightedTarget?.id ?? null;

  // Preview delayed turn order for aptitudes (+N) and timeline-delay items (Sablier de stase +N).
  const isDelayItemPreview = Boolean(
    targeting && activeMenu?.commandId === 'item' && selectedItem?.category === 'delay' && highlightedTarget,
  );
  const isPreviewing = Boolean((targeting && activeMenu && chosenDelay > 0) || isDelayItemPreview);
  const summary = !actor ? actionSummary(battle, preparing) : null;
  const action = preparing ?? battle.lastAction;
  const acting = summary && action?.actorId;
  const actingActor = acting ? battle.combatants.find(({ id }) => id === acting) : undefined;
  const forecast = forecastBattleTimeline(battle);
  const timeline = actor && activeMenu && isPreviewing
    ? [actor, ...previewBattleCommand(battle, activeMenu.commandId, selection, highlightedTarget?.id)]
    : actingActor
      ? [actingActor, ...forecast.slice(0, Math.max(0, forecast.length - 1))]
      : forecast;
  const plannedIndex = isDelayItemPreview
    ? timeline.findIndex((member) => member.id === highlightedTarget?.id)
    : isPreviewing
      ? timeline.findIndex((member) => member.id === actor?.id && member.pendingAction?.commandId === activeMenu?.commandId)
      : -1;
  const plannedNote = isDelayItemPreview ? `+${selectedItem?.power ?? 1}` : `+${chosenDelay}`;
  const activeIndex = actor
    ? timeline.findIndex(({ id }) => id === actor.id)
    : (actingActor || battle.phase === 'resolving') && timeline.length > 0
      ? 0
      : -1;
  const turnOccurrences = new Map<string, number>();
  const party = battle.combatants.filter(({ team }) => team === 'player');
  const choices = targeting ? targets : attackTargets;
  const preferred: BattleCommandId | null = tutorialGuide
    ? (tutorialGuide.highlightCommand ?? tutorialGuide.allowedCommands[0] ?? null)
    : (activeFocus?.commandId ?? 'attack');
  const finished = battle.phase === 'victory' || battle.phase === 'defeat';
  const menuKey = `${battle.phase}:${actor?.id ?? ''}:${activeMenu?.commandId ?? ''}:${activeMenu?.stage ?? ''}:${activeMenu?.abilityId ?? ''}:${tutorial?.step ?? ''}:${inTutorialDialogue ? 'dlg' : 'hud'}`;

  useEffect(() => {
    onHighlightTarget?.(inTutorialDialogue ? null : highlightedTargetId);
  }, [highlightedTargetId, inTutorialDialogue, onHighlightTarget]);

  useEffect(() => () => onHighlightTarget?.(null), [onHighlightTarget]);

  const useGamepadLegend = useBattleControls(controlsRef, menuKey, cycleTarget);

  function cycleTarget(direction: -1 | 1) {
    if (choices.length < 2) return;
    const setTarget = targeting ? setMenuTargetId : setAttackTargetId;
    setTarget((current) => {
      const currentIndex = Math.max(0, choices.findIndex(({ id }) => id === current));
      return choices[(currentIndex + direction + choices.length) % choices.length].id;
    });
    if (!targeting) onTutorialTargetCycled?.();
  }

  function chooseMenu(commandId: BattleCommandId) {
    if (!actor || !isCommandAllowed(commandId)) return;
    if (commandId === 'attack') {
      if (attackTarget) commit(commandId, attackTarget.id);
      return;
    }
    if (commandId === 'defend') {
      commit(commandId);
      return;
    }
    setMenuTargetId(null);
    setFocusedSubOption(null);
    onUiSound?.('confirm');
    setMenu({ actorId: actor.id, commandId, stage: 'details' });
  }

  function commit(commandId: BattleCommandId, target?: string, chosen?: BattleCommandSelection) {
    onUiSound?.('confirm');
    setMenu(null);
    setFocusedCommand(null);
    setFocusedSubOption(null);
    setMenuTargetId(null);
    onChooseCommand(commandId, target, chosen);
  }

  function goBack() {
    onUiSound?.('cancel');
    setMenuTargetId(null);
    setFocusedSubOption(null);
    if (activeMenu?.stage === 'targets') {
      if (isAmplifiedFlow) {
        setMenu({ ...activeMenu, stage: 'items', itemId: undefined });
      } else {
        setMenu({ ...activeMenu, stage: 'details', itemId: undefined, abilityId: undefined });
      }
    } else if (activeMenu?.stage === 'items') {
      setMenu({ ...activeMenu, stage: 'details', abilityId: undefined, itemId: undefined });
    } else {
      setMenu(null);
      setFocusedCommand(activeMenu ? { actorId: activeMenu.actorId, commandId: activeMenu.commandId } : null);
    }
  }

  function selectAbility(ability: BattleAbilityOption) {
    if (!activeMenu || !ability.enabled) return;
    onUiSound?.('confirm');
    setFocusedSubOption(null);
    if (ability.requiresItem) {
      setMenu({ ...activeMenu, stage: 'items', abilityId: ability.id, itemId: undefined });
      return;
    }
    setMenuTargetId(attackTarget?.id ?? null);
    setMenu({ ...activeMenu, stage: 'targets', abilityId: ability.id });
  }

  function selectItem(item: BattleItemOption) {
    if (!activeMenu || !item.enabled) return;
    onUiSound?.('confirm');
    setMenuTargetId(item.category === 'heal' ? null : attackTarget?.id ?? null);
    setMenu({ ...activeMenu, stage: 'targets', itemId: item.id });
  }

  const submenuChoices: SubmenuChoice[] = !activeMenu || targeting ? [] : (
    activeMenu.commandId === 'ability' && activeMenu.stage === 'details'
      ? abilities.map((ability) => {
        const tutorialLocked = Boolean(
          tutorialGuide?.allowedAbilityIds && !tutorialGuide.allowedAbilityIds.includes(ability.id),
        );
        const tutorialHighlight = Boolean(
          tutorialGuide?.allowedAbilityIds?.includes(ability.id),
        );
        const enabled = ability.enabled && !tutorialLocked;
        return {
          id: ability.id,
          label: ability.label,
          displayLabel: ability.label,
          description: ability.description,
          disabledNote: tutorialLocked
            ? ' Verrouillé pendant le tutoriel.'
            : ability.enabled
              ? undefined
              : (actor && actor.mp < ability.apCost ? ' AP insuffisants.' : ' Aucun objet utilisable.'),
          delay: ability.delay,
          apCost: ability.apCost,
          enabled,
          tutorialLocked,
          tutorialHighlight,
          sealCommand: 'ability',
          sealItem: ability.requiresItem,
          onSelect: () => {
            if (!tutorialLocked) selectAbility(ability);
          },
        };
      })
      : items.map((item) => {
        const tutorialLocked = Boolean(
          tutorialGuide?.allowedItemIds && !tutorialGuide.allowedItemIds.includes(item.id),
        );
        const tutorialHighlight = Boolean(
          tutorialGuide?.allowedItemIds?.includes(item.id),
        );
        const enabled = item.enabled && !tutorialLocked;
        return {
          id: item.id,
          label: item.label,
          displayLabel: `${item.label} ×${item.availableQuantity}`,
          description: item.description,
          disabledNote: tutorialLocked
            ? ' Verrouillé pendant le tutoriel.'
            : item.enabled
              ? undefined
              : isAmplifiedFlow && !item.amplifiable
                ? ' Non amplifiable (effet discret de timeline).'
                : item.availableQuantity <= 0
                  ? ' Stock épuisé.'
                  : item.category === 'heal'
                    ? ' L’équipe a tous ses PV.'
                    : item.category === 'delay'
                      ? ' Ennemi(s) déjà retardé(s).'
                      : ' Aucune cible valide.',
          delay: item.delay,
          apCost: item.apCost,
          enabled,
          tutorialLocked,
          tutorialHighlight,
          sealCommand: activeMenu.commandId,
          sealItem: true,
          onSelect: () => {
            if (!tutorialLocked) selectItem(item);
          },
        };
      })
  );

  const activeSubOption = submenuChoices.find((option) => option.id === focusedSubOption)
    ?? submenuChoices.find((option) => option.enabled)
    ?? submenuChoices[0];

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

  const submenuTitle = activeMenu?.stage === 'items' && selectedAbility
    ? selectedAbility.label
    : activeMenu ? commandLabels[activeMenu.commandId] : '';
  const submenuSubtitle = actor
    ? activeMenu?.stage === 'items'
      ? `${actor.name} — AP ${actor.mp}/${actor.maxMp} · Efficacité +20 %`
      : `${actor.name} — AP ${actor.mp}/${actor.maxMp}`
    : '';

  return (
    <div className="battle-hud" data-tutorial-dialogue={inTutorialDialogue || undefined}>
      {!finished && (!inTutorialDialogue || highlightTimeline) && (
        <section
          className="battle-timeline"
          aria-label={isPreviewing ? 'Ordre d’action simulé' : 'Ordre d’action'}
          data-tutorial-highlight={highlightTimeline || undefined}
        >
          <ol className="battle-timeline-order">
            {timeline.map((member, index) => {
              const occurrence = (turnOccurrences.get(member.id) ?? 0) + 1;
              turnOccurrences.set(member.id, occurrence);
              const active = index === activeIndex;
              const planned = index === plannedIndex;
              const focused = member.isFocused && !planned && !active;
              return (
                <li key={`${member.id}-${occurrence}`}
                  className={`battle-turn battle-turn--${member.team}${active ? ' battle-turn--active' : ''}${planned ? ' battle-turn--planned' : ''}${focused ? ' battle-turn--focused' : ''}`}
                  title={`${index + 1}. ${member.name}${focused ? ' · Focus' : ''}`}
                  aria-current={active ? 'step' : undefined}
                >
                  <span className="battle-turn-frame"><Portrait member={member} /></span>
                  <span className="battle-sr-only">{member.name}</span>
                  {planned && <span className="battle-turn-note">{plannedNote}</span>}
                  {focused && <span className="battle-turn-note">Focus</span>}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <div className="battle-toolbar">
        <button type="button" className="battle-toolbar-button opening-sound" onClick={onToggleSound} aria-label="Couper le son" aria-pressed={muted}>
          <span className="opening-sound-icon" aria-hidden="true" />
        </button>
        <button type="button" className="battle-toolbar-button" onClick={onExitToTitle}>Menu</button>
      </div>

      {!finished && !inTutorialDialogue && actor && tutorialGuide && (
        <TutorialBanner guide={tutorialGuide} pad={useGamepadLegend} touch={isTouch} />
      )}

      <div className="battle-action-slot" role="status" aria-atomic="true">
        {!inTutorialDialogue && summary && action && !finished && (
          <div className="battle-action" key={summary.sequence}
            data-element={action.kind === 'damage' || action.kind === 'miss' ? action.element : undefined}>
            <strong><ActionSeal id={action.commandId} item={Boolean(action.itemId)} />{summary.command}</strong>
            {!preparing && <span>{summary.detail}</span>}
          </div>
        )}
      </div>

      {!finished && inTutorialDialogue && tutorialLine && (
        <BattleTutorialDialogue
          key={`${tutorial?.step}:${tutorial?.lineIndex}`}
          line={tutorialLine}
          pad={useGamepadLegend}
          touch={isTouch}
          onAdvance={() => {
            onUiSound?.('confirm');
            onAdvanceTutorial?.();
          }}
        />
      )}

      {!finished && !inTutorialDialogue && (
        <>
          <section className="battle-controls" ref={controlsRef} aria-label="Commandes de combat"
            data-targeting={targeting || undefined}>
            {actor && !activeMenu && (
              <div className="battle-commands">
                {commandOrder.map((id) => {
                  const command = commands.find((entry) => entry.id === id);
                  const locked = !isCommandAllowed(id);
                  const highlighted = tutorialGuide?.highlightCommand === id;
                  const binding = battleCommandBindings[!highlighted && preferred === id ? 'attack' : id];
                  const available = (command?.enabled ?? false) && !locked;
                  return (
                    <button key={id} type="button" className={`battle-command battle-command--${id}`} data-battle-option
                      data-battle-command={id}
                      data-targeted={preferred === id && !locked ? true : undefined}
                      data-unavailable={!available || undefined}
                      data-tutorial-locked={locked || undefined}
                      data-tutorial-highlight={highlighted || undefined}
                      disabled={locked}
                      aria-keyshortcuts={locked ? undefined : (id === 'attack' && preferred !== id ? undefined : binding.key)}
                      onPointerMove={event => {
                        if (!locked && event.pointerType === 'mouse' && document.activeElement !== event.currentTarget) event.currentTarget.focus();
                      }}
                      onFocus={() => {
                        if (!locked) setFocusedCommand({ actorId: actor.id, commandId: id });
                      }}
                      onClick={() => chooseMenu(id)}>
                      <span className="battle-command-paper">{commandLabels[id]}</span>
                      <span className="battle-command-emblem" aria-hidden="true">
                        <BattleSeal id={id} />
                      </span>
                      {locked ? (
                        <span className="battle-command-shortcuts battle-command-lock" aria-hidden="true">
                          <LockSeal />
                        </span>
                      ) : (useGamepadLegend || !isTouch) && (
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
              <div className="battle-submenu" key={`${activeMenu.commandId}:${activeMenu.stage}`}>
                <Crest />
                <h2>{submenuTitle}</h2>
                <div className="battle-subtitle">{submenuSubtitle}</div>
                {submenuChoices.length > 0 ? (
                  <>
                    <div className="battle-options">
                      {submenuChoices.map((option) => {
                        const selected = activeSubOption?.id === option.id;
                        return (
                          <button key={option.id} type="button" className="battle-option" data-battle-option
                            data-selected={selected || undefined}
                            data-targeted={selected && option.enabled ? true : undefined}
                            data-tutorial-locked={option.tutorialLocked || undefined}
                            data-tutorial-highlight={option.tutorialHighlight || undefined}
                            aria-keyshortcuts={selected && option.enabled ? 'E' : undefined}
                            disabled={!option.enabled} aria-describedby="battle-description"
                            onPointerMove={(event) => {
                              if (event.pointerType === 'mouse') {
                                setFocusedSubOption(option.id);
                                if (option.enabled && document.activeElement !== event.currentTarget) {
                                  event.currentTarget.focus();
                                }
                              }
                            }}
                            onFocus={() => setFocusedSubOption(option.id)}
                            onClick={option.onSelect}>
                            <ActionSeal id={option.sealCommand} item={option.sealItem} />
                            <strong>
                              {option.displayLabel}
                              {option.tutorialLocked && <LockSeal />}
                            </strong>
                            <Cost delay={option.delay} apCost={option.apCost} />
                          </button>
                        );
                      })}
                    </div>
                    {activeSubOption && (
                      <p id="battle-description">
                        <b>{activeSubOption.label}</b> — {activeSubOption.description}
                        {activeSubOption.disabledNote}
                      </p>
                    )}
                  </>
                ) : <p>{actor.name} ne dispose d’aucune aptitude dans ce combat.</p>}
                <footer>
                  {activeSubOption?.enabled && (
                    <button type="button" onClick={activeSubOption.onSelect}>{validate}</button>
                  )}
                  {back}
                </footer>
              </div>
            )}
            {actor && (!activeMenu || targeting) && highlightedTarget && (
              <>
                <Sight />
                {targeting && activeMenu && (
                  <div className="battle-chosen">
                    <ActionSeal id={activeMenu.commandId} item={Boolean(activeMenu.itemId)} />
                    <strong>{chosenLabel}</strong><Cost delay={chosenDelay} apCost={chosenApCost} />
                  </div>
                )}
                <TargetPanel member={highlightedTarget} highlighted={Boolean(!targeting && tutorialGuide?.highlightTarget)}>
                  {steps}
                  {targeting && activeMenu && (
                    <footer>
                      <button type="button" data-battle-option data-targeted aria-keyshortcuts="E"
                        onClick={() => commit(activeMenu.commandId, highlightedTarget.id, selection)}>{validate}</button>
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
