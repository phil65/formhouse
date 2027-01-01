# Critique-Guided Local Repair

`formhouse/scenery` includes a small targeted hill-climbing loop (`repairLoop`) and two concrete adapters (`repairRoom`, `repairScenery`) driven by a host-supplied `Decide` function. As with `placeFrom`, **nothing in formhouse asks a network**: the host calls its own decision model (OpenRouter, `acp-web`, or a local model) and optionally supplies rendered pictures.

## How the loop works

At each step (up to `maxSteps`, default `4`):

1. **Diagnose** the current state with one `choice` question asking for the single biggest actionable weakness (or `'none'`). Stop immediately on `'none'` or a refused/missing answer.
2. **Propose** up to `maxAttempts` (default `3`) targeted local mutations for that specific defect. Input state is never mutated.
3. **Check** each candidate deterministically (`checkHouse` + `fillProps` for rooms; `checkScenery` + `growScenery` + landmark warnings for settlements). Candidates that fail hard checks or introduce new warnings are discarded before calling `decide`.
4. **Re-diagnose & gate**: keep the first valid candidate that clears the acceptance gate, reuse its diagnosis as the next step's baseline, and stop when no attempt improves the state.

```ts
import { type Decide, repairRoom, repairScenery } from 'formhouse/scenery'

const decide: Decide = (request, options) => client.decide(request, options)

// Room repair (with an optional rendered view from Stage.snapshot() or formshot)
const roomResult = await repairRoom(house, 'living', decide, {
  render: async (filled, roomId) => renderRoomPng(filled, roomId),
  maxSteps: 4,
})

// Settlement repair (local edits to outside, landmark, trees, and plot changes — town seed stays fixed)
const placeResult = await repairScenery(scenery, decide, {
  maxSteps: 4,
})
```

For custom domains (such as floor plans or bespoke props), call `repairLoop` directly with your own `diagnose`, `mutate`, and `check` callbacks, using `diagnoseWithDecide` to turn a `Decide` call into a validated `Diagnosis`.

## Noise resistance and multi-sampling

Live decision models exhibit real sampling jitter: asking `~typesafe/jev-latest` the same question five times about the exact same state produces probabilities varying by ~`0.04` (e.g. `0.27` to `0.31`). With a low threshold (`minDrop: 0.02`) and 3 attempts per step, a no-op edit can be falsely accepted purely from noise.

Two defaults guard against this:

- **Multi-sample averaging (`samples = 3`)**: `diagnoseWithDecide` (and therefore `repairRoom` and `repairScenery`) runs `samples` parallel calls and averages valid probability distributions. Because calls run concurrently, wall-clock latency stays close to a single request. If fewer than half of the samples return a valid distribution, diagnosis fails safe to `missing: true`. Pass `samples: 1` for deterministic mocks or when latency/cost budgets require a single call.
- **Conservative drop threshold (`minDrop = 0.1`)**: `repairLoop` defaults to requiring at least a `0.10` probability drop on the diagnosed defect — comfortably above single-call jitter even when `samples: 1`.

You can verify no-op stability against a live model with:

```bash
OPENROUTER_API_KEY=... bun scripts/repair-noop.ts --runs 12 --samples 3 --min-drop 0.1
```

## Acceptance thresholds and softmax redistribution

In a multi-category `choice` question, fixing one clear defect causes probability mass to redistribute across the remaining categories. For example, adding a landmark to a brownstone city can drop `weak_landmark` from `0.37` to `0.05` (a `−0.32` win) while `defectScore` (sum of all non-`'none'` probabilities) ticks up slightly by `0.02–0.04` as remaining mass shifts onto other categories.

`defaultAccept` therefore requires both:

1. **Target drop**: `before[issue] - after[issue] >= minDrop` (and strictly `> 0`, even when `minDrop: 0`).
2. **Bounded overall rise**: `after.defectScore <= before.defectScore + maxDefectRise`, where `maxDefectRise` defaults to `Math.min(0.08, drop * 0.4)`.

This accepts decisive targeted fixes despite softmax redistribution while still rejecting edits that make the overall state substantially worse. Pass `maxDefectRise: 0` to enforce strictly non-increasing `defectScore`, or supply a custom `accept(before, after)` predicate.

## Visual vs. text-only guidance

- **Rooms (`repairRoom`) — rendered pictures are strongly recommended.** Without an image, decision models easily answer `'none'` for visual issues (`bare_walls`, `poor_focal_point`, subtle crowding or awkward balance). `repairRoom` always includes `describeHouse` plus `describeRoomGeometry` (`roomArea`, object count, `freeFloor`, `emptySpot`, wall-decor and focal-piece counts, and a plain-English `crowded` / `sparse` / `moderate density` cue) so text-only runs can still catch coarse spatial defects, but visual layout quality is judged much more reliably when a host supplies the `render` callback (`assets.view`).
- **Settlements (`repairScenery`) — text-only works well for coarse composition.** `describeScenery` and `measureLayout` expose landmarks, square furnishings, street variety, tree counts, and house counts directly, so text-only diagnosis catches structural omissions (`weak_landmark`, `bare_square`, `too_sparse`, `too_dense`). Adding a `render` snapshot further helps with skyline and streetscape rhythm.
- **No duplicate room pieces.** Before adding a catalog piece (`coffeetable`, `rug`, `armchair`, `picture`, `wallshelf`, `shelf`, `floorlamp`), `repairRoom` checks existing pieces in the room (matching catalog types, custom `as`/`from` kinds, and pieces already added by repair) so repeated steps never pile up duplicate rugs or lamps.

## Other composable patterns

`Decide`, `diagnoseWithDecide`, and formhouse's deterministic generators and measures also compose cleanly into three lighter host-side patterns without adding extra framework code:

- **Defect-Driven Rejection**: generate `N` seeds (with `growScenery`, `growPlan`, or `fillProps`), run `diagnoseWithDecide` on each valid candidate, and keep the candidate with the highest `'none'` probability (lowest `defectScore`).
- **Text-Summary Beam Search**: maintain a beam of the top `K` valid states scored by `decide` on compact text summaries (`describeHouse` + `describeRoomGeometry`, or `describeScenery` + `measureLayout`), expanding local edits per round.
- **Diverse Top-3**: filter candidates by deterministic checks and defect score, then select 3 states that maximize structural diversity (different seeds, layouts, or furniture arrangements) to present as options to the user.
