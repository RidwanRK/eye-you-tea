# Models and movement

The people are avatars of [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT licence), and they
move by its motion capture, which was recorded for the very same skeleton.

| File | Rocketbox avatar |
|---|---|
| `student.glb` | `Male_Adult_08` |
| `tshirt.glb` | `Female_Adult_08` |
| `faces.webp` | their faces side by side, in the order of `src/looks.js`, for the start screen |
| `motion.bin` | the recordings listed in `scripts/motion.js` |

## A person

Put `Export/<avatar>_facial.fbx` and the colour and normal `.tga` files of `Textures/` in one folder, then:

```
node scripts/people.js <folder> raw.glb
npx @gltf-transform/cli@4.5.1 meshopt raw.glb models/<name>.glb --level medium
```

Add it at the end of `LOOKS` in `src/looks.js`, and its face to `faces.webp` (104 x 120 px each).

## Movement

Put the `.fbx` files named in `CLIPS` (from `Assets/Animations`) in one folder, then `node scripts/motion.js <folder>`.
`src/motion.js` reads the result; `src/character.js` mixes the clips to the speed someone moves at and keeps their feet
where they come down.
