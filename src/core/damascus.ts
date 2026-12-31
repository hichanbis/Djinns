// Scene 1.0, storyboard panel 04. Times in seconds, drawing coordinates in source pixels.
export const damascusShot = {
  directory: 'cinematics/scene-1.0/',
  image: 'panel-04.png',
  faces: { blink: 'blink.png', smile: 'smile.png', speaking: 'speaking.png', x: 760, y: 172 },
  lead: 0.8,
  pause: 0.46,
  hold: 0.55,
  fadeIn: 0.65,
  fadeOut: 0.75,
  camera: { x: 870, y: 132, zoom: 1.105, closeZoom: 1.305 },
  // Relative to the voice cue. Cassim drops the act in the pause before “Mais rappelez-vous”.
  acting: { blinkAt: 1.66, blinkDuration: 0.135 },
  effects: {
    shadow: { sway: 0.042, lift: 0.16, opacity: 0.87 },
    smoke: { opacity: 0.26, speed: 46 },
    lights: [
      { x: 164, y: 154, radius: 205, strength: 0.38 },
      { x: 164, y: 154, radius: 58, strength: 0.92 },
      { x: 321, y: 636, radius: 365, strength: 0.28 },
    ],
    dust: { count: 48, x: 30, y: 32, width: 550, height: 710 },
    glint: { at: 1.18, duration: 0.96, fromY: 738, toY: 171, edge: 'M385 710 C320 573 150 371 239 207' },
  },
};

type Translation = { speaker: string; text: string };
export interface DialogueCue {
  subtitles: { fr: Translation; [locale: string]: Translation };
  voices: Record<string, string>;
}

function french(speaker: string, text: string, file: string): DialogueCue {
  return { subtitles: { fr: { speaker, text } }, voices: { fr: 's10-' + file + '.wav' } };
}

const dialogue: Record<string, DialogueCue> = {
  plea: french('Marchand', 'Par les cieux... Il est encore là ! Bannissez-le, je vous en supplie !', 'plea'),
  purse: french('Marchand', "Prenez ! Prenez la bourse, mais renvoyez-le d'où il vient !", 'purse'),
  flame: french('Cassim', 'Que la flamme te consume !!', 'flame'),
  banished: french('Mahdi', 'Euh... je crois que le djinn est banni. Il avait pris possession de cette machine de cuir et de métal ! Incroyable hein… non ?', 'banished'),
  guards: french('Marchand', 'Des charlatans ! Des voleurs ! Gardes !', 'guards'),
  knot: french('Cassim', 'Je t’avais dit que le nœud tiendrait pas. Courons.', 'knot'),
  'step-back': {
    subtitles: {
      fr: {
        speaker: 'Cassim',
        text: "Reculez, maître. Ce n'est pas une créature pour des bannisseurs ordinaires.",
      },
    },
    voices: { fr: 's10-step-back.wav' },
  },
  price: {
    subtitles: { fr: { speaker: 'Cassim', text: 'Mais rappelez-vous, le travail a un prix.' } },
    voices: { fr: 's10-price.wav' },
  },
};

export function localizedLine(cue: DialogueCue, language: string, voiceLanguage = language) {
  function pick<T>(variants: Record<string, T>, locale: string) {
    return variants[locale] ?? variants[locale.split('-')[0]] ?? variants.fr;
  }
  return { ...pick(cue.subtitles, language), voice: pick(cue.voices, voiceLanguage) };
}

export function damascusLines(language: string, voiceLanguage?: string) {
  return {
    plea: localizedLine(dialogue.plea, language, voiceLanguage),
    warning: localizedLine(dialogue['step-back'], language, voiceLanguage),
    price: localizedLine(dialogue.price, language, voiceLanguage),
    purse: localizedLine(dialogue.purse, language, voiceLanguage),
    flame: localizedLine(dialogue.flame, language, voiceLanguage),
    banished: localizedLine(dialogue.banished, language, voiceLanguage),
    guards: localizedLine(dialogue.guards, language, voiceLanguage),
    knot: localizedLine(dialogue.knot, language, voiceLanguage),
  };
}

// The French durations also let the animation run without Web Audio or with muted sound.
export function shotTiming(warning = 5.148, price = 3.649) {
  const { lead, pause, hold, fadeOut } = damascusShot;
  const priceAt = lead + warning + pause;
  return { warningAt: lead, smileAt: priceAt - pause / 2, priceAt, duration: priceAt + price + hold + fadeOut };
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
function ease(x: number) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

export function shadowPose(seconds: number, reducedMotion: boolean) {
  const { sway, lift, opacity } = damascusShot.effects.shadow;
  const t = reducedMotion ? 0 : seconds;
  const reach = ease((t - 1.65) / 1.45) - ease((t - 3.52) / 1.32);
  return {
    tilt: sway * Math.sin(t * 1.84) + 0.016 * Math.sin(t * 3.2),
    rise: 10 * Math.sin(2.4 * t) + 17 * reach,
    head: 0.08 * Math.sin(t * 2.67) + reach * 0.09,
    arm: lift * (Math.sin(t * 2.2) * 0.54 + reach),
    opacity: opacity + 0.038 * Math.sin(t * 6.7) + 0.022 * Math.sin(t * 13.6),
  };
}

export function sampleShot(seconds: number, reducedMotion: boolean, timing = shotTiming()) {
  const { fadeIn, fadeOut, camera } = damascusShot;
  const { warningAt, priceAt, duration, smileAt } = timing;
  const { blinkAt, blinkDuration } = damascusShot.acting;
  const push = ease((seconds - smileAt + 0.36) / 0.82);
  const zoom = 1 + (camera.zoom - 1) * ease(seconds / duration) + (camera.closeZoom - camera.zoom) * push;
  return {
    zoom: reducedMotion ? 1 : zoom,
    smiling: seconds >= smileAt,
    blinking: !reducedMotion && [warningAt + blinkAt, smileAt].some(at => Math.abs(seconds - at) < blinkDuration / 2),
    shadow: shadowPose(seconds, reducedMotion),
    opacity: Math.min(clamp(seconds / fadeIn), clamp((duration - seconds) / fadeOut)),
    line: seconds < warningAt || seconds >= duration ? null : seconds < priceAt ? 'warning' as const : 'price' as const,
    finished: seconds >= duration,
  };
}
