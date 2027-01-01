import type * as THREE from 'three'
import type { Part, Rect, Surface } from '../house/schema.js'

/** For each point of a rectangle of the plan how far it is into the grass, in metres: rows from the south, each from the west. */
export interface Field {
  rect: Rect
  columns: number
  rows: number
  values: Float32Array
  /** How high it lies there, a few centimetres at most. Missing: as high as the ground. */
  heights?: Float32Array | undefined
  /** The same as the card gets it, where that is there already (`texelSteps`). */
  texels?: Uint8Array
}

/** The ground below a field where that isn't level: a square grid around the middle of the plan, row by row from the south-west. */
export interface Land {
  size: number
  /** Cells a side in the place. Beyond its edge there are more of them (`cutsOf`). */
  count: number
  /** For each point, from the south-west to the east and row by row to the north, how high it is, and whether grass covers it: from 0 on a little, from 1 on all. */
  points: Float32Array
  /** Grass begins so high above 0: there is water below. */
  shore: number
}

/** What the builders need from the material library; `MaterialLibrary` implements it. */
export interface Materials {
  /** The material of a surface; cached, UVs are metres. */
  get(surface: Surface): THREE.Material
  /**
   * The same surface for a mesh whose points have a color with an alpha: there it runs out into what is below it. Missing: `get`
   * does, and it ends where the mesh ends.
   */
  fading?(surface: Surface): THREE.Material
  /**
   * The same surface for what is on the horizon: plain, times the color of its points, whose alpha lets the sky through as haze. It hides what
   * is behind it, and the scene's fog leaves it alone. Missing: `get` does.
   */
  far?(surface: Surface): THREE.Material
  /**
   * For the leaves of `trees: { kind: leafy }`, whose geometry only makes sense with it: each corner of a card is at its middle. Missing: the
   * trees are simple ones.
   */
  leaves?(): { material: THREE.Material; depth: THREE.Material }
  /** Bark on nearby trees, tinted by vertex colors. Missing: the wood shares the painted mesh with distant wood. */
  bark?(): THREE.Material
  /**
   * The same surface for level ground so many layers below others: from far away, where the card can't tell millimetres apart any more, those
   * over it hide it. Missing: `get` does, and they flicker there.
   */
  under?(surface: Surface, layers: number): THREE.Material
  /** The same surface as `fading` has it, for edges that grow over what lies beside them. Missing: edges are where the plan has them. */
  creeping?(surface: Surface): THREE.Material
  /**
   * For the blades of grass around the camera (`bladeGeometry`), which stand where `field` says. It is for this house alone: who made it
   * calls `dispose`. Missing: grass is flat.
   */
  blades?(surface: Surface, field: Field, land?: Land): { material: THREE.Material; dispose: () => void }
  /** Whether the house has a photo or a pattern of this name: then "lavender" is no color. Missing: it has none. */
  isPhoto?(surface: Surface): boolean
  /**
   * The finished model in a file the house names (`from: "sofa.glb"`), for `modelAs`; nothing while it is on its way, or can't be shown.
   * Missing: a box as large as it, in its color.
   */
  model?(name: string): THREE.Group | undefined
  /** Another number once surfaces have got other materials: what was built with the old ones is out of date. */
  readonly revision?: number
  /** Window glass; `lit` = warm light behind it (evening, night). */
  glass(lit: boolean): THREE.Material
  /**
   * Windows of houses one sees from outside only, for faces that say in their points what is in them (`WINDOW` in `windows.ts`): frame and
   * panes, with a light behind some of them when it is dark. `clear`: panes in frames of their own. Missing: windows are built, and stay dark.
   */
  windows?(clear?: boolean): THREE.Material
  /** A shining material (bulbs, candles). */
  glow(color: string, intensity?: number): THREE.Material
  /** Solid text, centred on its lower edge, one unit deep, with its bounding box. The caller owns it. Missing: painted. */
  solidLetters?(text: string, font?: Part['font']): THREE.BufferGeometry | undefined
  /** The material and width / height of painted text; undefined where there is no page to draw on. */
  lettering?(
    text: string,
    color: string,
    font?: Part['font'],
    glow?: boolean,
  ): { material: THREE.Material; ratio: number } | undefined
}
