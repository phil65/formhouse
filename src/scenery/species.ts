/** Heights and radii in metres at size one. Start is the height of the first branches. */
interface Habit {
  height: number
  start: number
  radius: number
  trunk: number
  bark: string
  leaves: string
  autumn?: string
  blossom?: string
  scars?: string
  /** Trunk radius at the fork, as a fraction of its radius at the base. */
  taper?: number
}

interface Spreading {
  form: 'fork'
  /** Angle above the horizontal, then how far the forks open to either side. */
  angle: number
  fork: number
  /** Radius of a spray as a fraction of that of the tree. */
  spray?: number
  /** Half the height of a spray relative to its radius, and how far its ends trail. */
  loft: number
  trail?: number
}
interface Spire {
  form: 'whorl'
  tiers: number
  /** How far up or down the tips point, and how broad the tree stays halfway up. */
  angle: number
  middle: number
}
export type Growth = Habit & (Spreading | Spire | { form: 'fronds' | 'ribs' | 'canes' })

export const HABITS = {
  oak: {
    form: 'fork',
    height: 9,
    start: 2.3,
    radius: 4.7,
    trunk: 0.44,
    angle: 24,
    fork: 42,
    loft: 0.96,
    bark: '#65503d',
    leaves: '#587a32',
    autumn: '#ad6327',
  },
  birch: {
    form: 'fork',
    height: 11,
    start: 3.2,
    radius: 2.55,
    trunk: 0.17,
    angle: 48,
    fork: 32,
    loft: 1.57,
    trail: 1.5,
    bark: '#ece5d2',
    scars: '#3e362e',
    leaves: '#85a744',
    autumn: '#dea632',
  },
  poplar: {
    form: 'fork',
    height: 14,
    start: 1.7,
    radius: 1.75,
    trunk: 0.24,
    angle: 71,
    fork: 26,
    loft: 3.28,
    bark: '#897e66',
    leaves: '#71933d',
    autumn: '#e1ae32',
  },
  willow: {
    form: 'fork',
    height: 8.7,
    start: 2,
    radius: 4.2,
    trunk: 0.43,
    angle: 37,
    fork: 37,
    loft: 0.95,
    trail: 5.9,
    bark: '#6f5842',
    leaves: '#8fa648',
    autumn: '#b7a943',
  },
  cherry: {
    form: 'fork',
    height: 5.9,
    start: 1.45,
    radius: 3.25,
    trunk: 0.23,
    angle: 23,
    fork: 52,
    loft: 0.72,
    bark: '#65423c',
    leaves: '#759645',
    blossom: '#ffbbcd',
    autumn: '#c75532',
  },
  olive: {
    form: 'fork',
    height: 4.5,
    start: 1.1,
    radius: 2.65,
    trunk: 0.34,
    angle: 26,
    fork: 59,
    loft: 0.69,
    bark: '#77654a',
    leaves: '#8a9771',
  },
  'stone-pine': {
    form: 'fork',
    height: 10,
    start: 5.6,
    radius: 4.4,
    trunk: 0.31,
    angle: 18,
    fork: 38,
    loft: 0.54,
    bark: '#914e36',
    leaves: '#456635',
  },
  cypress: {
    form: 'whorl',
    height: 10.8,
    start: 1,
    radius: 1.03,
    trunk: 0.18,
    tiers: 8,
    angle: 62,
    middle: 0.95,
    bark: '#6c4a34',
    leaves: '#284b32',
  },
  spruce: {
    form: 'whorl',
    height: 12,
    start: 1.55,
    radius: 2.62,
    trunk: 0.3,
    tiers: 9,
    angle: -14,
    middle: 0.58,
    bark: '#6f4531',
    leaves: '#285445',
  },
  larch: {
    form: 'whorl',
    height: 13,
    start: 3.3,
    radius: 2.35,
    trunk: 0.25,
    tiers: 10,
    angle: 5,
    middle: 0.64,
    bark: '#824d34',
    leaves: '#719a48',
    autumn: '#e89524',
  },
  palm: {
    form: 'fronds',
    height: 9.5,
    start: 8,
    radius: 3.4,
    trunk: 0.24,
    bark: '#977252',
    leaves: '#508636',
  },
  acacia: {
    form: 'fork',
    height: 6.7,
    start: 2.2,
    radius: 5.3,
    trunk: 0.27,
    angle: 14,
    fork: 36,
    loft: 0.36,
    bark: '#694436',
    leaves: '#818432',
  },
  baobab: {
    form: 'fork',
    height: 10,
    start: 4.9,
    radius: 4.1,
    trunk: 1.48,
    taper: 0.94,
    spray: 0.29,
    angle: 31,
    fork: 54,
    loft: 0.6,
    bark: '#a1755d',
    leaves: '#7c963d',
    autumn: '#c18e37',
  },
  bamboo: {
    form: 'canes',
    height: 7.5,
    start: 2.9,
    radius: 1.6,
    trunk: 0.068,
    bark: '#96ab43',
    leaves: '#659431',
  },
  saguaro: {
    form: 'ribs',
    height: 5.8,
    start: 1.8,
    radius: 1.25,
    trunk: 0.39,
    bark: '#548658',
    leaves: '#73985d',
  },
  maple: {
    form: 'fork',
    height: 7.4,
    start: 1.9,
    radius: 3.1,
    trunk: 0.28,
    angle: 33,
    fork: 49,
    loft: 1.06,
    bark: '#705644',
    leaves: '#728d3b',
    autumn: '#ce4222',
  },
} as const satisfies Record<string, Growth>

export type Species = keyof typeof HABITS
export const SPECIES = Object.keys(HABITS) as Species[]
export const isSpecies = (v: unknown): v is Species => typeof v === 'string' && Object.hasOwn(HABITS, v)
export type SpeciesMix = Partial<Record<Species, number>>

export const BRUSH = {
  fern: { color: '#42803d', radius: 0.91, height: 0.87, width: 0.16, count: 16, fold: -0.37 },
  juniper: { color: '#507250', radius: 0.82, height: 1.28, width: 0.25, count: 22, fold: 0.02 },
  agave: { color: '#7b985f', radius: 0.95, height: 1.04, width: 0.14, count: 21, fold: 0.02 },
  tussock: { color: '#c3a654', radius: 0.67, height: 0.76, width: 0.052, count: 32, fold: -0.09 },
} as const
export type Brush = keyof typeof BRUSH
export const BRUSHES = Object.keys(BRUSH) as Brush[]
