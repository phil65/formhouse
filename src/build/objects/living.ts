/** Seats, tables, beds and cupboards. */
import { restHeight } from '../../house/catalog.js'
import type { Surface } from '../../house/schema.js'
import { parseColor } from '../materials.js'
import { blend, BRASS, type Builder, DARK, grid, type Kit, shade, type Skin, spread, type V3 } from './kit.js'

const LINEN = '#f6f2ea'

/** Cushioned seats side by side between two arms; an armchair is a couch for one with high wings. */
function couch(k: Kit, options: { wings: boolean; feet: Surface; cushions: Surface }): void {
  const { w, d, h, surface } = k
  const { wings, feet, cushions } = options
  const arm = Math.min(0.2, w * 0.17)
  const seat = h * 0.5
  const floor = 0.1
  const inner = w - 2 * arm
  const back = Math.min(0.24, d * 0.27)
  const light = shade(surface, 1.06)
  const fabric = (color: string) => (parseColor(surface) && !k.isPhoto(surface) ? color : surface)

  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) k.rod(feet, 0.016, 0.026, floor + 0.02, [x * (w / 2 - 0.09), 0, z * (d / 2 - 0.09)])
  }
  k.box(surface, [w - 0.04, seat * 0.42, d - 0.05], [0, floor, -0.01], { r: 0.04 })
  // The back leans a little.
  k.soft(surface, [w - arm * 0.9, h - floor - 0.05, back], [0, floor + 0.05, -d / 2 + back / 2 + 0.01], { n: 8 })
  for (const x of [-1, 1]) {
    const at = x * (w / 2 - arm / 2)
    k.soft(surface, [arm, h * 0.68 - floor, d - 0.06], [at, floor, -0.01], { n: 7, fine: 5 })
    if (wings) k.soft(surface, [arm * 0.75, h * 0.52, d * 0.42], [at * 0.98, h * 0.45, -d / 2 + d * 0.23], { n: 5 })
  }
  const seats = Math.max(1, Math.round(inner / 0.68))
  const each = inner / seats
  const depth = d - back - 0.03
  for (const x of spread(seats, -inner / 2 + each / 2, inner / 2 - each / 2)) {
    k.soft(fabric(light), [each - 0.006, seat * 0.42, depth], [x, floor + seat * 0.4, d / 2 - depth / 2 - 0.01], {
      n: 7,
      fine: 5,
    })
    if (!wings) {
      k.soft(fabric(light), [each - 0.02, h * 0.42, 0.18], [x, seat * 0.92, -d / 2 + back + 0.05], {
        rot: [-0.16, 0, 0],
        n: 5,
      })
    }
  }
  const pillow = Math.min(0.42, each * 0.7)
  const front = -d / 2 + back + (wings ? 0.1 : 0.2)
  const turns = seats > 1 ? [-1, 1] : [0]
  for (const x of turns) {
    k.soft(cushions, [pillow, pillow, 0.15], [x * (inner / 2 - pillow * 0.5), seat * 0.95, front], {
      rot: [-0.32, x * -0.22, x * 0.1],
      n: 3.6,
      fine: 5,
    })
  }
  if (seats > 2) {
    k.soft(
      blend(cushions, surface, 0.45),
      [pillow * 0.9, pillow * 0.9, 0.14],
      [inner / 2 - pillow * 1.15, seat * 0.95, front + 0.07],
      {
        rot: [-0.36, 0.15, -0.12],
        n: 3.6,
        fine: 5,
      },
    )
  }
}

/** Tapered legs; more than two pairs under a long top. */
function legs(k: Kit, skin: Skin, w: number, d: number, h: number, thick: number): void {
  const pairs = Math.max(2, Math.ceil(w / 2.6) + 1)
  for (const x of spread(pairs, -w / 2 + thick, w / 2 - thick)) {
    for (const z of [-1, 1]) k.box(skin, [thick, h, thick], [x, 0, z * (d / 2 - thick)], { r: 0.008 })
  }
}

/** A chair, its cushion at the height where things stand on it; also used around the garden table. */
export function chair(k: Kit, [w, d, h]: V3, wood: Surface, cushion: Surface | undefined): void {
  const seat = restHeight('chair', h) - 0.04
  const post = 0.035
  const x = w / 2 - post * 0.8
  const lean = 0.07
  for (const side of [-1, 1]) {
    k.box(wood, [post, seat, post], [side * x, 0, d / 2 - post], { r: 0.007 })
    k.box(wood, [post, seat, post], [side * x, 0, -d / 2 + post + lean], { r: 0.007 })
    const length = h - seat + 0.01
    k.box(wood, [post, length, post * 0.8], [side * x, seat - 0.02, -d / 2 + post + lean], {
      r: 0.007,
      rot: [-Math.atan(lean / length), 0, 0],
    })
    k.box(wood, [0.02, 0.03, d - 0.14], [side * x, seat * 0.42, 0.02])
  }
  k.box(wood, [w, 0.032, d - lean - 0.01], [0, seat - 0.032, lean / 2], { r: 0.012 })
  if (cushion) k.soft(cushion, [w - 0.05, 0.045, d - lean - 0.06], [0, seat - 0.004, lean / 2 + 0.005], { n: 8 })
  for (const t of [0.42, 0.66, 0.9]) {
    const y = seat + (h - seat) * t - 0.035
    k.box(wood, [2 * x, t > 0.8 ? 0.075 : 0.045, 0.018], [0, y, -d / 2 + post + lean * (1 - t)], { r: 0.006 })
  }
}

/** Drawer or door fronts with a knob each. */
function front(
  k: Kit,
  skin: Skin,
  [w, h]: [number, number],
  at: V3,
  knob: { skin: Skin; at: [number, number] }[],
): void {
  k.box(skin, [w - 0.008, h - 0.008, 0.02], [at[0], at[1] + 0.004, at[2]], { r: 0.006 })
  for (const { skin: metal, at: place } of knob) {
    k.ball(metal, 0.014, [at[0] + place[0], at[1] + place[1], at[2] + 0.022], { fine: 8 })
  }
}

export const LIVING: Record<string, Builder> = {
  sofa: (k) => couch(k, { wings: false, feet: '#5b4030', cushions: k.accent }),

  armchair: (k) => couch(k, { wings: true, feet: k.accent, cushions: '#eadfca' }),

  coffeetable(k) {
    const { w, d, h, surface } = k
    k.box(surface, [w, 0.035, d], [0, h - 0.035, 0], { r: 0.014 })
    legs(k, surface, w - 0.04, d - 0.04, h - 0.03, 0.04)
    k.box(surface, [w - 0.12, 0.018, d - 0.12], [0, h * 0.3, 0], { r: 0.006 })
    const shelf = h * 0.3 + 0.018
    k.box('#c65b46', [0.22, 0.012, 0.29], [-w * 0.2, shelf, 0.02], { rot: [0, 0.3, 0] })
    k.box('#e9e2d2', [0.21, 0.012, 0.28], [-w * 0.2, shelf + 0.012, 0.01], { rot: [0, 0.05, 0] })
    k.box('#5f8ca3', [0.2, 0.03, 0.15], [w * 0.2, shelf, 0], { rot: [0, -0.2, 0] })
  },

  table(k) {
    const { w, d, h, surface } = k
    k.box(surface, [w, 0.036, d], [0, h - 0.036, 0], { r: 0.014 })
    const [x, z] = [w - 0.16, d - 0.16]
    for (const side of [-1, 1]) {
      k.box(surface, [x, 0.08, 0.02], [0, h - 0.114, (side * z) / 2])
      k.box(surface, [0.02, 0.08, z], [(side * x) / 2, h - 0.114, 0])
    }
    legs(k, surface, w - 0.09, d - 0.09, h - 0.03, 0.065)
  },

  roundtable(k) {
    const { w, d, h, surface } = k
    const r = w / 2
    const stretch: [number, number] = [1, d / w]
    const edge: [number, number][] = [
      [0, h - 0.036],
      [r - 0.03, h - 0.036],
      [r - 0.004, h - 0.026],
      [r, h - 0.016],
      [r - 0.005, h - 0.004],
      [r - 0.018, h],
      [0, h],
    ]
    k.lathe(surface, edge, [0, 0, 0], { sides: 40, stretch })
    k.lathe(
      surface,
      [
        [0, h * 0.13],
        [0.07, h * 0.14],
        [0.055, h * 0.3],
        [0.075, h * 0.42],
        [0.045, h * 0.62],
        [0.06, h - 0.1],
        [0.13, h - 0.03],
      ],
      [0, 0, 0],
      { sides: 14 },
    )
    const reach = Math.min(r, d / 2) * 0.68
    // From the column down into the feet.
    const [high, low] = [h * 0.2, 0.02]
    const slope = Math.atan((high - low) / reach)
    for (let i = 0; i < 4; i++) {
      k.place([0, 0, 0], (i * Math.PI) / 2 + Math.PI / 4, () => {
        k.box(surface, [0.05, 0.05, reach / Math.cos(slope)], [0, (high + low) / 2, reach / 2 - 0.02], {
          r: 0.015,
          rot: [slope, 0, 0],
        })
        k.soft(surface, [0.07, 0.05, 0.1], [0, 0, reach - 0.02], { n: 4, fine: 3 })
      })
    }
  },

  chair: (k) => chair(k, [k.w, k.d, k.h], k.surface, k.accent),

  bed(k) {
    const { w, d, h, surface, accent } = k
    const top = restHeight('bed', h)
    k.box(surface, [w, h - 0.12, 0.05], [0, 0.12, -d / 2 + 0.025], { r: 0.02 })
    k.box(surface, [w, 0.06, 0.07], [0, h - 0.06, -d / 2 + 0.035], { r: 0.025 })
    k.box(surface, [w, top * 0.36, 0.045], [0, 0.14, d / 2 - 0.0225], { r: 0.015 })
    for (const x of [-1, 1]) {
      k.box(surface, [0.035, top * 0.3, d - 0.06], [x * (w / 2 - 0.0175), 0.15, 0], { r: 0.01 })
      for (const z of [-1, 1])
        k.box(surface, [0.06, 0.16, 0.06], [x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03)], { r: 0.01 })
    }
    const [mw, md] = [w - 0.08, d - 0.12]
    k.box(LINEN, [mw, top - 0.2, md], [0, 0.17, 0], { r: 0.06 })
    // The blanket hangs over the sides a little; its fold shows the linen.
    const cover = md * 0.68
    const blanket = [0, top - 0.115, md / 2 - cover / 2 + 0.005] as V3
    k.box(accent, [mw + 0.03, 0.12, cover], blanket, { r: 0.05 })
    k.box(blend(accent, LINEN, 0.7), [mw + 0.035, 0.05, 0.24], [0, top - 0.032, blanket[2] - cover / 2 + 0.1], {
      r: 0.024,
    })
    if (w > 0.75)
      k.box(blend(accent, DARK, 0.3), [mw + 0.036, 0.04, 0.38], [0, top - 0.026, d / 2 - 0.42], { r: 0.018 })
    const pillows = w >= 1.3 ? 2 : 1
    const each = Math.min(0.72, (mw - 0.04) / pillows)
    for (const x of spread(pillows, (-(pillows - 1) * mw) / 4, ((pillows - 1) * mw) / 4)) {
      const y = Math.min(top - 0.06, h - 0.3)
      k.soft(LINEN, [each - 0.03, 0.17, 0.42], [x, y, -d / 2 + 0.31], { n: 3.4, fine: 5, rot: [0.22, 0, 0] })
    }
  },

  wardrobe(k) {
    const { w, d, h, surface, accent } = k
    k.box(shade(surface, 0.7), [w - 0.06, 0.07, d - 0.06], [0, 0, -0.01])
    k.box(surface, [w - 0.02, h - 0.12, d - 0.03], [0, 0.07, -0.015], { r: 0.008 })
    k.box(accent, [w, 0.05, d], [0, h - 0.05, 0], { r: 0.012 })
    k.box(accent, [w, 0.03, d - 0.01], [0, 0.06, -0.005], { r: 0.01 })
    const doors = Math.max(1, Math.round(w / 0.5))
    const each = (w - 0.03) / doors
    const z = d / 2 - 0.03
    const tall = h - 0.15
    spread(doors, -w / 2 + 0.015 + each / 2, w / 2 - 0.015 - each / 2).forEach((x, i) => {
      k.box(surface, [each - 0.01, tall, 0.022], [x, 0.095, z + 0.011], { r: 0.006 })
      // Raised panels.
      for (const [y, part] of [
        [0.06, 0.52],
        [0.64, 0.3],
      ] as const) {
        k.box(shade(surface, 1.03), [each - 0.13, tall * part, 0.012], [x, 0.095 + tall * y, z + 0.024], { r: 0.006 })
      }
      const side = doors === 1 ? 1 : i % 2 === 0 ? 1 : -1
      k.box(accent, [0.014, 0.14, 0.016], [x + side * (each / 2 - 0.032), h * 0.46, z + 0.034], { r: 0.006 })
    })
  },

  dresser(k) {
    const { w, d, h, surface } = k
    const leg = 0.12
    k.box(surface, [w, 0.03, d], [0, h - 0.03, 0], { r: 0.012 })
    k.box(surface, [w - 0.04, h - leg - 0.03, d - 0.04], [0, leg, -0.01], { r: 0.008 })
    for (const x of [-1, 1]) {
      for (const z of [-1, 1]) k.rod(surface, 0.014, 0.024, leg, [x * (w / 2 - 0.07), 0, z * (d / 2 - 0.07)])
    }
    const [columns, rows] = grid([w, h - leg], [0.65, 0.24], 320)
    const [cw, ch] = [(w - 0.06) / columns, (h - leg - 0.05) / rows]
    for (const x of spread(columns, -w / 2 + 0.03 + cw / 2, w / 2 - 0.03 - cw / 2)) {
      for (let row = 0; row < rows; row++) {
        const knobs = cw > 0.4 ? [-cw * 0.24, cw * 0.24] : [0]
        front(
          k,
          surface,
          [cw - 0.006, ch - 0.006],
          [x, leg + 0.012 + row * ch, d / 2 - 0.024],
          [...knobs.map((at) => ({ skin: BRASS, at: [at, ch / 2] as [number, number] }))],
        )
      }
    }
  },

  shelf(k) {
    const { w, d, h, surface } = k
    const board = 0.022
    const [sections, rows] = grid([w, h - 0.07], [1.1, 0.34], 160)
    for (const x of spread(sections + 1, -w / 2 + board / 2, w / 2 - board / 2)) {
      k.box(surface, [board, h, d], [x, 0, 0], { r: 0.003 })
    }
    k.box(shade(surface, 0.72), [w - 0.02, h - 0.05, 0.01], [0, 0.04, -d / 2 + 0.008])
    k.box(surface, [w - 0.02, 0.05, 0.02], [0, 0, d / 2 - 0.03])
    const gap = (h - 0.05 - board) / rows
    const inner = (w - board * (sections + 1)) / sections
    const thicker = Math.max(1, inner / 1.7)
    for (let row = 0; row <= rows; row++) k.box(surface, [w - board, board, d - 0.004], [0, 0.05 + row * gap, 0])
    for (let section = 0; section < sections; section++) {
      const left = -w / 2 + board + section * (inner + board)
      for (let row = 0; row < rows; row++) {
        const y = 0.05 + board + row * gap
        books(k, left + 0.008, left + inner - 0.008, y, gap - board - 0.02, d - 0.05, row + section, false, thicker)
      }
    }
  },

  desk(k) {
    const { w, d, h, surface } = k
    k.box(surface, [w, 0.032, d], [0, h - 0.032, 0], { r: 0.012 })
    const chest = Math.min(0.42, w * 0.32)
    const x = w / 2 - chest / 2 - 0.03
    k.box(surface, [chest, h - 0.12, d - 0.08], [x, 0.09, -0.01], { r: 0.008 })
    for (const side of [-1, 1]) {
      for (const z of [-1, 1])
        k.box(surface, [0.035, 0.1, 0.035], [x + side * (chest / 2 - 0.03), 0, z * (d / 2 - 0.08)])
      k.box(surface, [0.045, h - 0.03, 0.045], [-w / 2 + 0.06, 0, side * (d / 2 - 0.06)], { r: 0.008 })
    }
    const each = (h - 0.15) / 3
    for (let row = 0; row < 3; row++) {
      front(
        k,
        surface,
        [chest - 0.02, each],
        [x, 0.105 + row * each, d / 2 - 0.045],
        [{ skin: BRASS, at: [0, each / 2] }],
      )
    }
    const free = w - chest - 0.16
    k.box(surface, [free, h * 0.4, 0.018], [-w / 2 + 0.08 + free / 2, h * 0.52, -d / 2 + 0.06])
    k.box(surface, [free, 0.07, 0.018], [-w / 2 + 0.08 + free / 2, h - 0.1, d / 2 - 0.06], { r: 0.004 })
  },

  wallshelf(k) {
    const { w, d, h, surface } = k
    const y = Math.min(0.1, h * 0.3)
    k.box(surface, [w, 0.026, d], [0, y, 0], { r: 0.006 })
    for (const x of [-1, 1]) {
      const at = x * (w / 2 - 0.12)
      k.box(surface, [0.02, y, 0.022], [at, 0, -d / 2 + 0.011])
      k.bar(surface, [at, 0.012, -d / 2 + 0.02], [at, y, d / 2 - 0.05], 0.009)
    }
    const top = y + 0.026
    const room = h - top
    books(k, -w / 2 + 0.05, w * 0.12, top, room, Math.min(0.17, d - 0.05), 2, true)
    const pot = w / 2 - 0.13
    k.lathe(
      '#c26b45',
      [
        [0, 0],
        [0.03, 0],
        [0.042, room * 0.36],
        [0.036, room * 0.36],
        [0, room * 0.33],
      ],
      [pot, top, 0],
      { sides: 12 },
    )
    for (let i = 0; i < 7; i++) {
      const turn = i * 2.4
      k.ball(
        '#5e8f4e',
        [0.03, 0.028, 0.03],
        [pot + Math.sin(turn) * 0.032, top + room * (0.5 + (i % 3) * 0.11), Math.cos(turn) * 0.032],
        { fine: 6 },
      )
    }
  },
}

const SPINES = [
  '#b5483c',
  '#d98a4b',
  '#e2bd6b',
  '#5f8468',
  '#3f6c84',
  '#7d5570',
  '#e6dcc6',
  '#8b6b4f',
  '#34495a',
  '#a9b8a2',
]

/** A row of books from `left` to `right`, with a gap for something nice now and then; `by`: so much thicker than usual. */
function books(
  k: Kit,
  left: number,
  right: number,
  y: number,
  tall: number,
  deep: number,
  row: number,
  full = false,
  by = 1,
): void {
  let x = left
  const treat = full ? -1 : row % 3
  const end = treat === 1 ? right - Math.min(0.26, (right - left) * 0.35) : right
  while (x < end - 0.045 * by) {
    const thick = k.random(0.02, 0.042) * by
    const height = tall * k.random(0.68, 0.95)
    const depth = deep * k.random(0.72, 0.92)
    k.box(k.pick(SPINES), [thick - 0.002, height, depth], [x + thick / 2, y, -deep * 0.04 + (depth - deep) * 0.3])
    x += thick
    if (k.random() < 0.05) x += 0.03 * by
  }
  if (treat !== 1) return
  const middle = (end + right) / 2 + 0.01
  const size = Math.min(tall * 0.36, (right - end) * 0.4)
  if (row % 2) {
    // A vase.
    k.lathe(
      '#7fa6a8',
      [
        [0, 0],
        [size * 0.5, 0],
        [size * 0.85, size * 0.8],
        [size * 0.35, size * 1.6],
        [size * 0.5, size * 1.9],
      ],
      [middle, y, 0],
      {
        sides: 14,
      },
    )
  } else {
    // Lying books and a ball.
    k.box('#5f8468', [size * 2, 0.03, deep * 0.7], [middle, y, 0])
    k.box('#e6dcc6', [size * 1.8, 0.025, deep * 0.65], [middle, y + 0.03, 0], { rot: [0, 0.08, 0] })
    k.ball('#d98a4b', size * 0.62, [middle, y + 0.055 + size * 0.62, 0])
  }
}
