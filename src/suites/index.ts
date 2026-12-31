/** Written by `bun scripts/pieces.ts` from suites/. */
import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The suites that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD_SUITE: Record<string, Standard> = {
  desk: {
    meta: {
      about: 'A workspace group: a desk, chair, optional rug and lamp',
      roles: ['desk'],
      tags: [],
    },
    load: () => import('./desk.js'),
  },
  dining: {
    meta: {
      about: 'A dining group: a table with chairs around it and a rug',
      roles: ['dining'],
      tags: [],
    },
    load: () => import('./dining.js'),
  },
  reading: {
    meta: {
      about: 'A reading corner: one or two armchairs with a small table, lamp and rug',
      roles: ['reading'],
      tags: [],
    },
    load: () => import('./reading.js'),
  },
  seating: {
    meta: {
      about: 'A seating group: a sofa, low table, armchairs, rug and lamps',
      roles: ['seating'],
      tags: [],
    },
    load: () => import('./seating.js'),
  },
  sleeping: {
    meta: {
      about: 'A sleeping group: one or two beds with nightstands, lamps and a rug',
      roles: ['sleeping'],
      tags: [],
    },
    load: () => import('./sleeping.js'),
  },
}

export const isStandardSuite = (kind: string): boolean => Object.hasOwn(STANDARD_SUITE, kind)
