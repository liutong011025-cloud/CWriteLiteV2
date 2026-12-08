import type { ArcadeLevel, ArcadeSlot } from './arcade-game-types'

type Point = readonly [x: number, y: number]
type ModuleKind = 'beam' | 'elbow' | 'zip' | 'fork' | 'corner' | 'tools' | 'strut'
type Cell = ModuleKind | 'supply' | 'asteroid' | null
type Module = { kind: ModuleKind; x: number; y: number; turn: number }

const modules: Record<ModuleKind, readonly Point[]> = {
  beam: [[-1, 0], [0, 0], [1, 0]],
  elbow: [[0, -1], [0, 0], [1, 0]],
  zip: [[-1, -1], [0, -1], [0, 0], [1, 0]],
  fork: [[-1, 0], [0, 0], [1, 0], [-1, 1], [1, 1]],
  corner: [[0, -1], [0, 0], [0, 1], [1, 1]],
  tools: [[0, 0]],
  strut: [[0, 0], [1, 0]],
}

const dispatchOrder: Record<ArcadeLevel, readonly ModuleKind[]> = {
  0: ['beam', 'elbow', 'strut', 'corner', 'tools', 'beam', 'zip', 'elbow', 'strut', 'beam', 'elbow', 'tools'],
  1: ['beam', 'zip', 'fork', 'strut', 'elbow', 'tools', 'beam', 'corner', 'zip', 'elbow', 'strut', 'fork', 'beam', 'tools'],
}
const rescueTargets: Record<ArcadeLevel, readonly [number, number, number]> = { 0: [1, 2, 3], 1: [1, 3, 6] }

export type StarAction = 'left' | 'right' | 'turn' | 'lower' | 'drop' | 'gravity'
export type StarPuzzle = {
  level: ArcadeLevel
  columns: number
  rows: number
  board: Cell[][]
  module: Module
  dispatch: number
  lines: number
  locks: number
  asteroidDirection: 1 | -1
  grounded: boolean
  complete: boolean
}

export type StarMove = {
  state: StarPuzzle
  clearedRows: number[]
  slots: ArcadeSlot[]
  landed: boolean
  vented: boolean
  asteroidShifted: boolean
}

export function modulePoints(kind: ModuleKind, turn: number): Point[] {
  return modules[kind].map(([x, y]) => {
    if (turn === 1) return [-y, x]
    if (turn === 2) return [-x, -y]
    if (turn === 3) return [y, -x]
    return [x, y]
  })
}

function emptyRow(columns: number): Cell[] { return Array.from({ length: columns }, () => null) }

function starterBoard(level: ArcadeLevel, columns: number, rows: number, cleared = 0): Cell[][] {
  const deck = Array.from({ length: rows }, () => emptyRow(columns))
  const load = (y: number, blocked: number[]) => {
    for (const x of blocked) deck[rows - y][x] = 'supply'
  }
  if (cleared > 0) {
    load(1, [0, columns - 1])
    if (level === 1) deck[rows - 1][2] = 'asteroid'
  } else if (level === 0) {
    load(1, [0, 1, 2, 6, 7])
    load(2, [0, 1, 7])
  } else {
    load(1, [0, 1, 2, 3, 7, 8])
    load(2, [0, 2, 3, 8])
    load(3, [0, 8])
    deck[rows - 3][2] = 'asteroid'
  }
  return deck
}

export function nextModuleKind(level: ArcadeLevel, dispatch: number): ModuleKind {
  const sequence = dispatchOrder[level]
  return sequence[dispatch % sequence.length]
}

function spawnModule(level: ArcadeLevel, dispatch: number, columns: number): Module {
  return { kind: nextModuleKind(level, dispatch), x: Math.floor((columns - 1) / 2), y: 1, turn: 0 }
}

export function createStarPuzzle(level: ArcadeLevel): StarPuzzle {
  const columns = level === 0 ? 8 : 9
  const rows = level === 0 ? 12 : 13
  return {
    level, columns, rows, board: starterBoard(level, columns, rows), module: spawnModule(level, 0, columns),
    dispatch: 0, lines: 0, locks: 0, asteroidDirection: -1, grounded: false, complete: false,
  }
}

export function rescueThresholds(level: ArcadeLevel) { return rescueTargets[level] }

export function gravityDelay(state: StarPuzzle) {
  return Math.max(480, (state.level === 0 ? 1140 : 965) - state.lines * 39)
}

export function canFitModule(state: StarPuzzle, module: Module) {
  return modulePoints(module.kind, module.turn).every(([x, y]) => {
    const column = module.x + x
    const row = module.y + y
    return column >= 0 && column < state.columns && row >= 0 && row < state.rows && !state.board[row][column]
  })
}

export function landingModule(state: StarPuzzle): Module {
  const landing = { ...state.module }
  while (canFitModule(state, { ...landing, y: landing.y + 1 })) landing.y += 1
  return landing
}

function shiftAsteroid(board: Cell[][], direction: 1 | -1) {
  for (const row of board) {
    const x = row.indexOf('asteroid')
    if (x === -1) continue
    const drift = row[x + direction] === null ? direction : direction === 1 ? -1 : 1
    const adjacent = x + drift
    if (row[adjacent] !== null) return { shifted: false, direction: drift }
    row[adjacent] = 'asteroid'
    row[x] = null
    return { shifted: true, direction: drift }
  }
  return { shifted: false, direction }
}

function stay(state: StarPuzzle): StarMove {
  return { state, clearedRows: [], slots: [], landed: false, vented: false, asteroidShifted: false }
}

function lock(state: StarPuzzle, module: Module): StarMove {
  const nextBoard = state.board.map(row => [...row])
  for (const [x, y] of modulePoints(module.kind, module.turn)) nextBoard[module.y + y][module.x + x] = module.kind

  const clearedRows = nextBoard.flatMap((row, index) => row.every(Boolean) ? [index] : [])
  const board = nextBoard.filter((_, index) => !clearedRows.includes(index))
  while (board.length < state.rows) board.unshift(emptyRow(state.columns))

  const nextLines = state.lines + clearedRows.length
  const slots = rescueTargets[state.level].flatMap((target, slot) =>
    state.lines < target && target <= nextLines ? [slot as ArcadeSlot] : [])
  const complete = nextLines >= rescueTargets[state.level][2]
  const locks = state.locks + 1
  const drift = state.level === 1 && locks % 2 === 0 && !complete
    ? shiftAsteroid(board, state.asteroidDirection)
    : { shifted: false, direction: state.asteroidDirection }
  const dispatch = state.dispatch + 1
  const candidate: StarPuzzle = {
    ...state, board, lines: nextLines, locks, asteroidDirection: drift.direction,
    dispatch, module: spawnModule(state.level, dispatch, state.columns), grounded: false, complete,
  }
  const vented = !complete && !canFitModule(candidate, candidate.module)
  const resetBay = !vented ? candidate : {
    ...candidate,
    board: starterBoard(state.level, state.columns, state.rows, nextLines),
    dispatch: 0,
    module: spawnModule(state.level, 0, state.columns),
    asteroidDirection: -1 as const,
  }
  return { state: resetBay, clearedRows, slots, landed: true, vented, asteroidShifted: drift.shifted && !vented }
}

export function moveStarPuzzle(state: StarPuzzle, action: StarAction): StarMove {
  if (state.complete) return stay(state)
  const { module } = state
  if (action === 'drop') return lock(state, landingModule(state))
  if (action === 'turn') {
    const turn = (module.turn + 1) % 4
    for (const offset of [0, -1, 1, -2, 2]) {
      const turned = { ...module, x: module.x + offset, turn }
      if (canFitModule(state, turned)) return stay({ ...state, module: turned })
    }
    return stay(state)
  }
  if (action === 'left' || action === 'right') {
    const slide = { ...module, x: module.x + (action === 'left' ? -1 : 1) }
    return canFitModule(state, slide) ? stay({ ...state, module: slide }) : stay(state)
  }
  const lower = { ...module, y: module.y + 1 }
  if (canFitModule(state, lower)) return stay({ ...state, module: lower, grounded: false })
  if (state.grounded || action === 'lower') return lock(state, module)
  return stay({ ...state, grounded: true })
}
