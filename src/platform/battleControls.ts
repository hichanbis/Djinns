import { useEffect, useRef, useState, type RefObject } from 'react';
import type { BattleCommandId } from '../core/battle/ambush';

export const battleCommandBindings = {
  attack: { key: 'A', gamepadLabel: '✕', gamepadButton: 0 },
  defend: { key: 'G', gamepadLabel: '□', gamepadButton: 2 },
  ability: { key: 'S', gamepadLabel: '△', gamepadButton: 3 },
  item: { key: 'O', gamepadLabel: '○', gamepadButton: 1 },
} as const satisfies Record<BattleCommandId, { key: string; gamepadLabel: string; gamepadButton: number }>;

type TargetDirection = -1 | 1;
type ControlAction = { commandId: BattleCommandId } | { targetDirection: TargetDirection }
  | 'back' | 'confirm' | 'next' | 'previous';

const commandIds = Object.keys(battleCommandBindings) as BattleCommandId[];
const upBit = 1 << 12;
const downBit = 1 << 13;
const leftBit = 1 << 14;
const rightBit = 1 << 15;

export function getBattleKeyboardAction(key: string, repeat: boolean, mainMenu: boolean): ControlAction | undefined {
  if (mainMenu && key === 'ArrowLeft') return { targetDirection: -1 };
  if (mainMenu && key === 'ArrowRight') return { targetDirection: 1 };
  if (key === 'ArrowDown' || key === 'ArrowRight') return 'next';
  if (key === 'ArrowUp' || key === 'ArrowLeft') return 'previous';
  if (repeat) return undefined;
  if (key === 'Escape') return 'back';
  if (!mainMenu) return undefined;

  const commandId = commandIds.find((id) => battleCommandBindings[id].key === key.toUpperCase());
  if (commandId) return { commandId };
}

export function readBattleGamepad(pad: Pick<Gamepad, 'buttons' | 'axes'>) {
  const pressed = (index: number) => pad.buttons[index]?.pressed;
  const [horizontal, vertical] = pad.axes;
  let mask = (pressed(12) || vertical < -0.6 ? upBit : 0)
    | (pressed(13) || vertical > 0.6 ? downBit : 0)
    | (pressed(14) || horizontal < -0.6 ? leftBit : 0)
    | (pressed(15) || horizontal > 0.6 ? rightBit : 0);
  for (const id of commandIds) {
    const { gamepadButton } = battleCommandBindings[id];
    if (pressed(gamepadButton)) mask |= 1 << gamepadButton;
  }
  return mask;
}

export function getBattleGamepadAction(current: number, previous: number, mainMenu: boolean): ControlAction | undefined {
  const justPressed = current & ~previous;
  if (mainMenu) {
    const commandId = commandIds.find((id) => justPressed & (1 << battleCommandBindings[id].gamepadButton));
    if (commandId) return { commandId };
    if (justPressed & leftBit) return { targetDirection: -1 };
    if (justPressed & rightBit) return { targetDirection: 1 };
  } else {
    if (justPressed & (1 << battleCommandBindings.item.gamepadButton)) return 'back';
    if (justPressed & (1 << battleCommandBindings.attack.gamepadButton)) return 'confirm';
  }
  if (justPressed & (downBit | rightBit)) return 'next';
  if (justPressed & (upBit | leftBit)) return 'previous';
}

export function useBattleControls(
  controlsRef: RefObject<HTMLElement | null>,
  menuKey: string,
  onCycleTarget: (direction: TargetDirection) => void,
) {
  const previousPadButtons = useRef(0);
  const previousPadIndex = useRef<number | null>(null);
  const [hasGamepad, setHasGamepad] = useState(false);
  const onCycleTargetRef = useRef(onCycleTarget);

  useEffect(() => {
    onCycleTargetRef.current = onCycleTarget;
  }, [onCycleTarget]);

  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    const getOptions = () => [...controls.querySelectorAll<HTMLButtonElement>('[data-battle-option]:not(:disabled)')];
    const getBack = () => controls.querySelector<HTMLButtonElement>('[data-battle-back]');
    const getPreferredOption = () => controls.querySelector<HTMLButtonElement>('[data-battle-option][data-targeted]:not(:disabled)');
    const mainMenu = controls.querySelector('[data-battle-command]') !== null;

    if (document.activeElement === document.body || !document.activeElement?.isConnected) {
      (getPreferredOption() ?? getOptions()[0] ?? getBack())?.focus({ preventScroll: true });
    }

    function dispatch(action: ControlAction | undefined) {
      if (!action) return false;
      if (typeof action === 'object') {
        if ('targetDirection' in action) {
          onCycleTargetRef.current(action.targetDirection);
          return true;
        }
        const command = controls?.querySelector<HTMLButtonElement>(`[data-battle-command="${action.commandId}"]:not(:disabled)`);
        if (!command) return false;
        command.focus({ preventScroll: true });
        command.click();
        return true;
      }
      if (action === 'back') {
        const back = getBack();
        back?.click();
        return Boolean(back);
      }

      const options = getOptions();
      if (options.length === 0) return false;
      const currentOption = getPreferredOption() ?? document.activeElement;
      const focusedIndex = options.findIndex((option) => option === currentOption);
      if (action === 'confirm') {
        (options[focusedIndex] ?? options[0]).click();
      } else {
        const direction = action === 'next' ? 1 : -1;
        const nextIndex = focusedIndex < 0 ? 0 : (focusedIndex + direction + options.length) % options.length;
        options[nextIndex].focus();
      }
      return true;
    }

    function keyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
      const focus = document.activeElement;
      if (focus?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;

      const action = getBattleKeyboardAction(event.key, event.repeat, mainMenu);
      const navigation = typeof action === 'string';
      if (navigation && focus !== document.body && !controls?.contains(focus)) return;
      if (event.key === 'Enter') {
        const options = getOptions();
        const optionHasFocus = options.some((option) => option === focus);
        if (!mainMenu && (optionHasFocus || (focus === document.body && options.length > 0))) {
          event.preventDefault();
          if (!event.repeat) dispatch('confirm');
          return;
        }
        if (event.repeat && optionHasFocus) event.preventDefault();
      }
      if (dispatch(action)) event.preventDefault();
    }

    function readGamepad() {
      const pad = navigator.getGamepads().find((device) => device?.connected && device.mapping === 'standard');
      const padIndex = pad?.index ?? null;
      if (padIndex !== previousPadIndex.current) {
        previousPadButtons.current = 0;
        previousPadIndex.current = padIndex;
        setHasGamepad(pad !== undefined);
      }
      const pressed = pad ? readBattleGamepad(pad) : 0;
      const action = getBattleGamepadAction(pressed, previousPadButtons.current, mainMenu);
      previousPadButtons.current = pressed;
      if (document.hasFocus()) dispatch(action);
      frame = requestAnimationFrame(readGamepad);
    }

    let frame = typeof navigator.getGamepads === 'function' ? requestAnimationFrame(readGamepad) : 0;
    window.addEventListener('keydown', keyDown);
    return () => {
      window.removeEventListener('keydown', keyDown);
      cancelAnimationFrame(frame);
    };
  }, [controlsRef, menuKey]);

  return hasGamepad;
}
