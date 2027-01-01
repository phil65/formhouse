import { describe, expect, test } from 'bun:test'
import { describeHouse } from '../src/agent/text.js'
import { planText } from '../src/agent/plan.js'
import { exampleHouse } from '../src/example.js'
import { buildGeoScenery } from '../src/geo/index.js'
import { buildingFaults } from '../src/house/building-check.js'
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

  test('says of ways into a house what its warnings say', async () => {
    const isTold = (house: House) =>
      buildingFaults(house).some(({ message }) => /no way leads|no stairs lead/.test(message))
    const isShown = (house: House) => {
      const { floors, unreachable } = houseTopology(house)
      return unreachable.length > 0 || floors.some(({ connected }) => !connected)
    }
    const { house } = growPlan({ bedrooms: 2, baths: 1, storeys: 2, rooms: ['living', 'kitchen'], seed: 1 })
    expect([isTold(house!), isShown(house!)]).toEqual([false, false])
    // Without any one of its doors, or its stairs.
    const broken = house!.floors.flatMap(({ walls }, f) =>
      walls.flatMap(({ openings }, w) =>
        openings.flatMap(({ type }, o) => {
          if (type === 'window') return []
          const copy = structuredClone(house!)
          copy.floors[f]!.walls[w]!.openings.splice(o, 1)
          return [copy]
        }),
      ),
    )
    broken.push({ ...house!, objects: house!.objects.filter(({ type }) => !type.includes('stairs')) })
    for (const one of broken) expect(isShown(one)).toBe(isTold(one))

    const closed = structuredClone(house!)
    for (const { walls } of closed.floors)
      for (const wall of walls) if (wall.exterior) wall.openings = wall.openings.filter(({ type }) => type === 'window')
    expect(houseTopology(closed).floors[0]!.connected).toBe(false)
    expect(houseDigest(closed)).toContain('NO ACCESS')

    // Nobody has begun with the inside of these: no stairs in them is no fault.
    const { grown } = await growScenery({ style: 'fachwerk', seed: 1, village: { houses: 12, ways: ['Mill Lane'] } })
    const shells = grown!.houses.filter((one) => one.house.floors.length > 1)
    expect(shells.length).toBeGreaterThan(0)
    for (const one of shells) expect(houseDigest(one.house)).not.toMatch(/NO ACCESS|UNREACHABLE/)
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

  test('settled review cases: detached-door garage, flat stairwell door, upstairs French window, custom ladder, west-door cellar canvas, bypassable rooms', () => {
    // 1. Detached-door garage (exterior garage door, no inner door) is reachable, not UNREACHABLE.
    const detachedGarage = multiStorey()
    for (const wall of detachedGarage.floors[0]!.walls) {
      wall.openings = wall.openings.filter((o) => o.id !== 'garage-door')
    }
    const dgTopo = houseTopology(detachedGarage)
    expect(dgTopo.unreachable).toEqual([])
    expect(houseDigest(detachedGarage)).not.toContain('UNREACHABLE')

    // 4a. Upper storey with exterior glassdoor (French window) and no stairs stays connected: false.
    const frenchUpper = multiStorey()
    frenchUpper.objects = frenchUpper.objects.filter((o) => o.type !== 'stairs')
    const upperWest = frenchUpper.floors[1]!.walls.find((w) => w.exterior)!
    upperWest.openings.push({
      id: 'french-win',
      type: 'glassdoor',
      at: 1.5,
      width: 1.2,
      height: 2.1,
      sill: 0,
    })
    expect(houseTopology(frenchUpper).floors[1]!.connected).toBe(false)

    // 4b. Custom ladder/stair piece connects the upper storey.
    frenchUpper.objects.push({
      id: 'loft-ladder',
      type: 'custom',
      as: 'stairs',
      name: 'Wooden ladder',
      floor: 'ground',
      position: [5.8, 3.5],
      rotation: 0,
      size: [0.8, 2.0, 2.85],
    })
    expect(houseTopology(frenchUpper).floors[1]!.connected).toBe(true)

    // 5. Cellar as floors[0] + west-facing front door on ground floor (floors[1]) -> zero Outside overlap in houseCanvas.
    const cellarWest = multiStorey()
    const groundFloor0 = cellarWest.floors[0]!
    // Strip south/north exterior openings and place a single west front door on ground floor.
    for (const w of groundFloor0.walls) if (w.exterior) w.openings = []
    const westWall = groundFloor0.walls.find((w) => w.exterior && w.from[0] === 0 && w.to[0] === 0)!
    westWall.openings.push({ id: 'front-door', type: 'door', at: 2, width: 1, height: 2.1, sill: 0 })
    // Put a cellar below ground floor so ground is floors[1].
    cellarWest.floors.unshift({
      id: 'cellar',
      name: 'Cellar',
      height: 2.2,
      elevation: -2.4,
      walls: [],
      rooms: [
        {
          id: 'vault',
          name: 'Vault',
          outline: [
            [0, 0],
            [6, 0],
            [6, 6],
            [0, 6],
          ],
          floor: 'concrete',
          walls: 'concrete',
        },
      ],
    })
    const cellarCanvas = expectValidCanvas(houseCanvas(cellarWest), 20)
    const outsideCard = cellarCanvas.nodes.find((n) => n.id === 'outside')!
    const cellarGroup = cellarCanvas.nodes.find((n) => n.id === 'floor-cellar')!
    expect(outsideCard.x).toBeGreaterThanOrEqual(cellarGroup.x + cellarGroup.width)

    // 8. Flat whose front-door sits in an inner wall (to an undrawn stairwell) keeps an entrance link.
    const flat = exampleHouse()
    flat.building = { storey: 2, storeys: 4 }
    flat.floors[0]!.walls[0]!.exterior = false
    const flatTopo = houseTopology(flat)
    expect(flatTopo.links.some((l) => l.to === 'outside')).toBe(true)
    expect(houseMermaid(flat)).toContain('Outside')

    // 10. Bypassable room (hall -> living & kitchen -> dining) does not falsely flag walkthroughFor.
    const loopHouse = blankHouse('Loop', { floor: 'Ground', room: 'Hall' })
    loopHouse.floors[0]!.rooms = [
      {
        id: 'hall',
        name: 'Hall',
        outline: [
          [0, 0],
          [10, 0],
          [10, 2],
          [0, 2],
        ],
        floor: 'tiles',
        walls: '#fff',
      },
      {
        id: 'living',
        name: 'Living',
        outline: [
          [0, 2],
          [5, 2],
          [5, 6],
          [0, 6],
        ],
        floor: 'parquet',
        walls: '#fff',
      },
      {
        id: 'kitchen',
        name: 'Kitchen',
        outline: [
          [5, 2],
          [10, 2],
          [10, 6],
          [5, 6],
        ],
        floor: 'tiles',
        walls: '#fff',
      },
      {
        id: 'dining',
        name: 'Dining',
        outline: [
          [0, 6],
          [10, 6],
          [10, 8],
          [0, 8],
        ],
        floor: 'parquet',
        walls: '#fff',
      },
    ]
    loopHouse.floors[0]!.walls.push(
      {
        id: 'w-hlk',
        from: [0, 2],
        to: [10, 2],
        thickness: 0.12,
        exterior: false,
        openings: [
          { id: 'd-hl', type: 'door', at: 2.5, width: 0.9, height: 2.1, sill: 0 },
          { id: 'd-hk', type: 'door', at: 7.5, width: 0.9, height: 2.1, sill: 0 },
        ],
      },
      { id: 'w-lk', from: [5, 2], to: [5, 6], thickness: 0.12, exterior: false, openings: [] },
      {
        id: 'w-d',
        from: [0, 6],
        to: [10, 6],
        thickness: 0.12,
        exterior: false,
        openings: [
          { id: 'd-ld', type: 'door', at: 2.5, width: 0.9, height: 2.1, sill: 0 },
          { id: 'd-kd', type: 'door', at: 7.5, width: 0.9, height: 2.1, sill: 0 },
        ],
      },
    )
    const loopTopo = houseTopology(loopHouse)
    expect(loopTopo.floors[0]!.rooms.find((r) => r.id === 'living')!.walkthroughFor).toEqual([])
    expect(loopTopo.floors[0]!.rooms.find((r) => r.id === 'kitchen')!.walkthroughFor).toEqual([])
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

  test('settled scenery review cases: city park landmark block, no bogus city omitted badge, exact outside id matching', async () => {
    // 2. City park landmark attaches to the park block (not block-1-1).
    const { grown: parkCity } = await growScenery({
      seed: 2,
      style: 'suburb',
      city: { avenues: 4, streets: 4, houses: 24 },
      landmark: 'lighthouse',
      changes: { 'block-3-2': 'none' },
    })
    const pcTopo = sceneryTopology(parkCity!)
    const lmEdge = pcTopo.edges.find((e) => e.kind === 'landmark')
    expect(lmEdge).toBeDefined()
    expect(lmEdge!.from).toBe('block-3-2')

    // 6. City with more ways than maxWays does not emit a bogus "Minor ways omitted" badge in Mermaid.
    expect(pcTopo.ways.length).toBeGreaterThan(4)
    const cityMmd = sceneryMermaid(parkCity!, { maxWays: 4 })
    expectValidMermaid(cityMmd)
    expect(cityMmd).not.toContain('Minor ways omitted')

    // 7. Ways named "Fountain Street" / "Lamplighter Lane" do not inflate fountain/lamp counts.
    const { grown: namedVillage } = await growScenery({
      seed: 3,
      style: 'fachwerk',
      village: { houses: 8, ways: ['Fountain Street', 'Lamplighter Lane'] },
    })
    const nvTopo = sceneryTopology(namedVillage!)
    expect(nvTopo.outside?.fountains ?? 0).toBeLessThanOrEqual(1)
  })

  test('counts free houses separately even beside named open places', async () => {
    const box = (x: number, y: number, half: number): [number, number][] => [
      [x - half, y - half],
      [x + half, y - half],
      [x + half, y + half],
      [x - half, y + half],
    ]
    const { scenery } = buildGeoScenery(
      {
        origin: { lon: 9, lat: 48, elevation: 0 },
        open: [
          { id: 'plaza', name: 'Platz', is: 'square', outline: box(0, 0, 14) },
          { id: 'court', name: 'Hof', is: 'square', outline: box(70, 40, 12) },
        ],
        ways: [
          {
            name: 'Main',
            is: 'street',
            wide: 6,
            line: [
              [-140, 0],
              [0, 0],
              [140, 0],
            ],
          },
        ],
        buildings: [
          { id: 'a', footprint: box(-5, 19.5, 4), floors: 2 },
          { id: 'b', footprint: box(7, 19.5, 4), floors: 2 },
          { id: 'c', footprint: box(67, 57.5, 4.5), floors: 2 },
          { id: 'd', footprint: box(-55, 9.5, 4.5), floors: 2 },
        ],
      },
      { size: 300 },
    )
    const { places, ways } = sceneryTopology((await growScenery(scenery)).grown!)
    const at = (id: string) => places.find((one) => one.id === id)?.houses
    expect(places.filter((p) => p.kind === 'house')).toHaveLength(4)
    expect(places.map((p) => p.id)).toContain('plaza')
    expect(places.map((p) => p.id)).toContain('court')
    expect([at('plaza'), at('court')]).toEqual([undefined, undefined])
    expect(ways.reduce((sum, { houses }) => sum + houses, 0)).toBe(0)
  })
})

test('ordinary houses count at the named open place they face', async () => {
  const { grown, problems } = await growScenery({
    style: 'fachwerk',
    trees: 0,
    outside: 'none',
    ground: { size: 120 },
    layout: {
      open: [
        {
          id: 'market',
          is: 'square',
          outline: [
            [-10, -8],
            [10, -8],
            [10, 8],
            [-10, 8],
          ],
        },
        {
          id: 'court',
          is: 'yard',
          outline: [
            [30, -6],
            [44, -6],
            [44, 6],
            [30, 6],
          ],
        },
      ],
      ways: [
        {
          name: 'Broad',
          is: 'street',
          wide: 6,
          line: [
            [-62, 0],
            [62, 0],
          ],
        },
      ],
      plots: [
        { id: 'shop', way: 'market', at: [0, 18], rotation: 0, half: [8, 9], height: 0 },
        { id: 'barn', way: 'court', at: [37, 16], rotation: 0, half: [8, 9], height: 0 },
      ],
    },
  })
  expect(problems).toEqual([])
  const { places, ways } = sceneryTopology(grown!)
  expect(['market', 'court'].map((id) => places.find((p) => p.id === id)?.houses)).toEqual([1, 1])
  expect(ways.every((w) => w.houses === 0)).toBe(true)
})
