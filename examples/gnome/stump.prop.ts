import type { Dice, OptionsOf, Where } from 'formhouse/piece'

export const meta = {
  about: 'The stump of a tree with its roots: a low table',
  roles: ['coffeetable'],
  tags: ['fairy-tale', 'forest', 'wood', 'rustic'],
} as const

export const options = {
  width: { type: 'number', minimum: 0.35, maximum: 1.4, multipleOf: 0.05, default: 0.9, description: 'Across the roots' },
  topHeight: { type: 'number', minimum: 0.3, maximum: 0.65, multipleOf: 0.01, default: 0.38 },
  laid: { type: 'boolean', default: true, description: 'A vase with flowers on it' },
} as const

export default function stump(_: Where, dice: Dice, { width, topHeight: height, laid }: OptionsOf<typeof options>) {
  const wide = width / 1.2
  const roots = [20, 95, 160, 235, 310].map((degrees, i) => {
    const turn = ((degrees + dice.between(`root ${i}`, -15, 15)) * Math.PI) / 180
    const at = (share: number, z: number): [number, number, number] => [Math.cos(turn) * wide * share, Math.sin(turn) * wide * share, z]
    const thick = 0.075 * (0.5 + wide / 2)
    return part(`root ${i + 1}`, { shape: 'tube', path: [at(0.38, height * 0.45), at(0.5, 0.1), at(0.6, thick / 2)], thick, surface: 'bark' })
  })
  // Spread the roots to the requested width whatever direction they grew in.
  const { left, right } = box(roots)
  const spread = width / (2 * Math.max(-left, right))
  // No circle, but the same edge for everything that follows it
  const edge = Array.from({ length: 18 }, (_, i) => dice.between(`edge ${i}`, 0.9, 1.04))
  const layer = (name: string, share: number, from: number, thick: number, surface: string) =>
    part(name, {
      shape: 'outline', flat: true, smooth: true, thick, at: [0, 0, from], surface,
      outline: edge.map((own, i): [number, number] => {
        const r = own * share * (wide / 2)
        return [Math.cos((i / 9) * Math.PI) * r, Math.sin((i / 9) * Math.PI) * r]
      }),
    })
  return {
    name: 'Stump',
    parts: [
      layer('bark', 1, 0, height - 0.02, 'bark'),
      layer('top', 0.93, height - 0.022, 0.022, 'wood:#d3ad78'),
      [0.72, 0.46, 0.2].map((share, i) => [
        layer(`ring ${i + 1}`, share, height - 0.001, 0.002 + i * 0.002, 'wood:#a97c4a'),
        layer(`inside ${i + 1}`, share - 0.03, height - 0.001, 0.003 + i * 0.002, 'wood:#d3ad78'),
      ]),
      roots.map((root) => ({
        ...root, path: root.path!.map(([x, y, z], i): [number, number, number] => [i ? x * spread : x, y, z]),
      })),
      laid && put('vase', { from: 'vase', options: { bodyHeight: 0.14, twigs: 5 }, at: [-wide * 0.15, wide * 0.1, height + 0.004] }),
    ],
  }
}
