import { expect, it } from 'vitest';
import { confirmDialogue, dialogueOffset, dialogueOffsets } from './dialogue';

it('reveals whole characters quickly and lets a completed line advance directly', () => {
  const text = 'A\u0308ïe...';
  const offsets = dialogueOffsets(text);
  expect(dialogueOffset(offsets, 0, 0)).toBe(0);
  expect(dialogueOffset(offsets, 22, 0)).toBe(2);
  expect(confirmDialogue(text, dialogueOffset(offsets, 300, 0))).toBe('advance');
});

it('reveals on the first press and advances on the next, even with a late frame', () => {
  const text = 'Mahdi, fais attention.';
  const offsets = dialogueOffsets(text);
  expect(confirmDialogue(text, dialogueOffset(offsets, 44, 0))).toBe('reveal');
  expect(confirmDialogue(text, dialogueOffset(offsets, 66, text.length))).toBe('advance');
});
