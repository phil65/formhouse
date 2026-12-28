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

## Next: looks and changes (not built)

**A look** is a small file of plain data that every level hears:

```json
{ "values": { "era": "rustic", "wood": "#8a5f38", "accent": ["#c9402f", "#e0a030"] }, "kinds": { "armchair": "toadstool.prop.ts" } }
```

- `values`: each program takes those it has an option for, if the value fits. A list means one of these, rolled once per house.
- `kinds`: which file stands for a kind of thing (`from: 'armchair'`, without an ending). Without one it is the standard piece, which comes with the
  package and can be replaced by the host.
- `look` may stand in a scenery, at a house, a room and a thing; a lower one is laid over the upper one, name by name.
- Who wins, weakest first: the file's default, the look from the outside in, what the program above asks for, what somebody changed by hand.
- Names to agree on: `fabric` (seats), `soft` (curtains, rugs), `cloth`, `wood`, `metal`, `accent`, `era`, `walls`, `roof`.

**Changes by hand** survive making it again:

```yaml
changes:
  square-2: none
  mill-lane-l3: { seed: 2, changes: { front-door: { surface: '#b3261e' } } }
```

- An id, and `none` or what is different: `seed`, `options`, `from`, `look`, a plain field, and `changes` for what is in it. `plots` of a scenery becomes this.
- Everything is made as if there were no changes, and they are laid over it: without the chair nothing else moves. A change whose thing is gone
  stays, does nothing, and says so.
- So a program names things by what they are for (`chair-left`, not `thing-7`), names its dice after them, and makes last what is only there sometimes.
- `freeze` puts the made data in the place of `from`, for a finished film: a seed is no promise over releases. `embedProps` is this for pieces.

## After that

1. New words of `Place`: a list of places in order, `opposite`, `around`, `beneath`, a group placed as one.
2. `*.room.ts`: placing, ways to walk, and what was left out for want of room. It goes around what is in the room already.
3. Some 15 standard pieces, and rooms to sleep, cook and eat in.
4. `scale` beside a scenery, a house or a piece: made and checked at normal size, scaled as a whole at the end.
5. Helpers for styles: `wall(id, …)`, `opening(id, …)`, `object(id, …)`.
6. The workshop edits such a file instead of adding steps, if a comparison shows that pieces get as good that way.
7. Inner walls and stairs in one style, with a camera going in.

A trial of the first three with a living room showed what still looks bad then: small rooms are much
alike, large ones keep an empty half, and in an L-shaped room things are left out rather than another arrangement tried.
