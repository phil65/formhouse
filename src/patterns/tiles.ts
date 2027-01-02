/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  layout: {
    type: 'string',
    enum: ['grid', 'offset', 'hexagon'],
    default: 'grid',
  },
  color: {
    type: 'string',
    format: 'color',
    default: '#498586',
  },
  grout: {
    type: 'string',
    format: 'color',
    default: '#dedbd0',
  },
  width: {
    type: 'number',
    minimum: 0.05,
    maximum: 0.6,
    default: 0.15,
    description: 'Width including a joint in metres',
  },
  joint: {
    type: 'number',
    minimum: 0.001,
    maximum: 0.012,
    default: 0.003,
    description: 'Width of the grout in metres',
  },
  tone: {
    type: 'number',
    minimum: 0,
    maximum: 1,
    default: 0.35,
    description: 'Variation from one tile to another',
  },
}

const text: string = `import type { Dice, OptionsOf } from 'formhouse/program'

export const meta = {
  about: 'Glazed wall and floor tiles in straight or offset rows or a honeycomb, with recessed joints',
  roles: ['tiles'],
  tags: ['clay', 'contemporary'],
} as const

export const options = {
  layout: { type: 'string', enum: ['grid', 'offset', 'hexagon'], default: 'grid' },
  color: { type: 'string', format: 'color', default: '#498586' },
  grout: { type: 'string', format: 'color', default: '#dedbd0' },
  width: {
    type: 'number',
    minimum: 0.05,
    maximum: 0.6,
    default: 0.15,
    description: 'Width including a joint in metres',
  },
  joint: {
    type: 'number',
    minimum: 0.001,
    maximum: 0.012,
    default: 0.003,
    description: 'Width of the grout in metres',
  },
  tone: { type: 'number', minimum: 0, maximum: 1, default: 0.35, description: 'Variation from one tile to another' },
} as const

export default function tiles(_where: unknown, dice: Dice, set: OptionsOf<typeof options>) {
  const hex = set.layout === 'hexagon'
  const shift = set.layout !== 'grid'
  const step = hex ? 86.60254 : shift ? 50 : 100
  const joint = (100 * set.joint) / set.width
  const shape = hex
    ? 'M0 -57.735L50 -28.868V28.868L0 57.735 -50 28.868V-28.868Z'
    : \`M-50 -\${step / 2}h100v\${step}h-100Z\`
  const draw = (height: boolean) => {
    let tiles = ''
    for (let row = 0; row <= (hex ? 6 : 5); row++) {
      const offset = shift && row % 2 === 1
      for (let col = 0; col <= (offset ? 6 : 5); col++) {
        const key = \`\${row % 6}-\${col % 6}\`
        const shade = dice.between(key, -1, 1) * set.tone
        const x = 100 * col + (offset ? 0 : 50)
        const y = step * (row + (hex ? 0 : 0.5))
        const alpha = Math.round(Math.abs(shade) * (height ? 8 : 33)) / 100
        tiles += \`<g transform="translate(\${x} \${y})"><use href="#face"/><use href="#tint" fill="\${shade > 0 ? 'white' : 'black'}" opacity="\${alpha}"/><use href="#rim"/></g>\`
      }
    }
    const mortar = height ? '#282828' : set.grout
    return \`<svg viewBox="0 0 600 \${6 * step}"><defs>
      <path id="tint" d="\${shape}"/>
      <use id="face" href="#tint" fill="\${height ? '#eee' : set.color}"/>
      <g id="rim" fill="none" stroke-linejoin="round">
        <use href="#tint" stroke="\${height ? '#aaa' : '#fff'}" stroke-width="\${joint + 2.6}" opacity="\${height ? 1 : 0.16}"/>
        <use href="#tint" stroke="\${height ? '#666' : '#23221a'}" stroke-width="\${joint + 1.1}" opacity="\${height ? 1 : 0.22}"/>
        <use href="#tint" stroke="\${mortar}" stroke-width="\${joint}"/>
      </g></defs><rect width="100%" height="100%" fill="\${mortar}"/>\${tiles}</svg>\`
  }
  return {
    svg: draw(false),
    size: [set.width * 6, (set.width * 6 * step) / 100],
    roughness: 0.29,
    relief: { svg: draw(true), depth: 0.0025 },
  }
}
`

export default text
