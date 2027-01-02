/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  upright: {
    type: 'boolean',
    default: false,
    description: 'Stand the books side by side with their spines facing out',
  },
  count: {
    type: 'integer',
    minimum: 1,
    maximum: 6,
    default: 3,
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#cf8a3c',
    description: 'Of the one on top, or all when covers is accent',
  },
  covers: {
    type: 'string',
    enum: ['mixed', 'accent'],
    default: 'mixed',
    description: 'Mixed book colours or shades around accent',
  },
}

const text: string = `import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'A few books in a stack or standing side by side',
  roles: ['books'],
  tags: [],
} as const

export const options = {
  upright: { type: 'boolean', default: false, description: 'Stand the books side by side with their spines facing out' },
  count: { type: 'integer', minimum: 1, maximum: 6, default: 3 },
  accent: { type: 'string', format: 'color', default: '#cf8a3c', description: 'Of the one on top, or all when covers is accent' },
  covers: { type: 'string', enum: ['mixed', 'accent'], default: 'mixed', description: 'Mixed book colours or shades around accent' },
} as const

const COVERS = ['#33424f', '#8c4a3c', '#7f8c77', '#ddd2ba', '#5b4a57']

function shadesOf(hex: string): string[] {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  const h = !d ? 0 : max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60
  const hsl = (dh: number, ds: number, dl: number) => {
    const H = (((h + dh) % 360) + 360) % 360
    const S = Math.max(0, Math.min(1, s < 0.08 ? s + ds * 0.08 : s * ds))
    const L = Math.max(0.16, Math.min(0.84, l + dl))
    const c = (1 - Math.abs(2 * L - 1)) * S
    const x = c * (1 - Math.abs(((H / 60) % 2) - 1))
    const m = L - c / 2
    const [R, G, B] =
      H < 60 ? [c, x, 0] : H < 120 ? [x, c, 0] : H < 180 ? [0, c, x] : H < 240 ? [0, x, c] : H < 300 ? [x, 0, c] : [c, 0, x]
    return '#' + [R, G, B].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('')
  }
  return [hsl(-12, 0.9, -0.2), hsl(-6, 1.05, -0.08), hsl(8, 0.85, -0.04), hsl(-8, 0.72, 0.12), hsl(5, 1.05, 0.18)]
}

export default function books(_: Where, dice: Dice, { count, accent, upright, covers }: OptionsOf<typeof options>) {
  const palette = covers === 'accent' ? shadesOf(baseColor(accent, '#cf8a3c')) : COVERS
  let z = 0
  return {
    name: 'Books',
    parts: Array.from({ length: count }, (_, i) => {
      const [wide, high] = [dice.between(\`wide \${i}\`, 0.15, 0.2), dice.between(\`high \${i}\`, 0.018, 0.034)]
      const turn = dice.between(\`turn \${i}\`, -14, 14)
      const cover = i === count - 1 ? accent : dice.pick(\`cover \${i}\`, palette)
      if (upright) {
        const x = (i + 0.5 - count / 2) * 0.035
        const height = wide + 0.05
        return [
          part(\`cover \${i + 1}\`, {
            shape: 'box', size: [0.034, 0.172, height], at: [x, 0, 0], round: 0.002, surface: cover, material: 'paper',
          }),
          part(\`pages \${i + 1}\`, {
            shape: 'box', size: [0.028, 0.166, height], at: [x, 0.004, 0.001], surface: '#efe8d6', material: 'paper',
          }),
          part(\`band \${i + 1}\`, {
            shape: 'box', size: [0.03, 0.002, 0.007], at: [x, -0.086, height - 0.04], surface: '#e8d2a4', material: 'paper',
          }),
        ]
      }
      z += high
      return [
        part(\`pages \${i + 1}\`, { shape: 'box', size: [wide - 0.01, 0.235, high - 0.002], at: [0, 0, z - high + 0.001], rotate: turn, surface: '#efe8d6', material: 'paper' }),
        part(\`below \${i + 1}\`, { shape: 'box', size: [wide, 0.245, 0.003], at: [0, 0, z - high], rotate: turn, surface: cover, material: 'paper' }),
        part(\`cover \${i + 1}\`, { shape: 'box', size: [wide, 0.245, 0.003], at: [0, 0, z - 0.003], rotate: turn, surface: cover, material: 'paper' }),
      ]
    }),
  }
}
`

export default text
