/** Runs the program of a prop: the functions of the workshop, and the same piece each time for the same values. */
import { Host } from 'psychoscript'
import { newDraft, rangeOf, settled, toolsFor } from '../agent/carpentry.js'
import { closest } from '../house/find.js'
import type { Prop, PropFault } from '../house/props.js'
import type { Control, HouseObject } from '../house/schema.js'
import { type Code, CodeError, codeOf, fail, firstTexts, type RunOptions } from '../sandbox/code.js'
import { REFUSED, steady } from '../sandbox/generator.js'

/** Milliseconds for one run. */
export const ONE = 3000
/** Of what a program returns and logs, in bytes: nobody reads that here. */
const MOST = 24_000
/** More than any piece of furniture has. */
const MOST_PARTS = 2000

const BEFORE = steady('compute it, such as (i * 0.618) % 1 for the i-th, or let a param decide')

const ELSEWHERE = Object.fromEntries(
  Object.entries({
    mine: 'mine() is only in the workshop: the file of a piece takes nothing from others, write its parts here',
    setParam: 'setParam() is only in the workshop: give param() that value here, or set it in the values of the house',
    look: 'look() is only in the workshop: nobody sees pictures of this run',
    show: 'show() is only in the workshop: nobody sees pictures of this run',
  }).map(([name, why]) => [
    name,
    Host.fn(() => {
      throw fail(why)
    }),
  ]),
)

/** It got less than a run may take, and wasn't done by then. */
export class NoTime extends Error {}

/** A program that was read once, for as many values as there are. */
export type PropProgram = (
  values: NonNullable<HouseObject['values']>,
  options?: RunOptions,
) => Promise<Prop & { endless?: boolean }>

/** Reads it; what is wrong with that is the fault of every run. A run rejects when it is aborted, or with `NoTime`. */
export function programOf(text: string): PropProgram | PropFault {
  let code: Code
  try {
    code = codeOf(text, { timeout: ONE, most: MOST, foreign: true, typescript: true, before: BEFORE })
  } catch (error) {
    return faultOf(error)
  }
  return async (values, options = {}) => {
    const draft = newDraft({ values })
    try {
      await code({ ...toolsFor(draft, '', undefined, { again: true }), ...REFUSED, ...ELSEWHERE }, options)
    } catch (error) {
      options.signal?.throwIfAborted()
      const endless = error instanceof CodeError && error.kind === 'endless'
      if (endless && (options.timeout ?? ONE) < ONE) throw new NoTime()
      return { controls: draft.controls, faults: [faultOf(error)], endless }
    }
    const { parts, controls, name, lift } = draft
    const faults = [
      ...wrongParts(parts.length),
      ...Object.entries(values).flatMap(([key, value]) => wrongValue(text, controls, key, value)),
    ]
    return {
      ...(!faults.length && { parts }),
      controls,
      ...(name !== undefined && { name }),
      ...(typeof lift === 'number' && { lift }),
      faults,
    }
  }
}

function faultOf(error: unknown): PropFault {
  if (!(error instanceof CodeError)) throw error
  const { kind, line, message } = error
  // The first line says it; the others show the code around it.
  const [said] = message.split('\n')
  if (kind === 'endless') return { message: `comes to no end: a run may take ${ONE / 1000} s` }
  return { message: `${kind === 'read' ? "can't run" : 'stopped'}: ${said}`, ...(line !== undefined && { line }) }
}

function wrongParts(count: number): PropFault[] {
  if (!count) return [{ message: 'makes no parts: part(name, {shape, size, at, surface}) makes one' }]
  return count > MOST_PARTS ? [{ message: `makes ${count} parts, at most ${MOST_PARTS}` }] : []
}

function wrongValue(text: string, controls: Control[], name: string, value: unknown): PropFault[] {
  const control = controls.find((one) => one.name === name)
  if (control) {
    if (settled(control, value) === value) return []
    const range = control.kind === 'switch' ? 'it is true or false' : rangeOf(control)
    return [{ message: `has no ${JSON.stringify(value)} for "${name}": ${range}`, value: name }]
  }
  // One that is only there while another one is on (the color of a cushion) may keep its value.
  if (firstTexts(text, 'param').some((one) => one.trim() === name)) return []
  const names = controls.map((one) => one.name)
  const [near] = closest(name, names, 1)
  const hint = near ? `did you mean "${near}"?` : names.length ? `there is ${names.join(', ')}` : 'it has none at all'
  return [{ message: `has no param "${name}"; ${hint}`, value: name }]
}
