import { describe, expect, test } from 'bun:test'
import { describeHouse } from '../src/agent/text.js'
import { planText } from '../src/agent/plan.js'
import { exampleHouse } from '../src/example.js'
import {
  blankHouse,
  type CanvasDocument,
  growPlan,
  type House,
  houseCanvas,
  houseCanvasData,
  houseDigest,
  houseMarkdown,
  houseMermaid,
  houseTopology,
} from '../src/index.js'
import {
  describeScenery,
  growScenery,
  sceneryCanvas,
  sceneryCanvasData,
  sceneryDigest,
  sceneryMarkdown,
  sceneryMermaid,
  sceneryTopology,
} from '../src/scenery/index.js'
import multiStoreyJson from './house.json'

const multiStorey = (): House => structuredClone(multiStoreyJson as unknown as House)

/** Structural syntax assertions for generated Mermaid flowcharts. */
function expectValidMermaid(diagram: string) {
  const lines = diagram.split('\n')
  expect(lines[0]).toMatch(/^flowchart (LR|TB)$/)
  let depth = 0
  for (const line of lines.slice(1)) {
    if (/^\s*subgraph\s+[A-Za-z_][A-Za-z0-9_]*\s+\["[^"]*"\]$/.test(line)) {
      depth++
      continue
    }
    if (/^\s*end$/.test(line)) {
      depth--
      expect(depth).toBeGreaterThanOrEqual(0)
      continue
    }
    // No bare unescaped pipes inside edge label quotes |"..."|
    for (const match of line.matchAll(/\|"([^"]*)"\|/g)) {
      expect(match[1]).not.toContain('|')
    }
    // No raw angle-bracket HTML tags other than <br/>
    const withoutBr = line.replaceAll('<br/>', '')
    expect(withoutBr).not.toMatch(/<[a-zA-Z/][^>]*>/)
  }
  expect(depth).toBe(0)
  expect(diagram).not.toContain('NaN')
  expect(diagram).not.toContain('Infinity')
  expect(diagram).not.toContain('undefined')
}

/** Structural assertions for JSON Canvas 1.0 documents, including zero pairwise text-card overlaps. */
function expectValidCanvas(json: string, minGap = 0): CanvasDocument {
  const doc = JSON.parse(json) as CanvasDocument
  expect(Array.isArray(doc.nodes)).toBe(true)
  expect(Array.isArray(doc.edges)).toBe(true)
  const ids = new Set<string>()
  for (const node of doc.nodes) {
    expect(ids.has(node.id)).toBe(false)
    ids.add(node.id)
    expect(Number.isFinite(node.x)).toBe(true)
    expect(Number.isFinite(node.y)).toBe(true)
    expect(Number.isFinite(node.width) && node.width > 0).toBe(true)
    expect(Number.isFinite(node.height) && node.height > 0).toBe(true)
    if (node.type === 'text') expect(typeof node.text).toBe('string')
  }
  const texts = doc.nodes.filter((n) => n.type === 'text')
  for (let i = 0; i < texts.length; i++) {
    const a = texts[i]!
    for (let j = i + 1; j < texts.length; j++) {
      const b = texts[j]!
      const sepX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width))
      const sepY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height))
      expect(Math.max(sepX, sepY)).toBeGreaterThanOrEqual(minGap)
    }
  }
  for (const edge of doc.edges) {
    expect(ids.has(edge.fromNode)).toBe(true)
    expect(ids.has(edge.toNode)).toBe(true)
  }
  return doc
}

/** Verify every GFM table in Markdown has consistent column counts per table. */
function expectValidMarkdownTables(md: string) {
  const lines = md.split('\n')
  let cols = 0
  for (const line of lines) {
    if (line.startsWith('| ')) {
      // Count unescaped pipes.
      const count = line.replaceAll('\\|', '').split('|').length - 2
      if (cols === 0) cols = count
      else expect(count).toBe(cols)
    } else {
      cols = 0
    }
  }
}

describe('house compact representations', () => {
  test('exampleHouse digest, Mermaid, Markdown and JSON Canvas are compact and accurate', () => {
    const house = exampleHouse()
    const topo = houseTopology(house)
    expect(topo.floors).toHaveLength(1)
    expect(topo.floors[0]!.rooms).toHaveLength(1)
    expect(topo.floors[0]!.rooms[0]!.zone).toBe('full')
    expect(topo.floors[0]!.rooms[0]!.windows).toEqual(['east', 'south'])
    expect(topo.links).toHaveLength(1)
    expect(topo.links[0]!.to).toBe('outside')
    expect(topo.links[0]!.side).toBe('south')

    const digest = houseDigest(house)
    expect(digest).toContain('House: Garden house')
    expect(digest).toContain('outside(S) -[glassdoor]-> room')
    expect(digest.length).toBeLessThan(planText(house).length / 2)

    const mmd = houseMermaid(house)
    expectValidMermaid(mmd)
    expect(mmd).toContain('glass door (S)')

    const md = houseMarkdown(house)
    expectValidMarkdownTables(md)
    expect(md).toContain('# Garden house')
    expect(md).toContain('```mermaid')

    const canvas = expectValidCanvas(houseCanvas(house))
    expect(canvas.nodes.some((n) => n.type === 'group')).toBe(true)
    expect(canvas.edges).toHaveLength(1)
  })

  test('multi-storey house captures compass zones, hub connections, walkthroughs and stairs', () => {
    const house = multiStorey()
    const topo = houseTopology(house, { freeFloor: true, quantities: true })
    expect(topo.floors).toHaveLength(2)
    expect(topo.stairs).toHaveLength(1)
    expect(topo.stairs[0]!.fromFloor).toBe('ground')
    expect(topo.stairs[0]!.fromRoom).toBe('hall')
    expect(topo.stairs[0]!.toFloor).toBe('upper')
    expect(topo.stairs[0]!.toRoom).toBe('landing')
    expect(topo.quantities!.floorArea).toBeGreaterThan(100)

    const kitchen = topo.floors[0]!.rooms.find((r) => r.id === 'kitchen')!
    expect(kitchen.walkthroughFor).toContain('garage')
    expect(kitchen.free!.ratio).toBeGreaterThan(0)
    expect(kitchen.free!.emptySpot).toBeGreaterThan(0)

    const digest = houseDigest(house)
    expect(digest).toContain('landing -[door]- bedroom, child, bath, craft')
    expect(digest).toContain('stairs: ground/hall -> upper/landing')
    expect(digest).toContain('walkthrough for garage')
    // Anchor furniture (sofa, table, fireplace) ranked ahead of small decor/pets (cat)
    const livingLine = digest.split('\n').find((l) => l.includes('living "Living room"'))!
    expect(livingLine).toContain('sofa')
    expect(livingLine).toContain('table')
    expect(livingLine).toContain('fireplace')
    expect(livingLine).not.toContain('cat')
    // Significantly more compact than agent planText and full describeHouse
    expect(digest.length).toBeLessThan(planText(house).length / 3)
    expect(digest.length).toBeLessThan(describeHouse(house).length / 4)
    // No 2D ASCII-art grids
    expect(digest).not.toMatch(/[┌┐└┘├┤┬┴┼─│]/u)

    const mmd = houseMermaid(house, { direction: 'TB', dimensions: true })
    expectValidMermaid(mmd)
    expect(mmd).toContain('· win N,S,W')
    expect(mmd).toContain('-.->|"stairs ↑')

    const md = houseMarkdown(house, { quantities: true, freeFloor: true })
    expectValidMarkdownTables(md)
    expect(md).toContain('## Quantities')
    expect(md).toContain('| Free floor |')

    const canvas = expectValidCanvas(houseCanvas(house), 28)
    // North-up check: child (NW) must have smaller canvas Y than bedroom (SW)
    const childNode = canvas.nodes.find((n) => n.id === 'room-upper-child')!
    const bedNode = canvas.nodes.find((n) => n.id === 'room-upper-bedroom')!
    expect(childNode.y).toBeLessThan(bedNode.y)
    // Stair edge connects ground hall to upper landing with arrow
    expect(
      canvas.edges.some(
        (e) => e.fromNode === 'room-ground-hall' && e.toNode === 'room-upper-landing' && e.toEnd === 'arrow',
      ),
    ).toBe(true)
  })

  test('works cleanly on unfilled growPlan multi-storey house without throwing', () => {
    const plan = growPlan({ bedrooms: 3, baths: 2, storeys: 2, rooms: ['living', 'kitchen', 'dining'], seed: 1 })
    expect(plan.house).toBeDefined()
    const digest = houseDigest(plan.house!)
    expect(digest).toContain('2 storeys')
    expect(digest).toContain('stairs:')
    expectValidMermaid(houseMermaid(plan.house!))
    expectValidMarkdownTables(houseMarkdown(plan.house!))
    expectValidCanvas(houseCanvas(plan.house!), 28)
  })

  test('detects disconnected rooms, isolated upper storeys, balconies and open boundaries', () => {
    const house = multiStorey()
    // Remove door to study so it becomes unreachable; remove stairs so upper floor loses vertical access.
    for (const wall of house.floors[0]!.walls) {
      wall.openings = wall.openings.filter((o) => !o.id.includes('study'))
    }
    house.objects = house.objects.filter((o) => o.type !== 'stairs')
    // Mark craft room as an open roof terrace.
    house.floors[1]!.rooms.find((r) => r.id === 'craft')!.open = true

    const topo = houseTopology(house)
    expect(topo.unreachable).toContainEqual({ floor: 'ground', room: 'study' })
    expect(topo.floors[1]!.connected).toBe(false)

    const digest = houseDigest(house)
    expect(digest).toContain('UNREACHABLE')
    expect(digest).toContain('Unreachable: ground/study')
    expect(digest).toContain('NO ACCESS')
    expect(digest).toContain('balcony/open')

    const mmd = houseMermaid(house)
    expectValidMermaid(mmd)
    expect(mmd).toContain(':::unreachable')
    expect(mmd).toContain(':::open')
    expect(mmd).toContain('no access')

    const canvas = houseCanvasData(house)
    expect(canvas.nodes.find((n) => n.id === 'room-ground-study')?.color).toBe('1')
    expect(canvas.nodes.find((n) => n.id === 'room-upper-craft')?.color).toBe('4')
  })

  test('renders electrical circuits, troubles and pipes in digest, Mermaid systems view and Markdown', () => {
    const house = exampleHouse()
    house.objects.push(
      { id: 'fusebox', type: 'fusebox', floor: 'ground', position: [0.3, 0.3], rotation: 0 },
      { id: 'sock-1', type: 'socket', floor: 'ground', position: [3.5, 0.3], rotation: 0, circuit: 'c1' },
      { id: 'stove-1', type: 'stove', floor: 'ground', position: [3.5, 0.8], rotation: 0, power: 4500 },
    )
    house.circuits = [{ id: 'c1', name: 'Kitchen "Main" | 1', fuse: 16, wire: 1.5 }]
    house.lines = [
      {
        id: 'p1',
        type: 'power',
        floor: 'ground',
        state: 'measured',
        path: [
          [0.3, 0.3, 1.5],
          [3.5, 0.3, 0.3],
        ],
      },
      {
        id: 'w1',
        type: 'cold',
        floor: 'ground',
        state: 'planned',
        path: [
          [0.3, 0.3, 0.5],
          [3.5, 2.5, 0.5],
        ],
      },
    ]

    const digest = houseDigest(house)
    expect(digest).toContain('Systems:')
    expect(digest).toContain('circuit c1')
    expect(digest).toContain('exceeds circuit capacity')
    expect(digest).toContain('cold×1')

    const sysMmd = houseMermaid(house, { view: 'systems' })
    expectValidMermaid(sysMmd)
    expect(sysMmd).toContain('Fuse box')
    expect(sysMmd).toContain(':::trouble')
    expect(sysMmd).toContain('Pipes &amp; network')

    const md = houseMarkdown(house)
    expectValidMarkdownTables(md)
    expect(md).toContain('## Systems')
    expect(md).toContain('Kitchen "Main" \\| 1')
  })

  test('handles empty houses and houses without circuits gracefully', () => {
    const empty = blankHouse('Empty', { floor: 'Ground', room: 'Room' })
    empty.floors = []
    empty.roofs = []
    expect(houseDigest(empty)).toContain('0 storeys')
    expectValidMermaid(houseMermaid(empty))
    expectValidMermaid(houseMermaid(empty, { view: 'systems' }))
    expectValidMarkdownTables(houseMarkdown(empty))
    expectValidCanvas(houseCanvas(empty))

    const blankFloor = blankHouse('Blank floor', { floor: 'Ground', room: 'Room' })
    blankFloor.floors[0]!.rooms = []
    blankFloor.floors[0]!.walls = []
    expect(houseDigest(blankFloor)).toContain('(no rooms)')
    expectValidMermaid(houseMermaid(blankFloor))
    expectValidCanvas(houseCanvas(blankFloor))
  })

  test('escapes special characters, reserved Mermaid keywords and colliding IDs cleanly', () => {
    const house = exampleHouse()
    house.name = 'Haus "Nord" | <Test> `1`'
    house.floors[0]!.id = 'end'
    house.floors[0]!.name = 'EG [Main] | <0>'
    house.floors[0]!.rooms[0]!.id = 'subgraph'
    house.floors[0]!.rooms[0]!.name = 'Küche "A" | <B>\nLine2'
    house.floors[0]!.rooms.push({
      id: 'sub-graph',
      name: 'Class | `Note`',
      outline: [
        [4, 0],
        [7, 0],
        [7, 3],
        [4, 3],
      ],
      floor: 'tiles',
      walls: '#fff',
    })
    // Add colliding sanitized IDs: 'room-1' and 'room_1'
    house.floors[0]!.rooms.push(
      {
        id: 'room-1',
        name: 'Room Dash',
        outline: [
          [0, 3],
          [2, 3],
          [2, 5],
          [0, 5],
        ],
        floor: 'planks',
        walls: '#fff',
      },
      {
        id: 'room_1',
        name: 'Room Under',
        outline: [
          [2, 3],
          [4, 3],
          [4, 5],
          [2, 5],
        ],
        floor: 'planks',
        walls: '#fff',
      },
    )
    for (const o of house.objects) if (o.floor) o.floor = 'end'

    const mmd = houseMermaid(house)
    expectValidMermaid(mmd)
    expect(mmd).toContain('#quot;A#quot;')
    expect(mmd).not.toContain('\nLine2')
    // Distinct node IDs for room-1 and room_1
    expect(mmd).toContain('r_end_room_1[')
    expect(mmd).toContain('r_end_room_1_2[')

    const md = houseMarkdown(house)
    expectValidMarkdownTables(md)
    expect(md).toContain('Küche "A" \\| <B> Line2')

    expectValidCanvas(houseCanvas(house))
  })

  test('is strictly deterministic across repeated invocations', () => {
    const house = multiStorey()
    expect(houseDigest(house)).toBe(houseDigest(house))
    expect(houseMermaid(house)).toBe(houseMermaid(house))
    expect(houseMarkdown(house)).toBe(houseMarkdown(house))
    expect(houseCanvas(house)).toBe(houseCanvas(house))
  })
})

describe('scenery compact representations', () => {
  test('village scenery produces compact digest, valid Mermaid, Markdown and JSON Canvas', async () => {
    const { grown } = await growScenery({
      seed: 7,
      style: 'fachwerk',
      ground: { hills: 9 },
      village: { houses: 12, ways: ['Mill Lane', 'Church Way', 'Long Street'] },
    })
    const topo = sceneryTopology(grown!)
    expect(topo.kind).toBe('village')
    expect(topo.houses).toBe(12)
    expect(topo.ways).toHaveLength(3)

    const digest = sceneryDigest(grown!)
    expect(digest).toContain('Scenery: fachwerk (village, seed 7)')
    expect(digest).toContain('relief 9 m')
    expect(digest).toContain('Mill Lane')
    expect(digest.length).toBeLessThan(describeScenery(grown!).length * 0.7)

    const mmd = sceneryMermaid(grown!)
    expectValidMermaid(mmd)
    expect(mmd).toContain('Mill Lane')

    const md = sceneryMarkdown(grown!)
    expectValidMarkdownTables(md)
    expect(md).toContain('## Street Network')
    expect(md).toContain('## Ways')

    const canvas = expectValidCanvas(sceneryCanvas(grown!))
    expect(canvas.nodes.some((n) => n.id === 'place-square')).toBe(true)
    expect(canvas.edges.length).toBeGreaterThanOrEqual(3)

    // Determinism
    expect(sceneryDigest(grown!)).toBe(digest)
    expect(sceneryMermaid(grown!)).toBe(mmd)
    expect(sceneryCanvas(grown!)).toBe(JSON.stringify(sceneryCanvasData(grown!), null, 2))
  })

  test('city scenery maps blocks, square, avenues and streets cleanly', async () => {
    const { grown } = await growScenery({
      seed: 2,
      style: 'suburb',
      city: { avenues: 3, streets: 3, houses: 18 },
    })
    const topo = sceneryTopology(grown!)
    expect(topo.kind).toBe('city')
    expect(topo.places.some((p) => p.kind === 'square')).toBe(true)
    expect(topo.edges.length).toBeGreaterThanOrEqual(4)

    const digest = sceneryDigest(grown!)
    expect(digest).toContain('Scenery: suburb (city, seed 2)')
    expectValidMermaid(sceneryMermaid(grown!))
    expectValidMarkdownTables(sceneryMarkdown(grown!))
    expectValidCanvas(sceneryCanvas(grown!))
  })

  test('layout scenery (old-town with river, landmark and commercial uses) contracts minor ways cleanly', async () => {
    const { grown } = await growScenery({
      seed: 3,
      style: 'suburb',
      layout: 'old-town',
      water: { river: 'Mill Brook' },
      landmark: 'lighthouse',
      uses: 'mixed',
    })
    const topo = sceneryTopology(grown!)
    expect(topo.kind).toBe('layout')
    expect(topo.waters.some((w) => w.name === 'Mill Brook')).toBe(true)
    expect(topo.places.some((p) => p.kind === 'landmark')).toBe(true)
    expect(topo.uses.length).toBeGreaterThan(0)

    const digest = sceneryDigest(grown!)
    expect(digest).toContain('Mill Brook (river,')
    expect(digest).toContain('Lighthouse')
    expect(digest).toContain('Uses:')
    // Consecutive duplicate junction names are collapsed and multi-way hubs stay concise
    expect(digest).not.toContain('sheep-street -> sheep-street')
    expect(digest).toContain('high-street (+2)')
    expect(digest.length).toBeLessThan(describeScenery(grown!).length * 0.4)

    const mmd = sceneryMermaid(grown!, { maxWays: 8 })
    expectValidMermaid(mmd)
    expect(mmd).toContain('Minor ways omitted')
    expect(mmd).toContain('Mill Brook')

    expectValidMarkdownTables(sceneryMarkdown(grown!))
    expectValidCanvas(sceneryCanvas(grown!), 24)
  })

  test('escapes special characters in scenery way names cleanly', async () => {
    const { grown } = await growScenery({
      seed: 1,
      style: 'fachwerk',
      village: { houses: 6, ways: ['"Old" Mill | Lane', 'St. <John> `Way`'] },
    })
    const mmd = sceneryMermaid(grown!)
    expectValidMermaid(mmd)
    expect(mmd).toContain('#quot;Old#quot; Mill / Lane')

    const md = sceneryMarkdown(grown!)
    expectValidMarkdownTables(md)
    expect(md).toContain('"Old" Mill \\| Lane')
  })
})
