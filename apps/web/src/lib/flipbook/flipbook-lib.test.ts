import { describe, expect, it } from 'vitest';
import { bookShift, leafZ, leavesOf, nextFlipped, pageLabel } from './book';
import { chordFrequencies, midiToHz, PROGRESSIONS } from './sound';

const page = (id: string) => ({ id, type: 'text' as const, heading: id, body: '' });
const blank = { id: '__back', type: 'blank' as const };

describe('book layout', () => {
  const pages = [page('1'), page('2'), page('3'), blank];

  it('pairs pages into leaves on a spread, one per leaf on a phone', () => {
    expect(leavesOf(pages, 'double')).toHaveLength(2);
    const single = leavesOf(pages, 'single');
    expect(single).toHaveLength(3); // the padding blank is dropped
    expect(single.every((leaf) => leaf.back === null)).toBe(true);
  });

  it('keeps the page index inside the book', () => {
    expect(nextFlipped(0, 2, -1)).toBe(0);
    expect(nextFlipped(2, 2, 1)).toBe(2);
    expect(nextFlipped(1, 2, 1)).toBe(2);
  });

  it('centres the cover and back cover on a spread only', () => {
    expect(bookShift(0, 2, 'double')).toBe(-25);
    expect(bookShift(1, 2, 'double')).toBe(0);
    expect(bookShift(2, 2, 'double')).toBe(25);
    expect(bookShift(0, 2, 'single')).toBe(0);
  });

  it('stacks turned leaves upward and the rest downward, with the turning leaf on top', () => {
    expect(leafZ(0, 0, 3, false)).toBeGreaterThan(leafZ(1, 0, 3, false));
    expect(leafZ(0, 1, 3, false)).toBeLessThan(leafZ(1, 1, 3, false) + 3);
    expect(leafZ(1, 0, 3, true)).toBeGreaterThan(leafZ(0, 0, 3, false));
  });

  it('labels the visible pages', () => {
    expect(pageLabel(0, 2, 4, 'double')).toContain('Cover');
    expect(pageLabel(1, 3, 6, 'double')).toBe('Pages 2–3 of 6');
    expect(pageLabel(3, 3, 6, 'double')).toBe('Back cover');
    expect(pageLabel(0, 4, 4, 'single')).toBe('Page 1 of 4');
  });
});

describe('sound', () => {
  it('converts MIDI notes to frequencies', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });

  it('loops every progression and never returns an empty chord', () => {
    for (const track of Object.keys(PROGRESSIONS) as (keyof typeof PROGRESSIONS)[]) {
      const length = PROGRESSIONS[track].length;
      expect(chordFrequencies(track, 0)).toEqual(chordFrequencies(track, length));
      expect(chordFrequencies(track, -1).length).toBeGreaterThan(0);
    }
  });
});

import { pickVoice } from './welcome';

describe('welcome voice', () => {
  const voices = [
    { lang: 'en-US', name: 'Alex' },
    { lang: 'en-IN', name: 'Rishi' },
    { lang: 'en-IN', name: 'Microsoft Neerja Online (Natural) - English (India)' },
    { lang: 'hi-IN', name: 'Lekha' },
  ];

  it('prefers an exact language match, and a natural-sounding voice among them', () => {
    expect(pickVoice(voices, 'en-IN')?.name).toContain('Natural');
    expect(pickVoice(voices, 'hi-IN')?.name).toBe('Lekha');
  });

  it('falls back to the same base language, then to nothing', () => {
    expect(pickVoice([{ lang: 'en-GB', name: 'Daniel' }], 'en-IN')?.name).toBe('Daniel');
    expect(pickVoice([{ lang: 'fr-FR', name: 'Thomas' }], 'hi-IN')).toBeNull();
  });
});
