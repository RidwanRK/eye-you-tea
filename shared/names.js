// @ts-check
// Player names come from strangers, so they are cleaned before use.
export const NAME_MAX = 18;
/** @param {unknown} s anything that arrived as a name @returns {string} at most NAME_MAX characters, maybe empty */
export function cleanName(s) {
  // drop control characters and text-direction tricks, keep the joiners Bengali needs
  const t = (typeof s === 'string' ? s.slice(0, 200) : '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, NAME_MAX).join('').trim();
}
