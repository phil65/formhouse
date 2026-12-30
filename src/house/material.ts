/** What things are made of and how heavy that is, and what a surface says of the material below it. */
import { closest } from './find.js'
import { MADE_OF, type Material, type Part } from './schema.js'
import { CSS_COLORS, MATERIAL_NAMES, splitSurface } from './surface.js'

/** Kilograms per cubic metre of the words for `material`, dry. Those that name a surface, too, are the same thing. */
export const DENSITY: Readonly<Record<Material, number>> = {
  wood: 650,
  oak: 700,
  beech: 720,
  walnut: 640,
  pine: 500,
  plywood: 650,
  chipboard: 650,
  wicker: 300,
  cork: 200,
  // As formcad has them.
  metal: 7850,
  steel: 7850,
  iron: 7850,
  aluminium: 2700,
  brass: 8500,
  copper: 8960,
  glass: 2500,
  ceramic: 2300,
  clay: 1800,
  brick: 1800,
  stone: 2500,
  marble: 2700,
  concrete: 2400,
  plaster: 1100,
  earth: 1500,
  sand: 1600,
  gravel: 1600,
  snow: 200,
  water: 1000,
  foam: 50,
  upholstery: 75,
  cloth: 400,
  leather: 900,
  rubber: 1200,
  plastic: 1100,
  paper: 800,
  wax: 900,
}

const [BOARD, SHEET] = [0.025, 0.0015]
/**
 * Metres: things of it have no thicker walls. What is drawn as a block more than twice as thick is hollow in life: a cupboard, a
 * fridge, a tube of steel. What isn't here is solid.
 */
export const WALL: Partial<Record<Material, number>> = {
  wood: BOARD,
  oak: BOARD,
  beech: BOARD,
  walnut: BOARD,
  pine: BOARD,
  plywood: BOARD,
  chipboard: BOARD,
  wicker: 0.01,
  metal: SHEET,
  steel: SHEET,
  aluminium: SHEET,
  brass: SHEET,
  copper: SHEET,
  iron: 0.005,
  glass: 0.004,
  ceramic: 0.008,
  clay: 0.01,
  rubber: 0.01,
  plastic: 0.002,
}

/** Surfaces that are a material by another name. */
const SAME: Record<string, Material> = {
  planks: 'pine',
  parquet: 'oak',
  bark: 'wood',
  cane: 'wicker',
  tiles: 'ceramic',
  rooftiles: 'clay',
  paving: 'stone',
  chrome: 'steel',
  mirror: 'glass',
}
const CLOTHS = ['fabric', 'velvet', 'knit', 'leather', 'checked', 'stripes', 'dots', 'floral', 'patchwork']

/** Metres: no cloth is thicker than this. */
const QUILT = 0.01

const isMaterial = (word: string): word is Material => (MADE_OF as readonly string[]).includes(word)

/**
 * What a part is made of: as it says, else as its surface does. A color, paint and plaster say nothing of what is below them, nor
 * does cloth on a frame.
 */
export function materialOf({ material, surface = '', shape, thick }: Part): Material | undefined {
  if (material !== undefined) return isMaterial(material) ? material : undefined
  const { name } = splitSurface(surface)
  if (CLOTHS.includes(name)) {
    // A cushion is stuffed, and so is a thick blanket; a thin one is the cloth itself.
    if (shape === 'cushion' || (shape === 'sheet' && Math.max(0, ...[thick ?? 0].flat()) > QUILT)) return 'foam'
    return shape === 'sheet' ? 'cloth' : undefined
  }
  if (name === 'plaster') return undefined
  return isMaterial(name) ? name : Object.hasOwn(SAME, name) ? SAME[name] : undefined
}

export const MATERIAL_SCHEMA = { enum: MADE_OF }
/** What a material must be, when it is something else; it goes on after "must be". */
export function materialFault(value: unknown): string | undefined {
  if (typeof value === 'string' && isMaterial(value)) return undefined
  const what = 'what it is made of below its surface'
  const all = `one of ${MADE_OF.join(', ')}`
  if (typeof value !== 'string') return `${what}, ${all}`
  const { name, tint } = splitSurface(value)
  if (tint !== undefined || name.startsWith('#') || CSS_COLORS.has(name))
    return `${what}, a word such as "oak" or "steel" without a color: how it looks is its surface`
  if (CLOTHS.includes(name)) return `${what}: "cloth" for the cloth itself, "foam" or "upholstery" for what is under it`
  const near = Object.hasOwn(SAME, name) ? [SAME[name]!] : closest(name.slice(0, 40), MADE_OF, 1)
  const instead = near.length ? `did you mean "${near[0]}"? There is ${MADE_OF.join(', ')}` : all
  return `${what}: ${Object.hasOwn(MATERIAL_NAMES, name) ? `"${name}" is only a surface; ` : ''}${instead}`
}

const LEAST = 0.001
/** Kilograms. */
export const HEAVIEST = 1_000_000
export const MASS_SCHEMA = { type: 'number', minimum: LEAST, maximum: HEAVIEST }
/** What a mass must be; it goes on after "must be". */
export const massFault = (value: unknown): string | undefined =>
  typeof value === 'number' && value >= LEAST && value <= HEAVIEST
    ? undefined
    : `kilograms, a number from ${LEAST} to ${HEAVIEST}`
