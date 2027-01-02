/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  color: {
    type: 'string',
    format: 'color',
    default: '#b9b2a4',
  },
  grain: {
    type: 'number',
    minimum: 0.008,
    maximum: 0.06,
    default: 0.023,
    description: 'Typical width of a stone in metres',
  },
}

const text: string = `import type { Dice, OptionsOf } from 'formhouse/program'

export const meta = {
  about: 'Crushed stone with chips of different sizes packed in fine grit for a path or drive',
  roles: ['gravel'],
  tags: ['stone', 'garden'],
} as const

export const options = {
  color: { type: 'string', format: 'color', default: '#b9b2a4' },
  grain: {
    type: 'number',
    minimum: 0.008,
    maximum: 0.06,
    default: 0.023,
    description: 'Typical width of a stone in metres',
  },
} as const

export default function gravel(_where: unknown, dice: Dice, set: OptionsOf<typeof options>) {
  const paths = ['', '', '', '', '', '']
  // Chips cross both edges. Each copy belongs to the same layer as its stone.
  for (let i = 0; i < 361; i++) {
    const x = (i % 19) * 32 + dice.whole('x' + i, -10, 10)
    const y = Math.floor(i / 19) * 32 + dice.whole('y' + i, -10, 10)
    const w = dice.whole('width' + i, 11, 23)
    const h = dice.whole('height' + i, 9, 21)
    const a = dice.whole('corner' + i, 3, w)
    const b = dice.whole('slope' + i, 2, h)
    const tone = dice.whole('tone' + i, 0, 5)
    const cut = dice.whole('cut' + i, 3, w)
    const side = dice.pick('side' + i, [-1, 1])
    const chip = \`l\${a} \${-h * side} \${2 * w - a - cut} \${b * side} \${cut} \${h * side} -\${a} \${(h - b) * side} -\${2 * w - a - cut} \${-b * side}z\`
    for (const u of [x, x < 304 ? x + 608 : x - 608])
      for (const v of [y, y < 304 ? y + 608 : y - 608]) {
        if (u + w < -3 || v + h < -3 || u - w > 611 || v - h > 611) continue
        paths[tone] += \`M\${u - w} \${v}\${chip}\`
      }
  }
  const stones = paths
    .map(
      (path, i) =>
        \`<path fill="\${i < 3 ? 'black' : 'white'}" fill-opacity="\${[0.32, 0.21, 0.11, 0.15, 0.34, 0.55][i]}" d="\${path}"/>\`,
    )
    .join('')
  const noise = dice.whole('grit', 1, 9999)
  const draw = (color: string) => \`<svg viewBox="0 0 608 608">
    <filter id="grit" filterUnits="userSpaceOnUse" x="0" y="0" width="608" height="608" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency=".16" numOctaves="1" seed="\${noise}" stitchTiles="stitch"/>
    <feColorMatrix values="1 0 0 0 .36 1 0 0 0 .36 1 0 0 0 .36 0 0 0 0 1"/>
    <feBlend in2="SourceGraphic" mode="multiply"/></filter>
    <g filter="url(#grit)"><rect width="608" height="608" fill="\${color}"/>
    <g stroke="#383838" stroke-opacity=".25" stroke-width="2.5" stroke-linejoin="round">\${stones}</g></g></svg>\`
  return {
    svg: draw(set.color),
    size: [19 * set.grain, 19 * set.grain],
    roughness: 0.97,
    relief: { svg: draw('#666'), depth: set.grain * 0.42 },
  }
}
`

export default text
