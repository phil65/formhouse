/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  width: {
    type: 'number',
    minimum: 0.8,
    maximum: 10,
    multipleOf: 0.01,
    default: 2.4,
    description: 'Overall width of the main run',
  },
  left: {
    type: 'number',
    minimum: 0,
    maximum: 7,
    multipleOf: 0.01,
    default: 0,
    description: 'Return towards the back at the left end',
  },
  right: {
    type: 'number',
    minimum: 0,
    maximum: 7,
    multipleOf: 0.01,
    default: 0,
    description: 'Return towards the back at the right end',
  },
  rise: {
    type: 'number',
    minimum: 0,
    maximum: 4.5,
    multipleOf: 0.01,
    default: 0,
    description: 'Height climbed from left to right along stairs',
  },
  style: {
    type: 'string',
    means: 'material',
    enum: ['bars', 'glass', 'wood', 'turned', 'stone', 'stars'],
    default: 'bars',
    description: 'Vertical bars, glass panels, wooden slats, turned balusters, stone balustrade or stars',
  },
  wood: {
    type: 'string',
    format: 'color',
    default: '#b38a5e',
    description: 'Handrail and posts',
  },
  metal: {
    type: 'string',
    format: 'color',
    default: '#3b3d40',
    description: 'Bars, fittings, finials and stars',
  },
  infill: {
    type: 'string',
    anyOf: [
      {
        enum: ['auto'],
      },
      {
        format: 'color',
      },
    ],
    default: 'auto',
    description: 'Balusters, stone, glass tint or glowing finials; auto follows the style',
  },
}

const text: string = `import type { Dice, OptionsOf, P2, P3, Part, Where } from 'formhouse/piece'

export const meta = {
  about: 'A railing for galleries, stairwells, terraces, balconies and stairs, straight, around corners or sloping',
  roles: ['railing'],
  tags: ['wood', 'metal', 'stone', 'glass'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.8, maximum: 10, multipleOf: 0.01, default: 2.4, description: 'Overall width of the main run' },
  left: { type: 'number', minimum: 0, maximum: 7, multipleOf: 0.01, default: 0, description: 'Return towards the back at the left end' },
  right: { type: 'number', minimum: 0, maximum: 7, multipleOf: 0.01, default: 0, description: 'Return towards the back at the right end' },
  rise: { type: 'number', minimum: 0, maximum: 4.5, multipleOf: 0.01, default: 0, description: 'Height climbed from left to right along stairs' },
  style: {
    type: 'string', means: 'material', enum: ['bars', 'glass', 'wood', 'turned', 'stone', 'stars'], default: 'bars',
    description: 'Vertical bars, glass panels, wooden slats, turned balusters, stone balustrade or stars',
  },
  wood: { type: 'string', format: 'color', default: '#b38a5e', description: 'Handrail and posts' },
  metal: { type: 'string', format: 'color', default: '#3b3d40', description: 'Bars, fittings, finials and stars' },
  infill: {
    type: 'string', anyOf: [{ enum: ['auto'] }, { format: 'color' }], default: 'auto',
    description: 'Balusters, stone, glass tint or glowing finials; auto follows the style',
  },
} as const

type Seg = {
  name: string
  from: P3
  axis: 'x' | 'y'
  len: number
  dz: number
  startPost: boolean
  endPost: boolean
}

const TURNED_BALUSTER: P2[] = [
  [0.86, 0], [0.86, 0.08], [0.46, 0.13], [0.82, 0.28], [0.92, 0.38],
  [0.5, 0.62], [0.42, 0.78], [0.68, 0.84], [0.48, 0.89], [0.86, 0.93], [0.86, 1],
]
const STONE_BALUSTER: P2[] = [
  [0.96, 0], [0.96, 0.09], [0.5, 0.15], [0.88, 0.3], [0.98, 0.4],
  [0.52, 0.64], [0.42, 0.78], [0.7, 0.85], [0.54, 0.9], [0.96, 0.93], [0.96, 1],
]
const STAR_POST: P2[] = [
  [0.92, 0], [1, 0.06], [0.52, 0.12], [0.82, 0.45], [0.48, 0.62], [0.92, 0.9], [0.92, 1],
]
const RAIL_PROFILE: P2[] = [
  [0.06, 0], [0.94, 0], [1, 0.35], [1, 0.78], [0.86, 1], [0.14, 1], [0, 0.78], [0, 0.35],
]
const COPING_PROFILE: P2[] = [
  [0.04, 0], [0.96, 0], [1, 0.62], [0.92, 1], [0.08, 1], [0, 0.62],
]

function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = (shift: number) => Math.max(0, Math.min(255, Math.round(((n >> shift) & 255) * factor)))
  return '#' + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')
}

function starOutline(radius: number): P2[] {
  const inner = radius * 0.41
  return Array.from({ length: 10 }, (_, i): P2 => {
    const a = (i * Math.PI) / 5
    const r = i % 2 ? inner : radius
    return [r * Math.sin(a), r * Math.cos(a)]
  })
}

function pointOn(seg: Seg, dist: number, zOff = 0): P3 {
  const z = seg.from[2] + (seg.len > 0 ? (dist / seg.len) * seg.dz : 0) + zOff
  return seg.axis === 'x' ? [seg.from[0] + dist, seg.from[1], z] : [seg.from[0], seg.from[1] + dist, z]
}

function stepOn(seg: Seg, dist: number): P3 {
  const dz = seg.len > 0 ? (dist / seg.len) * seg.dz : 0
  return seg.axis === 'x' ? [dist, 0, dz] : [0, dist, dz]
}

function combineRepeat(a?: { count: number; step: P3 }, b?: { count: number; step: P3 }): Part['repeat'] {
  const list = [a, b].filter((r): r is { count: number; step: P3 } => Boolean(r && r.count > 1))
  return list.length === 0 ? undefined : list.length === 1 ? list[0] : list
}

export default function railing(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { width, left, right, rise, style, infill } = set
  const wood = \`wood:\${set.wood}\`
  const metal = \`metal:\${set.metal}\`

  const spec = {
    bars: { endHalf: 0.036, postW: 0.042, maxBay: 2, maxPitch: 0.115 },
    glass: { endHalf: 0.038, postW: 0.044, maxBay: 1.4, maxPitch: 0.115 },
    wood: { endHalf: 0.05, postW: 0.086, maxBay: 2, maxPitch: 0.124 },
    turned: { endHalf: 0.065, postW: 0.11, maxBay: 2.2, maxPitch: 0.13 },
    stone: { endHalf: 0.17, postW: 0.28, maxBay: 2.8, maxPitch: 0.144 },
    stars: { endHalf: 0.06, postW: 0.09, maxBay: 2.6, maxPitch: 0.115 },
  }[style]

  const { endHalf, postW, maxBay, maxPitch } = spec
  const hx = Math.max(0.05, width / 2 - endHalf)
  const spanY = Math.max(left, right)
  const y0 = spanY > 0 ? -spanY / 2 + endHalf : 0
  const leftLen = left > 0 ? Math.max(0, left - 2 * endHalf) : 0
  const rightLen = right > 0 ? Math.max(0, right - 2 * endHalf) : 0

  const segments: Seg[] = [{ name: 'main', from: [-hx, y0, 0], axis: 'x', len: 2 * hx, dz: rise, startPost: true, endPost: true }]
  if (leftLen > 0.01) segments.push({ name: 'left', from: [-hx, y0, 0], axis: 'y', len: leftLen, dz: 0, startPost: false, endPost: true })
  if (rightLen > 0.01) segments.push({ name: 'right', from: [hx, y0, rise], axis: 'y', len: rightLen, dz: 0, startPost: false, endPost: true })

  const corners: P3[] = []
  if (leftLen > 0.01) corners.push([-hx, y0 + leftLen, 0])
  corners.push([-hx, y0, 0], [hx, y0, rise])
  if (rightLen > 0.01) corners.push([hx, y0 + rightLen, rise])
  const railAt = (zOff: number): P3[] => corners.map(([x, y, z]): P3 => [x, y, z + zOff])

  const hasHexInfill = infill !== 'auto' && infill.startsWith('#')
  const stoneMain = infill === 'auto' ? 'concrete:#d9d0bb' : \`concrete:\${infill}\`
  const stoneCap = infill === 'auto' ? 'concrete:#c7bca5' : hasHexInfill ? \`concrete:\${shade(baseColor(infill, '#d9d0bb'), 0.91)}\` : \`concrete:\${infill}\`
  const stonePlinth = infill === 'auto' ? 'stone:#b7ac95' : hasHexInfill ? \`stone:\${shade(baseColor(infill, '#d9d0bb'), 0.85)}\` : \`stone:\${infill}\`
  const balusterWood = infill === 'auto' ? wood : \`wood:\${infill}\`
  const barMetal = infill === 'auto' ? metal : \`metal:\${infill}\`
  const glassSurface = infill === 'auto' ? 'glass' : \`glass:\${infill}\`
  const orbColor = infill === 'auto' ? '#ffd98a' : infill

  const railParts = () => {
    if (style === 'bars') {
      return [
        part('handrail', { shape: 'tube', path: railAt(0.96), thick: [0.056, 0.036], profile: RAIL_PROFILE, bend: 0, surface: wood }),
        part('upper rail', { shape: 'tube', path: railAt(0.91), thick: [0.028, 0.02], bend: 0, surface: metal }),
        part('lower rail', { shape: 'tube', path: railAt(0.08), thick: [0.028, 0.02], bend: 0, surface: metal }),
      ]
    }
    if (style === 'glass') {
      return [
        part('handrail', { shape: 'tube', path: railAt(0.98), thick: [0.056, 0.036], profile: RAIL_PROFILE, bend: 0, surface: wood }),
        part('channel', { shape: 'tube', path: railAt(0.075), thick: [0.032, 0.024], bend: 0, surface: metal }),
      ]
    }
    if (style === 'wood') {
      return [
        part('handrail', { shape: 'tube', path: railAt(0.915), thick: [0.076, 0.048], profile: RAIL_PROFILE, bend: 0, surface: wood }),
        part('shoe rail', { shape: 'tube', path: railAt(0.015), thick: [0.06, 0.03], bend: 0, surface: wood }),
      ]
    }
    if (style === 'turned') {
      return [
        part('handrail', { shape: 'tube', path: railAt(0.91), thick: [0.096, 0.062], profile: RAIL_PROFILE, bend: 0, surface: wood }),
        part('shoe rail', { shape: 'tube', path: railAt(0.018), thick: [0.09, 0.036], bend: 0, surface: wood }),
      ]
    }
    if (style === 'stone') {
      const curb = (seg: Seg) => {
        const outline: P2[] = [[0, 0], [seg.len, seg.dz], [seg.len, seg.dz + 0.18], [0, 0.18]]
        return part(\`\${seg.name} curb\`, {
          shape: 'outline', outline, thick: 0.24, at: seg.from,
          ...(seg.axis === 'y' && { rotate: 90 }), surface: stonePlinth,
        })
      }
      return [
        rise > 0
          ? segments.map(curb)
          : part('plinth', { shape: 'tube', path: railAt(0.09), thick: [0.24, 0.18], bend: 0, surface: stonePlinth }),
        part('lower coping', { shape: 'tube', path: railAt(0.21), thick: [0.28, 0.06], profile: COPING_PROFILE, bend: 0, surface: stoneCap }),
        part('coping', { shape: 'tube', path: railAt(0.87), thick: [0.26, 0.095], profile: COPING_PROFILE, bend: 0, surface: stoneCap }),
      ]
    }
    return [
      part('handrail', { shape: 'tube', path: railAt(0.97), thick: 0.058, bend: 0, surface: wood }),
      part('upper rail', { shape: 'tube', path: railAt(0.84), thick: 0.024, bend: 0, surface: metal }),
      part('lower rail', { shape: 'tube', path: railAt(0.1), thick: 0.024, bend: 0, surface: metal }),
    ]
  }

  const postsOf = (seg: Seg, bays: number) => {
    const i0 = seg.startPost ? 0 : 1
    const i1 = seg.endPost ? bays : bays - 1
    const count = i1 - i0 + 1
    if (count <= 0) return false
    const bayLen = seg.len / bays
    const at = pointOn(seg, i0 * bayLen)
    const repeat = count > 1 ? { count, step: stepOn(seg, bayLen) } : undefined

    if (style === 'bars' || style === 'glass') {
      const h = style === 'glass' ? 0.96 : 0.945
      const plate = style === 'glass' ? 0.076 : 0.072
      return [
        part(\`\${seg.name} plate\`, { shape: 'box', size: [plate, plate, 0.012], at, bevel: 0.002, repeat, surface: metal }),
        part(\`\${seg.name} post\`, { shape: 'box', size: [postW, postW, h], at, bevel: 0.003, repeat, surface: metal }),
      ]
    }
    if (style === 'wood') {
      return [
        part(\`\${seg.name} post\`, { shape: 'box', size: [postW, postW, 0.98], at, round: 0.008, repeat, surface: wood }),
        part(\`\${seg.name} cap\`, { shape: 'box', size: [0.1, 0.1, 0.026], at: [at[0], at[1], at[2] + 0.98], bevel: 0.006, repeat, surface: wood }),
      ]
    }
    if (style === 'turned') {
      return [
        part(\`\${seg.name} base\`, { shape: 'box', size: [0.13, 0.13, 0.07], at, bevel: 0.006, repeat, surface: wood }),
        part(\`\${seg.name} post\`, { shape: 'box', size: [postW, postW, 0.99], at, bevel: 0.006, repeat, surface: wood }),
        part(\`\${seg.name} cap\`, { shape: 'box', size: [0.13, 0.13, 0.036], at: [at[0], at[1], at[2] + 0.99], bevel: 0.006, repeat, surface: wood }),
        part(\`\${seg.name} collar\`, { shape: 'cylinder', size: [0.052, 0.052, 0.024], at: [at[0], at[1], at[2] + 1.024], repeat, surface: metal }),
        part(\`\${seg.name} finial\`, { shape: 'sphere', size: [0.115, 0.115, 0.115], at: [at[0], at[1], at[2] + 1.04], repeat, surface: metal }),
      ]
    }
    if (style === 'stone') {
      return [
        part(\`\${seg.name} plinth\`, { shape: 'box', size: [0.32, 0.32, 0.22], at, bevel: 0.01, repeat, surface: stonePlinth }),
        part(\`\${seg.name} pier\`, { shape: 'box', size: [postW, postW, 0.75], at: [at[0], at[1], at[2] + 0.22], bevel: 0.008, repeat, surface: stoneMain }),
        part(\`\${seg.name} cap\`, { shape: 'box', size: [0.34, 0.34, 0.068], at: [at[0], at[1], at[2] + 0.97], bevel: 0.012, repeat, surface: stoneCap }),
        part(\`\${seg.name} crown\`, { shape: 'box', size: [0.22, 0.22, 0.032], at: [at[0], at[1], at[2] + 1.038], bevel: 0.008, repeat, surface: stoneMain }),
      ]
    }
    return [
      part(\`\${seg.name} post\`, { shape: 'turned', size: [postW, postW, 1.01], profile: STAR_POST, at, repeat, surface: wood }),
      part(\`\${seg.name} ring\`, { shape: 'ring', size: [0.088, 0.088, 0.016], at: [at[0], at[1], at[2] + 1], repeat, surface: metal }),
      part(\`\${seg.name} orb\`, { shape: 'sphere', size: [0.12, 0.12, 0.12], at: [at[0], at[1], at[2] + 1.01], repeat, surface: orbColor, glow: true }),
    ]
  }

  const infillOf = (seg: Seg, bays: number) => {
    const bayLen = seg.len / bays
    const clear = bayLen - postW
    if (clear < 0.04) return false
    const bayRep = bays > 1 ? { count: bays, step: stepOn(seg, bayLen) } : undefined

    if (style === 'glass') {
      const margin = 0.014
      const gLen = clear - 2 * margin
      if (gLen < 0.04) return false
      const gStart = postW / 2 + margin
      const slope = seg.len > 0 ? seg.dz / seg.len : 0
      const z1 = gLen * slope
      const outline: P2[] = [[0, 0.085], [gLen, z1 + 0.085], [gLen, z1 + 0.925], [0, 0.925]]
      const clampLen = 0.044
      const clampStart = postW / 2 - 0.004 + clampLen / 2
      const clampSpan = clear - clampLen + 0.008
      const clampPair = clampSpan > 0.08 ? { count: 2, step: stepOn(seg, clampSpan) } : undefined
      return [
        part(\`\${seg.name} glass\`, {
          shape: 'outline', outline, thick: 0.012, at: pointOn(seg, gStart),
          ...(seg.axis === 'y' && { rotate: 90 }), repeat: bayRep, surface: glassSurface,
        }),
        part(\`\${seg.name} clamp low\`, {
          shape: 'box', size: seg.axis === 'x' ? [clampLen, 0.028, 0.04] : [0.028, clampLen, 0.04],
          at: pointOn(seg, clampStart, 0.16), bevel: 0.003, repeat: combineRepeat(clampPair, bayRep), surface: metal,
        }),
        part(\`\${seg.name} clamp high\`, {
          shape: 'box', size: seg.axis === 'x' ? [clampLen, 0.028, 0.04] : [0.028, clampLen, 0.04],
          at: pointOn(seg, clampStart, 0.84), bevel: 0.003, repeat: combineRepeat(clampPair, bayRep), surface: metal,
        }),
      ]
    }

    if (style === 'stars') {
      const neck = 0.044
      const span = bayLen - neck
      const nStars = Math.max(1, Math.ceil(span / (2 * maxPitch)))
      const pitch = span / (2 * nStars)
      const starR = Math.min(0.09, Math.max(0.042, pitch * 0.84))
      const starRep = combineRepeat({ count: nStars, step: stepOn(seg, 2 * pitch) }, bayRep)
      const barCount = nStars - 1
      const barRep = barCount > 0 ? combineRepeat({ count: barCount, step: stepOn(seg, 2 * pitch) }, bayRep) : undefined
      return [
        part(\`\${seg.name} star\`, {
          shape: 'outline', outline: starOutline(starR), thick: 0.018, bevel: 0.003,
          at: pointOn(seg, neck / 2 + pitch, 0.47), ...(seg.axis === 'y' && { rotate: 90 }),
          repeat: starRep, surface: metal,
        }),
        part(\`\${seg.name} stem\`, {
          shape: 'cylinder', size: [0.014, 0.014, 0.74], at: pointOn(seg, neck / 2 + pitch, 0.1),
          repeat: starRep, surface: metal,
        }),
        barCount > 0 && part(\`\${seg.name} bar\`, {
          shape: 'cylinder', size: [0.02, 0.02, 0.94], at: pointOn(seg, neck / 2 + 2 * pitch, 0),
          repeat: barRep, surface: metal,
        }),
      ]
    }

    const nGaps = Math.max(2, Math.ceil(clear / maxPitch))
    const perBay = nGaps - 1
    const pitch = clear / nGaps
    const rep = combineRepeat({ count: perBay, step: stepOn(seg, pitch) }, bayRep)
    const first = pointOn(seg, postW / 2 + pitch)
    const slope = seg.len > 0 ? seg.dz / seg.len : 0
    const embed = (half: number) => (slope > 0 ? Math.min(0.022, half * slope) : 0)

    if (style === 'bars') {
      const e = embed(0.009)
      return part(\`\${seg.name} bar\`, {
        shape: 'cylinder', size: [0.018, 0.018, 0.83 + 2 * e], at: [first[0], first[1], first[2] + 0.08 - e],
        repeat: rep, surface: barMetal,
      })
    }
    if (style === 'wood') {
      const e = embed(0.017)
      return part(\`\${seg.name} bar\`, {
        shape: 'box', size: [0.034, 0.034, 0.87 + 2 * e], at: [first[0], first[1], first[2] + 0.03 - e],
        round: 0.003, repeat: rep, surface: balusterWood,
      })
    }
    if (style === 'turned') {
      const e = embed(0.028)
      return part(\`\${seg.name} baluster\`, {
        shape: 'turned', size: [0.056, 0.056, 0.85 + 2 * e], profile: TURNED_BALUSTER,
        at: [first[0], first[1], first[2] + 0.035 - e], repeat: rep, surface: balusterWood,
      })
    }
    const e = embed(0.062)
    return part(\`\${seg.name} baluster\`, {
      shape: 'turned', size: [0.124, 0.124, 0.59 + 2 * e], profile: STONE_BALUSTER,
      at: [first[0], first[1], first[2] + 0.24 - e], repeat: rep, surface: stoneMain,
    })
  }

  return {
    name: 'Railing',
    parts: [
      railParts(),
      segments.map((seg) => {
        const bays = Math.max(1, Math.ceil(seg.len / maxBay))
        return [postsOf(seg, bays), infillOf(seg, bays)]
      }),
    ],
  }
}
`

export default text
