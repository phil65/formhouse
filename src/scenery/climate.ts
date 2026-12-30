/** The wild mix, what prefers the banks and hills, and what people plant. */
import { chance } from './dice.js'
import type { TreesSaid } from './foliage.js'
import type { GroundKind } from './kinds.js'
import { type Brush, type SpeciesMix, type Species, SPECIES } from './species.js'

interface Planting {
  count: number
  shrubs: number
  single: number
  species: SpeciesMix
  bank: Species
  hill: Species
  square: Species
  avenue: Species
  orchard?: Species
  brush: Brush
  grass: string
  autumn: string
}

export const PLANTING = {
  temperate: {
    count: 145,
    shrubs: 0.19,
    single: 0.065,
    species: { oak: 5, maple: 3, birch: 2, cherry: 2, poplar: 1 },
    bank: 'willow',
    hill: 'spruce',
    square: 'oak',
    avenue: 'maple',
    orchard: 'cherry',
    brush: 'fern',
    grass: '#8eaf62',
    autumn: '#bca15d',
  },
  mediterranean: {
    count: 112,
    shrubs: 0.26,
    single: 0.17,
    species: { olive: 5, 'stone-pine': 4, cypress: 2 },
    bank: 'poplar',
    hill: 'stone-pine',
    square: 'stone-pine',
    avenue: 'cypress',
    orchard: 'olive',
    brush: 'agave',
    grass: '#cfb772',
    autumn: '#abac68',
  },
  boreal: {
    count: 230,
    shrubs: 0.11,
    single: 0.025,
    species: { spruce: 7, birch: 3, larch: 2 },
    bank: 'birch',
    hill: 'spruce',
    square: 'birch',
    avenue: 'birch',
    brush: 'juniper',
    grass: '#789361',
    autumn: '#af924e',
  },
  alpine: {
    count: 165,
    shrubs: 0.23,
    single: 0.04,
    species: { spruce: 5, larch: 4, maple: 1 },
    bank: 'maple',
    hill: 'larch',
    square: 'larch',
    avenue: 'spruce',
    brush: 'juniper',
    grass: '#91b465',
    autumn: '#c39754',
  },
  tropical: {
    count: 260,
    shrubs: 0.29,
    single: 0.11,
    species: { palm: 6, bamboo: 5, baobab: 1 },
    bank: 'bamboo',
    hill: 'palm',
    square: 'palm',
    avenue: 'palm',
    brush: 'fern',
    grass: '#67a64a',
    autumn: '#70ab48',
  },
  arid: {
    count: 46,
    shrubs: 0.32,
    single: 0.62,
    species: { saguaro: 6, acacia: 3, baobab: 1 },
    bank: 'palm',
    hill: 'saguaro',
    square: 'acacia',
    avenue: 'palm',
    brush: 'agave',
    grass: '#e1bc7d',
    autumn: '#d8ad69',
  },
  steppe: {
    count: 86,
    shrubs: 0.53,
    single: 0.44,
    species: { acacia: 6, poplar: 2, olive: 1 },
    bank: 'willow',
    hill: 'acacia',
    square: 'poplar',
    avenue: 'poplar',
    brush: 'tussock',
    grass: '#c4b260',
    autumn: '#cc9959',
  },
} as const satisfies Record<string, Planting>

export type Climate = keyof typeof PLANTING
export const CLIMATES = Object.keys(PLANTING) as Climate[]

/** A deliberate mix takes the place of habitat preferences as well. */
export function planting(climate: Climate | undefined, ground: GroundKind, said: TreesSaid) {
  const local: Planting | undefined = climate && PLANTING[climate]
  const wild = said.species ?? (!said.kind && local?.species)
  const weights: SpeciesMix = typeof wild === 'string' ? { [wild]: 1 } : wild || {}
  const names = SPECIES.filter((name) => weights[name])
  const total = names.reduce((sum, name) => sum + weights[name]!, 0)
  const choose = (seed: number, x: number, y: number, bank = false, slope = false) => {
    if (!names.length) return undefined
    if (local && !said.species && chance(seed, 'habitat', x, y) < 0.8) {
      if (bank) return local.bank
      if (slope) return local.hill
    }
    let roll = chance(seed, 'species', x, y) * total
    for (const name of names) if ((roll -= weights[name]!) < 0) return name
    return names.at(-1)
  }
  const sparse = ground === 'desert' ? 0.4 : ground === 'beach' ? 0.72 : 1
  return {
    choose,
    count: local && Math.round(local.count * sparse),
    shrubs: said.shrubs ?? (said.brush ? (local?.shrubs ?? 0.25) : said.species ? 0 : local?.shrubs),
    single: said.single ?? local?.single,
    square: said.square ?? (said.species || said.kind ? undefined : local?.square),
    avenue: !said.kind ? local?.avenue : undefined,
    orchard: said.orchard ?? (!said.kind && !said.species ? local?.orchard : undefined),
    brush: said.brush ?? (said.kind ? undefined : local?.brush),
  }
}
