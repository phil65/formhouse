import { PLINTH, type P2, type Part } from '../../house/schema.js'
import { chance, reach } from '../../scenery/dice.js'
import { roundMm } from '../project.js'
import type { Stretch } from './front.js'
import { shopIcons, type Solid } from './shop-icons.js'

const cream = '#fff5da'

export function iconOf(kind: string): Solid[] | undefined {
  return shopIcons.get(kind === 'musical_instrument' ? 'music' : kind)
}

function scaleOf(solids: Solid[], size: number, bare: boolean, round: boolean): number {
  if (bare) return size / 1000
  if (!round) return (size * 0.8) / 1000
  const radius = Math.max(...solids.flatMap(([outline]) => outline.map(([x, y]) => reach(x, y))))
  return (size * 0.43) / radius
}

/** One relief goes right through the board and shows on both faces. */
export function sign({ kind, height, length, seed }: Stretch, color: string): Part[] {
  const solids = kind && iconOf(kind)
  if (!solids) return []

  // Always use the left jamb so even neighbouring signs on short stretches stand well apart.
  const x = 0.2 - length / 2
  const size = Math.min(0.64, Math.max(0.32, height - 0.02 - (2.2 - PLINTH)))
  const middle = Math.min(height - 0.02 - size / 2, 2.58)
  const pharmacy = kind === 'pharmacy'
  const bare = pharmacy || (solids.length === 1 && solids[0]!.length === 1 && chance(seed, 'bare') < 0.4)
  const round = !bare && chance(seed, 'round') < 0.5
  const light = chance(seed, 'ivory') < 0.5
  const board = light ? cream : color
  const parts: Part[] = [
    { shape: 'box', size: [0.045, 0.56, 0.05], at: [x, -0.28, middle - 0.025], surface: '#292925' },
  ]
  if (round) {
    parts.push({
      shape: 'cylinder',
      size: [size, size, 0.08],
      at: [x - 0.04, -0.56, middle],
      rotate: [0, 90, 0],
      surface: board,
    })
  } else if (!bare) {
    parts.push({
      shape: 'box',
      size: [0.08, size, size],
      at: [x, -0.56, middle - size / 2],
      round: 0.03,
      surface: board,
    })
  }

  const scale = scaleOf(solids, size, bare, round)
  const corners = (ring: P2[]) => ring.map(([u, v]): P2 => [roundMm(u * scale), roundMm(v * scale)])
  for (const [outline, ...holes] of solids) {
    parts.push({
      shape: 'outline',
      outline: corners(outline),
      ...(holes.length && { holes: holes.map(corners) }),
      at: [x, -0.56, middle],
      rotate: 90,
      thick: bare ? 0.07 : 0.108,
      surface: pharmacy ? '#00c251' : bare || light ? color : cream,
      ...(pharmacy && { glow: true }),
    })
  }
  return parts
}
