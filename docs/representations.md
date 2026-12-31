# Compact Text Representations

`formhouse` holds rich geometric and architectural data for both single buildings (`House`) and whole settlements (`Grown`).
Existing text helpers (`describeHouse`, `planText`, `describeScenery`) are built for editing agents: they list raw wall
endpoints, opening offsets, and plot-ID ranges so an agent can issue exact edits. That makes them 4–10× larger than needed
when a reader only wants to understand spatial structure, evaluate architectural quality, or render a diagram.

This module adds a shared, pure-JS topology layer (`houseTopology`, `sceneryTopology`) and four complementary text
representations on top of it — zero external dependencies, zero WebGL, browser- and Node-safe, deterministic, and running in
a few milliseconds.

## Consumers & Format Choices

| Representation | Entry points | Primary consumer | What it optimizes for |
| --- | --- | --- | --- |
| **Semantic Digest** | `houseDigest`, `sceneryDigest` | AI agents, decision models, CLI summaries | Highest architectural signal per token (~90–450 tokens). Qualitative compass sectors (`NW`, `center`, `SE`), net areas, clear sizes, daylight sides, reachability/walkthrough flags, hub-grouped circulation, stairs, electrical troubles, and street-network metrics. |
| **Mermaid Flowchart** | `houseMermaid`, `sceneryMermaid` | Humans, `contexter`, GitHub PRs, Obsidian, LLMs | Native visual circulation & systems graphs (`flowchart LR`/`TB`). Multi-storey subgraphs, solid door vs. thick open-passage vs. dashed stair links, unreachable room highlighting, electrical `view: 'systems'`, and junction-contracted settlement street backbones. |
| **Markdown Brief** | `houseMarkdown`, `sceneryMarkdown` | Humans, `contexter`, docs, PR reviews | Complete one-page architectural spec: metadata summary, embedded Mermaid diagram (optional), GFM room/way/quantities/systems schedules. |
| **JSON Canvas 1.0** | `houseCanvas`, `houseCanvasData`, `sceneryCanvas`, `sceneryCanvasData` | `contexter`, Obsidian Canvas | **True 2D North-up geometry.** Mermaid's auto-layout loses compass orientation; JSON Canvas places room cards inside storey groups (and squares/blocks/landmarks/water in a settlement) at scaled plan coordinates with labeled door, stair, and street edges. |

### What Was Deliberately Left Out

- **No 2D ASCII-art floor grids.** BPE tokenization splits characters across rows unevenly and destroys 2D column alignment;
  models read qualitative compass sectors (`[SW]`, `[NE]`) + explicit adjacency lists (`hall -[door]- living, kitchen`) far
  more reliably and in a fraction of the tokens.
- **No GeoJSON.** RFC 7946 GeoJSON requires WGS84 longitude/latitude degrees (`[-180..180, -90..90]`). `formhouse` uses local
  metric coordinates `[east, north]` where settlements routinely reach `±170 m`, which is invalid latitude without a synthetic
  projection. JSON Canvas and `planSheet` SVG cover true 2D geometry cleanly in local units.
- **No Excalidraw JSON.** Excalidraw elements carry heavy visual-rendering boilerplate (`seed`, `versionNonce`, `roughness`,
  `boundElements`, strokes) with a low signal-to-token ratio compared to JSON Canvas 1.0 and Mermaid.
- **Expensive metrics stay opt-in.** `houseTopology` / `houseDigest` / `houseMarkdown` skip `freeFloor` / `emptySpot` and
  `quantities` by default so calls stay fast and work identically on unfilled `WrittenHouse` inputs (such as fresh `growPlan`
  outputs). Pass `{ freeFloor: true }` (on a filled house) or `{ quantities: true }` when needed.

## Footprint & Speed

Measured on `formhouse`'s built-in houses and generated sceneries (`tokens ≈ chars / 4`, warm average over 25 runs in Bun):

### Houses

| Input | Representation | Chars | ~Tokens | Time (ms) |
| --- | --- | --- | --- | --- |
| `exampleHouse()` (1 room) | `raw JSON` | 1,536 | 384 | — |
| | `planText` | 1,321 | 330 | 0.23 |
| | `planSheet` SVG | 2,941 | 735 | 0.57 |
| | **`houseDigest`** | **373** | **93** | 0.68 |
| | **`houseMermaid`** | **290** | **73** | 0.27 |
| | **`houseMarkdown`** | **717** | **179** | 0.25 |
| | **`houseCanvas`** | **887** | **222** | 0.44 |
| `test/house.json` (2 storeys, 10 rooms, 59 objects) | `raw JSON` | 11,572 | 2,893 | — |
| | `describeHouse` | 8,893 | 2,223 | 1.44 |
| | `planText` | 7,139 | 1,785 | 1.95 |
| | `planSheet` SVG (ground floor only) | 16,069 | 4,017 | 1.59 |
| | **`houseDigest`** | **1,565** | **391** | 5.57 |
| | **`houseMermaid`** | **1,292** | **323** | 2.12 |
| | **`houseMarkdown`** | **2,962** | **741** | 3.84 |
| | **`houseCanvas`** | **5,640** | **1,410** | 3.48 |
| `growPlan` (2 storeys, 10 rooms, unfilled) | `planText` | 5,102 | 1,276 | 0.67 |
| | **`houseDigest`** | **1,250** | **313** | 2.51 |
| | **`houseMermaid`** | **1,254** | **314** | 3.09 |
| | **`houseMarkdown`** | **2,688** | **672** | 2.37 |
| | **`houseCanvas`** | **5,048** | **1,262** | 2.49 |

### Sceneries

| Input | Representation | Chars | ~Tokens | Time (ms) |
| --- | --- | --- | --- | --- |
| `fachwerk` village (12 houses, 3 ways, 9 m hills) | `describeScenery` | 1,318 | 330 | 1.15 |
| | **`sceneryDigest`** | **631** | **158** | 1.71 |
| | **`sceneryMermaid`** | **468** | **117** | 1.56 |
| | **`sceneryMarkdown`** | **1,178** | **295** | 0.98 |
| | **`sceneryCanvas`** | **1,542** | **386** | 1.55 |
| `suburb` city (18 houses, 3×3 grid) | `describeScenery` | 2,159 | 540 | 2.37 |
| | **`sceneryDigest`** | **852** | **213** | 7.39 |
| | **`sceneryMermaid`** | **451** | **113** | 7.68 |
| | **`sceneryMarkdown`** | **1,361** | **340** | 7.51 |
| | **`sceneryCanvas`** | **1,826** | **457** | 7.47 |
| `old-town` + river + landmark + mixed uses (79 houses, 23 ways) | `describeScenery` | 5,790 | 1,448 | 2.38 |
| | **`sceneryDigest`** | **1,778** | **445** | 3.07 |
| | **`sceneryMermaid`** | **3,081** | **770** | 2.62 |
| | **`sceneryMarkdown`** | **5,910** | **1,478** | 1.90 |
| | **`sceneryCanvas`** | **16,341** | **4,085** | 2.06 |

## API Quick Reference

```ts
// Houses (`formhouse`)
import {
  houseTopology,  // HouseTopology structured IR
  houseDigest,    // Compact semantic text (~90–450 tokens)
  houseMermaid,   // Mermaid circulation ('circulation') or electrical ('systems') diagram
  houseMarkdown,  // GFM architectural brief with room/systems tables + optional Mermaid
  houseCanvas,    // JSON Canvas 1.0 string (North-up 2D spatial layout)
  houseCanvasData,// JSON Canvas 1.0 object
} from 'formhouse'

// Settlements (`formhouse/scenery`)
import {
  sceneryTopology,  // SceneryTopology structured IR
  sceneryDigest,    // Compact semantic settlement summary (~150–450 tokens)
  sceneryMermaid,   // Mermaid street-network backbone diagram
  sceneryMarkdown,  // GFM settlement brief with way table + optional Mermaid
  sceneryCanvas,    // JSON Canvas 1.0 string (North-up 2D settlement map)
  sceneryCanvasData,// JSON Canvas 1.0 object
} from 'formhouse/scenery'
```

## Real Example Outputs

### 1. Multi-Storey House — `houseDigest(house)` (`test/house.json`, 1,565 chars / ~391 tokens)

Furniture inside each room is ranked by architectural importance (standing floor furniture weighted by footprint & height ahead of flat rugs, hung/ceiling items, and small decor):

```text
House: Example house | 2 storeys | 13.5×8 m | 159.6 m² indoor | gable 42° (skylight×2, chimney, solar) + flat
Storey ground "Ground floor" (z=0.15 m, h=2.6 m, 90.8 m², entry: hall):
  - living "Living room" [W]: 36.9 m² (4.8×7.7 m), windows: N, S, W; christmastree, sofa, table, armchair, fireplace, coffeetable, +10 more
  - hall [center]: 14.5 m² (1.9×7.7 m), entry, no windows; dresser, mirror
  - kitchen [S]: 12 m² (2.8×4.3 m), walkthrough for garage, windows: S; kitchen, roundtable, fridge, chair×2
  - study [N]: 9.2 m² (2.8×3.3 m), windows: N; desk, shelf, chair
  - garage [E]: 18.2 m² (3.2×5.7 m), via kitchen, windows: E; car
Storey upper "Upstairs" (z=3 m, h=2.5 m, 68.9 m², entry: landing):
  - bedroom [SW]: 18.2 m² (4.8×3.8 m), windows: W; bed, wardrobe
  - child "Children's room" [NW]: 18.2 m² (4.8×3.8 m), windows: W; bed, shelf, rug
  - landing [center]: 11.4 m² (1.9×7.7 m), entry, no windows
  - bath "Bathroom" [SE]: 10.6 m² (2.8×3.8 m), windows: E; bathtub, basin, toilet
  - craft "Craft room" [NE]: 10.6 m² (2.8×3.8 m), windows: E; desk, chair
Connections:
  ground: outside(S) -[door]-> hall; outside(N) -[glassdoor]-> living; outside(S) -[garage]-> garage; kitchen -[door]- garage; hall -[door]- living, kitchen, study
  upper: landing -[door]- bedroom, child, bath, craft
  stairs: ground/hall -> upper/landing (stairs, rise 2.85 m)
Outside: plot 28×28 m (grass, winter day) | zones: Garden path (paving, 11.8 m²), Driveway (gravel, 35.8 m²), Terrace (planks, 18.5 m²) | tree, hedge, conifer×2, pickup, gardenshed, gardentable, +14 more
```

### 2. Multi-Storey House — `houseMermaid(house)` (1,292 chars / ~323 tokens)

Verified against `pele` (the Mermaid renderer used by `contexter`):

```mermaid
flowchart LR
  ext_outside(["Outside"]):::outside
  subgraph f_ground ["Ground floor · 90.8 m²"]
    r_ground_living["Living room<br/>36.9 m² · win N,S,W"]
    r_ground_hall["Hall<br/>14.5 m²"]:::entry
    r_ground_kitchen["Kitchen<br/>12 m² · win S"]
    r_ground_study["Study<br/>9.2 m² · win N"]
    r_ground_garage["Garage<br/>18.2 m² · win E"]
  end
  subgraph f_upper ["Upstairs · 68.9 m²"]
    r_upper_bedroom["Bedroom<br/>18.2 m² · win W"]
    r_upper_child["Children's room<br/>18.2 m² · win W"]
    r_upper_landing["Landing<br/>11.4 m²"]:::entry
    r_upper_bath["Bathroom<br/>10.6 m² · win E"]
    r_upper_craft["Craft room<br/>10.6 m² · win E"]
  end
  ext_outside ---|"door (S)"| r_ground_hall
  r_ground_garage ---|"door"| r_ground_kitchen
  ext_outside ---|"glass door (N)"| r_ground_living
  r_ground_hall ---|"door"| r_ground_living
  r_ground_hall ---|"door"| r_ground_kitchen
  r_ground_hall ---|"door"| r_ground_study
  ext_outside ---|"garage (S)"| r_ground_garage
  r_upper_bedroom ---|"door"| r_upper_landing
  r_upper_child ---|"door"| r_upper_landing
  r_upper_bath ---|"door"| r_upper_landing
  r_upper_craft ---|"door"| r_upper_landing
  r_ground_hall -.->|"stairs ↑ 2.85 m"| r_upper_landing
  classDef entry stroke-width:2px
  classDef outside stroke-dasharray:3 3
```

### 3. JSON Canvas 1.0 — `houseCanvas(exampleHouse())` & Multi-Room Separation

Both `houseCanvas` (`roomGap`, default `28` px) and `sceneryCanvas` (`nodeGap`, default `24` px) run a deterministic
2D separation pass after projecting North-up coordinates so adjacent rooms, clamped narrow hallways, and nearby street
junctions never overlap and edge labels have breathing room. On `test/house.json` (2 storeys, 10 rooms + `Outside`),
all 11 cards maintain ≥ 28 px clearance while preserving West-to-East and North-to-South plan geometry.

Single-room example (`houseCanvas(exampleHouse())`, 887 chars / ~222 tokens):

```json
{
  "nodes": [
    {
      "id": "floor-ground",
      "type": "group",
      "x": 0,
      "y": 0,
      "width": 400,
      "height": 320,
      "label": "Ground floor (10.9 m², z=0.15 m)"
    },
    {
      "id": "room-ground-room",
      "type": "text",
      "x": 40,
      "y": 40,
      "width": 320,
      "height": 240,
      "text": "**Garden house**\n10.9 m² (3.8×2.8 m)\nWindows: E, S\nchair, roundtable",
      "color": "5"
    },
    {
      "id": "outside",
      "type": "text",
      "x": 125,
      "y": 370,
      "width": 150,
      "height": 64,
      "text": "**Outside**\ngrass · 14×14 m",
      "color": "4"
    }
  ],
  "edges": [
    {
      "id": "edge-1",
      "fromNode": "outside",
      "toNode": "room-ground-room",
      "fromSide": "top",
      "toSide": "bottom",
      "fromEnd": "none",
      "toEnd": "none",
      "label": "glass door"
    }
  ]
}
```

### 4. Old-Town Scenery — `sceneryDigest(grown)` (1,778 chars / ~445 tokens)

```text
Scenery: suburb (layout, seed 3) | 79/79 plots (100%) | 23 ways | 164 trees | 340×340 m meadow
Setting: flat
Network: 79 plots; 3052 m of ways, 23 % lined; 35 crossings, 16 loops, 0 dead ends; bend 49 deg/100 m; 9.1 plots/ha; walk 151 m, at most 242
Water: Mill Brook (river, 7–9 m wide, 1 bridge)
Places: open: square [center, 26×44 m], churchyard [center, 11×15 m] | landmarks: axis: Lighthouse [W]
Ways:
  - High Street (high-street): street, 359 m, 13/13 houses, bridges: Mill Brook (S edge -> new-lane -> mill-street -> cloth-hall -> tanners-row -> …)
  - Church Way (church-way): street, 356 m, 12/12 houses (E edge -> abbey-walk -> new-lane -> lime-walk -> tanners-row -> …)
  - Mill Street (mill-street): lane, 210 m, 9/9 houses (church-way -> potters-lane -> salt-lane -> high-street)
  - New Lane (new-lane): lane, 185 m, 8/8 houses (high-street -> the-shambles -> church-way)
  - The Shambles (the-shambles): lane, 181 m, 7/7 houses (tanners-row -> new-lane -> S edge)
  - School Lane (school-lane): lane, 108 m, 6/6 houses (bakehouse-lane -> E edge)
  - Sheep Street (sheep-street): lane, 149 m, 4/4 houses (rose-alley -> ferry-lane -> rose-alley)
  - Rose Alley (rose-alley): lane, 191 m, 3/3 houses (high-street (+2) -> sheep-street -> high-street)
  - Ferry Lane (ferry-lane): lane, 68 m, 3/3 houses (sheep-street -> W edge)
  - Salt Lane (salt-lane): lane, 145 m, 2/2 houses (cloth-hall -> mill-street -> S edge)
  - +13 more ways (9 lane, 4 alley)
Buildings: 21× Detached house, 19× Bungalow, 19× Semi-detached house, 13× Shop, 4× Semi-detached houses, 2× Terraced houses, 1× Lighthouse
Uses: 7× cafe, 5× bookshop, 5× tavern, 4× grocery, 3× bakery, 3× barber, 2× tailor, 1× florist, 1× hardware, 1× laundry, 1× pharmacy, 1× records
Outside: 76 gardens, 80 lamps
```

### 5. Village Scenery — `sceneryMermaid(grown)` (468 chars / ~117 tokens)

```mermaid
flowchart LR
  p_square(["Square<br/>38×38 m · 7 houses"]):::square
  p_end_mill_lane["Mill Lane east edge"]:::exit
  p_end_church_way["Church Way north edge"]:::exit
  p_end_long_street["Long Street south edge"]:::exit
  p_square ---|"Mill Lane · 223 m · 2h"| p_end_mill_lane
  p_square ---|"Church Way · 166 m · 2h"| p_end_church_way
  p_square ---|"Long Street · 182 m · 1h"| p_end_long_street
  classDef square stroke-width:2px
  classDef exit stroke-dasharray:3 3
```
