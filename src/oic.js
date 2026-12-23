// The 57 member states of the Organisation of Islamic Cooperation, whose flags fly on the poles along the main road.
// Bangladesh, the host, nearest the main gate, then the rest alphabetically. Each flag's place in the list is its cell
// in data/oic-flags.webp, which scripts/make-flags.js draws from these ISO 3166 codes.
export const OIC = [
  ['bd', 'Bangladesh'], ['af', 'Afghanistan'], ['al', 'Albania'], ['dz', 'Algeria'], ['az', 'Azerbaijan'], ['bh', 'Bahrain'],
  ['bj', 'Benin'], ['bn', 'Brunei'], ['bf', 'Burkina Faso'], ['cm', 'Cameroon'], ['td', 'Chad'], ['km', 'Comoros'],
  ['ci', "Côte d'Ivoire"], ['dj', 'Djibouti'], ['eg', 'Egypt'], ['ga', 'Gabon'], ['gm', 'Gambia'], ['gn', 'Guinea'],
  ['gw', 'Guinea-Bissau'], ['gy', 'Guyana'], ['id', 'Indonesia'], ['ir', 'Iran'], ['iq', 'Iraq'], ['jo', 'Jordan'],
  ['kz', 'Kazakhstan'], ['kw', 'Kuwait'], ['kg', 'Kyrgyzstan'], ['lb', 'Lebanon'], ['ly', 'Libya'], ['my', 'Malaysia'],
  ['mv', 'Maldives'], ['ml', 'Mali'], ['mr', 'Mauritania'], ['ma', 'Morocco'], ['mz', 'Mozambique'], ['ne', 'Niger'],
  ['ng', 'Nigeria'], ['om', 'Oman'], ['pk', 'Pakistan'], ['ps', 'Palestine'], ['qa', 'Qatar'], ['sa', 'Saudi Arabia'],
  ['sn', 'Senegal'], ['sl', 'Sierra Leone'], ['so', 'Somalia'], ['sd', 'Sudan'], ['sr', 'Suriname'], ['sy', 'Syria'],
  ['tj', 'Tajikistan'], ['tg', 'Togo'], ['tn', 'Tunisia'], ['tr', 'Türkiye'], ['tm', 'Turkmenistan'], ['ug', 'Uganda'],
  ['ae', 'United Arab Emirates'], ['uz', 'Uzbekistan'], ['ye', 'Yemen'],
];
// the atlas: COLS x ROWS cells of CELL_W x CELL_H pixels, every flag drawn at 3:2 as flags made for one row of poles are
export const FLAG_COLS = 8, FLAG_ROWS = 8, FLAG_W = 192, FLAG_H = 128;
