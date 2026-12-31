# Decision models as algorithmic bricks

Human language stays in chat. Inside generation algorithms, a [decision model](weights.md#who-fills-them-a-sentence-and-whoever-asks-a-model) is a programmable semantic brick: one function (`Decide`, supplied by the host — nothing in formhouse touches a network) that turns a text or picture into calibrated probabilities over fixed choices.

## What our experiments showed

Decision models are strong at **semantic priors and concrete defect detection**, and weak at open-ended aesthetic ranking:

- **30 living rooms (2026-12-30, [ideas.md](ideas.md#make-many-show-the-best-2026-12-30)):** a person picked 6 favorites of 30 generated rooms (chance hits 1.0 of 5). Single-picture DM scoring hit 0.7/5 and all-pairs `"A or B?"` hit 1/5 — no better than chance. Yet the model put the **two broken rooms** (pieces in each other's way) dead last.
- **`room-kinds` (2026-12-30, [ideas.md](ideas.md#what-two-rounds-showed-2026-12-30)):** compiling a room's priors once from 3 decision requests beat random placement **8 of 10** blind pairs, while losing **2 of 9** against hand-crafted standard rooms that place furniture as groups. Compiled priors add breadth where no hand-written rule exists.
- **ABO furniture gate (47 of 48):** concrete pass/fail defect gates reliably separate usable assets from broken ones, where vague *"looks good"* scores bunch together (1.0 vs 1.2–1.8 of 3, [weights.md](weights.md#a-first-look-at-many-seeds)).

That leads to five algorithmic patterns. Two are built as exported bricks in `formhouse/scenery`; three are composable patterns waiting on host validation (`contexter#408`, `#125`) or written directly by agents in ten lines.

| # | Pattern | Role of `decide` | Status |
| --- | --- | --- | --- |
| 2 | **Compiled Priors** | Ask once → plain JSON weights → pure deterministic code | **Built** (`compileUsePriors`, `compilePlanPriors`) |
| 4 | **Critique-Guided Local Repair** | Diagnose single biggest defect → local edit → keep only if defect drops | **Built** (`repairLoop`, `repairRoom`, `repairScenery`) |
| 1 | **Defect-Driven Rejection** | Concrete failure predicates instead of *"looks good"* | Composable / proposed |
| 3 | **Multi-Stage Beam Search on Text** | Prune 30 layouts on cheap text summaries before 3D renders | Composable / proposed |
| 5 | **Code Filters + DM Gates + Diverse Top-3** | Hard checks → soft defect gates → structural diversity → human picks | Composable / proposed |

---

## Pattern 2: Compiled Priors (built)

Ask a decision model **once** in a single batched request to synthesize plain JSON priors, save or edit them by hand, and run pure deterministic code across hundreds of plots or candidate floor plans with zero further model calls.

### Spatial building-use priors (`compileUsePriors`)

`compileUsePriors(brief, decide, options?)` asks 13 questions in one request (commercial activity rate `busy` + 15-way `USES` distribution across the 6 `StylePlot` site contexts: `square`, `water`, `corner`, `main`, `lane`, `edge`, plus a `fallback`).

```ts
import { compileUsePriors, growScenery, plotContext, usesAt } from 'formhouse/scenery'

const { priors, weights, missing } = await compileUsePriors('1890s alpine spa town', decide)
// `priors` is plain JSON: save it, tweak it, reuse it across any number of seeds or plots.
const { grown } = await growScenery(scenery, { usePriors: priors })

// Or evaluate one plot directly (bit-for-bit unchanged when `priors` is omitted):
const context = plotContext(stylePlot) // 'square' | 'water' | 'corner' | 'main' | 'lane' | 'edge'
const frontUses = usesAt('mixed', stylePlot, seed, priors)
```

- **Backwards compatible:** omitting `usePriors` / `priors` leaves `usesAt` and `growScenery` bit-for-bit identical.
- **Combining with `scenery.uses`:** when `scenery.uses` is `'mixed'` (or omitted with `GrowOptions.usePriors`), the compiled context weights apply directly; when `scenery.uses` names explicit weights, they multiply with the context prior so hand-set exclusions (`0`) still hold.
- **Refusals / missing answers:** listed in `missing`; unanswered contexts fall back to `priors.fallback` and then to built-in `USES[name].often` and `busy(plot)`.

### Floor-plan household priors (`compilePlanPriors`)

`compilePlanPriors(brief, decide, options?)` asks 18 questions in one request to synthesize soft room-kind `adjacency` (positive = touch, negative = keep apart), `orientation` (`garden`, `sun`, `street`), and `sizeEmphasis` multipliers.

```ts
import { compilePlanPriors, growPlan, planLayout, scorePlan } from 'formhouse/scenery'

const { priors, weights, missing } = await compilePlanPriors(
  'musician couple who cook and host dinners',
  decide,
)
const wishes = { people: 2, area: 120, rooms: ['dining', 'study'] as const, priors }

// Pure additive weight terms inside growPlan and scorePlan:
const { house } = growPlan(wishes)
const layout = planLayout(wishes)
const score = scorePlan(layout, assignment, wishes)
```

- **Backwards compatible:** when `wishes.priors` is omitted, every additive term is `0` and all existing plans and scores are unchanged.
- **Explicit wishes win:** `wishes.sizes` overrides `priors.sizeEmphasis` for that room; hard `near`/`away` wishes keep higher weight (`65`) than soft compiled adjacency (`<= 30`).

---

## Pattern 4: Critique-Guided Local Repair (built)

Instead of rolling 50 fresh seeds hoping one looks right, diagnose the **single biggest actionable weakness** from a fixed defect list (including `'none'`), apply a targeted local edit for that weakness, reject anything that fails hard deterministic checks, and keep the edit **only if the diagnosed defect probability strictly drops** without raising overall defect probability.

### Generic brick (`repairLoop`)

`repairLoop` is level-agnostic — it works on any immutable state `T` (a room, house, plan, or scenery):

```ts
import { diagnoseWithDecide, repairLoop } from 'formhouse/scenery'

const result = await repairLoop({
  initial: state,
  diagnose: (s, { signal }) =>
    diagnoseWithDecide({
      state: summarize(s),
      instructions: 'What is the single biggest defect, if any?',
      criteria: {
        too_cramped: 'Overcrowded with too little space to move.',
        bare_walls: 'Walls are bare and plain.',
        none: 'Balanced and habitable.',
      },
      decide,
      signal,
    }),
  mutate: (s, issue, attempt) => proposeLocalEdit(s, issue, attempt),
  check: (s) => ({ ok: isValid(s), reason: 'violates hard rule' }),
  maxSteps: 4,
  maxAttempts: 3,
  minDrop: 0.02,
  signal,
})
// result: { state, improved, steps, initialDiagnosis, finalDiagnosis, trace }
```

- **Stops early** when the diagnosis is `'none'` or missing/refused, or when no local mutation improves the state.
- **No duplicate diagnosis calls:** an accepted candidate's `after` diagnosis becomes the next step's `before`.
- **Auditable `trace`:** every step records `before`, every tried candidate's `label`, `checkOk`, `accepted`, `reason`, and `after` probabilities.

### Room adapter (`repairRoom`)

`repairRoom(house, roomId, decide, options?)` repairs one furnished room (procedural `room.from` or manual `house.objects`) without mutating the input `house`:

- **Defect categories:** `empty_center`, `too_cramped`, `poor_focal_point`, `bare_walls`, `none`.
- **Inputs to `decide`:** `describeHouse(filled, roomId)` plus `freeFloor` and `emptySpot`, and an optional host-rendered picture via `render: (filled, roomId) => Promise<string>` (attached as `assets.view`).
- **Hard gate:** `checkHouse` must report zero errors and no new placement warnings in that room.
- **Local edits:** raises/lowers `full`/`tidy`, re-seeds the room, prunes the lowest-priority non-essential piece (`plant`, `floorlamp`, `picture`, … — never primary anchors like `bed` or `sofa`), turns secondary seating toward the focal anchor, or hangs wall art / shelving on a clear wall via `findPlace`.

```ts
import { repairRoom } from 'formhouse/scenery'

const { state: repaired, improved, trace } = await repairRoom(house, 'living', decide, {
  maxSteps: 3,
  render: async (filled, id) => await renderRoomPngBase64(filled, id), // optional
  signal,
})
```

### Scenery adapter (`repairScenery`)

`repairScenery(scenery, decide, options?)` repairs a settlement without throwing away its overall seed or layout:

- **Defect categories:** `bare_square`, `monotonous_street`, `weak_landmark`, `too_sparse`, `too_dense`, `none`.
- **Inputs to `decide`:** `describeScenery(grown)` plus `measureLine(measureLayout(grown, builtIds))`, and an optional `render: (grown, scenery) => Promise<string>`.
- **Hard gate:** `checkScenery` and `growScenery` (reusing one `SceneryMemory` across candidates) must report zero errors.
- **Local edits:** adds fountain/stalls/lamps or square uses, swaps seeds/uses/gardens on specific street plots, assigns or places a landmark, adjusts tree count or house count, or opens a city block as a park.

```ts
import { repairScenery } from 'formhouse/scenery'

const { state: repaired, improved, trace } = await repairScenery(scenery, decide, {
  maxSteps: 3,
  signal,
})
```

---

## Decision-model primitives (built)

OpenRouter's Decisions API and `acp-web`'s `client.decide` support more than `noul` and `choice`. `formhouse/scenery` exports matching TypeScript types (`DecisionQuestion`, `DecisionAnswer`, `DecisionAsset`, generic `Decide<Q>`) and small, refusal-safe, strictly validated helpers for every question kind:

| Question type(s) | Helper | Output | Model support |
| --- | --- | --- | --- |
| `choice` | `classify` | Winning option + validated probability distribution (sums near 1) | All judgment models |
| `multi_choice` | `multiClassify` | Selected labels (possibly `[]`) + independent per-label probabilities | All judgment models |
| `score` | `rate` | Expected level `0..levels-1`, normalized `0..1`, nearest label, level probs | All judgment models |
| `box` | `locate`, `boxMetrics` | Validated normalized `{ top, bottom, left, right, rect, center, width, height, area }` | Vision judgment models (e.g. `~typesafe/jev-latest`) |
| `extract_text`, `extract_date`, `extract_time`, `extract_datetime`, `extract_number`, `extract_duration` | `extract` | Typed `value \| null`, `guess`, `p_null`, `unit`, `span` | Value-capable models (e.g. `liquid/d1.2`) |
| `multi_extract_text`, `multi_extract_date`, `multi_extract_number` | `extractMany` | Typed `value[] \| null`, `guess`, `p_null`, `confidences` | Value-capable models (e.g. `liquid/d1.2`) |
| `extract_estimate` | `estimate` | Calibrated distribution (`value`, `mean`, `median`, `p10`, `p90`, `p_below`, `p_above`) | Value-capable models (e.g. `liquid/d1.2`) |
| `extract_forecast` | `forecast` | `horizon`-step series (`value[]`, `p10[]`, `p90[]`, `steps[]`) | Value-capable models (e.g. `liquid/d1.2`) |

> **Model capabilities:** `~typesafe/jev-latest` (default in `acp-web`) answers judgments including vision and `box` localization. Value questions (`extract_*`, `multi_extract_*`, `extract_estimate`, `extract_forecast`) require a value-capable model such as `liquid/d1.2` (see `fetchDecisionModels` in `acp-web`). Higher-level bricks (`placeFrom`, `compileUsePriors`, `compilePlanPriors`, `repairRoom`, `repairScenery`) stick to universal `noul` and `choice` so they work on every decision model out of the box.

```ts
import { classify, estimate, extract, locate, multiClassify, rate } from 'formhouse/scenery'

const decide = (req, opts) => client.decide(req, opts) // wrap (or bind) acp-web AcpClient so `this` stays bound

// Multi-label classification (independent probabilities; may return choices: [])
const tags = await multiClassify({
  state: 'Timber frame gable house with carved shutters beside a mountain brook',
  instructions: 'Which architectural features are present?',
  criteria: { timber: 'exposed timber frame', shutters: 'window shutters', flat_roof: 'flat roof' },
  threshold: 0.6,
  decide,
})

// Ordinal rating (0..levels.length-1, plus normalized 0..1)
const warmth = await rate({
  state: roomSummary,
  image: roomPngDataUrl,
  instructions: 'How inviting and lived-in does this room look?',
  levels: ['sterile', 'plain', 'comfortable', 'inviting'],
  decide,
})

// 2D image bounding-box localization (ready for visual local repair)
const emptyArea = await locate({
  image: roomPngDataUrl,
  instructions: 'The largest conspicuously empty floor area in the room.',
  decide,
})
// emptyArea.box -> { top, bottom, left, right, rect: [x1, y1, x2, y2], center: [cx, cy], width, height, area }

// Typed extraction and calibrated numeric estimation (value-capable model, e.g. liquid/d1.2)
const area = await extract({
  type: 'extract_number',
  state: 'A 145 m² family house with three bedrooms',
  instructions: 'Total floor area in square metres',
  criteria: { unit: 'm2' },
  decide,
})
const budget = await estimate({
  state: 'Small timber cabin with basic furnishings',
  instructions: 'Approximate floor area in square metres',
  criteria: { min: 20, max: 300, unit: 'm2' },
  decide,
})
```

All helpers treat refusals and malformed/out-of-range answers uniformly (`missing: true`) while keeping legitimate empty multi-label selections (`choices: []`) and legitimate absent extractions (`value: null` with `p_null`) distinct from errors.

---

## Composable / proposed patterns

The remaining three patterns are intentionally **not** monolithic library wrappers — agents and hosts can compose them directly from existing `formhouse` primitives, and their live quality awaits host-side evaluation (`contexter#408`, `#125`).

### Pattern 1: Defect-Driven Rejection

Ask for **concrete failure predicates** (`noul` questions with calibrated probabilities) instead of asking *"does this look good?"*. Reject any candidate whose failure probability exceeds a threshold, after running free code checks first.

```ts
// Composable sketch — agent or host code
const { answers } = await decide(
  {
    state: summary,
    assets: { view: { type: 'image', format: 'png', data_base64: png } },
    questions: {
      floating: { type: 'noul', instructions: 'An object appears to float or clip into another object.' },
      blocked: { type: 'noul', instructions: 'A door or main walkway looks blocked.' },
      barren: { type: 'noul', instructions: 'The scene looks unfinished or conspicuously empty.' },
    },
  },
  { signal },
)
const failed = Object.values(answers).some((a) => (a?.noul ?? 0) > 0.45)
```

### Pattern 3: Multi-Stage Beam Search on Text Summaries

Generating 30 street layouts (`growScenery(s, { only: 'layout' })`) or 30 floor plans (`planLayout`) and describing them as text (`describeScenery` + `measureLine`) takes milliseconds and zero GPU cost. Prune the pool with cheap text-only `decide` calls first, and only build/render the top few in 3D.

```ts
// Composable sketch — prune 30 seeds on layout text before full 3D growth
const scored = []
for (let seed = 1; seed <= 30; seed++) {
  const candidate = { ...scenery, seed }
  const { grown, problems } = await growScenery(candidate, { only: 'layout' })
  if (!grown || problems.some((p) => p.severity === 'error')) continue
  const text = `${describeScenery(grown)}\n${measureLine(measureLayout(grown))}`
  const { answers } = await decide({ state: text, questions: { fits: { type: 'noul', instructions: brief } } }, { signal })
  scored.push({ seed, p: answers.fits?.noul ?? 0 })
}
const finalists = scored.sort((a, b) => b.p - a.p).slice(0, 3)
```

### Pattern 5: Code Filters + DM Gates + Diverse Top-3 to Chat

Because decision models reliably reject broken outputs but cannot pick which of two decent designs a person prefers, combine all three layers and hand **three structurally distinct survivors** to the person in chat:

1. **Code filters (free):** `checkHouse` / `checkScenery`, `shutRooms`, `freeFloor`, `measureLayout`.
2. **DM defect gates (cheap):** drop candidates that trigger Pattern 1 concrete defects (or run Pattern 4 local repair on near-misses).
3. **Structural diversity (free):** select 3 survivors that maximize pairwise distance in layout features (shape, storey count, `emptySpot`, `measureLayout` density/bend/walk) rather than 3 near-twins.
4. **Human choice in chat:** present the diverse top-3 to the user so taste stays with the person.
