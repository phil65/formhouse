import { expect, test } from 'bun:test'
import { filmGuide, filmReport, readFilm, readStill, tryFilm } from '../src/agent/films'
import { createTools } from '../src/agent/tools'
import { blankHouse } from '../src/house/blank'
import { CURVES, eased, type Film, fits, rehearse } from '../src/house/film'
import { checkFilm, type Remark } from '../src/house/film-check'
import type { House, P3 } from '../src/house/schema'
import { HouseStore } from '../src/house/store'
import { testHouse } from './house'

const house = testHouse('en')
const read = (shots: unknown, options?: unknown) => readFilm(house, shots, options)
const played = (shots: unknown, options?: unknown) => rehearse(house, read(shots, options))
const remarks = (shots: unknown, options?: unknown) => tryFilm(house, read(shots, options)).remarks
const kinds = (list: Remark[]) => [...new Set(list.map((one) => one.kind))]
const near = (a: P3, b: P3) => expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.01)

test('easing', () => {
  for (const curve of Object.values(CURVES)) expect([eased(curve, 0), eased(curve, 1)]).toEqual([0, 1])
  expect(eased(CURVES.linear!, 0.3)).toBe(0.3)
  expect(eased(CURVES.in!, 0.25)).toBeLessThan(0.2)
  expect(eased(CURVES.out!, 0.25)).toBeGreaterThan(0.3)
  expect(eased(CURVES['in-out']!, 0.5)).toBeCloseTo(0.5, 3)
  // A little too far and back.
  expect(eased([0.3, 1.5, 0.6, 1], 0.6)).toBeGreaterThan(1)
})

test('the camera is at its keys when they say, and stays there', () => {
  const film = played([
    { at: [6, 1, 1.6], look: 'north' },
    { at: [6, 3, 1.6], seconds: 2, hold: 1 },
    { at: [6, 6, 1.6], seconds: 3 },
  ])
  expect(film.seconds).toBe(6)
  near(film.eyeAt(0, 0).at, [6, 1, 1.6])
  near(film.eyeAt(0, 2).at, [6, 3, 1.6])
  near(film.eyeAt(0, 2.9).at, [6, 3, 1.6])
  near(film.eyeAt(0, 6).at, [6, 6, 1.6])
  expect(film.eyeAt(0, 4).yaw).toBeCloseTo(0, 6)
})

test('the way through the keys is smooth and never swings out over them', () => {
  const film = played([
    { at: [1, 1, 1.6], look: 'fireplace' },
    { at: [4, 1, 1.6], seconds: 3 },
    { at: [4, 6, 1.6], seconds: 5 },
    { at: [2, 6, 1.2], seconds: 2 },
  ])
  let last = film.eyeAt(0, 0)
  let speed = 0
  for (let time = 0.05; time <= film.seconds; time += 0.05) {
    const eye = film.eyeAt(0, time)
    expect(eye.at[0]).toBeWithin(1 - 1e-6, 4 + 1e-6)
    expect(eye.at[1]).toBeWithin(1 - 1e-6, 6 + 1e-6)
    expect(eye.at[2]).toBeWithin(1.2 - 1e-6, 1.6 + 1e-6)
    const now = Math.hypot(eye.at[0] - last.at[0], eye.at[1] - last.at[1], eye.at[2] - last.at[2]) / 0.05
    expect(Math.abs(now - speed)).toBeLessThan(0.35)
    expect(Math.abs(eye.yaw - last.yaw)).toBeLessThan(0.1)
    ;[last, speed] = [eye, now]
  }
})

test('orbit goes around what it looks at', () => {
  const film = played([
    { focus: 'house', from: 'south', distance: 20, height: 8 },
    { orbit: 90, seconds: 6 },
  ])
  const { middle } = { middle: film.eyeAt(0, 0) }
  const [start, half, end] = [0, 3, 6].map((time) => film.eyeAt(0, time).at) as [P3, P3, P3]
  const [cx, cy] = [middle.at[0], start[1] + 20]
  for (const [x, y] of [start, half, end]) expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(20, 1)
  // Counter-clockwise from the south is the east.
  expect(end[0]).toBeGreaterThan(cx + 19)
})

test('shots: cut, blend and fade', () => {
  const room = {
    keys: [
      { at: [4, 2, 1.5], look: 'fireplace' },
      { at: [3.6, 3, 1.5], seconds: 4 },
    ],
  }
  const film = played([room, { ...room, blend: 1 }, { ...room, fade: 2, say: 'At home' }], { out: 1 })
  expect(film.shots.map(({ from }) => from)).toEqual([0, 3, 7])
  expect(film.seconds).toBe(11)
  expect(film.viewAt(3.5)).toMatchObject({ shot: 1, before: { shot: 0, left: 0.5 }, black: 0 })
  expect(film.viewAt(5)).toEqual({ shot: 1, black: 0 })
  expect(film.viewAt(7).black).toBe(1)
  expect(film.viewAt(6.5).black).toBeCloseTo(0.5)
  expect(film.viewAt(11).black).toBe(1)
  expect([film.wordsAt(5), film.wordsAt(9)]).toEqual([undefined, 'At home'])
  // Each sentence can be read, also the one of the key it begins with.
  const spoken = played([
    [
      { at: [2, 2], say: 'a' },
      { at: [3, 2], seconds: 1, say: 'b' },
      { at: [4, 2], seconds: 6 },
    ],
  ])
  expect([0, 2, 2.5, 4, 5].map(spoken.wordsAt)).toEqual(['a', 'a', 'b', 'b', undefined])
})

test('two long blends one after the other: no shot is gone from one picture to the next', () => {
  const from = (side: string) => ({ focus: 'house', from: side, seconds: 2 })
  const film = played([
    [from('south')],
    { blend: 1.5, keys: [from('east')] },
    { blend: 1.5, keys: [from('north')] },
    { blend: 0.5, keys: [from('west')] },
  ])
  const shares = (time: number) => {
    const { shot, before } = film.viewAt(time)
    return film.shots.map((_, i) => (i === shot ? 1 - (before?.left ?? 0) : i === before?.shot ? before.left : 0))
  }
  for (let time = 0.01; time <= film.seconds; time += 0.01) {
    const last = shares(time - 0.01)
    for (const [i, share] of shares(time).entries()) expect(Math.abs(share - last[i]!)).toBeLessThan(0.05)
  }
  // Both get as much of the shot between them; what fits stays as it was asked for.
  expect(film.shots.map(({ enter }) => enter.seconds)).toEqual([0, 1, 1, 0.5])
})

test('things have keys of their own, one after the other in a group', () => {
  const shot = [
    { focus: 'house', from: 'south' },
    { orbit: 30, seconds: 10 },
  ]
  const film = played([shot], {
    things: [
      { what: ['chair-1', 'chair-2'], shot: 1, after: 2, from: { opacity: 0, up: 2 }, stagger: 1, ease: 'linear' },
      { what: 'main-roof', keys: [{ opacity: 1 }, { opacity: 0, seconds: 2, hold: 1 }, { opacity: 1, seconds: 2 }] },
      {
        what: 'scene',
        start: 0,
        keys: [{ sun: { month: 6, hour: 12 } }, { sun: { month: 6, hour: 22 }, seconds: 10 }],
        ease: 'linear',
      },
      { what: 'living-lamp', start: 5, seconds: 1, from: { on: false }, to: { on: true } },
    ],
  })
  const opacity = (id: string, time: number) => film.number(id, 'opacity', time, 1)
  // Before its time it is as it begins.
  expect([0, 2, 2.5, 3].map((time) => opacity('chair-1', time))).toEqual([0, 0, 0.5, 1])
  expect([2.5, 3.5, 9].map((time) => opacity('chair-2', time))).toEqual([0, 0.5, 1])
  expect(film.shifted('chair-1', 2.5)).toEqual([0, 0, 1])
  expect([0, 2, 3, 5, 9].map((time) => opacity('main-roof', time))).toEqual([1, 0, 0, 1, 1])
  // What is on a roof goes with it.
  expect(opacity('chimney', 2.5)).toBe(0)
  expect(film.sunAt(5)).toEqual({ month: 6, hour: 17 })
  expect(film.between('living-lamp', 'on', 5.5)).toMatchObject({ a: false, b: true })
  expect(opacity('sofa', 3)).toBe(1)
})

test('a wall takes its windows and pictures along; groups by floor, room, type and kind', () => {
  const ids = (what: unknown) =>
    read([{ focus: 'house' }], { things: [{ what, to: { opacity: 0 } }] }).changes.flatMap((one) => [
      one.id,
      ...one.with,
    ])
  expect(ids('g-south').sort()).toEqual(
    ['front-door', 'g-south', 'kitchen-window', 'living-window-south', 'wreath'].sort(),
  )
  expect(ids({ room: 'living' })).toContain('sofa')
  expect(ids({ room: 'living' })).not.toContain('fridge')
  expect(ids('upper')).toEqual(expect.arrayContaining(['bedroom', 'u-hall-west', 'bedroom-door', 'double-bed']))
  expect(ids({ type: 'chair', floor: 'ground' })).not.toContain('craft-chair')
  expect(ids({ kind: 'roof' })).toContain('main-roof')
})

test('generous in reading', () => {
  // A room, a door, [x, y], one shot as a list of keys, everything in one object.
  const film = played({ shots: ['hall', { at: 'living-door' }, [3, 2]], things: { what: 'sofa', to: { opacity: 0 } } })
  expect(film.shots).toHaveLength(1)
  // At eye level: the ground floor lies a step above the ground.
  expect(film.eyeAt(0, 0).at[2]).toBeCloseTo(1.75)
  expect(film.eyeAt(0, film.seconds).at.slice(0, 2)).toEqual([3, 2])
  expect(film.film.changes.map(({ id }) => id)).toContain('sofa')
})

test('mistakes say what to write instead', () => {
  const wrong = (shots: unknown, options?: unknown) => () => read(shots, options)
  expect(wrong([])).toThrow()
  expect(wrong([{ at: 'kichen' }])).toThrow('did you mean "kitchen"')
  expect(wrong([[{ at: 'kitchen' }, { at: 'hall', ease: 'bouncy' }]])).toThrow('"in-out" or a cubic bezier')
  expect(wrong([[{ at: 'kitchen', angle: 3 }]])).toThrow('there is no "angle"')
  expect(wrong([{ focus: 'house', from: 'left' }])).toThrow('from is above or one of')
  const thing = (one: unknown) => wrong([{ focus: 'house' }], { things: [one] })
  expect(thing({ to: { opacity: 0 } })).toThrow('things 1: what')
  expect(thing({ what: 'sofa' })).toThrow('from: {…}')
  expect(thing({ what: 'sofa', to: { open: 1 } })).toThrow('no door')
  expect(thing({ what: 'wardrobe/lid', to: { open: 1 } })).toThrow('what opens on it is "wardrobe/door 1", ')
  expect(thing({ what: 'wardrobe/door 1', to: { opacity: 0 } })).toThrow('opacity belongs to {what: "wardrobe"}')
  expect(thing({ what: 'sofa/lid', to: { open: 1 } })).toThrow('sofa/lid')
  expect(thing({ what: 'sofa', to: { snowfall: 1 } })).toThrow('belongs to {what: "scene"}')
  expect(thing({ what: 'sofa', way: true })).toThrow('move(')
  for (const what of ['sofa', 'scene'])
    expect(
      wrong([[{ focus: 'house' }], [{ focus: 'kitchen' }]], { things: [{ what, shot: 1.5, to: { opacity: 0 } }] }),
    ).toThrow('shot is a whole number from 1 to 2')
  expect(thing({ what: 'sofa', shot: 3, to: { opacity: 0 } })).toThrow('shot')
})

test('one door of a wardrobe opens, and is seen where the wardrobe is', () => {
  const shots = [[{ focus: 'wardrobe', from: 'south' }, { seconds: 3 }]]
  const film = read(shots, { things: [{ what: 'wardrobe/door 1', to: { open: 1 } }] })
  expect(film.changes).toMatchObject([
    { id: 'wardrobe/door 1', steps: [{ values: { open: null } }, { values: { open: 1 } }] },
  ])
  expect(kinds(tryFilm(house, film).remarks)).not.toContain('unseen')
  expect(fits(house, film)).toBe(true)
  const low = { ...house, objects: house.objects.map((o) => (o.id === 'wardrobe' ? { ...o, type: 'bed' } : o)) }
  expect(fits(low, film)).toBe(false)
})

test('walls, windows, ceilings and the roof are in the way, doors and what is faded are not', () => {
  const through = [
    { at: [9, 2.6, 1.6], look: 'west' },
    { at: [6, 2.6, 1.6], seconds: 4 },
  ]
  const wall = remarks([through])
  expect(wall[0]).toMatchObject({ kind: 'wall', id: 'g-hall-east', shot: 0 })
  expect(filmReport(house, tryFilm(house, read([through]))).text).toContain('its door kitchen-door is at [7, ')
  const faded = { things: [{ what: 'g-hall-east', shot: 1, seconds: 0.5, to: { opacity: 0 } }] }
  expect(kinds(remarks([through], faded))).not.toContain('wall')
  const door = [
    { at: [8, 1.6, 1.6], look: 'west' },
    { at: [6, 1.6, 1.6], seconds: 3 },
  ]
  expect(remarks([door])).toEqual([])
  // It opens by itself, and shuts behind the camera.
  const open = played([[...door, { hold: 4 }]])
  const wide = (time: number) => {
    const { a, b, k } = open.between('kitchen-door', 'open', time)!
    return (a ?? 0) * (1 - k) + (b ?? 0) * k
  }
  expect([0, 1.3, 7].map(wide)).toEqual([0, 1, 0])
  expect(
    kinds(
      remarks([
        [
          { at: [8.4, -2, 1.6], look: 'north' },
          { at: [8.4, 2, 1.6], seconds: 4 },
        ],
      ]),
    ),
  ).toContain('window')
  expect(
    kinds(
      remarks([
        [
          { at: [2, 6, 1.6], look: 'north' },
          { at: [2, 6.1, 4.4], seconds: 4 },
        ],
      ]),
    ),
  ).toContain('ceiling')
  expect(
    kinds(
      remarks([
        [
          { at: [3, 3, 12], look: [3, 5, 0] },
          { at: [3, 3, 4.6], seconds: 5 },
        ],
      ]),
    ),
  ).toContain('roof')
})

test('too fast, turning too quickly, and what nobody sees', () => {
  const dash = remarks([
    [
      { at: [6, 1, 1.6], look: 'north' },
      { at: [6, 7, 1.6], seconds: 1.5 },
    ],
  ])
  expect(dash.find(({ kind }) => kind === 'fast')!.amount).toBeGreaterThan(3)
  // Outside, further away, the same is calm.
  expect(
    remarks([
      [
        { at: [-30, -25, 9], look: 'house' },
        { at: [-22, -28, 9], seconds: 2 },
      ],
    ]),
  ).toEqual([])
  const spin = remarks([
    [
      { at: [3, 4, 1.6], look: 'north' },
      { at: [3, 4.2, 1.6], look: [3.1, 0, 1.6], seconds: 1 },
    ],
  ])
  expect(kinds(spin)).toContain('turn')
  const hidden = remarks([
    [
      { at: [8.5, 3, 1.6], look: 'fireplace' },
      { at: [8.6, 3, 1.6], seconds: 3 },
    ],
  ])
  expect(hidden.find(({ kind }) => kind === 'hidden')).toMatchObject({ id: 'fireplace', by: 'g-hall-west' })
  // Under the eaves one sees the door well.
  expect(
    remarks([
      [
        { at: [5, -10, 2.2], look: 'front-door' },
        { at: [6, -4, 1.9], seconds: 6 },
      ],
    ]),
  ).toEqual([])
  const unseen = tryFilm(
    house,
    read(
      [
        [
          { at: [4, 2, 1.6], look: 'fireplace' },
          { at: [3.8, 2.4, 1.6], seconds: 4 },
        ],
      ],
      {
        things: [{ what: 'double-bed', shot: 1, to: { color: 'red' } }],
      },
    ),
  )
  expect(filmReport(house, unseen, [{ what: 'double-bed' }]).text).toContain('nobody sees things 1 (double-bed) change')
})

test('a long film of a whole house is read and checked quickly', () => {
  const shot = {
    keys: [
      { focus: 'house', from: 'south', height: 9 },
      ...Array.from({ length: 6 }, () => ({ orbit: 60, seconds: 6 })),
    ],
  }
  const start = performance.now()
  tryFilm(
    house,
    read([shot, { ...shot, blend: 1 }], { things: [{ what: 'house', from: { opacity: 0, up: 2 }, stagger: 0.05 }] }),
  )
  // A program has four seconds.
  expect(performance.now() - start).toBeLessThan(2500)
})

test('a film whose things are gone is no film of this house any more', () => {
  const film = read([[{ at: [4, 2], look: 'sofa' }]], { things: [{ what: 'cat', to: { opacity: 0 } }] })
  expect(fits(house, film)).toBe(true)
  const without = (id: string) => ({ ...house, objects: house.objects.filter((o) => o.id !== id) })
  expect([fits(without('sofa'), film), fits(without('cat'), film), fits(without('fridge'), film)]).toEqual([
    false,
    false,
    true,
  ])
})

test('film() in a program: a guide, what is wrong, stills, and the house stays as it is', async () => {
  const store = new HouseStore({ original: house })
  const shown: [Film[], number][] = []
  const steps: string[] = []
  const [tool] = createTools(
    store,
    {
      current: () => ({ view: 'ground' }),
      selected: () => null,
      show: () => void steps.push('show'),
      capture: () => Promise.resolve('data:image/png;base64,AAAA'),
      sheet: () => (steps.push('sheet'), Promise.resolve({ picture: 'data:image/jpeg;base64,BBBB', dark: ['1.2'] })),
    },
    {
      wish: () => 7,
      onMoves: () => steps.push('way'),
      onFilms: (tries, wish) => (steps.push('film'), shown.push([tries.map(({ film }) => film), wish])),
    },
  )
  type Part = { type: string; text: string; data?: string }
  const run = (code: string) => tool!.handler({ label: 'x', code }) as Promise<Part[]>
  const before = JSON.stringify(store.house)

  expect((await run('return film()'))[0]!.text).toBe(filmGuide())
  expect(steps).toEqual([])
  // The example of the guide works as it stands there.
  const [, example] = /Example: (return film\([\s\S]*)$/.exec(filmGuide())!
  const [text, about, sheet] = await run(example!)
  expect(text!.text).toContain('The film lasts')
  expect(text!.text).not.toContain('goes through')
  expect(about!.text).toContain('Nearly black: 1.2')
  expect(sheet).toMatchObject({ type: 'image', data: 'BBBB' })
  expect(steps).toEqual(['sheet', 'film'])

  // Several tries in one program, and nothing returned.
  const [told] = await run(`film(['hall']); film(['hall', 'kitchen-door'])`)
  expect(told!.text).toContain('The film lasts')
  expect(shown.at(-1)![0]).toHaveLength(2)
  expect(shown.at(-1)![1]).toBe(7)
  await expect(run(`film([{at: 'attic'}])`)).rejects.toThrow('attic')

  const names: (string | undefined)[] = []
  const [named] = createTools(
    store,
    { current: () => ({}), selected: () => null, show: () => {}, capture: () => Promise.resolve('') },
    {
      onFilms: (tries) => names.push(...tries.map(({ name }) => name)),
    },
  )
  const code = `film(['hall'], {name: ' In '}); film({shots: ['hall'], name: 'Out'}); film(['hall'])`
  await named!.handler({ label: 'x', code })
  expect(names).toEqual(['In', 'Out', undefined])

  // With a thing on its way: one picture of it, not two.
  steps.length = 0
  const [way] = await run(`
    move('sofa', [{at: [3, 2]}, {at: [2.5, 3]}])
    return film([{follow: 'sofa', keys: [{at: [4.4, 0.8, 1.7]}]}]).text`)
  expect(way!.text).toContain('The film lasts')
  expect(steps).toEqual(['sheet', 'film'])
  expect(shown.at(-1)![0][0]!.ways).toHaveLength(1)

  expect(JSON.stringify(store.house)).toBe(before)
  expect(store.canUndo).toBe(false)
})

test('a rearrangement as a film: from where things were before the program', async () => {
  const store = new HouseStore({ original: house })
  let films: Film[] = []
  const [tool] = createTools(
    store,
    { current: () => ({}), selected: () => null, show: () => {}, capture: () => Promise.resolve('') },
    { onFilms: (tries) => (films = tries.map(({ film }) => film)) },
  )
  await tool!.handler({
    code: `set('armchair', {at: [1.2, 5], rotation: 90})
      return film([{focus: 'living', from: 'above'}, {seconds: 4}], {things: [{what: {room: 'living'}, from: 'before'}]})`,
  })
  const film = rehearse(store.house, films[0]!)
  const old = house.objects.find((o) => o.id === 'armchair')!.position
  near(film.whereIs('armchair', 0), [old[0], old[1], film.whereIs('armchair', 0)[2]])
  near(film.whereIs('armchair', film.seconds), [1.2, 5, film.whereIs('armchair', 0)[2]])
  expect(films[0]!.changes.map(({ id }) => id)).toEqual(['armchair'])
})

test('a film in daylight of a house in the evening is worth a remark', () => {
  const evening: House = { ...house, scene: { ...house.scene, time: 'evening' } }
  const things = (hours: [number, number], month: number) => [
    { what: 'scene', keys: hours.map((hour, i) => ({ sun: { month, hour }, ...(i && { seconds: 2 }) })) },
  ]
  const lights = (of: House, hours: [number, number], month = 10) => {
    const options = { things: things(hours, month) }
    const film = readFilm(of, [[{ focus: 'house' }, { orbit: 20, seconds: 4 }]], options)
    const tried = { film, remarks: checkFilm(rehearse(of, film)).filter(({ kind }) => kind === 'light') }
    return tried.remarks.length ? filmReport(of, tried, options.things).text : null
  }
  expect(lights(evening, [16.6, 18.2])).toContain('in month 10 evening is from 18.3 to 19.2')
  // The end of December is no month 13.
  expect(lights(evening, [12, 15], 12.9)).toContain('in month 12 evening is from 16 to 17')
  // On purpose: from day to evening, or a house by day.
  expect(lights(evening, [16.6, 18.6])).toBeNull()
  expect(lights(house, [16.6, 18.2])).toBeNull()
})

test('a thing that goes its way is reported as that, not as nothing', async () => {
  const [tool] = createTools(new HouseStore({ original: house }))
  const [text] = (await tool!.handler({
    code: `move('armchair', [{}, {at: [3, 5]}])
      return film([[{focus: 'living', from: 'above'}, {seconds: 4}]],
        {things: [{what: 'armchair', way: true}, {what: 'sofa', to: {opacity: 0}}]}).text`,
  })) as { text: string }[]
  expect(text!.text).toContain('things: 1 = its way, 2 = 1 piece.')
  const things = [{ what: 'sofa', way: false, to: { opacity: 0 } }]
  const film = readFilm(house, [{ focus: 'house' }], { things })
  expect(film.changes.map(({ id }) => id)).toEqual(['sofa'])
  expect(filmReport(house, tryFilm(house, film), things).text).toContain('things: 1 = 1 piece.')
})

test('a camera at something that stands high up is up there, too', () => {
  const chair = house.objects.find(({ type }) => type === 'chair')!
  const { floor: _, ...seat } = { ...chair, id: 'seat', lift: 8.5, position: [30, 4] as [number, number] }
  const outline = [[20, 0], [24, 0], [24, 4], [20, 4]] as [number, number][] // prettier-ignore
  const terrace = { id: 'high', name: 'High', surface: 'planks', outline, elevation: 0.6 }
  const of: House = { ...house, objects: [seat], scene: { ...house.scene, zones: [terrace] } }
  const heightOf = (key: object) => readFilm(of, [[{ look: 'house', ...key }]]).shots[0]!.keys[0]!.at[2]
  expect(heightOf({ eyes: 'seat' })).toBeCloseTo(8.5 + 1.15)
  expect(heightOf({ at: 'seat' })).toBeCloseTo(8.5 + 1.6)
  expect(heightOf({ at: 'seat', height: 3 })).toBeCloseTo(8.5 + 3)
  expect(heightOf({ at: 'high' })).toBeCloseTo(0.6 + 1.6)
  expect(readStill(house, { at: [0, 0, 0], look: [0, 0, 0] }, Error).at).toEqual([0, 0, 0])
})

test('readFilm reports every broken shot and thing at once by its real number', () => {
  const lines = (shots: unknown, options?: unknown): string[] => {
    try {
      read(shots, options)
    } catch (error) {
      expect(error).toBeInstanceOf(Error)
      expect(error!.constructor).toBe(Error)
      return (error as Error).message.split('\n')
    }
    throw new Error('expected readFilm to throw')
  }

  // One mistake alone reads as a single line, just as before.
  expect(lines([{ at: 'kichen' }])).toEqual(['shot 1, key 1: No thing "kichen"; did you mean "kitchen"?'])

  // Mistakes across options, shots and things come back together with their real numbers.
  const many = lines(
    [[{ at: 'hall' }], [{ at: 'kichen' }, { orbit: 90, seconds: 4 }], { keys: [{ at: 'kitchen' }], blend: 20 }],
    {
      in: 20,
      extra: 1,
      things: [
        { what: 'sofa', shot: 2, to: { opacity: 0 } },
        { what: 'sofa', shot: 4, to: { opacity: 0 } },
        { what: 'sofa', to: { open: 1 } },
      ],
    },
  )
  expect(many).toHaveLength(6)
  expect(many[0]).toContain('film(shots, options): there is no "extra"')
  expect(many[1]).toContain('shot 2, key 1: No thing "kichen"')
  expect(many[2]).toContain('shot 3: blend is a number from 0 to 10')
  expect(many[3]).toContain('film: in is a number from 0 to 10')
  // Thing 1 references shot 2 (valid even though shot 2 failed); thing 2 sees the real count of 3 shots.
  expect(many[4]).toContain('things 2: shot is a number from 1 to 3')
  expect(many[5]).toContain('things 3: "sofa" is no door')

  // Whole-film mistakes (length) come back together with `things` mistakes when all shots are valid.
  const long = lines(
    [
      [{ at: 'hall' }, { at: 'kitchen', seconds: 200 }],
      [{ at: 'living' }, { at: 'hall', seconds: 200 }],
    ],
    { things: [{ what: 'sofa', to: { open: 1 } }] },
  )
  expect(long).toHaveLength(2)
  expect(long[0]).toContain('at most 300')
  expect(long[1]).toContain('things 1: "sofa" is no door')

  // Option mistakes are kept when shots are empty or too many; things-entry limit holds with a broken shot;
  // too-many-pieces is reported together with other mistakes when all shots are valid.
  expect(lines([], { extra: 1 })).toHaveLength(2)
  expect(
    lines(
      Array.from({ length: 25 }, () => [{ at: 'hall' }]),
      { extra: 1 },
    ),
  ).toHaveLength(2)
  const manyEntries = lines([[{ at: 'kichen' }]], {
    things: Array.from({ length: 81 }, () => ({ what: 'sofa', to: { opacity: 0 } })),
  })
  expect(manyEntries).toHaveLength(2)
  expect(manyEntries[1]).toContain('at most 80 entries')
  const manyPieces = lines([[{ at: 'hall' }]], {
    in: 20,
    things: Array.from({ length: 40 }, () => ({ what: 'house', to: { opacity: 0 } })),
  })
  expect(manyPieces).toHaveLength(2)
  expect(manyPieces[0]).toContain('film: in is')
  expect(manyPieces[1]).toContain('too many')

  // Unexpected errors from our own code are not swallowed as film mistakes.
  const broken = new Proxy(house, {
    get(target, prop) {
      if (prop === 'floors') throw new TypeError('unexpected')
      return Reflect.get(target, prop)
    },
  })
  expect(() => readFilm(broken, [[{ at: 'hall' }]])).toThrow(TypeError)
})

test('film() in a program formats dark stills that carry a time', async () => {
  const store = new HouseStore({ original: house })
  const [tool] = createTools(store, {
    current: () => ({}),
    selected: () => null,
    show: () => {},
    capture: () => Promise.resolve(''),
    sheet: () =>
      Promise.resolve({ picture: 'data:image/jpeg;base64,BBBB', dark: [{ name: '2.1', shot: 1, time: 3.5 }] }),
  })
  const parts = (await tool!.handler({ label: 'x', code: `film(['hall'])` })) as { text?: string }[]
  expect(parts.find((one) => one.text?.includes('Nearly black'))?.text).toContain('Nearly black: 2.1 (3.5 s).')
})

const small = () => blankHouse('Home', { floor: 'Ground', room: 'Room' })

test('a door the camera comes to right at the beginning is open by then', () => {
  const home = small()
  const film = readFilm(home, [[{ at: [5, -0.3, 1.6], look: 'north' }, { at: [5, 1, 1.6], seconds: 1, ease: 'linear' }]]) // prettier-ignore
  expect(rehearse(home, film).between('front-door', 'open', 0.05)!.a).toBe(1)
  expect(tryFilm(home, film).remarks).toEqual([])
})

test('a door that the film itself keeps shut is told when the camera goes through it', () => {
  const home = small()
  const shot = [{ at: [5, -1, 1.6], look: 'north' }, { at: [5, 1, 1.6], seconds: 3, ease: 'linear' }] // prettier-ignore
  const through = (open: number) => {
    const film = readFilm(home, [shot], { things: [{ what: 'front-door', open, seconds: 0.5 }] })
    return kinds(tryFilm(home, film).remarks).includes('door')
  }
  expect([through(0), through(1)]).toEqual([true, false])
})

test('the camera looks at a window where it is once its wall has turned or grown', () => {
  const home = small()
  const seen = (change: object) => {
    const film = readFilm(home, [{ at: [5, -3, 1.2], look: 'window-1', hold: 4 }], { things: [{ what: 'g-south', seconds: 2, ...change }] }) // prettier-ignore
    const rehearsal = rehearse(home, film)
    return { at: rehearsal.whereIs('window-1', 2), yaw: rehearsal.eyeAt(0, 2).yaw }
  }
  near(seen({ turn: 180 }).at, [7.5, 0, 1.7])
  expect(seen({ turn: 180 }).yaw).toBeGreaterThan(0.6)
  // Around the foot of the middle of the wall, which is 15 cm up.
  near(seen({ scale: 0.5 }).at, [3.75, 0, 0.925])
})

test('a door the camera has gone through only at the very end opens, too', () => {
  const home = small()
  home.floors[0]!.walls.find(({ id }) => id === 'g-south')!.thickness = 0.06
  const film = readFilm(home, [[{ at: [5, -1.8, 1.6], look: 'north' }, { at: [5, 0.04, 1.6], seconds: 1, ease: 'linear' }]]) // prettier-ignore
  expect(film.changes.map(({ id }) => id)).toEqual(['front-door'])
})
