# Models and movement

The people are avatars of [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) (MIT licence), and they
move by its motion capture, which was recorded for the very same skeleton.

| File | Rocketbox avatar |
|---|---|
| `student.glb` | `Male_Adult_08` |
| `tshirt.glb` | `Female_Adult_08` |
| `faces.webp` | their faces side by side, in the order of `src/looks.js`, for the start screen |
| `outfits.webp` | the outfits of `src/looks.js` as they look in the game, 80 x 168 px each, a row per person, for the start screen and the pause menu |
| `motion.bin` | the recordings listed in `scripts/motion.js`, and those of Mixamo listed in `scripts/mixamo.js` |

## A person

Put `Export/<avatar>_facial.fbx` and the colour and normal `.tga` files of `Textures/` in one folder, then:

```
node scripts/people.js <folder> raw.glb
npx @gltf-transform/cli@4.5.1 meshopt raw.glb models/<name>.glb --level medium
node scripts/faces.js <folder> models/<name>.glb
```

The last step needs the head's `_specular.tga` as well. It puts in sharper pictures of the face, with pores, and one that tells skin and eyes
apart and says how they shine, for `src/skin.js`.

Add it at the end of `LOOKS` in `src/looks.js`, and its face to `faces.webp` (104 x 120 px each).

## Clothes

Each person has nine outfits, listed in `LOOKS`; `src/outfits.js` makes them in the browser out of the avatar's own texture and
shape, so they add no downloads but their pictures. A new person needs a line in `SHEETS` there (which part of the texture is what),
and after a change to an outfit its picture in `outfits.webp` has to be made again.

## Movement

Put the `.fbx` files named in `CLIPS` (from `Assets/Animations`) in one folder, then `node scripts/motion.js <folder>`.
`src/motion.js` reads the result; `src/character.js` mixes the clips to the speed someone moves at and keeps their feet
where they come down.

Jumps, blows, running with a weapon, climbing, sitting on a seat, dancing, being knocked out, getting up, penalty kicks, the keeper's saves, casting a line and losing come from [Mixamo](https://www.mixamo.com), whose skeleton is another one: `node scripts/mixamo.js <folder>` fits the
files named in its `CLIPS` to ours and puts them into `motion.bin`, leaving the rest as it is. Download them as FBX Binary,
30 fps, no keyframe reduction, In Place where there is the choice. `scripts/motion.js` writes the file afresh, so run
`scripts/mixamo.js` after it. The `.fbx` files themselves stay out of the repository.
