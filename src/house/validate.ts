import { axisFault, meansFault } from '../sandbox/options.js'
import { storeyAbove } from './building.js'
import { CATALOG, objectSize } from './catalog.js'
import { isPattern, patternProblem } from './pattern.js'
import { cutFaults } from './cuts.js'
import { curveFault, isCurved, outlineOf } from './doors.js'
import { hullOf } from './hull.js'
import { copiesOf, cutCopiesOf, feetOf, MOST_COPIES } from './expand.js'
import { closest, entries } from './find.js'
import { roofFault } from './roof.js'
import { canMirror } from './stairs.js'
import { CSS_COLORS, cssColor, FINISHES, SURFACE_FIELDS, TEXTURES } from './surface.js'
import { area, wallLength } from './plan.js'
import type { Fault } from './problem.js'
import { jointFault, oddJoint } from './joints.js'
import { isOutlet, isPlug } from './lines.js'
import type { Control, House, HouseObject, Opening, P2, Part, Repeat } from './schema.js'
import { isPutIn } from './put-in.js'
import { isPieceChoice, isPieceChoices } from './look.js'
import { isRecord, isSetting, MOST_CUTS, type Shape, SHAPES, type ShapeName, surface } from './shapes.js'

const MAX_MESSAGES = 12

const show = (v: unknown) => {
  if (v === undefined) return 'nothing'
  const text = asJson(v) ?? `a ${typeof v}`
  return text.length > 50 ? `${text.slice(0, 47)}...` : text
}
/** Nothing for what no file can hold: functions, symbols, objects that contain themselves. */
function asJson(v: unknown): string | undefined {
  try {
    return JSON.stringify(v)
  } catch {
    return undefined
  }
}
const round = (n: number) => Math.round(n * 100) / 100

/** What a shape can't do without. */
export const NEEDED: Record<Part['shape'], (keyof Part)[]> = {
  box: ['size', 'surface'],
  cylinder: ['size', 'surface'],
  sphere: ['size', 'surface'],
  cone: ['size', 'surface'],
  cushion: ['size', 'surface'],
  turned: ['size', 'surface', 'profile'],
  tube: ['path', 'thick', 'surface'],
  outline: ['outline', 'thick', 'surface'],
  body: ['sections', 'surface'],
  sheet: ['lines', 'surface'],
  ring: ['size', 'surface'],
  wheel: ['size', 'surface'],
  roof: ['size', 'surface'],
  hull: ['points', 'surface'],
  text: ['size', 'surface', 'text'],
  piece: ['piece'],
}

/** What doesn't go together in a part whose fields are fine. */
function shapeFaults(part: Part): [string, keyof Part][] {
  const { shape, path, widths, profile, repeat, half, hollow } = part
  const out: [string, keyof Part][] = []
  if (widths && path && widths.length !== path.length)
    out.push([`widths has ${widths.length} numbers for ${path.length} points of path: one for each`, 'widths'])
  if (shape === 'tube' && profile && (profile.length < 3 || Math.abs(area(profile)) < 1e-6))
    out.push(['profile of a tube is a cross-section: at least 3 corners [across, up] around something', 'profile'])
  if (shape === 'sphere' && hollow !== undefined && !half)
    out.push(['only half a sphere is hollow: add half: true', 'hollow'])
  if (part.bevel !== undefined && shape !== 'box' && shape !== 'outline')
    out.push([`bevel is for a box and an outline, not "${shape}"`, 'bevel'])
  else if (part.bevel !== undefined && part.round !== undefined)
    out.push(['an edge is either round or cut off flat: leave out round or bevel', 'bevel'])
  if (shape === 'hull' && part.points && !hullOf(part.points).length)
    out.push([
      'the points of a hull all lie in one plane: it needs one before or behind it, or take an outline',
      'points',
    ])
  if (part.foot && (shape !== 'tube' || (path && !feetOf(part).length))) out.push([footFault(part), 'foot'])
  for (const message of repeatFaults(repeat, MOST_COPIES)) out.push([message, 'repeat'])
  return out
}

function repeatFaults(repeat: Repeat | Repeat[] | undefined, most: number): string[] {
  const out: string[] = []
  for (const one of repeat ? [repeat].flat() : []) {
    const { count, step, to, around, center, angle, upright, path: line, every } = one
    if (count === undefined && !(line && every !== undefined))
      out.push(line ? 'repeat along a path needs count or every' : 'repeat needs count')
    if (!step && !to && !around && !line)
      out.push('repeat needs step (from one to the next), to (the last one), around (an axis) or path (a line)')
    if (line && (step || to || around)) out.push('repeat goes along a path or in a row or around, not both')
    if (step && to) out.push('repeat has step or to, not both')
    if (!around && (center || upright || angle !== undefined))
      out.push('repeat: center, angle and upright are for around')
    if (Array.isArray(around) && !around.some(Boolean)) out.push('repeat: around [0, 0, 0] points nowhere')
  }
  if (!out.length && copiesOf(repeat) > most)
    out.push(
      `repeat makes ${copiesOf(repeat)} copies, at most ${most}${most === MOST_COPIES ? ': for more take a pattern' : ''}`,
    )
  return out
}

function footFault({ shape, closed }: Part): string {
  if (shape !== 'tube')
    return `foot is for a tube, "${shape}" has none: a slanted leg is a tube with both its ends in path`
  if (closed) return 'foot: a closed tube has no ends to stand on: leave out foot or closed'
  return 'foot: no end of its path comes down steeply enough to stand on (30 degrees or more): leave it out, or end the path further down'
}

/** What people write for our field names. */
const ALIASES: Record<string, string> = {
  color: 'surface',
  colour: 'surface',
  material: 'surface',
  label: 'name',
  weight: 'mass',
  values: 'options',
}

/** Problems of a house file, for a person or a model to fix; empty = valid. At most a dozen. */
const UPWARDS = 'sections must go upwards: every z higher than the one before'
const goesDown = ({ sections }: { sections?: number[][] }): boolean =>
  !!sections?.some(([z], n, all) => n > 0 && z! <= all[n - 1]![0]!)

export function validateHouse(value: unknown): string[] {
  const problems = houseFaults(value).map(({ message }) => message)
  if (problems.length <= MAX_MESSAGES) return problems
  return [...problems.slice(0, MAX_MESSAGES - 1), `... and ${problems.length - MAX_MESSAGES + 1} more problems`]
}

/** Notes a problem of `item`, or of a field of it; `where` is how a person calls that. */
type Say = (where: string, message: string, item: unknown, key?: string | number) => void

const STYLED =
  'this house names a style in "from" instead of having floors and walls: growHouse of formhouse/scenery makes a whole house of it'
/** A house that names a style, and has something of a house written out as well. */
export const mixed = (field: string): string =>
  `a house either names a style in "from" or has "${field}" of its own: leave out one of them. To go on by hand with a house from a style, write down the one that was made`

/** All the problems, with where they are. */
export function houseFaults(value: unknown): Fault[] {
  if (isRecord(value) && value.from !== undefined) {
    const own = ['floors', 'roofs', 'objects', 'scene', 'materials'].find((field) => value[field] !== undefined)
    return [{ message: own ? mixed(own) : STYLED, item: value, key: 'from' }]
  }
  const problems = fieldFaults(value)
  // How things fit together is only worth a look when every field is what it should be.
  if (!problems.length) checkRelations(value as House, noteIn(problems))
  return problems
}

/** All there is to walk through in a house, down to what has no lists any more. */
const isWhole = (house: unknown): house is House => {
  const all = (list: unknown, ...within: string[]): boolean =>
    Array.isArray(list) && list.every((one) => isRecord(one) && within.every((field) => all(one[field])))
  return (
    isRecord(house) &&
    isRecord(house.materials) &&
    Object.values(house.materials).every(isRecord) &&
    isRecord(house.scene) &&
    all(house.scene.zones) &&
    all(house.floors, 'walls', 'rooms') &&
    (house as unknown as House).floors.every(({ walls }) => all(walls, 'openings')) &&
    all(house.roofs, 'items') &&
    all(house.objects) &&
    [house.lines, house.circuits, house.underlays].every((list) => all(list ?? []))
  )
}
/**
 * For what goes through a house that nobody has checked: throws with the field that is missing or no list. Whatever else is
 * wrong in it is for the check to say.
 */
export function refuseBroken(house: unknown): void {
  if (isWhole(house)) return
  const faults = houseFaults(house)
  const { message } = faults.find(({ message: text }) => /must be an (array|object)/.test(text)) ?? faults[0]!
  throw new TypeError(message)
}

const noteIn =
  (problems: Fault[]): Say =>
  (where, message, item, key) =>
    problems.push({ message: `${where}: ${message}`, item, key })

/** The fields that are missing, unknown or have a wrong value. */
export function fieldFaults(value: unknown): Fault[] {
  const problems: Fault[] = []
  const say = noteIn(problems)

  /** Checks the fields of one thing, `around[key]`; true when its lists may be walked. */
  function check(
    item: unknown,
    where: string,
    kind: ShapeName,
    around?: unknown,
    key?: string | number,
  ): item is Record<string, unknown> {
    if (!isRecord(item)) {
      say(where, `must be an object, got ${show(item)}`, around, key)
      return false
    }
    const shape: Shape = SHAPES[kind]
    for (const [field, rule] of Object.entries(shape)) {
      const isOptional = typeof rule !== 'function'
      if (isOptional && item[field] === undefined) continue
      const expected = (isOptional ? rule.optional : rule)(item[field])
      if (expected) say(where, `${field} must be ${expected}, got ${show(item[field])}`, item, field)
    }
    for (const field of Object.keys(item)) {
      if (Object.hasOwn(shape, field)) continue
      const near = ALIASES[field] && ALIASES[field] in shape ? [ALIASES[field]] : closest(field, Object.keys(shape), 1)
      say(
        where,
        `unknown field "${field}"${near.length ? `, did you mean "${near[0]}"?` : `; fields: ${Object.keys(shape).join(', ')}`}`,
        item,
        field,
      )
    }
    return true
  }
  function each(
    list: unknown,
    parent: string,
    kind: ShapeName,
    then?: (item: Record<string, unknown>, where: string) => void,
  ) {
    if (!Array.isArray(list)) return
    list.forEach((item, i) => {
      const called = isRecord(item) ? (kind === 'part' ? item.name : item.id) : undefined
      const name = typeof called === 'string' ? `"${called}"` : i + 1
      const where = `${parent}${kind === 'roofItem' ? 'item' : kind} ${name}`
      if (check(item, where, kind, list, i)) then?.(item, where)
    })
  }

  if (!check(value, 'house', 'house')) return problems
  if (isRecord(value.scene) && check(value.scene, 'scene', 'scene')) each(value.scene.zones, '', 'zone')
  if (isRecord(value.materials)) {
    for (const [name, item] of Object.entries(value.materials)) {
      check(
        item,
        `material "${name}"`,
        isRecord(item) && 'from' in item ? 'patternMaterial' : 'material',
        value.materials,
        name,
      )
      const image = isRecord(item) && typeof item.image === 'string' ? item.image : ''
      const problem = isPattern(image) ? patternProblem(image) : undefined
      if (problem) say(`material "${name}"`, problem, item, 'image')
      const relief = isRecord(item) && isRecord(item.relief) ? item.relief.image : undefined
      const flaw =
        typeof relief !== 'string' ? undefined : isPattern(relief) ? patternProblem(relief) : 'must be inline SVG'
      if (flaw) say(`material "${name}"`, `relief: ${flaw}`, item, 'relief')
      if (surface(name) || name.includes(':'))
        say(`material "${name}"`, 'its name must be letters, digits and "-"', value.materials, name)
    }
  }
  each(value.floors, '', 'floor', (floor, where) => {
    each(floor.walls, `${where}, `, 'wall', (wall, at) => each(wall.openings, `${at}, `, 'opening'))
    each(floor.rooms, `${where}, `, 'room')
  })
  each(value.roofs, '', 'roof', (roof, where) => each(roof.items, `${where}, `, 'roofItem'))
  each(value.objects, '', 'object', (object, where) =>
    each(object.parts, `${where}, `, 'part', (part, at) => each(part.cut, `${at}, `, 'cut')),
  )
  each(value.lines, '', 'line')
  each(value.circuits, '', 'circuit')
  each(value.underlays, '', 'underlay')
  each(value.films, '', 'film')
  each(value.builds, '', 'build')
  return problems
}

/** Problems of a piece of furniture on its own, without a place. */
export function validateObject(piece: Record<string, unknown>): string[] {
  const house: House = {
    version: 1,
    name: 'any',
    scene: { time: 'day', season: 'summer', snowfall: false, ground: 'grass', plot: [-9, -9, 9, 9], zones: [] },
    materials: {},
    floors: [{ id: 'floor', name: 'any', height: 3, walls: [], rooms: [] }],
    roofs: [],
    objects: [{ ...piece, id: 'piece', position: [0, 0], rotation: 0 } as unknown as HouseObject],
  }
  return validateHouse(house)
}

const isPlain = (name: string) =>
  CSS_COLORS.has(name.toLowerCase()) || Object.hasOwn(TEXTURES, name) || Object.hasOwn(FINISHES, name)

function checkRelations(house: House, say: Say) {
  if (!house.floors.length) say('house', 'floors must have at least one floor', house, 'floors')

  const { building } = house
  if (building && storeyAbove(house) > building.storeys)
    say(
      'building',
      `has ${building.storeys} storeys, too few for a flat on storey ${building.storey}`,
      building,
      'storeys',
    )

  const seen = new Map<string, string>()
  for (const { kind, id, item } of entries(house)) {
    const other = seen.get(id)
    if (other)
      say(`${kind} "${id}"`, `the id is already in use (${other}); ids are unique in the whole house`, item, 'id')
    seen.set(id, kind)
  }

  const films = new Set<string>()
  for (const film of house.films ?? []) {
    if (films.has(film.id)) say(`film "${film.id}"`, 'the id is already in use by another film', film, 'id')
    films.add(film.id)
  }
  const builds = new Set<string>()
  for (const build of house.builds ?? []) {
    const where = `build "${build.id}"`
    checkAxes(build.controls, (message, control) => say(where, message, control, 'axis'))
    const other = seen.get(build.id)
    if (other) say(where, `the id is already in use (${other})`, build, 'id')
    if (builds.has(build.id)) say(where, 'the id is already in use by another build', build, 'id')
    builds.add(build.id)
    if (!Object.hasOwn(house.sources ?? {}, build.from))
      say(where, `sources has no program "${build.from}"`, build, 'from')
    if (build.floor !== undefined && !house.floors.some(({ id }) => id === build.floor))
      say(where, `there is no floor "${build.floor}"`, build, 'floor')
  }

  const ccw = (where: string, item: { outline: P2[] }) => {
    const size = area(item.outline)
    if (Math.abs(size) < 0.01) say(where, 'outline has no area', item, 'outline')
    else if (size < 0)
      say(where, 'outline must run counter-clockwise; reverse the order of its points', item, 'outline')
  }
  for (const zone of house.scene.zones) ccw(`zone "${zone.id}"`, zone)

  for (const floor of house.floors) {
    for (const room of floor.rooms) {
      ccw(`room "${room.id}"`, room)
      const lost = (['options', 'seed', 'changes'] as const).find((key) => room[key] !== undefined)
      if (room.from === undefined && lost)
        say(`room "${room.id}"`, `${lost} is for a room that a file furnishes: name it in from`, room, lost)
    }
    for (const wall of floor.walls) {
      const length = wallLength(wall)
      if (length < 0.05) say(`wall "${wall.id}"`, 'from and to are the same point', wall, 'to')
      wall.openings.forEach((opening, i) => {
        const where = `opening "${opening.id}"`
        const half = opening.width / 2
        if (opening.width > length + 0.001) {
          say(
            where,
            `is ${opening.width} m wide, but wall "${wall.id}" is only ${round(length)} m long`,
            opening,
            'width',
          )
        } else if (opening.at - half < -0.001 || opening.at + half > length + 0.001) {
          say(
            where,
            `sticks out of wall "${wall.id}" (${round(length)} m long): at must be from ${round(half)} to ${round(length - half)}, got ${opening.at}`,
            opening,
            'at',
          )
        }
        if (opening.sill + opening.height > floor.height + 0.001) {
          say(
            where,
            `sill + height is ${round(opening.sill + opening.height)}, but the wall is ${floor.height} m high`,
            opening,
            'height',
          )
        }
        const curve = curveFault(opening)
        if (curve) say(where, curve[0], opening, curve[1])
        for (const other of wall.openings.slice(i + 1)) {
          if (openingsOverlap(opening, other)) {
            say(
              where,
              `overlaps "${other.id}" in wall "${wall.id}": centres ${round(Math.abs(opening.at - other.at))} m apart, need ${round(half + other.width / 2)}`,
              opening,
              'at',
            )
          }
        }
      })
    }
  }

  for (const roof of house.roofs) {
    const [w, s, e, n] = roof.rect
    const fault = roofFault(roof)
    if (fault) say(`roof "${roof.id}"`, fault[0], roof, fault[1])
    for (const item of roof.items) {
      const [x, y] = item.position
      if (x < w || x > e || y < s || y > n) {
        say(
          `roof item "${item.id}"`,
          `position must be on roof "${roof.id}": x ${w} to ${e}, y ${s} to ${n}`,
          item,
          'position',
        )
      }
    }
  }

  for (const object of house.objects) {
    const where = `object "${object.id}"`
    if (!Object.hasOwn(CATALOG, object.type)) {
      const near = closest(object.type, Object.keys(CATALOG))
      const hint = near.length ? `did you mean ${near.map((t) => `"${t}"`).join(', ')}?` : 'use "custom" with parts'
      say(where, `there is no type "${object.type}"; ${hint}`, object, 'type')
    }
    if (object.as !== undefined) {
      if (object.type !== 'custom') say(where, 'as is only for type "custom", leave it out', object, 'as')
      else if (object.as === 'custom' || !Object.hasOwn(CATALOG, object.as))
        say(where, `as needs a catalog type such as "stove", got "${object.as}"`, object, 'as')
    }
    if (object.type === 'custom' && object.from === undefined && !object.parts?.length)
      say(where, 'type "custom" needs parts, or the name of a file in from', object, 'parts')
    if (object.from !== undefined) {
      const own = object.recipe ? 'recipe' : object.parts && !isPutIn(object.parts) ? 'parts' : undefined
      if (object.type !== 'custom') say(where, 'from is only for type "custom"', object, 'from')
      else if (own)
        say(where, `has from and ${own}: a piece is either in a file or in the house; leave one out`, object, own)
    } else {
      const lost = (['options', 'seed', 'look', 'changes'] as const).find((key) => object[key] !== undefined)
      if (lost) say(where, `${lost} is for a piece from a file: name it in from`, object, lost)
    }
    for (const [i, part] of (object.parts ?? []).entries()) {
      const at = `${where}, part ${part.name ? `"${part.name}"` : i + 1}`
      if (part.size?.some((n, i) => n < 0.001 && !(part.shape === 'text' && i === 1 && n === 0)))
        say(at, 'size needs at least 0.001 each way; only a text may have depth 0, and is painted then', part, 'size')
      for (const field of NEEDED[part.shape]) {
        if (part[field] === undefined && !(field === 'thick' && part.widths))
          say(at, `shape "${part.shape}" needs ${field}`, part, field)
      }
      if (part.piece !== undefined && (part.piece === 'custom' || !Object.hasOwn(CATALOG, part.piece))) {
        const near = closest(part.piece, Object.keys(CATALOG))
        say(
          at,
          `piece must be a type from the catalog${near.length ? `, such as ${near.join(', ')}` : ''}`,
          part,
          'piece',
        )
      }
      if (goesDown(part)) say(at, `${UPWARDS}; turn the part with rotate`, part, 'sections')
      for (const [message, key] of shapeFaults(part)) say(at, message, part, key)
      let badCut = false
      if (part.cut?.length) {
        let totalCuts = 0
        for (const [c, cut] of part.cut.entries()) {
          if (cut.keep && (cut.repeat || cut.mirror)) {
            say(
              `${at}, cut ${c + 1}`,
              'keep: true cannot be combined with repeat or mirror: only what lies in every copy would stay',
              cut,
              cut.repeat ? 'repeat' : 'mirror',
            )
            badCut = true
          }
          if (goesDown(cut)) {
            say(`${at}, cut ${c + 1}`, `${UPWARDS}; turn the cut with rotate`, cut, 'sections')
            badCut = true
          }
          const wrongRepeat = repeatFaults(cut.repeat, MOST_CUTS)
          for (const message of wrongRepeat) {
            say(`${at}, cut ${c + 1}`, message, cut, 'repeat')
            badCut = true
          }
          if (!wrongRepeat.length) totalCuts += cutCopiesOf(cut)
        }
        if (!badCut && totalCuts > MOST_CUTS) {
          say(
            at,
            `the cuts and their copies make ${totalCuts} cuts together, at most ${MOST_CUTS}: take fewer copies or make two parts of it`,
            part,
            'cut',
          )
          badCut = true
        }
      }
      if (!badCut) {
        for (const { message, cut, key } of cutFaults(part))
          if (cut === undefined) say(at, message, part, key)
          else say(`${at}, cut ${cut + 1}`, message, part.cut![cut], key)
      }
      if (part.joint) {
        const wrong = jointFault(part.joint)
        if (wrong) say(at, wrong, part, 'joint')
        if (part.mirror)
          say(at, 'mirror and joint: its copies would all turn about one hinge; write both doors', part, 'mirror')
      }
    }
    const odd = oddJoint(object.parts ?? [])
    if (odd)
      say(
        `${where}, part "${odd.name ?? odd.shape}"`,
        `joint "${odd.joint!.name}" is not the same as in the parts before it: all parts of a door have one joint; another door needs another name`,
        odd,
        'joint',
      )
    if (object.species !== undefined && object.type !== 'tree')
      say(where, 'species is only for type "tree". Change the type or leave out species', object, 'species')
    if (object.turn !== undefined && !canMirror(object.type))
      say(where, 'only stairs that wind have a turn', object, 'turn')
    if (object.type !== 'custom' && (object.parts || object.recipe))
      say(where, 'parts are only for type "custom"', object, object.parts ? 'parts' : 'recipe')
    if (object.floor !== undefined && !house.floors.some((f) => f.id === object.floor)) {
      const ids = house.floors.map((f) => `"${f.id}"`).join(', ')
      say(where, `floor must be one of ${ids}, or left out for outside; got "${object.floor}"`, object, 'floor')
    }
  }

  const plugs = house.objects.filter((o) => isPlug(o.type)).map((o) => o.id)
  const furnished = house.floors.flatMap(({ rooms }) => rooms.filter(({ from }) => from !== undefined))
  // The things of a room that furnishes itself are only there once its file is read.
  const isLater = (outlet: string) =>
    furnished.some(({ id }) => outlet.startsWith(`${id}.`)) && !house.objects.some(({ id }) => id === outlet)
  const circuits = (house.circuits ?? []).map((one) => one.id)
  for (const object of house.objects) {
    const where = `object "${object.id}"`
    const { outlet, circuit } = object
    if (object.stands !== undefined && object.lift !== undefined)
      say(where, 'has lift or stands, not both: what it stands on says how high it is', object, 'stands')
    const known = (ids: string[]) => (ids.length ? ids.slice(0, 8).join(', ') : 'none yet')
    if (outlet !== undefined && !plugs.includes(outlet) && !isLater(outlet))
      say(
        where,
        `outlet must be the id of a socket or a lampoutlet (${known(plugs)}), got "${outlet}"`,
        object,
        'outlet',
      )
    if (outlet !== undefined && isOutlet(object.type))
      say(where, 'an outlet is not plugged into another one', object, 'outlet')
    if (object.power !== undefined && isOutlet(object.type))
      say(where, 'power belongs to what is plugged in, not to the outlet', object, 'power')
    if (circuit === undefined) continue
    if (object.type === 'fusebox') say(where, 'the fuse box has no circuit: all of them begin there', object, 'circuit')
    else if (outlet !== undefined)
      say(where, 'has an outlet, or a circuit when it is wired to it directly, not both', object, 'circuit')
    else if (!circuits.includes(circuit))
      say(where, `circuit must be the id of a circuit (${known(circuits)}), got "${circuit}"`, object, 'circuit')
  }

  const floors = house.floors.map((f) => f.id)
  const known = floors.map((one) => `"${one}"`).join(', ')
  for (const line of house.lines ?? []) {
    if (!floors.includes(line.floor))
      say(`line "${line.id}"`, `floor must be one of ${known}, got "${line.floor}"`, line, 'floor')
  }
  for (const underlay of house.underlays ?? []) {
    const { floor, surface: picture } = underlay
    const where = `underlay "${underlay.id}"`
    if (floor !== undefined && !floors.includes(floor))
      say(where, `floor must be one of ${known}, or left out for the ground; got "${floor}"`, underlay, 'floor')
    // One that the house doesn't have (yet) shows as grey.
    if (!Object.hasOwn(house.materials, picture) && (/[#(:]/.test(picture) || isPlain(picture)))
      say(
        where,
        `surface must be the name of a photo material of the house, not a color; got ${show(picture)}`,
        underlay,
        'surface',
      )
  }
}

function checkAxes(controls: Control[], say: (message: string, control: Control) => void) {
  const axes = new Map<string, string>()
  for (const control of controls) {
    const { name, kind, value, axis } = control
    if (axis === undefined) continue
    const wrong = axisFault(axis, kind === 'number' && Number.isFinite(value), axes.get(axis))
    if (wrong) say(`control "${name}": ${wrong}`, control)
    else axes.set(axis, name)
  }
}

/** What is damaged in the recipes of designed pieces. They look right, but don't change as they should. */
export function recipeFaults(house: House): Fault[] {
  const out: Fault[] = []
  for (const { id, recipe } of house.objects) {
    if (!recipe) continue
    const say = (message: string, item: unknown, key: string) =>
      out.push({
        message: `${id}: the recipe is damaged, its settings may do nothing: ${message}`,
        item,
        key,
        kind: 'piece',
        id,
      })
    const base: unknown = recipe.base ?? []
    const [wrong] = Array.isArray(base) && !base.length ? [] : validateObject({ type: 'custom', parts: base })
    if (wrong) say(`base must be the parts it began with; ${wrong}`, recipe, 'base')
    checkAxes(recipe.controls, (message, control) => say(message, control, 'axis'))
    const meanings = new Map<string, string>()
    for (const control of recipe.controls) {
      const { name, kind, value, options, means } = control
      const what = `control "${name}"`
      if (means !== undefined) {
        // A file can offer a color alongside named choices in one control.
        const mixed = recipe.file && kind === 'choice' && means === 'color'
        const problem = meansFault(means, mixed ? 'color' : kind, meanings.get(means))
        if (problem) say(`${what}: ${problem}`, control, 'means')
        else meanings.set(means, name)
      }
      if (!['number', 'choice', 'color', 'switch'].includes(kind))
        say(`${what}: kind must be "number", "choice", "color" or "switch", got ${show(kind)}`, control, 'kind')
      else if (!(means === 'piece' ? isPieceChoice(value) : isSetting(value)))
        say(`${what}: value must be a number, a text or true or false, got ${show(value)}`, control, 'value')
      else if (kind === 'choice' && !(Array.isArray(options) && options.every((one) => typeof one === 'string')))
        say(`${what}: options must be a list of texts, got ${show(options)}`, control, 'options')
    }
    const pieceNames = new Set(recipe.controls.filter((c) => c.means === 'piece').map((c) => c.name))
    for (const [name, value] of Object.entries(recipe.values)) {
      if (!(pieceNames.has(name) ? isPieceChoice(value) : isSetting(value) || isPieceChoices(value)))
        say(`values: "${name}" must be a number, a text or true or false, got ${show(value)}`, recipe.values, name)
    }
  }
  return out
}

/** From here on a piece is no longer what its parts make: one side is so many times as much smaller or larger as another. */
const DISTORTED = 5

/** Pieces whose `size` presses their parts flat: it is that of all of them together, and most need none. */
export function sizeFaults(house: House): Fault[] {
  return house.objects.flatMap((object): Fault[] => {
    const { id, type, size, parts } = object
    if (type !== 'custom' || !size || !parts?.length) return []
    const natural = objectSize({ type, parts })
    const by = size.map((side, i) => side / natural[i]!)
    const thin = (i: number) => Math.max(size[i]!, natural[i]!) <= 0.3
    const wide = Math.max(1, ...by.filter((_, i) => !thin(i)))
    // A thin sheet may become a thick one: nobody sees that.
    const seen = by.map((n, i) => (thin(i) ? Math.min(n, wide) : n))
    if (Math.max(...seen) < DISTORTED * Math.min(...seen)) return []
    const [is, own] = [size, natural].map((one) => `[${one.map(round).join(', ')}]`)
    const message = `${id}: size ${is} presses its parts out of shape, together they are ${own}: leave size out, or make all three sides larger or smaller by about the same`
    return [{ message, item: object, key: 'size', kind: 'piece', id }]
  })
}

export function openingsOverlap(a: Opening, b: Opening): boolean {
  return (
    Math.abs(a.at - b.at) < (a.width + b.width) / 2 - 0.001 &&
    a.sill < b.sill + b.height - 0.001 &&
    b.sill < a.sill + a.height - 0.001 &&
    (!(isCurved(a) || isCurved(b)) || outlinesMeet(a, b))
  )
}
/** Two shapes without dents are apart where a line along an edge of one has all of the other before it. */
function outlinesMeet(a: Opening, b: Opening): boolean {
  const [p, q] = [a, b].map((o) => outlineOf(o).map(([x, z]): P2 => [o.at + x, o.sill + z])) as [P2[], P2[]]
  const isApart = (own: P2[], other: P2[]) =>
    own.some(([x, z], i) => {
      const [u, v] = own[(i + 1) % own.length]!
      const length = Math.hypot(u - x, v - z)
      return other.every(([s, t]) => ((v - z) * (s - x) - (u - x) * (t - z)) / length > -0.001)
    })
  return !isApart(p, q) && !isApart(q, p)
}

/**
 * Surfaces that are neither a color nor one of the `known` materials nor a photo material of the
 * house. `ids` limits it to some things. Only a warning: the renderer has a fallback.
 */
export const surfaceWarnings = (house: House, known: Iterable<string>, ids?: Iterable<string>): string[] =>
  surfaceFaults(house, known, ids).map(({ message }) => message)

/** Of the same mistake in several places of a thing only the first one. */
export function surfaceFaults(house: House, known: Iterable<string>, ids?: Iterable<string>): Fault[] {
  const names = new Set([...known, ...Object.keys(house.materials), 'multi'])
  const only = ids && new Set(ids)
  const out = new Map<string, Fault>()
  const check = (id: string, item: object, key: string) => {
    const say = (message: string) => {
      if (!out.has(message)) out.set(message, { message, item, key, kind: 'material', id })
    }
    const value = (item as Record<string, unknown>)[key]
    if (typeof value !== 'string' || !value) return

    if (value.startsWith('#')) return
    const [name = '', tint] = value.split(':')
    if (tint && Object.hasOwn(house.materials, tint)) return
    const isColor = CSS_COLORS.has(name.toLowerCase())
    if (isColor && tint && !names.has(name)) {
      const instead = tint.startsWith('#') || cssColor(tint) ? `write "${tint}"` : 'write one color, such as "#rrggbb"'
      say(`${id}: "${name}" is a color, and only materials take another one behind ":"; ${instead}`)
      return
    }
    const written = name.includes('(') ? value : tint
    if (written?.includes('(') && !cssColor(written))
      say(`${id}: "${written}" is no color that can be drawn; write it as "#rrggbb"`)
    if (name.includes('(')) return
    if (!isColor && !names.has(name)) {
      const near = closest(name, [...names, ...CSS_COLORS])
      const hint = near.length ? near.join(', ') : [...names].join(', ')
      say(`${id}: there is no material or color "${name}"; try ${hint}`)
    } else if (tint && !tint.startsWith('#') && !tint.includes('(') && !CSS_COLORS.has(tint.toLowerCase())) {
      say(`${id}: "${tint}" is not a color`)
    }
  }
  for (const { kind, id, item } of entries(house)) {
    if (kind === 'floor' || (only && !only.has(id))) continue
    if (kind === 'house') {
      if (item.building) check('building', item.building, 'surface')
      check('house', item, 'trim')
      continue
    }
    for (const field of SURFACE_FIELDS) {
      if (field === 'floor' && kind !== 'room') continue
      if (field === 'trim' && (item as { trim?: unknown }).trim === 'none') continue
      check(id, item, field)
    }
    if (kind === 'object') {
      for (const part of item.parts ?? []) for (const field of ['surface', 'accent']) check(id, part, field)
    }
  }
  return [...out.values()]
}
