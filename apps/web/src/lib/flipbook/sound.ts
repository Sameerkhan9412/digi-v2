import type { FlipbookMusic, FlipbookPageSound } from '@digimart/shared';

/*
 * Flipbook audio, generated in the browser with the Web Audio API: page-turn sounds are shaped
 * noise, and the built-in background tracks are slow generative chords. Nothing is downloaded
 * except an exporter's own music file, and nothing plays until the visitor interacts.
 */

export const midiToHz = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** Chord progressions as MIDI notes, one chord per step; steps loop. */
export const PROGRESSIONS: Record<'calm' | 'warm' | 'bright', number[][]> = {
  calm: [
    [57, 60, 64, 67],
    [53, 57, 60, 64],
    [55, 59, 62, 66],
    [52, 55, 59, 64],
  ],
  warm: [
    [48, 55, 60, 64],
    [53, 57, 60, 65],
    [55, 59, 62, 67],
    [48, 52, 55, 60],
  ],
  bright: [
    [62, 66, 69, 74],
    [59, 62, 66, 71],
    [55, 59, 62, 67],
    [57, 61, 64, 69],
  ],
};

export function chordFrequencies(track: 'calm' | 'warm' | 'bright', step: number): number[] {
  const chords = PROGRESSIONS[track];
  const chord = chords[((step % chords.length) + chords.length) % chords.length]!;
  return chord.map(midiToHz);
}

interface TurnShape {
  from: number;
  to: number;
  q: number;
  gain: number;
  duration: number;
  type: BiquadFilterType;
  thump: boolean;
}

export const TURN_SHAPES: Record<Exclude<FlipbookPageSound, 'none'>, TurnShape> = {
  paper: {
    from: 1600,
    to: 5600,
    q: 0.9,
    gain: 0.55,
    duration: 0.42,
    type: 'bandpass',
    thump: false,
  },
  soft: { from: 900, to: 2600, q: 0.4, gain: 0.35, duration: 0.5, type: 'lowpass', thump: false },
  book: { from: 700, to: 3200, q: 0.7, gain: 0.6, duration: 0.5, type: 'bandpass', thump: true },
};

const CHORD_SECONDS = 5;

export class FlipbookAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private element: HTMLAudioElement | null = null;
  private volume = 0.35;

  /** Creates the audio graph; call from a click or key press (browser autoplay rules). */
  private ensure(): { ctx: AudioContext; master: GainNode } | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.ctx) {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return { ctx: this.ctx, master: this.master! };
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const length = Math.floor(ctx.sampleRate * 0.6);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      this.noise = buffer;
    }
    return this.noise;
  }

  playTurn(kind: FlipbookPageSound): void {
    if (kind === 'none') return;
    const audio = this.ensure();
    if (!audio) return;
    const { ctx, master } = audio;
    const shape = TURN_SHAPES[kind];
    const now = ctx.currentTime;

    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = shape.type;
    filter.Q.value = shape.q;
    filter.frequency.setValueAtTime(shape.from, now);
    filter.frequency.exponentialRampToValueAtTime(shape.to, now + shape.duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(shape.gain, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + shape.duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(now);
    source.stop(now + shape.duration + 0.05);

    if (shape.thump) {
      const osc = ctx.createOscillator();
      const thump = ctx.createGain();
      osc.frequency.setValueAtTime(110, now + shape.duration * 0.6);
      osc.frequency.exponentialRampToValueAtTime(48, now + shape.duration * 0.6 + 0.14);
      thump.gain.setValueAtTime(0.0001, now + shape.duration * 0.6);
      thump.gain.exponentialRampToValueAtTime(0.5, now + shape.duration * 0.6 + 0.01);
      thump.gain.exponentialRampToValueAtTime(0.0001, now + shape.duration * 0.6 + 0.16);
      osc.connect(thump).connect(master);
      osc.start(now + shape.duration * 0.6);
      osc.stop(now + shape.duration * 0.6 + 0.2);
    }
  }

  startMusic(track: FlipbookMusic, volume: number, fileUrl?: string | null): void {
    this.stopMusic();
    this.volume = volume;
    if (track === 'none') return;
    if (track === 'custom') {
      if (!fileUrl || typeof Audio === 'undefined') return;
      const element = new Audio(fileUrl);
      element.loop = true;
      element.volume = volume;
      this.element = element;
      void element.play().catch(() => undefined);
      return;
    }
    const audio = this.ensure();
    if (!audio) return;
    this.step = 0;
    const play = () => this.playChord(track, audio.ctx, audio.master);
    play();
    this.musicTimer = setInterval(play, CHORD_SECONDS * 1000);
  }

  private playChord(track: 'calm' | 'warm' | 'bright', ctx: AudioContext, master: GainNode): void {
    const now = ctx.currentTime;
    const level = this.volume * 0.22;
    for (const [i, freq] of chordFrequencies(track, this.step).entries()) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (i - 1.5) * 4;
      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.value = track === 'bright' ? 2600 : 1400;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(level, now + 1.6);
      gain.gain.linearRampToValueAtTime(level * 0.7, now + CHORD_SECONDS - 1);
      gain.gain.linearRampToValueAtTime(0.0001, now + CHORD_SECONDS + 1.4);
      osc.connect(lowpass).connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + CHORD_SECONDS + 1.5);
    }
    if (track === 'bright') {
      // A soft pluck on the chord's top note, twice per chord.
      const top = chordFrequencies(track, this.step).at(-1)! * 2;
      for (const offset of [0.5, 2.6]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = top;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now + offset);
        gain.gain.exponentialRampToValueAtTime(this.volume * 0.12, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 1.2);
        osc.connect(gain).connect(master);
        osc.start(now + offset);
        osc.stop(now + offset + 1.3);
      }
    }
    this.step += 1;
  }

  setVolume(volume: number): void {
    this.volume = volume;
    if (this.element) this.element.volume = volume;
  }

  stopMusic(): void {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    if (this.element) {
      this.element.pause();
      this.element = null;
    }
  }

  dispose(): void {
    this.stopMusic();
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close();
    this.ctx = null;
    this.master = null;
  }
}
