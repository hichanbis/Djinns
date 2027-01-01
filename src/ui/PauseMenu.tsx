import type { DesertScene } from '../engine/DesertScene';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createAmbushBattle } from '../core/battle/ambush';
import {
  formatAptitudeDetail,
  getOutOfCombatBattleItems,
} from '../core/party/catalog';
import {
  choices, createManagement, equip, getHeroOutOfCombatAptitudes, getSpirit, getSpiritAptitudes, heroes, parseManagement, slots, spirits, tabs, visibleTabIndices,
  type Hero, type Management, type Slot,
} from '../core/party/management';
import { platformStorage } from '../platform/storage';
import { useInputMode } from '../platform/inputMode';
import './pauseMenu.css';

interface PauseProps { scene: Pick<DesertScene, 'checkpoint' | 'restoreCheckpoint'>; preview: boolean; onClose: () => void; muted?: boolean; onToggleSound?: () => void }
const initialBattle = createAmbushBattle();
const members = heroes.map(name => initialBattle.combatants.find(unit => unit.name === name)!);
const key = 'djinns.management.v1';
let session: Management | undefined;
export function resetMenuSession() { session = undefined; }

const icons = ['⚱', '✴', '✧', '❖', '▤', '⚙'];
const padBindings: Record<number, string> = {
  0: 'Enter', 1: 'Escape', 2: 'Delete', 4: 'KeyQ', 5: 'KeyE', 6: 'Digit1', 7: 'Digit2',
  9: 'Tab', 12: 'ArrowUp', 13: 'ArrowDown',
};

function Status({ hero, state }: { hero: Hero; state: Management }) {
  const member = members[hero];
  const element = state.preview && getSpirit(state.party[hero][0])?.element;
  return <div className="pm-status">
    <strong><span aria-label={element || 'Neutre'}>{element ? { Vent: '≋', Eau: '♒', Feu: '△', Terre: '◆' }[element] : '◇'}</span> {member.name}</strong>
    <div>HP <meter min={0} max={member.maxHp} value={member.hp} /> {member.hp}</div>
    <div>AP <meter min={0} max={member.maxMp} value={member.mp} /> {member.mp}</div>
  </div>;
}

export function PauseMenu({ scene, preview, onClose, muted, onToggleSound }: PauseProps) {
  const isTouch = useInputMode() === 'touch';
  const [state, setState] = useState(() => session ?? createManagement(preview));
  const [tab, setTab] = useState(0);
  const [main, setMain] = useState(true);
  const [hero, setHero] = useState<Hero>(0);
  const [cursor, setCursor] = useState(0);
  const [drawer, setDrawer] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [saved, setSaved] = useState(() => parseManagement(platformStorage.getItem(key)));
  const panel = useRef<HTMLDivElement>(null);
  const previousButtons = useRef<number | undefined>(undefined);
  const loadout = state.party[hero];
  const linked = state.preview ? getSpirit(loadout[0]) : undefined;
  const linkedAptitudes = linked ? getSpiritAptitudes(linked.id) : [];
  const slot = cursor as Slot;
  const candidates = drawer === null ? [] : choices(state, hero, slot);

  const visibleTabs = visibleTabIndices(state.preview);
  const currentTab = visibleTabs[tab] ?? visibleTabs[0];

  function update(next: Management) {
    session = next;
    setState(next);
    setMessage('');
  }
  function select(index: number, home = false) {
    setMain(home);
    const list = visibleTabIndices(state.preview);
    setTab((index + list.length) % list.length);
    setDrawer(null);
    setCursor(0);
    setMessage('');
  }
  function back() {
    if (drawer !== null) setDrawer(null);
    else if (!main) select(tab, true);
    else onClose();
  }
  function changeHero(index: Hero) {
    setHero(index);
    setCursor(0);
    setDrawer(null);
    setMessage('');
  }
  function save() {
    const snapshot = { ...state, position: scene.checkpoint() };
    const raw = JSON.stringify(snapshot);
    platformStorage.setItem(key, raw);
    if (platformStorage.getItem(key) !== raw) return setMessage('Stockage indisponible.');
    setSaved(snapshot);
    setMessage('Partie sauvegardée.');
  }
  function togglePreview() {
    const nextPreview = !state.preview;
    const nextVisible = visibleTabIndices(nextPreview);
    const settingsIdx = nextVisible.indexOf(5);
    update({ ...state, preview: nextPreview });
    if (settingsIdx >= 0) setTab(settingsIdx);
    setCursor(0);
  }

  type Row = { title: string; detail: string; action?: () => void; symbol?: string };
  function rows(): Row[] {
    if (drawer !== null) return [
      ...candidates.map(spirit => ({
        title: slot === 0 ? spirit.name : spirit.passive,
        detail: slot === 0 ? spirit.element + ' · ' + spirit.rank + ' · ' + spirit.passive : spirit.effect,
        action: () => { update(equip(state, hero, slot, spirit.id)); setDrawer(null); },
      })),
      ...(loadout[slot] ? [{ title: 'Retirer', detail: slots[slot], action: remove }] : []),
      ...(!candidates.length ? [{ title: 'Aucun choix disponible', detail: 'Liez d’abord un djinn.', action: back }] : []),
    ];
    if ((currentTab === 2 || currentTab === 3) && !state.preview) return [{
      title: 'Activer l’aperçu', detail: 'Débloqué au chapitre 3. Cet aperçu ne modifie pas le combat.', action: togglePreview,
    }];
    switch (currentTab) {
      case 0: {
        const outOfCombatItems = getOutOfCombatBattleItems(initialBattle.inventory);
        if (!outOfCombatItems.length) {
          return [{
            title: 'Aucun objet utilisable hors combat',
            detail: 'Les objets exclusifs au combat sont accessibles durant les affrontements.',
          }];
        }
        return outOfCombatItems.map(({ item, quantity }) => {
          const suffix = item.category === 'heal' ? ' Équipe en pleine santé.' : '';
          return {
            title: `${item.name} × ${quantity}`,
            detail: `${item.menuCategory} · Hors combat · Pile max ${item.maxStack} · ${item.description}${suffix}`,
          };
        });
      }
      case 1: {
        const outOfCombatAptitudes = getHeroOutOfCombatAptitudes(state, hero);
        if (!outOfCombatAptitudes.length) {
          return [{
            title: 'Aucune aptitude utilisable hors combat',
            detail: 'Seules les aptitudes utilisables hors combat apparaissent ici.',
          }];
        }
        return outOfCombatAptitudes.map(({ aptitude, source }) => ({
          title: aptitude.name,
          detail: formatAptitudeDetail(aptitude, source),
        }));
      }
      case 2: return slots.map((title, index) => {
        const spirit = getSpirit(loadout[index]);
        return {
          title: title + (spirit ? ' · ' + (index ? spirit.passive : spirit.name) : ''),
          detail: !spirit ? '＋ Emplacement libre' : index ? spirit.effect :
            spirit.element + ' · ' + spirit.rank + ' · Maîtrise ' + spirit.mastery + '%',
          symbol: spirit ? '✧' : '◇',
          action: () => { setCursor(index); setDrawer(0); },
        };
      });
      case 3: return spirits.map(spirit => {
        const owner = state.party.findIndex(row => row[0] === spirit.id);
        const unlockedNames = getSpiritAptitudes(spirit.id).map((aptitude) => aptitude.name).join(' · ');
        return { title: spirit.name + ' · ' + spirit.element, detail: spirit.rank + ' · ' + unlockedNames
          + (owner < 0 ? '' : ' · ' + heroes[owner]), action: () => { changeHero(owner < 0 ? hero : owner as Hero); select(visibleTabs.indexOf(2)); } };
      });
      case 4: return [
        { title: 'Sauvegarder', detail: 'Enregistrer la position et les liens des héros sur cet appareil.', action: save },
        { title: 'Charger', detail: saved ? (saved.position ? 'Restaurer la position et les liens.' : 'Restaurer les liens.') : 'Aucune sauvegarde.',
          action: saved ? () => {
            if (saved.position) scene.restoreCheckpoint(saved.position);
            update({ party: saved.party, preview: saved.preview });
            setMessage('Partie chargée.');
          } : undefined },
      ];
      default: return [
        { title: 'Aperçu Prototype Ch. 3', detail: state.preview ? 'Activé' : 'Désactivé', action: togglePreview },
        ...(onToggleSound ? [{ title: 'Son', detail: muted ? 'Désactivé' : 'Activé', action: onToggleSound }] : []),
      ];
    }
  }
  function remove() {
    update(equip(state, hero, slot, null));
    setDrawer(null);
  }
  const options = rows();
  const active = main ? tab : drawer ?? cursor;
  useLayoutEffect(() => {
    panel.current?.querySelector<HTMLButtonElement>('[data-current="true"]')?.focus({ preventScroll: true });
    panel.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, main, tab, hero, drawer, state]);

  useEffect(() => {
    function dispatch(code: string) {
      if (code === 'Escape') return back();
      if (code === 'Tab' || code === 'KeyM') return onClose();
      if (code === 'KeyQ' || code === 'KeyE') return select(tab + (code === 'KeyQ' ? -1 : 1));
      if (!main && (code === 'Digit1' || code === 'Digit2')) return changeHero(code === 'Digit1' ? 0 : 1);
      if (code === 'Enter' || code === 'Space') {
        if (main) select(tab);
        else options[active]?.action?.();
      }
      if (!main && state.preview && currentTab === 2 && code === 'Delete') remove();
      if (code !== 'ArrowUp' && code !== 'ArrowDown') return;
      const count = main ? visibleTabs.length : options.length;
      const next = (active + count + (code === 'ArrowUp' ? -1 : 1)) % count;
      if (main) setTab(next);
      else if (drawer !== null) setDrawer(next);
      else setCursor(next);
    }
    function keydown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      if (!event.repeat || event.code.startsWith('Arrow')) dispatch(event.code);
    }
    let frame: number;
    function poll() {
      const pad = Array.from(navigator.getGamepads?.() ?? []).find(p => p?.mapping === 'standard');
      if (pad) {
        let mask = pad.buttons.reduce((m, btn, i) => btn.pressed ? m | (1 << i) : m, 0);
        if (Math.abs(pad.axes[1]) > 0.6) mask |= 1 << (pad.axes[1] > 0 ? 13 : 12);
        const pressed = mask & ~(previousButtons.current ?? mask);
        previousButtons.current = mask;
        const index = Object.keys(padBindings).find(i => pressed & (1 << Number(i)));
        if (index) dispatch(padBindings[Number(index)]);
      } else previousButtons.current = undefined;
      frame = requestAnimationFrame(poll);
    }
    window.addEventListener('keydown', keydown, true);
    frame = requestAnimationFrame(poll);
    return () => { window.removeEventListener('keydown', keydown, true); cancelAnimationFrame(frame); };
  });

  return <div className="pm" role="dialog" aria-modal="true" aria-label="Gestion de l’équipe" ref={panel}>
    <div className="pm-stage">
      {main ? <>
        <div className="pm-party" />
        <nav className="pm-nav" aria-label="Menu de gestion">
          {visibleTabs.map((tabIndex, i) => <button key={tabs[tabIndex]} data-current={i === tab} onClick={() => select(i)}>
            <span aria-hidden="true">{icons[tabIndex]}</span>{tabs[tabIndex]}
          </button>)}
        </nav>
        <div className="pm-squad"><Status state={state} hero={0}/><Status state={state} hero={1}/></div>
        <div className="pm-goal">✧　Rejoindre la halte de Bala</div>
      </> : <>
        <div className={'pm-art pm-' + hero + (linked?.id === 'silat' && hero === 0 ? ' pm-wind' : '')} />
        <header>
          <button onClick={() => select(tab - 1)} aria-label="Menu précédent">‹ {!isTouch && <small className="pm-key-hint">L1 / Q</small>}</button>
          <h2>{tabs[currentTab]}</h2>
          <button onClick={() => select(tab + 1)} aria-label="Menu suivant">{!isTouch && <small className="pm-key-hint">R1 / E</small>} ›</button>
          {heroes.map((name, i) => <button key={name} aria-pressed={hero === i} onClick={() => changeHero(i as Hero)}>
            {name} {!isTouch && <small className="pm-key-hint">{i + 1} / {i ? 'R2' : 'L2'}</small>}
          </button>)}
        </header>
        <div className="pm-details">
          {state.preview && <div className="pm-preview">✧　Aperçu Prototype Ch. 3</div>}
          <h3>{drawer === null ? tabs[currentTab] : slots[slot]}</h3>
          <div className="pm-list" key={currentTab + '-' + (drawer === null ? 'base' : 'drawer')}>
            {options.map(({ title, detail, action, symbol }, i) =>
              <button key={title} data-current={active === i} aria-disabled={!action} onClick={() => { if (!action) setCursor(i); else action(); }}>
                {symbol && <b aria-hidden="true">{symbol}</b>}
                <strong>{title}</strong><span>{detail}</span>
                {currentTab === 2 && i === 0 && linked && drawer === null && <>
                  <span>Bravoure −{linked.cost} % HP max · {linked.bonus}</span>
                  <span>{linkedAptitudes.length > 1 ? 'Aptitudes' : 'Aptitude'} · {linkedAptitudes.map((aptitude) => aptitude.name).join(' · ')}</span>
                  <meter min={0} max={100} value={linked.mastery}/>
                </>}
              </button>)}
          </div>
          <div role="status">{message}</div>
        </div>
        <Status state={state} hero={hero}/>
      </>}
      <footer>
        {(!main || !isTouch) && (
          <span className={main ? 'pm-key-hint' : undefined}>
            {main ? '↑ ↓　Choisir　　 ↵　Valider' : 'Eau　›　Feu　›　Vent　›　Terre　›　Eau'}
          </span>
        )}
        {!main && currentTab === 2 && state.preview && drawer === null && loadout[slot] &&
          <button onClick={remove}>{!isTouch && <span className="pm-key-hint">Suppr · </span>}Retirer</button>}
        <button onClick={back}>{!isTouch && <span className="pm-key-hint">Esc · </span>}{main ? 'Reprendre' : 'Retour'}</button>
      </footer>
    </div>
  </div>;
}

