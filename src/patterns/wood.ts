/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  kind: {
    type: 'string',
    enum: ['oak', 'walnut', 'pine', 'birch', 'beech', 'cherry', 'mahogany', 'teak', 'ebony', 'weathered'],
    default: 'oak',
  },
  knots: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0,
    description: 'Extra knots. Pine already has two.',
  },
  scale: {
    type: 'number',
    minimum: 0.5,
    maximum: 3,
    default: 1,
  },
}

const text: string = `import type { Dice, OptionsOf } from 'formhouse/program'

export const meta = {
  about: 'Long grain and fine pores, from pale birch and knotty pine to dark walnut and ebony',
  roles: ['wood'],
  tags: ['wood', 'plain'],
} as const

export const options = {
  kind: {
    type: 'string',
    enum: ['oak', 'walnut', 'pine', 'birch', 'beech', 'cherry', 'mahogany', 'teak', 'ebony', 'weathered'],
    default: 'oak',
  },
  knots: { type: 'number', minimum: 0, maximum: 1, default: 0, description: 'Extra knots. Pine already has two.' },
  scale: { type: 'number', minimum: 0.5, maximum: 3, default: 1 },
} as const

// Early and late wood, pairs of rings, strength of the pores, waves along the grain, depth in millimetres.
const timber = {
  oak: ['#d3ab77', '#8f6537', 5, 0.4, 2, 0.4],
  walnut: ['#956643', '#392116', 4, 0.48, 3, 0.36],
  pine: ['#f2d69a', '#b57737', 7, 0.19, 2, 0.37],
  birch: ['#f4e3bf', '#c3a071', 2, 0.29, 4, 0.23],
  beech: ['#e7bd94', '#b0724a', 3, 0.54, 5, 0.32],
  cherry: ['#ce8651', '#813821', 3, 0.24, 3, 0.25],
  mahogany: ['#a95539', '#4c1c18', 4, 0.55, 2, 0.38],
  teak: ['#bf8248', '#563018', 3, 0.64, 2, 0.6],
  ebony: ['#453932', '#110f0d', 5, 0.45, 3, 0.23],
  weathered: ['#b8b2a1', '#564f43', 6, 0.94, 2, 1.8],
} as const

export default function wood(_where: unknown, dice: Dice, set: OptionsOf<typeof options>) {
  const [light, dark, rings, pores, waves, depth] = timber[set.kind]
  const steps = Array.from({ length: 2 * rings + 1 }, (_, i) => (i % 2 ? 0.84 : 0.06)).join(' ')
  const count = Math.round(set.knots * 5) + (set.kind === 'pine' ? 2 : 0)
  const knots = Array.from({ length: count }, (_, i) => {
    const x = dice.whole('along' + i, 90, 934)
    const y = 45 + Math.round(((i + dice.between('across' + i, 0.15, 0.85)) * 294) / count)
    const scale = dice.between('width' + i, 0.45, 1)
    return \`<use href="#k" transform="translate(\${x} \${y}) scale(\${scale}) rotate(\${dice.whole('slant' + i, -9, 9)})"/>\`
  }).join('')
  const layer = (name: string, frequency: string, contrast: number, offset: number, opacity: number, table = '') =>
    \`<filter id="\${name}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="\${frequency}" numOctaves="2" seed="\${dice.whole(set.kind + name, 1, 9999)}" stitchTiles="stitch"/>
    <feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 \${contrast} 0 0 0 \${offset}"/>
    <feComponentTransfer result="grain">\${table}</feComponentTransfer>
    <feComposite in="SourceGraphic" in2="grain" operator="in"/></filter>
    <rect width="1024" height="384" filter="url(#\${name})" opacity="\${opacity}"/>\`
  const grain =
    layer(
      'rings',
      \`\${(waves - 1) / 1024} .0182291667\`,
      2.1,
      -0.55,
      0.53,
      \`<feFuncA type="table" tableValues="\${steps}"/>\`,
    ) + layer('pores', { beech: '.037 .25', oak: '.015625 .55' }[set.kind as string] ?? '.0078125 .32', 3, -1.23, pores)
  const draw = (
    base: string,
    ink: string,
  ) => \`<svg viewBox="0 0 1024 384"><rect width="1024" height="384" fill="\${base}"/>
    <g fill="\${ink}">\${grain}\${
      count
        ? \`<defs><g id="k">
      <path d="M-26 1Q-9 -17 13 -10T24 3Q9 15 -13 9Z" opacity=".8"/>
      <path fill="none" stroke="\${ink}" stroke-width="2" opacity=".66" d="M-82 6C-42 6 -29 -16 -4 -15S27 -6 68 -5M-61 8C-13 9 -14 24 31 8L78 3M-48 4Q-4 -21 36 -6M-27 4Q5 21 29 2"/>
      <path d="M-14 3Q-6 -7 8 -6T16 2Q6 10 -14 3"/></g></defs>\${knots}\`
        : ''
    }</g></svg>\`
  return {
    svg: draw(light, dark),
    grain: true,
    size: [1.6 * set.scale, 0.6 * set.scale],
    roughness: set.kind === 'weathered' ? 0.9 : 0.51,
    relief: { svg: draw('#fff', '#000'), depth: depth / 1000 },
  }
}
`

export default text
