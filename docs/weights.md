# What is usual in a place

Ideas of the owner, tried and built on 2026-12-30: weights in a look, and `placeFrom`, which makes a place of a sentence. [`homeFrom` and `roomFrom`](#a-home-and-a-room) do the same for one home and one room, and [compiled priors](#compiled-priors) compile site-conditioned building uses and household floor-plan preferences into plain data.

## Three layers

| Layer | Answers | Where |
| --- | --- | --- |
| Range and default | what works? | the options of a piece, a room or a style |
| **Weights** | what is usual here? | data of its own: a [look](programs.md#looks) |
| Dice | what does this one get? | the seed |

A piece knows nothing of what is usual, for that depends on the place: a lamp beside a bed is another one in a hotel than at grandmother's. Today it stands in the code of the
rooms (`dice.pick('wide', [0.8, 1, 1.3])`). So pieces need no more than they have: a default, a range in which every combination looks right, a description of each option.

A look is the file for it. It reaches from the town to the chair, and in the place of a list it says how often each is there:

```json
{ "values": { "era": { "rustic": 8, "classic": 2 } }, "kinds": { "armchair": { "armchair": 3, "toadstool.prop.ts": 1 } } }
```

Numbers from 0 to 1000000, up to 24 of them; only how they compare counts. As a list it is rolled **once per house**: all of its things have the same one, and the next house may have another. A name in it is a text: `0.8` and
`true` mean the number and the yes. `uses` of a scenery and `trees.species` work alike. This is of use without any model: agents write weights themselves.

## Who fills them: a sentence, and whoever asks a model

```ts
import { type Decide, growScenery, placeFrom } from 'formhouse/scenery'

const decide: Decide = (request, options) => client.decide(request, options) // acp-web's client, or a request of your own
const { scenery, look, weights, missing } = await placeFrom('A gold rush town in a desert, abandoned for ten years', decide, { seed: 1 })
const { grown } = await growScenery(scenery) // the look is in it
```

A sentence goes in, a scenery and its look come out, as data. **Nothing in formhouse asks a network**: `decide` is a function of the caller, which hands questions on and gives answers back, and nothing is asked
while something grows. It runs in a page, a worker or on a server. There are some 40 questions in one request, and in a second one what only the chosen style has to set (`condition: abandoned`, `kind: bungalow`), about a hundredth of a cent and two seconds:
which style, layout, climate, ground, water; each option of taste and five colors by their words; how sure it is that there is a
bakery or a barber (that is their weight in `uses`), and whether cars drive there. The questions come from what is there: a new style or use is asked about by itself, and the matters of taste of all pieces
are in a small table (`src/pieces/taste.ts`, written by `bun scripts/pieces.ts`), so that nobody loads the texts of 122 pieces for eleven questions.

- **`weights`** has how well each option fits, of 100, by question: to show what came of the sentence, and what was second. A layout that is a drawing (`main-street`) has its name only there.
- **Another place of the same kind** needs no new answers: `{ ...scenery, seed: 2 }`. With another seed a village may have less room; `problems` of `growScenery` say so.
- **`signal`** in the options stops it between the requests and is handed to `decide` as `{ signal }`.

An answer can be missing, be none of the options, or a `refusal`. Then the place has what is usual, and `missing` names the question:

| No answer to | What the place has |
| --- | --- |
| `style` | none: it rejects and says why |
| `layout` | a village |
| `climate`, `ground`, `water`, `season`, `outside_…` | the field is left out: what the style proposes and the ground suggests |
| `horizon`, `landmark`, `use_…` | nothing of the kind |
| `taste_…`, `color_…`, `option_…` | the default of each piece and of the style |

A choice without probabilities counts as sure. What `decide` rejects with, `placeFrom` rejects with. Where a layout has no room for a lake, or a village none for 45 houses beside the sea and a landmark, the place has less of it.
A landmark has a site everywhere: in a [village](scenery.md#landmarks), beside the square of the main street, and in a city in a park for which one block stays free.

### A home and a room

```ts
import { fillProps, growPlan } from 'formhouse'
import { homeFrom, roomFrom } from 'formhouse/scenery'

const { wishes, look } = await homeFrom('A family house with three children', decide)
const { house } = growPlan(wishes) // { people: 5, bedrooms: 4, storeys: 2, … }
const { house: furnished } = await fillProps({ ...house!, look }, {})

const { room } = await roomFrom('The bedroom of twins who share a bunk bed', decide)
Object.assign(house!.floors[0]!.rooms[0]!, room) // { from: 'children', seed: 1, options: { bunk: true, children: 2 }, look }
```

- **A home** is the [wishes of `growPlan`](house.md#a-floor-plan-from-wishes) and a look, from one request. How many people live there decides about the bedrooms, unless the sentence counts them.
  `small`, `large` or `grand` is a share of the area its rooms need. What doesn't go together is left out, first the storeys and how the rooms lie, last what
  the sentence says itself. It draws the plan to know that, which takes up to a second.
- **A room** is one of the [standard rooms](rooms.md#standard-rooms) with the options that the sentence sets, and a look. The first request finds the kind, the second asks about its options, from their descriptions. How large it is and
  where its doors are is up to the house it goes into. `options` is there also when it is empty: those of the room before are gone.
- **The look** is heard as any other. The rooms take `paint` (their walls), `full` and `tidy` from it by the names of their options. It has one of each and no weights, for nothing in a house by itself is rolled by its seed; `weights` has the others.
- Yes and no come with a third answer, *the text gives no hint*: without it a washing machine that nobody mentions was as unlikely as one that is ruled out. With it the usual stays.
- No answer: a home has what `growPlan` does without a wish. Without a `kind` there is no room, and `roomFrom` rejects.
- As in `placeFrom`, `seed` and `signal` are options, and `missing` names what wasn't answered.

**As files**, as a step of a build:

```bash
bun scripts/look.ts "A gold rush town in a desert, abandoned for ten years" -o out/gold-rush
bun scripts/look.ts "The loft of a painter" --as home -o out/loft
bun scripts/look.ts "My grandmother's kitchen" --as room --size 3.6x4.4 -o out/kitchen
```

Two files one reads, changes and commits: a scenery or a house, and its look. The script is a thin caller of the three that asks OpenRouter with `OPENROUTER_API_KEY`.

[examples/places](../examples/places) has ten, as they came out: each got the style and the layout a person would have taken, where there is one. What was learnt:

- **One plain statement a question.** "It is the age of the car, and people here drive one" took the cars from Brooklyn; "cars drive in these streets" gives 0.94 there, 0.17 in the abandoned town and 0.01 in 1650.
- **Colors are asked by words** (`grey and weathered`), and the number stands beside them in `src/scenery/sentence/questions.ts`.
- **What stands beside a word counts.** "A bunk for two and a separate bed for a third child" was ruled out for twins who share a bunk bed; what follows a colon in the description of an option is no longer asked. A study says that it has no bed, else a student
  slept in none.
- **What fits is not what is wished.** "The one large building that everybody knows it by" gave every farming village a windmill (0.80). "That the text names or clearly calls for" gives none (0.97), and still a castle to a knights' town (0.86).
- **"This home has a dining room" is true of nearly every home** (0.54 for a cottage); "A separate dining room is among its rooms" is not (0.31, and 0.69 for a grand house).
- **What is missing shows**: the first gold rush example got clay domes. The [frontier style](../examples/frontier.scenery.yaml) came later. Now the same sentence gives a main street of earth between boarded-up false fronts.

A [decision model](https://openrouter.ai/docs/guides/features/decisions) fits that: it answers typed questions about a text or a picture with probabilities, in half a second. What was tried before:

- **Tried with questions by hand** (three models, four places): the houses at the square of an abandoned gold rush town are empty (0.62 to 0.95), an Italian square has cafés, a fishing village of 1890
  storehouses and homes, wizards taverns and bookshops. The models agree on the kind, not on the numbers.
- **Tried with questions made from the options** (`typesafe/jev-1.16`, thirteen: the enums of six pieces with their descriptions, the styles by their `about`, the climate; 0.000043 dollars and
  0.4 to 1.2 s a place). "My grandmother's street, where every house smells of cake": bread on the stalls 0.76, classic furniture, style `suburb`. "A rich harbour town in the Netherlands around 1650":
  velvet sofas 0.82, style `harbour` 1.00. "A quiet Japanese mountain village with an inn": `machiya` 0.97, and drum shades on tripods.
- **Not tried**: numbers. The API has `extract_estimate` with a least and a most, which gives a distribution.
- **What would make the answers better**: a word of meaning for each value of an enum. Today the model hears only `tripod` and `plate`.

## Compiled priors

Ask a decision model **once** for a plain-JSON prior table, then grow towns and floor plans deterministically with zero further model calls. The compiled tables can be saved in a scenery or wish file, inspected, edited by hand, or written directly by an agent without any model.

### Spatial building-use priors (`compileUsePriors` → `scenery.uses`)

A flat `uses` map gives every street the same mix. `compileUsePriors` asks one batched request (13 `noul`/`choice` questions) for commercial activity (`busy`, 0–1) and building-use weights conditioned on each plot's site context (`plotContext(plot)`: `square`, `water`, `corner`, `main`, `lane`, `edge`), plus a `fallback`:

```ts
import { compileUsePriors, growScenery, placeFrom } from 'formhouse/scenery'

const { scenery } = await placeFrom('1890s alpine spa town', decide)
const { priors, missing } = await compileUsePriors('1890s alpine spa town', decide)
// priors is plain JSON: { contexts: { square: { busy: 0.92, uses: { cafe: 55, bakery: 25 } }, edge: { busy: 0.05, uses: { workshop: 70 } } }, fallback: { ... } }

const { grown } = await growScenery({ ...scenery, uses: priors })
```

- **`scenery.uses`** accepts `'mixed'`, a flat `{ cafe: 3, bakery: 1 }` map, or a `UsePriors` object (`{ contexts, fallback? }`), so the scenery stays self-contained and reproducible. `checkScenery` and `SCENERY_SCHEMA` validate all three forms.
- **`usesAt(priors, plot, seed)`** evaluates `UsePriors` directly per plot; contexts without positive weights fall back to `fallback`, then to the usual `USES` mix, while `busy: 0` keeps a context residential.
- **`plotContext`**, **`PLOT_CONTEXTS`**, **`isUsePriors`**, and **`usePriorsQuestions`** are exported from `formhouse/scenery`.

### Household floor-plan priors (`compilePlanPriors` → `PlanWishes.priors`)

`compilePlanPriors` asks one batched request (18 `choice` questions) about a household brief and synthesizes plain-JSON `PlanPriors`: room-pair `adjacency` (`-100..100`), window `orientation` (`garden`, `sun`, `street`), and room `sizeEmphasis` multipliers (`0.5..1.5`).

```ts
import { compilePlanPriors, growPlan } from 'formhouse/scenery'

const { priors, missing } = await compilePlanPriors('Musician couple who cook and host dinners', decide)
const { house } = growPlan({ bedrooms: 2, rooms: ['dining', 'study'], priors })
```

- **Pure additive scoring:** `scorePlan`, `planLayout`, and `growPlan` apply `priors` as additive terms in `neighbours`, `light`, and `sizes`, leaving plans bit-for-bit unchanged when `priors` is omitted.
- Both `compileUsePriors` and `compilePlanPriors` take `{ signal }`, ignore refusals and malformed answers (recording their keys in `missing`), and never call the network themselves.

## Asked by a host

formhouse delivers plain data, texts (`house.text("bedroom")` after `furnish("bedroom")`, `describeHouse`) and numbers, and leaves asking a decision model to the host. Nothing in formhouse asks a network.

- **A host whose agent runs scripts of its own** calls `fillProps`, `growPlan` or `describeHouse` directly and passes their text, data or pictures to its own `decide` function.
- **A host using `createTools`** has no option yet for functions of its own in the programs of `run`. It can offer a tool of its own beside it: the agent hands that tool what it got from `run`, such as `house.text("bedroom")` after `furnish("bedroom")`. The answer of `run` is text for an agent, with hints and changes in it and cut at 24,000 letters, so a host doesn't read data from it.
- **The numbers lie close together.** Tried on 2026-12-30 with five bedrooms as made and three spoiled versions each, using `~typesafe/jev-latest`: "The furniture is sensibly placed" was 0.64 to 0.70 for the room as made, 0.54 to 0.62 with the wardrobe moved before the door, 0.15 to 0.58 with
  it moved onto the bed, and 0.48 to 0.60 with the bed moved before the door. The room as made was highest in all 15 comparisons, often by less than 0.1.
- **It tells bad from decent, not good from better**: which of two decent rooms a person likes the model could not tell ([rooms](ideas.md#make-many-show-the-best-2026-12-30)). For [plans](reading.md#three-plans-each-best-at-something) nobody has compared it with a person.

## Who uses it

- **[A page](https://phil65.github.io/formhouse/)** ([source](../demo), `bun run demo:serve`) where one types a sentence and the town appears. It asks with the visitor's own OpenRouter key through acp-web, and shows finished examples without one. Another seed for the same sentence asks nobody.
- **We**, with the script: a collection of looks that comes along. No key and no network for anybody.
- **contexter** could offer it live, as a field to write in, with the key on its server.
- **housewizard** has no use for it now; the finished looks could be something to choose from one day.
- **Agents** don't need it: they write weights themselves.
- **An app with a chat** ([acp-web](https://github.com/phil65/acp-web) from 0.26.0) hands `client.decide` to `placeFrom` as it is, bound or in an arrow function: answered with the user's OpenRouter key, by `acp-web bridge --decisions` for a
  local agent, or by agentpool.

## A first look at many seeds

The same models see pictures. Of seven rooms, three models named the right kind each time (one refused two pictures for their size), and all three found the large tavern, which was half empty, the
emptiest. The levels lie close together (1.0 against 1.2 to 1.8 of 3), and "believable" told little. Good enough to pick from a hundred seeds the ten somebody should look at, not to judge.

## What it is not for

Where things stand: it knows no metres, and nothing of what it said before. ([An idea](ideas.md#rooms-from-questions-2026-12-30) asks for words instead, "against a wall", and leaves the metres to code.) And options are rolled one by one, so two that are each usual may not go together. Pieces prevent the worst of it (a wider sofa
gets another seat); if that is not enough, named sets of options (`two-seater`) come next.

## Next

1. More of the words a place has: `outside.square`, gardens, how many houses, hills.
2. contexter: a field to write in, and the town changes.
3. Weights where they stand in the code of a room today (`dice.pick('era', …)`): a look is stronger already, so only what no look says is left there.
