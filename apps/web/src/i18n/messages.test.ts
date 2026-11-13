import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import hi from '../../messages/hi.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out[path] = value;
    else Object.assign(out, flatten(value, path));
  }
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('message catalogues', () => {
  const english = flatten(en);
  const hindi = flatten(hi);

  it('have the same keys in every language', () => {
    expect(Object.keys(hindi).sort()).toEqual(Object.keys(english).sort());
  });

  it('use the same placeholders in every language', () => {
    for (const [key, text] of Object.entries(english)) {
      expect(placeholders(hindi[key] ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('have no empty strings', () => {
    for (const [key, text] of [...Object.entries(english), ...Object.entries(hindi)]) {
      expect(text.trim().length, key).toBeGreaterThan(0);
    }
  });

  it('actually translate: Hindi differs from English for visible text', () => {
    const same = Object.keys(english).filter((key) => english[key] === hindi[key]);
    // Brand names and the like may match; a whole untranslated catalogue must not.
    expect(same.length).toBeLessThan(Object.keys(english).length / 5);
  });
});
