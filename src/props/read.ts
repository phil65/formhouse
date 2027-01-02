import { type GeneratorOptions, NO_FUNCTION, type RunOptions } from 'madmanscript'
import type { PropFault } from '../house/props.js'
import { type Meta, metaIn } from '../meta.js'
import { codeError, firstOf, readProgram } from '../sandbox/load.js'
import { markPieceOptions } from './controls.js'

/** Milliseconds for one run. */
export const ONE = 3000

/** It got less than a run may take, and wasn't done by then. */
export class NoTime extends Error {}

/** What the file of a piece, a room or a suite says about itself. */
export interface About {
  meta?: Meta
  /** Warnings for whoever writes it: it works all the same. */
  aside: PropFault[]
}

export const error = (message: string, line?: number): PropFault => ({
  severity: 'error',
  message,
  ...(line !== undefined && { line }),
})

export function faultOf(problem: unknown, limits: RunOptions, missing: string): PropFault {
  const failure = codeError(problem, limits)
  const { kind, line, message } = failure
  if (kind === 'endless' && (limits.timeout ?? ONE) < ONE) throw new NoTime()
  if (kind === 'endless') return { ...error(`comes to no end: a run may take ${ONE / 1000} s`), endless: true }
  if (message === NO_FUNCTION) return error(`can't run: ${missing}`)
  return error(`${kind === 'read' ? "can't run" : 'stopped'}: ${firstOf(failure)}`, line)
}

export async function readProp(
  text: string,
  level: 'pattern' | 'piece' | 'room' | 'suite',
  settings: Omit<GeneratorOptions, 'timeout' | 'trusted'>,
  limits: RunOptions,
  missing: string,
) {
  try {
    const { generator, found, readOptions } = await readProgram(text, { ...settings, timeout: ONE }, limits)
    if (level === 'piece') markPieceOptions(found.options)
    const { options, wrong } = readOptions(level === 'piece')
    if (wrong.length) return wrong.map(({ message, line }) => error(`can't run: ${message}`, line))
    const about = metaIn(found.meta, level)
    const aside = about.wrong.map(({ message, field }): PropFault => {
      const line = generator.lineOf('meta', field)
      return { severity: 'warning', message, ...(line !== undefined && { line }) }
    })
    return { generator, options, ...(about.meta && { meta: about.meta }), aside }
  } catch (problem) {
    return [faultOf(problem, limits, missing)]
  }
}
