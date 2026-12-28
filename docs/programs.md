# One contract for all programs: piece, room, house, scenery

The way of working this is for: somebody has several first versions made from a few lines, picks one from a sheet of pictures, and then only
polishes. So a file on every level is the same thing: **options and one function**.

```ts
export const options = { width: { type: 'number', minimum: 0.65, maximum: 1.1, default: 0.8 } } as const

export default function armchair(where: Where, dice: Dice, set: OptionsOf<typeof options>) {
  return { name: 'Armchair', parts: [part('seat', { … }), set.pillow && part('pillow', { … })] }
}
```

`where` is what it may know of its surroundings, `dice` chance by name, `set` all options. It gives plain data.

| Level | File | Hears | Gives | State |
| --- | --- | --- | --- | --- |
| Piece | `*.prop.ts` | how high the room is | parts, small things on it | **built**, [props](props.md) |
| Room | `*.room.ts` | walls with their free stretch, doors, windows, what is there | things with a `place`, colors | planned |
| House | `*.style.ts` | the plot: size, slope, neighbours' sides | a `House` | **built**, [sceneries](scenery.md); rooms by name planned |
| Scenery | a data file | nothing | plots that name a style | **built** |

## Rules

Built, for pieces, and as far as they apply for styles:

1. **Helpers check at once** and give back what they made: a mistake has its line. What is made and not given back is a warning.
2. **One way to name a file of the next level**: `from`, `options`, `seed`.
3. **What fails is replaced by something plain or left out**, the rest is there, and the reason names file and line. Wrong options are the
   fault of the file that asked.
4. **What is filled in never gets into the written file.**
5. **Without a seed it is the id**, or for what a program puts somewhere, the seed of that and the id there. So things differ, and stay as they are.
6. Options are read without making anything, the same ones everywhere (`src/sandbox/options.ts`), and all files run through one place
   (`src/sandbox/generator.ts`).

## Looks

A **look** is plain data that every level hears, written in place or as the name of a JSON file (`"look": "rustic.look.json"`):

```json
{ "values": { "era": "rustic", "wood": "#8a5f38", "accent": ["#c9402f", "#e0a030"] }, "kinds": { "armchair": "toadstool.prop.ts" } }
```

- **`values`**: each program takes those it has an option for, if the value fits; the others are not for it, and nobody hears of them.
  An option of another name says which one it takes: `beams: { …, look: 'wood' }`. A value for `beams` itself is stronger.
- **A list means one of these**, rolled once per house: all its things have the same one. In a scenery it goes by the seed and the plot. A
  house by itself has no seed, so there a list always gives the same one.
- **`kinds`**: which file stands for a kind of thing, a `from` without an ending (`"from": "armchair"`). Without one it is what the host
  has under that very name, else the [standard piece](props.md#standard-pieces); of a kind that has none the thing is missing, with the line to write. Options the named file doesn't have fall away.
- `look` may stand in a scenery, on a plot (in `changes`), at a house, a room and a thing. An inner one is laid over the outer one, name by name.
  The one of a room only counts for the pieces in it, as long as no program makes rooms.
- **Who wins**, weakest first: the default in the file, the look from the outside in, what the file above asks for (`options`), what
  somebody changed by hand (`options` in `changes`). A look is always the weaker one, also on one plot: where the scenery sets `walls`, its house
  needs `options: { walls: … }` there.
- What is wrong in a look is left out and the rest counts: a warning with the line in its file. Written in place it is an
  error at that field.
- Names to agree on: `fabric` (seats), `soft` (curtains, rugs), `cloth`, `wood`, `metal`, `accent`, `era`, as in the
  [standard pieces](props.md#one-file-or-two), and `walls`, `roof`. Styles and pieces
  only follow a look in what they have an option for. The [styles that come along](scenery.md#options-of-a-style) take a color for
  `walls`, `roof`, `wood` (all of it) and `accent` (shutters, doors).

## Changes by hand

They survive making it again:

```yaml
changes:
  square-2: none
  mill-lane-l3: { seed: 2, changes: { front-door: { surface: '#b3261e' } } }
```

- An id, and `none` or what is different: `seed`, `options`, `from`, `look`, a plain field, and `changes` for what is in it. `null` takes a field away.
- `changes` may stand in a [scenery](scenery.md#changes-by-hand), by plots, and at a thing with `from` in a [house](props.md#changes-by-hand), by parts. Inside
  of these it goes on: the things of the house, their parts, the parts of what stands on them, six deep at most.
- Everything is made as if there were no changes, and they are laid over it: without the chair nothing else moves. A change whose thing is gone
  stays, does nothing, and says so. One that would leave something broken is left out, with the reason, and the thing is as it
  was made.
- A name or an id can't be changed, for the change is found by it.
- So a program names things by what they are for (`chair-left`, not `thing-7`), names its dice after them, and makes last what is only there sometimes.

## Freezing

A seed is no promise over releases. For a finished film, or for a file that goes elsewhere, the made data takes the place of what made it:

- `freezeHouse(house, files, { ids })`: pieces, all or some, become parts with a `recipe` that keeps their sliders.
- `freezeScenery(scenery, grown, ids)`: houses, all or some, stand in `changes` of their plots as they are.

Built from it, everything is exactly the same as before. What is frozen no longer follows a look, a seed or its file.

## After that

1. New words of `Place`: a list of places in order, `opposite`, `around`, `beneath`, a group placed as one.
2. `*.room.ts`: placing, ways to walk, and what was left out for want of room. It goes around what is in the room already.
3. Rooms to sleep, cook and eat in, from the [standard pieces](props.md#standard-pieces), and more of these: for a kitchen, a bath, a garden.
4. `scale` beside a scenery, a house or a piece: made and checked at normal size, scaled as a whole at the end.
5. Helpers for styles: `wall(id, …)`, `opening(id, …)`, `object(id, …)`.
6. The workshop edits such a file instead of adding steps, if a comparison shows that pieces get as good that way.
7. Inner walls and stairs in one style, with a camera going in.

A trial of the first three with a living room showed what still looks bad then: small rooms are much
alike, large ones keep an empty half, and in an L-shaped room things are left out rather than another arrangement tried.
