import { expect, test } from 'bun:test'
import { guides } from '../src/agent/guides'
import { systemPrompt } from '../src/agent/prompt'
import { GERMAN_EXAMPLES } from '../src/de'
import { CATALOG } from '../src/house/catalog'
import { applyOps } from '../src/house/edit'
import { testHouse } from './house'

const house = testHouse('en')

test('the texts by themselves are those of the prompt', () => {
  const materials = { brick: 'red bricks', wood: '' }
  for (const examples of [undefined, GERMAN_EXAMPLES]) {
    const prompt = systemPrompt(house, { materials, documents: true, examples })
    const { format, edits, ...shared } = guides({ materials, examples })
    for (const text of Object.values(shared)) expect(prompt).toContain(text)
    expect(prompt).not.toContain(edits)
    expect(format).toContain('export interface House {')
    // Headings are the host's
    for (const text of [edits, ...Object.values(shared)]) expect(text).not.toMatch(/^#+ |undefined/m)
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
  const [, ...places] = /a sofa that looks at the fireplace is (\{.*?\}) or (\{.*?\})\./.exec(guides().placing)!
  for (const text of places) {
    const place = JSON.parse(text.replace(/(\w+):/g, '"$1":'))
    const { house: next } = applyOps(house, [{ op: 'add', to: 'objects', item: { type: 'sofa', ...place } }])
    expect(next.objects.at(-1), text).toMatchObject({ type: 'sofa', floor: 'ground' })
  }
})
