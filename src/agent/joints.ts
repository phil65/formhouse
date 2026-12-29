/** How a piece gets doors, drawers and lids that open. In the workshop's prompt, else read when a wish needs it. */
export const JOINTS_GUIDE = `\`joint\` of a part: it hangs on a hinge or runs on a slide, and the person opens it with a tap. All parts of one door (panel, knob, glass) have the same joint; write it once:
const left = {name: "left door", at: [-0.5, -0.3, 0], turn: -100}, drawer = {name: "drawer", by: [0, -0.35, 0]}
- A hinge: \`at\` = a point of its line in the frame of the piece, \`turn\` = degrees when it is wide open, \`axis\` "z" (upright, the default), "x" or "y" (lying). A door with its hinge on the left opens to the front with -100, on the right with 100. A lid with its hinge at the back, axis "x": -80; the door of an oven with it at the bottom, axis "x": 90. Turned the wrong way it goes into the piece.
- A slide: \`by\` = how far it comes out, [0, -0.35, 0] to the front.
- Draw everything shut. A door lies in front of the sides, its hinge at its own outer edge. No \`mirror\` with a joint: the other door is another part with a joint and a name of its own.
- Something is behind it: build an inside of sides, back and shelves instead of one solid box, and a drawer of a front, a bottom, two sides and a back.
- In a house \`open\` of the thing says which stand open: true, or their names: ["left door"].
A cupboard for the wall with one door:
[{shape: "box", size: [0.02, 0.28, 0.6], at: [-0.24, 0.01, 0], surface: "wood:#a9794f"},
{shape: "box", size: [0.02, 0.28, 0.6], at: [0.24, 0.01, 0], surface: "wood:#a9794f"},
{shape: "box", size: [0.46, 0.01, 0.6], at: [0, 0.145, 0], surface: "wood:#b98a5e"},
{shape: "box", size: [0.46, 0.27, 0.02], at: [0, 0.005, 0], surface: "wood:#a9794f"},
{shape: "box", size: [0.46, 0.26, 0.02], at: [0, 0.01, 0.29], surface: "wood:#a9794f"},
{shape: "box", size: [0.46, 0.27, 0.02], at: [0, 0.005, 0.58], surface: "wood:#a9794f"},
{shape: "box", size: [0.5, 0.02, 0.6], at: [0, -0.14, 0], surface: "wood:#a9794f", joint: {name: "door", at: [-0.25, -0.15, 0], turn: -100}},
{shape: "sphere", size: [0.03, 0.03, 0.03], at: [0.21, -0.165, 0.28], surface: "#c9a35a", joint: {name: "door", at: [-0.25, -0.15, 0], turn: -100}}]`
