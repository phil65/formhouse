/** The library's texts in German: `names(house, GERMAN)`, `planSheet(house, floor, title, GERMAN)`. */
import type { Examples } from './agent/examples.js'
import { renamed } from './house/renamed.js'
import type { House, Side } from './house/schema.js'
import type { Words } from './house/words.js'

const SIDES: Record<Side, string> = { north: 'Nord', east: 'Ost', south: 'Süd', west: 'West' }

/** Feminine names of rooms, by their end. */
const FEMININE =
  /(küche|diele|stube|kammer|garage|toilette|halle|sauna|werkstatt|terrasse|bibliothek|treppe|galerie|dusche|lounge|loggia|veranda|empore|ecke|nische|ankleide|garderobe|mansarde|wohnung|laube|remise|scheune|etage|bar|suite|zone)(\s+\d+)?$/i

export const GERMAN: Words = {
  language: 'de',
  groups: {
    living: 'Wohnzimmer',
    tables: 'Tische und Stühle',
    bedroom: 'Schlafzimmer',
    kitchen: 'Küche',
    bath: 'Bad',
    decoration: 'Lampen und Dekoration',
    electric: 'Strom',
    more: 'Haustiere und Treppen',
    garden: 'Garten',
    christmas: 'Weihnachten',
  },
  types: {
    sofa: ['Sofa'],
    armchair: ['Sessel', 'ohrensessel'],
    coffeetable: ['Couchtisch', 'sofatisch'],
    tv: ['Fernseher', 'tv'],
    shelf: ['Bücherregal', 'schrank'],
    rug: ['Teppich'],
    fireplace: ['Kamin', 'ofen feuer'],
    tiledstove: ['Kachelofen'],
    piano: ['Klavier'],
    table: ['Esstisch', 'tafel'],
    roundtable: ['Runder Tisch', 'esstisch'],
    chair: ['Stuhl', 'stühle'],
    desk: ['Schreibtisch', 'büro arbeitszimmer'],
    bed: ['Bett', 'ehebett'],
    wardrobe: ['Kleiderschrank'],
    dresser: ['Kommode', 'schubladen'],
    kitchen: ['Küchenzeile', 'spüle einbauküche'],
    counter: ['Kücheninsel', 'theke'],
    stove: ['Herd', 'backofen ofen'],
    fridge: ['Kühlschrank', 'gefrierschrank'],
    basin: ['Waschbecken', 'waschtisch'],
    toilet: ['Toilette', 'wc klo'],
    bathtub: ['Badewanne'],
    shower: ['Dusche'],
    washer: ['Waschmaschine'],
    floorlamp: ['Stehlampe', 'licht'],
    pendant: ['Hängelampe', 'deckenlampe licht'],
    plant: ['Zimmerpflanze', 'blume topf'],
    picture: ['Bild', 'gemälde'],
    mirror: ['Spiegel'],
    wallshelf: ['Wandregal'],
    clock: ['Wanduhr'],
    socket: ['Steckdose', 'strom'],
    lightswitch: ['Lichtschalter', 'schalter strom'],
    lampoutlet: ['Lampenauslass', 'deckenauslass strom kabel'],
    fusebox: ['Sicherungskasten', 'verteilerkasten unterverteilung strom'],
    cat: ['Katze', 'tier'],
    dog: ['Hund', 'tier'],
    stairs: ['Gerade Treppe'],
    cornerstairs: ['Treppe um die Ecke', 'viertelgewendelt'],
    windingstairs: ['Gewendelte Treppe', 'halbgewendelt wendeltreppe eng'],
    spiralstairs: ['Wendeltreppe', 'spindeltreppe rund'],
    tree: ['Baum', 'laubbaum apfelbaum'],
    conifer: ['Tanne', 'nadelbaum fichte'],
    bush: ['Strauch', 'busch rose'],
    hedge: ['Hecke'],
    flowerbed: ['Blumenbeet', 'blumen'],
    fence: ['Zaun', 'gartenzaun'],
    gate: ['Gartentor', 'pforte'],
    bench: ['Gartenbank', 'bank'],
    gardentable: ['Gartentisch mit Stühlen'],
    parasol: ['Sonnenschirm'],
    gardenshed: ['Gartenhaus', 'schuppen'],
    greenhouse: ['Gewächshaus'],
    pond: ['Teich'],
    swing: ['Schaukel'],
    birdhouse: ['Vogelhaus'],
    mailbox: ['Briefkasten'],
    streetlamp: ['Laterne', 'lampe licht'],
    car: ['Auto'],
    pickup: ['Pritschenwagen', 'auto transporter bus'],
    bicycle: ['Fahrrad', 'rad'],
    christmastree: ['Weihnachtsbaum', 'christbaum tannenbaum'],
    presents: ['Geschenke', 'päckchen'],
    candles: ['Lichterbogen', 'schwibbogen kerzen'],
    wreath: ['Türkranz', 'kranz adventskranz'],
    snowman: ['Schneemann'],
    sled: ['Schlitten'],
    reindeer: ['Rentier aus Lichtern'],
  },
  custom: 'Eigenes Stück',
  lines: {
    power: 'Stromleitung',
    network: 'Netzwerkkabel',
    cold: 'Kaltwasserleitung',
    warm: 'Warmwasserleitung',
    waste: 'Abwasserrohr',
    heating: 'Heizungsrohr',
  },
  roofItems: { chimney: 'Schornstein', skylight: 'Dachfenster', solar: 'Solaranlage' },
  underlay: 'Plan zum Abzeichnen',
  roof: 'Dach',
  garageRoof: 'Garagendach',
  garden: 'Garten',
  wall: 'Wand',
  outerWall: (side, floor) => [`${SIDES[side]}wand`, `, ${floor}`],
  window: 'Fenster',
  passage: 'Durchgang',
  door: 'Tür',
  frontDoor: 'Haustür',
  flatDoor: 'Wohnungstür',
  outsideDoor: 'Außentür',
  glassDoor: 'Glastür',
  terraceDoor: 'Terrassentür',
  balconyDoor: 'Balkontür',
  garageDoor: 'Garagentor',
  /** "im Wohnzimmer", "in der Küche", "in Annas Zimmer". */
  inRoom(room) {
    if (/^\p{Lu}\p{L}*(s|['’]) /u.test(room)) return `in ${room}`
    return `${FEMININE.test(room) ? 'in der' : 'im'} ${room}`
  },
  between: (one, other) => `zwischen ${one} und ${other}`,
  scale: 'Maßstab',
  withoutStairs: 'ohne Treppe',
}

/** What the names in the example house are in German: `renamed(exampleHouse(), EXAMPLE_NAMES)`. */
export const EXAMPLE_NAMES: Record<string, string> = {
  'Garden house': 'Gartenhaus',
  'Garden path': 'Gartenweg',
  'Ground floor': 'Erdgeschoss',
}

/** What styles and room files call things, in small letters. */
const HOUSE_NAMES: Record<string, string> = {
  // Houses
  house: 'Haus',
  flat: 'Wohnung',
  'plain house': 'Einfaches Haus',
  'detached house': 'Einfamilienhaus',
  'semi-detached house': 'Doppelhaushälfte',
  'semi-detached houses': 'Doppelhaus',
  'terraced house': 'Reihenhaus',
  'terraced houses': 'Reihenhäuser',
  bungalow: 'Bungalow',
  'timber house': 'Fachwerkhaus',
  'harbour house': 'Haus am Hafen',
  'coast house': 'Haus an der Küste',
  // Storeys
  floor: 'Geschoss',
  ground: 'Erdgeschoss',
  'ground floor': 'Erdgeschoss',
  'upper floor': 'Obergeschoss',
  'first floor': '1. Obergeschoss',
  'second floor': '2. Obergeschoss',
  attic: 'Dachgeschoss',
  // Rooms
  hall: 'Diele',
  stairwell: 'Treppenhaus',
  landing: 'Flur',
  'living room': 'Wohnzimmer',
  'sitting room': 'Kleines Wohnzimmer',
  'dining room': 'Esszimmer',
  kitchen: 'Küche',
  bedroom: 'Schlafzimmer',
  "children's room": 'Kinderzimmer',
  'guest room': 'Gästezimmer',
  study: 'Arbeitszimmer',
  bathroom: 'Bad',
  'guest toilet': 'Gäste-WC',
  storeroom: 'Abstellraum',
  garage: 'Garage',
  'roof terrace': 'Dachterrasse',
  // Around the house
  path: 'Weg',
  drive: 'Einfahrt',
  terrace: 'Terrasse',
  yard: 'Hof',
  canopy: 'Vordach',
  shop: 'Laden',
  'shop front': 'Ladenfront',
  stall: 'Marktstand',
  passage: 'Durchgang',
  rooms: 'Räume',
  carport: 'Carport',
  'window in the gable': 'Giebelfenster',
  porch: 'Vorbau',
  step: 'Stufe',
  lantern: 'Laterne',
  woodpile: 'Holzstapel',
  'pile of wood': 'Holzstapel',
  'timber frame': 'Fachwerk',
  // Furniture
  stairs: 'Treppe',
  armchair: 'Sessel',
  bed: 'Bett',
  'bedside table': 'Nachttisch',
  bench: 'Bank',
  bookshelf: 'Bücherregal',
  chair: 'Stuhl',
  'chest of drawers': 'Kommode',
  'coffee table': 'Couchtisch',
  desk: 'Schreibtisch',
  'floor lamp': 'Stehlampe',
  plant: 'Pflanze',
  rug: 'Teppich',
  sofa: 'Sofa',
  table: 'Tisch',
  'table lamp': 'Tischlampe',
  vase: 'Vase',
  wardrobe: 'Kleiderschrank',
}

/**
 * A copy of a house that came from a style, with German names: `inGerman(house)`. Its storeys, rooms, terraces, furniture and
 * all parts of the style `suburb` have one; what has none here, such as the parts of other styles, keeps its name. Doors and
 * windows have no names of their own: `names(house, GERMAN)` calls them by their rooms.
 */
export const inGerman = (house: House): House =>
  renamed(house, (name) => {
    const [, word, number = ''] = /^(.*?)( \d+)?$/s.exec(name)!
    const own = word!.toLowerCase()
    return Object.hasOwn(HOUSE_NAMES, own) ? `${HOUSE_NAMES[own]}${number}` : name
  })

/** For the options of the prompts and tools: the agent sees how things are called in German. */
export const GERMAN_EXAMPLES: Examples = {
  misheard: ['Vogelhöschen', 'Vogelhäuschen'],
  remember: 'merk dir …',
  sewingTable: 'Omas Nähtisch',
  livingRoom: 'Wohnzimmer',
  parts: ['Sitz', 'Bein-vorne', 'Sprosse-1'],
  controls: ['Breite', 'Höhe', 'Sprossen', 'Stoff', 'Kissen'],
  stool: {
    name: 'Hocker',
    height: 'Höhe',
    width: 'Breite',
    seat: 'Sitz',
    leg: 'Bein',
    rung: 'Sprosse',
    cushion: 'Kissen',
    fabric: 'Stoff',
  },
  blossoms: 'Blüten',
  patterns: ['Rosentapete', 'Küchenfliesen'],
  carrying: ['Längs vor die Haustür', 'Durch die Haustür', 'Hochkant stellen', 'Durch die Tür ins Wohnzimmer'],
  comeIn: 'Komm rein',
}
