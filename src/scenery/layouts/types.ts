import type { P2 } from '../../house/schema.js'
import type { Box, Plot, Way } from '../schema.js'

export interface Streets {
  /** The first is the square at the origin. */
  open: { id: string; outline: P2[]; is: 'square' | 'green' | 'yard' }[]
  ways: (Way & Required<Pick<Way, 'is'>>)[]
  /** A grass verge and a front garden between street and house. */
  frontage?: 'garden'
  sites?: (Box & { id: string; is: string })[]
  plots?: Plot[]
}

export type Drawn = Omit<Streets, 'ways' | 'open'> &
  ({ square: P2[]; open?: never } | { open: Streets['open']; square?: never }) & {
    ways: (Pick<Way, 'name' | 'line'> & Partial<Streets['ways'][number]>)[]
    houses?: number
  }

type Kind = 'old-town' | 'garden-suburb'
export type LayoutSaid = Kind | { kind: Kind; houses?: number; names?: string[] } | Drawn
