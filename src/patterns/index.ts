/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The patterns that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD_PATTERN: Record<string, Standard> = {}

export const isStandardPattern = (kind: string): boolean => Object.hasOwn(STANDARD_PATTERN, kind)
