/** Geometry helpers in agent programs (`arc`, `arcPoints`, `offset`), turning plain errors into sandbox `fail`s. */
import { arcOf, arcPointsOf, offsetOutline } from '../house/outline.js'
import type { P2, P3 } from '../house/schema.js'
import { fail } from './program.js'

function run<T>(work: () => T): T {
  try {
    return work()
  } catch (error) {
    if (error instanceof Error) throw fail(error.message)
    throw error
  }
}

export const arc = (given: unknown): { path: P3[]; bend: number; closed?: true } => run(() => arcOf(given))
export const arcPoints = (given: unknown): P2[] => run(() => arcPointsOf(given))
export const offset = (points: unknown, by: unknown): P2[] => run(() => offsetOutline(points, by))
