/** Written by `bun scripts/pieces.ts` from patterns/. */
import type { Meta } from '../meta.js'
import type { Options } from '../sandbox/options.js'

interface Standard {
  meta: Meta
  load: () => Promise<{ default: string; options: Options }>
}

/** The patterns that come along, by their kinds. Their texts are only loaded when somebody wants them. */
export const STANDARD_PATTERN: Record<string, Standard> = {
  gravel: {
    meta: {
      about: 'Crushed stone with chips of different sizes packed in fine grit for a path or drive',
      roles: ['gravel'],
      tags: ['stone', 'garden'],
    },
    load: () => import('./gravel.js'),
  },
  tiles: {
    meta: {
      about: 'Glazed wall and floor tiles in straight or offset rows or a honeycomb, with recessed joints',
      roles: ['tiles'],
      tags: ['clay', 'contemporary'],
    },
    load: () => import('./tiles.js'),
  },
  wallpaper: {
    meta: {
      about: 'Printed wallpaper with flowering vines, scalloped fans or striped sprigs in three colors',
      roles: ['wallpaper'],
      tags: ['paper', 'art-deco', 'cosy'],
    },
    load: () => import('./wallpaper.js'),
  },
  wood: {
    meta: {
      about: 'Long grain and fine pores, from pale birch and knotty pine to dark walnut and ebony',
      roles: ['wood'],
      tags: ['wood', 'plain'],
    },
    load: () => import('./wood.js'),
  },
}

export const isStandardPattern = (kind: string): boolean => Object.hasOwn(STANDARD_PATTERN, kind)
