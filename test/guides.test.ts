import { expect, test } from 'bun:test'
import { filmGuide } from '../src/agent/films'
import { guides, skills } from '../src/agent/guides'
import { movesGuide } from '../src/agent/moves'
import { systemPrompt } from '../src/agent/prompt'
import { createTools } from '../src/agent/tools'
import { UNDERLAY_GUIDE } from '../src/agent/underlays'
import { GERMAN_EXAMPLES } from '../src/de'
import { CATALOG } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { HouseStore } from '../src/house/store'
import { STANDARD_ROOMS, STANDARD_SUITES } from '../src/props/standard'
import { testHouse } from './house'

const house = testHouse('en')

test('the texts by themselves are those of the prompt', () => {
  const materials = { brick: 'red bricks', wood: '' }
  for (const examples of [undefined, GERMAN_EXAMPLES]) {
    const prompt = systemPrompt(house, { materials, documents: true, examples })
    const { format, edits, floorPlan, programs, ...shared } = guides({ materials, examples })
    for (const text of Object.values(shared)) expect(prompt).toContain(text)
    // Without its pictures: line by line, but for how it begins, where the guides are, and the one only the notes name.
    for (const line of programs.split('\n').slice(1))
      if (!line.startsWith('For more than') && !line.startsWith('- meant:')) expect(prompt).toContain(line)
    expect(prompt).not.toContain(edits)
    // Read when a wish needs it
    expect(prompt).not.toContain(floorPlan)
    expect(skills({ examples }).find(({ name }) => name === 'floor-plan')!.body).toBe(floorPlan)
    expect(format).toContain('export interface House {')
    // Headings are the host's
    for (const text of [edits, floorPlan, programs, ...Object.values(shared)])
      expect(text).not.toMatch(/^#+ |undefined/m)
  }
  expect(guides({ materials }).surfaces).toContain('Materials: brick (red bricks), wood')
  for (const type of Object.keys(CATALOG)) if (type !== 'custom') expect(guides().catalog).toContain(`${type} `)
})

test('the changes the guide shows work', () => {
  const { edits } = guides()
  // One op a line, or in the comparison with programs
  const ops = [...edits.matchAll(/\{"op": .*?\}+(?=[:,;. ])/g)]
    .map(([text]) => text)
    .filter((text) => !text.includes('…'))
  expect(ops.length).toBe(4)
  const { house: changed, changed: ids } = applyOps(
    house,
    ops.map((text) => JSON.parse(text)),
  )
  expect(ids).toEqual(expect.arrayContaining(['front-door', 'sofa']))
  expect(changed.objects.some((o) => o.id === 'sofa')).toBe(false)
  expect(changed.objects.filter((o) => o.type === 'bed' && o.floor === 'ground').length).toBeGreaterThan(0)
  // What it says about `at`, the words of a place without `place`, and the floor that goes
  const next = applyOps(house, [
    { op: 'add', to: 'objects', item: { id: 'one', type: 'chair', room: 'living', at: [3, 3] } },
    { op: 'remove', id: 'upper' },
  ]).house
  expect(next.objects.find((o) => o.id === 'one')).toMatchObject({ position: [3, 3], floor: 'ground' })
  expect(next.objects.some((o) => o.floor === 'upper')).toBe(false)
  for (const list of ['objects', 'zones', 'roofs', 'floors', 'lines', 'circuits', 'underlays'])
    expect(edits).toContain(`"${list}"`)
})

test('a new sofa goes into the room, in both ways the guide shows', () => {
  const [, ...places] = /a sofa at the fireplace is (\{.*?\}) or (\{.*?\})\./.exec(guides().placing)!
  for (const text of places) {
    const place = JSON.parse(text.replace(/(\w+):/g, '"$1":'))
    const { house: next } = applyOps(house, [{ op: 'add', to: 'objects', item: { type: 'sofa', ...place } }])
    expect(next.objects.at(-1), text).toMatchObject({ type: 'sofa', floor: 'ground' })
  }
})

/** The `run` tool on a fresh house: the text of its answer. */
function program() {
  const store = new HouseStore({ original: house })
  const [tool] = createTools(store, undefined, { examples: GERMAN_EXAMPLES })
  const run = async (code: string) =>
    ((await tool!.handler({ label: 'x', code })) as { text?: string }[]).map(({ text }) => text).join('\n')
  return { store, run }
}

test('guides on demand: named in the prompt, read in a program, and data for a host', async () => {
  const { run } = program()
  const prompt = systemPrompt(house, { examples: GERMAN_EXAMPLES })
  const list = skills({ examples: GERMAN_EXAMPLES })
  expect(list.map(({ name }) => name)).toEqual([
    'lines',
    'patterns',
    'shapes',
    'cuts',
    'rooms',
    'floor-plan',
    'joints',
    'builds',
    'quantities',
    'meant',
    'underlay',
    'moves',
    'films',
  ])
  const all = await run('return guide()')
  for (const { name, description, body } of list) {
    expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    expect(description.length).toBeLessThan(1024)
    expect(body).not.toMatch(/^#+ |undefined/m)
    // One line each, once; the prompt has no room for the one that the notes name when it is of use.
    expect(prompt.split(`- ${name}: ${description}`)).toHaveLength(name === 'meant' ? 1 : 2)
    expect(prompt).not.toContain(body)
    expect(all).toContain(`- ${name}: ${description}`)
    expect(await run(`return guide("${name}")`)).toBe(body)
  }
  expect(await run('return guide("films") === film() && guide("moves") === move()')).toBe('true')
  expect(
    skills()
      .slice(-3)
      .map(({ body }) => body),
  ).toEqual([UNDERLAY_GUIDE, movesGuide(), filmGuide()])
  await expect(run('guide("cables")')).rejects.toThrow('There is no guide "cables"; there are lines, patterns, ')
})

test('what the guides and their lines in the prompt show works', async () => {
  for (const name of ['lines', 'patterns']) {
    const { store, run } = program()
    const example = skills()
      .find((one) => one.name === name)!
      .body.split('Example:\n')[1]!
    expect(await run(example)).toStartWith('Done.')
    if (name === 'lines') expect(store.house.lines).toMatchObject([{ type: 'power', state: 'planned' }])
    else expect(store.house.materials).toHaveProperty('dotted-paper')
  }
  const { store, run } = program()
  const [cable] = /add\("power".*?\}\)/.exec(systemPrompt(house))!
  await run(`add("fusebox", {id: "fusebox", room: "hall", against: "north"})
    add("socket", {id: "socket-2", room: "living", against: "north"})
    ${cable}`)
  expect(store.house.lines).toHaveLength(1)
})

test('programs by themselves, for a host without a screen', async () => {
  const { programs } = guides()
  expect(programs).not.toMatch(/look\(|show\(|select\(|person's view|undefined/)
  for (const { name } of skills()) expect(programs).toContain(`- ${name}: `)
  // Its example runs, and the prompt has the same functions.
  const [, example] = /positions in code:\n([^]*?)\n\n/.exec(programs)!
  const { store, run } = program()
  await run(`${example}\nreturn 1`)
  expect(store.house).not.toEqual(house)
  const [first] = /- set\(id.*/.exec(programs)!
  expect(systemPrompt(house)).toContain(first)
})

test('a refusal says which guide has the rules', async () => {
  const { run } = program()
  await expect(run('add("power", {stops: ["nothing"]})')).rejects.toThrow('guide("lines") has the rules')
  await expect(run('add("underlay", {surface: "nothing", points: [[1, 1]]})')).rejects.toThrow(
    'guide("underlay") has the rules',
  )
  await expect(run('pattern("dots", {})')).rejects.toThrow('guide("patterns") has the rules')
})

test('guide("rooms") lists all standard rooms and suites', () => {
  const rooms = skills().find(({ name }) => name === 'rooms')!.body
  for (const name of Object.keys(STANDARD_ROOMS)) expect(rooms).toContain(`"${name}"`)
  for (const name of Object.keys(STANDARD_SUITES)) expect(rooms).toContain(name)
})
