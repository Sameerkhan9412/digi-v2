import type { FlipbookWelcomeLanguage } from '@digimart/shared';

/** The best installed voice for a language: exact match first, then the same base language. */
export function pickVoice(
  voices: readonly { lang: string; name: string }[],
  language: FlipbookWelcomeLanguage,
): { lang: string; name: string } | null {
  const base = language.split('-')[0]!.toLowerCase();
  const exact = voices.filter(
    (v) => v.lang.replace('_', '-').toLowerCase() === language.toLowerCase(),
  );
  const loose = voices.filter((v) => v.lang.toLowerCase().startsWith(base));
  // Natural-sounding voices usually say so in their name (Google, Microsoft "Online", Neural).
  const rank = (v: { name: string }) => (/natural|neural|online|google/i.test(v.name) ? 0 : 1);
  const pool = exact.length > 0 ? exact : loose;
  return [...pool].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

let current: HTMLAudioElement | null = null;

/** Stops a welcome that is still playing. */
export function stopWelcome(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  if (current) {
    current.pause();
    current = null;
  }
}

/**
 * Plays the welcome: the exporter's recording when there is one, else the browser's voice.
 * Must be called from a tap or key press (browsers block sound before that). Never throws:
 * a device without a voice just stays silent.
 */
export function playWelcome(options: {
  message: string;
  language: FlipbookWelcomeLanguage;
  audioUrl?: string | null;
}): void {
  if (typeof window === 'undefined') return;
  stopWelcome();
  if (options.audioUrl) {
    const element = new Audio(options.audioUrl);
    current = element;
    void element.play().catch(() => undefined);
    return;
  }
  if (!('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;
  const utterance = new SpeechSynthesisUtterance(options.message);
  utterance.lang = options.language;
  const voice = pickVoice(synth.getVoices(), options.language);
  if (voice) utterance.voice = synth.getVoices().find((v) => v.name === voice.name) ?? null;
  utterance.rate = 0.95;
  synth.speak(utterance);
}
