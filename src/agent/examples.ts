/** Names and sentences in what the agent is told: it writes such ones itself, in the language of the examples. */
export interface Examples {
  /** A word as dictation hears it, and what was meant. */
  misheard: [heard: string, meant: string]
  /** How someone begins who wants something noted. */
  remember: string
  /** A designed piece, and a room. */
  sewingTable: string
  livingRoom: string
  /** How the parts of a piece are called, … */
  parts: string[]
  /** … and the controls. */
  controls: string[]
  /** The words in the program that builds a stool. */
  stool: Record<'name' | 'height' | 'width' | 'seat' | 'leg' | 'rung' | 'cushion' | 'fabric', string>
  /** A color in a pattern, and what patterns are called. */
  blossoms: string
  patterns: string[]
  /** Carrying a sofa: outside the front door, through it, on its end, into the living room. */
  carrying: [string, string, string, string]
  /** Said in a film while the camera flies to the front door. */
  comeIn: string
}

export const ENGLISH_EXAMPLES: Examples = {
  misheard: ['bird cows', 'birdhouse'],
  remember: 'remember that …',
  sewingTable: "Grandma's sewing table",
  livingRoom: 'Living room',
  parts: ['seat', 'front-leg', 'rung-1'],
  controls: ['Width', 'Height', 'Rungs', 'Fabric', 'Cushion'],
  stool: {
    name: 'Stool',
    height: 'Height',
    width: 'Width',
    seat: 'Seat',
    leg: 'Leg',
    rung: 'Rung',
    cushion: 'Cushion',
    fabric: 'Fabric',
  },
  blossoms: 'blossoms',
  patterns: ['Rose wallpaper', 'Kitchen tiles'],
  carrying: [
    'Lengthwise to the front door',
    'Through the front door',
    'Stand it on its end',
    'Through the door into the living room',
  ],
  comeIn: 'Come in',
}
