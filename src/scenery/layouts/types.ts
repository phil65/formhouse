import type { P2 } from '../../house/schema.js'
import type { Box, Plot, Way } from '../schema.js'

export interface Canal {
  id: string
  line: P2[]
  wide: number
  /** Extend the last reach to the named water once its shore is known. */
  until?: 'river' | 'sea'
}

/** An explicit outside piece placed at a real-world coordinate in a drawn layout (e.g. a bus stop or fountain). */
export interface PlacedThing {
  id: string
  /** Piece name, such as "busstop", "fountain", "bench", "mailbox", "hydrant" or "newsstand". */
  from: string
  at: P2
  /** Degrees counter-clockwise; at 0 its front faces south. */
  rotation: number
  /** Optional text on the piece (e.g. the stop name). */
  name?: string
  options?: Record<string, number | string | boolean>
}

export interface Streets {
  /** The first is the square at the origin. */
  open: { id: string; outline: P2[]; is: 'square' | 'green' | 'yard' }[]
  ways: (Way & Required<Pick<Way, 'is'>>)[]
  canals?: Canal[]
  /** A grass verge and front gardens, or an unbroken row right to the edge. */
  frontage?: 'garden' | 'row'
  sites?: (Box & { id: string; is: string })[]
  plots?: Plot[]
  /** Explicit outside pieces placed by coordinate, such as transit stops or fountains. */
  things?: PlacedThing[]
}

export type Drawn = Omit<Streets, 'ways' | 'open'> &
  ({ square: P2[]; open?: never } | { open: Streets['open']; square?: never }) & {
    ways: (Pick<Way, 'name' | 'line'> & Partial<Streets['ways'][number]>)[]
    houses?: number
  }

type Kind = 'old-town' | 'garden-suburb' | 'canals' | 'hill-town' | 'medina'
export type LayoutSaid = Kind | { kind: Kind; houses?: number; names?: string[] } | Drawn
