import type { ArcadeLevel, ArcadeSlot } from './arcade-game-types'

type OrbPoint = { x: number; y: number }
export const world = { width: 320, height: 386, left: 18, right: 302, launcherX: 160, launcherY: 339 } as const
export const bubbleRadius = 13
const spacing = 27
const maxTrain = 9
const shotSpeed = 430
const impactRadius = (bubbleRadius * 1.89) ** 2

export type BubbleColor = 'coral' | 'mint' | 'sky' | 'orchid'
export type Bubble = { color: BubbleColor; card?: ArcadeSlot }
type Shot = OrbPoint & { vx: number; vy: number; color: BubbleColor }
type Path = Readonly<{ height: number; speed: number; drift: number; bow: number; phase: number }>
export type BubbleRound = {
  level: ArcadeLevel
  trains: readonly Bubble[][]
  clock: number
  shot: Shot | null
  color: BubbleColor
  nextColor: BubbleColor
  found: ReadonlySet<ArcadeSlot>
  won: boolean
}
type Impact = OrbPoint & { color: BubbleColor; kind: 'pop' | 'attach' | 'shell' | 'escape' }
export type BubbleStep = { round: BubbleRound; cards: ArcadeSlot[]; impact: Impact | null }
type Contact = { train: number; index: number; center: OrbPoint }

const colors = { r: 'coral', m: 'mint', b: 'sky', p: 'orchid' } as const
const layouts = [
  {
    paths: [
      { height: 100, speed: .96, drift: 57, bow: 21, phase: .3 },
      { height: 173, speed: 1.11, drift: 58, bow: -16, phase: -1.1 },
    ],
    rows: ['rmmbrr', 'brrmmb'],
    stars: [[0, 0], [0, 4], [1, 5]],
    order: ['sky', 'coral', 'mint'],
  },
  {
    paths: [
      { height: 80, speed: 1.44, drift: 54, bow: 22, phase: -1.05 },
      { height: 143, speed: -1.19, drift: 63, bow: -21, phase: .4 },
      { height: 209, speed: 1.53, drift: 64, bow: 18, phase: 1.2 },
    ],
    rows: ['prmmppb', 'bpprmmr', 'mppbbm'],
    stars: [[0, 1], [1, 1], [2, 4]],
    order: ['orchid', 'sky', 'mint', 'coral'],
  },
] as const satisfies readonly { paths: readonly Path[]; rows: readonly string[]; stars: readonly (readonly [number, number])[]; order: readonly BubbleColor[] }[]

export function newBubbleRound(level: ArcadeLevel): BubbleRound {
  const layout = layouts[level]
  const trains = layout.rows.map((row, train) => Array.from(row, (symbol, index) => {
    const card = layout.stars.findIndex(([lane, position]) => lane === train && position === index)
    return { color: colors[symbol as keyof typeof colors], card: card < 0 ? undefined : card as ArcadeSlot }
  }))
  return {
    level, trains, clock: 0, shot: null, color: layout.order[0], nextColor: layout.order[1],
    found: new Set(), won: false,
  }
}

export function sweepAngle(clock: number) {
  return Math.sin(clock * 1.43) * 1.08
}

export function trackPosition(level: ArcadeLevel, train: number, x: number): OrbPoint {
  const path = layouts[level].paths[train]
  const normalized = (x - world.launcherX) / (world.right - world.launcherX)
  return { x, y: path.height + path.bow * (1 - normalized * normalized) }
}

export function bubblePosition(level: ArcadeLevel, clock: number, train: number, length: number, index: number) {
  const path = layouts[level].paths[train]
  const halfway = (length - 1) / 2
  const room = world.right - world.launcherX - bubbleRadius - halfway * spacing - 4
  const center = world.launcherX + Math.sin(clock * path.speed + path.phase) * Math.min(room, path.drift)
  return trackPosition(level, train, center + (index - halfway) * spacing)
}

export function shellPosition(clock: number): OrbPoint {
  return { x: world.launcherX + Math.sin(clock * 1.57 + .6) * 79, y: 270 + Math.cos(clock * 1.25) * 8 }
}

function bubbleShot(clock: number, color: BubbleColor): Shot {
  const angle = sweepAngle(clock)
  return { x: world.launcherX, y: world.launcherY, vx: Math.sin(angle) * shotSpeed, vy: -Math.cos(angle) * shotSpeed, color }
}

export function fireBubble(round: BubbleRound): BubbleRound {
  return round.shot || round.won ? round : { ...round, shot: bubbleShot(round.clock, round.color) }
}

function nextColor(level: ArcadeLevel, current: BubbleColor, available: ReadonlySet<BubbleColor>) {
  const order: readonly BubbleColor[] = layouts[level].order
  const start = order.indexOf(current)
  for (let offset = 1; offset <= order.length; offset++) {
    const color = order[(start + offset) % order.length]
    if (available.has(color)) return color
  }
  return current
}

function moveShot(shot: Shot, seconds: number) {
  const updated = { ...shot, x: shot.x + shot.vx * seconds, y: shot.y + shot.vy * seconds }
  const min = world.left + bubbleRadius
  const max = world.right - bubbleRadius
  if (updated.x < min || updated.x > max) {
    const wall = updated.x < min ? min : max
    updated.x = 2 * wall - updated.x
    updated.vx *= -1
  }
  return updated
}

function touchesShell(round: BubbleRound, clock: number, { x, y }: OrbPoint) {
  if (round.level === 0 || y < 240 || y > 300) return false
  const shell = shellPosition(clock)
  return ((x - shell.x) / 28) ** 2 + ((y - shell.y) / 17) ** 2 <= 1
}

function hitTrain(round: BubbleRound, clock: number, shot: Shot): Contact | null {
  let contact = null
  let closest = impactRadius
  for (let train = 0; train < round.trains.length; train++) {
    const height = layouts[round.level].paths[train].height
    if (Math.abs(shot.y - height) > 49) continue
    const row = round.trains[train]
    for (let index = 0; index < row.length; index++) {
      const center = bubblePosition(round.level, clock, train, row.length, index)
      const distance = (center.x - shot.x) ** 2 + (center.y - shot.y) ** 2
      if (distance >= closest) continue
      closest = distance
      contact = { train, index, center }
    }
  }
  return contact
}

function joinTrain(row: readonly Bubble[], insert: number, color: BubbleColor) {
  const bubbles = [...row]
  bubbles.splice(insert, 0, { color })
  const collected: ArcadeSlot[] = []
  let seam = insert
  let popped = false
  while (seam < bubbles.length) {
    const matching = bubbles[seam].color
    let left = seam, right = seam + 1
    while (left > 0 && bubbles[left - 1].color === matching) left--
    while (right < bubbles.length && bubbles[right].color === matching) right++
    if (right - left < 3) break
    for (const orb of bubbles.splice(left, right - left)) if (orb.card !== undefined) collected.push(orb.card)
    popped = true
    // A match can close a gap and join two groups into another match.
    if (left === 0 || bubbles[left - 1]?.color !== bubbles[left]?.color) break
    seam = left
  }
  if (bubbles.length > maxTrain) {
    const outer = insert < bubbles.length / 2 ? bubbles.findLastIndex(orb => orb.card === undefined) : bubbles.findIndex(orb => orb.card === undefined)
    if (outer >= 0) bubbles.splice(outer, 1)
  }
  return { bubbles, collected, popped }
}

function settle(round: BubbleRound, clock: number, shot: Shot, contact: Contact | null, shell: boolean): BubbleStep {
  if (!contact) {
    return { round: { ...round, clock, shot: null }, cards: [], impact: { x: shot.x, y: shot.y, color: shot.color, kind: shell ? 'shell' : 'escape' } }
  }
  const insert = contact.index + Number(shot.x >= contact.center.x)
  const { bubbles, collected: cards, popped } = joinTrain(round.trains[contact.train], insert, shot.color)
  const trains = round.trains.map((row, index) => index === contact.train ? bubbles : row)
  const found = cards.length ? new Set([...round.found, ...cards]) : round.found
  const available = new Set(trains.flatMap(row => row.map(orb => orb.color)))
  const color = available.has(round.nextColor) ? round.nextColor : nextColor(round.level, round.nextColor, available)
  return {
    round: { ...round, clock, trains, shot: null, found, won: found.size === 3, color, nextColor: nextColor(round.level, color, available) },
    cards, impact: { x: shot.x, y: shot.y, color: shot.color, kind: popped ? 'pop' : 'attach' },
  }
}

export function advanceBubbleRound(round: BubbleRound, seconds: number): BubbleStep {
  if (round.won) return { round, cards: [], impact: null }
  const clock = round.clock + seconds
  if (!round.shot) return { round: { ...round, clock }, cards: [], impact: null }
  const shot = moveShot(round.shot, seconds)
  const shell = touchesShell(round, clock, shot)
  const contact = shell ? null : hitTrain(round, clock, shot)
  if (shell || contact || shot.y < 27) return settle(round, clock, shot, contact, shell)
  return { round: { ...round, clock, shot }, cards: [], impact: null }
}

export function aimGuide(round: BubbleRound) {
  let shot = bubbleShot(round.clock, round.color)
  const points: OrbPoint[] = []
  const stepTime = 1 / 120
  // The grotto gives a shorter guide, so the player judges the moving shell and ricochet.
  const limit = round.level === 0 ? 126 : 39
  for (let step = 1; step <= limit; step++) {
    shot = moveShot(shot, stepTime)
    const clock = round.clock + step * stepTime
    if (touchesShell(round, clock, shot) || hitTrain(round, clock, shot) || shot.y < 27) break
    if (step % 3 === 0) points.push({ x: shot.x, y: shot.y })
  }
  return points
}
