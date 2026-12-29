/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

interface Standard {
  about: string
  load: () => Promise<{ default: string; options: Options }>
}

/** The pieces that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD: Record<string, Standard> = {
  armchair: {
    about: 'A light armchair: cushions in an open wooden frame',
    load: () => import('./armchair.js'),
  },
  bed: {
    about: 'A bed with its head at the back, for one or two',
    load: () => import('./bed.js'),
  },
  bench: {
    about: 'A bench of boards, for a garden or a hall',
    load: () => import('./bench.js'),
  },
  books: {
    about: 'A few books on each other, to lie on something',
    load: () => import('./books.js'),
  },
  bridge: {
    about: 'A bridge for a way, from left to right: of boards on posts, or of stone with an arch below',
    load: () => import('./bridge.js'),
  },
  busstop: {
    about: 'A bus stop: a shelter of glass that is open to the front, with a bench in it and a sign',
    load: () => import('./busstop.js'),
  },
  campchair: {
    about: 'A folding chair for a camp: cloth between crossed rods',
    load: () => import('./campchair.js'),
  },
  campervan: {
    about: 'An old camper van in two colors, with its nose at the front',
    load: () => import('./campervan.js'),
  },
  car: {
    about: 'A car with its nose at the front: a sedan, a taxi, a family car, a van, a pickup or a truck',
    load: () => import('./car.js'),
  },
  chair: {
    about: 'A chair for a table or a desk',
    load: () => import('./chair.js'),
  },
  coffeetable: {
    about: 'A low table before a sofa, or a small high one beside a seat',
    load: () => import('./coffeetable.js'),
  },
  desk: {
    about: 'A desk to sit at from the front, with a chest of drawers under one end',
    load: () => import('./desk.js'),
  },
  dresser: {
    about: 'A chest of drawers',
    load: () => import('./dresser.js'),
  },
  floorlamp: {
    about: 'A floor lamp with a shade of cloth',
    load: () => import('./floorlamp.js'),
  },
  fountain: {
    about: 'A fountain for a square: a round basin with a column, from whose bowl the water falls',
    load: () => import('./fountain.js'),
  },
  gazebo: {
    about: 'A folding gazebo: a pointed roof of cloth on four thin legs',
    load: () => import('./gazebo.js'),
  },
  hydrant: {
    about: 'A fire hydrant, as it stands at the kerb of a city',
    load: () => import('./hydrant.js'),
  },
  jetty: {
    about: 'A jetty of boards on posts, from the shore on the left out into the water on the right',
    load: () => import('./jetty.js'),
  },
  mailbox: {
    about: 'A mailbox for a pavement: a box with a round top on four short legs, one posts at its front',
    load: () => import('./mailbox.js'),
  },
  newsstand: {
    about: 'A newsstand: a kiosk with papers and magazines, one buys from its front under an awning',
    load: () => import('./newsstand.js'),
  },
  nightstand: {
    about: 'A small chest beside a bed: drawers above, open below',
    load: () => import('./nightstand.js'),
  },
  plant: {
    about: 'A plant with large leaves in a pot: each seed grows in its own way',
    load: () => import('./plant.js'),
  },
  rowboat: {
    about: 'A rowing boat with its bow at the front, empty but for the oars',
    load: () => import('./rowboat.js'),
  },
  rug: {
    about: 'A rug',
    load: () => import('./rug.js'),
  },
  shelf: {
    about: 'A bookshelf, filled by chance: each seed has other books in it',
    load: () => import('./shelf.js'),
  },
  signpost: {
    about: 'A signpost with a name on its arms, which point to the right; `changes` write another one: name 1',
    load: () => import('./signpost.js'),
  },
  sofa: {
    about: 'A sofa with loose cushions; how many seats it has follows from its width',
    load: () => import('./sofa.js'),
  },
  stall: {
    about: 'A market stall under a striped awning; one buys from its front',
    load: () => import('./stall.js'),
  },
  streetlamp: {
    about: 'A street lamp: a lantern on a post, or hanging from an arm to the front',
    load: () => import('./streetlamp.js'),
  },
  table: {
    about: 'A table to eat at, for two to ten',
    load: () => import('./table.js'),
  },
  tablelamp: {
    about: 'A small lamp for a table or a chest',
    load: () => import('./tablelamp.js'),
  },
  tent: {
    about: 'A dome tent for a garden or a camp: two poles cross over it, one goes in from its front',
    load: () => import('./tent.js'),
  },
  trafficlight: {
    about: 'A traffic light at a corner, with an arm over the road to the left; its lamps look to the front',
    load: () => import('./trafficlight.js'),
  },
  vase: {
    about: 'A small vase, to stand on something',
    load: () => import('./vase.js'),
  },
  wardrobe: {
    about: 'A wardrobe with doors; how many follows from its width',
    load: () => import('./wardrobe.js'),
  },
  well: {
    about: 'A well: a ring of stones, with a bucket on a winch under a small roof',
    load: () => import('./well.js'),
  },
}

export const isStandard = (kind: string): boolean => Object.hasOwn(STANDARD, kind)
