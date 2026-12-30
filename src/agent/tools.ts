import type { MyPatterns } from '../house/patterns.js'
import { find, unknownId } from '../house/find.js'
import type { Film } from '../house/film.js'
import { type Files, readFiles } from '../house/files.js'
import { type Furniture, pieceOf } from '../house/furniture.js'
import type { Corner } from '../house/plan.js'
import type { House, P3, Side, View } from '../house/schema.js'
import type { HouseStore } from '../house/store.js'
import { freezeHouse, type ReadProp } from '../props/fill.js'
import { cabinetTools, type PieceShot } from './cabinet.js'
import { patternTools } from './pattern-book.js'
import type { Decide } from '../scenery/sentence/answers.js'
import type { Examples } from './examples.js'
import type { FilmTry } from './films.js'
import type { Try } from './moves.js'
import type { Tool } from './program.js'
import { runTool } from './script.js'
import { NO_VIEW } from './no-view.js'

export interface ViewTarget {
  view?: View
  from?: Side | Corner | 'above'
  /** Id of what to look at. */
  focus?: string
  /** More things that must be in the picture. */
  around?: string[]
  /** Id of what the eyes are at: seen as if one sat or stood there. */
  eyes?: string
  /**
   * Of a picture: where the camera is instead, metres east, north and above the ground, as in a film. Without a `view` it
   * sees the whole house, as somebody there would.
   */
  at?: P3
  /** With `at`: the point it looks at, when that isn't the thing in `focus`. */
  look?: P3
  /**
   * For the person: another way of looking. free: turn around the house. dollhouse: at a slant, in quarter turns. plan:
   * from above. walk: inside or in the garden, at eye level.
   */
  mode?: 'free' | 'dollhouse' | 'plan' | 'walk'
  /** See-through walls with the cables and pipes in them. */
  lines?: boolean
  /** Plans to draw over: false = without them, true = those on the plot from every side. Else: on floors and from above. */
  underlay?: boolean
  /** Only the thing in `focus`, without the house, from two sides. */
  alone?: boolean
}

/** What the card has to draw of something: the calls it takes, and how many triangles they are together. */
export interface Weight {
  meshes: number
  triangles: number
}

/** Of a house, as it is built: all of it, and each thing by its id. */
export interface Weights {
  house: Weight
  things: ReadonlyMap<string, Weight>
}

/** What the tools need from the 3D view. */
export interface ViewControl {
  current(): ViewTarget
  /** Id of what the person clicked; null when it is nothing, or more than one thing. */
  selected(): string | null
  /** Selects these things for the person instead of what they had; [] for nothing. Without it nothing can be selected. */
  select?(ids: string[]): void
  /** Moves the person's camera. */
  show(target: ViewTarget): void
  /** Moves the person's camera only if they don't see this thing or room well; `top`: pixels something lies over there. */
  reveal?(id: string, top: number): void
  /** A PNG or JPEG data URL; doesn't move the person's camera. An empty target: what they see now. */
  capture(target: ViewTarget): Promise<string>
  /** Stills of a film on one picture; `dark`: the stills that are nearly black. */
  sheet?(film: Film): Promise<{ picture: string; dark: readonly (string | { name: string; time: number })[] }>
  /** What there is to draw, as it is built by now: with it the agent hears when a thing or the house gets too heavy. */
  weights?(): Weights | undefined
}

export { NO_VIEW }

export interface ToolOptions {
  /** Names of the materials there are; others get a hint. */
  materials?: Record<string, string>
  /** The person's own furniture. */
  furniture?: Pick<Furniture, 'list' | 'find' | 'add'>
  /** Draws own pieces by themselves on one sheet (`PiecePictures` of `formhouse/view`): a data URL. */
  pictures?: (shots: PieceShot[]) => Promise<string>
  /** The person's own patterns; with `add` the agent can draw some and keep them there. */
  patterns?: Pick<MyPatterns, 'list' | 'find'> & Partial<Pick<MyPatterns, 'add'>>
  /**
   * There are files a house can name, as for the prompt. Called after every change: reads those of the house, hands them
   * to the view, too, and resolves to them, so that the pictures have them and the agent hears what is missing. With
   * props the view needs the house with their parts by then, too (`fillProps`).
   */
  files?: (house: House) => Files | Promise<Files>
  /** There are pieces in files of their own, as for the prompt: reads one by the name a house has for it. */
  props?: ReadProp
  /**
   * There is a decision model: programs may ask it with `judge()`, such as whether a room they tried is any good. The same function as for
   * `placeFrom`; `client.decide` of acp-web is one. What it is asked about is text from the house and from the program.
   */
  decide?: Decide
  /** In another language, as for the prompt. */
  examples?: Examples
  /** Programs may come from anybody, as on a server: none with a regular expression that could take forever, which no time limit stops. */
  foreign?: boolean
  /** Milliseconds a program may take, 30,000 without it. It runs again when it names a piece in a file or furnishes a room, with as long each time. */
  timeout?: number
  /** False when the person has opened another house: this chat belongs to the old one. */
  active?: () => boolean
  /** What the person might wish for next. */
  onIdeas?: (ideas: string[]) => void
  /** Another number with every message of the person. */
  wish?: () => number
  /** Ways that things were carried through the house, one try after the other; `wish` as above. */
  onMoves?: (tries: Try[], wish: number) => void
  /** Films of the house, one try after the other. */
  onFilms?: (tries: FilmTry[], wish: number) => void
}

// ---------------------------------------------------------------- tools

const string = (description?: string, values?: string[]) => ({
  type: 'string',
  ...(description && { description }),
  ...(values && { enum: values }),
})
const num = (description?: string) => ({ type: 'number', ...(description && { description }) })
const object = (properties: Record<string, unknown>, description?: string, required?: string[]) => ({
  type: 'object',
  ...(description && { description }),
  properties,
  ...(required && { required }),
})
const canKeep = (patterns: ToolOptions['patterns']): patterns is Pick<MyPatterns, 'list' | 'find' | 'add'> =>
  patterns?.add !== undefined

/** The agent's tools. Failed calls throw, which the chat reports to the agent as an error. */
export function createTools(store: HouseStore, view: ViewControl = NO_VIEW, options: ToolOptions = {}): Tool[] {
  const { furniture, patterns, props, active = () => true } = options
  const tools: Tool[] = [
    runTool(store, view, options),
    {
      name: 'undo',
      description: 'Takes back the last change (or the last few).',
      inputSchema: object({ steps: num('how many, default 1') }),
      handler({ steps }) {
        const count = Math.min(50, Math.max(1, Math.round(Number(steps ?? 1)) || 1))
        const undone: string[] = []
        while (undone.length < count && store.canUndo) undone.push(store.undo()!)
        return undone.length ? `Taken back: ${undone.join(' | ')}` : 'There is nothing to take back.'
      },
    },
    {
      name: 'restore_original',
      description:
        'Puts the whole house back to how it really is. Only when the person clearly asks for that; undo brings the changes back.',
      inputSchema: object({}),
      handler: () => (store.restore() ? 'The house is back to the original.' : 'The house is the original already.'),
    },
  ]
  if (furniture) {
    tools.push({
      name: 'save_furniture',
      description:
        "Keeps a copy of an object in the person's own furniture, which they can use in every house. The same name replaces the piece kept before.",
      inputSchema: object(
        { id: string('of the object in the house'), name: string('what the person calls it, in their language') },
        undefined,
        ['id', 'name'],
      ),
      async handler({ id, name }) {
        let { house } = store
        const named = find(house, String(id), 'object')
        if (!named) throw new Error(unknownId(house, id, 'object'))
        if (props && named.item.from !== undefined) {
          // In another house the name of its file may mean nothing.
          const files = await readFiles({ ...house, materials: {}, objects: [named.item] }, props)
          const whole = await freezeHouse(house, files, { ids: [named.item.id], read: props })
          if (whole.problems.length) throw new Error(whole.problems[0]!.message)
          house = whole.house
        }
        const { item } = find(house, String(id), 'object')!
        const kept = furniture.add(pieceOf(item, house), String(name || item.name || item.type), { replace: true })
        return `Kept in the person's furniture as "${kept.name}" (${kept.id}).`
      },
    })
  }
  if (furniture) tools.push(...cabinetTools({ ...options, furniture }))
  if (canKeep(patterns)) tools.push(...patternTools({ ...options, patterns }))
  // The person may open another house while the agent is at work: its next step must not land there.
  return tools.map((tool) => ({
    ...tool,
    handler(...args: Parameters<Tool['handler']>) {
      if (!active()) {
        throw new Error(
          'Nothing was done: the person has opened another house, and this chat belongs to the one before. Stop here.',
        )
      }
      return tool.handler(...args)
    },
  }))
}
