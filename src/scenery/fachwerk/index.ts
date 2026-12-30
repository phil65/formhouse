/** The style `fachwerk`: a village of half-timbered houses. */
import type { House, Opening, P2, Wall } from '../../house/schema.js'
import { chance, cm, pick } from '../dice.js'
import type { OptionValues } from '../../sandbox/options.js'
import type { StylePlot, Style } from '../style.js'
import { frameOf } from './frame.js'
import { colorsFor, DOOR, GATE, type Options, OPTIONS, WINDOW } from './look.js'
import { type Bay, type Face, type Material, type Plan, planOf, THICK } from './plan.js'

interface Colors {
  wall: string
  roof: string
  beam: string
  shutter: string
  boards: string
}
const wooden = (color: string) => (color.startsWith('#') ? `wood:${color}` : color)

function openingOf(face: Face, { at, fill }: Bay, j: number, colors: Colors): Opening[] {
  const id = `${face.id}-${j + 1}`
  const { beam, shutter } = colors
  if (fill === 'window') {
    const { wide: width, high: height, sill } = WINDOW
    // A hatch in the boards of a barn.
    const more = face.material === 'boards' ? { panes: 1 } : { panes: 2, shutters: shutter }
    return [{ id, type: 'window', at, width, height, sill, ...more }]
  }
  if (fill === 'door')
    return [
      { id: 'front-door', type: 'door', at, width: DOOR.wide, height: DOOR.high, sill: 0, surface: wooden(shutter) },
    ]
  if (fill === 'gate')
    return [{ id: 'gate', type: 'garage', at, width: GATE.wide, height: GATE.high, sill: 0, surface: wooden(beam) }]
  return []
}

function wallOf(face: Face, colors: Colors): Wall {
  const surface: Record<Material, string> = { plaster: colors.wall, stone: 'stone', boards: colors.boards }
  return {
    id: face.id,
    from: face.from,
    to: face.to,
    thickness: THICK,
    exterior: true,
    surface: surface[face.material],
    openings: face.bays.flatMap((bay, j) => openingOf(face, bay, j, colors)),
  }
}

function roofOf(
  { mass, wide, deep, pitch, eaves, chimney }: Plan,
  surface: string,
  seed: string,
  row?: boolean,
): House['roofs'][number] {
  const ridge = mass.gable === 'front' ? 'y' : 'x'
  // Beside the ridge, somewhere along it.
  const spot: P2 = [0.62, 0.3 + 0.4 * chance(seed, 'chimney-at')]
  const [x, y] = ridge === 'y' ? spot : [spot[1], spot[0]]
  const half = THICK / 2
  return {
    id: 'roof',
    type: 'gable',
    rect: [-half, -half, cm(wide + half), cm(deep + half)],
    eaves,
    pitch,
    ridge,
    overhang: row ? 0.035 : 0.45,
    surface,
    items: chimney
      ? [{ id: 'chimney', type: 'chimney', position: [cm(wide * x), cm(deep * y)], size: [0.6, 0.6] }]
      : [],
  }
}

function house(plot: StylePlot, seed: string, set: OptionValues): House {
  const options = set as Options
  const plan = planOf(plot, seed, options)
  const { wide, deep } = plan
  const palette = colorsFor(options)
  const color = (what: 'wall' | 'roof' | 'beam' | 'shutter') => pick(palette[what], seed, what)
  const { boards } = palette
  const colors = { wall: color('wall'), roof: color('roof'), beam: color('beam'), shutter: color('shutter'), boards }
  const outline: P2[] = [
    [0, 0],
    [wide, 0],
    [wide, deep],
    [0, deep],
  ]
  return {
    version: 1,
    name: plan.mass.name,
    scene: {
      time: 'day',
      season: 'summer',
      snowfall: false,
      ground: 'grass',
      plot: [-3, -3, cm(wide + 3), cm(deep + 3)],
      zones: [],
    },
    materials: {},
    floors: plan.floors.map(({ name, height }) => ({
      id: name,
      name: { ground: 'Ground floor', upper: 'Upper floor', attic: 'Attic' }[name],
      height,
      rooms: [{ id: `room-${name}`, name: 'Room', outline, floor: 'planks', walls: '#efe8da' }],
      walls: plan.faces.filter(({ floor }) => floor === name).map((face) => wallOf(face, colors)),
    })),
    roofs: [roofOf(plan, colors.roof, seed, plot.row)],
    objects: plan.faces.flatMap((face) => {
      if (!face.framed || !face.bays.length) return []
      return [frameOf(face, plan.floors.find(({ name }) => name === face.floor)!.level, colors.beam)]
    }),
  }
}

export const FACHWERK: Style = { room: { wide: [8.5, 12.7], deep: 12.8, setback: [0.6, 2.8] }, options: OPTIONS, house }
