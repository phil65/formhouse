/** What there is of furniture, and what one may change about it: the words a decision model chooses from. */
export interface Furniture {
  /** For the model that chooses. */
  is: string
  title: string
  /** What others look for, see `ROLES` in src/meta.ts. */
  roles: string[]
  /** What gets wider, deeper and higher, from and to these shares of its size; nothing for what comes in one size. */
  grows: { width?: Range; depth?: Range; height?: Range }
}
type Range = [least: number, most: number]

const CUPBOARD = { width: [0.7, 1.5], height: [0.8, 1.25] } satisfies Furniture['grows']
const TABLE = { width: [0.7, 1.5], depth: [0.75, 1.35], height: [0.85, 1.15] } satisfies Furniture['grows']
export const FURNITURE = {
  shelf: { is: 'a bookcase or a shelf that stands on the floor', title: 'Shelf', roles: ['shelf'], grows: { width: [0.65, 1.6], height: [0.6, 1.3] } },
  wallshelf: { is: 'a shelf that hangs on a wall', title: 'Wall shelf', roles: ['shelf'], grows: { width: [0.65, 1.6], height: [0.7, 1.3] } },
  wardrobe: { is: 'a tall cupboard for clothes', title: 'Wardrobe', roles: ['wardrobe'], grows: { width: [0.7, 1.5], height: [0.85, 1.15] } },
  cabinet: { is: 'a cupboard with doors, not for clothes', title: 'Cabinet', roles: ['dresser'], grows: CUPBOARD },
  sideboard: { is: 'a long low cupboard with doors or drawers, a buffet or a television bench', title: 'Sideboard', roles: ['dresser'], grows: CUPBOARD },
  dresser: { is: 'a chest of drawers', title: 'Chest of drawers', roles: ['dresser'], grows: CUPBOARD },
  nightstand: { is: 'a small chest or table beside a bed', title: 'Nightstand', roles: ['nightstand'], grows: { width: [0.8, 1.5], height: [0.85, 1.3] } },
  shoecabinet: { is: 'a narrow cabinet for shoes', title: 'Shoe cabinet', roles: ['dresser'], grows: CUPBOARD },
  desk: { is: 'a desk to write at', title: 'Desk', roles: ['desk'], grows: { width: [0.75, 1.5], depth: [0.8, 1.35], height: [0.9, 1.1] } },
  table: { is: 'a table to eat at', title: 'Table', roles: ['table'], grows: TABLE },
  coffeetable: { is: 'a low table in front of a sofa', title: 'Coffee table', roles: ['coffeetable'], grows: TABLE },
  sidetable: { is: 'a small table beside a seat', title: 'Side table', roles: ['coffeetable'], grows: TABLE },
  console: { is: 'a narrow table along a wall', title: 'Console table', roles: ['table'], grows: TABLE },
  bench: { is: 'a bench to sit on', title: 'Bench', roles: ['bench'], grows: { width: [0.7, 1.6] } },
  chair: { is: 'a chair without arms, or a plain one for a table', title: 'Chair', roles: ['chair'], grows: { width: [0.85, 1.2] } },
  armchair: { is: 'a large upholstered chair with arms', title: 'Armchair', roles: ['armchair'], grows: { width: [0.85, 1.25] } },
  sofa: { is: 'a sofa or a couch', title: 'Sofa', roles: ['sofa'], grows: { width: [0.75, 1.4] } },
  stool: { is: 'a stool to sit on, also a high one for a bar', title: 'Stool', roles: ['stool'], grows: { height: [0.8, 1.25] } },
  ottoman: { is: 'an upholstered block for feet, without a back', title: 'Ottoman', roles: ['stool'], grows: { width: [0.75, 1.5], depth: [0.75, 1.5] } },
  bed: { is: 'a bed', title: 'Bed', roles: ['bed'], grows: { width: [0.8, 1.4] } },
  headboard: { is: 'a headboard by itself, without a bed', title: 'Headboard', roles: [], grows: { width: [0.7, 1.4], height: [0.8, 1.2] } },
  mirror: { is: 'a mirror', title: 'Mirror', roles: ['mirror'], grows: { width: [0.7, 1.4], height: [0.7, 1.4] } },
  floorlamp: { is: 'a lamp that stands on the floor', title: 'Floor lamp', roles: ['floorlamp'], grows: { height: [0.8, 1.2] } },
  tablelamp: { is: 'a lamp for a table', title: 'Table lamp', roles: ['tablelamp'], grows: { height: [0.8, 1.3] } },
  pendant: { is: 'a lamp that hangs from the ceiling or on a wall', title: 'Lamp', roles: ['pendant'], grows: {} },
  coatrack: { is: 'a stand or a rail for clothes', title: 'Coat rack', roles: ['coatrack'], grows: { width: [0.7, 1.5], height: [0.85, 1.15] } },
  planter: { is: 'a pot or a stand for plants', title: 'Planter', roles: ['plant'], grows: { width: [0.7, 1.5], height: [0.7, 1.4] } },
  vase: { is: 'a vase, a bowl or an ornament', title: 'Vase', roles: ['vase'], grows: {} },
  other: { is: 'none of these', title: 'Piece', roles: [], grows: { width: [0.75, 1.4] } },
} as const satisfies Record<string, Furniture> // prettier-ignore
export type FurnitureName = keyof typeof FURNITURE
export const furnitureOf = (name: FurnitureName): Furniture => FURNITURE[name]

/** What a part can be. */
export const PARTS = {
  drawer: 'the front of a drawer that pulls out',
  door: 'a door that swings open on hinges at its side, or a part of it',
  flap: 'a front that tips down or up, hinged at its lower or upper edge',
  handle: 'a handle, a knob or a grip',
  shelf: 'a board inside or below that things stand on',
  top: 'the top of a table, a desk or a cabinet',
  side: 'a side wall, or an outer upright',
  back: 'a wall at the back',
  body: 'the whole closed box of a cabinet, or its bottom',
  leg: 'a leg or a foot',
  rail: 'a bar or a board that holds legs or sides together',
  plinth: 'the base at the floor',
  seat: 'the part or cushion one sits on',
  backrest: 'the part or cushion one leans against',
  armrest: 'an arm of a seat',
  mattress: 'a mattress',
  headboard: 'the board at the head or the foot of a bed',
  shade: 'the shade of a lamp',
  bulb: 'a light bulb',
  pole: 'a pole, a stem or a cord',
  pane: 'a pane of glass or of a mirror',
  frame: 'a frame around something',
  trim: 'a strip, an edge or a fitting without a use of its own',
} as const
export type PartName = keyof typeof PARTS

export const STUFFS = {
  wood: 'wood, or a board with a visible grain of wood',
  painted: 'painted, lacquered or plastic in one plain color, no grain',
  metal: 'metal',
  fabric: 'fabric or upholstery',
  leather: 'leather',
  glass: 'clear glass',
  mirror: 'a mirror',
  marble: 'marble or stone',
  wicker: 'woven rattan, rope or wicker',
} as const
export type Stuff = keyof typeof STUFFS

export const LOOKS = {
  modern: 'plain and straight',
  classic: 'turned legs, mouldings, tufts',
  rustic: 'rough or reclaimed wood, farmhouse',
  midcentury: 'tapered or slanted legs, 1950s',
  industrial: 'a dark metal frame with wood',
} as const
export type LookName = keyof typeof LOOKS
