// Quality presets (design doc, Technical design > Quality presets). players: how many other players are drawn at most
// (the nearest ones; everyone is on the minimap).
export const PRESETS = {
  low:    { name: 'Low',    cascades: 1, shadowSize: 1024, shadowFar: 140, ao: 0,   water: 0,    tex: '1k', far: 250, scale: 0.8, msaa: 0, players: 8 },
  medium: { name: 'Medium', cascades: 2, shadowSize: 2048, shadowFar: 260, ao: 0.5, water: 512,  tex: '1k', far: 420, scale: 1.0, msaa: 2, players: 16 },
  high:   { name: 'High',   cascades: 3, shadowSize: 2048, shadowFar: 420, ao: 1,   water: 1024, tex: '2k', far: 650, scale: 1.0, msaa: 4, players: 24 },
  ultra:  { name: 'Ultra',  cascades: 4, shadowSize: 4096, shadowFar: 650, ao: 1,   water: 2048, tex: '2k', far: 1100, scale: 1.0, msaa: 4, players: 24 },
};
export const ORDER = ['low', 'medium', 'high', 'ultra'];
export const lower = q => ORDER[Math.max(0, ORDER.indexOf(q) - 1)];
