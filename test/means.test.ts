import { expect, test } from 'bun:test'
import { rebuild } from '../src/agent/index'
import { bench, checkHouse, checkProp, propOptions, propText, standardPiece } from '../src/index'

const era = "{ type: 'string', enum: ['classic', 'rustic', 'modern'], default: 'classic' }"
const paint = "{ type: 'string', anyOf: [{enum: ['bare']}, {format: 'color'}], default: 'bare', means: 'color' }"
const file = (options: string) => `export const options = {
  ${options}
}
export default () => ({parts: [part('box', {shape: 'box', size: [1,1,1], surface: 'wood'})]})`

test('a piece can name a color beside other choices and the usual era marks itself', async () => {
  const result = await checkProp(file(`paint: ${paint}, era: ${era}`))
  expect(result.problems).toEqual([])
  expect(result.controls.map(({ name, means }) => [name, means])).toEqual([
    ['paint', 'color'],
    ['era', 'era'],
  ])
  expect((await standardPiece('sofa'))!.options.properties.era).toMatchObject({ means: 'era' })
  const { schema } = await propOptions(file(`era: ${era.replaceAll('classic', 'old')}`))
  expect(schema!.properties.era!.means).toBeUndefined()
})

test.each([
  [`paint: ${paint.replace("means: 'color'", "means: 'accent'")}`, 'means must be'],
  [`wood: ${paint}, paint: ${paint}`, 'already means "color"'],
  [`era: ${era}, style: ${era.replace('}', ", means: 'era' }")}`, 'already means "era"'],
  [`cloth: ${era.replace('}', ", means: 'color' }")}`, 'only a color'],
  ["cloth: {type: 'boolean', default: true, means: 'material'}", 'list of texts'],
  ["style: {type: 'string', format: 'color', default: '#ffffff', means: 'era'}", 'list of texts'],
])('a bad declaration names the line of %s', async (options, message) => {
  const { problems } = await propOptions(file(options))
  expect(problems[0]).toMatchObject({ message: expect.stringContaining(message), line: 2 })
})

test('workshop meanings survive saving a file and duplicates are caught in the recipe too', async () => {
  const steps = [
    `const paint = param("Paint", "#112233", {means: "color"})
    const stuff = param("Stuff", "wood", {options: ["wood", "metal"], means: "material"})
    part("box", {shape: "box", size: [1,1,1], surface: stuff + ":" + paint})`,
  ]
  const { draft, stopped } = await rebuild({ steps, values: {} }, undefined)
  expect(stopped).toEqual([])
  const { controls, parts } = draft
  const piece = { type: 'custom', parts, recipe: { controls, steps, values: {} } }
  const made = await propText(piece)
  if (made.text === undefined) throw new Error(made.problem)
  expect((await checkProp(made.text)).controls.map((c) => c.means)).toEqual(['color', 'material'])
  controls.push({ ...controls[0]!, name: 'other' })
  expect(checkHouse(bench(piece))[0]).toMatchObject({
    path: ['objects', 0, 'recipe', 'controls', 2, 'means'],
    message: expect.stringContaining('already means'),
  })
  const bad = await rebuild({ steps: [...steps, 'param("Extra", "#111111", {means:"color"})'], values: {} }, undefined)
  expect(bad.stopped).toHaveLength(1)
})
