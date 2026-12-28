# Would a port to Rust pay off?

**Not now.** The format still changes, and nothing measured is held up by the language alone. This note is for the day
the question comes up again.

## Measured

Three large houses on a laptop **busy with other work**, so these are only rough:

| What | Time |
| --- | --- |
| Change one piece with `applyOps` | 0.05 to 0.2 s |
| Move one piece by 1 m, with the check for what is in its way | 0.06 to 1.7 s |
| Change how thick the walls are | 0.7 to 0.8 s |
| `checkHouse`, the whole house | 0.7 to 2.8 s |
| Build all things of a house in three.js | 3 to 9 s |

- **The 3D build** is spread over three.js and the painted textures, with no single slow place. Rust could only hand over
  finished meshes; the textures and three.js itself stay where they are.
- **The check for what is in the way** does have slow places: distances take 19 % of it and lists made anew 14 %. That
  can be cleaned up in TypeScript first.

## What would move

The core without three.js, `src/house`: format, checks, edits and what is in the way. Python would get it as well, and
the browser as WebAssembly. The 3D build stays in TypeScript.

## When to look again

- The format has been quiet for some weeks, and houses are wanted from Python regularly.
- Checks are still too slow after a cleanup in TypeScript.
- A [trial village](settings.md) is too heavy, and measurements point to our own computing rather than to drawing.
