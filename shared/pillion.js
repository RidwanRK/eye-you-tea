// @ts-check
// Riding on the back of someone else's motorbike: what the game (src/modes/pillion.js) and the server (server/room.js)
// both go by. A motorbike takes one passenger. The server says who rides with whom, and moves a passenger along with
// their driver, so a passenger's own game has nothing to send meanwhile.
export const PILLION = {
  reach: 2.2,   // m from the middle of the motorbike to get on
  slow: 1.5,    // m/s: it has to be (almost) standing to get on
  off: 3,       // m/s: and no faster than this to get off, as for the driver (shared/sim.js)
  // what the server allows on top, as where it has the two of them may be a step behind what they see
  reachSlack: 2.5, slowSlack: 2.5,
  gap: 500,     // ms between two times of getting on, per player: each is told to everyone here
};
