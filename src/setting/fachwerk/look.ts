/** Half-timbered houses: how large they are, their colors, and the rules by which they get doors, windows and beams. */
import type { Rule } from '../rules.js'

type Range = readonly [number, number]

/** The body of a house: one block under one roof. */
export interface Mass {
  /** What the house is called. */
  name: string
  wide: Range
  deep: Range
  /** One storey rather than two, as a share. */
  low: number
  /** Of a storey. */
  height: number
  /** A piece of a wall at least this wide holds one thing. */
  bay: number
  pitch: Range
  /** The gable is over the front, or on both sides of it. */
  gable: 'front' | 'side'
}

export const MASSES = {
  house: {
    name: 'House',
    wide: [6.5, 9.5],
    deep: [8.5, 12.8],
    low: 0.3,
    height: 2.5,
    bay: 1.45,
    pitch: [48, 56],
    gable: 'front',
  },
  broad: {
    name: 'Broad house',
    wide: [9.4, 12.4],
    deep: [6.8, 8.4],
    low: 0.45,
    height: 2.5,
    bay: 1.45,
    pitch: [46, 53],
    gable: 'side',
  },
  barn: {
    name: 'Barn',
    wide: [8, 10.5],
    deep: [10, 12.8],
    low: 1,
    height: 3.3,
    bay: 1.7,
    pitch: [44, 50],
    gable: 'front',
  },
  inn: {
    name: 'Inn',
    wide: [10, 10.6],
    deep: [12, 12.8],
    low: 0,
    height: 2.8,
    bay: 1.5,
    pitch: [47, 50],
    gable: 'front',
  },
} as const satisfies Record<string, Mass>
export type MassName = keyof typeof MASSES

/** With its shutters open a window just leaves room for a door in the next bay. */
export const WINDOW = { wide: 0.8, high: 1.1, sill: 0.95 }
export const DOOR = { wide: 1.05, high: 2.1 }
export const GATE = { wide: 2.8, high: 2.8 }

export const COLORS = {
  wall: ['plaster:#f3efe4', 'plaster:#efe2bf', 'plaster:#e6c795'],
  roof: ['rooftiles', 'rooftiles:#94493a', 'rooftiles:#7d5546'],
  beam: ['#4a3324', '#3b2a20', '#5a3d2a'],
  shutter: ['#4f6b4a', '#7b3a32', '#3f5a70', '#7a6a4a'],
  boards: 'planks:#77593d',
}

export const RULES: readonly Rule[] = [
  { id: 'inn', find: 'plot', where: { at: 'square', number: 1 }, do: { set: { mass: 'inn' } } },
  {
    id: 'barn',
    find: 'plot',
    where: { at: 'way', number: { min: 3 }, room: { min: 9.6 } },
    chance: 0.16,
    do: { set: { mass: 'barn' } },
  },
  {
    id: 'broad',
    find: 'plot',
    where: { mass: 'house', room: { min: 10.4 } },
    chance: 0.5,
    do: { set: { mass: 'broad' } },
  },

  { id: 'boards', find: 'house', where: { mass: 'barn' }, do: { set: { above: 'boards', below: 'boards' } } },
  {
    id: 'stone-below',
    find: 'house',
    where: { mass: ['house', 'broad', 'inn'], floors: 2 },
    chance: 0.5,
    do: { set: { below: 'stone' } },
  },
  { id: 'framed', find: 'wall', where: { material: 'plaster' }, do: { set: { framed: true } } },

  {
    id: 'gate',
    find: 'bay',
    where: { mass: 'barn', side: 'street', floor: 'ground', place: 'middle' },
    do: { put: 'gate' },
  },
  { id: 'door', find: 'bay', where: { side: 'street', floor: 'ground', place: 'middle' }, do: { put: 'door' } },
  {
    id: 'in-line',
    find: 'bay',
    where: { floor: 'upper', under: ['window', 'door'], beside: ['none', 'brace'] },
    do: { put: 'window' },
  },
  { id: 'braces', find: 'bay', where: { framed: true, place: 'end' }, chance: 0.7, do: { put: 'brace' } },
  {
    id: 'windows',
    find: 'bay',
    where: { mass: ['house', 'broad', 'inn'], free: { min: 2.2 }, beside: ['none', 'brace', 'door'] },
    chance: 0.75,
    do: { put: 'window' },
  },
  { id: 'hayloft', find: 'bay', where: { mass: 'barn', floor: 'attic', place: 'middle' }, do: { put: 'window' } },
  {
    id: 'long-wall',
    find: 'wall',
    where: { mass: ['house', 'broad', 'inn'], floor: ['ground', 'upper'], length: { min: 5 }, windows: 0 },
    do: { put: 'window' },
  },
  { id: 'rails', find: 'bay', where: { framed: true }, do: { put: 'rail' } },
  { id: 'chimney', find: 'roof', where: { mass: ['house', 'broad', 'inn'] }, chance: 0.85, do: { put: 'chimney' } },
]
