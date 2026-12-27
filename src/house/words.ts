import type { LineType, RoofItem, Side } from './schema.js'

/** Every text the library shows to people. `ENGLISH` is the default everywhere; `formhouse/de` has the German ones. */
export interface Words {
  /** How numbers are written: "en", "de". */
  language: string
  /** The parts of the catalog, by their id in `GROUPS`. */
  groups: Record<string, string>
  /** What people call a type of the catalog, and other words they search for. */
  types: Record<string, [name: string, also?: string]>
  /** A piece of somebody's own that has no name. */
  custom: string
  lines: Record<LineType, string>
  roofItems: Record<RoofItem['type'], string>
  /** A plan or aerial picture to draw over; without it the English one. */
  underlay?: string
  roof: string
  garageRoof: string
  garden: string
  wall: string
  /** An outer wall, by the side it faces: what it is, and where. */
  outerWall: (side: Side, floor: string) => [what: string, where: string]
  window: string
  passage: string
  door: string
  /** Of a house, and of a flat. */
  frontDoor: string
  flatDoor: string
  outsideDoor: string
  glassDoor: string
  terraceDoor: string
  balconyDoor: string
  garageDoor: string
  /** "in the kitchen" */
  inRoom: (room: string) => string
  /** "between hall and kitchen" */
  between: (one: string, other: string) => string
  /** On a floor plan: before "1 : 100", and under the size of a room with stairs. */
  scale: string
  withoutStairs: string
}

/** "Anna's room", unlike "Children's room". */
const somebodys = (text: string) => /^\p{Lu}\p{L}*['’]/u.test(text) && !/^(child|kid|guest|parent)/i.test(text)
/** English writes the names of things small inside a sentence, those of people not. */
const lower = (text: string) =>
  /^\p{Lu}\p{Ll}/u.test(text) && !somebodys(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text
const SIDES: Record<Side, string> = { north: 'North', east: 'East', south: 'South', west: 'West' }

export const ENGLISH: Words = {
  language: 'en',
  groups: {
    living: 'Living room',
    tables: 'Tables and chairs',
    bedroom: 'Bedroom',
    kitchen: 'Kitchen',
    bath: 'Bathroom',
    decoration: 'Lamps and decoration',
    electric: 'Electricity',
    more: 'Pets and stairs',
    garden: 'Garden',
    christmas: 'Christmas',
  },
  types: {
    sofa: ['Sofa', 'couch'],
    armchair: ['Armchair'],
    coffeetable: ['Coffee table'],
    tv: ['Television', 'tv'],
    shelf: ['Bookshelf', 'books'],
    rug: ['Rug', 'carpet'],
    fireplace: ['Fireplace', 'fire'],
    tiledstove: ['Tiled stove', 'fire'],
    piano: ['Piano'],
    table: ['Dining table'],
    roundtable: ['Round table'],
    chair: ['Chair'],
    desk: ['Desk', 'office'],
    bed: ['Bed'],
    wardrobe: ['Wardrobe', 'closet'],
    dresser: ['Chest of drawers', 'dresser'],
    kitchen: ['Kitchen units', 'sink'],
    counter: ['Kitchen island', 'counter'],
    stove: ['Cooker', 'stove oven'],
    fridge: ['Fridge'],
    basin: ['Washbasin', 'sink'],
    toilet: ['Toilet', 'wc'],
    bathtub: ['Bathtub'],
    shower: ['Shower'],
    washer: ['Washing machine'],
    floorlamp: ['Floor lamp'],
    pendant: ['Hanging lamp'],
    plant: ['Potted plant'],
    picture: ['Picture', 'painting'],
    mirror: ['Mirror'],
    wallshelf: ['Wall shelf'],
    clock: ['Wall clock'],
    socket: ['Socket', 'outlet'],
    lightswitch: ['Light switch'],
    lampoutlet: ['Lamp outlet'],
    fusebox: ['Fuse box'],
    cat: ['Cat'],
    dog: ['Dog'],
    stairs: ['Straight stairs'],
    cornerstairs: ['Stairs around a corner'],
    windingstairs: ['Winding stairs'],
    spiralstairs: ['Spiral stairs'],
    tree: ['Tree'],
    conifer: ['Fir tree'],
    bush: ['Shrub', 'bush'],
    hedge: ['Hedge'],
    flowerbed: ['Flower bed'],
    fence: ['Fence'],
    gate: ['Garden gate'],
    bench: ['Garden bench'],
    gardentable: ['Garden table and chairs'],
    parasol: ['Parasol'],
    gardenshed: ['Garden shed'],
    greenhouse: ['Greenhouse'],
    pond: ['Pond'],
    swing: ['Swing'],
    birdhouse: ['Birdhouse'],
    mailbox: ['Mailbox'],
    streetlamp: ['Lantern'],
    car: ['Car'],
    pickup: ['Pickup'],
    bicycle: ['Bicycle'],
    christmastree: ['Christmas tree'],
    presents: ['Presents', 'gifts'],
    candles: ['Candle arch'],
    wreath: ['Wreath'],
    snowman: ['Snowman'],
    sled: ['Sled'],
    reindeer: ['Reindeer of lights'],
  },
  custom: 'Custom piece',
  lines: {
    power: 'Power cable',
    network: 'Network cable',
    cold: 'Cold water pipe',
    warm: 'Warm water pipe',
    waste: 'Waste pipe',
    heating: 'Heating pipe',
  },
  roofItems: { chimney: 'Chimney', skylight: 'Skylight', solar: 'Solar panels' },
  underlay: 'Plan to draw over',
  roof: 'Roof',
  garageRoof: 'Garage roof',
  garden: 'Garden',
  wall: 'Wall',
  outerWall: (side, floor) => [`${SIDES[side]} wall`, `, ${lower(floor)}`],
  window: 'Window',
  passage: 'Passage',
  door: 'Door',
  frontDoor: 'Front door',
  flatDoor: 'Front door',
  outsideDoor: 'Outside door',
  glassDoor: 'Glass door',
  terraceDoor: 'Terrace door',
  balconyDoor: 'Balcony door',
  garageDoor: 'Garage door',
  inRoom: (room) => (somebodys(room) ? `in ${room}` : `in the ${lower(room)}`),
  between: (one, other) => `between ${lower(one)} and ${lower(other)}`,
  scale: 'Scale',
  withoutStairs: 'without the stairs',
}
