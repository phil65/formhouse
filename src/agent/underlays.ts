/** What `underlay()` returns: how a picture is laid under a floor or the plot, to draw over. */
export const UNDERLAY_GUIDE = `Laying a picture (a floor plan, a site plan, an aerial picture) to scale under a floor or on the plot, to draw over:
add("underlay", {surface: "photo-3k9f", picture: [1600, 1200], points: [[210, 980], [1390, 980]], onto: [[0, 0], [11.8, 0]]}, floorId)
- surface: the name of the picture (a photo or a pattern, not a color). Without floorId it lies on the plot.
- points: two points of the picture you know the place of, best far apart (two outer corners, the ends of a written measure), in pixels from the upper left corner, x to the right and y down; picture: its [width, height] in the same pixels. onto: where they are on our plan, [x, y] in metres. Size, position and rotation follow from that. A new plan: put the south-west corner at [0, 0].
- Or metres: 11.8 instead of onto, when only the distance is known: that gives the size. Or all by yourself: size: [width, height] in metres, position: [x, y] of its middle, rotation (0: its upper edge is north).
- opacity: 0.6. set(id, {…}) changes it, hidden: true puts it out of sight, remove(id) takes it away. house.underlays lists them.
- It shows on its floor, those on the plot also from above. look({view: floorId, from: "above", lines: true}) sees through the walls, to compare them with the plan; look({…, underlay: false}) leaves it out, underlay: true has those on the plot from every side.
- It is only an aid: draw walls and rooms over it, then hide it. No check and no printed plan knows it.`
