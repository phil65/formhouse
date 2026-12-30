import type { OptionsOf } from 'formhouse/home'

export const meta = {
  about: 'A garden shed of any size, with a workbench where there is room for one',
  roles: ['house'],
  tags: ['garden', 'wood'],
} as const

export const options = {
  width: { type: 'number', minimum: 2, maximum: 8, multipleOf: 0.25, default: 4, description: 'West to east' },
  depth: { type: 'number', minimum: 2, maximum: 5, multipleOf: 0.25, default: 3, description: 'South to north' },
  roof: { type: 'string', enum: ['shed', 'gable', 'flat'], default: 'shed', description: 'Its form' },
  windows: { type: 'integer', minimum: 0, maximum: 3, default: 1, description: 'In the wall at the back' },
  paint: { type: 'string', format: 'color', default: '#9a5b3c', description: 'The boards outside' },
} as const

export default function shed({ width, depth, roof, windows, paint }: OptionsOf<typeof options>) {
  const room = shell({ size: [width, depth], height: 2.2, roof: { type: roof, pitch: roof === 'gable' ? 30 : 10 } })
  set('house', { name: 'Shed' })
  set(house.walls, { surface: `planks:${paint}`, thickness: 0.12 })
  set(room, { name: 'Shed', floor: 'planks', walls: 'planks' })
  // As many as fit, with half a metre between them
  const fit = Math.min(windows, Math.floor((width - 0.4) / 1.3))
  for (let i = 0; i < fit; i++) {
    const at = ((i + 1) * width) / (fit + 1)
    add('window', { at, width: 0.8, height: 0.8, sill: 1.1 }, 'g-north')
  }
  const bench = { from: 'workbench', place: { room, against: 'north' } }
  if (!check('custom', bench).length) add('custom', bench)
}
