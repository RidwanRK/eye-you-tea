// @ts-check
// Player names and chat lines come from strangers, so they are cleaned before use.
export const NAME_MAX = 18, CHAT_MAX = 140;

// Control characters, text-direction tricks and characters nobody sees (a name of them would look like none) become
// spaces; the joiners Bengali needs (U+200C, U+200D) stay.
const TRICKS = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u2800\u3164\uffa0\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
/** @param {unknown} s @param {number} max characters @returns {string} */
function clean(s, max) {
  const t = (typeof s === 'string' ? s.slice(0, Math.max(200, max * 4)) : '').normalize('NFC').replace(TRICKS, ' ')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1') // no towers of stacked accents; Bengali never needs more than three in a row
    .replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, max).join('').trim();
}

/** @param {unknown} s anything that arrived as a name @returns {string} at most NAME_MAX characters, maybe empty */
export const cleanName = s => clean(s, NAME_MAX);
/** @param {unknown} s anything that arrived as a chat line @returns {string} at most CHAT_MAX characters, maybe empty */
export const cleanText = s => clean(s, CHAT_MAX);
