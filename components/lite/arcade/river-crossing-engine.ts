export const riverColumns = 11
export const riverRows = 13
export const riverStep = 1000 / 60

export type RiverDirection = 'up' | 'right' | 'down' | 'left'
export type RiverSlot = 0 | 1 | 2
type Platform = {
  start: number
  width: number
  velocity: number
  kind: 'log' | 'stone' | 'lily'
  phase?: number
}
type RiverCard = { slot: RiverSlot; row: number; x: number; platform?: number }
type Whirlpool = { row: number; left: number; right: number; duration: number; phase: number }
export type RiverLayout = {
  lanes: Partial<Record<number, readonly Platform[]>>
  checkpoints: readonly number[]
  cards: readonly RiverCard[]
  whirlpools: readonly Whirlpool[]
  gate: number
}

function logs(starts: readonly number[], width: number, velocity: number): Platform[] {
  return starts.map(start => ({ start, width, velocity, kind: 'log' }))
}

function stone(start: number, width: number): Platform {
  return { start, width, kind: 'stone', velocity: 0 }
}

function lily(start: number, width: number, phase: number): Platform {
  return { start, width, kind: 'lily', velocity: 0, phase }
}

export const riverLayouts: readonly [RiverLayout, RiverLayout] = [
  {
    lanes: {
      1: logs([-.5, 4, 8.6], 3.45, -.72),
      2: [lily(4.7, 1.6, 45), ...logs([.5, 5.1, 9.7], 2.75, .76)],
      3: logs([.4, 4.9, 9.4], 3.1, -.6),
      5: logs([-.8, 3.8, 8.4], 3.15, .74),
      6: [lily(4.8, 1.45, 96), ...logs([.1, 4.7, 9.3], 2.85, -.82)],
      7: logs([-.5, 4, 8.5], 3.35, .72),
      8: logs([.8, 5.3, 9.9], 3.45, -.62),
      10: [lily(4.5, 1.75, 22), ...logs([-.45, 4.05, 8.55], 3.25, -.65)],
      11: logs([.2, 4.72, 9.24], 3.4, .63),
    },
    checkpoints: [4, 9],
    cards: [{ slot: 0, row: 7, x: .53, platform: 0 }, { slot: 1, row: 4, x: 9.5 }, { slot: 2, row: 2, x: .5, platform: 0 }],
    whirlpools: [],
    gate: 5.5,
  },
  {
    lanes: {
      1: [stone(4.4, 1.4), ...logs([-1, 3.05, 7.1], 2.65, -1.13)],
      2: logs([.7, 4.74, 8.78], 2.55, 1.24),
      3: [lily(6.9, 1.4, 104), ...logs([.2, 4.4, 8.65], 2.8, -.96)],
      5: [lily(2.8, 1.35, 80), lily(7.05, 1.2, 7), ...logs([-.9, 3.15, 7.22], 2.4, 1.18)],
      6: logs([.4, 4.48, 8.56], 2.7, -1.2),
      8: [lily(5.1, 1.35, 41), ...logs([-.4, 3.82, 8.1], 2.55, -.92)],
      9: logs([.5, 4.6, 8.75], 2.7, 1.13),
      10: [lily(2.45, 1.55, 120), lily(7.45, 1.4, 27), ...logs([-.6, 3.5, 7.6], 2.55, -.86)],
      11: logs([.4, 4.53, 8.6], 2.9, .96),
    },
    checkpoints: [4, 7],
    cards: [{ slot: 0, row: 9, x: .6, platform: 0 }, { slot: 1, row: 4, x: 1.5 }, { slot: 2, row: 2, x: .53, platform: 2 }],
    whirlpools: [
      { row: 3, left: 2.3, right: 8.5, duration: 310, phase: 125 },
      { row: 6, left: 1.2, right: 9.8, duration: 380, phase: 240 },
    ],
    gate: 2.5,
  },
]

type RiverPoint = { x: number; row: number }
type Hop = { from: RiverPoint; to: RiverPoint; age: number }
type Splash = RiverPoint & { age: number }
export type RiverState = RiverPoint & {
  tick: number
  face: RiverDirection
  found: number
  checkpoint: RiverPoint
  hop: Hop | null
  splash: Splash | null
  complete: boolean
}

const move: Record<RiverDirection, readonly [number, number]> = {
  up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0],
}
const hopTicks = 9
const recoveryTicks = 28

export function newRiver(): RiverState {
  return {
    x: 5.5, row: riverRows - 1, tick: 0, face: 'up', found: 0,
    checkpoint: { x: 5.5, row: riverRows - 1 }, hop: null, splash: null, complete: false,
  }
}

export function riverPlatformX(platform: Platform, tick: number) {
  if (platform.kind !== 'log') return platform.start
  const period = riverColumns + platform.width
  const position = platform.start + platform.width + tick * platform.velocity / 60
  return ((position % period) + period) % period - platform.width
}

export function riverLilyPhase(platform: Platform, tick: number): 'floating' | 'bobbing' | 'submerged' {
  const phase = (tick + (platform.phase ?? 0)) % 180
  if (phase >= 133) return 'submerged'
  return phase >= 94 ? 'bobbing' : 'floating'
}

export const whirlpoolRadius = .4

export function riverWhirlpoolX(whirlpool: Whirlpool, tick: number) {
  const { left, right, duration, phase } = whirlpool
  return left + (right - left) * (.5 - Math.cos((tick + phase) * Math.PI * 2 / duration) * .5)
}

function stable(platform: Platform, tick: number) {
  return platform.kind !== 'lily' || riverLilyPhase(platform, tick) !== 'submerged'
}

export function riverCardX(layout: RiverLayout, card: RiverCard, tick: number) {
  if (card.platform === undefined) return card.x
  const platform = layout.lanes[card.row]?.[card.platform]
  return platform ? riverPlatformX(platform, tick) + card.x * platform.width : card.x
}

function platformAt(platforms: readonly Platform[], x: number, tick: number) {
  return platforms.find(platform => {
    const left = riverPlatformX(platform, tick)
    return stable(platform, tick) && x >= left + .13 && x <= left + platform.width - .13
  })
}

function splashAt(state: RiverState): RiverState {
  return {
    ...state,
    ...state.checkpoint,
    face: 'up',
    hop: null,
    splash: { x: state.x, row: state.row, age: 0 },
  }
}

export function riverBearPosition(state: RiverState) {
  if (!state.hop) return { x: state.x, row: state.row, lift: 0 }
  const { from, to, age } = state.hop
  const progress = age / hopTicks
  return {
    x: from.x + (to.x - from.x) * progress,
    row: from.row + (to.row - from.row) * progress,
    lift: Math.sin(progress * Math.PI),
  }
}

export function stepRiver(layout: RiverLayout, state: RiverState, direction: RiverDirection | null): {
  state: RiverState
  collected?: RiverSlot
} {
  if (state.complete) return { state }
  const next = { ...state, tick: state.tick + 1 }
  if (next.splash) {
    const age = next.splash.age + 1
    next.splash = age < recoveryTicks ? { ...next.splash, age } : null
    return { state: next }
  }

  if (!next.hop && direction) {
    const [dx, dy] = move[direction]
    const row = next.row + dy
    const x = (layout.lanes[row] ? next.x : Math.floor(next.x) + .5) + dx
    next.face = direction
    if (x >= .16 && x <= riverColumns - .16 && row >= 0 && row < riverRows) {
      next.hop = { from: { x: next.x, row: next.row }, to: { x, row }, age: 0 }
    }
  }

  const hop = next.hop
  if (hop) {
    if (hop.age + 1 < hopTicks) {
      next.hop = { ...hop, age: hop.age + 1 }
      return { state: next }
    }
    next.x = hop.to.x
    next.row = hop.to.row
    next.hop = null
    const targets = layout.lanes[next.row]
    if (targets && !platformAt(targets, next.x, next.tick)) return { state: splashAt(next) }
    if (layout.checkpoints.includes(next.row)) next.checkpoint = { x: next.x, row: next.row }
  } else {
    const nearby = layout.lanes[next.row]
    if (nearby) {
      const carriedBy = platformAt(nearby, next.x, state.tick)
      if (!carriedBy) return { state: splashAt(next) }
      next.x += carriedBy.velocity / 60
      if (next.x < .12 || next.x > riverColumns - .12 || !platformAt(nearby, next.x, next.tick)) return { state: splashAt(next) }
    }
  }

  if (layout.whirlpools.some(whirlpool => next.row === whirlpool.row
    && Math.abs(next.x - riverWhirlpoolX(whirlpool, next.tick)) < whirlpoolRadius)) {
    return { state: splashAt(next) }
  }

  const card = layout.cards.find(card =>
    next.row === card.row && !(next.found & (1 << card.slot)) && riverCardAboveWater(layout, card, next.tick)
    && Math.abs(next.x - riverCardX(layout, card, next.tick)) < .52,
  )
  if (card) next.found |= 1 << card.slot
  if (next.row === 0 && next.found === 0b111 && Math.abs(next.x - layout.gate) < .48) next.complete = true
  return { state: next, collected: card?.slot }
}

export function riverCardAboveWater(layout: RiverLayout, card: RiverCard, tick: number) {
  const platform = card.platform === undefined ? undefined : layout.lanes[card.row]?.[card.platform]
  return !platform || stable(platform, tick)
}
