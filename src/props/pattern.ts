import type { RunOptions } from 'madmanscript'
import { chance, optionFaults, valuesOf } from 'madmanscript/options'
import { patternImage } from '../house/pattern.js'
import type { PropFault } from '../house/props.js'
import type { PatternMaterial, PhotoMaterial, P2 } from '../house/schema.js'
import { isRecord, SHAPES } from '../house/shapes.js'
import { error, faultOf, readProp } from './read.js'

const MISSING = 'write export default function pattern(where, dice, set) returning { svg, size: [width, height] }'

export const patternProgramOf = (text: string, limits: RunOptions) =>
  readProp(text, 'pattern', { most: 500_000 }, limits, MISSING)

export type PatternProgram = Awaited<ReturnType<typeof patternProgramOf>>

export interface PatternCheck {
  material?: PhotoMaterial
  problems: PropFault[]
}

export async function draw(
  program: PatternProgram,
  { options = {}, seed = '' }: Pick<PatternMaterial, 'options' | 'seed'>,
  limits: RunOptions,
): Promise<PatternCheck> {
  if (Array.isArray(program)) return { problems: program }
  const wrong = optionFaults(program.options, options)
  if (wrong.length) return { problems: wrong.map(({ message, key }) => ({ ...error(message), option: key })) }
  const settings = valuesOf(program.options, options)
  let result: unknown
  try {
    result = await program.generator.make({}, (name) => chance(seed, name), { ...limits, settings })
  } catch (problem) {
    return { problems: [faultOf(problem, limits, MISSING)] }
  }
  try {
    return { material: checked(result), problems: [] }
  } catch (problem) {
    return { problems: [error(`gave a bad pattern. ${(problem as Error).message}`)] }
  }
}

function picture(svg: unknown, field: string): string {
  if (typeof svg !== 'string') throw new Error(`${field} must be the text of one SVG`)
  try {
    return patternImage(svg)
  } catch (problem) {
    throw new Error(`${field}: ${(problem as Error).message}`, { cause: problem })
  }
}

function checked(value: unknown): PhotoMaterial {
  if (!isRecord(value)) throw new Error('Give back { svg, size: [width, height] }')
  const { size, roughness, relief, grain } = value
  const wrong = SHAPES.material.size(size)
  if (wrong) throw new Error(`size must be ${wrong}`)
  const material: PhotoMaterial = { image: picture(value.svg, 'svg'), size: size as P2 }
  if (grain !== undefined) {
    if (typeof grain !== 'boolean') throw new Error('grain must be true or false')
    material.grain = grain
  }
  if (roughness !== undefined) {
    if (SHAPES.material.roughness.optional(roughness)) throw new Error('roughness must be a number from 0 to 1')
    material.roughness = roughness as number
  }
  if (relief !== undefined) {
    if (!isRecord(relief) || typeof relief.depth !== 'number' || !(relief.depth > 0 && relief.depth <= 1))
      throw new Error('Give relief as { svg, depth } with a positive depth in metres up to 1')
    material.relief = { image: picture(relief.svg, 'relief.svg'), depth: relief.depth }
  }
  return material
}
