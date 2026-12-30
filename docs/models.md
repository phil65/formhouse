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

### A file from a product page

Such files are likely packed with Draco, their pictures in WebP. WebP needs nothing. For Draco the host serves three files that come with three.js, those in `node_modules/three/examples/jsm/libs/draco/gltf/`, and hands in the loader that finds them:

```ts
import { fillProps, type House, readFiles } from 'formhouse'
import { HouseView } from 'formhouse/view'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'

declare const house: House
/** What somebody has dropped, by the name the house has for it. */
declare const dropped: Record<string, File>

const draco = new DRACOLoader().setDecoderPath('/draco/')
const view = new HouseView(document.body, house, { files: {}, modelDecoders: { draco } })
const files = await readFiles(house, async (name) => (dropped[name] ? new Uint8Array(await dropped[name].arrayBuffer()) : null))
const { house: full, problems } = await fillProps(house, files)
view.setHouse(full)
view.setFiles(files)
await view.stage.materials.loaded()
// By the names of the files, for whoever dropped them.
console.log(problems, view.stage.materials.modelProblems)
```

Without the loader a box stands there, and `modelProblems` says that Draco is why. With a Content-Security-Policy the page needs `script-src 'wasm-unsafe-eval' blob:`, `worker-src blob:`, `connect-src blob:` and `img-src blob:` beside its own.

### What is read

| In the file | |
| --- | --- |
| nothing packed, meshopt, `KHR_mesh_quantization`; JPEG, PNG, WebP | works |
| Draco, pictures in KTX2 | with `modelDecoders`: `draco`, and `ktx2` with a `KTX2Loader` that has seen the renderer (`detectSupport`; not tried yet). The size is known without them |
| other scenes, animations, lights, cameras, variants of colors | left out; what the file shows first is what stands there |
| strips and fans of triangles, sparse lists | refused: `gltf-transform optimize in.glb out.glb --compress meshopt` writes them as triangles |
| pictures in AVIF | refused, for nobody knows how large they are: `gltf-transform webp in.glb out.glb` |
| other files, data written as text | refused: `gltf-transform copy in.gltf out.glb` makes one file of it |
| skeletons, morph targets, instances, lines and points | refused: export it without |

It is measured before it is drawn, by a small reader of our own that knows only what is read here. That is why the rest is refused and not drawn as well as it goes. Once it is unpacked both sizes are compared, and a model that is drawn otherwise than its numbers say
isn't shown. Only of a file that is packed and has turned shapes the box may be somewhat too large: the model stands in its middle as large as it is.

In a [scenery](scenery.md) a box stands there, too, until `materials.onModel` is called: `materials.revision` is another number then, and the place built again has it. A view does that by itself.

**Drawn without a graphics card**, by a host with [`Materials`](../src/build/types.ts) of its own: without `model` there it is a box in the color of its largest part. `loadModel(bytes)` works without a page, too, and gives the shapes with plain
colors. What has its color from a picture only is white then.

## Limits

50 MB, 500,000 triangles, 200 MB of shapes once they are unpacked, pictures of 8192 pixels a side and 200 million pixels together; all of that is known from the file before anything is unpacked, as far as it says so itself. Above that, and for a file that is broken or needs other files, there is an error at the thing that names it, with the reason, and a box of 0.5 m stands there. Pictures above 2048 pixels are drawn smaller.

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
