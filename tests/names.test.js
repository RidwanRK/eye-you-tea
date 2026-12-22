// Player names come from strangers (shared/names.js).
import { describe, it, expect } from 'vitest';
import { cleanName, NAME_MAX } from '../shared/names.js';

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
