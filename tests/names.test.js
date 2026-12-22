// Player names come from strangers (shared/names.js).
import { describe, it, expect } from 'vitest';
import { cleanName, cleanText, NAME_MAX, CHAT_MAX } from '../shared/names.js';

describe('cleanName', () => {
  it('keeps ordinary names, in English and in Bengali', () => {
    expect(cleanName('Ridwan')).toBe('Ridwan');
    expect(cleanName('রিদওয়ান')).toBe('রিদওয়ান');
    expect(cleanName('ক্ষ\u200dা')).toBe('ক্ষ\u200dা'); // the joiner Bengali needs stays
  });

  it('removes control characters and text-direction tricks', () => {
    expect(cleanName('a\u202eb\u0000c\u200bd')).toBe('a b c d');
    expect(cleanName('  lots   of   space  ')).toBe('lots of space');
  });

  it(`cuts at ${NAME_MAX} characters, counting characters, not bytes`, () => {
    expect(Array.from(cleanName('😀'.repeat(40))).length).toBe(NAME_MAX);
    expect(cleanName('x'.repeat(100)).length).toBe(NAME_MAX);
  });

  it('turns anything that is not text into nothing', () => {
    for (const v of [null, undefined, 42, {}, ['a']]) expect(cleanName(v)).toBe('');
  });
});

describe('cleanText', () => {
  it('keeps a chat line as written, in English and in Bengali, and any words', () => {
    expect(cleanText('কেমন আছো? see you at the CDS, damn it')).toBe('কেমন আছো? see you at the CDS, damn it');
  });
  it(`removes the same tricks as names, and cuts at ${CHAT_MAX} characters`, () => {
    expect(cleanText('a\u202eb\n\nc')).toBe('a b c');
    expect(Array.from(cleanText('😀'.repeat(400))).length).toBe(CHAT_MAX);
  });
  it('flattens towers of stacked accents', () => {
    expect(cleanText('a' + '\u0301'.repeat(40))).toBe('\u00e1' + '\u0301'.repeat(3)); // a and the first accent become one letter, á
  });
});
