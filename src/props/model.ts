/** A finished 3D model as a piece: for all checks it is a box as large as it is. What draws a house puts the model in its place. */
import type { ModelFacts } from '../house/model.js'
import type { Prop, PropFault } from '../house/props.js'
import type { HouseObject, P3 } from '../house/schema.js'
import { type Options, optionFaults, taken, valuesOf } from '../sandbox/options.js'
import { controlsOf } from './program.js'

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

const UNITS = { centimetres: 0.01, millimetres: 0.001, inches: 0.0254 }
/** Metres along the longest side: smaller or larger than that is no furniture. */
const [LEAST, MOST] = [0.02, 8]
const meters = (n: number) => `${Number(n.toPrecision(3))} m`

/** Nothing is changed by guessing: whoever put it there hears which factors would make a piece of furniture of it. */
function unitFault(longest: number): PropFault | undefined {
  if (longest >= LEAST && longest <= MOST) return undefined
  const fitting = Object.entries(UNITS).flatMap(([unit, factor]) => {
    // One that is too small went through such a factor once too often.
    const scale = Number((longest > MOST ? factor : 1 / factor).toPrecision(3))
    const after = longest * scale
    return after >= 0.3 && after <= 3 ? [`${scale} (${unit}) makes it ${meters(after)}`] : []
  })
  const how = fitting.length ? `: ${fitting.join(', ')}` : ''
  return {
    severity: 'warning',
    message: `is ${meters(longest)} long, so it is hardly in metres; set options.scale${how}`,
    option: 'scale',
  }
}

/** `file`: its name, and `from` what the house says instead. `isOn`: it is to stand on a piece, whose file puts it there. */
export function modelProp(
  facts: string,
  file: string,
  { from, options, changes }: Required<Pick<HouseObject, 'from' | 'options' | 'changes'>>,
  isOn: boolean,
): Partial<Prop> {
  const fault = (message: string, option?: string): PropFault => ({
    severity: 'error',
    message,
    ...(option && { option }),
  })
  if (isOn || from !== file)
    return { faults: [fault('is a model: only a thing of the house can name one in from, neither a look nor put()')] }
  const wrong = optionFaults(MODEL_OPTIONS, options)
  if (wrong.length) return { faults: wrong.map(({ key, message }) => fault(message, key)) }
  const set = taken(MODEL_OPTIONS, options)
  const { turn, scale } = valuesOf(MODEL_OPTIONS, set) as { turn: number; scale: number }
  const { size, color } = JSON.parse(facts) as ModelFacts
  const [w, d, h] = size.map((n) => Math.max(0.001, n * scale)) as P3
  const unit = unitFault(Math.max(w, d, h))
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
