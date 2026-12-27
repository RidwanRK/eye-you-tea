// Who a player can be, and what they wear. A choice travels in the same byte as the colour of their shirt (shared/protocol.js),
// as look x COLOURS + colour, so the server need not know about it; a new look goes at the end of the list. The man (the student) is always loaded; the woman
// is loaded when somebody who looks like that turns up. models/README.md says where they come from.
// Each look has one outfit per colour, and its main colour is that of SHIRTS in src/others.js, so that a name tag and a dot on
// the minimap go with the clothes. src/outfits.js makes them:
//   top, legs, shoes   colours; left out: as the model came
//   print              [pattern, colour]: check, stripe, bands, flowers, dots, jersey or placket (embroidery down the front)
//   gown               how far down a panjabi or kameez reaches (m above the ground); sleeves: the woman's arms are covered
//   cap, topi, glasses, pack, orna, hijab   worn on top, in that colour
export const COLOURS = 9;
export const LOOKS = [ // file: in models/; who: whose way of walking (src/motion.js)
  { file: 'student', who: 'm', name: 'Man', outfits: [
    { name: 'Blue shirt and jeans' },
    { name: 'Cream panjabi and topi', top: '#e6e2d8', legs: '#e9e7e0', shoes: '#6b4426', print: ['placket', '#b08a3c'], gown: 0.6, topi: '#f4f2ec' },
    { name: 'Green check shirt and chinos', top: '#3f8f5b', legs: '#a88d62', shoes: '#5a3a22', print: ['check', '#e8efe4'] },
    { name: 'Mustard stripes and backpack', top: '#d9a53a', legs: '#3d5878', shoes: '#d8d6d0', print: ['bands', '#5b3a1e'], pack: '#2f3b4a' },
    { name: 'Maroon panjabi', top: '#8e2f3c', legs: '#e6e2d8', shoes: '#4a2c1a', print: ['placket', '#dcb55c'], gown: 0.6 },
    { name: 'Purple striped shirt and glasses', top: '#7a5fb0', legs: '#3a3c42', print: ['stripe', '#e9e4f4'], glasses: '#17181a' },
    { name: 'Orange jersey and cap', top: '#e07b39', legs: '#23252a', shoes: '#e4e4e2', print: ['jersey', '#26324a'], cap: '#26324a' },
    { name: 'Teal shirt, chinos and backpack', top: '#2e8f95', legs: '#c2b08c', shoes: '#6b4426', pack: '#7a4a2a', glasses: '#4a2f1c' },
    { name: 'Pink shirt and navy trousers', top: '#d982a5', legs: '#2a3550', shoes: '#3b2417', print: ['dots', '#fbeef4'] },
  ] },
  { file: 'tshirt', who: 'f', name: 'Woman', outfits: [
    { name: 'Grey T-shirt and jeans' },
    { name: 'Cream kameez with a red orna', top: '#e6e2d8', legs: '#a8323c', sleeves: true, print: ['flowers', '#b5404a'], gown: 0.58, orna: '#b5303c' },
    { name: 'Green kameez and hijab', top: '#3f8f5b', legs: '#ece8dc', sleeves: true, print: ['placket', '#e8cf86'], gown: 0.55, hijab: '#e9e1cd' },
    { name: 'Mustard stripes and backpack', top: '#d9a53a', legs: '#2c2e34', shoes: '#d8d6d0', print: ['bands', '#fff3d6'], pack: '#8a3b32' },
    { name: 'Maroon kameez with a gold orna', top: '#8e2f3c', legs: '#d9b566', sleeves: true, print: ['dots', '#e6c26a'], gown: 0.55, orna: '#d9b04e' },
    { name: 'Purple kameez and hijab', top: '#7a5fb0', legs: '#2e2a3a', sleeves: true, print: ['flowers', '#dccff2'], gown: 0.62, hijab: '#4b3a72' },
    { name: 'Orange T-shirt and cap', top: '#e07b39', shoes: '#e4e4e2', print: ['jersey', '#f7efe2'], cap: '#f1ece2' },
    { name: 'Teal T-shirt, glasses and backpack', top: '#2e8f95', legs: '#b9a47c', glasses: '#22201f', pack: '#3a3f58' },
    { name: 'Pink kameez and hijab', top: '#d982a5', legs: '#f0e6e6', sleeves: true, print: ['stripe', '#f6d3e0'], gown: 0.58, hijab: '#7d3a55' },
  ] },
];
export const lookOf = shirt => Math.floor((shirt || 0) / COLOURS) % LOOKS.length;
export const dressed = (look, colour) => look * COLOURS + colour % COLOURS;
