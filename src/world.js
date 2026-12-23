// The campus, built from data/campus.json: what is drawn, and the collision world that goes with it.
// The game builds and draws it (main.js); scripts/export-collision.js builds it in Node only for its collision world, for
// the game server. Both go through here, so they cannot build it in a different order: the order matters, as
// col.storey() carries over from one builder to the next.
import { Batch } from './kit.js';
import { buildGround } from './ground.js';
import { buildBuildings } from './buildings.js';
import { buildFeatures, buildLamps } from './features.js';
import { buildFans } from './cds.js';
import { buildInteriors } from './interiors.js';
import { buildVegetation } from './vegetation.js';
import { buildGarden } from './garden.js';
import { Cats } from './cats.js';
import { Fish } from './fish.js';
import { buildBridge } from './bridge.js';

// col: an empty Collision, filled in here. M: the materials. step(f): called between the slow parts, f = how far the
// loading has got (0..1). draw = false: only what the collision world needs (no batching, fans, cats or fish).
export async function buildWorld(data, col, M, { step = async () => {}, draw = true, still = false } = {}) {
  const batch = new Batch(100), w = {};
  buildGround(data, batch, col); await step(0.58);
  w.occluders = buildBuildings(data, batch, col); await step(0.7);
  col.addOccluders(w.occluders);
  buildFeatures(data, batch, col); await step(0.76);
  buildBridge(batch, col); // the glass bridge's decks and steelwork, cafeteria roof to auditorium roof
  if (draw) w.batch = batch.build(M);
  w.lamps = buildLamps(data, M, col);
  if (draw) w.fans = buildFans(data, M, still);
  w.rooms = buildInteriors(data, col, M);
  if (draw) { w.cats = new Cats(data, M, still); w.fish = new Fish(data, M, still); }
  w.vegetation = buildVegetation(data, M, col);
  w.garden = buildGarden(data, M, col);
  return w;
}
