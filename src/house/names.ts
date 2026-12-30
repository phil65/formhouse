import { type Found, entries } from './find.js'
import { openingRooms, outerSide } from './place.js'
import { bounds, groundFloor, pointInPolygon, roomAt, sideOf, wallDirection, wallLength, wallPoint } from './plan.js'
import type { Floor, House, HouseObject, P2, Room, Wall } from './schema.js'
import { ENGLISH, type Words } from './words.js'

/** A part of the catalog as people look for it; its name is in `Words.groups`. */
export interface TypeGroup {
  id: string
  /** Names of the rooms these things belong in, in English and German: houses have either. */
  rooms?: RegExp
  types: string[]
}

export const GROUPS: TypeGroup[] = [
  {
    id: 'living',
    rooms: /wohn|stube|living|lounge/i,
    types: ['sofa', 'armchair', 'coffeetable', 'tv', 'shelf', 'rug', 'fireplace', 'tiledstove', 'piano'],
  },
  {
    id: 'tables',
    rooms: /\bess|dining|wohn|living|küche|kitchen/i,
    types: ['table', 'roundtable', 'chair', 'desk'],
  },
  {
    id: 'bedroom',
    rooms: /schlaf|kinder|gäste|bedroom|child|guest/i,
    types: ['bed', 'wardrobe', 'dresser'],
  },
  {
    id: 'kitchen',
    rooms: /küche|kitchen/i,
    types: ['kitchen', 'counter', 'stove', 'fridge'],
  },
  {
    id: 'bath',
    rooms: /bad\b|badezimmer|dusch|wasch|wc|toilette|bath|laundry/i,
    types: ['basin', 'toilet', 'bathtub', 'shower', 'washer'],
  },
  {
    id: 'decoration',
    rooms: /wohn|living/i,
    types: ['floorlamp', 'pendant', 'plant', 'picture', 'mirror', 'wallshelf', 'clock'],
  },
  {
    id: 'electric',
    types: ['socket', 'lightswitch', 'lampoutlet', 'fusebox'],
  },
  {
    id: 'more',
    rooms: /wohn|living|flur|diele|hall/i,
    types: ['cat', 'dog', 'stairs', 'cornerstairs', 'windingstairs', 'spiralstairs'],
  },
  {
    id: 'garden',
    types: [
      'tree',
      'conifer',
      'bush',
      'hedge',
      'flowerbed',
      'fence',
      'gate',
      'bench',
      'gardentable',
      'parasol',
      'gardenshed',
      'greenhouse',
      'pond',
      'swing',
      'birdhouse',
      'mailbox',
      'streetlamp',
      'car',
      'pickup',
      'bicycle',
    ],
  },
  {
    id: 'christmas',
    rooms: /wohn|living/i,
    types: ['christmastree', 'presents', 'candles', 'wreath', 'snowman', 'sled', 'reindeer'],
  },
]

/** What people call a catalog type. */
export const typeName = (type: string, words: Words = ENGLISH): string => words.types[type]?.[0] ?? words.custom

export const groupOf = (type: string): TypeGroup | undefined => GROUPS.find((group) => group.types.includes(type))

// ---------------------------------------------------------------- things of a house

const FRONT_DOOR = /front|main|haust|entr|eingang/i
const BACKYARD = /garage|keller|cellar|basement|wasch|laundry|heiz|boiler/i

/** What a thing is, and where, for those that need it to be told apart. */
type Name = [what: string, where?: string]

/** The name of everything that has an id, as people would say it; two alike are numbered. */
export function names(house: House, words: Words = ENGLISH): Map<string, string> {
  // A fuse is called like its room, which keeps its name for that.
  const fuses = (house.circuits ?? []).map(({ id, name }) => [id, name] as const)
  const all = entries(house)
    .filter(({ kind }) => kind !== 'circuit')
    .map((found) => ({ found, name: plainName(house, found, words) }))
  const text = ([what, where = '']: Name, number?: number) => `${what}${number ? ` ${number}` : ''}${where}`
  // Things in several rooms are told apart by the room first.
  const several = repeated(all.map(({ name }) => text(name)))
  for (const { found, name } of all) {
    if (found.kind !== 'object' || !several.has(text(name))) continue
    const room = roomOf(house, found.item)
    if (room) name[1] = ` ${words.inRoom(room.name)}`
  }
  const alike = repeated(all.map(({ name }) => text(name)))
  const count = new Map<string, number>()
  return new Map([
    ...fuses,
    ...all.map(({ found, name }): [string, string] => {
      const plain = text(name)
      if (!alike.has(plain) || found.kind === 'house' || found.kind === 'scene') return [found.id, plain]
      const number = (count.get(plain) ?? 0) + 1
      count.set(plain, number)
      return [found.id, text(name, number)]
    }),
  ])
}

function repeated(list: string[]): Set<string> {
  const seen = new Set<string>()
  return new Set(list.filter((name) => seen.size === seen.add(name).size))
}

function roomOf(house: House, object: HouseObject): Room | undefined {
  const floor = house.floors.find((f) => f.id === object.floor)
  return floor && roomAt(floor, object.position)
}

function plainName(house: House, found: Found, words: Words): Name {
  switch (found.kind) {
    case 'house':
    case 'zone':
    case 'floor':
    case 'room':
    case 'circuit':
      return [found.item.name]
    case 'scene':
      return [words.garden]
    case 'object':
      return [found.item.name ?? typeName(found.item.as ?? found.item.type, words)]
    case 'wall':
      return wallName(found.floor, found.item, words)
    case 'opening':
      return openingName(house, found, words)
    case 'roof':
      return [roofName(house, found.item.rect, words)]
    case 'roofItem':
      return [words.roofItems[found.item.type]]
    case 'line':
      return [found.item.name ?? words.lines[found.item.type]]
    case 'underlay':
      return [words.underlay ?? ENGLISH.underlay!]
  }
}

function between(rooms: string[], what: string, words: Words): Name {
  const [a, b] = rooms
  if (!a) return [what]
  if (!b) return [what, ` ${words.inRoom(a)}`]
  return [what, ` ${words.between(a, b)}`]
}

function openingName(house: House, found: Extract<Found, { kind: 'opening' }>, words: Words): Name {
  const { item, wall, floor } = found
  const beside = openingRooms(floor, wall, item)
  if (item.type === 'glassdoor' && beside.some((room) => room?.open)) return [words.balconyDoor]
  const rooms = beside.flatMap((room) => (room ? [room.name] : []))
  if (house.building && item.type === 'door' && FRONT_DOOR.test(item.id)) return [words.flatDoor]
  const inside = rooms.length === 2
  switch (item.type) {
    case 'garage':
      return [words.garageDoor]
    case 'passage':
      return between(rooms, words.passage, words)
    case 'window':
      return between(rooms.slice(0, 1), words.window, words)
    case 'glassdoor':
      if (inside) return between(rooms, words.glassDoor, words)
      if (floor === groundFloor(house)) return [words.terraceDoor]
      return [words.balconyDoor]
    case 'door':
      if (inside) return between(rooms, words.door, words)
      if (frontDoor(house) === item.id) return [words.frontDoor]
      return between(rooms, words.outsideDoor, words)
  }
}

/**
 * The outer doors that may be the front door, as the file has them: those with a telling id, else those that don't lead
 * into a garage or cellar, else all of them.
 */
export function frontDoors(house: House): string[] {
  const floor = groundFloor(house)
  const doors = (floor?.walls ?? []).flatMap((wall) =>
    wall.openings.flatMap((item) => {
      const rooms = openingRooms(floor!, wall, item).filter((room) => room !== undefined)
      return item.type === 'door' && rooms.length < 2 ? [{ id: item.id, room: rooms[0] }] : []
    }),
  )
  const telling = doors.filter((door) => FRONT_DOOR.test(door.id))
  const proper = doors.filter((door) => !BACKYARD.test(`${door.room?.id} ${door.room?.name}`))
  return (telling.length ? telling : proper.length ? proper : doors).map(({ id }) => id)
}

/** The outer door with a telling id, else the first one that doesn't lead into a garage or cellar. */
export const frontDoor = (house: House): string | undefined => frontDoors(house)[0]

function wallName(floor: Floor, wall: Wall, words: Words): Name {
  if (wall.exterior) {
    const [dx, dy] = wallDirection(wall)
    const left = outerSide(floor, wall)
    return words.outerWall(sideOf([-dy * left, dx * left]), floor.name)
  }
  const rooms = [1, -1].flatMap((side) => mostly(floor, wall, side)?.name ?? [])
  return between(rooms, words.wall, words)
}

/** The room along most of one side of a wall. */
function mostly(floor: Floor, wall: Wall, side: number): Room | undefined {
  const reach = side * (wall.thickness / 2 + 0.15)
  const rooms = [0.1, 0.3, 0.5, 0.7, 0.9].map((f) => roomAt(floor, wallPoint(wall, wallLength(wall) * f, reach)))
  const count = (room: Room | undefined) => rooms.filter((other) => other === room).length
  return rooms.reduce((best, room) => (room && (!best || count(room) > count(best)) ? room : best), undefined)
}

/** A roof over nothing but the garage is the garage's. */
function roofName(house: House, [w, s, e, n]: [number, number, number, number], words: Words): string {
  const outline: P2[] = [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
  ]
  const under = house.floors.flatMap((floor) =>
    floor.rooms.filter((room) => {
      const [x0, y0, x1, y1] = bounds(room.outline)
      return pointInPolygon([(x0 + x1) / 2, (y0 + y1) / 2], outline)
    }),
  )
  const garage = under.length > 0 && under.every((room) => /garage/i.test(`${room.id} ${room.name}`))
  return garage ? words.garageRoof : words.roof
}
