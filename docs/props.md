# Props: furniture and other things in files of their own

A **prop** is one thing that is used in many places: an armchair, a street lamp, a fountain. It is a small file, and houses name it.
A [room](rooms.md) can furnish itself with them. Naming props in houses is built; sceneries, films and finished models are not, see [Later](#later).

A house can hold a piece in two ways, side by side: **inline**, with its `parts` and the `recipe` they came from, or **named**, with
`from`, `options` and `seed`. `Furniture` still keeps a person's own pieces and gives a house copies. How this fits together with styles
and sceneries, and what comes next: [programs](programs.md).

## The file

`armchair.prop.ts` says what can be set and gives back parts. Longer ones are the [standard pieces](#standard-pieces) in [pieces/](../pieces).

```ts
import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const options = {
  width: { type: 'number', minimum: 0.6, maximum: 1.4, multipleOf: 0.05, default: 0.8, axis: 'width' },
  fabric: { type: 'string', format: 'color', means: 'color', default: '#7a8f6a' },
  pillow: { type: 'boolean', default: true },
} as const

export default function armchair(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  const legs = [-1, 1].map((side) =>
    part(`leg ${side}`, { shape: 'box', size: [0.05, 0.6, 0.25], at: [side * (set.width / 2 - 0.08), 0, 0], surface: 'wood' }),
  )
  const seat = part('seat', { shape: 'cushion', size: [set.width, 0.7, 0.2], at: [0, 0, 0.25], surface: `fabric:${set.fabric}` })
  const pillow =
    set.pillow &&
    part('pillow', { shape: 'cushion', size: [0.4, 0.4, 0.1], at: [0, 0, 0.45], rotate: dice.between('pillow', -12, 12), surface: '#d9a441' })
  return { name: 'Armchair', parts: [legs, seat, pillow] }
}
```

- **`options`** are the same as those of a [style](scenery.md): numbers and whole numbers with both ends, texts with an `enum`, colors, switches,
  18 at most for pieces. `propOptions(text)` reads them as one JSON Schema without making the piece. The function gets all of them.
- **`part(name, { … })`** makes a shape and checks it at once, so a mistake has its line. All shapes with their fields, and examples of the unusual
  ones: [parts](parts.md); the types of `formhouse/piece` say the same in an editor. Each name is there once. It gives the part back, and
  only what the function gives back counts: `{ name?, as?, lift?, parts }`. Lists in lists are fine, `false` and `undefined` are left out. What was
  made but not given back is a warning with its line.
- **`group(name, { parts, mirror?, about?, rotate?, toward?, at? })`** moves, turns or mirrors several parts (or nested groups) as one, giving back
  plain parts whose names begin with `name `. Transforms apply in order: `mirror`, then `rotate` or `toward` around `about` (default `[0, 0, 0]`),
  then `at`. Joints go along for shifts and right-angle turns (prefixed with `name `), and `put`s go along for shifts and vertical turns.
- **`box(parts)`** returns `{ left, right, front, back, bottom, top, size }` of one or more parts (rounded to 0.1 mm), so cushions, lids and feet can
  build on shapes whose bounds don't follow trivially from their fields (`sheet`, smooth `outline`, slanted `tube`). Refuses `put`.
- **`cutAll(parts, cuts)`** takes the same shapes out of several parts and gives them back: a pipe through three boards, a window in a front of planks.
  Each part gets the cuts that go through it, one they don't meet stays as it is, and one they take away altogether is gone. A part with `mirror` or
  `repeat` that is cut becomes one part for each copy (`slat 1`, `slat 2`), else the hole would be in each of them. With `keep: true` only what lies in the
  shape stays of all of them. A cut that takes nothing from any part is an error that names the nearest one. What has no inside, such as a `tube` or a
  `sheet`, stays whole, with a warning where it is in the way.
- **`arc({ center, radius, from, to, z })`**, **`arcPoints({ center, radius, from, to, steps })`**, and **`offset(points, by)`** build lying arcs for
  `tube`/`repeat`, 2D corners on a circle or ellipse for `outline`/`holes`, and sharp-cornered outward (`by > 0`) or inward (`by < 0`) outline offsets
  for frames, rims and inlays. All of these are there only while the function runs, not in constants on top. A file that has a function or a constant of
  its own called `group`, `box`, `arc`, `arcPoints`, `offset` or `cutAll` keeps that one.
- **`dice`** is chance by name: `between`, `whole`, `pick`, `chance`. The same name and seed always give the same number, so one more decision
  changes none of the others: name them after what they are for.
- **`where.high`** is how high the room is, 2.5 where nobody knows. A piece hears nothing else: where it stands depends on how large it is.
- A piece can say which catalog type it serves as. For example, `return { as: 'stove', parts }` gives it the usual 10,000 W and the
  translated name of a stove. An explicit `power` or `name` wins. A seat such as `as: 'toilet'` also puts the camera at sitting height.
  The shape and joints still come from the parts. The house may set `as` on a custom object too. Freezing keeps it.
  The checks take the rules of placing of that type as well: `as: 'bush'` stands in a hedge as a bush does.
- `lift` is how high it hangs where the house says nothing else.
- `rest: true` on a part says that things can stand on it: a board, a table top, a seat. In the house a vase then has `stands: 'shelf/middle'`, with the name of
  the part, and stays on it when the shelf is moved or gets taller. The highest of them is the top, what `stands: 'shelf'` means; those as high as that one (the
  seats of a sofa) belong to it. Copies one above the other are counted from the bottom up: `board 1`, `board 2`. Without any the top is that of the whole piece,
  which for a chair is its back.
- The same options, seed and height always give the same piece, in every engine: no clock, no other chance, no files. `param()`, `piece()`, `mine()`
  and the other functions of the workshop are refused with a word on what to write instead.
- One run may take 3 s, and a piece has 2,000 parts at most, with what is on it.
- `import type … from 'formhouse/piece'` also tells an editor what `part`, `put`, `group`, `box`, `arc`, `arcPoints`, `offset` and `cutAll` are.

A few details that save work:

- **A slanted leg** is a tube with both its ends in `path` and `foot: true`. It ends at z 0 and stands flat; without `foot` its end is cut square and dips
  into the floor: `part('leg', { shape: 'tube', path: [[0.2, 0.1, 0.4], [0.3, 0.2, 0]], thick: 0.04, foot: true, mirror: 'xy', surface: 'wood' })`.
- **An outline that is the same on both sides** is one half and that half back again. With `half` from the bottom right up to the middle:
  `[...half, ...half.toReversed().map(([x, z]): [number, number] => [-x, z])]`. A point at x 0 would be there twice: leave it out of the second half
  (`half.slice(0, -1).toReversed()`). Don't take `mirror` for that: it makes two boards with a joint between them.
- **`width`, `depth` and `height`** give the whole piece's outer size in metres as `checkProp` measures it, including overhangs, handles and anything it puts on itself.
  They are what a piece is resized by. An option with another name can be it, too, with `axis: 'width'`, one for each direction. Use a name such as `rimHeight` for the size of one part.
  Check the smallest, usual and largest settings with each shape. Let the program decide how many seats or boards fit, and keep the legs the same thickness.
- **`means`** says which option to change when someone points at one piece, or marks an option that names another piece. Use `color`, `material` and `era` at most once.
  Mark the main color with `means: 'color'`. It takes a color, which can also be one branch of `anyOf`, as with the car's paint.
  Use `means: 'material'` or `means: 'era'` on a list of texts. An option called `era` with the choices `modern`, `classic` and `rustic` already means that.
  Use `means: 'piece'` on a list of texts when the option names another piece to place with `put()`. Its `enum` holds suggestions (and any words the program handles itself, such as `'default'`), while houses, looks, `changes` and `put()` options may pass any standard piece, host file, list or weights (`{ "vase": 3, "books": 1 }`).
  Leave the mark off when the choice is unclear. A plant has leaves and a pot. A fridge takes its color from different options as its era changes.

To turn one piece red, the gallery marks `fabric` on a sofa, `wood` on a table and `paint` on a car.
The same marks appear on `Control` and can be given to `param()` in the workshop.

### One material for many pieces

Every color option takes a house material name as well as `#rrggbb`. Here the table, chairs and door share one drawing.
Change `oak` to `cherry` in the [pattern](programs.md#patterns) and all three change together.

```json
{
  "materials": { "my-oak": { "from": "wood", "options": { "kind": "oak", "knots": 0.3 } } },
  "look": { "values": { "wood": "my-oak" } }
}
```

Give the door `"surface": "my-oak"`. The [look](programs.md#looks) reaches pieces through rooms and suites.
For one different shelf, give it `"options": { "wood": "walnut" }`. A wood option takes any `kind` from the
[wood pattern](../patterns/wood.pattern.ts). A house material called `walnut` wins. To change one table through
its main color, use `restyleObject(house, 'table-1', { material: 'walnut' })`.

Keep writing `surface: 'wood:' + set.wood`. A named material supplies the whole surface after any prefix.
`planks:` keeps its board joints over the drawing. For arithmetic use `baseColor(set.wood)`. It returns a hex color
unchanged and uses the option's default for a name. Pass a second argument such as `'#987654'` to choose the fallback.

Pass `{ materials: house.materials }` to `propOptions` or `checkProp` and the material table itself to
`standardPiece('table', house.materials)`. A preview returns its drawings in `materials`. Without a material table,
it draws known woods and warns about a missing name while showing a plain color.

`metal` options also take `brass`, `copper`, `chrome`, `gold` and `iron`, polished as on any other part. A color gives
satin metal of that color.

### Lamps and fires

`glow: true` makes a part shine. It doesn't light anything else. Give it a number when it should:
`part('bulb', { shape: 'sphere', size: [0.1, 0.1, 0.1], at: [0, 0, 1.4], surface: '#ffe2ad', glow: 1 })`.
About 0.4 is a candle, 1 a lamp, 1.5 a fire. Everything in one piece that has a number makes one light together, in the
middle of these parts and in the color of the first. It is lit in the evening, at night, or when the thing is switched on.
A view has room for six lights, so keep `true` for screens, buttons and strips.

### Doors, drawers, lids

A part with a `joint` opens, and all parts of one door have the same one, by the same name:

```ts
import type { Joint } from 'formhouse/piece'

const left: Joint = { name: 'left door', at: [-0.5, -0.3, 0], turn: -100 }
part('left panel', { shape: 'box', size: [0.5, 0.02, 1.8], at: [-0.25, -0.29, 0.1], surface: 'wood', joint: left })
part('left knob', { shape: 'sphere', size: [0.03, 0.03, 0.03], at: [-0.04, -0.31, 1], surface: '#c9a35a', joint: left })
const drawer: Joint = { name: 'drawer', by: [0, -0.35, 0] }
```

- A **hinge** has `at`, a point of its line in the frame of the piece, and `turn`, the degrees when it is wide open. Its line is upright;
  `axis: 'x'` or `'y'` lays it down for lids, flaps and oven doors. A door hinged on the left opens to the front with -100, one on the
  right with 100, a lid hinged at the back with `axis: 'x'` and -80, an oven's door hinged at the bottom with `axis: 'x'` and 90.
- A **slide** has `by`, how far it comes out.
- Everything is drawn shut, and something should be behind it: an inside of sides and shelves instead of a solid box.
- A part with `mirror` has no joint: the other door is a part of its own, with another name.
- In the house `open` of the thing says what stands open: `true`, or the names, `["left door"]`. A `size` that stretches the piece moves the
  hinges with it, and what is open stays at right angles.
- `checkHouse` and the warnings after an edit say when a door opens less than 70° or a drawer comes out less than 60 % because of what stands
  before it, and when one opens into its own piece.
- Two that go through each other when both are open are told by `checkProp`, with the `turn` at which they don't: two doors hinged side by side
  have about 90 each. A drawer behind a door comes out past it only when the door turns 90 or more.
- On another piece (`put`) the names begin with the thing's own, `cup.lid`. A hinge that lies only goes along when it still lies along x or y
  there.

### Things on a piece

`put(id, { from, options, seed, at, turn, within })` puts a piece from another file on this one: cups on a table, a lamp on a shelf. `at` is the middle of its lower
face in the frame of this piece, `turn` degrees around the vertical axis; how high it would hang by itself doesn't matter. Give back what `put` returns,
among the parts.

```ts
put('cup', { from: 'cup.prop.ts', options: { glaze: '#7f8c77' }, at: [0.2, -0.1, 0.45], turn: 30 })
```

Its parts become parts of the piece, called `cup.handle`, so checks, plans, pictures and edits see one piece. `from` is the name the house would have for
the file, or a list or weights passed on from a `means: 'piece'` option: `put` rolls each spot by itself from the piece's seed and `id`, so two spots
differ while the same house stays the same. Kinds of a look apply as for any `from`. At most 100 things, no more than 3 on each other, none on itself.
One that fails is left out, and that is an error with the line of the `put`; the rest is there.

`within: [width, depth, height]` states the room in metres around and above `at` (accounting for `turn`). If a piece's defaults exceed that room, its outer-measure
options (`axis`) are lowered within their range to fit; one with a single such option gets smaller as a whole, while options given by hand stay untouched and smaller pieces stay as they are. If it still does not fit,
it is left out with a warning naming its size and the available room; nothing is scaled and nothing sticks through a board.

## In a house

```json
{ "id": "chair-1", "type": "custom", "from": "armchair.prop.ts", "options": { "width": 0.9 }, "seed": 2, "floor": "ground", "position": [2, 3], "rotation": 90 }
```

`from` is instead of `parts` and `recipe`; both together are an error. `options` are those that differ from the file's own; one the file doesn't have or
take is an error at that option. **`seed`** is a whole number or a text. **Without one it is the `id`**: two sofas of one file differ, and each stays as
it is when the house is loaded again. With the same seed they are alike.

`from` may also be a **kind** without an ending, such as `"armchair"`: the look says which file that is, or the host has a file of that very
name. Else it is the [standard piece](#standard-pieces). The look may also name another standard piece, or [several to choose from](programs.md#looks).

### Changing one piece

```ts
const result = await restyleObject(house, 'sofa-1', { color: '#b3261e', material: 'velvet' }, { read, before })
```

Give any of `color` as `#rrggbb`, `material` and `era`. Like `resizeObject`, this takes the written house, an optional file reader
and an optional previous result. It returns an edit with the new written `house` and `of` for looking up the made parts.
The file chosen by the look supplies the options. On the standard sofa this sets `fabric` and `cloth`, keeping its other settings.
For a sofa the room put there, the edit goes into that room's `changes`. In an agent program use `restyle(id, { material: 'velvet' })`.

Older types take color and material together on `surface`. A color tints an existing material. Parts written by hand have their own surfaces to edit.
An unsupported choice or an edit that leaves all the made parts unchanged raises an `EditError`.

### Changes by hand

`changes` beside `from` are laid over the finished piece, by the names of its parts:

```json
{ "id": "chair-1", "type": "custom", "from": "armchair.prop.ts", "look": { "values": { "fabric": "#33506e" } },
  "changes": { "pillow": "none", "seat": { "surface": "#b3261e" } }, "floor": "ground", "position": [2, 3], "rotation": 90 }
```

`none` leaves a part out, `null` takes a field away, all other fields take the place of the part's own. What the piece `put` on itself goes by the id
there (`cup`): `none`, `options`, `seed`, `from`, `look`, `at`, `turn`, and `changes` for its own parts. A change for which there is no part does nothing,
which is a warning of `fillProps`; one that breaks the part is an error at that change, and the part, or what stands there, is as it was made. Another `from`
begins with the options of that file.

**formhouse reads no files.** The host resolves the names, as with pictures:

1. `filesOf(house)` says which files a house names; those of props have the kind `prop`, those of looks `look`. Of a list in `kinds` it names the one this house has, no
   other is asked for. As long as a look is only a name, nobody knows which files its `kinds` name: they come through `read`, too.
2. The host reads them (`readFiles`). What a name is relative to, and who may read what, is up to the host.
3. `fillProps(house, files)` runs each file once for the same options (and seed, if it has dice) and gives `{ house, problems, of, puts }`: the
   house with all parts in it, what is wrong, what each prop is, and the files that props put on themselves. With `before`, what came out the last time,
   only what is new runs. All together may take 15 s (`timeout`), and `signal` stops them.
4. Nobody knows what a piece puts on itself before it runs, or what a look names before it is read. Hand in `read`, a function from a name to what is in the file, and it is called for
   those. A host that can't (its files go to another process) reads the names in `puts` and fills the house again.

Plans, views and films get the filled house and need to know nothing about props: size, room around it, what stands on it, light
and power work as for every custom piece.

**What is filled in never gets into the file.** The filled house is a `FilledHouse`: `applyOps`, `HouseStore` and `packHouse` take none, by
type and when they run, and `checkHouse` refuses it, too. Whoever writes one by hand gets a file with `from` and `parts`, which is an error. These functions take the house as
it was written, and `of` beside it:

- `checkHouse(house, { files, props: of })` checks it with all parts, and its paths are those in the file.
- `applyOps(house, ops, findPiece, { props: of })` places things by their real size. `editWithProps(house, ops, read)` does the same and
  runs props the ops name for the first time; one that is broken is refused there.
- `resizeObject(house, id, { width: 1.2 }, { read, before })` changes any of `width`, `depth` and `height`. It returns an edit with
  `of` and the resulting `size`. Marked options stop at their limits. Other directions use `size`. For a drag, measure from the same
  starting house each time and pass the previous result as `before`. Accept the result with `store.commit(result.house, label, merge, house)`.

A prop that is missing or stops is an error at the object that names it, with the line in the prop's file:
`object "chair-1": the file "armchair.prop.ts", line 3, stopped: ...`. Warnings are for who writes the file (`checkProp`), not for the house. In the picture a plain box of 0.5 m stands there, as for a house
nobody has filled: the rest still shows.

For an editor of such files there is `checkProp(text, { options, seed, high, look, changes, files, read })`: parts, size, `controls`, and errors and warnings with their lines.
`controls` are the options with their values of now, as the sliders of the workshop are.

## Named or copied

| | Named (`from`) | Copied (`parts`, `recipe`) |
| --- | --- | --- |
| The prop's file changes | every house changes | nothing changes |
| The house alone in another place | needs the prop, too | is complete |
| Size in the file | one line | often several kB |

- Hosts with files should name, hosts that keep everything in a house should go on copying.
- `freezeHouse(house, files)` makes a copy of each, or of some (`ids`): for a file that goes to somebody else, or for a house that is to stay as it is.
  Looks and changes are in the copies. `packHouse` refuses a house that still names props.
- **A copy keeps its sliders.** Its `recipe` has the text of the file as its first step, `controls`, `values`, and in `recipe.file` the seed, the height of the
  room, its look, its changes and the files of what it puts on itself. Whoever moves sliders with `adjusted` needs to know nothing about it, and in the workshop one can go on
  building on it.
- `propText(object)` goes the other way round. A copy gives back its text, `options`, `seed`, `look`, `changes` and `files`, and its `product` and `mass` where they are not those of the file; else both are in the `meta` of the text. Of a piece from the workshop the sliders become
  `options`, and its programs run in the file with small functions in the place of those they had. It runs the text and compares. Where that can't be done
  (`mine()`, `cutAll()`, or programs that make something else by now), the file has the parts as they are, and `fixed` says why.
- A thing that is only in one house stays there. No house has to be cut into files.

## Standard pieces

To look at them and try their options: the [gallery](https://phil65.github.io/formhouse/gallery.html). These come along and need no file: `{ "id": "sofa-1", "type": "custom", "from": "sofa", … }`.

| `from` | | Options |
| --- | --- | --- |
| `apothecary` | A bank of labelled medicine drawers with brass pulls and a top shelf of amber bottles | `columns`, `wood`, `metal`, `bottles` |
| `armchair` | A light armchair with a sloping seat and a wooden back rail | `width`, `height`, `wood`, `fabric`, `cloth`, `pillow`, `accent` |
| `artwall` | A freestanding gallery wall with a print on either side | `width`, `paint`, `wood` |
| `barberchair` | A hydraulic chair with a headrest, padded arms and a ribbed footplate | `fabric`, `metal`, `accent`, `headrest` |
| `barge` | A canal boat with a low cabin, brass portholes, a painted gunwale and a tiller at the stern | `hull`, `accent`, `cabin` |
| `barrel` | A hooped wooden cask standing upright, lying on its side or resting in a timber cradle | `height`, `support`, `wood`, `metal` |
| `barstool` | A padded bar stool with a low curved back and a foot rail | `seatHeight`, `base`, `back`, `wood`, `metal`, `fabric`, `cloth` |
| `baseunit` | Kitchen cupboards with a drawer over each door and a wooden worktop | `width`, `depth`, `wood`, `fronts`, `metal` |
| `basin` | One or two washbasins above drawers, a pedestal or a washstand with towels | `basins`, `round`, `era`, `wood`, `metal`, `soft` |
| `bathtub` | A soaking bath with a mixer at the foot, on a plinth, on feet or in a wooden surround | `length`, `era`, `filled`, `bubbles`, `wood`, `metal` |
| `bed` | A bed for one or two with a blanket draped over the sides | `width`, `head`, `era`, `wood`, `soft`, `cover`, `throw`, `accent` |
| `bench` | A bench of boards, for a garden or a hall | `width`, `back`, `boards`, `frame`, `wood`, `metal`, `pads`, `soft` |
| `billiards` | A pool or snooker table with six drop pockets, two cues and the balls set for the break | `game`, `wood`, `felt`, `metal`, `cues` |
| `bistro` | A tubular garden chair with a bowed panel or rows of cord across its back | `width`, `height`, `arms`, `backrest`, `pad`, `metal`, `wood`, `fabric` |
| `board` | A framed chalkboard with a cafe menu | `width`, `wood`, `accent` |
| `bollard` | A low path light with an overhanging cap and optional louvres | `height`, `diameter`, `louvres`, `metal`, `light` |
| `books` | Books stacked flat or standing side by side | `upright`, `count`, `accent`, `covers` |
| `bouquet` | A vase of cut roses or daisies with staggered stems and paired leaves | `bodyHeight`, `count`, `roses`, `petals`, `accent` |
| `bridge` | A bridge over a brook or a river, of wood or stone, with a gentle arch | `long`, `wide`, `high`, `rise`, `stuff`, `railing`, `wood`, `stone` |
| `bunkbed` | Two bunks or a loft bed with a ladder at either end of the guard rail | `loft`, `ladder`, `wood`, `soft`, `accent` |
| `busstop` | A bus stop: a shelter of glass that is open to the front, with a bench in it and a sign | `shelterWidth`, `shelterDepth`, `shelter`, `mode`, `seat`, `wood`, `metal`, `accent` |
| `cakecase` | A glass bakery case with brass mullions, iced cakes and fruit tarts | `width`, `wood`, `accent` |
| `campchair` | A folding chair for a camp: cloth between crossed rods | `width`, `height`, `cup`, `fabric`, `accent`, `metal` |
| `campervan` | An old camper van in two colors, with its nose at the front | `roof`, `paint`, `top`, `accent` |
| `candlehoop` | One or two hoops of candles hung from a common stem on three stays apiece | `candles`, `tiers`, `diameter`, `drop`, `metal`, `soft`, `light` |
| `car` | A car with its nose at the front and separate tyres | `kind` (sedan, hatchback, taxi, family, van, pickup or truck), `paint`, `trim`, `lit` |
| `carousel` | An old fairground carousel with galloping horses, a striped canopy and lights along the scalloped cornice | `horses`, `paint`, `wood`, `accent` |
| `chair` | A dining or desk chair with slats, rails, a panel, a horseshoe rail or a padded back | `width`, `height`, `era`, `back`, `wood`, `pad`, `fabric`, `cloth` |
| `chandelier` | A chandelier with sweeping arms, candle sockets and optional crystal drops | `arms`, `tiers`, `diameter`, `drop`, `crystals`, `metal`, `soft`, `light` |
| `chess` | An inlaid chessboard with turned men at the start, in the Spanish opening or in a rook ending | `square`, `position`, `wood`, `soft`, `white`, `black` |
| `chest` | A lined storage chest with handles and a hinged flat or domed lid | `width`, `depth`, `lid`, `wood`, `metal`, `soft` |
| `cinema` | A row of cinema seats that tip up separately between shared armrests | `seats`, `spacing`, `fabric`, `cloth`, `accent`, `metal` |
| `climbingframe` | Monkey bars with a rung ladder at one end and a rope net at the other | `wood`, `metal`, `accent`, `bars` |
| `closet` | Paired wardrobe bays with hanging rails, shelves, drawers and a choice of hinged or bypass doors | `pairs`, `doors`, `inside`, `drawers`, `wood`, `soft`, `metal` |
| `clothrack` | Bolts of patterned cloth on two rails with a shelf of folded linen | `width`, `wood`, `fabric`, `accent` |
| `coatrack` | A wall rail with upturned coat hooks, a hat shelf and a choice of coloured tips | `hooks`, `shelf`, `wood`, `metal`, `accent` |
| `coffeetable` | A coffee table with an optional lower shelf for magazines | `shape`, `width`, `topHeight`, `era`, `wood`, `top`, `shelf`, `laid` |
| `coinwasher` | A front loading washer with a coin slot, programme dial and optional dryer above | `stacked`, `metal`, `accent`, `loaded` |
| `console` | A shallow console table with a beaded apron and a vase of flowers | `width`, `depth`, `era`, `wood`, `metal`, `top`, `laid` |
| `cordchair` | A garden chair strung with a fan of cords between two steel hoops | `width`, `cords`, `accent`, `metal`, `pad`, `fabric` |
| `cornershower` | A shower with glass on two sides and a hinged door | `width`, `depth`, `right`, `metal`, `bottles` |
| `cot` | A nursery cot with slatted sides, solid ends and a mattress at two levels | `size`, `raised`, `wood`, `soft`, `accent` |
| `counter` | A panelled counter up to 6 m long with a till, coffee and cakes, beer taps and bottles, or a bare top | `width`, `service`, `wood`, `metal`, `accent` |
| `crates` | Slatted packing boxes or a sloping greengrocer stand full of produce | `produce`, `wood`, `accent` |
| `cubes` | Square shelves with interchangeable doors, pairs of drawers and fabric baskets | `columns`, `rows`, `lying`, `inserts`, `wood`, `soft`, `accent`, `metal` |
| `curtain` | A pair of curtains on a pole with rings, drawn together or gathered at the ends | `width`, `drop`, `open`, `soft`, `metal`, `wood` |
| `daybed` | A single bed with a slatted back, bolsters and loose cushions for daytime | `pillows`, `bolsters`, `wood`, `fabric`, `soft`, `accent` |
| `deckoven` | A bakery oven with stacked stone decks, inspection windows, levers and separate controls | `decks`, `metal`, `accent`, `lit` |
| `desk` | A desk with up to four drawers under the right end | `width`, `depth`, `drawers`, `era`, `wood`, `metal`, `laid` |
| `dishes` | A kitchen board with dough and a rolling pin, a plated meal or a stack of crockery | `serving`, `wood`, `accent` |
| `display` | Trays of bread, books, flowers, groceries, records, hardware or lamps | `width`, `levels`, `window`, `goods`, `wood`, `accent` |
| `dresser` | A chest of drawers | `width`, `height`, `rows`, `columns`, `era`, `handles`, `wood`, `metal` |
| `dressform` | A linen dress form with a waist tape on an adjustable stand | `fabric`, `wood`, `accent` |
| `easel` | A studio easel with a picture between an adjustable shelf and a sliding clamp | `canvasWidth`, `ledgeHeight`, `wood`, `metal`, `subject`, `night` |
| `firepit` | A garden fire in a spun bowl, a concrete table or a ring of fieldstones | `rim`, `diameter`, `rimColor`, `fuel`, `lit` |
| `firewood` | A winter supply of split firewood between two stakes with an optional cap or roof | `columns`, `rows`, `cover`, `snow`, `wood` |
| `fittingbooth` | A changing booth with a curtain on a rail, a mirror and a hook inside | `wood`, `soft`, `open` |
| `floorclock` | A grandfather clock with a Roman dial, twin weights and a pendulum behind a glazed door | `height`, `hour`, `minute`, `wood`, `metal`, `arch` |
| `floorlamp` | A floor lamp on a plate or three wooden legs | `height`, `shade`, `foot`, `wood`, `metal`, `shadeShape` (cone, drum or bell), `soft` |
| `flowers` | A patch of wild flowers, lavender, star flowers or leafy herbs with optional glowing blooms | `patchWidth`, `patchDepth`, `stemHeight`, `count`, `flowers`, `bloom`, `glowing` |
| `flowersteps` | A stepped stand of deep buckets of long stemmed cut flowers | `width`, `wood`, `metal`, `accent` |
| `fountain` | A stone basin with a column, up to two bowls and optional jets | `width`, `height`, `bowls`, `jets`, `stone`, `water` |
| `fridge` | A refrigerator with a separate freezer, rounded single door or panelled ice chest | `era`, `enamel`, `wood`, `metal`, `notes`, `right` |
| `garland` | A string of lights in hanging bays, with optional stars and posts | `bays`, `span`, `sag`, `lights`, `posts`, `stars`, `multi`, `light` |
| `gazebo` | A folding gazebo: a pointed roof of cloth on four thin legs | `width`, `depth`, `eavesHeight`, `walls`, `lights`, `fabric`, `accent`, `metal` |
| `globe` | A world globe on a tilted axis in a meridian ring, for a desk or the floor | `width`, `stand`, `longitude`, `ocean`, `land`, `metal`, `wood` |
| `goal` | A small football goal with a sloping net and striped posts | `metal`, `accent`, `clearWidth` |
| `grand` | A grand piano with a hinged lid and key cover, three pedals and an open score | `depth`, `paint`, `metal`, `score` |
| `grass` | Clumps of arching grass with bottlebrush heads, silky awns, pampas plumes or brown reed heads | `width`, `depth`, `height`, `grass`, `green` |
| `hallstand` | A hall stand with coats on pegs, hats, a bench and shoes underneath | `hooks`, `junior`, `shelf`, `pad`, `wood`, `fabric`, `accent`, `metal` |
| `hearth` | A stone hearth with logs, an oak mantel and a hood up to the ceiling | `width`, `stone`, `wood`, `lit` |
| `hitchingrail` | A timber rail with two iron rings for tying horses | `length`, `wood`, `metal` |
| `hoop` | A basketball hoop with a marked backboard and a chain net on a cantilevered post | `metal`, `accent`, `rimHeight` |
| `hottub` | A round wooden hot tub with two hoops, optional steps and bubbling jets | `diameter`, `rimHeight`, `jets`, `steps`, `lined`, `wood`, `metal`, `water` |
| `hutch` | A kitchen dresser with cupboards and open or glazed shelves of china or pantry jars | `width`, `height`, `glazed`, `goods`, `wood`, `metal` |
| `hydrant` | A fire hydrant, as it stands at the kerb of a city | `height`, `paint`, `caps` |
| `island` | A kitchen island with a thick chopping block, drawers and a pot shelf | `width`, `era`, `wood`, `metal` |
| `jars` | Rows of preserves under checked lids, luminous potion flasks or corked bottles | `goods`, `width`, `count`, `rows`, `labels`, `accent` |
| `jetty` | A jetty of boards on posts, from the shore out into the water | `long`, `wide`, `high`, `posts`, `ladder`, `wood` |
| `jug` | An earthenware jug with a pair of pewter cups | `height`, `cups`, `accent`, `metal` |
| `kitchenrun` | A fitted kitchen with a continuous worktop, appliances, wall cupboards and returns on either side | `width`, `shape`, `equipment`, `upper`, `fridge`, `wood`, `accent`, `metal`, `left`, `right`, `sink`, `hob`, `tall`, `window`, `windowWidth`, `fronts`, `enamel`, `worktop` |
| `ladder` | A leaning ladder with flat steps for a library | `height`, `wood`, `metal` |
| `lantern` | A candle lantern with a glazed door, a vented cap and a carrying ring | `height`, `candle`, `metal`, `soft`, `light` |
| `letterbox` | A letterbox on a wooden post with a hinged front | `height`, `paint`, `wood`, `metal`, `letter` |
| `lilies` | A raft of notched lily pads with cupped water lilies and golden hearts | `pads`, `diameter`, `spacing`, `flowering`, `green`, `bloom` |
| `linen` | A stack of folded towels with contrasting woven bands | `count`, `soft`, `accent` |
| `logspring` | A hollowed log fed by a spout on a post | `running`, `wood`, `metal` |
| `lounger` | A slatted sun lounger with a propped back, two long pads and a neck roll | `width`, `length`, `angle`, `bolster`, `wood`, `fabric`, `cloth`, `accent` |
| `luggage` | A travelling case with two straps on a folding luggage rack | `wood`, `accent`, `metal` |
| `mailbox` | A mailbox for a pavement: a box with a round top on four short legs | `height`, `width`, `paint`, `metal`, `word` |
| `mat` | An exercise mat with a rolled towel and two cork blocks | `length`, `soft`, `accent` |
| `mirror` | A rectangular, arched or oval mirror with an optional ledge | `width`, `length`, `arch`, `oval`, `ledge`, `wood`, `metal` |
| `monitor` | A computer screen on a pedestal with keyboard and mouse | `width`, `metal`, `accent`, `awake` |
| `mushrooms` | A colony of mushrooms with leaning stems, pale gills and optional spots and glowing caps | `count`, `capSize`, `spacing`, `cap`, `spots`, `glowing` |
| `netrack` | A fishing net drying on a rack, with cork floats | `wide`, `wood`, `net`, `accent` |
| `newsstand` | A newsstand for a pavement: a small kiosk with papers and magazines under a striped awning | `width`, `depth`, `open`, `paint`, `accent`, `metal` |
| `nightstand` | A small chest beside a bed: drawers above, open below | `width`, `height`, `drawers`, `era`, `wood`, `metal`, `book` |
| `pantry` | Open pantry shelving with rows of jars, flasks or bottles and optional slatted bins | `width`, `height`, `boards`, `goods`, `full`, `bins`, `wood`, `accent` |
| `parade` | Three neighbourhood shops under striped awnings, with flats over the shop windows | `trim`, `roof`, `brick` |
| `pendant` | A row of pendant lamps on one ceiling plate with spun shades or wire cages and wooden collars | `lights`, `drop`, `shade`, `metal`, `wood`, `soft`, `lit` |
| `pergola` | A timber pergola with braced posts, climbing flowers and festoon lights | `width`, `depth`, `eavesHeight`, `rafters`, `vines` (none, sparse, full or overgrown), `lights`, `wood`, `bloom` |
| `picture` | Colour fields, portrait, still life, city, sea or hills in a paper mount, chosen by seed or by hand | `width`, `wood`, `accent`, `night`, `motif` |
| `picturelight` | A picture light on twin bent arms with a rolled metal hood open below | `width`, `reach`, `metal`, `light` |
| `pithos` | A large earthenware oil jar with four handles and an optional lid | `high`, `clay`, `lid`, `wood` |
| `plant` | A potted plant with arching leaves or one upright stem | `height`, `upright`, `leaves`, `broad`, `green`, `pot`, `accent` |
| `planter` | A concrete, timber or metal planter with grasses, flowers, herbs or bare earth | `width`, `depth`, `rimHeight`, `shell`, `finish`, `planting`, `growth` |
| `plinth` | A loop, balance, twist, spires or any fitting piece on a plinth, optionally under glass | `baseHeight`, `case`, `accent`, `form` |
| `railing` | A railing for galleries, stairwells, terraces, balconies and stairs, straight, around corners or sloping | `width`, `left`, `right`, `rise`, `style`, `wood`, `metal`, `infill` |
| `rangehood` | A professional range with stockpots under a broad extractor canopy | `width`, `metal`, `accent`, `pots` |
| `recliner` | A lounge chair with curved plywood shells and a matching footstool on star bases | `width`, `lean`, `gap`, `wood`, `metal`, `fabric`, `cloth` |
| `recordplayer` | A turntable with a pickup arm between two cloth fronted loudspeakers on a record cabinet | `wood`, `metal`, `accent`, `fabric` |
| `roundabout` | A low playground merry-go-round with a push rail behind each curved seat | `wood`, `accent`, `metal` |
| `rowboat` | A rowing boat with its oars in it | `long`, `hull`, `accent`, `wood`, `oars` |
| `rug` | A rug with a plain field, border, bands or diamond medallion | `shape`, `width`, `depth`, `pattern`, `fringe`, `soft`, `accent` |
| `sandpit` | A sandpit with broad timber seats, a bucket and a little sandcastle | `width`, `wood`, `accent`, `castle` |
| `sapling` | A branching young tree in a ceramic pot or in the ground, with optional hanging lanterns | `height`, `potted`, `lanterns`, `green`, `accent` |
| `scales` | Counter scales with a graduated dial and a metal pan | `accent`, `metal`, `fruit` |
| `schooldesk` | A school desk and matching chair on steel runners, with an exercise book and pencil | `junior`, `wood`, `metal`, `accent`, `book` |
| `sconce` | A wall lamp with a curved arm and a globe, candle, stepped fan or star | `shade`, `reach`, `metal`, `light`, `accent` |
| `seesaw` | A timber seesaw on steel cheeks with hand grips and rubber stops | `wood`, `metal`, `accent` |
| `sewingmachine` | A cast sewing machine with a hand wheel, thread, needle and cloth under the foot | `metal`, `accent`, `fabric` |
| `shed` | A timber garden shed with a felt roof, a little window and a braced door | `trim`, `felt`, `wood` |
| `shelf` | A bookcase with rows spaced to fit books, optional things where no books are, and a centre divider when wider than 1 m | `width`, `height`, `boards`, `back`, `full`, `plant`, `wood`, `accent`, `covers`, `things` |
| `shoebench` | Hall bench with two slatted shoe racks and a loose seat pad | `pairs`, `pad`, `wood`, `metal`, `fabric` |
| `shower` | A glass enclosure with a sliding door, rain head and mixer over a drained tray | `width`, `era`, `wood`, `metal` |
| `signpost` | A signpost at a way, with the names on its boards | `height`, `arms`, `long`, `wood`, `board`, `letters` |
| `sinkunit` | A sink and draining board with sliding cupboards below and optional wall cupboards | `width`, `upper`, `era`, `wood`, `fronts`, `metal` |
| `sledge` | A mountain sledge with curled horns and steel runners | `length`, `wood`, `metal`, `accent` |
| `slide` | A playground slide with a ladder, a guarded platform and a low runout | `wood`, `metal`, `accent`, `era` |
| `sofa` | A sofa with seats to fit its width. `era` gives it low, rolled or square arms | `width`, `arms`, `era`, `wood`, `fabric`, `cloth`, `pillows`, `accent` |
| `springrider` | A painted duck on a coil spring, with a foot bar and handles | `metal`, `accent`, `paint` |
| `sputnik` | A Sputnik ceiling lamp with opal globes in flared sockets radiating from a ball | `arms`, `radius`, `spread`, `stem`, `globe`, `metal`, `light` |
| `stall` | A market stall with a striped awning and two tiers of goods | `width`, `goods`, `wood`, `accent`, `snow` |
| `starmobile` | A star mobile with a moon lamp inside a ring of dangling stars | `stars`, `diameter`, `drop`, `metal`, `accent`, `light` |
| `stepstool` | A two-step stool with notched cheeks, a hand slot and inset grip strips | `width`, `slot`, `wood`, `accent` |
| `stool` | A round stool on splayed legs with a footrest | `height`, `wood`, `metal` |
| `stove` | An oven with induction, hotplates, gas burners or a wood fire | `era`, `hotplates`, `enamel`, `metal`, `accent` |
| `streetlamp` | A square or six-sided lantern on a post or hanging from an arm | `height`, `form`, `lantern`, `hexagonal`, `metal`, `light` |
| `swing` | Two swings on a timber frame, with chains or ropes | `compact`, `wood`, `metal`, `accent` |
| `table` | A dining table with extra legs on oblong tops over 2.2 m | `shape`, `width`, `depth`, `era`, `wood`, `top`, `runner`, `soft` |
| `tablelamp` | A small lamp for a table or a chest | `height`, `base`, `stuff`, `accent`, `wood`, `metal`, `shadeShape` (cone, drum or bell), `soft` |
| `tabletennis` | An outdoor table tennis table on concrete trestles with a steel net | `metal`, `paint`, `bats` |
| `taskchair` | A swivel chair with a padded back and five castors | `fabric`, `metal`, `arms`, `high` |
| `tavernset` | A Greek café table with two painted rush-seat chairs | `paint`, `wood`, `rush`, `round` |
| `telescope` | A refracting telescope in a fork on a tripod or a pedestal, with a drawtube and an optional finder | `length`, `angle`, `mount`, `finder`, `paint`, `metal`, `wood` |
| `tent` | A dome tent for a garden or a camp: two poles cross over it, one goes in from its front | `width`, `height`, `open`, `porch`, `ropes`, `fabric`, `accent`, `metal` |
| `toilet` | A glazed bowl with a lifting lid and a concealed, close coupled or raised cistern | `era`, `porcelain`, `wood`, `metal` |
| `tools` | A board with a hammer, a handsaw, tongs and chisels | `width`, `wood`, `metal`, `accent` |
| `trafficlight` | A traffic light: a pole at a corner, with an arm out over the road | `height`, `arm`, `lit`: red, yellow, green or none, `case`, `metal` |
| `treadmill` | A treadmill with side steps, handrails and a raised control panel | `length`, `metal`, `accent` |
| `trolley` | A serving trolley with lipped trays, a bent handle and four castors | `trays`, `width`, `wood`, `metal`, `accent` |
| `trough` | A wooden horse trough on two sleepers, full or dry | `full`, `wood`, `metal` |
| `tvbench` | A low cabinet with a television on twin feet, drop fronts and an open cable bay | `bays`, `screen`, `doors`, `wood`, `soft`, `metal` |
| `vanity` | A dressing table with an oval mirror, perfume bottles and optional globe lights | `width`, `drawers`, `lights`, `wood`, `metal`, `accent` |
| `vase` | A small vase, to stand on something | `bodyHeight`, `twigs`, `accent` |
| `vegetables` | A raised bed of vegetables, herbs or sunflowers in rows, with snow in winter | `width`, `depth`, `rimHeight`, `crop`, `shell`, `finish`, `snow` |
| `wagon` | A freight wagon on spoked wheels with an optional canvas cover | `covered`, `wood`, `metal`, `accent`, `canvas` |
| `walllantern` | A porch lantern with a swept wall bracket, tapered glass and a hipped cap | `lantern`, `bars`, `metal`, `light` |
| `wallshelf` | A wall shelf on folded steel brackets, with an optional lip for pictures | `width`, `use`, `full`, `plant`, `wood`, `metal`, `accent`, `covers`, `things` |
| `wallunit` | Uprights and shelves with optional cupboards and a double bay for a desk or television | `bays`, `levels`, `centre`, `cupboards`, `wood`, `soft`, `metal` |
| `wardrobe` | A wardrobe with wooden or painted doors sized to fit its width | `width`, `height`, `era`, `drawers`, `mirror`, `wood`, `fronts`, `metal` |
| `washer` | A washing machine with a glass porthole or a top lid, with an optional tumble dryer | `dryer`, `era`, `metal`, `accent` |
| `washstand` | A barber basin with a swan neck tap, lotions and a framed mirror | `width`, `wood`, `accent`, `arch` |
| `weights` | Two tiers of dumbbells with a full height mirror behind them | `pairs`, `metal`, `mirror` |
| `well` | A stone well with an open rim and optional roof and winch | `width`, `covered`, `stone`, `wood`, `roof`, `snow` |
| `whiteboard` | A whiteboard with a marker tray and a geometry lesson | `width`, `metal`, `lesson` |
| `winerack` | A wooden wine rack with square bins or a diagonal lattice and bottles laid on their sides | `width`, `height`, `diagonal`, `back`, `full`, `wood`, `accent` |
| `wingchair` | A deep armchair with upholstered wings and a loose pillow | `width`, `height`, `wood`, `fabric`, `cloth`, `pillow`, `accent` |
| `workbench` | A workbench with work in progress and a drill, anvil, throwing wheel or wheel truing stand | `width`, `trade`, `machine`, `wood`, `metal`, `accent` |

- **Another file takes the place of one**: one the look names in `kinds`, or one the host has under that very name. The host is asked for it
  (`filesOf`, `read`, `puts`) and gives `null` when it has none; an error counts as none, too. With `"kinds": { "armchair": "sofa" }` it is asked for `sofa`, and its file
  of that name is then the armchair as well.
- `STANDARD_PIECES` has the names with their line, `standardPieces()` all of them with their options (a JSON Schema) and their text, `standardPiece('sofa')`
  one. **To make one's own, copy the text** into `my-sofa.prop.ts` and change it.
- Each says [what it can be used as and where it fits](programs.md#what-a-file-says-about-itself): `findInStock(STOCK, { role: 'seat' })`.
- A text is only loaded when a house names the piece. A later release may draw one differently; `freezeHouse` keeps it as it is.
- [examples/gnome](../examples/gnome) is a look with pieces of its own, a toadstool for an armchair and a leaf for a blanket. It furnishes any
  house that only names kinds. [examples/midcentury](../examples/midcentury) does the same with furniture of the fifties: slanted legs, bent shells.

### Chairs and climbing flowers

On a `chair`, `back: "curved"` wraps around the seat on two spindles and the rear legs. With `pad: true`, the rail has a lining.
For an oval upholstered back in a wooden frame, use `back: "padded"` and `era: "classic"`.

On a `pergola`, `vines: "overgrown"` covers the rafters with a canopy. The seed varies the leaves and hanging clusters.
Set `accent` to a lilac such as `#a78bd0` for wisteria.

### Shelves and tables

For **no books**, set `full: 0` on either `shelf` or `wallshelf`. Use `0.5` for half full or `1` for full rows.
Add `plant: true` with any of these settings, even on an otherwise empty shelf. The bookcase starts at `0.7` and the wall shelf
starts empty. Set `covers: "accent"` on `shelf`, `wallshelf` or `books` to colour all book covers in varied shades around `accent`
instead of the default mix. Set `things` on `shelf` or `wallshelf` to a piece name, list or weights (such as `{ "vase": 3, "books": 2 }`) to fill
the space where no books stand; with `full: 0` the boards are filled side by side, leaving out anything too large with a warning. On `plinth`, `form`
also takes any piece name, list or weights (`case: true` puts it under a glass hood). On the wall shelf, `use` chooses the board and its lip. The board gets deeper when its contents need room.

A `railing` runs straight along `width`, turns one or two corners with `left` and `right`, and climbs a stair with `rise` while
keeping its posts and bars upright. Choose `bars`, `glass`, `wood`, `turned`, `stone` or `stars` for `style`; `infill` tints
balusters, stone, glass or glowing finials, or leaves them to the style with `auto`.

On either shape of `coffeetable`, `shelf: true` adds a shelf with magazines. Set `laid: false` to leave the tabletop clear.


### In the hall and the music room
### Lighting and cellar shelves
A `pantry` puts rows of `jars` on its boards. Set `bins: false` to use the bottom board for jars too.
A `winerack` holds bottles on their sides. Set `diagonal: true` for diamond openings or `full: 0` to leave the rack bare.
For a row of caged lamps use `pendant` with `shade: "cage"`. A `garland` repeats its `span` and `lights` in each bay.
For curtains, `drop` measures from pole to hem, from 0.4 to 4 metres. Set `lift: 0` on the object for a hem at the floor.
On a `chandelier`, `arms` counts the lower candles. A second tier carries half as many, rounded up, with at least three.
On either piece choose `preserves`, `potions` or `bottles` for `goods`.
On the `grand`, `open: ["key cover"]` uncovers the keyboard and leaves the lid down. Use `open: true` to lift both.
Set `support` on a `barrel` to `lying` or `cradle` to face the head towards the front. Its height includes the cradle.
The `candlehoop` carries six above for every ten below. Both take `drop` from the ceiling to the lowest part.
The `floorclock` shows the chosen `hour` and `minute` and its door opens to the weights and pendulum.
The `hutch` fits its doors to the width. Set `glazed: true` for glass doors above the counter and
To put `chess` on a table, give it `stands` with the table's id. Allow 8.8 times the side of a square for the board
With `posts: true` it stands on the ground. Without posts it hangs just below the ceiling.
`goods: "empty"` to fill the shelves yourself. On the `hallstand`, `junior: true` lowers the pegs and bench together.
with its border. The `billiards` table sets its size and the balls for the break by `game`.

### Fitted furniture

[The flat](../examples/fitted/flat.house.json) and [the family kitchen](../examples/fitted/family.house.json) share
[one look](../examples/fitted/clay.look.json). Keep the three files together. The flat uses the back of a cube shelf to divide
the sleeping area from the table. The desk lamp stands on `wallunit/bay 2 board 3`. Count bays from the left and boards from the floor,
including the spaces left out for knees and a screen.

- `cubes` has 33.2 cm openings on a 35 cm grid. With `lying` the rows and columns trade places before the inserts go in.
  A seed picks the inserts for `mixed`. Use `below` for baskets just along the floor.
- `wallunit` is 60 cm per bay plus 24 mm overall. A desk or television recess takes two bays together. The desktop is 76 cm high.
- On a `wardrobe`, combine `era: "classic"` and `fronts: "#efe9dd"` for painted panels below a wooden crown.
- `closet` takes one or two pairs of 80 cm bays. The sliding leaves pass each other on separate tracks. Open one at a time
  to reach the shelves. The drawers below have their own fronts.

#### Fitted kitchens

```json
{ "from": "kitchenrun", "options": { "width": 3.6, "left": 2.4, "right": 1.8, "window": 1.8, "hob": "left" } }
```

- `width` includes the corners. A positive `left` or `right` adds that many metres **past** a 70 cm corner.
  The example is 3.6 m across and 3.1 m deep. The two sides need at least 2.3 m across for a metre of walking space.
  `shape: "corner"` still supplies a right return of 1.8 m. Its fronts now slide into the blind corner and the tops meet on a mitre.
- `shape: "paired"` adds a matching island with a 1.15 m aisle beyond the deepest counter. For an island alone
  use `shape: "island"`. Both have a breakfast overhang. Use `equipment: "storage"` for cupboards and drawers alone.
- `equipment` also takes `washing`, `cooking`, `full` (both, the default), `complete` (also an oven tower and larder)
  and `vented` (extraction in the hob). Use `fridge: false` to leave out the fridge.
  The original straight run still adds a fridge from 2.1 m and a dishwasher from 2.7 m with full equipment.
- The planner tries `sink`, `hob` and `tall` on the legs you name (`main`, `left`, `right`, also `island` for sink and hob).
  With `auto` or when they do not fit, it compares the available legs. Washing and cooking come first, with space
  to prepare food between them. The dishwasher goes beside the sink when there is room. Tall units go at a free end.
  A short return can be entirely taken up by the blind cupboard. A very small kitchen may have to do without an appliance.
- `window` measures to the centre of one opening from the left end of the main run. Zero means no window.
  `windowWidth` defaults to 1.2 m. The sink favours that spot. The wall cupboards and tiles stop short of the opening.
  `upper: false` leaves off all the wall cupboards, splashback and hood.
- Choose `bars`, `plain` (without handles) or `country` for `fronts`. Use `accent` below, `enamel` above and on the
  tall doors, `metal` for the pulls and plinth. The `worktop` is `wood` in the given wood, `stone` or `steel`.
  The colors take material names too.
- Use `stands: "id/worktop"`, `"id/return"` (right), `"id/left return"` or `"id/island top"` with the id of the run.
  Keep clear of the bowl and hob.

### Bath and kitchen

`basin` takes `basins: 2` for two bowls on a 1.4 m stand. The washing machine takes `dryer: true` for a stack.
Use `filled: false` for an empty bathtub. In a room, the id of the bathtub is still `tub`.
The gnome look gives it a cask and keeps food in a hollow stump. The midcentury look pairs a two-tone fridge with a coil range.

`sinkunit` fits where there is no room for a fitted kitchen. Use `upper: false` under a window. The separate `island` is a table
with drawers. For a closed cupboard with a finished back, use `baseunit`. Each bay has a door and a drawer above it.

A piece with `as: 'kitchen'` marks a part called `worktop` with `rest: true` and cuts the sink out of it first.
Then `place: { on: 'units' }` uses the worktop and leaves the bowl free, even with shelves above it. Use a shelf by name,
such as `units/wall 1 shelf`. Slide one door of each pair at a time.

Use `cornershower` between two walls. Its door hinges on the wall side. Set `right: false` for glass on the left.
A `basin` with `round: true` has a raised bowl. On a filled `bathtub`, `bubbles: true` adds foam and a rubber duck.

### Japanese rooms

[The Japanese look](../examples/japanese/japanese.look.json) and its pieces are named from `examples/`, as in
[the post town](../examples/post-town.scenery.yaml). Give the house `"look": "japanese/japanese.look.json"` and the room `"from": "dining"`.
The same room now puts floor cushions at a low table. A cushion is 9 cm high, the tabletop 35 cm. With `laid: true` a tea tray stands on it,
so the whole piece is higher. Use `laid: false` for a bare top.

| Kind | What stands there |
| --- | --- |
| `bathtub` | A deep wooden ofuro with a stool and pail for washing beside it |
| `table`, `coffeetable` | Chabudai, round or oblong |
| `chair`, `armchair` | A zabuton or a legless chair with a curved back |
| `sofa`, `bench` | A low wooden platform with loose cushions |
| `rug`, `bed` | Tatami laid together, a futon with a folded quilt |
| `desk` | A writing desk with paper, a brush and an inkstone |
| `wardrobe`, `dresser`, `nightstand` | A step chest, a tansu and the small size of the same chest |
| `shelf` | Staggered shelves with sliding doors below |
| `tablelamp`, `floorlamp` | A round paper lamp and a standing andon |
| `screen` | A folding screen with a moon over hills. Ask for this one by hand |

The step chest stores clothes. The stairs from one floor to another are still stairs. For two sliding doors on separate tracks,
see [the shelf](../examples/japanese/shelf.prop.ts). Each has its own `joint`, with opposite distances along x for `by`. Leave room for
the pull of the back one to pass behind the other door.

### One file or two

**One file is one way of building, not one style.** An option is for what stays the same piece: its size, colors and materials, and details such as the
form of its legs, round edges, handles, a pillow, how many drawers or seats. As soon as a value would swap most of the parts, it is a file of its own: a
wing chair, a stool from a log and a toadstool are no values of an armchair. `era` may be an option where it only changes details.

**A look joins both**: its `values` set the options, its `kinds` say which file a thing is.

So a file stays small: usually 3 to 8 options and some 40 to 90 lines, which somebody can read, copy and change. Options with these names mean the same in all
of them and have the same defaults, so that a room fits together without a look:

| Option | What it is | Without it |
| --- | --- | --- |
| `wood` | the color of all wood | `#b38a5e` |
| `fabric`, `cloth` | the color of what one sits on; what it is: `fabric`, `velvet`, `leather`, `checked`, `stripes` | `#6f8a80`, `fabric` |
| `soft` | the color of rugs, blankets and lampshades | `#e6dac4` |
| `accent` | one strong color: pillows, vases, a few books | `#cf8a3c` |
| `metal` | the color of handles, rods and frames | `#3b3d40` |
| `era` | the form of legs and edges: `modern`, `classic`, `rustic` | `modern` |

## Limits

- Materials of a house can be named in a prop, but then it only looks right in houses that have them.
- A prop has one surface per part and no slots to paint: its colors change by its `options`.
- A list in the look of a house written by hand always gives the same one: a house has no seed.

## Later

Nothing of this is built.

1. **In a film**: a function that gives the three.js object of a prop by itself, without a house around it.
2. **In a scenery, at any place**: `things: [{ from: cart.prop.ts, at: square }]`. A piece of one's own can take the place of what
   [stands there](scenery.md#around-the-houses), but not be put somewhere else. What a place is called there is open.
3. **Models from elsewhere**: [`.glb` files](models.md) are a trial. Not built: CAD parts, a model on a piece (`put`) or in a look, and more than one box
   for the checks. How to rebuild one as a piece with parts and options: [from-models.md](from-models.md).

Open:

- **A house as a prop**, for a doll's house or a village of houses made by hand. The latter stands in `changes` of a [scenery](scenery.md#changes-by-hand).
