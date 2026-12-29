# A house from a few lines

A [style](scenery.md#a-style-as-a-program) makes the houses of a village. It makes a single one as well: a house file may name a style instead of
floors, walls and all the rest.

```json
{ "from": "timber", "seed": 7, "wishes": { "bedrooms": 4, "baths": 2, "kitchen": "back" }, "changes": { "living.sofa": "none" } }
```

```ts
const { house, problems, plain } = await growHouse(file, { styleOf: (name) => textOf(name), read })
```

`growHouse` (`formhouse/scenery`) gives a whole `House` with rooms, stairs, doors and furniture, as plain data: it is drawn, checked and measured as any other. The
same lines give the same house, within one release. So one looks at a few seeds, takes one, sets options, and changes by hand what is left to change.

| Field | What it says | Without it |
| --- | --- | --- |
| `from` | the style: one of `STYLES`, or a `.style.ts` by the name its host knows it by | needed |
| `seed` | a whole number; another one is another house | 1 |
| `options` | what [the style has to set](scenery.md#options-of-a-style) | its defaults |
| `look` | what the style and all things in the house hear, or the name of a JSON file with it: [looks](programs.md#looks) | none |
| `wishes` | what the rooms are to be: [below](#wishes-for-the-rooms) | what suits the house |
| `changes` | by the id of a thing what is different there, or `none`: [below](#changes-and-freezing) | none |
| `name` | what the house is called | what the style calls it |
| `plot` | `wide`, 6 to 24 m, and `deep`, 6 to 30 m: the room for house and garden | the largest its style asks for |
| `inside` | `false`: only what one sees from outside, which takes a fraction of the time | with its inside |
| `version` | 1, as in any house | 1 |

- Who wins is as everywhere, weakest first: the default in the file of the style, the look, `options`, changes by hand.
- **The style hears** a plot by a street with nothing else near: `at` is `way`, `number` 1, the other sides `open`, the land level.
- **A file is one or the other.** With `from` and `floors` (or `roofs`, `objects`, `scene` …) it is an error. `isStyledHouse(file)` tells which it is, `checkHouse` says of
  one with `from` that `growHouse` makes the house.
- **`problems`** has everything with its place in these lines, as `checkHouse` has it. `checkStyledHouse(file, { styles })` says at once what can be said without growing
  anything. What is wrong with a field or an option is an error, and there is no house. A change that can't be done, a file that is missing and a wish without a place are
  warnings: the house is there without them. When a style fails, a plain house stands in for its own (`plain`), with an error at `from` that has the line.
  `style` has the same as `growScenery` tells it, for whoever works on the style.
- `STYLED_HOUSE_SCHEMA` is the JSON Schema, `styleOptions` has that of the options.
- For an editor: `growHouse` takes a `memory` and a `signal` as `growScenery` does.

## Wishes for the rooms

```json
"wishes": { "bedrooms": 4, "baths": 2, "rooms": ["study", "dining"], "kitchen": "back" }
```

| | |
| --- | --- |
| `bedrooms` | how many rooms to sleep in, 0 to 12: those for children and guests are among them |
| `baths` | how many bathrooms, 0 to 6. Without it a house with four rooms or more has at least one |
| `rooms` | others there must be: `living`, `kitchen`, `dining`, `study`, `sitting`, `children`, `guestroom`, `storeroom` |
| `kitchen` | where it lies, seen from the street: `front`, `back`, `left`, `right`. It has a wall to that side and lies in that half |

They are for [the step that makes the insides](scenery.md#inside-the-houses), so every style knows them, and a plot of a village takes them as well:
`changes: { square-3: { wishes: { baths: 2 } } }`.

- Walls and stairs are put so that there are rooms enough, and then the rooms that matter least are used for what is wished: a storeroom first, a dining room last. One
  always lives and cooks somewhere.
- **The outside follows no wish.** The style has made the house before anybody asks for rooms, so a cottage has no five bedrooms. What has no place is told and
  is no error: `wishes: 4 bedrooms wished, but the house has 2: it has room for 5 rooms on 1 storey: …`. More storeys (an option of most
  styles), a larger plot or another seed help.
- A house with an inside of its own keeps that, whatever is wished: those of `toadstool` have one round room a storey, a living room and a bedroom.

## Changes and freezing

`changes` reach everything in the house by its id, outside and inside, with the rules of [all changes](programs.md#changes-by-hand): `living.sofa`,
`kitchen-door`, `stairs`, `living` for the room itself (`{ "from": "study" }`). Outside each style has ids of its own, `front-door` or
`door-s`: they are in the `House` that was made. Changes stay when the look, an option or a wish changes, as long as there is a thing of that id.

**To freeze it, write `house` in the place of the lines.** It is plain data without a file, a seed or a style, so it is the same house from then on, whatever becomes of the style. Not when
`plain` is there: that is none to keep. From then on it is changed as any house is, things are added to it, and wishes and seeds are over. Its pieces have no sliders any more, as in a
frozen scenery. It has 60 to 350 kB.

## Later

- Things of one's own beside those of the style (`objects`), and the season and the hour (`scene`), without freezing it.
- Edits by hand that go into `changes` by themselves, as they do for rooms and pieces.
- A style that hears the wishes and makes the house as large as they need, or that brings the plan of its floors.
- More wishes: a room on a storey (a bedroom on the ground floor), a side for the living room, sizes.
