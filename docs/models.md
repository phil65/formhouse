# Finished 3D models

A piece of furniture somebody owns is often there as a `.glb`, the file from which a shop's page shows it in 3D. A house names such a file as it names that of a [prop](props.md):

```json
{ "id": "sofa", "type": "custom", "from": "sofa.glb", "floor": "ground", "position": [2, 3], "rotation": 90, "product": { "brand": "Acme", "name": "Fjord" } }
```

It is drawn as the file has it, with its pictures, and stands on the floor in the middle of its place. `lift`, `stands`, `size`, `product`, `mass` and `as` work as for every custom piece, and `quantities` counts it.

**Why no `type: "model"`.** For the house a model differs from the file of a piece only in who makes the shape. With `from`, all that knows such pieces knows models, too: reading files, options with their checks and sliders, faults at the right place,
sizes for edits, counting. A type of its own would need each of these again.

## Options

| | |
| --- | --- |
| `turn` | 0, 90, 180 or 270: degrees against the clock until its front is in front. 0 is what glTF says (its front looks along +z), and many files don't keep to it. Whoever sees its back sets 180, and not the `rotation` of the thing: checks and edits go by where the front is |
| `scale` | 1 for metres, as glTF says. `0.01` for a file in centimetres, `0.001` for millimetres, `0.0254` for inches |

A model longer than 8 m or shorter than 2 cm is a warning, with the factors that would make a piece of furniture of it:

```
object "chair": the file "chair.glb" is 80 m long, so it is hardly in metres; set options.scale: 0.01 (centimetres) makes it 0.8 m, 0.0254 (inches) makes it 2.03 m
```

Nothing is changed by itself: a flagpole is 8 m long, too.

## The host

It does what it does for pictures: `filesOf` names the file with the kind `model`, `readFiles` hands in its bytes (no text), `fillProps` takes its size from them, and `setFiles` of a view shows it.
Reading the size is quick and needs no graphics (`readModel(bytes)`: size, triangles, color). The shapes and pictures are unpacked when something is built that shows them, which takes some tenths of a second. Until then a box
stands there. `materials.loaded()` waits for it, `materials.modelProblems` says why a model can't be shown.

```ts
import { fillProps, type House, readFiles } from 'formhouse'
import { HouseView } from 'formhouse/view'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'

declare const house: House
declare const read: (name: string) => Promise<Uint8Array | null>

const files = await readFiles(house, read)
const { house: full } = await fillProps(house, files, { read })
new HouseView(document.body, full, { files, modelDecoders: { draco: new DRACOLoader() } })
```

| In the file | |
| --- | --- |
| nothing packed, meshopt, `KHR_mesh_quantization`; JPEG, PNG, WebP, AVIF | works. A page with a Content-Security-Policy needs `wasm-unsafe-eval` for meshopt, and `blob:` for the pictures |
| Draco | the host hands in a `DRACOLoader`. It comes with three.js, but brings a WebAssembly file that only a host can serve. Its size is known without it |
| pictures in KTX2 | the host hands in a `KTX2Loader` that has seen the renderer |
| skeletons, instances | refused, with what to do instead |
| animations, lights, cameras, variants of colors | left out; of the variants it is the one the file begins with |

**Drawn without a graphics card**, by a host with [`Materials`](../src/build/types.ts) of its own: without `model` there it is a box in the color of its largest part. `loadModel(bytes)` works without a page, too, and gives the shapes with plain
colors. What has its color from a picture only is white then.

## Limits

50 MB, 500,000 triangles, pictures of 8192 pixels a side. Above that, and for a file that is broken or needs other files, there is an error at the thing that names it, with the reason, and a box of 0.5 m stands there. Pictures above 2048 pixels are drawn smaller.

Such files come from strangers. Nothing outside of a file is ever asked for, and what it says in words (names, `extras`) is dropped.

Ten chairs of one file share shapes and pictures. They leave the graphics card with the view, or when the file is another one, not when the last chair is taken away: it may come back.

## What a box gets wrong

- **A table**: a stool, a rug's edge or a robot has room under it, and the checks say it has none.
- **A sofa with a corner, a round table**: where it isn't, there is still the box.
- **What stands on it** stands as high as the highest point: right for a table or a sideboard, wrong for a sofa with its back.

A height map from above (some 32 x 32 fields, each with the lowest and the highest point) would answer all three, and `readModel` has the points at hand. The checks take lists of boxes already, as those of parts, so it would become some boxes there.
Worth it once people have tables as models. A second box by hand is not: nobody will write it.

## What it can't

It has no parts: no other color, no width, no drawer that opens. `freezeHouse` leaves it as a name, and `packHouse` refuses a house that has one. It can't stand on a piece by its file (`put`), but by `stands`. A look can't name one.
