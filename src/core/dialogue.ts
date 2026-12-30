const characterMs = 22;
const graphemes = new Intl.Segmenter('fr', { granularity: 'grapheme' });

// Keep UTF-16 offsets so accents and joined characters appear in one step.
export function dialogueOffsets(text: string) {
  return [...graphemes.segment(text)].map(part => part.index).concat(text.length);
}

export function dialogueOffset(offsets: number[], elapsedMs: number, current: number) {
  const index = Math.min(offsets.length - 1, Math.max(0, Math.floor(elapsedMs / characterMs)));
  // A queued animation frame must never undo a manual reveal.
  return Math.max(current, offsets[index]);
}

export function confirmDialogue(text: string, offset: number) {
  return offset < text.length ? 'reveal' : 'advance';
}
