// Makes a person of the game (a .glb) out of a Microsoft Rocketbox avatar (MIT licence): see models/README.md.
//   node scripts/people.js <folder with the avatar's *_facial.fbx and its .tga textures> <out.glb>
// Only the finest body of the avatar is kept, with its bones as they are when it stands at rest, and three materials: body, head and hair.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import sharp from 'sharp'; // comes with wrangler

globalThis.window = globalThis; // FBXLoader looks for these while it loads textures; they are read here instead
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {} }) };
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
const { TGALoader } = await import('three/addons/loaders/TGALoader.js');

const [dir, out] = process.argv.slice(2), files = fs.readdirSync(dir), read = f => { const b = fs.readFileSync(path.join(dir, f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const fbx = new FBXLoader().parse(read(files.find(f => f.endsWith('.fbx'))), ''); let mesh; fbx.traverse(o => { if (o.isSkinnedMesh && /hipoly/.test(o.name)) mesh = o; });
const parts = [], add = b => { while (parts.reduce((n, p) => n + p.length, 0) % 4) parts.push(Buffer.alloc(1)); const at = parts.reduce((n, p) => n + p.length, 0); parts.push(b); views.push({ buffer: 0, byteOffset: at, byteLength: b.length }); return views.length - 1; };
const views = [], accessors = [], F32 = 5126, U16 = 5123, U32 = 5125;
const accessor = (array, type, componentType, extra = {}) => { const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]; accessors.push({ bufferView: add(Buffer.from(array.buffer, array.byteOffset, array.byteLength)), componentType, count: array.length / n, type, ...extra }); return accessors.length - 1; };

// bones: where the skin was bound to them
const place = mesh.bindMatrix;
const bones = mesh.skeleton.bones, world = mesh.skeleton.boneInverses.map(m => m.clone().invert()), nodes = [];
bones.forEach((b, i) => {
  const up = bones.indexOf(b.parent), m = up < 0 ? world[i].clone() : world[up].clone().invert().multiply(world[i]), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s);
  nodes.push({ name: b.name, translation: p.toArray(), rotation: q.toArray() });
});
bones.forEach((b, i) => { const up = bones.indexOf(b.parent); if (up >= 0) (nodes[up].children ??= []).push(i); });
const roots = bones.map((b, i) => i).filter(i => bones.indexOf(bones[i].parent) < 0); if (roots.length !== 1) throw new Error('more than one root bone: ' + roots.map(i => bones[i].name));

// the skin, one part per material
const g = mesh.geometry, mats = [].concat(mesh.material), kinds = ['body', 'head', 'opacity'], A = g.attributes, primitives = [], used = [];
for (const kind of kinds) {
  const id = mats.findIndex(m => m.name.endsWith(kind)); if (id < 0) continue;
  const list = g.groups.filter(x => x.materialIndex === id).flatMap(x => Array.from({ length: x.count }, (_, i) => x.start + i)), n = list.length;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), joints = new Uint16Array(n * 4), weights = new Float32Array(n * 4), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(place);
  list.forEach((j, i) => {
    v.fromBufferAttribute(A.position, j).applyMatrix4(place).toArray(pos, i * 3); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
    v.fromBufferAttribute(A.normal, j).applyMatrix3(nm).normalize().toArray(nor, i * 3); uv[i * 2] = A.uv.getX(j); uv[i * 2 + 1] = 1 - A.uv.getY(j);
    let sum = 0; for (let k = 0; k < 4; k++) sum += A.skinWeight.array[j * 4 + k]; for (let k = 0; k < 4; k++) { const w = A.skinWeight.array[j * 4 + k] / sum; weights[i * 4 + k] = w; joints[i * 4 + k] = w ? A.skinIndex.array[j * 4 + k] : 0; }
  });
  primitives.push({ attributes: { POSITION: accessor(pos, 'VEC3', F32, { min: lo.map(Math.fround), max: hi.map(Math.fround) }), NORMAL: accessor(nor, 'VEC3', F32), TEXCOORD_0: accessor(uv, 'VEC2', F32), JOINTS_0: accessor(joints, 'VEC4', U16), WEIGHTS_0: accessor(weights, 'VEC4', F32) }, indices: accessor(Uint32Array.from({ length: n }, (_, i) => i), 'SCALAR', U32), material: used.length });
  used.push(kind);
}

// textures: .tga to WebP
const images = [], textures = [], materials = [];
async function texture(name, size, quality) {
  const t = new TGALoader().parse(read(files.find(f => f.endsWith(name + '.tga')))), { width, height, data } = t;
  let img = sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } }).resize(size, size); if (!name.startsWith('opacity')) img = img.removeAlpha();
  images.push({ mimeType: 'image/webp', bufferView: add(await img.webp({ quality, alphaQuality: 90, effort: 6 }).toBuffer()) });
  textures.push({ extensions: { EXT_texture_webp: { source: images.length - 1 } } }); return { index: textures.length - 1 };
}
for (const kind of used) {
  const hair = kind === 'opacity', map = await texture(kind + '_color', hair ? 512 : 1024, 84);
  materials.push({ name: hair ? 'hair' : kind, pbrMetallicRoughness: { baseColorTexture: map, metallicFactor: 0, roughnessFactor: { body: 0.8, head: 0.6, opacity: 0.7 }[kind] }, ...(hair ? { alphaMode: 'MASK', alphaCutoff: 0.4, doubleSided: true } : { normalTexture: await texture(kind + '_normal', kind === 'head' ? 512 : 1024, 80) }) });
}

const inverse = new Float32Array(bones.length * 16); world.forEach((m, i) => m.clone().invert().toArray(inverse, i * 16));
nodes.push({ name: 'skin', mesh: 0, skin: 0 });
const skins = [{ joints: bones.map((_, i) => i), skeleton: roots[0], inverseBindMatrices: accessor(inverse, 'MAT4', F32) }], bin = Buffer.concat(parts);
const json = { asset: { version: '2.0', generator: 'scripts/people.js', copyright: 'Microsoft Rocketbox, MIT licence' }, extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'], scene: 0, scenes: [{ nodes: [roots[0], nodes.length - 1] }], nodes, meshes: [{ primitives }], skins, materials, textures, images, accessors, bufferViews: views, buffers: [{ byteLength: bin.length }] };
const pad = (b, c) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]), j = pad(Buffer.from(JSON.stringify(json)), 0x20), b = pad(bin, 0), h = Buffer.alloc(20), h2 = Buffer.alloc(8);
h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + b.length, 8); h.writeUInt32LE(j.length, 12); h.writeUInt32LE(0x4e4f534a, 16); h2.writeUInt32LE(b.length, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([h, j, h2, b])); console.log(out, used.join(), bones[roots[0]].name, (b.length / 1024).toFixed(0), 'KB before compression');
