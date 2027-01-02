/** A finished 3D model as a piece: for all checks it is a box as large as it is. What draws a house puts the model in its place. */
import { optionFaults, type OptionValues, taken, valuesOf } from 'madmanscript/options'
import type { ModelFacts } from '../house/model.js'
import type { Prop, PropFault } from '../house/props.js'
import type { HouseObject, P3 } from '../house/schema.js'
import type { Options } from '../sandbox/options.js'
import { controlsOf } from './controls.js'

/** What can be set of every model, as the options of a program are. */
export const MODEL_OPTIONS = {
  turn: {
    type: 'integer',
    minimum: 0,
    maximum: 270,
    multipleOf: 90,
    default: 0,
    description: 'Degrees until its front is in front, where the file has it on another side than glTF says',
  },
  scale: {
    type: 'number',
    minimum: 0.0001,
    maximum: 1000,
    default: 1,
    description: 'For a file that is not in metres: 0.01 for centimetres, 0.001 for millimetres, 0.0254 for inches',
  },
} as const satisfies Options

/** Usual ones first. */
const UNITS = { centimetres: 0.01, inches: 0.0254, millimetres: 0.001 }
/** Metres along the longest side: smaller or larger than that is no furniture. */
const [LEAST, MOST] = [0.02, 8]
const meters = (n: number) => `${Number(n.toPrecision(3))} m`

/** Nothing is changed by guessing: whoever put it there hears which factors would make a piece of furniture of it. */
function unitFault(longest: number, scale: number): PropFault | undefined {
  if (longest >= LEAST && longest <= MOST) return undefined
  const all = Object.entries(UNITS).map(([unit, factor]) => {
    // One that is too small went through such a factor once too often.
    const by = longest > MOST ? factor : 1 / factor
    return { unit, scale: Number((scale * by).toPrecision(3)), longest: longest * by }
  })
  const within = (least: number, most: number) => all.filter((one) => one.longest >= least && one.longest <= most)
  const usual = within(0.3, 4)
  const fits = usual.length ? usual : within(LEAST, MOST).slice(0, 1)
  const how = fits.map((one) => `${one.scale}${scale === 1 ? ` (${one.unit})` : ''} makes it ${meters(one.longest)}`)
  return {
    severity: 'warning',
    message: `is ${meters(longest)} long, so it is hardly in metres; set options.scale${how.length ? `: ${how.join(', ')}` : ''}`,
    option: 'scale',
    model: { kind: 'size', longest, fits: fits.map(({ unit: _, ...one }) => one) },
  }
}

type Settings = Required<Pick<HouseObject, 'options' | 'changes'>>
/** One list of parts for each way a file is taken: whoever measures a house remembers sizes by it. */
const made = new WeakMap<ModelFacts, Map<string, Prop>>()

/** What a model is for all checks. */
export function modelProp(facts: ModelFacts, { options, changes }: Settings): Prop {
  const props = made.get(facts) ?? new Map<string, Prop>()
  made.set(facts, props)
  const key = JSON.stringify([options, changes])
  const prop = props.get(key) ?? propOf(facts, { options, changes })
  props.set(key, prop)
  return prop
}

function propOf({ size, color }: ModelFacts, { options, changes }: Settings): Prop {
  const wrong = optionFaults(MODEL_OPTIONS, options)
  if (wrong.length)
    return { controls: [], faults: wrong.map(({ key, message }) => ({ severity: 'error', message, option: key })) }
  const set = taken(MODEL_OPTIONS, options as OptionValues)
  const { turn, scale } = valuesOf(MODEL_OPTIONS, set) as { turn: number; scale: number }
  const [w, d, h] = size.map((n) => Math.max(0.001, n * scale)) as P3
  const unit = unitFault(Math.max(w, d, h), scale)
  const lost = Object.keys(changes).map((id): PropFault => ({
    severity: 'warning',
    message: 'a model has no parts one could change',
    change: [id],
  }))
  return {
    parts: [{ name: 'model', shape: 'box', size: turn % 180 ? [d, w, h] : [w, d, h], surface: color }],
    controls: controlsOf(MODEL_OPTIONS, set),
    faults: [...(unit ? [unit] : []), ...lost],
  }
}
