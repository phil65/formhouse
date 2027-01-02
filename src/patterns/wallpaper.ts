/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  motif: {
    type: 'string',
    enum: ['vine', 'fan', 'stripe'],
    default: 'vine',
  },
  paper: {
    type: 'string',
    format: 'color',
    default: '#f1e4ce',
  },
  ink: {
    type: 'string',
    format: 'color',
    default: '#37655d',
  },
  accent: {
    type: 'string',
    format: 'color',
    default: '#ba553b',
  },
  width: {
    type: 'number',
    minimum: 0.1,
    maximum: 1.2,
    default: 0.48,
  },
}

const text: string = `import type { Dice, OptionsOf } from 'formhouse/program'

export const meta = {
  about: 'Printed wallpaper with flowering vines, scalloped fans or striped sprigs in three colors',
  roles: ['wallpaper'],
  tags: ['paper', 'art-deco', 'cosy'],
} as const

export const options = {
  motif: { type: 'string', enum: ['vine', 'fan', 'stripe'], default: 'vine' },
  paper: { type: 'string', format: 'color', default: '#f1e4ce' },
  ink: { type: 'string', format: 'color', default: '#37655d' },
  accent: { type: 'string', format: 'color', default: '#ba553b' },
  width: { type: 'number', minimum: 0.1, maximum: 1.2, default: 0.48 },
} as const

export default function wallpaper(_where: unknown, dice: Dice, set: OptionsOf<typeof options>) {
  const { motif, ink, paper, accent } = set
  const leaf = \`<g id="leaf"><path d="M0 0Q-5 -19 32 -21Q28 -2 0 0"/><path d="M1 -1L25 -17Q11 -5 1 -1" fill="\${paper}"/></g>\`
  const petals = Array.from(
    { length: 7 },
    (_, i) => \`<path transform="rotate(\${(i * 360) / 7})" d="M0 0Q-12 -17 0 -19Q12 -17 0 0"/>\`,
  ).join('')
  const flower = \`<g id="flower" fill="\${accent}">\${petals}<circle r="6" fill="\${paper}"/><circle r="3" fill="\${ink}"/></g>\`
  function vine(i: number) {
    const slant = dice.whole('slant' + i, -16, 16)
    return \`<path d="M0 0C0 40 56 60 14 112S0 172 0 200M25 67Q-24 34 -42 66M18 106Q27 133 65 116M-3 136Q-26 126 -48 149" fill="none" stroke="\${ink}" stroke-width="2.5"/>
      <use href="#leaf" transform="translate(7 31) rotate(\${slant})"/>
      <use href="#leaf" transform="translate(24 63) rotate(-17) scale(1.5)"/>
      <use href="#leaf" transform="translate(25 79) scale(-1 1) rotate(-9)"/>
      <use href="#leaf" transform="translate(-16 49) scale(-1 1) rotate(17)"/>
      <use href="#leaf" transform="translate(6 122) rotate(48) scale(-1 1)"/>
      <use href="#leaf" transform="translate(40 122) rotate(-35)"/>
      <use href="#leaf" transform="translate(-9 156) rotate(36) scale(1.4)"/>
      <use href="#leaf" transform="translate(-6 171) scale(-1 1) rotate(\${slant - 18})"/>
      <use href="#flower" transform="translate(-41 68) rotate(\${slant}) scale(1.2)"/>
      <use href="#flower" transform="translate(65 116) scale(.8)"/>
      <use href="#flower" transform="translate(-49 150) scale(.61)"/>\`
  }
  const sprig = \`<path d="M-65 0v200M65 0v200" stroke="\${ink}" stroke-width="12"/><path d="M-51 0v200M51 0v200M0 85v52" stroke="\${accent}" stroke-width="3"/>
    <use href="#leaf" transform="translate(0 127)"/><use href="#leaf" transform="translate(0 121) scale(-1 1)"/>
    <use href="#flower" transform="translate(0 85)"/>\`
  const rays = Array.from(
    { length: 13 },
    (_, i) => \`<path transform="rotate(\${(i - 6) * 9})" d="M0 0Q-5 -64 0 -86Q5 -64 0 0" fill="\${ink}"/>\`,
  ).join('')
  const fan = \`<path d="M-100 0A100 100 0 0 1 100 0" stroke="\${accent}" stroke-width="3" fill="none"/>\${rays}\`
  let body = ''
  for (let i = 0; i < 2; i++) {
    const content = motif === 'vine' ? vine(i) : motif === 'stripe' ? sprig : fan
    const x = motif === 'fan' ? i * 100 : 100 + 200 * i
    const y = i * 100
    body += \`<g id="print\${i}" transform="translate(\${x} \${y})">\${content}</g>\`
  }
  const repeats =
    motif === 'fan'
      ? '<use href="#print0" x="200"/><use href="#print0" y="200"/><use href="#print0" x="200" y="200"/>'
      : '<use href="#print1" y="-200"/>'
  const centers =
    motif === 'fan'
      ? \`<path stroke="\${accent}" stroke-width="18" stroke-linecap="round" d="M0 0h0M200 0h0M0 200h0M200 200h0M100 100h0"/>\`
      : ''
  const width = motif === 'fan' ? 200 : 400
  const svg = \`<svg viewBox="0 0 \${width} 200"><rect width="100%" height="100%" fill="\${paper}"/><defs>\${leaf}\${flower}</defs><g fill="\${ink}">\${body}\${repeats}\${centers}</g></svg>\`
  return { svg, size: [set.width, (set.width * 200) / width], roughness: 0.93 }
}
`

export default text
