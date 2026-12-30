// Gives a person of the game (scripts/people.js, after meshopt) the face of the original at full sharpness: see models/README.md.
//   node scripts/faces.js <folder with the avatar's *_head_color, _normal and _specular .tga> <models/name.glb>
// It replaces the head's two textures and adds a third, which src/skin.js reads: red: how much a spot is skin, green: how
// rough it is, blue: how much it is the eye. Pores are too fine for the avatar's normal map: they are taken from its colours.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp'; // comes with wrangler

const [dir, file] = process.argv.slice(2), COLOUR = 1536, FINE = 1024, PORES = 1.6;
const clamp = (v, a = 0, b = 255) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
function tga(name) { // uncompressed, as Rocketbox has them
  const b = fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(f => f.endsWith(name + '.tga')))), width = b.readUInt16LE(12), height = b.readUInt16LE(14), channels = b[16] / 8;
  if (b[2] !== 2) throw new Error(`${name}: a kind of .tga this does not read`);
  const d = Buffer.from(b.subarray(18 + b[0], 18 + b[0] + width * height * channels)); for (let i = 0; i < d.length; i += channels) [d[i], d[i + 2]] = [d[i + 2], d[i]];
  const img = sharp(d, { raw: { width, height, channels } }); return b[17] & 32 ? img : img.flip();
}
const raw = async (img, size) => sharp(await img.removeAlpha().png().toBuffer()).resize(size, size).raw().toBuffer();
const grey = (data, size, blur) => { const s = sharp(data, { raw: { width: size, height: size, channels: 1 } }); return (blur ? s.blur(blur) : s).extractChannel(0).raw().toBuffer(); };

const N = FINE, big = tga('head_color'), colour = await raw(big.clone(), N), normal = await raw(tga('head_normal'), N), shine = await raw(tga('head_specular'), N);
// the eye is a disc of its own at the foot of the sheet, the same on all of them
const eye = (x, y) => 1 - smooth(0.066, 0.076, Math.hypot(x / N - 0.263, y / N - 0.932));
const lum = Buffer.alloc(N * N), skin = Buffer.alloc(N * N);
for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
  const r = colour[i * 3], g = colour[i * 3 + 1], b = colour[i * 3 + 2]; lum[i] = 0.3 * r + 0.6 * g + 0.1 * b;
  skin[i] = 255 * smooth(105, 150, r) * smooth(12, 34, r - b) * (y < N * 0.8 ? 1 : 0);
}
const soft = await grey(skin, N, 2), low = await grey(lum, N, 3), out = Buffer.from(normal), kinds = Buffer.alloc(N * N * 3), at = (x, y) => clamp(y, 0, N - 1) * N + clamp(x, 0, N - 1), fine = (x, y) => clamp(lum[at(x, y)] - low[at(x, y)], -12, 12);
for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
  const k = soft[i] / 255, e = eye(x, y), s = shine[i * 3] / 255;
  out[i * 3] = clamp(normal[i * 3] - (fine(x + 1, y) - fine(x - 1, y)) * PORES * k); out[i * 3 + 1] = clamp(normal[i * 3 + 1] + (fine(x, y + 1) - fine(x, y - 1)) * PORES * k); // green goes up, rows go down
  kinds[i * 3] = soft[i] * (1 - e); kinds[i * 3 + 1] = clamp(255 * (e * 0.1 + (1 - e) * (0.68 - 0.4 * Math.sqrt(s) * (0.4 + 0.6 * k)))); kinds[i * 3 + 2] = 255 * e;
}
const webp = (data, quality) => sharp(data, { raw: { width: N, height: N, channels: 3 } }).webp({ quality, smartSubsample: true, effort: 6 }).toBuffer();
const pictures = { map: await sharp(await big.removeAlpha().png().toBuffer()).resize(COLOUR, COLOUR).webp({ quality: 82, smartSubsample: true, effort: 6 }).toBuffer(), normal: await webp(out, 88), kinds: await webp(kinds, 86) };

// into the .glb: every part of it is copied over, but for those pictures
const b = fs.readFileSync(file), n = b.readUInt32LE(12), json = JSON.parse(b.toString('utf8', 20, 20 + n)), bin = b.subarray(28 + n), head = json.materials.find(m => m.name === 'head'), pbr = head.pbrMetallicRoughness;
const source = t => { const { extensions, source: s } = json.textures[t.index]; return extensions?.EXT_texture_webp?.source ?? s; }, fresh = new Map([[source(pbr.baseColorTexture), pictures.map], [source(head.normalTexture), pictures.normal]]);
if (pbr.metallicRoughnessTexture) fresh.set(source(pbr.metallicRoughnessTexture), pictures.kinds);
else {
  json.bufferViews.push({ buffer: 0, byteLength: 0 }); json.images.push({ mimeType: 'image/webp', bufferView: json.bufferViews.length - 1 }); fresh.set(json.images.length - 1, pictures.kinds);
  json.textures.push({ ...json.textures[pbr.baseColorTexture.index], extensions: { EXT_texture_webp: { source: json.images.length - 1 } } }); pbr.metallicRoughnessTexture = { index: json.textures.length - 1 };
}
pbr.roughnessFactor = 1; pbr.metallicFactor = 0;
const parts = []; let size = 0; const put = d => { const from = size, pad = (4 - (d.length % 4)) % 4; parts.push(d, Buffer.alloc(pad)); size += d.length + pad; return from; };
json.bufferViews.forEach((v, i) => {
  const im = json.images.findIndex(x => x.bufferView === i), packed = v.extensions?.EXT_meshopt_compression;
  if (fresh.has(im)) { v.byteOffset = put(fresh.get(im)); v.byteLength = fresh.get(im).length; } else if (packed) packed.byteOffset = put(bin.subarray(packed.byteOffset || 0, (packed.byteOffset || 0) + packed.byteLength));
  else v.byteOffset = put(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength));
});
json.buffers[0].byteLength = size;
let text = Buffer.from(JSON.stringify(json)); text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
const h = Buffer.alloc(20), h2 = Buffer.alloc(8); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + text.length + size, 8); h.writeUInt32LE(text.length, 12); h.writeUInt32LE(0x4e4f534a, 16); h2.writeUInt32LE(size, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(file, Buffer.concat([h, text, h2, ...parts])); console.log(file, Object.entries(pictures).map(([k, p]) => `${k} ${(p.length / 1024).toFixed(0)} KB`).join(', '));
