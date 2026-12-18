import { describe, expect, it } from 'vitest';
import { getBattleGamepadAction, getBattleKeyboardAction, readBattleGamepad } from './battleControls';

const press = (...buttonIds: number[]) => readBattleGamepad({
  buttons: Array.from({ length: 17 }, (_, index) => ({
    pressed: buttonIds.includes(index), touched: false, value: 0,
  })),
  axes: [0, 0],
});

describe('battle command shortcuts', () => {
  it.each([
    ['a', 0, 'attack'],
    ['g', 2, 'defend'],
    ['s', 3, 'ability'],
    ['o', 1, 'item'],
  ])('binds %s and gamepad button %d to %s in the command menu', (key, button, commandId) => {
    expect(getBattleKeyboardAction(key, false, true)).toEqual({ commandId });
    expect(getBattleKeyboardAction(key, false, false)).toBeUndefined();
    expect(getBattleGamepadAction(press(button), 0, true)).toEqual({ commandId });
  });

  it('reserves divination shortcuts for a later encounter', () => {
    expect(getBattleKeyboardAction('R', false, true)).toBeUndefined();
    expect(getBattleGamepadAction(press(5), 0, true)).toBeUndefined();
  });

  it('switches the cross and circle buttons to confirmation and back within a submenu', () => {
    expect(getBattleGamepadAction(press(0), 0, false)).toBe('confirm');
    expect(getBattleGamepadAction(press(1), 0, false)).toBe('back');
    expect(getBattleGamepadAction(press(2), 0, false)).toBeUndefined();
    expect(getBattleGamepadAction(press(3), 0, false)).toBeUndefined();
    expect(getBattleGamepadAction(press(5), 0, false)).toBeUndefined();
    expect(getBattleKeyboardAction('Escape', false, false)).toBe('back');
  });

  it('ignores a held command as the menu changes to targets', () => {
    expect(getBattleGamepadAction(press(0), press(0), false)).toBeUndefined();
    expect(getBattleGamepadAction(press(1), press(1), false)).toBeUndefined();
    expect(getBattleKeyboardAction('A', true, true)).toBeUndefined();
  });

  it('keeps vertical navigation and submenu controls available', () => {
    expect(getBattleGamepadAction(press(13), 0, true)).toBe('next');
    expect(getBattleGamepadAction(press(14), 0, false)).toBe('previous');
    expect(getBattleKeyboardAction('ArrowUp', true, true)).toBe('previous');
    expect(getBattleKeyboardAction('ArrowLeft', true, false)).toBe('previous');
  });

  it('cycles the current target with horizontal input in the command menu', () => {
    const stickRight = readBattleGamepad({ buttons: [], axes: [0.8, 0] });
    const stickLeft = readBattleGamepad({ buttons: [], axes: [-0.8, 0] });

    expect(getBattleKeyboardAction('ArrowLeft', true, true)).toEqual({ targetDirection: -1 });
    expect(getBattleKeyboardAction('ArrowRight', false, true)).toEqual({ targetDirection: 1 });
    expect(getBattleGamepadAction(press(14), 0, true)).toEqual({ targetDirection: -1 });
    expect(getBattleGamepadAction(press(15), 0, true)).toEqual({ targetDirection: 1 });
    expect(getBattleGamepadAction(stickLeft, 0, true)).toEqual({ targetDirection: -1 });
    expect(getBattleGamepadAction(stickRight, 0, true)).toEqual({ targetDirection: 1 });
    expect(getBattleGamepadAction(stickRight, stickRight, true)).toBeUndefined();
    expect(getBattleGamepadAction(stickRight, 0, false)).toBe('next');
  });
});
