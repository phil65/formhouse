# What is usual: weights, and looks from words

Ideas of the owner and what was tried on 2026-12-30. Nothing is built; the owner has not said go yet for the steps at the end.

## Three layers

| Layer | Answers | Where |
| --- | --- | --- |
| Range and default | what works? | the options of a piece, a room or a style |
| **Weights** | what is usual here? | data of its own: a [look](programs.md#looks) |
| Dice | what does this one get? | the seed |

A piece knows nothing of what is usual, for that depends on the place: a lamp beside a bed is another one in a hotel than at grandmother's. Today it stands in the code of the
rooms (`dice.pick('wide', [0.8, 1, 1.3])`). So pieces need no more than they have: a default, a range in which every combination looks right, a description of each option.

A look is the file for it. It reaches from the town to the chair, and a list in `values` is rolled already. It would learn weights, `trees.species` has them since `climate`:

```json
{ "values": { "era": { "rustic": 3, "classic": 1 } } }
```

This is of use without any model: agents write weights themselves.

## Who fills them: a script, as a step of a build

A sentence goes in, a look comes out, and it is committed like any other file. formhouse only reads it: **nothing in formhouse asks a network**, and nothing is asked while something grows.
It would only have the pure function that makes questions of options, and the one that makes weights of the answers.

A [decision model](https://openrouter.ai/docs/guides/features/decisions) fits that: it answers typed questions about a text or a picture with probabilities, in half a second.

- **Tried with questions by hand** (three models, four places): the houses at the square of an abandoned gold rush town are empty (0.62 to 0.95), an Italian square has cafés, a fishing village of 1890
  storehouses and homes, wizards taverns and bookshops. The models agree on the kind, not on the numbers.
- **Tried with questions made from the options** (`typesafe/jev-1.16`, thirteen: the enums of six pieces with their descriptions, the styles by their `about`, the climate; 0.000043 dollars and
  0.4 to 1.2 s a place). "My grandmother's street, where every house smells of cake": bread on the stalls 0.76, classic furniture, style `suburb`. "A rich harbour town in the Netherlands around 1650":
  velvet sofas 0.82, style `harbour` 1.00. "A quiet Japanese mountain village with an inn": `machiya` 0.97, and drum shades on tripods.
- **Not tried**: numbers. The API has `extract_estimate` with a least and a most, which gives a distribution.
- **What would make the answers better**: a word of meaning for each value of an enum. Today the model hears only `tripod` and `plate`.

## Who uses it

- **We**, as a script: a collection of looks that comes along. No key and no network for anybody.
- **contexter** could offer it live, as a field to write in, with the key on its server.
- **housewizard** has no use for it now; the finished looks could be something to choose from one day.
- **Agents** don't need it: they write weights themselves.

## A first look at many seeds

The same models see pictures. Of seven rooms, three models named the right kind each time (one refused two pictures for their size), and all three found the large tavern, which was half empty, the
emptiest. The levels lie close together (1.0 against 1.2 to 1.8 of 3), and "believable" told little. Good enough to pick from a hundred seeds the ten somebody should look at, not to judge.

## What it is not for

Where things stand: it knows no metres, and nothing of what it said before. And options are rolled one by one, so two that are each usual may not go together. Pieces prevent the worst of it (a wider sofa
gets another seat); if that is not enough, named sets of options (`two-seater`) come next.

## Steps

1. Weights in `values` (and in `kinds`) of a look.
2. A script that makes a look of a sentence, with ten looks as the test: gold rush, harbour of 1650, grandmother's street and others. Judge them by pictures.
3. `use` by weights, for the first street ([levels.md](levels.md)).
4. A small demo: a field to write in, and the town changes.
