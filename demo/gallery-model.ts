import { type OptionValues, valuesOf } from 'madmanscript/options'
import type { House, P2, P3 } from '../src/house/schema'
import { turnOf } from '../src/house/stairs'
import type { Piece } from '../src/house/furniture'
import { bench } from '../src/house/workshop'
import { takenOptions } from '../src/props/colors'
import { checkPattern, checkProp, checkRoom, checkSuite, fillProps } from '../src/props/fill'
import type { Options } from '../src/sandbox/options'
import { growHouse } from '../src/scenery/house'
import { ALONE, seedAt } from '../src/scenery/household'
import { Program } from '../src/scenery/program'
import { Reasons } from '../src/scenery/reasons'
import { Turns } from '../src/steps'
import type { Exhibit, Settings } from './gallery-stock'

function room(width: number, depth: number) {
  const house = bench()
  const floor = house.floors[0]!
  const outline: P2[] = [
    [0, 0],
    [width + 0.2, 0],
    [width + 0.2, depth + 0.2],
    [0, depth + 0.2],
  ]
  floor.height = 2.6
  floor.rooms = [{ id: 'room', name: 'Room', outline, floor: 'planks:#d9c3a0', walls: '#f2eee6' }]
  floor.walls = outline.map((from, index) => ({
    id: 'wall-' + index,
    from,
    to: outline[(index + 1) % 4]!,
    thickness: 0.2,
    exterior: true,
    surface: 'plaster:#f2eee6',
    openings:
      index === 0
        ? [{ id: 'door', type: 'door', at: 0.8, width: 0.9, height: 2.05, sill: 0 }]
        : index === 2
          ? [
              {
                id: 'window',
                type: 'window',
                at: (width + 0.2) / 2,
                width: Math.min(width - 0.4, 1.6),
                height: 1.3,
                sill: 0.9,
              },
            ]
          : [],
  }))
  return house
}

function older({ item, options }: Exhibit, { values }: Settings): Piece {
  const { width, depth, height } = valuesOf(options as Options, values as OptionValues)
  const size: P3 = [Number(width), Number(depth), Number(height)]
  const type = item.name
  if (type === 'custom') {
    const surface = String(values.surface ?? options.surface!.default)
    return { type, parts: [{ shape: 'box', size, surface }] }
  }
  const turn = Number(values.turn ?? turnOf({ type }))
  return {
    type,
    ...((values.turn || values.mirror) && { turn: values.mirror ? -turn : turn }),
    ...((values.width || values.depth || values.height) && { size }),
    ...(values.surface && { surface: String(values.surface) }),
    ...(values.accent && { accent: String(values.accent) }),
  }
}

function request({ item, options }: Exhibit, { values, seed }: Settings) {
  const changed = takenOptions(options, values)
  return { from: item.name, ...(Object.keys(changed).length && { options: changed }), seed }
}

export function snippet(show: Exhibit, settings: Settings) {
  const { level } = show.item
  if (level === 'older') return older(show, settings)
  const given = request(show, settings)
  if (level !== 'style') return given
  const { plotWidth: wide, plotDepth: deep } = settings.values
  const plot = { ...(wide && { wide }), ...(deep && { deep }) }
  return { ...given, inside: false, ...((wide || deep) && { plot }) }
}

// A slope belongs to a street plot. A single house file can only give the width and depth.
async function onSlope(show: Exhibit, settings: Settings) {
  const program = await Program.read(show.text!)
  const { plotWidth, plotDepth, slope } = valuesOf(show.space, settings.values as OptionValues)
  const reasons = new Reasons()
  const [made] = await program.houses(
    [
      {
        seed: seedAt(settings.seed, ALONE, undefined),
        set: valuesOf(show.options as Options, settings.values as OptionValues),
        facts: {
          id: ALONE,
          at: 'way',
          number: 1,
          wide: Number(plotWidth),
          deep: Number(plotDepth),
          central: 1,
          alone: true,
          edges: { front: 'street', right: 'open', back: 'open', left: 'open' },
          free: { left: 20, right: 20, back: 20 },
          slope: { front: -Number(slope), back: Number(slope), left: 0, right: 0 },
        },
      },
    ],
    { since: performance.now(), turns: new Turns(), count: { made: 0, kept: 0 }, reasons },
  )
  if (made!.plain) throw new Error(made!.refused?.message ?? reasons.list()[0]?.message ?? 'No house fits this plot.')
  return (await fillProps(made!.house, {})).house
}

export async function make(show: Exhibit, settings: Settings): Promise<House> {
  const {
    item: { level },
    text,
  } = show
  if (level === 'older') return bench(older(show, settings))
  if (level === 'style') {
    if (settings.values.slope) return onSlope(show, settings)
    const result = await growHouse(snippet(show, settings))
    if (!result.house || result.plain) throw new Error(result.problems[0]?.message ?? 'No house fits this plot.')
    return result.house
  }
  const { options, seed } = request(show, settings)
  if (level === 'piece') {
    const { parts, problems, materials } = await checkProp(text!, { options, seed })
    if (!parts?.length) throw new Error(problems[0]?.message ?? 'This piece has no parts.')
    return { ...bench({ type: 'custom', parts }), materials: materials ?? {} }
  }
  if (level === 'pattern') {
    const { material, problems } = await checkPattern(text!, { options: options as OptionValues | undefined, seed })
    if (!material) throw new Error(problems[0]?.message ?? 'This pattern has no drawing.')
    const board = bench({ type: 'custom', parts: [{ shape: 'box', size: [2, 0.05, 1.4], surface: 'sample' }] })
    return { ...board, materials: { sample: material } }
  }
  const { roomWidth, roomDepth } = valuesOf(show.space, settings.values as OptionValues)
  const house = room(Number(roomWidth), Number(roomDepth))
  const result =
    level === 'suite'
      ? await checkSuite(text!, { house, options, seed, place: { room: 'room' } })
      : await checkRoom(text!, { house, options, seed, room: 'room' })
  if (!result.house.objects.length || ('ok' in result && !result.ok))
    throw new Error(
      result.problems.map((one) => one.message.replace('check.suite.ts', show.item.name)).join(' ') ||
        'No furniture fits. Try a larger room.',
    )
  return result.house
}
