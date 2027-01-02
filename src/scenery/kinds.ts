/** What a place lies on: a meadow, a beach, a heath … One word sets surfaces, ways and what grows there; no house or way moves with it. */
import type { P2, Surface } from '../house/schema.js'
import { splitSurface } from '../house/surface.js'
import { got, joined } from '../sandbox/words.js'
import { bumps, reach, smooth } from './dice.js'
import type { Ground, Grown, Tree, Way } from './schema.js'

export const GROUND_KINDS = ['meadow', 'beach', 'heath', 'desert', 'snow'] as const
export type GroundKind = (typeof GROUND_KINDS)[number]

/** A second surface that lies over the first in patches. */
interface Patches {
  surface: Surface
  /** How much of the ground is without it, around the square: from 0, all covered, to 1, none. */
  bare: number
  /** So much of that is gone where the place ends. */
  outwards: number
}
interface Woods {
  /** How many there are when the file says nothing. */
  count: number
  /** The old one on the square, those in small woods, far out in some of them, and behind the houses. */
  old: Tree['kind']
  wood: Tree['kind']
  far: Tree['kind']
  garden: Tree['kind']
  /** This share of all is low shrubs instead. */
  shrubs: number
  /** This share stands outside the woods. */
  single: number
}
interface Kind {
  /** For the description of a place. */
  about: string
  surface: Surface
  patches?: Patches
  way: Surface
  square: Surface
  /** Which of the two a path to a door is made of. */
  path: 'way' | 'square'
  /** Metres: low hills beyond the edge of the place, so that the horizon is no ruler. */
  rim: number
  /** Of a sea, a river or a lake, and what lies under it and at its edge. */
  water: Surface
  bed: Surface
  /** In a city: its ways, the pavements beside them, and the lines on the ways, the one in the middle and all others. */
  city: { way: Surface; walk: Surface; middle: Surface; lines: Surface }
  /** It has a sea without a word about it. */
  sea?: true
  trees: Woods
}

const ASPHALT: Kind['city'] = { way: 'concrete:#63676b', walk: 'concrete:#c2beb5', middle: '#d8ab3c', lines: '#e8e6de' }

const roads: Record<string, Surface> = {
  concrete: 'concrete',
  sett: 'paving:#8f8a82',
  gravel: 'gravel',
  sand: 'sand',
  earth: 'sand:#987759',
}
const snowy: Record<string, Surface> = {
  concrete: 'snow:#d1d5d9',
  sett: 'snow:#c7c7c6',
  gravel: 'snow:#cdd0d2',
  sand: 'snow:#dbd6ca',
  earth: 'snow:#c9c1b6',
}

export const kerbstone = ({ kind }: Ground) => (kind === 'snow' ? 'snow:#e9eaec' : 'concrete:#d5d1c8')

export function roadSurface(grown: Grown, way: Way): Surface {
  const { ground, city, paths, layout } = grown
  const { kind = 'meadow' } = ground
  const { surface } = way
  const asphalt = KINDS[kind].city.way
  const made = groundSurfaces(ground, city)
  if (surface) {
    const { name, tint } = splitSurface(surface)
    const material =
      name === 'asphalt'
        ? asphalt
        : name === 'paving'
          ? made.square
          : Object.hasOwn(roads, name)
            ? (kind === 'snow' ? snowy : roads)[name]!
            : undefined
    if (!material) return surface
    return tint ? splitSurface(material).name + ':' + tint : material
  }
  if (way.levels) return made.square
  if (!way.is || way.is === 'footpath' || paths?.includes(way.id)) return made.way
  return layout?.frontage === 'garden' && !ground.unpaved ? asphalt : made.square
}

export const KINDS: Record<GroundKind, Kind> = {
  meadow: {
    about: 'a meadow',
    surface: 'grass',
    way: 'gravel',
    square: 'paving',
    path: 'square',
    rim: 0,
    water: 'water:#4b7f8c',
    bed: 'sand:#a8946f',
    city: ASPHALT,
    trees: { count: 60, old: 'linden', wood: 'round', far: 'fir', garden: 'round', shrubs: 0, single: 0.02 },
  },
  beach: {
    about: 'a beach, sand and dry grass',
    surface: 'sand:#ecd9b0',
    patches: { surface: 'grass:#efdba0', bare: 0.55, outwards: 0.2 },
    way: 'sand:#d3b98a',
    square: 'paving:#dccdb0',
    path: 'square',
    rim: 9,
    water: 'water:#3a93a6',
    bed: 'sand:#cdb387',
    city: { ...ASPHALT, way: 'concrete:#77756f', walk: 'concrete:#d3c9b4' },
    sea: true,
    trees: { count: 90, old: 'pine', wood: 'pine', far: 'pine', garden: 'palm', shrubs: 0.5, single: 0.12 },
  },
  heath: {
    about: 'a heath, dry grass and bare earth',
    surface: 'grass:#e2bf88',
    patches: { surface: 'sand:#a98c66', bare: 0.6, outwards: 0 },
    way: 'sand:#c9b08a',
    square: 'paving',
    path: 'way',
    rim: 11,
    water: 'water:#466c78',
    bed: 'sand:#8f7a5c',
    city: ASPHALT,
    trees: { count: 260, old: 'linden', wood: 'pine', far: 'fir', garden: 'round', shrubs: 0.88, single: 0.5 },
  },
  desert: {
    about: 'a desert, sand and bare earth',
    surface: 'sand:#dcab72',
    patches: { surface: 'sand:#bd8455', bare: 0.55, outwards: 0 },
    way: 'sand:#c9a27a',
    square: 'paving:#d3b48c',
    path: 'way',
    rim: 20,
    water: 'water:#4a9893',
    bed: 'sand:#b48b5e',
    city: { way: 'concrete:#8b7c6a', walk: 'concrete:#d2b793', middle: '#cf9f3f', lines: '#dccdb2' },
    trees: { count: 24, old: 'palm', wood: 'palm', far: 'shrub', garden: 'palm', shrubs: 0.6, single: 0.1 },
  },
  snow: {
    about: 'deep snow',
    surface: 'snow',
    patches: { surface: 'grass:#e2cfa8', bare: 0.74, outwards: 0 },
    way: 'snow:#cdd0d2',
    square: 'snow:#d9dcdf',
    path: 'way',
    rim: 16,
    water: 'water:#55798c',
    bed: 'snow:#a9b7c0',
    // What is cleared; the lines are only seen here and there.
    city: { way: 'concrete:#8d9499', walk: 'snow:#dfe3e6', middle: '#b3ab93', lines: '#aeb5b9' },
    trees: { count: 60, old: 'linden', wood: 'bare', far: 'snowfir', garden: 'bare', shrubs: 0, single: 0.03 },
  },
}

export const isKind = (v: unknown): v is GroundKind => (GROUND_KINDS as readonly unknown[]).includes(v)
export const isTint = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)

export const kindFault = (v: unknown): string | undefined =>
  isKind(v) ? undefined : joined(GROUND_KINDS.map((kind) => `"${kind}"`))
/** Of what a style proposes. */
export const proposalFault = (v: unknown): string | undefined =>
  v === undefined || isKind(v) ? undefined : `ground must be ${kindFault(v)}, got ${got(v)}`

/** What is said about the ground, the strongest first: each may name a kind or give a color. */
export function groundFrom(said: readonly unknown[]): { kind: GroundKind; color?: string } {
  const color = said.find(isTint)
  return { kind: said.find(isKind) ?? 'meadow', ...(color && { color }) }
}

const nameOf = (surface: Surface) => surface.split(':')[0]!
const darker = (color: string, by: number) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.round(Number.parseInt(color.slice(at, at + 2), 16) * by)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/**
 * What the ground, the patches on it, the ways, the square and the paths are made of. A color of one's own is on all that is of the same material.
 * `city`: that of the place, if it has one: then the ways are of asphalt, with pavements and lines.
 */
export function groundSurfaces(
  { kind = 'meadow', color, unpaved }: Pick<Ground, 'kind' | 'color' | 'unpaved'>,
  city?: Grown['city'],
): {
  ground: Surface
  patches?: Surface
  way: Surface
  square: Surface
  /** Of the paths to the doors. */
  path: Surface
  /** Of the pavements beside the ways of a city, of the line in the middle of a way, and of all others on it. */
  walk?: Surface
  middle?: Surface
  lines?: Surface
} {
  const { surface, patches, path, ...paved } = KINDS[kind]
  const own = nameOf(surface)
  const tinted = (one: Surface, by: number) => (color && nameOf(one) === own ? `${own}:${darker(color, by)}` : one)
  const way = tinted(paved.way, 0.87)
  const square = unpaved ? way : tinted(paved.square, 0.92)
  return {
    ground: tinted(surface, 1),
    ...(patches && { patches: tinted(patches.surface, 0.8) }),
    way,
    square,
    path: path === 'way' ? way : square,
    // Nobody draws lines on earth.
    ...(city && { ...KINDS[kind].city, ...(unpaved && { way, middle: way, lines: way }) }),
  }
}

/** Of water that has frozen. */
export const ICE: Surface = 'lacquer:#cfdee6'
/** What the water of a place is made of, and its bed; `color` in the place of the kind's own. */
export const waterSurfaces = (kind: GroundKind, color?: string): { water: Surface; bed: Surface } => {
  const { water, bed } = KINDS[kind]
  return { water: color ? `water:${color}` : water, bed }
}

/** Where the second surface is: over 0 there is some, from 1 on nothing else. Nothing for a ground of one surface. */
export function patchesOf({ seed, ground: { kind = 'meadow', size } }: Pick<Grown, 'seed' | 'ground'>) {
  const { patches } = KINDS[kind]
  if (!patches) return undefined
  const { bare, outwards } = patches
  const layers = [
    [0.55, bumps(34, seed, 'patches')],
    [0.3, bumps(13, seed, 'patches', 2)],
    [0.15, bumps(5, seed, 'patches', 3)],
  ] as const
  return (p: P2): number => {
    const out = smooth(reach(...p) / (size / 2))
    return (layers.reduce((sum, [share, bump]) => sum + share * bump(...p), 0) - bare + outwards * out) / 0.09
  }
}
