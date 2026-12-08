import { mazeCardPacks, type BackpackCardId } from './backpack-cards'

const gardenTrail = [
  '###################',
  '#P..A...#....B#...#',
  '#.#V##..#.#.#.#.#.#',
  '#.#....##.#...#.#.#',
  '#.###.##..###...#.#',
  '#...C.#...#...#...#',
  '###.#MMMMMMMMM#.#.#',
  '#...#MMMMMMMMM..#.#',
  '#.##.MMMMMMMMM#.#.#',
  '#.#...#...#..E#...#',
  '#.#.#.#.#.#.#.#.###',
  '#D<.#...#.#G#...#F#',
  '#.#.###.#.#.###.#.#',
  '#....G..#.......X.#',
  '###################',
] as const

const layouts = [
  {
    tiles: gardenTrail,
    beetleEvery: 4,
    chaseRange: 3,
    patrols: [[[11, 10], [10, 13], [14, 13], [11, 12]], [[1, 11], [3, 12], [6, 11], [6, 13]]],
  },
  {
    tiles: [
      '###################',
      '#P..A#....#......B#',
      '#.#..#.##.#.####.##',
      '#.##......#....#..#',
      '#~~~v~^#~~~v^~~#T##',
      '#.......#.........#',
      '#C#..MMMMMMMMM.D#.#',
      '#.~~~MMMMMMMMM#~vt#',
      '#t###MMMMMMMMM#...#',
      '#....#...#G....#..#',
      '#..#...#.#.###.#.##',
      '#E#..#....##.#....#',
      '#~~T~~^v~~~~~^~~t~#',
      '#G........F......X#',
      '###################',
    ],
    beetleEvery: 4,
    chaseRange: 3,
    patrols: [[[11, 9], [14, 9], [14, 11], [10, 10]], [[6, 13], [3, 13], [1, 10], [4, 9]]],
  },
  {
    tiles: [
      '###################',
      '#P...#B...#......X#',
      '#.#.##I#..#.###.#.#',
      '#.#.S..#.L#...#.#.#',
      '#..##.G#I###J##.#.#',
      '##..#..#...#..#L..#',
      '#C#..MMMMMMMMM#D#.#',
      '#.#.#MMMMMMMMM#.#.#',
      '#.#..MMMMMMMMM....#',
      '#.##..#..L#J###.###',
      '#..L.#I#G.E....L..#',
      '###....##.#.###.#.#',
      '#A.J##.S#.#G..#.#.#',
      '#.....#....##..I.F#',
      '###################',
    ],
    beetleEvery: 4,
    chaseRange: 4,
    patrols: [[[6, 3], [6, 5], [4, 6], [3, 3]], [[9, 10], [9, 12], [11, 10], [9, 9]], [[11, 11], [16, 10], [17, 8], [15, 12]]],
  },
  {
    tiles: [
      '###################',
      '#..#..Q..A.HHX##D.#',
      '#.#..##..##.#.###.#',
      '#.#.#Ch.#..G#.#...#',
      '#.#.#########.#.###',
      '#.##.hO.#####.#.Q.#',
      '#.##.MMMMMMMMM#.#.#',
      '#B#..MMMMMMMMM#.#.#',
      '#.#G.MMMMMMMMM#.#.#',
      '#.#.#.....#E#hH..O#',
      '#.#...##.##.#.##.##',
      '#...#.#...#...#...#',
      '#.###..##.###.###.#',
      '#P....#.....#.hG.F#',
      '###################',
    ],
    beetleEvery: 3,
    chaseRange: 5,
    patrols: [[[11, 2], [12, 1], [8, 1], [11, 3]], [[3, 7], [4, 6], [3, 9], [3, 10]], [[13, 9], [14, 9], [17, 9], [17, 13]]],
  },
] as const

export const width = gardenTrail[0].length
export const height = gardenTrail.length
export const mazeMural = { left: 5, top: 6, columns: 9, rows: 3 } as const
const steps = { up: -width, left: -1, down: width, right: 1 } as const
export type Direction = keyof typeof steps
export const directionNames = Object.keys(steps) as Direction[]

type ClockworkBeetle = {
  cell: number
  patrol: readonly number[]
  targetIndex: number
}
type TileFeature = {
  kind: 'water' | 'current' | 'lantern' | 'portal' | 'mural' | 'tide-gate' | 'shutter' | 'switch' | 'turnstile' | 'spotlight'
  symbol: string
  variant?: 'amber' | 'iris'
  direction?: Direction
}

const features: Readonly<Partial<Record<string, TileFeature>>> = {
  '~': { kind: 'water', symbol: '' },
  '^': { kind: 'current', symbol: '↑' },
  'v': { kind: 'current', symbol: '↓' },
  'L': { kind: 'lantern', symbol: '☀' },
  'O': { kind: 'portal', symbol: '◉', variant: 'amber' },
  'Q': { kind: 'portal', symbol: '✦', variant: 'iris' },
  'M': { kind: 'mural', symbol: '' },
  'T': { kind: 'tide-gate', symbol: '≈', variant: 'amber' },
  't': { kind: 'tide-gate', symbol: '≈', variant: 'iris' },
  'I': { kind: 'shutter', symbol: '▥', variant: 'amber' },
  'J': { kind: 'shutter', symbol: '▥', variant: 'iris' },
  'S': { kind: 'switch', symbol: '◆' },
  'V': { kind: 'turnstile', symbol: '↓', direction: 'down' },
  '<': { kind: 'turnstile', symbol: '←', direction: 'left' },
  'H': { kind: 'spotlight', symbol: '☼', variant: 'amber' },
  'h': { kind: 'spotlight', symbol: '☼', variant: 'iris' },
}

export const levels = mazeCardPacks.map((pack, index) => {
  const { tiles, patrols, beetleEvery, chaseRange } = layouts[index]
  const cells = tiles.join('').split('')
  const initialBeetles = cells.flatMap((tile, cell) => tile === 'G' ? [cell] : [])
    .map((cell, guardIndex): ClockworkBeetle => ({
      cell,
      patrol: patrols[guardIndex].map(([x, y]) => y * width + x),
      targetIndex: 0,
    }))
  const portals = new Map<number, number>()
  for (const symbol of ['O', 'Q']) {
    const [first, second] = cells.flatMap((tile, cell) => tile === symbol ? [cell] : [])
    if (first !== undefined && second !== undefined) {
      portals.set(first, second)
      portals.set(second, first)
    }
  }
  const tileFeatures = new Map(cells.flatMap((tile, cell) => {
    const feature = features[tile]
    return feature ? [[cell, feature] as const] : []
  }))
  const passages = [...tileFeatures].filter(([, feature]) => isPassage(feature))
  const passagePhases = (['amber', 'iris'] as const).map(variant =>
    new Set(passages.filter(([, feature]) => feature.variant === variant).map(([cell]) => cell)),
  )
  return {
    ...pack, cells, initialBeetles, beetleEvery, chaseRange, portals, tileFeatures, passagePhases,
    start: cells.indexOf('P'),
    exit: cells.indexOf('X'),
    pathLights: cells.flatMap((tile, cell) => tile === '.' ? [cell] : []),
    cardAt: new Map(pack.cards.map((card, cardIndex) => [cells.indexOf('ABCDEF'[cardIndex]), card])),
  }
})

export type MazeLevel = (typeof levels)[number]

export type Round = {
  player: number
  heading: Direction | null
  beetles: ClockworkBeetle[]
  found: ReadonlySet<BackpackCardId>
  lights: ReadonlySet<number>
  lastCard: BackpackCardId | null
  tick: number
  grace: number
  openPassages: ReadonlySet<number>
  switchActive: boolean
  caughtByLight?: boolean
  status: 'ready' | 'playing' | 'caught' | 'won'
}

export function newRound(level: MazeLevel): Round {
  return {
    player: level.start, heading: null, beetles: level.initialBeetles, found: new Set(), lights: new Set(level.pathLights),
    lastCard: null, tick: 0, grace: 0, openPassages: level.passagePhases[0], switchActive: false, status: 'ready',
  }
}

function isPassage(feature: TileFeature | undefined) {
  return feature?.kind === 'tide-gate' || feature?.kind === 'shutter'
}

export function walk(level: MazeLevel, cell: number, direction: Direction, openPassages?: ReadonlySet<number>) {
  const next = cell + steps[direction]
  const nextTile = level.cells[next]
  if (!nextTile || nextTile === '#' || nextTile === '~' || nextTile === 'M') return cell
  const feature = level.tileFeatures.get(next)
  if (feature?.direction && feature.direction !== direction) return cell
  if (openPassages && isPassage(feature) && !openPassages.has(next)) return cell
  return next
}

export const spotlightCycle = 34

export function spotlightPhase(variant: TileFeature['variant'], tick: number): 'off' | 'warning' | 'sweeping' {
  const phase = (tick + (variant === 'iris' ? 16 : 0)) % spotlightCycle
  if (phase >= 28) return 'sweeping'
  return phase >= 21 ? 'warning' : 'off'
}

export function movePlayer(level: MazeLevel, cell: number, direction: Direction, openPassages?: ReadonlySet<number>) {
  const next = walk(level, cell, direction, openPassages)
  if (next === cell) return cell
  switch (level.cells[next]) {
    case '^': return walk(level, next, 'up', openPassages)
    case 'v': return walk(level, next, 'down', openPassages)
    case 'O':
    case 'Q': return level.portals.get(next) ?? next
    default: return next
  }
}

function closestStep(level: MazeLevel, from: number, to: number, openPassages: ReadonlySet<number>) {
  if (from === to) return from
  const queue = [from]
  const firstSteps = new Map<number, number>([[from, from]])
  for (let index = 0; index < queue.length; index++) {
    const cell = queue[index]
    for (const direction of directionNames) {
      const next = walk(level, cell, direction, openPassages)
      if (firstSteps.has(next)) continue
      const step = cell === from ? next : firstSteps.get(cell)!
      if (next === to) return step
      firstSteps.set(next, step)
      queue.push(next)
    }
  }
  return from
}

function advanceBeetle(level: MazeLevel, beetle: ClockworkBeetle, player: number, grace: number, openPassages: ReadonlySet<number>): ClockworkBeetle {
  const { cell, patrol } = beetle
  const targetIndex = cell === patrol[beetle.targetIndex]
    ? (beetle.targetIndex + 1) % patrol.length
    : beetle.targetIndex
  const distance = Math.abs(cell % width - player % width) + Math.abs(Math.floor(cell / width) - Math.floor(player / width))
  const target = distance <= level.chaseRange && grace === 0 && level.cells[player] !== 'L'
    ? player
    : patrol[targetIndex]
  return { ...beetle, targetIndex, cell: closestStep(level, cell, target, openPassages) }
}

export function advance(level: MazeLevel, round: Round, requested: Direction | null): { next: Round; foundId?: BackpackCardId } {
  // Keep the intended turn when waiting at a closed gate so a queued move goes through when it opens.
  const heading = requested && walk(level, round.player, requested) !== round.player ? requested : round.heading
  const player = heading ? movePlayer(level, round.player, heading, round.openPassages) : round.player
  let lights = round.lights
  if (lights.has(player)) {
    const remaining = new Set(lights)
    remaining.delete(player)
    lights = remaining
  }
  const card = level.cardAt.get(player)
  const foundId = card && !round.found.has(card.id) ? card.id : undefined
  const found = foundId ? new Set([...round.found, foundId]) : round.found
  const tick = round.tick + 1
  const switchActive = player !== round.player && level.cells[player] === 'S' ? !round.switchActive : round.switchActive
  const alternatePassages = level.id === 'seaside-tunnels' ? Math.floor(tick / 16) % 2 === 1 : switchActive
  const openPassages = level.passagePhases[Number(alternatePassages)]
  const grace = Math.max(0, round.grace - 1)
  const beetles = round.beetles.map((beetle, index) => (tick + index) % level.beetleEvery === 0
    ? advanceBeetle(level, beetle, player, grace, openPassages)
    : beetle)
  const feature = level.tileFeatures.get(player)
  const caughtByLight = grace === 0 && feature?.kind === 'spotlight' && spotlightPhase(feature.variant, tick) === 'sweeping'
  const caught = caughtByLight || (grace === 0 && level.cells[player] !== 'L'
    && [...round.beetles, ...beetles].some(beetle => beetle.cell === player))
  let next: Round = { ...round, heading, player, lights, found, lastCard: foundId ?? round.lastCard, tick, grace, beetles, openPassages, switchActive }

  if (player === level.exit && found.size === level.cards.length) {
    next = { ...next, status: 'won' }
  } else if (caught) {
    next = { ...next, player: level.start, heading: null, beetles: level.initialBeetles, status: 'caught', grace: 7, caughtByLight }
  }
  return { next, foundId }
}
