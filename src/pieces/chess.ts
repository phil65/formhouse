/** Written by `bun scripts/pieces.ts` from pieces/. */
import type { Options } from '../sandbox/options.js'

export const options: Options = {
  square: {
    type: 'number',
    minimum: 0.04,
    maximum: 0.3,
    multipleOf: 0.005,
    default: 0.055,
    description: 'Side of one square',
  },
  position: {
    type: 'string',
    enum: ['start', 'opening', 'ending'],
    default: 'start',
  },
  wood: {
    type: 'string',
    means: 'color',
    format: 'color',
    default: '#b38a5e',
    description: 'Frame and dark squares',
  },
  soft: {
    type: 'string',
    format: 'color',
    default: '#e6dac4',
    description: 'Light squares',
  },
  white: {
    type: 'string',
    format: 'color',
    default: '#fff3ce',
    description: 'Light men',
  },
  black: {
    type: 'string',
    format: 'color',
    default: '#3b2723',
    description: 'Dark men',
  },
}

const text: string = `import type { Dice, OptionsOf, P3, Where } from 'formhouse/piece'

export const meta = {
  about: 'An inlaid chessboard with turned men at the start, in the Spanish opening or in a rook ending',
  roles: ['play', 'ornament'],
  tags: ['wood', 'elegant'],
} as const

export const options = {
  square: { type: 'number', minimum: 0.04, maximum: 0.3, multipleOf: 0.005, default: 0.055, description: 'Side of one square' },
  position: { type: 'string', enum: ['start','opening','ending'], default: 'start' },
  wood: { type: 'string', means: 'color', format: 'color', default: '#b38a5e', description: 'Frame and dark squares' },
  soft: { type: 'string', format: 'color', default: '#e6dac4', description: 'Light squares' },
  white: { type: 'string', format: 'color', default: '#fff3ce', description: 'Light men' },
  black: { type: 'string', format: 'color', default: '#3b2723', description: 'Dark men' },
} as const

// From the first rank up. White has the capital letters.
const RANKS = {
  start: ['RNBQKBNR','PPPPPPPP','','','','','pppppppp','rnbqkbnr'],
  opening: ['RNBQK..R','PPPP.PPP','.....N..','B...P...','....p...','p.n..n..','.ppp.ppp','r.bqkb.r'],
  ending: ['','.....PPP','...R.K..','P.......','......p.','.p..k..p','.....p..','..r.....'],
}

export default function chess(_: Where, _dice: Dice, set: OptionsOf<typeof options>) {
  const { square: s, position } = set
  const wood = 'wood:' + set.wood
  const man = (letter: string, file: number, rank: number) => {
    const kind = letter.toLowerCase(), light = letter !== kind
    const surface = 'wood:' + (light ? set.white : set.black)
    const pawn = kind === 'p', rook = kind === 'r', knight = kind === 'n', king = kind === 'k'
    const h = s*(pawn || knight ? 0.59 : rook ? 0.78 : king ? 1.34 : kind === 'q' ? 1.22 : 0.93)
    const w = s*(pawn ? 0.56 : 0.7)
    const name = ['pawn','rook','knight','bishop','queen','king']['prnbqk'.indexOf(kind)]
    return group((light ? 'white ' : 'black ') + name + ' ' + 'abcdefgh'[file] + (rank+1), {
      at: [(file-3.5)*s,(rank-3.5)*s,0.42*s], rotate: light ? 0 : 180, parts: [
        part('base', { shape: 'turned', size: [w,w,h], surface,
          profile: [[0.92,0],[1,0.1],[0.92,0.18],[0.74,0.22],[0.78,0.28],[0.51,0.41],[0.35,0.73],[0.39,0.82],[0.73,0.91],[0.63,1]] }),
        knight ? part('horse', { shape: 'outline', thick: 0.33*s, rotate: 90, surface, at: [0,0,h],
          outline: [[-0.25,0],[0.16,0],[0.07,0.28],[0.31,0.22],[0.39,0.36],[0.11,0.58],[0.04,0.76],
            [-0.05,0.63],[-0.22,0.5],[-0.31,0.23]].map(([x,z]) => [x!*s,z!*s]), bevel: 0.035*s })
        : rook ? [
          part('tower', { shape: 'cylinder', size: [0.55*s,0.55*s,0.16*s], at: [0,0,h], surface }),
          part('battlement', { shape: 'box', size: [0.15*s,0.11*s,0.11*s], at: [0,0.207*s,h+0.16*s],
            repeat: { count: 6, around: 'z' }, surface }),
        ] : king ? [
          part('upright', { shape: 'box', size: [0.098*s,0.112*s,0.39*s], at: [0,0,h], surface }),
          part('arms', { shape: 'box', size: [0.34*s,0.11*s,0.092*s], at: [0,0,h+0.17*s], surface }),
        ] : kind === 'q' ? [
          part('crown', { shape: 'cylinder', size: [0.26*s,0.26*s,0.218*s], top: 1.98, at: [0,0,h], surface }),
          part('pearl', { shape: 'sphere', size: [0.17*s,0.17*s,0.17*s], at: [0,0,h+0.207*s], surface }),
        ] : part('head', { shape: 'sphere', size: [0.41*s,0.41*s,(pawn ? 0.41 : 0.56)*s], at: [0,0,h-0.02*s], surface,
          ...(!pawn && { cut: [{ shape: 'box' as const, size: [0.075*s,0.52*s,0.37*s], at: [-0.04*s,0,h+0.23*s] as P3, rotate: [0,34,0] as P3 }] }) }),
      ],
    })
  }
  return {
    name: 'Chessboard',
    parts: [
      part('board', { shape: 'box', size: [8.8*s,8.8*s,0.36*s], bevel: 0.06*s, surface: wood }),
      part('border', { shape: 'outline', outline: [[-4.3*s,-4.3*s],[4.3*s,-4.3*s],[4.3*s,4.3*s],[-4.3*s,4.3*s]],
        holes: [[[-4*s,-4*s],[4*s,-4*s],[4*s,4*s],[-4*s,4*s]]], thick: 0.06*s, flat: true, at: [0,0,0.36*s], surface: wood }),
      Array.from({ length: 8 }, (_,rank) => [0,1].map(file => part('rank '+rank+' tile '+file, {
        shape: 'box', size: [s,s,0.06*s], at: [(file-3.5)*s,(rank-3.5)*s,0.36*s],
        repeat: { count: 4, step: [2*s,0,0] }, surface: (rank+file)%2 ? 'wood:'+set.soft : wood,
      }))),
      RANKS[position].map((row,rank) => row.split('').map((letter,file) => letter!=='.' && man(letter,file,rank))),
    ],
  }
}
`

export default text
