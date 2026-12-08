'use client'

import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, RotateCw } from 'lucide-react'
import type { ArcadeGameProps, ArcadeSlot } from './arcade-game-types'
import {
  createStarPuzzle, gravityDelay, landingModule, modulePoints, moveStarPuzzle, nextModuleKind,
  rescueThresholds, type StarAction, type StarMove, type StarPuzzle,
} from './star-rescue-engine'

type Bay = { x: number; y: number; cell: number; width: number; height: number; wide: boolean; dpr: number }
type Color = { lit: string; paint: string; shade: string; frame: string }
type Flash = { rows: number[]; started: number; end: number; slots: ArcadeSlot[]; complete: boolean }
type Gesture = { pointer: number; startX: number; startY: number; lastX: number; moved: boolean }
type Trail = { module: StarPuzzle['module']; landedAt: number; started: number }

const art = '/idea-playground/game-scenes'
const keys: Partial<Record<string, StarAction>> = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'turn', KeyW: 'turn', ArrowDown: 'lower', KeyS: 'lower', Space: 'drop',
}
const color: Record<NonNullable<StarPuzzle['board'][number][number]>, Color> = {
  beam: { lit: '#a9f7f1', paint: '#388f9a', shade: '#2d626e', frame: '#142f4a' },
  elbow: { lit: '#ffdba7', paint: '#c08a5a', shade: '#86563d', frame: '#44354c' },
  zip: { lit: '#dcadff', paint: '#8965a9', shade: '#5c4881', frame: '#312749' },
  fork: { lit: '#ffb8a1', paint: '#ba665f', shade: '#954554', frame: '#472944' },
  corner: { lit: '#bde9ad', paint: '#659d77', shade: '#406550', frame: '#202f47' },
  tools: { lit: '#ffedb7', paint: '#b6a35e', shade: '#867547', frame: '#483c48' },
  strut: { lit: '#b9d7fc', paint: '#668fc8', shade: '#426995', frame: '#233855' },
  supply: { lit: '#9ab8d1', paint: '#546480', shade: '#333f59', frame: '#1b2a43' },
  asteroid: { lit: '#ffe3a9', paint: '#c68273', shade: '#8b566d', frame: '#49364e' },
}

function rect(ctx: CanvasRenderingContext2D, paint: string, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = paint
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(0, Math.round(w)), Math.max(0, Math.round(h)))
}

function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, paint = '#f2ead2') {
  ctx.font = '800 ' + Math.round(size) + 'px Nunito, system-ui, sans-serif'
  ctx.fillStyle = paint
  ctx.fillText(value, x, y)
}

function diamond(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, paint: string) {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.moveTo(x, y - size)
  ctx.lineTo(x + size, y)
  ctx.lineTo(x, y + size)
  ctx.lineTo(x - size, y)
  ctx.closePath()
  ctx.fill()
}

function drawCrate(ctx: CanvasRenderingContext2D, kind: NonNullable<StarPuzzle['board'][number][number]>,
  x: number, y: number, side: number, lit = false) {
  const tint = color[kind]
  const unit = Math.max(1, Math.round(side / 14))
  if (kind === 'asteroid') {
    ctx.fillStyle = tint.frame
    ctx.beginPath()
    ctx.moveTo(x + 3 * unit, y + 3 * unit)
    ctx.lineTo(x + side - 5 * unit, y + 2 * unit)
    ctx.lineTo(x + side - 1 * unit, y + 6 * unit)
    ctx.lineTo(x + side - 3 * unit, y + side - 3 * unit)
    ctx.lineTo(x + 6 * unit, y + side - 1 * unit)
    ctx.lineTo(x + 2 * unit, y + side - 5 * unit)
    ctx.closePath()
    ctx.fill()
    rect(ctx, tint.shade, x + 4 * unit, y + 4 * unit, side - 7 * unit, side - 8 * unit)
    rect(ctx, tint.paint, x + 5 * unit, y + 4 * unit, side - 10 * unit, 3 * unit)
    rect(ctx, tint.lit, x + 6 * unit, y + 5 * unit, unit, 3 * unit)
    rect(ctx, tint.lit, x + 9 * unit, y + 8 * unit, unit * 2, unit)
    rect(ctx, '#daa7a0', x + 3 * unit, y + 6 * unit, unit, Math.max(2, side - 11 * unit))
    rect(ctx, '#c8848e', x + 6 * unit, y + side - 5 * unit, Math.max(2, side - 10 * unit), unit)
    return
  }
  rect(ctx, tint.frame, x + 1, y + 1, side - 2, side - 2)
  rect(ctx, tint.shade, x + unit, y + unit, side - 2 * unit, side - 2 * unit)
  rect(ctx, tint.paint, x + 2 * unit, y + 2 * unit, side - 5 * unit, side - 5 * unit)
  rect(ctx, tint.lit, x + 2 * unit, y + 2 * unit, side - 5 * unit, unit)
  rect(ctx, tint.lit, x + 2 * unit, y + 3 * unit, unit, side - 7 * unit)
  rect(ctx, tint.shade, x + 4 * unit, y + side - 5 * unit, side - 7 * unit, unit)
  rect(ctx, lit ? '#fff4ca' : tint.lit, x + side - 5 * unit, y + 4 * unit, 2 * unit, unit)
  rect(ctx, tint.frame, x + 4 * unit, y + side - 4 * unit, unit * 2, unit)
  if (side > 26) {
    rect(ctx, tint.frame, x + side - 4 * unit, y + side - 5 * unit, unit * 2, unit)
    rect(ctx, tint.shade, x + 4 * unit, y + 6 * unit, side - 8 * unit, unit)
  }
}

function vesselPanel(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, metal: string) {
  rect(ctx, '#0d132ae7', x + 3, y + 4, width, height)
  rect(ctx, '#1f2d48', x, y, width, height)
  rect(ctx, metal, x + 1, y + 1, width - 2, 3)
  rect(ctx, '#44536e', x + 3, y + 5, width - 6, height - 8)
  rect(ctx, '#121d35', x + 6, y + 8, width - 12, height - 13)
  rect(ctx, '#66708c', x + 8, y + height - 8, 4, 2)
  rect(ctx, '#66708c', x + width - 12, y + height - 8, 4, 2)
}

function drawBay(ctx: CanvasRenderingContext2D, state: StarPuzzle, bay: Bay, now: number, flash: Flash | null) {
  const { x, y, cell, width, height } = bay
  const rail = state.level ? '#b0a0da' : '#92cdc9'
  vesselPanel(ctx, x - 11, y - 12, width + 22, height + 27, rail)
  rect(ctx, '#17243d', x, y, width, height)
  const railMarks = state.level ? '#8d78af' : '#609e9c'
  for (let i = 0; i < state.rows; i++) {
    for (let j = 0; j < state.columns; j++) {
      rect(ctx, (i + j) % 2 ? '#19263f' : '#1b2943', x + j * cell, y + i * cell, cell - 1, cell - 1)
      rect(ctx, '#33425c', x + j * cell + 4, y + i * cell + 4, 2, 2)
      const crate = state.board[i][j]
      if (crate) drawCrate(ctx, crate, x + j * cell, y + i * cell, cell)
    }
    rect(ctx, i % 3 === 0 ? rail : railMarks, x - 9, y + i * cell + cell / 2, 4, i % 3 === 0 ? 3 : 1)
    rect(ctx, i % 3 === 0 ? rail : railMarks, x + width + 5, y + i * cell + cell / 2, 4, i % 3 === 0 ? 3 : 1)
  }
  if (!state.complete) {
    const ghost = landingModule(state)
    for (const [px, py] of modulePoints(ghost.kind, ghost.turn)) {
      const gx = x + (px + ghost.x) * cell
      const gy = y + (py + ghost.y) * cell
      rect(ctx, color[ghost.kind].paint + '40', gx + 4, gy + 4, cell - 9, cell - 9)
      rect(ctx, color[ghost.kind].lit + 'a0', gx + 4, gy + 4, cell - 9, 2)
      rect(ctx, color[ghost.kind].lit + 'a0', gx + 4, gy + cell - 6, cell - 9, 2)
      rect(ctx, color[ghost.kind].lit + 'a0', gx + 4, gy + 4, 2, cell - 9)
      rect(ctx, color[ghost.kind].lit + 'a0', gx + cell - 6, gy + 4, 2, cell - 9)
    }
    for (const [px, py] of modulePoints(state.module.kind, state.module.turn)) {
      drawCrate(ctx, state.module.kind, x + (px + state.module.x) * cell, y + (py + state.module.y) * cell, cell, true)
    }
  }
  if (flash && now < flash.end) {
    const phase = (now - flash.started) / (flash.end - flash.started)
    for (const row of flash.rows) {
      const yy = y + row * cell
      ctx.globalAlpha = Math.max(0, 1 - phase)
      rect(ctx, '#e7ffc4', x + 1, yy + cell * phase / 2, width - 2, cell - cell * phase)
      rect(ctx, '#ffdfa3', x, yy + cell / 2, width, 4)
      for (let part = 0; part < 15; part++) {
        diamond(ctx, x + 10 + ((part + 1) * 83) % (width - 18), yy + cell / 2 + ((part * 31) % 62 - 31) * phase, 2, '#fff3b9')
      }
    }
    ctx.globalAlpha = 1
  }
}

function drawDropTrail(ctx: CanvasRenderingContext2D, bay: Bay, trail: Trail, age: number) {
  const { x, y, cell } = bay
  const { module, landedAt } = trail
  const tint = color[module.kind].lit
  for (const [px, py] of modulePoints(module.kind, module.turn)) {
    const start = module.y + py
    const finish = landedAt + py
    const movingTip = Math.max(start, finish - 5 * (1 - age / 150))
    const lane = x + (module.x + px) * cell + cell / 2
    ctx.globalAlpha = .42 * (1 - age / 150)
    rect(ctx, tint, lane - 2, y + movingTip * cell, 4, (finish - movingTip + .5) * cell)
    rect(ctx, tint, lane - cell / 3, y + finish * cell + cell - 3, cell / 1.5, 2)
  }
  ctx.globalAlpha = 1
}

function drawAgent(ctx: CanvasRenderingContext2D, image: HTMLImageElement, x: number, feet: number, size: number) {
  if (!image.complete || !image.naturalWidth) return
  const w = size * image.naturalWidth / image.naturalHeight
  ctx.drawImage(image, Math.round(x), Math.round(feet - size), Math.round(w), Math.round(size))
}

function drawProgress(ctx: CanvasRenderingContext2D, state: StarPuzzle, x: number, y: number, gap: number) {
  for (const [index, target] of rescueThresholds(state.level).entries()) {
    diamond(ctx, x + index * gap, y, 9, '#536181')
    diamond(ctx, x + index * gap, y, 6, target <= state.lines ? '#ffe9a4' : '#293850')
    if (target <= state.lines) diamond(ctx, x + index * gap, y, 3, '#fff3cd')
  }
}

function drawInstruments(ctx: CanvasRenderingContext2D, state: StarPuzzle, bay: Bay, agent: HTMLImageElement, width: number) {
  const { x, y, wide, height } = bay
  const accent = state.level ? '#c7acee' : '#a7dedb'
  const next = nextModuleKind(state.level, state.dispatch + 1)
  const rowGoal = rescueThresholds(state.level)[2]
  const score = state.lines + ' / ' + rowGoal
  if (wide) {
    const left = x - 205
    text(ctx, 'Star Stack', left, y + 30, 35)
    text(ctx, 'Rows cleared', left, y + 72, 16, accent)
    text(ctx, score, left, y + 119, 34)
    drawProgress(ctx, state, left + 10, y + 151, 28)
    text(ctx, state.level ? 'Asteroid drifts' : 'Fill rows to recover cards', left, y + 188, 13, '#d7d7ea')
    if (state.level) text(ctx, 'every other drop', left, y + 207, 13, '#d7d7ea')

    // CAgent waits by the controls for visitors standing in front of the cargo bay.
    drawAgent(ctx, agent, left - 9, y + height - 57, Math.min(170, height * .32))
    vesselPanel(ctx, left - 8, y + height - 51, 170, 49, accent)
    text(ctx, '← →  Move   ↑  Turn', left + 4, y + height - 28, 12, '#d4deed')
    text(ctx, 'Space  Drop', left + 4, y + height - 12, 12, '#d4deed')

    const right = x + bay.width + 28
    vesselPanel(ctx, right, y - 10, 116, 114, accent)
    text(ctx, 'Next module', right + 13, y + 18, 13, accent)
    for (const [mx, my] of modulePoints(next, 0)) drawCrate(ctx, next, right + 47 + mx * 19, y + 54 + my * 19, 19)
  } else {
    const left = Math.max(12, Math.min(32, x - 8))
    drawAgent(ctx, agent, left, 60, 47)
    text(ctx, 'Star Stack', left + 44, 43, Math.min(26, (width - 173) / 8), '#ffedc5')
    text(ctx, 'Rows ' + score, x, y - 32, 15, '#ffedc5')
    drawProgress(ctx, state, x + 10, y - 16, 22)
    const right = x + bay.width
    text(ctx, 'Next', right - 78, y - 25, 14, accent)
    for (const [mx, my] of modulePoints(next, 0)) drawCrate(ctx, next, right - 18 + mx * 11, y - 24 + my * 11, 11)
  }
}

const controlStyle = {
  display: 'grid', placeItems: 'center', width: 50, height: 46,
  border: '1px solid #aeccda', borderBottomWidth: 3, borderRadius: 7,
  color: '#fff2d5', background: '#213550ee', touchAction: 'manipulation',
} as const

export default function StarRescue({ level, paused, onCollect, onComplete }: ArcadeGameProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const game = useRef(createStarPuzzle(level))
  const sink = useRef({ paused, onCollect, onComplete })
  const bay = useRef<Bay | null>(null)
  const grouped = useRef<Flash | null>(null)
  const trail = useRef<Trail | null>(null)
  const notice = useRef<{ text: string; until: number } | null>(null)
  const gesture = useRef<Gesture | null>(null)
  const live = useRef(false)
  const falling = useRef(0)
  const [touch, setTouch] = useState(false)

  useEffect(() => {
    sink.current = { paused, onCollect, onComplete }
    if (!paused) canvas.current?.focus({ preventScroll: true })
  }, [paused, onCollect, onComplete])

  useEffect(() => {
    const hands = matchMedia('(pointer: coarse)')
    const sync = () => setTouch(hands.matches)
    hands.addEventListener('change', sync)
    sync()
    return () => hands.removeEventListener('change', sync)
  }, [])

  const apply = useCallback((action: StarAction, now: number) => {
    if (sink.current.paused || grouped.current || game.current.complete) return
    if (action === 'drop') {
      const { module } = game.current
      trail.current = { module, landedAt: landingModule(game.current).y, started: now }
    }
    const move: StarMove = moveStarPuzzle(game.current, action)
    game.current = move.state
    live.current = true
    if (move.landed || action === 'lower') falling.current = 0
    if (move.vented) notice.current = { text: 'Bay cleared. Your cards are safe.', until: now + 1700 }
    else if (move.asteroidShifted) notice.current = { text: 'Asteroid moved', until: now + 1050 }
    if (move.clearedRows.length) {
      grouped.current = { rows: move.clearedRows, started: now, end: now + 275, slots: move.slots, complete: move.state.complete }
    }
  }, [])

  useEffect(() => {
    const field = canvas.current
    const ctx = field?.getContext('2d')
    if (!field || !ctx) return
    const agent = new Image()
    agent.src = art + '/star-cagent.webp'
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches

    let width = 0
    let height = 0
    function measure() {
      if (!field) return
      const size = field.getBoundingClientRect()
      if (size.width < 2 || size.height < 2) return
      width = size.width
      height = size.height
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      field.width = Math.round(width * dpr)
      field.height = Math.round(height * dpr)
      const { rows, columns } = game.current
      const wide = width >= 775 && width >= height * 1.16
      const spare = touch ? 173 : wide ? 84 : 123
      const cell = Math.max(9, Math.floor(Math.min(49, (height - spare) / rows, (width - (wide ? 90 : 38)) / columns)))
      const gridWidth = cell * columns
      const gridHeight = cell * rows
      bay.current = {
        x: Math.round((width - gridWidth) / 2),
        y: Math.max(wide ? 52 : 98, Math.round((height - gridHeight + (wide ? 18 : touch ? 20 : 60)) / 2)),
        width: gridWidth, height: gridHeight, cell, wide, dpr,
      }
    }
    const observer = new ResizeObserver(measure)
    observer.observe(field)
    measure()

    let previous = 0
    let animation = 0
    const draw = (now: number) => {
      const elapsed = previous > 0 ? Math.min(45, now - previous) : 0
      previous = now
      if (!sink.current.paused && !document.hidden) {
        if (grouped.current && now >= grouped.current.end) {
          const finished = grouped.current
          grouped.current = null
          for (const slot of finished.slots) sink.current.onCollect(slot)
          if (finished.complete) sink.current.onComplete()
        } else if (live.current && !grouped.current && !game.current.complete) {
          falling.current += elapsed
          if (falling.current >= gravityDelay(game.current)) {
            falling.current = 0
            apply('gravity', now)
          }
        }
      }
      const frame = bay.current
      if (frame) {
        ctx.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0)
        ctx.imageSmoothingEnabled = false
        ctx.clearRect(0, 0, width, height)
        drawBay(ctx, game.current, frame, now, reduce ? null : grouped.current)
        if (!reduce && trail.current && now - trail.current.started < 150) {
          drawDropTrail(ctx, frame, trail.current, now - trail.current.started)
        }
        drawInstruments(ctx, game.current, frame, agent, width)
        if (notice.current && now < notice.current.until) {
          const hint = notice.current.text
          ctx.font = '800 14px Nunito, system-ui, sans-serif'
          const span = ctx.measureText(hint).width + 26
          const markerY = Math.min(frame.y + frame.height + 19, height - (touch ? 67 : 40))
          vesselPanel(ctx, frame.x + (frame.width - span) / 2, markerY, span, 35, '#b3ccd9')
          text(ctx, hint, frame.x + (frame.width - span) / 2 + 13, markerY + 23, 14)
        }
      }
      animation = requestAnimationFrame(draw)
    }
    animation = requestAnimationFrame(draw)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(animation)
    }
  }, [apply, touch])

  function press(action: StarAction) {
    canvas.current?.focus({ preventScroll: true })
    apply(action, performance.now())
  }

  function down(event: PointerEvent<HTMLCanvasElement>) {
    if (paused || !event.isPrimary || event.button !== 0) return
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = { pointer: event.pointerId, startX: event.clientX, startY: event.clientY, lastX: event.clientX, moved: false }
  }

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const track = gesture.current
    if (track?.pointer !== event.pointerId) return
    const threshold = Math.max(19, (bay.current?.cell ?? 30) * .73)
    const delta = event.clientX - track.lastX
    if (Math.abs(delta) < threshold || Math.abs(event.clientY - track.startY) > Math.abs(event.clientX - track.startX) + 14) return
    const steps = Math.min(5, Math.floor(Math.abs(delta) / threshold))
    for (let i = 0; i < steps; i++) press(delta > 0 ? 'right' : 'left')
    track.lastX += Math.sign(delta) * steps * threshold
    track.moved = true
  }

  function up(event: PointerEvent<HTMLCanvasElement>) {
    const track = gesture.current
    if (track?.pointer !== event.pointerId) return
    gesture.current = null
    const dx = Math.abs(event.clientX - track.startX)
    const dy = event.clientY - track.startY
    if (dy >= 28 && dy > dx) press('drop')
    else if (!track.moved && dx <= 18 && Math.abs(dy) <= 22) press('turn')
  }

  const tint = level ? 'rgba(61,22,79,.5)' : 'rgba(17,32,71,.28)'
  return <div style={{
    position: 'absolute', inset: 0, background: 'linear-gradient(180deg, transparent 29%, #15243ed7 100%), linear-gradient(' + tint + ', ' + tint + '), url(' + art + '/star-rescue.webp) center / cover no-repeat #14223d',
  }}>
    <canvas ref={canvas} aria-label="Star Stack falling blocks game" aria-description="Fill complete rows to recover cards." data-star-level={level + 1} tabIndex={0}
      style={{ width: '100%', height: '100%', outline: 'none', touchAction: 'none' }}
      onKeyDown={event => {
        const action = keys[event.code]
        if (!action) return
        event.preventDefault()
        if (!event.repeat || action === 'left' || action === 'right' || action === 'lower') apply(action, performance.now())
      }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onPointerCancel={() => { gesture.current = null }} />
    {touch && <div role="group" aria-label="Star Stack touch controls" style={{
      position: 'absolute', bottom: 'max(12px, env(safe-area-inset-bottom))', left: '50%',
      transform: 'translateX(-50%)', display: 'flex', gap: 8,
    }}>
      <button type="button" aria-label="Move crate left" title="Move left" style={controlStyle} onClick={() => press('left')}><ArrowLeft size={22} aria-hidden="true" /></button>
      <button type="button" aria-label="Move crate right" title="Move right" style={controlStyle} onClick={() => press('right')}><ArrowRight size={22} aria-hidden="true" /></button>
      <button type="button" aria-label="Turn crate" title="Turn" style={controlStyle} onClick={() => press('turn')}><RotateCw size={20} aria-hidden="true" /></button>
      <button type="button" aria-label="Drop crate" title="Drop" style={controlStyle} onClick={() => press('drop')}><ArrowDown size={22} aria-hidden="true" /></button>
    </div>}
  </div>
}
