import { describe, expect, test } from 'bun:test'
import { lookIn } from '../src/house/look'
import { fillProps } from '../src/index'
import { standardPieces, STANDARD_ROOMS } from '../src/props/standard'
import { TASTE } from '../src/pieces/taste'
import {
  checkScenery,
  type Decide,
  growPlan,
  growScenery,
  homeFrom,
  type PlaceAnswer,
  placeFrom,
  type PlaceQuestion,
  roomFrom,
} from '../src/scenery/index'

type Answers = Record<string, PlaceAnswer | undefined>

/** The first option, no to every statement, and what the test says. */
const usual = (questions: Record<string, PlaceQuestion>): Answers =>
  Object.fromEntries(
    Object.entries(questions).map(([key, question]) => {
      if (question.type === 'noul') return [key, { type: 'noul', noul: 0.02 }]
      const [first] = Object.keys(question.criteria)
      return [key, { type: 'choice', choice: first!, probabilities: { [first!]: 1 } }]
    }),
  )
const is = (choice: string, more: Record<string, number> = {}): PlaceAnswer => ({
  type: 'choice',
  choice,
  probabilities: { ...more, [choice]: 0.9 },
})

function model(said: Answers) {
  const asked: { state: string; questions: Record<string, PlaceQuestion> }[] = []
  const decide: Decide = async (request) => {
    asked.push(request)
    const own = Object.entries(said).filter(([key]) => key in request.questions)
    return { answers: { ...usual(request.questions), ...Object.fromEntries(own) } }
  }
  return { asked, decide }
}
const GOLD: Answers = {
  style: is('frontier', { adobe: 0.1 }),
  layout: is('main-street'),
  landmark: is('station'),
  climate: is('arid'),
  ground: is('desert'),
  horizon: is('mountains'),
  outside_unpaved: { noul: 0.8 },
  outside_stalls: { noul: 0.4 },
  use_tavern: { noul: 0.74 },
  use_bakery: { noul: 0.2 },
  taste_era: is('rustic', { classic: 0.07, modern: 0.03 }),
  color_wood: is('a39a8c'),
  option_condition: is('abandoned'),
}

describe('a place of a sentence', () => {
  test('has the style, the layout and the look that fit it', async () => {
    const { asked, decide } = model(GOLD)
    const { scenery, look, weights, missing } = await placeFrom('  A gold rush town,\n abandoned ', decide, { seed: 4 })
    expect(asked.map(({ state }) => state)).toEqual(Array(2).fill('A gold rush town, abandoned'))
    // The second request only has what this style can set.
    expect(Object.keys(asked[0]!.questions)).toContain('taste_era')
    expect(Object.keys(asked[1]!.questions).every((key) => key.startsWith('option_'))).toBe(true)
    expect(scenery).toMatchObject({
      style: 'frontier',
      options: { condition: 'abandoned' },
      seed: 4,
      layout: { ways: [{ name: 'Main Street' }, {}, {}, {}] },
      climate: 'arid',
      ground: { kind: 'desert', unpaved: true, horizon: 'mountains' },
      water: 'none',
      uses: { tavern: 7 },
      outside: { cars: 0, signals: false, pavements: false, stalls: 2, lamps: false, fields: false },
    })
    // This drawing of the streets keeps a site only for one.
    expect(scenery).toMatchObject({ landmark: 'station', layout: { sites: [{ id: 'green' }] } })
    expect(look.values).toMatchObject({ era: { rustic: 90, classic: 7 }, wood: '#a39a8c' })
    expect(scenery.look).toBe(look)
    expect(weights.style).toEqual({ frontier: 90, adobe: 10 })
    expect(missing).toEqual([])
    expect(checkScenery(scenery)).toEqual([])
    expect(checkScenery({ ...scenery, look: 'gold.look.json' })).toEqual([])
    expect(lookIn(JSON.stringify(look)).wrong).toEqual([])
    const { grown, problems } = await growScenery({ ...scenery, seed: 5 }, { only: 'layout' })
    expect([grown?.style, problems]).toEqual(['frontier', []])
  })

  test('gets what is usual where there is no answer, and says of what', async () => {
    const nothing: PlaceAnswer = { type: 'refusal' }
    const { decide } = model({
      ...GOLD,
      layout: nothing,
      climate: undefined,
      ground: nothing,
      water: undefined,
      season: { type: 'choice', choice: 'monsoon', probabilities: { monsoon: 1 } },
      taste_era: nothing,
      use_tavern: { noul: Number.NaN },
      outside_cars: nothing,
      outside_lamps: undefined,
      option_condition: nothing,
    })
    const { scenery, look, missing } = await placeFrom('A town', decide)
    expect(missing.sort()).toEqual(
      [
        'layout',
        'climate',
        'ground',
        'water',
        'season',
        'taste_era',
        'use_tavern',
        'outside_cars',
        'outside_lamps',
        'option_condition',
      ].sort(),
    )
    expect(scenery).toMatchObject({ village: { houses: 45 }, seed: 1 })
    for (const field of ['options', 'climate', 'water', 'trees', 'uses']) expect(scenery).not.toHaveProperty(field)
    expect(scenery.ground).toEqual({ unpaved: true, horizon: 'mountains' })
    expect(scenery.outside).toEqual({ stalls: 2, fields: false })
    expect(look.values).not.toHaveProperty('era')
    expect(checkScenery(scenery)).toEqual([])
  })

  test('takes the choice by itself, and the best of many that are all unlikely', async () => {
    const styles = Object.keys((await firstQuestions()).style!)
    const flat = Object.fromEntries(styles.map((name) => [name, 0.03]))
    const { decide } = model({
      style: { type: 'choice', choice: 'harbour', probabilities: { ...flat, harbour: 0.04 } },
      layout: { type: 'choice', choice: 'canals' },
      landmark: is('lighthouse'),
    })
    const { scenery, weights } = await placeFrom('A town', decide)
    expect(scenery).toMatchObject({ style: 'harbour', layout: 'canals', landmark: 'lighthouse' })
    expect([weights.style, weights.layout]).toEqual([{}, { canals: 100 }])
  })

  test('takes no refusal for an answer, and no probability that is none', async () => {
    const { decide } = model({
      ground: { type: 'refusal', choice: 'snow', probabilities: { snow: 1 } },
      outside_cars: { type: 'refusal', noul: 0 },
      climate: { choice: 'arid', probabilities: null } as unknown as PlaceAnswer,
      season: { choice: 'autumn', probabilities: { autumn: 90 } },
    })
    const { scenery, weights, missing } = await placeFrom('A town', decide)
    expect(missing).toEqual(['ground', 'outside_cars'])
    expect(scenery.ground).not.toHaveProperty('kind')
    expect(scenery.outside).not.toHaveProperty('cars')
    expect([weights.climate, weights.season]).toEqual([{ arid: 100 }, { autumn: 100 }])
    const refused = model({ style: { type: 'refusal', choice: 'frontier' } })
    await expect(placeFrom('A town', refused.decide)).rejects.toThrow('declines to say')
  })

  test('has less water and fewer houses where there is no room for all of it', async () => {
    const lake = model({ style: is('crooked'), layout: is('canals'), water: is('lake') })
    expect((await placeFrom('A town', lake.decide)).scenery.water).toBe('none')
    const sea = model({ style: is('downtown'), layout: is('village'), water: is('sea') })
    const { scenery } = await placeFrom('A village', sea.decide)
    expect(scenery).toMatchObject({ water: 'sea', village: { houses: expect.any(Number) } })
    expect(scenery.village!.houses).toBeLessThan(45)
    expect(checkScenery(scenery)).toEqual([])
  })

  test('has the landmark in a village and in the park of a city, with fewer houses where it has no room', async () => {
    const harbour = model({ style: is('harbour'), layout: is('village'), water: is('sea'), landmark: is('lighthouse') })
    const { scenery } = await placeFrom('A harbour with a lighthouse', harbour.decide)
    expect(scenery).toMatchObject({ village: { houses: 45 }, landmark: 'lighthouse' })
    const alpine = model({ style: is('chalet'), layout: is('village'), water: is('river'), landmark: is('chapel') })
    const { scenery: high } = await placeFrom('A mountain village with a chapel', alpine.decide)
    expect(high).toMatchObject({ village: { houses: 40 }, landmark: 'chapel' })
    const brooklyn = model({ style: is('brownstone'), layout: is('city'), landmark: is('playground') })
    const { scenery: city } = await placeFrom('A district with a playground', brooklyn.decide)
    expect(city).toMatchObject({ city: {}, landmark: 'playground', changes: { 'block-2-1': 'none' } })
    for (const one of [scenery, high, city]) {
      const { grown, problems } = await growScenery(one, { only: 'layout' })
      expect([problems, grown?.plots.filter(({ site }) => site).map(({ id }) => id)]).toEqual([[], ['green']])
    }
    const plain = model({ style: is('brownstone'), layout: is('city'), landmark: is('none') })
    expect((await placeFrom('A district', plain.decide)).scenery).not.toHaveProperty('changes')
  }, 30_000)

  test('is none without a style, without a sentence, or when it was stopped', async () => {
    const refused = model({ style: { type: 'refusal' } })
    await expect(placeFrom('Nothing', refused.decide)).rejects.toThrow(/declines to say what the houses look like/)
    const strange = model({ style: is('igloo') })
    await expect(placeFrom('An igloo', strange.decide)).rejects.toThrow(/doesn't say \(.*igloo/)
    await expect(placeFrom(' \n', refused.decide)).rejects.toThrow(/no sentence/)
    await expect(placeFrom('A town', () => Promise.reject(new Error('no credit')))).rejects.toThrow('no credit')

    const stop = new AbortController()
    const { asked, decide } = model(GOLD)
    const heard: unknown[] = []
    const stopped = placeFrom(
      'A town',
      async (request, options) => {
        heard.push(options.signal)
        const said = await decide(request, options)
        stop.abort(new Error('another sentence'))
        return said
      },
      { signal: stop.signal },
    )
    await expect(stopped).rejects.toThrow('another sentence')
    expect([asked.length, heard]).toEqual([1, [stop.signal]])
  })
})

describe('a home of a sentence', () => {
  /** As it was answered for "A family house with three children", in short. */
  const FAMILY: Answers = {
    people: is('five'),
    bedrooms: is('unsaid', { four: 0.1 }),
    baths: is('unsaid'),
    storeys: is('two'),
    size: is('usual'),
    type: is('corridor'),
    shape: is('unsaid'),
    kitchen: is('back'),
    room_study: { noul: 0.7 },
    color_wood: is('b8874f', { dcc39a: 0.1 }),
    color_paint: is('none'),
    lived_full: is('full'),
    lived_tidy: is('usual'),
    taste_era: is('modern'),
  }

  test('is what growPlan takes, and a look', async () => {
    const { asked, decide } = model(FAMILY)
    const { wishes, look, weights, missing } = await homeFrom('A family house with\nthree children', decide, {
      seed: 3,
    })
    expect(asked.map(({ state }) => state)).toEqual(['A family house with three children'])
    expect(wishes).toEqual({
      seed: 3,
      people: 5,
      bedrooms: 4,
      storeys: 2,
      rooms: ['study'],
      type: 'corridor',
      kitchen: 'back',
    })
    // One of each, since a house by itself rolls nothing by its seed, and nothing of what is as usual.
    expect(look.values).toMatchObject({ era: 'modern', wood: '#b8874f', full: 1 })
    for (const name of ['paint', 'tidy']) expect(look.values).not.toHaveProperty(name)
    expect(lookIn(JSON.stringify(look)).wrong).toEqual([])
    expect([weights.people, missing]).toEqual([{ five: 90 }, []])
    expect(growPlan({ ...wishes, seed: 4 }).house).toBeDefined()
    const { house } = growPlan({ bedrooms: 1 })
    const { problems } = await fillProps({ ...house!, look }, {}, { timeout: 60_000 })
    expect(problems.filter(({ severity }) => severity === 'error')).toEqual([])
  }, 60_000)

  test('counts guests, has the size that is said, and no storeys in a flat', async () => {
    const wishesOf = async (said: Answers) => (await homeFrom('A home', model({ ...FAMILY, ...said }).decide)).wishes
    const guests = { room_guestroom: { noul: 0.9 }, storeys: is('one') }
    expect(await wishesOf(guests)).toMatchObject({ bedrooms: 5, rooms: ['study', 'guestroom'] })
    expect(await wishesOf({ ...guests, bedrooms: is('three') })).toMatchObject({ bedrooms: 3 })
    expect(await wishesOf({ ...guests, people: is('one') })).toMatchObject({ people: 1, bedrooms: 2 })
    const small = await wishesOf({ people: is('one'), type: is('flat'), size: is('small') })
    expect(small).toMatchObject({ type: 'flat', area: expect.any(Number) })
    expect(small).not.toHaveProperty('storeys')
  }, 30_000)

  test('does without what does not go together, and what is said goes last', async () => {
    const villa = {
      people: is('six'),
      bedrooms: is('five'),
      shape: is('courtyard'),
      type: is('hall'),
      size: is('grand'),
    }
    const { wishes } = await homeFrom('A villa around a courtyard', model({ ...FAMILY, ...villa }).decide)
    expect(wishes).toMatchObject({ bedrooms: 5, shape: 'courtyard' })
    expect(wishes).not.toHaveProperty('storeys')
    expect(growPlan(wishes).house).toBeDefined()
    // These two never go together, whatever its size.
    const row = await homeFrom('A row', model({ type: is('shotgun'), shape: is('L'), size: is('small') }).decide)
    expect(row.wishes).toMatchObject({ type: 'shotgun', area: expect.any(Number) })
    expect(row.wishes).not.toHaveProperty('shape')
  }, 30_000)

  test('hears a hall and a simple block where another would come of the rest', async () => {
    const wishesOf = async (said: Answers) => (await homeFrom('A home', model({ ...FAMILY, ...said }).decide)).wishes
    expect(await wishesOf({ type: is('hall'), shape: is('long') })).toMatchObject({ type: 'hall', shape: 'long' })
    const corridor = await wishesOf({ type: is('corridor'), shape: is('compact') })
    expect(corridor).toMatchObject({ type: 'corridor', shape: 'compact' })
  }, 30_000)

  test('has a home for guests and for who lives there, also when nobody says how many', async () => {
    const { wishes } = await homeFrom('Friends stay over', async () => ({ answers: { room_guestroom: { noul: 0.9 } } }))
    expect(wishes).toEqual({ seed: 1, bedrooms: 2, rooms: ['guestroom'] })
  })

  test('has what is usual where there is no answer, and says of what', async () => {
    const questions: string[] = []
    const { wishes, look, missing } = await homeFrom('A home', async (request) => {
      questions.push(...Object.keys(request.questions))
      return { answers: {} }
    })
    expect([wishes, look]).toEqual([{ seed: 1 }, { values: {} }])
    expect(missing).toEqual(questions)
    await expect(homeFrom(' ', () => Promise.reject(new Error('asked')))).rejects.toThrow(
      'no sentence to make a home of',
    )
  }, 30_000)
})

describe('a room of a sentence', () => {
  /** As it was answered for "The bedroom of twins who share a bunk bed", in short. */
  const TWINS: Answers = {
    kind: is('children', { bedroom: 0.1 }),
    color_paint: is('b4c4d0'),
    lived_tidy: is('messy'),
    taste_pattern: is('bands'),
    option_bunk: is('yes'),
    option_children: is('2 children', { '1 children': 0.1 }),
    option_desk: is('unsaid'),
  }

  test('is a standard room with its options, and a look', async () => {
    const { asked, decide } = model(TWINS)
    const { room, weights, missing } = await roomFrom('The bedroom of twins', decide, { seed: 2 })
    expect(Object.keys((asked[0]!.questions.kind as { criteria: object }).criteria)).toEqual(
      Object.keys(STANDARD_ROOMS),
    )
    // How full and tidy it is and its colors are in the look already.
    expect(Object.keys(asked[1]!.questions)).toEqual(['option_bunk', 'option_children', 'option_desk'])
    expect(room).toMatchObject({ from: 'children', seed: 2, options: { bunk: true, children: 2 } })
    expect(room.look.values).toMatchObject({ pattern: 'bands', paint: '#b4c4d0', tidy: 0.1 })
    expect([weights.kind, missing]).toEqual([{ children: 90, bedroom: 10 }, []])
    // The best first, also of numbers.
    expect(Object.keys(weights.option_children!)).toEqual(['2 children', '1 children'])

    const { house } = growPlan({ bedrooms: 1 })
    Object.assign(
      house!.floors[0]!.rooms.find(({ id }) => id === 'bedroom')!,
      room,
    )
    const filled = await fillProps(house!, {}, { timeout: 60_000 })
    expect(filled.problems.filter(({ severity }) => severity === 'error')).toEqual([])
    expect(filled.house.floors[0]!.rooms.find(({ id }) => id === 'bedroom')!.walls).toBe('plaster:#b4c4d0')
    expect(filled.house.objects.some(({ from }) => from === 'bunkbed')).toBe(true)
  }, 30_000)

  test('sets only what the sentence says and is not usual', async () => {
    const said = { kind: is('bath'), option_wash: { choice: 'tub', probabilities: { tub: 0.5, any: 0.4 } } }
    const roomOf = async (more: Answers) => (await roomFrom('A bath', model({ ...said, ...more }).decide)).room
    // Empty, so that nothing stays of what the room had before.
    expect((await roomOf({ option_washer: is('yes') })).options).toEqual({})
    expect(await roomOf({ option_washer: is('no') })).toMatchObject({ options: { washer: false } })
  })

  test('is none without a kind', async () => {
    const { decide } = model({ kind: { type: 'refusal' } })
    await expect(roomFrom('Nothing', decide)).rejects.toThrow(
      /declines to say what kind of room it is, .* there is no room/,
    )
  })
})

test('nobody is asked for a seed that no file takes, or a choice among plain numbers', async () => {
  for (const seed of [-1, 1.5, Number.NaN]) {
    let asked = 0
    const decide: Decide = async () => ({ answers: {}, asked: asked++ })
    for (const from of [placeFrom, homeFrom, roomFrom])
      await expect(from('A sentence', decide, { seed })).rejects.toThrow('seed must be a whole number like 7')
    expect(asked).toBe(0)
  }
  const { decide, asked } = model({})
  for (const kind of Object.keys(STANDARD_ROOMS))
    await roomFrom('A room', async (request) => {
      const said = await decide(request, {})
      return { answers: { ...said.answers, ...('kind' in request.questions && { kind: is(kind) }) } }
    })
  await placeFrom('A town', decide)
  await homeFrom('A home', decide)
  const names = asked.flatMap(({ questions }) =>
    Object.values(questions).flatMap((one) => (one.type === 'choice' ? Object.keys(one.criteria) : [])),
  )
  // An object has those first and in their own order.
  expect(names.filter((name) => /^\d+$/.test(name))).toEqual([])
}, 30_000)

async function firstQuestions(): Promise<Record<string, Record<string, string>>> {
  let all: Record<string, PlaceQuestion> = {}
  await placeFrom('A town', (request) => {
    all = request.questions
    return Promise.reject(new Error('enough'))
  }).catch(() => {})
  return Object.fromEntries(
    Object.entries(all).flatMap(([key, one]) => (one.type === 'choice' ? [[key, one.criteria]] : [])),
  )
}

test('what is a matter of taste is what the pieces have to set', async () => {
  const pieces = await standardPieces()
  for (const [name, { names }] of Object.entries(TASTE)) {
    const options = pieces.flatMap(({ options }) => options.properties[name] ?? [])
    expect([name, options.some((one) => 'enum' in one && names.every((word) => one.enum.includes(word)))]).toEqual([
      name,
      true,
    ])
  }
  expect(Object.keys(TASTE).length).toBe(11)
})
