# Layouts: how places are laid out

A **layout** says where the streets of a place are, what is left open between them and where houses may stand. It is plain data. An
algorithm makes one from a few words, a person can write one, and everything after it (houses, gardens, trees, lamps, the ground) only
sees the data. Decided 2026-12-30; what is built is said at each point.

## Why

`village` winds up to five ways out of a round square, and `city` is a grid of straight ways. Ten seeds of a village are ten times the same
spider. New kinds of places (an old town, a town on canals, one that climbs a hill) need streets that meet each other, blocks of any shape
and more than one open place. Each kind is an algorithm of its own, and all of them end in the same data.

## The file

```yaml
style: fachwerk
layout: old-town                                  # a kind, with its defaults
layout: { kind: old-town, houses: 90, names: [Mill Lane, Church Way] }
layout: { square: [[-14, -9], …], ways: [{ name: Mill Lane, line: [[0, 9], [4, 40], …] }], houses: 40 }   # drawn by hand, or kept
```

- `layout` stands beside `village` and `city`; a file has one of the three. These two stay as they are for now.
- `kind` is one of `LAYOUTS`, a table with the options of each, checked and described as those of a style are.
- Without `kind` it is data. `freezeLayout(grown)` writes what an algorithm has made in this form; the same place grows from it.
- `houses` counts as in a village: how many plots, from the middle outwards, get one.

## The data

```ts
interface Streets {
  /** The first is the square around [0, 0]. */
  open: { id: string; outline: P2[]; is: 'square' | 'green' | 'yard' }[]
  ways: { id: string; name: string; line: P2[]; wide: number; is: 'street' | 'lane' | 'alley'; until?: string; through?: true }[]
  /** Kept free for something large: a church, a gate, a keep. Its front is in the south at rotation 0. */
  sites?: { id: string; is: string; at: P2; rotation: number; half: P2 }[]
  /** Where houses may stand. Left out, they line the ways (`plotsBeside`). */
  plots?: Plot[]
}
```

- **Ways are a network.** A way begins at the square, at another way, or beyond the edge (`through`); it ends beyond the edge, or at what `until`
  names: a way, the square, water, or itself, which is a dead end. Where two meet they share a point, to the millimetre.
- **Blocks are not data**: they are what the network encloses, and `blocksIn(ways)` finds them for whoever needs them (yards, metrics, pavements later).
- **Heights** come from the hills, as today. A way that is to climb gets `is: 'stairs'` later, and levels above each other (bridges between roofs, cliffs)
  will be a `level` of ways and plots. No algorithm of the first round needs either, and nothing may rest on there being only one height per point.

## From streets to plots

`plotsBeside(streets, room, how)` is shared by all kinds: it walks along both sides of each way and puts one plot after the other, `wall to wall` or with gaps, turned as the way runs
there, away from corners, other ways, open places and sites, and never into another plot. An algorithm decides where streets go; it does not
have to know about roofs that would touch.

Houses fill up by the distance **to walk** from the square, so a place with 30 houses is the heart of the same place with 90.

## What an algorithm keeps to

- `(ask, dice) → Streets`, in a file or folder of its own under `src/scenery/layouts/`. It knows the size of the ground, its hills, how wide and deep plots
  are and how many houses there are to be. No three.js, no `Math.random`, no `Math.hypot`; each decision has dice by name.
- A fixed amount of work: numbers of steps, never a time limit. A layout for 100 houses takes less than 300 ms.
- One more house, or another name, moves no street.
- Ids stay: ways by their name, plots by way, side and number.

## How one is judged

By eye and by numbers, both on **ten seeds**, never on one.

- `formshot x.scenery.yaml --view map --row '{seed: 1}' …` draws ten plans in some seconds.
- `bun scripts/layouts.ts <file> --seeds 10` prints a line for each seed, the numbers of `measure(streets, plots)`: houses that found a place, crossings, dead ends,
  how crooked the ways are, sizes of blocks, the share of the ways that has houses, the furthest walk to the square, and milliseconds. The village and the city are in it for comparison.
- `test/layouts.test.ts` holds for every kind, every seed and several styles: no plots meet, none lies on a way, all ways are connected to the square, every front is at its way,
  as many houses as asked for (or a warning), the same twice.

## The kinds

| Kind | Idea | State |
| --- | --- | --- |
| `old-town` | paths worn in by people who walk between the well, the church, the gates and their houses | first |
| `canals` | rings and spokes of water with quays on both sides, a bridge at each crossing | next |
| `river-city` | streets follow a field that bends with the water; boulevards, quays | |
| `hill-town` | switchbacks to a church or a keep, stairs straight up between them | |
| `garden-suburb` | loops and closes around a small green | |
| `spiral`, `stacked`, `crater`, `islands` | places nobody has seen | need levels, or water of their own |
