/** The names of the surfaces: a color ("#a33", "tomato"), a material ("brick") or a tinted one ("brick:#c8a27a"). */
import type { Surface } from './schema.js'

export interface SurfaceInfo {
  /** For the agent's prompt. */
  about: string
  /** Its color when none is given. */
  tint: string
}

/** Materials with a texture, which `formhouse/three` paints. */
export const TEXTURES: Record<string, SurfaceInfo> = {
  plaster: { about: 'rendered wall, fine grain; the usual outside wall', tint: '#f2ead9' },
  brick: { about: 'brick wall in running bond, light mortar', tint: '#ad5b44' },
  wood: { about: 'smooth wood grain, for furniture and doors', tint: '#b98d63' },
  planks: { about: 'wooden boards 14 cm wide: floors, terraces, sheds', tint: '#b98c5f' },
  parquet: { about: 'herringbone oak floor', tint: '#c1915f' },
  tiles: { about: 'square ceramic tiles 30 cm, for bathrooms and kitchens', tint: '#e4e0d6' },
  rooftiles: { about: 'curved clay roof tiles', tint: '#a55a44' },
  stone: { about: 'wall of natural stones', tint: '#b3a894' },
  paving: { about: 'small paving stones, for paths and driveways', tint: '#b9b2a6' },
  gravel: { about: 'fine grey gravel', tint: '#d2ccc2' },
  concrete: { about: 'smooth grey concrete', tint: '#b4b2ad' },
  grass: { about: 'lawn', tint: '#93ab68' },
  sand: { about: 'fine sand, or bare earth in a brown tint', tint: '#e6d2a8' },
  snow: { about: 'fresh snow', tint: '#f6f9fd' },
  water: { about: 'still water with small waves: ponds, basins', tint: '#4b7f8c' },
  metal: { about: 'brushed metal', tint: '#c3c7ca' },
  bark: { about: 'tree bark', tint: '#8d7965' },
  fabric: { about: 'woven cloth: upholstery, cushions, curtains', tint: '#bda589' },
  velvet: { about: 'soft, with shimmering edges: armchairs, curtains', tint: '#7c3b45' },
  knit: { about: 'knitted wool: blankets, cushions', tint: '#d8c9b0' },
  leather: { about: 'smooth grained leather', tint: '#7d4b33' },
  wicker: { about: 'woven rattan: baskets, garden chairs', tint: '#cda36c' },
  cane: { about: 'Viennese canework with open holes: chair seats and backs, thin panels', tint: '#dcb97f' },
  marble: { about: 'polished marble with grey veins: tabletops, floors', tint: '#efece6' },
  cork: { about: 'cork: pin boards, stoppers, mats', tint: '#c79a68' },
  checked: { about: 'gingham in the tint on cream: tablecloths, curtains', tint: '#b04a45' },
  stripes: { about: 'cloth with stripes in the tint on cream', tint: '#66809a' },
  dots: { about: 'cloth with dots in the tint on cream', tint: '#ad5a5c' },
  floral: { about: 'old-fashioned small flowers in the tint on cream', tint: '#bb5f6b' },
  patchwork: {
    about: 'quilt of patches in shades of the tint, cream, blue and green: bedspreads, cushions',
    tint: '#b0606a',
  },
}

interface Finish extends SurfaceInfo {
  roughness: number
  metalness?: number
  /** See-through. */
  clear?: boolean
}

/** Smooth materials without a texture; all of them reflect a bright room. */
export const FINISHES: Record<string, Finish> = {
  glass: { about: 'clear glass', tint: '#dcebea', roughness: 0.04, clear: true },
  mirror: { about: 'silvered mirror', tint: '#eef2f3', roughness: 0.02, metalness: 0.9 },
  lacquer: { about: 'glossy paint', tint: '#f1ece0', roughness: 0.16, metalness: 0.12 },
  ceramic: { about: 'glazed china, white: vases, dishes', tint: '#f6f3ec', roughness: 0.12, metalness: 0.12 },
  brass: { about: 'polished', tint: '#c9a04f', roughness: 0.22, metalness: 0.85 },
  gold: { about: 'polished', tint: '#e3ae3e', roughness: 0.16, metalness: 0.85 },
  copper: { about: 'polished', tint: '#c4734e', roughness: 0.22, metalness: 0.85 },
  chrome: { about: 'polished', tint: '#d5d9dc', roughness: 0.07, metalness: 0.95 },
  iron: { about: 'dark wrought iron', tint: '#3d3c3c', roughness: 0.55, metalness: 0.6 },
}

/** The named materials, with a line each for the agent's prompt. */
export const MATERIAL_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries({ ...TEXTURES, ...FINISHES }).map(([name, { about }]) => [name, about]),
)

export const CSS_COLORS = new Set(
  `aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
  cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray
  darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen
  darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue
  firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
  hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan
  lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray
  lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue
  mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred
  midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
  rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
  slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow
  yellowgreen`.split(/\s+/),
)

/** One of the three values of `rgb` or `hsl`, as it was written before CSS took decimals and shares without a "%". */
function colorValue(text: string, isHue: boolean, isShare: boolean): string | undefined {
  const [, minus = '', number, unit] = /^(-?)(\d+(?:\.\d+)?|\.\d+)(%|deg)?$/.exec(text) ?? []
  if (number === undefined || unit === (isHue ? '%' : 'deg')) return undefined
  if (isHue) return minus + number
  const least = minus ? 0 : Math.min(Number(number), unit || isShare ? 100 : 255)
  return isShare ? `${least}%` : String(Math.round(unit ? (least * 255) / 100 : least))
}

/**
 * A CSS color in a notation that everything understands (`rgb` with commas), or undefined when the text is none or one
 * in a notation that isn't drawn (`oklch`, `lab`, `color` …).
 */
export function cssColor(text: string): string | undefined {
  const value = text.trim().toLowerCase()
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1]
  if (hex) return `#${hex.length < 5 ? hex.slice(0, 3) : hex.slice(0, 6)}`
  const [, kind, inside] = /^(rgb|hsl)a?\(([^()]+)\)$/.exec(value) ?? []
  if (kind && inside) {
    const all = inside.split(/[\s,/]+/).filter(Boolean)
    // How see-through it is isn't drawn, but it must be one.
    if (all.length > 4 || !/^(\d+(\.\d*)?|\.\d+)%?$/.test(all[3] ?? '1')) return undefined
    const texts = all.slice(0, 3)
    const shares = kind === 'hsl' || texts.every((text) => text.endsWith('%'))
    const values = texts.map((text, i) => colorValue(text, kind === 'hsl' && i === 0, shares))
    if (values.length === 3 && !values.includes(undefined)) return `${kind}(${values.join(',')})`
  }
  return CSS_COLORS.has(value) ? value : undefined
}

/** Whether a surface is nothing but a color. "gold" is the metal and "snow" the snow, not the CSS colors. */
export const isPlainColor = (surface: Surface): boolean =>
  !Object.hasOwn(MATERIAL_NAMES, surface.trim()) && cssColor(surface) !== undefined

/** Name and tint of a surface; without a tint the material's own. */
export function splitSurface(surface: Surface): { name: string; tint: string | undefined } {
  const at = surface.indexOf(':')
  if (at < 0) return { name: surface.trim(), tint: undefined }
  return { name: surface.slice(0, at).trim(), tint: surface.slice(at + 1).trim() || undefined }
}

/** Where things have surfaces. Only a room's `floor` is one: other things stand on theirs. */
export const SURFACE_FIELDS = ['surface', 'accent', 'shutters', 'trim', 'lights', 'ground', 'floor', 'walls'] as const
