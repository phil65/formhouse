/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The pieces that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD: Record<string, Standard> = {
  apothecary: {
    meta: {
      about: 'A bank of labelled medicine drawers with brass pulls and a top shelf of amber bottles',
      roles: ['dresser', 'shelf'],
      tags: ['victorian', 'wood'],
    },
    load: () => import('./apothecary.js'),
  },
  armchair: {
    meta: {
      about: 'A light armchair: cushions in an open wooden frame',
      roles: ['armchair'],
      tags: [],
    },
    load: () => import('./armchair.js'),
  },
  artwall: {
    meta: {
      about: 'A freestanding gallery wall with a print on either side',
      roles: ['screen', 'picture'],
      tags: ['plain', 'contemporary'],
    },
    load: () => import('./artwall.js'),
  },
  barberchair: {
    meta: {
      about: 'A hydraulic chair with a headrest, padded arms and a ribbed footplate',
      roles: ['chair'],
      tags: ['midcentury', 'metal'],
      mass: 60,
    },
    load: () => import('./barberchair.js'),
  },
  barge: {
    meta: {
      about: 'A canal boat with a low cabin, brass portholes, a painted gunwale and a tiller at the stern',
      roles: ['boat'],
      tags: ['harbour', 'wood'],
    },
    load: () => import('./barge.js'),
  },
  barrel: {
    meta: {
      about: 'A hooped wooden cask standing upright, lying on its side or resting in a timber cradle',
      roles: ['barrel'],
      tags: ['rustic', 'wood', 'camp'],
    },
    load: () => import('./barrel.js'),
  },
  barstool: {
    meta: {
      about: 'A padded bar stool with a low curved back and a foot rail',
      roles: ['stool'],
      tags: ['metal', 'midcentury', 'elegant'],
    },
    load: () => import('./barstool.js'),
  },
  baseunit: {
    meta: {
      about: 'Kitchen base cupboards with a drawer over each door, a wooden worktop and a finished back',
      roles: ['counter'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./baseunit.js'),
  },
  basin: {
    meta: {
      about: 'One or two washbasins above drawers, a pedestal or a washstand with towels',
      roles: ['basin'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./basin.js'),
  },
  bathtub: {
    meta: {
      about: 'A soaking bath with a mixer at the foot, on a plinth, on feet or in a wooden surround',
      roles: ['bathtub'],
      tags: ['metal', 'wood'],
    },
    load: () => import('./bathtub.js'),
  },
  bed: {
    meta: {
      about: 'A bed with its head at the back, for one or two',
      roles: ['bed'],
      tags: [],
    },
    load: () => import('./bed.js'),
  },
  bench: {
    meta: {
      about: 'A bench of boards, for a garden or a hall',
      roles: ['bench'],
      tags: ['garden', 'wood'],
    },
    load: () => import('./bench.js'),
  },
  billiards: {
    meta: {
      about: 'A pool or snooker table with six drop pockets, two cues and the balls set for the break',
      roles: ['play'],
      tags: ['wood', 'cloth'],
    },
    load: () => import('./billiards.js'),
  },
  bistro: {
    meta: {
      about: 'A tubular garden chair with a bowed panel or rows of cord across its back',
      roles: ['chair'],
      tags: ['garden', 'mediterranean', 'metal'],
    },
    load: () => import('./bistro.js'),
  },
  board: {
    meta: {
      about: 'A framed slate with the menu in chalk and a steaming cup',
      roles: ['board'],
      tags: ['wood', 'cosy'],
    },
    load: () => import('./board.js'),
  },
  bollard: {
    meta: {
      about: 'A low path light with an overhanging cap and optional louvres',
      roles: ['streetlamp'],
      tags: ['garden', 'contemporary', 'metal'],
    },
    load: () => import('./bollard.js'),
  },
  books: {
    meta: {
      about: 'A few books in a stack or standing side by side',
      roles: ['books'],
      tags: [],
    },
    load: () => import('./books.js'),
  },
  bouquet: {
    meta: {
      about: 'A vase of cut roses or daisies with staggered stems and paired leaves',
      roles: ['vase'],
      tags: [],
    },
    load: () => import('./bouquet.js'),
  },
  bridge: {
    meta: {
      about: 'A bridge for a way, from left to right: of boards on posts, or of stone with an arch below',
      roles: ['bridge'],
      tags: ['wood', 'stone'],
    },
    load: () => import('./bridge.js'),
  },
  bunkbed: {
    meta: {
      about: 'Two bunks or a loft bed with a ladder at either end of the guard rail',
      roles: ['bed'],
      tags: ['wood', 'playful'],
    },
    load: () => import('./bunkbed.js'),
  },
  busstop: {
    meta: {
      about: 'A bus stop: a shelter of glass that is open to the front, with a bench in it and a sign',
      roles: ['busstop', 'bench'],
      tags: ['city', 'suburb', 'contemporary', 'glass'],
    },
    load: () => import('./busstop.js'),
  },
  cakecase: {
    meta: {
      about: 'A glass bakery case with brass mullions, iced cakes and fruit tarts',
      roles: ['bakery', 'display'],
      tags: ['glass', 'city'],
    },
    load: () => import('./cakecase.js'),
  },
  campchair: {
    meta: {
      about: 'A folding chair for a camp: cloth between crossed rods',
      roles: ['chair'],
      tags: ['camp', 'garden', 'cloth'],
      mass: 3.5,
    },
    load: () => import('./campchair.js'),
  },
  campervan: {
    meta: {
      about: 'An old camper van in two colors, with its nose at the front',
      roles: ['van'],
      tags: ['camp', 'midcentury'],
      mass: 2300,
    },
    load: () => import('./campervan.js'),
  },
  candlehoop: {
    meta: {
      about: 'One or two hoops of candles hung from a common stem on three stays apiece',
      roles: ['pendant'],
      tags: ['medieval', 'rustic', 'metal', 'festive'],
    },
    load: () => import('./candlehoop.js'),
  },
  car: {
    meta: {
      about: 'A car with its nose at the front: a sedan, a hatchback, a taxi, a family car, a van, a pickup or a truck',
      roles: ['car', 'van'],
      tags: ['city', 'suburb', 'contemporary'],
      mass: 1400,
    },
    load: () => import('./car.js'),
  },
  carousel: {
    meta: {
      about:
        'An old fairground carousel with galloping horses, a striped canopy and lights along the scalloped cornice',
      roles: ['play'],
      tags: ['victorian', 'festive', 'wood', 'metal', 'playful'],
    },
    load: () => import('./carousel.js'),
  },
  chair: {
    meta: {
      about: 'A chair for a table or a desk',
      roles: ['chair'],
      tags: [],
    },
    load: () => import('./chair.js'),
  },
  chandelier: {
    meta: {
      about: 'A chandelier with sweeping arms, candle sockets and optional crystal drops',
      roles: ['pendant'],
      tags: ['victorian', 'metal', 'elegant'],
    },
    load: () => import('./chandelier.js'),
  },
  chess: {
    meta: {
      about: 'An inlaid chessboard with turned men at the start, in the Spanish opening or in a rook ending',
      roles: ['play', 'ornament'],
      tags: ['wood', 'elegant'],
    },
    load: () => import('./chess.js'),
  },
  chest: {
    meta: {
      about: 'A lined storage chest with handles and a hinged flat or domed lid',
      roles: ['storage'],
      tags: ['wood', 'rustic'],
    },
    load: () => import('./chest.js'),
  },
  cinema: {
    meta: {
      about: 'A row of cinema seats that tip up separately between shared armrests',
      roles: ['bench', 'armchair'],
      tags: ['cloth', 'art-deco', 'elegant'],
    },
    load: () => import('./cinema.js'),
  },
  climbingframe: {
    meta: {
      about: 'Monkey bars with a rung ladder at one end and a rope net at the other',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./climbingframe.js'),
  },
  closet: {
    meta: {
      about: 'Paired wardrobe bays with hanging rails, shelves, drawers and a choice of hinged or bypass doors',
      roles: ['wardrobe'],
      tags: ['wood', 'contemporary'],
    },
    load: () => import('./closet.js'),
  },
  clothrack: {
    meta: {
      about: 'Bolts of patterned cloth on two rails with a shelf of folded linen',
      roles: ['sewing', 'shelf'],
      tags: ['cloth', 'wood'],
    },
    load: () => import('./clothrack.js'),
  },
  coatrack: {
    meta: {
      about: 'A wall rail with upturned coat hooks, a hat shelf and a choice of coloured tips',
      roles: ['coatrack', 'shelf'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./coatrack.js'),
  },
  coffeetable: {
    meta: {
      about: 'A low table before a sofa, or a small high one beside a seat',
      roles: ['coffeetable'],
      tags: [],
    },
    load: () => import('./coffeetable.js'),
  },
  coinwasher: {
    meta: {
      about: 'A front loading washer with a coin slot, programme dial and optional dryer above',
      roles: ['laundry'],
      tags: ['metal', 'industrial'],
    },
    load: () => import('./coinwasher.js'),
  },
  console: {
    meta: {
      about: 'A shallow console table with a beaded apron and a vase of flowers',
      roles: ['display'],
      tags: ['wood', 'elegant'],
    },
    load: () => import('./console.js'),
  },
  cordchair: {
    meta: {
      about: 'A garden chair strung with a fan of cords between two steel hoops',
      roles: ['chair'],
      tags: ['garden', 'midcentury', 'metal'],
    },
    load: () => import('./cordchair.js'),
  },
  cornershower: {
    meta: {
      about: 'A corner shower with glass on two sides, a hinged door and a rain head on the back wall',
      roles: ['shower'],
      tags: ['glass', 'metal'],
    },
    load: () => import('./cornershower.js'),
  },
  cot: {
    meta: {
      about: 'A nursery cot with slatted sides, solid ends and a mattress at two levels',
      roles: ['bed'],
      tags: ['wood', 'plain'],
    },
    load: () => import('./cot.js'),
  },
  counter: {
    meta: {
      about: 'A panelled counter with a till, an espresso machine and cakes, or beer taps and bottles',
      roles: ['counter'],
      tags: ['wood', 'metal', 'cosy'],
    },
    load: () => import('./counter.js'),
  },
  crates: {
    meta: {
      about: 'Slatted packing boxes or a sloping greengrocer stand full of produce',
      roles: ['storage', 'display'],
      tags: ['wood', 'village'],
    },
    load: () => import('./crates.js'),
  },
  cubes: {
    meta: {
      about: 'Square shelves with interchangeable doors, pairs of drawers and fabric baskets',
      roles: ['shelf'],
      tags: ['wood', 'contemporary'],
    },
    load: () => import('./cubes.js'),
  },
  curtain: {
    meta: {
      about: 'A pair of curtains on a pole with rings, drawn together or gathered at the ends',
      roles: ['curtain'],
      tags: ['cloth', 'cosy'],
    },
    load: () => import('./curtain.js'),
  },
  daybed: {
    meta: {
      about: 'A single bed with a slatted back, bolsters and loose cushions for daytime',
      roles: ['bed', 'sofa'],
      tags: ['cosy', 'wood'],
    },
    load: () => import('./daybed.js'),
  },
  deckoven: {
    meta: {
      about: 'A bakery oven with stacked stone decks, inspection windows, levers and separate controls',
      roles: ['bakery', 'cooking'],
      tags: ['industrial', 'metal'],
    },
    load: () => import('./deckoven.js'),
  },
  desk: {
    meta: {
      about: 'A desk to sit at from the front, with a chest of drawers under one end',
      roles: ['desk'],
      tags: [],
    },
    load: () => import('./desk.js'),
  },
  dishes: {
    meta: {
      about: 'A kitchen board with dough and a rolling pin, a plated meal or a stack of crockery',
      roles: ['cooking', 'ornament'],
      tags: ['wood', 'plain'],
    },
    load: () => import('./dishes.js'),
  },
  display: {
    meta: {
      about: 'A shop display from one tray at the window to five shelves of goods',
      roles: ['display', 'shelf'],
      tags: ['wood', 'city', 'village'],
    },
    load: () => import('./display.js'),
  },
  dresser: {
    meta: {
      about: 'A chest of drawers',
      roles: ['dresser'],
      tags: ['wood'],
    },
    load: () => import('./dresser.js'),
  },
  dressform: {
    meta: {
      about: 'A linen dress form with a waist tape on an adjustable stand',
      roles: ['sewing'],
      tags: ['cloth', 'elegant'],
    },
    load: () => import('./dressform.js'),
  },
  easel: {
    meta: {
      about: 'A studio easel with a picture between an adjustable shelf and a sliding clamp',
      roles: ['picture'],
      tags: ['wood', 'paper'],
    },
    load: () => import('./easel.js'),
  },
  firepit: {
    meta: {
      about: 'A garden fire in a spun bowl, a concrete table or a ring of fieldstones',
      roles: ['hearth'],
      tags: ['garden', 'camp', 'cosy'],
    },
    load: () => import('./firepit.js'),
  },
  firewood: {
    meta: {
      about: 'A winter supply of split firewood between two stakes with an optional cap or roof',
      roles: ['storage', 'hearth'],
      tags: ['village', 'wood', 'rustic'],
    },
    load: () => import('./firewood.js'),
  },
  fittingbooth: {
    meta: {
      about: 'A changing booth with a curtain on a rail, a mirror and a hook inside',
      roles: ['curtain', 'mirror'],
      tags: ['cloth', 'wood'],
    },
    load: () => import('./fittingbooth.js'),
  },
  floorclock: {
    meta: {
      about: 'A grandfather clock with a Roman dial, twin weights and a pendulum behind a glazed door',
      roles: ['clock'],
      tags: ['wood', 'glass', 'victorian'],
    },
    load: () => import('./floorclock.js'),
  },
  floorlamp: {
    meta: {
      about: 'A floor lamp with a shade of cloth',
      roles: ['floorlamp'],
      tags: ['cloth'],
      mass: 5,
    },
    load: () => import('./floorlamp.js'),
  },
  flowers: {
    meta: {
      about: 'A patch of wild flowers, lavender, star flowers or leafy herbs with optional glowing blooms',
      roles: ['plant'],
      tags: ['garden'],
    },
    load: () => import('./flowers.js'),
  },
  flowersteps: {
    meta: {
      about: 'A stepped stand of deep buckets of long stemmed cut flowers',
      roles: ['display'],
      tags: ['metal', 'village'],
    },
    load: () => import('./flowersteps.js'),
  },
  fountain: {
    meta: {
      about: 'A fountain for a square: a round basin with a column, from whose bowl the water falls',
      roles: ['fountain'],
      tags: ['city', 'stone'],
    },
    load: () => import('./fountain.js'),
  },
  fridge: {
    meta: {
      about: 'A refrigerator with a separate freezer, rounded single door or panelled ice chest',
      roles: ['fridge'],
      tags: ['metal', 'wood'],
    },
    load: () => import('./fridge.js'),
  },
  garland: {
    meta: {
      about: 'A string of lights in hanging bays, with optional stars and posts',
      roles: ['lamp'],
      tags: ['festive', 'garden', 'playful'],
    },
    load: () => import('./garland.js'),
  },
  gazebo: {
    meta: {
      about: 'A folding gazebo: a pointed roof of cloth on four thin legs',
      roles: ['gazebo'],
      tags: ['camp', 'garden', 'cloth', 'festive'],
      mass: 25,
    },
    load: () => import('./gazebo.js'),
  },
  globe: {
    meta: {
      about: 'A world globe on a tilted axis in a meridian ring, for a desk or the floor',
      roles: ['ornament'],
      tags: ['wood', 'metal', 'victorian'],
    },
    load: () => import('./globe.js'),
  },
  goal: {
    meta: {
      about: 'A small football goal with a sloping net and striped posts',
      roles: ['play'],
      tags: ['city', 'suburb', 'metal'],
    },
    load: () => import('./goal.js'),
  },
  grand: {
    meta: {
      about: 'A grand piano with a hinged lid and key cover, three pedals and an open score',
      roles: ['piano'],
      tags: ['wood', 'elegant'],
    },
    load: () => import('./grand.js'),
  },
  grass: {
    meta: {
      about: 'Clumps of arching grass with bottlebrush heads, silky awns, pampas plumes or brown reed heads',
      roles: ['plant'],
      tags: ['garden'],
    },
    load: () => import('./grass.js'),
  },
  hallstand: {
    meta: {
      about: 'A hall stand with coats on pegs, hats, a bench and shoes underneath',
      roles: ['coatrack', 'bench'],
      tags: ['wood', 'cloth', 'cosy'],
    },
    load: () => import('./hallstand.js'),
  },
  hearth: {
    meta: {
      about: 'A stone fireplace under an oak mantel with a hood and logs on the grate',
      roles: ['hearth'],
      tags: ['medieval', 'stone', 'rustic'],
    },
    load: () => import('./hearth.js'),
  },
  hitchingrail: {
    meta: {
      about: 'A stout timber rail between two posts, with iron rings for tying horses',
      roles: ['street'],
      tags: ['american', 'wood', 'rustic'],
    },
    load: () => import('./hitchingrail.js'),
  },
  hoop: {
    meta: {
      about: 'A basketball hoop with a marked backboard and a chain net on a cantilevered post',
      roles: ['play'],
      tags: ['city', 'suburb', 'metal'],
    },
    load: () => import('./hoop.js'),
  },
  hottub: {
    meta: {
      about: 'A round wooden hot tub with two hoops, optional steps and bubbling jets',
      roles: ['bathtub'],
      tags: ['garden', 'wood', 'nordic'],
    },
    load: () => import('./hottub.js'),
  },
  hutch: {
    meta: {
      about: 'A kitchen dresser with cupboards and open or glazed shelves of china or pantry jars',
      roles: ['shelf', 'counter'],
      tags: ['wood', 'glass', 'cosy'],
    },
    load: () => import('./hutch.js'),
  },
  hydrant: {
    meta: {
      about: 'A fire hydrant, as it stands at the kerb of a city',
      roles: ['hydrant'],
      tags: ['city', 'american', 'metal'],
      mass: 100,
    },
    load: () => import('./hydrant.js'),
  },
  island: {
    meta: {
      about: 'A kitchen island with a thick chopping block, drawers and a pot shelf',
      roles: ['counter'],
      tags: ['wood'],
    },
    load: () => import('./island.js'),
  },
  jars: {
    meta: {
      about: 'Rows of preserves under checked lids, luminous potion flasks or corked bottles',
      roles: ['ornament', 'storage'],
      tags: ['glass', 'rustic', 'fairy-tale'],
    },
    load: () => import('./jars.js'),
  },
  jetty: {
    meta: {
      about: 'A jetty of boards on posts, from the shore on the left out into the water on the right',
      roles: ['jetty'],
      tags: ['coast', 'harbour', 'wood'],
    },
    load: () => import('./jetty.js'),
  },
  jug: {
    meta: {
      about: 'A glazed earthenware jug and a pair of pewter cups',
      roles: ['jug'],
      tags: ['rustic', 'clay'],
    },
    load: () => import('./jug.js'),
  },
  kitchenrun: {
    meta: {
      about: 'A fitted kitchen with a continuous worktop, appliances, wall cupboards and returns on either side',
      roles: ['counter', 'kitchenrun'],
      tags: ['contemporary', 'wood'],
    },
    load: () => import('./kitchenrun.js'),
  },
  ladder: {
    meta: {
      about: 'A leaning library ladder with flat steps and brass shoes',
      roles: ['ladder'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./ladder.js'),
  },
  lantern: {
    meta: {
      about: 'A candle lantern with a glazed door, a vented cap and a carrying ring',
      roles: ['tablelamp'],
      tags: ['rustic', 'camp', 'garden', 'metal', 'glass'],
    },
    load: () => import('./lantern.js'),
  },
  letterbox: {
    meta: {
      about: 'A letterbox on a wooden post with a curved roof and a hinged front for collecting the post',
      roles: ['mailbox'],
      tags: ['suburb', 'garden', 'wood', 'metal'],
    },
    load: () => import('./letterbox.js'),
  },
  lilies: {
    meta: {
      about: 'A raft of notched lily pads with cupped water lilies and golden hearts',
      roles: ['plant'],
      tags: ['garden'],
    },
    load: () => import('./lilies.js'),
  },
  linen: {
    meta: {
      about: 'A stack of folded towels with contrasting woven bands',
      roles: ['laundry'],
      tags: ['cloth', 'plain'],
    },
    load: () => import('./linen.js'),
  },
  logspring: {
    meta: {
      about: 'A mountain spring running from a wooden post into a hollowed log',
      roles: ['fountain'],
      tags: ['central-european', 'wood', 'rustic', 'village'],
    },
    load: () => import('./logspring.js'),
  },
  lounger: {
    meta: {
      about: 'A slatted sun lounger with a propped back, two long pads and a neck roll',
      roles: ['chair'],
      tags: ['garden', 'coast', 'wood'],
    },
    load: () => import('./lounger.js'),
  },
  luggage: {
    meta: {
      about: 'A travelling case with two straps on a folding luggage rack',
      roles: ['luggage'],
      tags: ['wood', 'elegant'],
      mass: 15,
    },
    load: () => import('./luggage.js'),
  },
  mailbox: {
    meta: {
      about: 'A mailbox for a pavement: a box with a round top on four short legs, one posts at its front',
      roles: ['mailbox'],
      tags: ['city', 'american', 'metal'],
      mass: 45,
    },
    load: () => import('./mailbox.js'),
  },
  mat: {
    meta: {
      about: 'An exercise mat with a rolled towel and two cork blocks',
      roles: ['exercise'],
      tags: ['plain', 'contemporary'],
    },
    load: () => import('./mat.js'),
  },
  mirror: {
    meta: {
      about: 'A wall mirror with a timber frame, an optional arched head and a ledge for keys',
      roles: ['mirror'],
      tags: ['wood', 'glass'],
      mass: 8,
    },
    load: () => import('./mirror.js'),
  },
  monitor: {
    meta: {
      about: 'A computer screen on a pedestal with keyboard and mouse',
      roles: ['screen'],
      tags: ['contemporary'],
    },
    load: () => import('./monitor.js'),
  },
  mushrooms: {
    meta: {
      about: 'A colony of mushrooms with leaning stems, pale gills and optional spots and glowing caps',
      roles: ['plant'],
      tags: ['garden', 'fairy-tale'],
    },
    load: () => import('./mushrooms.js'),
  },
  netrack: {
    meta: {
      about: 'A fishing net drying on a wooden rack, with cork floats on the headrope',
      roles: ['tools'],
      tags: ['coast', 'harbour', 'wood', 'rustic'],
    },
    load: () => import('./netrack.js'),
  },
  newsstand: {
    meta: {
      about: 'A newsstand: a kiosk with papers and magazines, one buys from its front under an awning',
      roles: ['kiosk'],
      tags: ['city'],
    },
    load: () => import('./newsstand.js'),
  },
  nightstand: {
    meta: {
      about: 'A small chest beside a bed: drawers above, open below',
      roles: ['nightstand'],
      tags: ['wood'],
    },
    load: () => import('./nightstand.js'),
  },
  pantry: {
    meta: {
      about: 'Open pantry shelving with rows of jars, flasks or bottles and optional slatted bins',
      roles: ['shelf'],
      tags: ['wood', 'rustic', 'glass'],
    },
    load: () => import('./pantry.js'),
  },
  parade: {
    meta: {
      about: 'Three neighbourhood shops under striped awnings, with flats over the shop windows',
      roles: ['stall'],
      tags: ['suburb', 'brick'],
    },
    load: () => import('./parade.js'),
  },
  pendant: {
    meta: {
      about: 'A row of pendant lamps on one ceiling plate with spun shades and wooden collars',
      roles: ['pendant'],
      tags: ['contemporary', 'metal'],
    },
    load: () => import('./pendant.js'),
  },
  pergola: {
    meta: {
      about: 'A timber pergola with braced posts, climbing flowers and festoon lights',
      roles: ['shelter'],
      tags: ['garden', 'wood', 'mediterranean'],
    },
    load: () => import('./pergola.js'),
  },
  picture: {
    meta: {
      about: 'A framed print in a deep paper mount, from a portrait to a city skyline',
      roles: ['picture'],
      tags: ['paper', 'midcentury'],
      mass: 5,
    },
    load: () => import('./picture.js'),
  },
  picturelight: {
    meta: {
      about: 'A picture light on twin bent arms with a rolled metal hood open below',
      roles: ['lamp'],
      tags: ['metal', 'elegant'],
    },
    load: () => import('./picturelight.js'),
  },
  pithos: {
    meta: {
      about: 'A large earthenware oil jar with loop handles, a rolled lip and raised bands',
      roles: ['storage', 'vase'],
      tags: ['mediterranean', 'clay', 'rustic', 'village'],
    },
    load: () => import('./pithos.js'),
  },
  plant: {
    meta: {
      about: 'A plant with large leaves in a pot: each seed grows in its own way',
      roles: ['plant'],
      tags: [],
    },
    load: () => import('./plant.js'),
  },
  planter: {
    meta: {
      about: 'A concrete, timber or metal planter with grasses, flowers, herbs or bare earth',
      roles: ['plant'],
      tags: ['garden'],
    },
    load: () => import('./planter.js'),
  },
  plinth: {
    meta: {
      about: 'An abstract sculpture on a plinth, optionally under glass',
      roles: ['sculpture', 'display'],
      tags: ['contemporary', 'glass'],
    },
    load: () => import('./plinth.js'),
  },
  railing: {
    meta: {
      about: 'A railing for galleries, stairwells, terraces, balconies and stairs, straight, around corners or sloping',
      roles: ['railing'],
      tags: ['wood', 'metal', 'stone', 'glass'],
    },
    load: () => import('./railing.js'),
  },
  rangehood: {
    meta: {
      about: 'A professional range with stockpots under a broad extractor canopy',
      roles: ['cooking'],
      tags: ['industrial', 'metal'],
    },
    load: () => import('./rangehood.js'),
  },
  recliner: {
    meta: {
      about: 'A lounge chair with curved plywood shells and a matching footstool on star bases',
      roles: ['armchair'],
      tags: ['elegant', 'wood', 'cosy'],
    },
    load: () => import('./recliner.js'),
  },
  recordplayer: {
    meta: {
      about: 'A turntable with a pickup arm between two cloth fronted loudspeakers on a record cabinet',
      roles: ['display'],
      tags: ['midcentury', 'wood'],
    },
    load: () => import('./recordplayer.js'),
  },
  roundabout: {
    meta: {
      about: 'A low playground merry-go-round with a push rail behind each curved seat',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./roundabout.js'),
  },
  rowboat: {
    meta: {
      about: 'A rowing boat with its bow at the front, empty but for the oars',
      roles: ['boat'],
      tags: ['coast', 'harbour', 'wood'],
    },
    load: () => import('./rowboat.js'),
  },
  rug: {
    meta: {
      about: 'A rug',
      roles: ['rug'],
      tags: ['cloth', 'cosy'],
    },
    load: () => import('./rug.js'),
  },
  sandpit: {
    meta: {
      about: 'A sandpit with broad timber seats, a bucket and a little sandcastle',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./sandpit.js'),
  },
  sapling: {
    meta: {
      about: 'A branching young tree in a ceramic pot or in the ground, with optional hanging lanterns',
      roles: ['plant'],
      tags: ['garden', 'fairy-tale'],
    },
    load: () => import('./sapling.js'),
  },
  scales: {
    meta: {
      about: 'Counter scales with a graduated dial and a metal pan',
      roles: ['scales'],
      tags: ['metal', 'midcentury'],
    },
    load: () => import('./scales.js'),
  },
  schooldesk: {
    meta: {
      about: 'A school desk and matching chair on steel runners, with an exercise book and pencil',
      roles: ['desk', 'chair'],
      tags: ['metal', 'wood'],
    },
    load: () => import('./schooldesk.js'),
  },
  sconce: {
    meta: {
      about: 'A wall lamp with a curved arm and a globe, candle, stepped fan or star',
      roles: ['lamp'],
      tags: ['art-deco', 'metal', 'glass'],
    },
    load: () => import('./sconce.js'),
  },
  seesaw: {
    meta: {
      about: 'A timber seesaw on steel cheeks with hand grips and rubber stops',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./seesaw.js'),
  },
  sewingmachine: {
    meta: {
      about: 'A cast sewing machine with a hand wheel, thread, needle and cloth under the foot',
      roles: ['sewing'],
      tags: ['metal', 'victorian'],
    },
    load: () => import('./sewingmachine.js'),
  },
  shed: {
    meta: {
      about: 'A timber garden shed with a felt roof, a little window and a braced door',
      roles: ['shelter'],
      tags: ['garden', 'wood'],
    },
    load: () => import('./shed.js'),
  },
  shelf: {
    meta: {
      about: 'A bookshelf, filled by chance: each seed has other books in it',
      roles: ['shelf'],
      tags: ['wood'],
    },
    load: () => import('./shelf.js'),
  },
  shoebench: {
    meta: {
      about: 'Hall bench with two slatted shoe racks and a loose seat pad',
      roles: ['bench', 'shelf'],
      tags: ['wood', 'plain'],
    },
    load: () => import('./shoebench.js'),
  },
  shower: {
    meta: {
      about: 'A glass enclosure with a sliding door, rain head and mixer over a drained tray',
      roles: ['shower'],
      tags: ['glass', 'metal'],
    },
    load: () => import('./shower.js'),
  },
  signpost: {
    meta: {
      about: 'A signpost with a name on its arms, which point to the right',
      roles: ['signpost'],
      tags: ['village', 'countryside', 'wood'],
    },
    load: () => import('./signpost.js'),
  },
  sinkunit: {
    meta: {
      about: 'A sink and draining board with sliding cupboards below and optional wall cupboards',
      roles: ['sinkunit', 'counter'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./sinkunit.js'),
  },
  sledge: {
    meta: {
      about: 'A wooden mountain sledge with curled horns, steel runners and a rope between them',
      roles: ['vehicle', 'play'],
      tags: ['central-european', 'wood', 'village', 'playful'],
    },
    load: () => import('./sledge.js'),
  },
  slide: {
    meta: {
      about: 'A playground slide with a ladder, a guarded platform and a low runout',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./slide.js'),
  },
  sofa: {
    meta: {
      about: 'A sofa with loose cushions; how many seats it has follows from its width',
      roles: ['sofa'],
      tags: [],
    },
    load: () => import('./sofa.js'),
  },
  springrider: {
    meta: {
      about: 'A painted duck on a coil spring, with a foot bar and handles',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./springrider.js'),
  },
  sputnik: {
    meta: {
      about: 'A Sputnik ceiling lamp with opal globes in flared sockets radiating from a ball',
      roles: ['pendant'],
      tags: ['midcentury', 'metal', 'glass'],
    },
    load: () => import('./sputnik.js'),
  },
  stall: {
    meta: {
      about: 'A market stall under a striped awning; one buys from its front',
      roles: ['stall'],
      tags: ['village', 'city', 'cloth', 'festive'],
    },
    load: () => import('./stall.js'),
  },
  starmobile: {
    meta: {
      about: 'A star mobile with a moon lamp inside a ring of dangling stars',
      roles: ['pendant'],
      tags: ['fairy-tale', 'playful', 'metal'],
    },
    load: () => import('./starmobile.js'),
  },
  stepstool: {
    meta: {
      about: 'A two-step stool with notched cheeks, a hand slot and inset grip strips',
      roles: ['stool', 'ladder'],
      tags: ['wood', 'plain'],
    },
    load: () => import('./stepstool.js'),
  },
  stool: {
    meta: {
      about: 'A round wooden stool on four splayed legs with a hoop to rest the feet on',
      roles: ['stool'],
      tags: ['wood', 'rustic'],
    },
    load: () => import('./stool.js'),
  },
  stove: {
    meta: {
      about: 'A range with an oven below an induction hob, gas burners or a wood-fired iron plate',
      roles: ['stove'],
      tags: ['metal'],
    },
    load: () => import('./stove.js'),
  },
  streetlamp: {
    meta: {
      about: 'A street lamp: a lantern on a post, or hanging from an arm to the front',
      roles: ['streetlamp'],
      tags: ['city', 'village', 'metal'],
      mass: 60,
    },
    load: () => import('./streetlamp.js'),
  },
  swing: {
    meta: {
      about: 'A pair of swings on a timber frame with steel brackets and painted seats',
      roles: ['play'],
      tags: ['garden', 'wood', 'playful'],
    },
    load: () => import('./swing.js'),
  },
  table: {
    meta: {
      about: 'A table to eat at, for two to ten',
      roles: ['table'],
      tags: [],
    },
    load: () => import('./table.js'),
  },
  tablelamp: {
    meta: {
      about: 'A small lamp for a table or a chest',
      roles: ['tablelamp'],
      tags: [],
      mass: 2,
    },
    load: () => import('./tablelamp.js'),
  },
  tabletennis: {
    meta: {
      about: 'An outdoor table tennis table on concrete trestles with a steel net',
      roles: ['play'],
      tags: ['city', 'suburb', 'metal'],
    },
    load: () => import('./tabletennis.js'),
  },
  taskchair: {
    meta: {
      about: 'A swivel chair with a padded back and five castors',
      roles: ['chair'],
      tags: ['contemporary', 'metal'],
    },
    load: () => import('./taskchair.js'),
  },
  tavernset: {
    meta: {
      about: 'A little Greek café table between two painted ladder-back chairs with woven rush seats',
      roles: ['table', 'chair'],
      tags: ['mediterranean', 'coast', 'village', 'wood'],
    },
    load: () => import('./tavernset.js'),
  },
  telescope: {
    meta: {
      about: 'A refracting telescope in a fork on a tripod or a pedestal, with a drawtube and an optional finder',
      roles: ['tools'],
      tags: ['metal', 'glass'],
    },
    load: () => import('./telescope.js'),
  },
  tent: {
    meta: {
      about: 'A dome tent for a garden or a camp: two poles cross over it, one goes in from its front',
      roles: ['tent'],
      tags: ['camp', 'garden', 'cloth'],
      mass: 12,
    },
    load: () => import('./tent.js'),
  },
  toilet: {
    meta: {
      about: 'A glazed bowl with a lifting lid and a concealed, close coupled or raised cistern',
      roles: ['toilet'],
      tags: ['plain'],
    },
    load: () => import('./toilet.js'),
  },
  tools: {
    meta: {
      about: 'A tool board with a hammer, a handsaw, tongs and a row of chisels',
      roles: ['tools'],
      tags: ['wood', 'metal', 'industrial'],
    },
    load: () => import('./tools.js'),
  },
  trafficlight: {
    meta: {
      about: 'A traffic light at a corner, with an arm over the road to the left; its lamps look to the front',
      roles: ['trafficlight'],
      tags: ['city', 'contemporary', 'metal'],
      mass: 400,
    },
    load: () => import('./trafficlight.js'),
  },
  treadmill: {
    meta: {
      about: 'A treadmill with side steps, handrails and a raised control panel',
      roles: ['treadmill'],
      tags: ['contemporary', 'metal'],
      mass: 90,
    },
    load: () => import('./treadmill.js'),
  },
  trolley: {
    meta: {
      about: 'A serving trolley with lipped trays, a bent handle and four castors',
      roles: ['trolley', 'shelf'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./trolley.js'),
  },
  trough: {
    meta: {
      about: 'A horse trough of thick boards on two sleepers bound with iron',
      roles: ['water'],
      tags: ['wood', 'rustic', 'village'],
    },
    load: () => import('./trough.js'),
  },
  tvbench: {
    meta: {
      about: 'A low cabinet with a television on twin feet, drop fronts and an open cable bay',
      roles: ['shelf', 'television'],
      tags: ['wood', 'contemporary'],
    },
    load: () => import('./tvbench.js'),
  },
  vanity: {
    meta: {
      about: 'A dressing table with an oval mirror, perfume bottles and optional globe lights',
      roles: ['desk', 'mirror'],
      tags: ['wood', 'glass', 'elegant'],
    },
    load: () => import('./vanity.js'),
  },
  vase: {
    meta: {
      about: 'A small vase, to stand on something',
      roles: ['vase'],
      tags: [],
    },
    load: () => import('./vase.js'),
  },
  vegetables: {
    meta: {
      about: 'A raised bed of vegetables, herbs or sunflowers in rows, with snow in winter',
      roles: ['plant'],
      tags: ['garden'],
    },
    load: () => import('./vegetables.js'),
  },
  wagon: {
    meta: {
      about: 'A freight wagon with high spoked wheels, with or without a canvas tilt on bows',
      roles: ['vehicle'],
      tags: ['american', 'victorian', 'wood', 'cloth'],
    },
    load: () => import('./wagon.js'),
  },
  walllantern: {
    meta: {
      about: 'A porch lantern with a swept wall bracket, tapered glass and a hipped cap',
      roles: ['lamp'],
      tags: ['victorian', 'garden', 'metal', 'glass'],
    },
    load: () => import('./walllantern.js'),
  },
  wallshelf: {
    meta: {
      about: 'A wall shelf on folded steel brackets, with an optional lip for pictures',
      roles: ['shelf'],
      tags: ['wood', 'metal'],
    },
    load: () => import('./wallshelf.js'),
  },
  wallunit: {
    meta: {
      about: 'Uprights and shelves with optional cupboards and a double bay for a desk or television',
      roles: ['shelf', 'desk'],
      tags: ['wood', 'contemporary'],
    },
    load: () => import('./wallunit.js'),
  },
  wardrobe: {
    meta: {
      about: 'A wardrobe with doors; how many follows from its width',
      roles: ['wardrobe'],
      tags: ['wood'],
    },
    load: () => import('./wardrobe.js'),
  },
  washer: {
    meta: {
      about: 'A washing machine with a glass porthole or a top lid, with an optional tumble dryer',
      roles: ['washer'],
      tags: ['metal', 'glass'],
    },
    load: () => import('./washer.js'),
  },
  washstand: {
    meta: {
      about: 'A barber basin with a swan neck tap, lotions and a framed mirror',
      roles: ['mirror', 'basin'],
      tags: ['city', 'wood'],
    },
    load: () => import('./washstand.js'),
  },
  weights: {
    meta: {
      about: 'Two tiers of dumbbells with a full height mirror behind them',
      roles: ['weights'],
      tags: ['metal', 'contemporary'],
    },
    load: () => import('./weights.js'),
  },
  well: {
    meta: {
      about: 'A well: a ring of stones, with a bucket on a winch under a small roof',
      roles: ['well'],
      tags: ['village', 'medieval', 'stone', 'rustic'],
    },
    load: () => import('./well.js'),
  },
  whiteboard: {
    meta: {
      about: 'A whiteboard with a marker tray and a geometry lesson',
      roles: ['board'],
      tags: ['contemporary', 'metal'],
      mass: 25,
    },
    load: () => import('./whiteboard.js'),
  },
  winerack: {
    meta: {
      about: 'A wooden wine rack with square bins or a diagonal lattice and bottles laid on their sides',
      roles: ['shelf'],
      tags: ['rustic', 'wood', 'glass'],
    },
    load: () => import('./winerack.js'),
  },
  wingchair: {
    meta: {
      about: 'An upholstered armchair with high wings, a deep seat and a loose pillow',
      roles: ['armchair'],
      tags: ['cosy', 'cloth', 'wood'],
    },
    load: () => import('./wingchair.js'),
  },
  workbench: {
    meta: {
      about: 'A workbench with work in hand and a pillar drill, anvil, throwing wheel or wheel truing stand',
      roles: ['workbench'],
      tags: ['wood', 'metal', 'industrial'],
    },
    load: () => import('./workbench.js'),
  },
}

export const isStandard = (kind: string): boolean => Object.hasOwn(STANDARD, kind)
