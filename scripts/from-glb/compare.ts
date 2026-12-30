/** How far a piece is from its model, in numbers. */
import type { Shape } from './mesh'
import { type Off, offsOf, overlap, Surface } from './near'

export interface Compared {
  /** Metres between what one sees of both, on average. */
  mean: number
  /** From the model to the piece, and back. */
  lacks: number
  extra: number
  /** Metres within which 95 of 100 places are. */
  within: number
  worst: number
  /** What the outlines from the front, the side and above have in common, from 0 to 1. */
  outlines: { front: number; side: number; top: number }
  /** Where they are farthest apart: what the piece lacks, and what the model hasn't. */
  missing: Off[]
  added: Off[]
}

const meanOf = (offs: readonly Off[]) => offs.reduce((sum, { far }) => sum + far, 0) / offs.length

export function compared(model: readonly Shape[], piece: readonly Shape[]): Compared {
  const [one, other] = [new Surface(model), new Surface(piece)]
  const [missing, added] = [offsOf(one, other), offsOf(other, one)]
  const all = [...missing, ...added].map(({ far }) => far).sort((a, b) => a - b)
  const [lacks, extra] = [meanOf(missing), meanOf(added)]
  const outline = (side: 'front' | 'side' | 'top') => overlap(model, piece, side)
  return {
    mean: (lacks + extra) / 2,
    lacks,
    extra,
    within: all[Math.floor(all.length * 0.95)]!,
    worst: all.at(-1)!,
    outlines: { front: outline('front'), side: outline('side'), top: outline('top') },
    missing: apart(missing),
    added: apart(added),
  }
}

/** The farthest ones, not two of one corner, and none below 3 mm. */
function apart(offs: readonly Off[]): Off[] {
  const found: Off[] = []
  for (const off of offs) {
    if (found.length === 6 || off.far < 0.003) break
    if (found.every(({ at }) => Math.hypot(...at.map((v, k) => v - off.at[k]!)) > 0.1)) found.push(off)
  }
  return found
}
