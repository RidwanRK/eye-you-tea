// Who a player can be. A choice travels in the same byte as the colour of their shirt (shared/protocol.js), as
// look x COLOURS + colour, so the server need not know about it; a new look goes at the end of the list. The man (the student) is always loaded; the woman
// is loaded when somebody who looks like that turns up. models/README.md says where they come from.
export const COLOURS = 9; // SHIRTS in src/others.js. Only the student's shirt is dyed; for the woman it is the colour of her name
export const LOOKS = [ // file: in models/; who: whose way of walking (src/motion.js)
  { file: 'student', who: 'm', name: 'Man' },
  { file: 'tshirt', who: 'f', name: 'Woman' },
];
export const lookOf = shirt => Math.floor((shirt || 0) / COLOURS) % LOOKS.length;
export const dressed = (look, colour) => look * COLOURS + colour % COLOURS;
