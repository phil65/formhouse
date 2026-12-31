import { AcpClient, createByokTransport } from 'acp-web'
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Asker } from '../demo/ask'
import { EXAMPLES } from '../demo/examples'
import { factsOf, filesOf, nameOf, shortOf, yamlOf } from '../demo/place'
import { Walk } from '../demo/walk'
import { lookIn } from '../src/house/look'
import {
  checkScenery,
  type Decide,
  growScenery,
  type PlaceAnswer,
  placeFrom,
  type PlaceQuestion,
} from '../src/scenery/index'
import { farFrom } from '../src/scenery/box'

/** What OpenRouter would say: the last option of all, and no to every statement. */
const answered = (questions: Record<string, PlaceQuestion>): Record<string, PlaceAnswer> =>
  Object.fromEntries(
    Object.entries(questions).map(([key, one]) => {
      if (one.type === 'noul') return [key, { type: 'noul', noul: 0.1 }]
      const choice = Object.keys(one.criteria).at(-1)!
      return [key, { type: 'choice', choice, probabilities: { [choice]: 1 } }]
    }),
  )

test('the decide of an acp-web client is one for placeFrom, bound or in a function', async () => {
  const asked: string[] = []
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    asked.push(String(url))
    return Response.json({ model: 'm', answers: answered(JSON.parse(String(init!.body)).questions) })
  }
  const client = new AcpClient(createByokTransport({ apiKey: 'k', model: 'none', discoverModels: false, fetch }))
  await client.initialize()
  // Both without a cast: that is half of the test.
  const bound: Decide = client.decide.bind(client)
  const { scenery, missing } = await placeFrom('A town', bound)
  const again = await placeFrom('A town', (request) => client.decide({ ...request }))
  expect(again.scenery).toEqual(scenery)
  expect([missing, checkScenery(scenery)]).toEqual([[], []])
  expect(new Set(asked)).toEqual(new Set(['https://openrouter.ai/api/v1/decisions']))
  client.dispose()
})

test('the examples of the page are places, told in short, with files one can go on with', () => {
  for (const [name, place] of EXAMPLES) {
    expect([name, checkScenery(place.scenery)]).toEqual([name, []])
    const facts = factsOf(place)
    expect(facts.map((one) => one.name)).toContain('Style')
    expect(facts.every(({ text, colors }) => text !== '' || colors!.length > 0)).toBe(true)
    expect(shortOf(place)).toMatch(/^[A-Z][^{}]+$/)
    const [scenery, look] = filesOf(place)
    expect(Bun.YAML.parse(scenery!.text)).toEqual({ ...place.scenery, look: look!.name })
    expect(lookIn(look!.text)).toEqual({ look: place.look, wrong: [] })
  }
})

test('the line about a place says what an amount is of', () => {
  const short = (style: string, options: Record<string, string>) =>
    shortOf({ sentence: '', scenery: { style, options, village: {} }, look: {} } as never)
  expect(short('machiya', { houses: 'inn', storeys: 'one' })).toBe('Machiya, inn, one storey, village')
  expect(short('harbour', { storeys: 'two' })).toBe('Harbour, two storeys, village')
  expect(short('chalet', { flowers: 'none' })).toBe('Chalet, village')
})

test('who walks through a town stays out of its houses', async () => {
  const { grown } = await growScenery({ style: 'fachwerk', village: { houses: 24 } })
  const walk = new Walk(grown!)
  const from = walk.eyes
  let far = 0
  for (let i = 0; i < 1200; i++) {
    walk.step(0.1, { ahead: 1, aside: 0, turn: i % 40 < 8 ? 1 : 0 })
    const [x, y] = walk.eyes
    far = Math.max(far, Math.hypot(x - from[0], y - from[1]))
    expect(grown!.houses.filter((house) => farFrom(house, [x, y]) === 0).map(({ id }) => id)).toEqual([])
  }
  expect(far).toBeGreaterThan(10)
  walk.goTo([0, 0])
  let steps = 0
  while (walk.step(0.1, { ahead: 0, aside: 0, turn: 0 }) && steps < 2000) steps++
  expect(steps).toBeLessThan(2000)
})

test('who stands where a house comes to be is out of it, and nobody walks on the spot', async () => {
  const { grown } = await growScenery({ style: 'fachwerk', village: { houses: 24 } })
  const still = { ahead: 0, aside: 0, turn: 0 }
  const walk = new Walk({ ...grown!, houses: [] })
  const { at } = grown!.houses[0]!
  walk.goTo([at[0], at[1]])
  for (let i = 0; i < 2000 && walk.step(0.1, still); i++);
  expect(Math.hypot(walk.eyes[0] - at[0], walk.eyes[1] - at[1])).toBeLessThan(0.5)
  walk.grown = grown!
  const [x, y] = walk.eyes
  expect(grown!.houses.filter((house) => farFrom(house, [x, y]) === 0)).toEqual([])

  // Straight at a wall, along one axis
  const wall = { ...grown!.houses[0]!, at: [x + 10, y], half: [1, 50], rotation: 0 }
  walk.grown = { ...grown!, houses: [wall] } as typeof grown & object
  walk.goTo([x + 30, y])
  let steps = 0
  while (walk.step(0.1, still) && steps < 500) steps++
  expect(steps).toBeLessThan(500)
})

test('what is written as YAML is read as what it was', () => {
  const odd = {
    'a key: with': 'yes',
    text: ['on', '# none', "it's", 'two\nlines', ' x', 'plain words', '1.5', ''],
    things: [{ name: 'Main Street', line: [[0, -1.5], [3, 4]], more: { deep: [] } }, { name: 'B' }], // prettier-ignore
    empty: {},
    no: false,
    nothing: null,
  }
  expect(Bun.YAML.parse(yamlOf(odd))).toEqual(odd)
  expect([nameOf('The Städtchen of gnomes, in snow'), nameOf('京都')]).toEqual(['stadtchen-gnomes-snow', 'town'])
})

test('the page may load nothing from elsewhere and ask nobody but OpenRouter', () => {
  const page = readFileSync(resolve(import.meta.dir, '../demo/index.html'), 'utf8')
  const [, policy = ''] = /Content-Security-Policy"\s+content="([^"]+)"/.exec(page)!
  expect(policy).toStartWith("default-src 'none'; script-src 'self';")
  expect(policy).toContain('connect-src https://openrouter.ai;')
  expect(policy).not.toMatch(/unsafe|\*/)
  expect(page).toMatch(/<input id="key" type="password" autocomplete="off"/)
  expect(page).not.toMatch(/<input id="keep"[^>]*checked/)
})

test('a key the browser has no room for is good until the page is closed', async () => {
  const full = {
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {
      throw new DOMException('full', 'QuotaExceededError')
    },
  }
  const page = { localStorage: full, window: new EventTarget() }
  const before = Object.keys(page).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const)
  for (const [name, value] of Object.entries(page))
    Object.defineProperty(globalThis, name, { value, configurable: true })
  try {
    const asker = new Asker()
    asker.use(' sk-or-1 ', true)
    expect([asker.hasKey, asker.isKept]).toEqual([true, false])
    asker.use('', false)
    await expect(asker.decide({ state: 'town', questions: {} }, {})).rejects.toThrow('No OpenRouter key')
  } finally {
    for (const [name, own] of before) {
      if (own) Object.defineProperty(globalThis, name, own)
      else Reflect.deleteProperty(globalThis, name)
    }
  }
})
