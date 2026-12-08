'use client'

import { useEffect, useRef } from 'react'
import {
  advanceBubbleRound, aimGuide, bubblePosition, bubbleRadius, fireBubble, newBubbleRound,
  shellPosition, sweepAngle, trackPosition, world, type BubbleColor, type BubbleRound,
} from './bubble-engine'
import type { ArcadeGameProps } from './arcade-game-types'

const palette = {
  coral: { edge: '#8a3e54', shade: '#d66875', main: '#f6a1a3', shine: '#fff0cf' },
  mint: { edge: '#345757', shade: '#60a38c', main: '#9bdbad', shine: '#eaffca' },
  sky: { edge: '#3c587c', shade: '#618fbe', main: '#91c3ee', shine: '#effbff' },
  orchid: { edge: '#603d75', shade: '#9167af', main: '#cb9cde', shine: '#fff2f5' },
}
type View = { width: number; height: number; scale: number; left: number; top: number; dpr: number }
type Spark = { x: number; y: number; leftUntil: number; color: BubbleColor; pop: boolean }
const paintedOrbs = new Map<string, HTMLCanvasElement>()

function stepCircle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const q = Math.max(1, Math.round(size * .36))
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x - size + q), Math.round(y - size), (size - q) * 2, size * 2)
  ctx.fillRect(Math.round(x - size), Math.round(y - size + q), size * 2, (size - q) * 2)
}

function paintOrb(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: BubbleColor, marked: boolean) {
  const theme = palette[color]
  const glass = ctx.createRadialGradient(x - size * .35, y - size * .38, size * .08, x, y, size)
  glass.addColorStop(0, theme.shine)
  glass.addColorStop(.4, theme.main)
  glass.addColorStop(.78, theme.shade)
  glass.addColorStop(1, theme.edge)
  if (marked) {
    const halo = ctx.createRadialGradient(x, y, size - 3, x, y, size + 4)
    halo.addColorStop(0, '#ffe89e74')
    halo.addColorStop(1, '#ffe89e00')
    ctx.fillStyle = halo
    ctx.fillRect(x - size - 4, y - size - 4, (size + 4) * 2, (size + 4) * 2)
  }
  ctx.beginPath()
  ctx.arc(x, y + 1, size, 0, Math.PI * 2)
  ctx.fillStyle = '#29253aae'
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x, y, size - .5, 0, Math.PI * 2)
  ctx.fillStyle = glass
  ctx.fill()
  ctx.lineWidth = .9
  ctx.strokeStyle = theme.edge
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y, size - 2, Math.PI * .97, Math.PI * 1.72)
  ctx.lineWidth = .85
  ctx.strokeStyle = '#fffbebbd'
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(x, y, size - 2, Math.PI * .12, Math.PI * .66)
  ctx.strokeStyle = '#f2c5ffaa'
  ctx.stroke()
  ctx.fillStyle = theme.shine
  ctx.fillRect(Math.round(x - size * .46), Math.round(y - size * .58), Math.max(1, size * .32), 1.4)
  ctx.fillRect(Math.round(x - size * .59), Math.round(y - size * .40), 1.2, 1.7)
  ctx.fillRect(Math.round(x + size * .58), Math.round(y + size * .43), 1.1, 1.1)
  ctx.fillStyle = marked ? '#fff5bd' : theme.edge
  ctx.beginPath()
  if (marked) {
    for (let part = 0; part < 8; part++) {
      const angle = part * Math.PI / 4 - Math.PI / 2
      const span = part % 2 ? size * .16 : size * .59
      const px = Math.round(x + Math.cos(angle) * span)
      const py = Math.round(y + Math.sin(angle) * span)
      if (part === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.strokeStyle = '#644c56'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fill()
  } else if (color === 'coral') {
    ctx.fillRect(x - 3, y - 3, 6, 6)
  } else if (color === 'mint') {
    ctx.fillRect(x - 1, y - 4, 3, 8)
    ctx.fillRect(x - 4, y - 1, 8, 3)
  } else if (color === 'sky') {
    ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y + 3); ctx.lineTo(x - 4, y + 3); ctx.fill()
  } else {
    ctx.moveTo(x, y - 5); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 4, y); ctx.fill()
  }
}

function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: BubbleColor, marked = false) {
  const id = `${color}:${size}:${marked}`
  const half = size + 4
  let painted = paintedOrbs.get(id)
  if (!painted) {
    const sprite = document.createElement('canvas')
    sprite.width = half * 6
    sprite.height = half * 6
    const painter = sprite.getContext('2d')
    if (!painter) return
    painter.scale(3, 3)
    paintOrb(painter, half, half, size, color, marked)
    painted = sprite
    paintedOrbs.set(id, sprite)
  }
  ctx.drawImage(painted, x - half, y - half, half * 2, half * 2)
}

function paintBackground(ctx: CanvasRenderingContext2D, view: View, second: boolean, scene: HTMLImageElement, time: number) {
  const field = ctx.createLinearGradient(0, 0, 0, view.height)
  field.addColorStop(0, second ? '#282a51' : '#363958')
  field.addColorStop(.6, second ? '#393363' : '#4d4a70')
  field.addColorStop(1, second ? '#553c71' : '#725575')
  ctx.fillStyle = field
  ctx.fillRect(0, 0, view.width, view.height)
  if (scene.complete && scene.naturalWidth) {
    const cover = Math.max(view.width / scene.naturalWidth, view.height / scene.naturalHeight)
    const w = scene.naturalWidth * cover
    const h = scene.naturalHeight * cover
    ctx.drawImage(scene, (view.width - w) / 2, (view.height - h) / 2, w, h)
    ctx.fillStyle = second ? '#30204738' : '#211b3518'
    ctx.fillRect(0, 0, view.width, view.height)
  }

  for (let index = 0; index < 31; index++) {
    const x = Math.floor((index * 274.9 + 38) % view.width + Math.sin(time / 2900 + index) * 7)
    const y = Math.floor((index * 117.6 + 89 + view.height - (time / (490 + index * 3) % view.height)) % view.height)
    ctx.globalAlpha = .08 + ((Math.sin(time / 950 + index) + 1) / 2) * .17
    const size = 1 + index % 3
    stepCircle(ctx, x, y, size, second ? '#eed5fc' : '#ffeac3')
    ctx.globalAlpha = 1
  }
}

function paintRails(ctx: CanvasRenderingContext2D, round: BubbleRound) {
  const metal = ctx.createLinearGradient(0, 28, 0, 307)
  metal.addColorStop(0, '#e8be99')
  metal.addColorStop(.6, '#ab87b6')
  metal.addColorStop(1, '#70507c')
  for (const side of [world.left - 5, world.right + 2]) {
    ctx.fillStyle = '#241a365c'
    ctx.fillRect(side - 1, 27, 5, 283)
    ctx.fillStyle = metal
    ctx.fillRect(side, 25, 2.5, 279)
    ctx.fillStyle = '#ffe0d3'
    for (let y = 31; y < 291; y += 39) ctx.fillRect(side - .5, y, 3.5, 2)
    ctx.fillStyle = '#e6c092'
    ctx.fillRect(side - 1.5, 26, 5, 4)
    ctx.fillRect(side - 1.5, 300, 5, 4)
  }
  for (let lane = 0; lane < round.trains.length; lane++) {
    const start = trackPosition(round.level, lane, world.left)
    ctx.beginPath()
    ctx.moveTo(start.x, start.y)
    for (let x = world.left + 4; x <= world.right; x += 4) {
      const point = trackPosition(round.level, lane, x)
      ctx.lineTo(point.x, point.y)
    }
    ctx.lineWidth = 5
    ctx.strokeStyle = '#1f183e9c'
    ctx.stroke()
    ctx.lineWidth = 2
    ctx.strokeStyle = '#d6b7ec62'
    ctx.stroke()
    for (const x of [world.left - 1, world.right + 1]) {
      const { y } = trackPosition(round.level, lane, x)
      stepCircle(ctx, x, y, 4, '#d3a2ba')
      ctx.fillStyle = '#fff0bf'
      ctx.fillRect(x - 1, Math.round(y) - 1, 2, 2)
    }
  }
}

function paintShell(ctx: CanvasRenderingContext2D, clock: number) {
  const { x, y } = shellPosition(clock)
  const glaze = ctx.createLinearGradient(x, y - 12, x, y + 12)
  glaze.addColorStop(0, '#fff1be')
  glaze.addColorStop(.45, '#ecc693')
  glaze.addColorStop(.77, '#ac729e')
  glaze.addColorStop(1, '#663d78')
  ctx.beginPath()
  ctx.moveTo(x - 20, y + 3)
  ctx.lineTo(x - 17, y - 5)
  ctx.bezierCurveTo(x - 10, y - 17, x + 10, y - 17, x + 17, y - 5)
  ctx.lineTo(x + 20, y + 3)
  ctx.quadraticCurveTo(x, y + 18, x - 20, y + 3)
  ctx.closePath()
  ctx.fillStyle = glaze
  ctx.fill()
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#4e376b'
  ctx.stroke()
  ctx.strokeStyle = '#976694ab'
  ctx.lineWidth = .9
  for (const offset of [-12, -6, 0, 6, 12]) {
    ctx.beginPath()
    ctx.moveTo(x, y + 8)
    ctx.lineTo(x + offset, y - 7 + Math.abs(offset) / 4)
    ctx.stroke()
  }
  stepCircle(ctx, x, y + 5, 3, '#fff1bc')
}

export default function BubblePop({ level, paused, onCollect, onComplete, onEffect }: ArcadeGameProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const round = useRef(newBubbleRound(level))
  const props = useRef({ paused, onCollect, onComplete, onEffect })
  const view = useRef<View | null>(null)
  const sparks = useRef<Spark[]>([])

  useEffect(() => {
    props.current = { paused, onCollect, onComplete, onEffect }
  }, [paused, onCollect, onComplete, onEffect])

  useEffect(() => {
    if (!paused) canvas.current?.focus({ preventScroll: true })
  }, [paused])

  useEffect(() => {
    const board = canvas.current
    const ctx = board?.getContext('2d')
    if (!board || !ctx) return
    const hero = new Image()
    hero.src = '/idea-playground/guide-bubble-pop.webp'
    const scene = new Image()
    scene.src = level === 1
      ? '/idea-playground/game-scenes/bubble-grotto.webp'
      : '/idea-playground/game-scenes/bubble-pop.webp'
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

    const resize = () => {
      const rect = board.getBoundingClientRect()
      if (rect.width <= 1 || rect.height <= 1) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const scale = Math.min(rect.width / world.width, rect.height / world.height)
      board.width = Math.round(rect.width * dpr)
      board.height = Math.round(rect.height * dpr)
      view.current = {
        width: rect.width, height: rect.height, scale, dpr,
        left: (rect.width - world.width * scale) / 2,
        top: (rect.height - world.height * scale) / 2,
      }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(board)
    resize()

    let previously = 0
    let animation = 0
    const tick = (now: number) => {
      const dt = previously ? Math.min(.055, (now - previously) / 1000) : 0
      previously = now
      if (!props.current.paused && !document.hidden) {
        const slices = round.current.shot ? Math.max(1, Math.ceil(dt * 150)) : 1
        for (let piece = 0; piece < slices; piece++) {
          const result = advanceBubbleRound(round.current, dt / slices)
          round.current = result.round
          if (result.impact && result.impact.kind !== 'escape') {
            const pop = result.impact.kind === 'pop'
            sparks.current.push({ ...result.impact, leftUntil: now + 300, pop })
            if (!result.cards.length) props.current.onEffect?.(pop ? 'pop' : 'tap')
          }
          for (const card of result.cards) props.current.onCollect(card)
          if (result.round.won) {
            if (result.cards.length) props.current.onComplete()
            break
          }
          if (result.cards.length) break
        }
      }

      const frame = view.current
      const current = round.current
      if (frame) {
        ctx.setTransform(frame.dpr, 0, 0, frame.dpr, 0, 0)
        ctx.imageSmoothingEnabled = false
        paintBackground(ctx, frame, level === 1, scene, reducedMotion || props.current.paused ? 0 : now)
        ctx.translate(frame.left, frame.top)
        ctx.scale(frame.scale, frame.scale)
        paintRails(ctx, current)

        const angle = sweepAngle(current.clock)
        if (!current.shot && !current.won) {
          const guide = aimGuide(current)
          ctx.fillStyle = '#fff3d7d5'
          for (const p of guide) ctx.fillRect(Math.round(p.x - 1), Math.round(p.y - 1), 2, 2)
        }
        current.trains.forEach((row, lane) => row.forEach((item, index) => {
          const pos = bubblePosition(level, current.clock, lane, row.length, index)
          drawBubble(ctx, pos.x, pos.y, bubbleRadius, item.color, item.card !== undefined)
        }))
        if (level === 1) paintShell(ctx, current.clock)
        if (current.shot) {
          const flying = current.shot
          if (!reducedMotion) {
            for (let step = 4; step >= 1; step--) {
              ctx.globalAlpha = (5 - step) * .068
              stepCircle(ctx, flying.x - flying.vx * step * .012, flying.y - flying.vy * step * .012, 5 - step, palette[flying.color].shine)
            }
            ctx.globalAlpha = 1
          }
          drawBubble(ctx, flying.x, flying.y, bubbleRadius, flying.color)
        }
        sparks.current = sparks.current.filter(spark => spark.leftUntil > now)
        for (const spark of sparks.current) {
          const life = (spark.leftUntil - now) / 300
          ctx.globalAlpha = life * .7
          ctx.beginPath()
          ctx.arc(spark.x, spark.y, 5 + (1 - life) * (spark.pop ? 29 : 9), 0, Math.PI * 2)
          ctx.strokeStyle = palette[spark.color].shine
          ctx.lineWidth = .9
          ctx.stroke()
          ctx.globalAlpha = life
          ctx.fillStyle = palette[spark.color].shine
          for (let lane = 0; spark.pop && lane < 11; lane++) {
            const phase = lane * Math.PI * 2 / 11
            const delta = 11 + (1 - life) * 25
            ctx.fillRect(spark.x + Math.cos(phase) * delta, spark.y + Math.sin(phase) * delta, 3, 3)
          }
          ctx.globalAlpha = 1
        }

        const platform = ctx.createLinearGradient(0, 361, 0, 376)
        platform.addColorStop(0, '#e9c8a7')
        platform.addColorStop(.2, '#bd858f')
        platform.addColorStop(1, '#654674')
        ctx.fillStyle = '#291f3dbd'
        ctx.fillRect(94, 363, 131, 13)
        ctx.fillStyle = platform
        ctx.fillRect(96, 362, 126, 10)
        ctx.fillStyle = '#fff0c8ac'
        for (let x = 101; x <= 218; x += 16) ctx.fillRect(x, 363, 8, 1)
        const lean = reducedMotion || !current.shot ? 0 : Math.min(4, (world.launcherY - current.shot.y) / 15)
        if (hero.complete && hero.naturalWidth) ctx.drawImage(hero, 72 + lean, 301, 77, 77)
        ctx.save()
        ctx.translate(world.launcherX, world.launcherY)
        ctx.rotate(angle)
        ctx.fillStyle = '#583e72'
        ctx.fillRect(-4, -23, 8, 20)
        ctx.fillStyle = '#fce4ae'
        ctx.fillRect(-3, -23, 6, 2.5)
        ctx.fillRect(-3, -20, 1.4, 10)
        ctx.restore()
        if (!current.shot) drawBubble(ctx, world.launcherX, world.launcherY, bubbleRadius, current.color)
        ctx.fillStyle = '#3d304de0'
        ctx.fillRect(180, 342, 26, 20)
        ctx.strokeStyle = '#dab3b6bb'
        ctx.lineWidth = .6
        ctx.strokeRect(180, 342, 26, 20)
        drawBubble(ctx, 193, 355, 9, current.nextColor)
        for (let slot = 0; slot < 3; slot++) {
          ctx.fillStyle = current.found.has(slot as 0 | 1 | 2) ? '#f8db89' : '#5f476f'
          ctx.fillRect(150 + slot * 10, 371, 6, 6)
        }
      }

      animation = requestAnimationFrame(tick)
    }

    const keydown = (event: KeyboardEvent) => {
      if (props.current.paused || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return
      const target = event.target
      if (target instanceof HTMLElement && target.closest('button,input,textarea,select,[contenteditable="true"]')) return
      const key = event.key.toLowerCase()
      if (key !== ' ' && key !== 'f') return
      event.preventDefault()
      if (!event.repeat) shoot()
    }
    window.addEventListener('keydown', keydown)
    animation = requestAnimationFrame(tick)
    return () => {
      observer.disconnect()
      window.removeEventListener('keydown', keydown)
      cancelAnimationFrame(animation)
    }
  }, [level])

  function shoot() {
    if (props.current.paused) return
    const fired = fireBubble(round.current)
    if (fired === round.current) return
    round.current = fired
    props.current.onEffect?.('launch')
  }

  return <canvas ref={canvas} tabIndex={0} aria-label="Bubble Pop game"
    style={{ width: '100%', height: '100%', touchAction: 'none', display: 'block' }}
    onPointerUp={event => {
      if (!event.isPrimary || event.button !== 0 || props.current.paused) return
      event.currentTarget.focus({ preventScroll: true })
      shoot()
    }} />
}
