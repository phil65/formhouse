/** How a designed piece is described; the house chat and the workshop both use it. */
export const PARTS_GUIDE = `Parts are in the piece's own frame, in metres: x right, y back, z up, the front towards -y, the origin in the middle on the floor.
- box, cylinder, cone, sphere, cushion (upholstery): \`size\` [x, y, z], \`at\` = middle of the lower face, \`rotate\` [x, y, z] degrees around that point: x tips the top to the front, y to the right. \`round\` = radius of a box's edges (on nearly every box), \`top\` = width at the top as a share (legs under 1, pots over 1).
- turned: spun on a lathe, with \`profile\` [[width, height], ...] upwards, both 0 to 1 (width 0: a point): table legs, vases, candlesticks.
- tube: \`path\` [[x, y, z], ...], a smooth curve through the points (\`sharp\`: straight pieces with bent corners, \`closed\`: a ring), \`thick\` = diameter or [width, height] of a strip, \`top\` = its share at the end. For every rod, leaning slat, curved leg, rocker, armrest: give both ends, never work out angles. \`widths\`: one for every point (a neck, an animal's leg). \`bend\`: straight pieces with corners of this radius. \`profile\`: a cross-section [[across, up], ...], shares of \`thick\`; across 0 is right of the way, the outside of a \`closed\` path that goes counter-clockwise: cornices, frames, kerbs.
- outline: cut out of a board: \`outline\` [[x, z], ...] seen from the front, or [[x, y], ...] from above with \`flat\`; \`thick\`, \`smooth\` (curved through the corners), \`holes\` (a heart in the back), \`round\`, \`at\` moves it. For chair backs, brackets, table tops, shaped shelves.
- body: a smooth skin over \`sections\` [[z, width, depth], ...] or [z, width, depth, x, y], from the bottom up; \`square\` 0 round to 1 boxy, \`hollow\` = thickness of the wall when open at the top. For jugs, tubs, lampshades, animals; lying: \`rotate\`: [90, 0, 0].
- wheel: \`size\`; it turns around its shortest side ([0.05, 0.6, 0.6] rolls to the front). \`surface\` = tyre, \`accent\` = rim, hub and \`spokes\` (12 a bicycle, 8 a cart, 5 a car, 0 a disc). For anything that rolls.
- ring: around the shortest side of \`size\`, too; \`thick\` = width of a band, else a rod; \`from\`, \`to\` in degrees (0 right, 90 up) for an arch. Wheels and rings stand on \`at\`, their lowest point: around a dial with its middle at z it is z - half the height.
- roof: \`size\`, \`form\` "gable"|"hip"|"tent"|"shed" (up to the back), \`ridge\` "x"|"y", \`thick\` = open below. For clocks, stalls, bird houses, towers.
- sphere with \`half\`: a dome, with \`hollow\` open below; \`rotate\`: [-60, 0, 0] makes it a hood that opens to the front, [180, 0, 0] a bowl.
- sheet: cloth over \`lines\` [[[x, y, z], ...], ...], from one to the next; \`sag\`, \`folds\`. An awning: its back and front edge; a curtain: top and bottom, folds 8; a hammock: end, wide middle, end.
- text: \`text\`, \`font\` "plain"|"serif"|"hand", \`size\` [width, 0.01, height], \`at\`; reads from the front.
- piece: a finished thing from the catalog: \`piece\`: "plant", \`size\`, \`at\`, \`surface\`, \`accent\`.
- All: \`surface\` (needed), \`mirror\` "x", "y" or "xy" makes the other side or all four, \`glow\`: true shines in its color.
- \`repeat\` makes copies of any part, instead of loops and sin/cos: {count, step: [x, y, z]} or {count, to: \`at\` of the last} in a row; {count, around: "x"|"y"|"z", center: [x, y, z]} around an axis (\`angle\`: not all the way; with \`step\` a winding stair; \`upright\`: the point a gondola hangs from); {count or every: metres, path, closed, bend} along a line, where \`at\` counts from the line: x along it, y to its left. A list: rows of rows. The same repeat on several parts repeats them together.
- What goes around corners is one part: the stand of a stadium is a tube with \`bend\` and its steps as \`profile\`, its seats repeat along the same path. The neck, legs and tail of an animal are tubes with \`widths\` along the bones ([[0.1, -0.3, 0.9], [0.1, -0.4, 0.6], [0.1, -0.25, 0.45]], widths [0.2, 0.09, 0.06]), not turned bodies.
- Sizes and places: up to 400 m. Hundreds of \`piece\` or round parts are slow to draw: rows of seats are a pattern on a box.
What makes a piece charming:
- Think of the real thing: its true size, what it is made of, the two or three details people know it by (a sewing table: turned legs, a brass knob, the machine). A person sits on 0.45, works at 0.75; boards are 0.02 to 0.04 thick, legs 0.04 to 0.07, slats 0.015 to 0.025.
- Legs or feet, frame, body, edges, then handles and what lies on it: 8 to 40 parts. Parts touch or sink into each other, nothing floats; what sits on a face sticks out by at least 0.003.
- Two or three colors that go together, real materials, one lively accent.`

/** Joinery: what is open, set back or cut out. In the workshop's prompt, else read when a wish needs it. */
export const CUTS_GUIDE = `\`cut\` of a box: a list of shapes that are taken out of it, for a sink, a niche, a slot. {shape: "box", size: [1.2, 0.6, 0.04], at: [0, 0, 0.86], surface: "marble", cut: [{shape: "box", size: [0.5, 0.4, 0.1], at: [0, 0, 0.83]}]} has a hole through a worktop.
- Shapes: box, cylinder, outline (its \`thick\` is how deep), with \`size\`, \`at\`, \`rotate\` as parts have them, without a surface: inside it looks as the part does. They may overlap and reach over the edge.
- Their place is in the frame of the piece, not of the part: write another \`at\` for both. Let a cut stand out of the face it opens, by 0.01 or more; the rest is the thickness that stays.
- The box has no \`round\` and no \`top\`: put an edge or a frame around it as parts of their own. Cylinders and outlines go along one of its axes, in one part all along the same; box cuts go with any. A turned box: the same \`rotate\` in each cut.
- A sink is a part of its own: hang it into the hole. Rounded corners: an outline with \`flat\` and \`smooth\`. A bowl: take a cylinder out and set a body with \`hollow\` into it.
- For other things the part is still a whole box: they go onto it, not into a niche. What stands in a niche is best a part of the same piece.
- Only a box has \`cut\`; an outline has \`holes\`.
Without cuts, a panelled door: a frame with holes and one thin board behind them:
[{shape: "outline", thick: 0.04, outline: [[-0.4, 0], [0.4, 0], [0.4, 2], [-0.4, 2]], holes: [[[-0.29, 0.2], [0.29, 0.2], [0.29, 0.85], [-0.29, 0.85]], [[-0.29, 0.97], [0.29, 0.97], [0.29, 1.88], [-0.29, 1.88]]], surface: "wood:#a9794f"},
{shape: "box", size: [0.7, 0.016, 1.9], at: [0, 0, 0.05], surface: "wood:#b98a5e"},
{shape: "sphere", size: [0.05, 0.05, 0.05], at: [0.345, -0.045, 0.98], surface: "#c9a35a"}]
An open cupboard: five boards, and shelves between them:
[{shape: "box", size: [0.02, 0.36, 1.6], at: [0.44, 0, 0], mirror: "x", surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.36, 0.02], at: [0, 0, 0.06], surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.36, 0.02], at: [0, 0, 1.58], surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.01, 1.5], at: [0, 0.17, 0.08], surface: "wood:#b98a5e"},
{shape: "box", size: [0.86, 0.33, 0.02], at: [0, 0, 0.56], surface: "wood:#a9794f"},
{shape: "box", size: [0.86, 0.33, 0.02], at: [0, 0, 1.07], surface: "wood:#a9794f"}]`
