/** Where the sun stands, for a house in the middle of Germany; exact enough to see which room has it when. */
import type { Scene } from './schema.js'

const LATITUDE = 51
/** East of Greenwich; the clock there goes by 15°. */
const LONGITUDE = 10
const rad = Math.PI / 180

/**
 * The way to the sun as [east, north, up], length 1, in the middle of a month at an hour by the clock. In a film months
 * go by in fractions.
 */
export function sunAt({ month, hour }: { month: number; hour: number }): [number, number, number] {
  const day = Math.round((month - 1) * 30.4 + 15)
  const tilt = 23.44 * Math.sin(2 * Math.PI * ((284 + day) / 365)) * rad
  // The clock is an hour ahead from April to October; in between it goes over, or the sun would jump.
  const ahead = Math.min(1, Math.max(0, Math.min(month - 3, 11 - month)))
  const solar = hour - ahead + (LONGITUDE - 15) / 15
  const turn = (solar - 12) * 15 * rad
  const [sin, cos] = [Math.sin(LATITUDE * rad), Math.cos(LATITUDE * rad)]
  return [
    -Math.cos(tilt) * Math.sin(turn),
    Math.sin(tilt) * cos - Math.cos(tilt) * Math.cos(turn) * sin,
    sin * Math.sin(tilt) + cos * Math.cos(tilt) * Math.cos(turn),
  ]
}

/** How high it stands, in degrees. */
const heightOf = (sun: NonNullable<Scene['sun']>) => Math.asin(sunAt(sun)[2]) / rad

/** How dark it is, from 0 to 1: with it lamps go on. */
export const darkness = (sun: NonNullable<Scene['sun']>): number => Math.min(1, Math.max(0, (4 - heightOf(sun)) / 6))

/** Day while the sun is well up, evening around its rise and setting. */
export function timeOf(sun: NonNullable<Scene['sun']>): Scene['time'] {
  const height = heightOf(sun)
  return height > 2 ? 'day' : height > -7 ? 'evening' : 'night'
}

/** The hours of an evening or a night in a month, until midnight: "18.3 to 19.2". */
export function hoursOf(time: 'evening' | 'night', month: number): string {
  const hours = Array.from({ length: 120 }, (_, i) => 12 + i / 10)
  const late = hours.filter((hour) => timeOf({ month, hour }) === time)
  return `${late[0]} to ${time === 'night' ? 24 : late.at(-1)}`
}
