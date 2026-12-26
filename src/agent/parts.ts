/** How a designed piece is described; the house chat and the workshop both use it. */
export const PARTS_GUIDE = `Parts are in the piece's own frame, in metres: x right, y back, z up, the front towards -y, the origin in the middle on the floor.
- box, cylinder, cone, sphere, cushion (soft and bulging: upholstery, pillows): \`size\` [x, y, z], \`at\` = middle of the lower face, \`rotate\` [x, y, z] degrees. \`round\` = radius of a box's edges (on nearly every box), \`top\` = width at the top as a share (tapered legs under 1, flower pots over 1).
- turned: spun on a lathe, with \`profile\` [[width, height], ...] upwards, both 0 to 1: table legs, vases, candlesticks.
- tube: \`path\` [[x, y, z], ...] in the frame, a smooth curve through the points (\`sharp\`: straight pieces with bent corners, \`closed\`: a ring), \`thick\` = diameter or [width, height] of a strip, \`top\` = its share at the end. For every rod, leaning slat, curved leg, rocker, armrest, handle, basket rim: give both ends, never work out angles.
- outline: cut out of a board: \`outline\` [[x, z], ...] seen from the front, or [[x, y], ...] from above with \`flat\`; \`thick\`, \`smooth\` (curved through the corners), \`holes\` (a heart in the back), \`round\`, \`at\` moves it. For chair backs, brackets, aprons, table tops, shaped shelves.
- body: a smooth skin over \`sections\` [[z, width, depth], ...] or [z, width, depth, x, y], from the bottom up; \`square\` 0 round to 1 boxy, \`hollow\` = thickness of the wall when open at the top. For jugs, tubs, lampshades, bellies and heads of animals; lying: \`rotate\`: [90, 0, 0].
- text: \`text\`, \`font\` "plain"|"serif"|"hand", \`size\` [width, 0.01, height], \`at\`; reads from the front.
- piece: a finished thing from the catalog as a part: \`piece\`: "plant", \`size\`, \`at\`, \`surface\`, \`accent\`.
- All: \`surface\` (needed), \`mirror\` "x", "y" or "xy" makes the other side or all four, \`glow\` for light.
How a piece gets charming instead of three boxes:
- Think of the real thing first: its true size, what it is made of, the two or three details people know it by (Grandma's sewing table: turned legs, a drawer with a brass knob, the machine, a pincushion). A person sits on 0.45, works at 0.75; boards are 0.02 to 0.04 thick, legs 0.04 to 0.07, slats 0.015 to 0.025.
- Legs or feet, frame, body, edges, then handles and what lies on it: 8 to 40 parts. Parts touch or sink into each other, nothing floats; what sits on a face sticks out by at least 0.003.
- Two or three colors that go together, real materials, one lively accent.`
