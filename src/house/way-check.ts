/**
 * The check for a camera that is moved by somebody else: a host with a stage of its own says where it is and what is
 * open or away meanwhile, and hears what the camera goes through and where it is too fast. All of it is plain data.
 */
import { followCamera, type Moments, type Remark, ticksIn, type View } from './film-check.js'
import { clamp, doorBehind } from './film.js'
import { entries } from './find.js'
import { usuallyOpen } from './switch.js'
import type { House, P3 } from './schema.js'

/** Where a camera is at a second, and where it looks. */
export interface CameraSample {
  /** Seconds, later than those of the sample before. */
  time: number
  /** Metres: east, north, height above the ground. */
  at: P3
  /** Where it looks, in radians: 0 = north, clockwise seen from above. */
  yaw: number
  /** Radians, up is above 0. */
  pitch: number
  /** Degrees from the top to the bottom of the picture; 40 without it. */
  fov?: number
  /** A new shot begins here: between the sample before and this one there is no way. Its time may be any. */
  cut?: boolean
}

/** What is not as the house has it while a camera is on its way. */
export interface Meanwhile {
  /** How far a door is open at a second, 0 = shut, 1 = wide open. In between evenly, before the first as the house has it. */
  doors?: { id: string; time: number; open: number }[]
  /**
   * What is lifted off, faded out or hidden, from a second to another; without them from the beginning or to the end.
   * A wall goes with its windows, a room is its floor and so the ceiling below, a floor and `house` are all that is in them.
   */
  away?: { id: string; from?: number; until?: number }[]
}

const FOV = 40

/** What is wrong with a camera's way through a house; `shot` counts the cuts from 0. */
export function checkWay(house: House, samples: CameraSample[], meanwhile: Meanwhile = {}): Remark[] {
  const { follow, found } = followCamera(house, asTold(house, meanwhile))
  for (const [index, shot] of shotsIn(samples).entries()) {
    const from = shot[0]!.time
    const seconds = shot.at(-1)!.time - from
    // In even steps, however close the samples are: a jerk is one over the same time everywhere.
    const count = ticksIn(seconds)
    let next = 0
    const eyes = Array.from({ length: count + 1 }, (_, i) => {
      const time = from + (i / count) * seconds
      while (next < shot.length - 1 && shot[next]!.time < time) next++
      return viewAt(shot[Math.max(0, next - 1)]!, shot[next]!, time)
    })
    follow(index, from, seconds, eyes)
  }
  // One word for a shut door and what hangs on it.
  const shut = found.filter((one) => one.kind === 'door')
  const onShut = ({ kind, id, from, to }: Remark) => {
    const thing = kind === 'thing' ? house.objects.find((object) => object.id === id) : undefined
    const door = thing && doorBehind(house, thing)
    return shut.some((one) => one.id === door && from <= one.to + 1 && to >= one.from - 1)
  }
  return found.filter((one) => !onShut(one)).sort((a, b) => a.from - b.from)
}

function shotsIn(samples: CameraSample[]): CameraSample[][] {
  const shots: CameraSample[][] = []
  for (const [i, sample] of samples.entries()) {
    const { time, at, yaw, pitch, fov = FOV, cut } = sample
    // Over JSON what is no number arrives as null.
    if (![time, ...at, yaw, pitch, fov].every(Number.isFinite))
      throw new Error(`checkWay: sample ${i + 1} needs numbers for time, at, yaw and pitch: ${JSON.stringify(sample)}`)
    const last = shots.at(-1)?.at(-1)
    if (!last || cut) shots.push([sample])
    else if (time < last.time)
      throw new Error(
        `checkWay: sample ${i + 1} is at ${time} s, the one before at ${last.time} s; only one with cut: true may be earlier`,
      )
    else if (time > last.time) shots.at(-1)!.push(sample)
  }
  return shots
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k

function viewAt(a: CameraSample, b: CameraSample, time: number): View {
  const k = b.time > a.time ? clamp((time - a.time) / (b.time - a.time)) : 0
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw))
  return {
    at: [mix(a.at[0], b.at[0], k), mix(a.at[1], b.at[1], k), mix(a.at[2], b.at[2], k)],
    yaw: a.yaw + turn * k,
    pitch: mix(a.pitch, b.pitch, k),
    fov: mix(a.fov ?? FOV, b.fov ?? FOV, k),
  }
}

function asTold(house: House, { doors = [], away = [] }: Meanwhile): Moments {
  const spans = new Map<string, { from: number; until: number }[]>()
  for (const { id, from = -Infinity, until = Infinity } of away)
    for (const one of within(house, id)) spans.set(one, [...(spans.get(one) ?? []), { from, until }])
  const keys = new Map<string, { time: number; open: number }[]>()
  for (const { id, ...key } of doors.toSorted((a, b) => a.time - b.time)) keys.set(id, [...(keys.get(id) ?? []), key])
  return {
    gone: (id, time) => Boolean(spans.get(id)?.some(({ from, until }) => time >= from && time <= until)),
    carried: () => false,
    // As in a film: what hangs on a door somebody moves goes with it, on one nobody touches it is in the way.
    opens: (door) => keys.has(door),
    open(wall, opening, time) {
      const mine = keys.get(opening.id) ?? []
      const next = mine.findIndex((key) => key.time > time)
      if (next === 0 || !mine.length) return usuallyOpen(wall, opening)
      const [a, b] = [mine.at(next < 0 ? -1 : next - 1)!, mine.at(next)!]
      return next < 0 ? a.open : mix(a.open, b.open, (time - a.time) / (b.time - a.time))
    },
  }
}

/** A thing with all that is away with it. */
function within(house: House, id: string): string[] {
  if (id === 'house') return entries(house).map((one) => one.id)
  if (!house.floors.some((floor) => floor.id === id)) return [id]
  return entries(house).flatMap((one) => {
    const floor = one.kind === 'object' ? one.item.floor : 'floor' in one ? one.floor.id : undefined
    return floor === id ? [one.id] : []
  })
}
