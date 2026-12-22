# Models

`student.glb` is the student character: a Microsoft Rocketbox avatar (MIT licence).

It is made from `student.gltf` and its five textures (`student_0.jpg` … `student_4.png`), which are in the git history up
to commit `5745c0c`. To make it again from those files, with [glTF Transform](https://gltf-transform.dev):

```
npx @gltf-transform/cli@4.5.1 optimize student.gltf student.glb --compress meshopt --texture-compress webp --simplify false --instance false
```

That merges vertices that are the same in every respect, compresses the geometry (meshopt) and turns the textures into
WebP: 2.64 MB becomes 426 KB, and 22,092 vertices become 4,705, with the same 7,364 triangles. Simplifying is turned off
so the shape does not change. The game loads it with three.js's meshopt decoder (`src/character.js`).
