'use client'

import { useEffect, useRef } from 'react'
import type { ArcadeGameProps } from './arcade-game-types'
import {
  newRiver, riverBearPosition, riverCardAboveWater, riverCardX, riverColumns, riverLayouts, riverLilyPhase,
  riverPlatformX, riverRows, riverStep, riverWhirlpoolX, stepRiver, whirlpoolRadius,
  type RiverDirection, type RiverLayout, type RiverState,
} from './river-crossing-engine'

const keys: Record<string, RiverDirection> = {
  arrowup: 'up', w: 'up', arrowright: 'right', d: 'right',
  arrowdown: 'down', s: 'down', arrowleft: 'left', a: 'left',
}
const palettes = [
  {
    sky: '#365b5a', far: '#53786e', bank: '#568361', grass: '#719965', grassLight: '#9ab978',
    bankEdge: '#386256', sand: '#c6a979', sandLight: '#e0c58b', water: '#347f8d',
    waterDark: '#286674', waterLine: '#62acaa', reeds: '#739954', leaf: '#a4bd71',
    plank: '#92603f', plankLight: '#d1a05c', plankDark: '#594739', stone: '#708779', stoneLight: '#9ab09a',
    bankTrack: '#9e9c66', floor: '#677955',
  },
  {
    sky: '#263c57', far: '#405b73', bank: '#405b63', grass: '#527474', grassLight: '#739697',
    bankEdge: '#304858', sand: '#a28c82', sandLight: '#c2a89b', water: '#315879',
    waterDark: '#254265', waterLine: '#729fc0', reeds: '#628292', leaf: '#a0b8ad',
    plank: '#805944', plankLight: '#b7875c', plankDark: '#493f47', stone: '#647e8c', stoneLight: '#a1b3b4',
    bankTrack: '#777d77', floor: '#516068',
  },
] as const
type Palette = (typeof palettes)[number]

type Board = { width: number; height: number; left: number; top: number; cell: number; line: number }
type Context = CanvasRenderingContext2D
type RiverArt = { water?: HTMLImageElement; agent?: HTMLImageElement }
const terrainFlecks = [
  [0, 4], [5, 8], [11, 3], [14, 10], [19, 2], [22, 14], [27, 7], [31, 4], [36, 12], [41, 0],
] as const
const woodGrain = [
  [0, 0, 10], [7, 2, 5], [14, 1, 16], [25, 3, 11], [4, 5, 13], [17, 4, 7], [29, 6, 12],
] as const
const bear = [
  '....XXXXXXX....',
  '..XCCWWWWCCX...',
  '.XCWWWWWWWWCX..',
  '.XWWCCCCCCCWX..',
  'XWWCHHHHHHCWWX.',
  'XWCHGXHGXHCWWX.',
  'XWCHHHNHHHCWWX.',
  '.XWCHGGGHCWWX..',
  '..XXCCCCCCXX...',
  '.XHBLLLLLBBHX..',
  '.XHBBLJLLBBHX..',
  '..XBBBBBBBBX...',
  '...XHCCHHX.....',
  '..XCHX.XHCX....',
  '..XXXX.XXXX....',
]
const bearColors: Record<string, string> = {
  X: '#302b33', C: '#dca45e', W: '#fff0ce', H: '#f2c887',
  N: '#4f3030', G: '#fff6df', B: '#274669', L: '#54769a', J: '#a4c78b',
}

function rect(c: Context, color: string, x: number, y: number, width: number, height: number) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(width)), Math.max(1, Math.round(height)))
}

function makeBoard(canvas: HTMLCanvasElement): Board {
  const { width, height } = canvas.getBoundingClientRect()
  const scale = Math.max(.25, Math.min(width / 400, height / 296))
  canvas.width = Math.max(1, Math.round(width / scale))
  canvas.height = Math.max(1, Math.round(height / scale))
  const rim = Math.max(9, Math.round(canvas.width * .064))
  const top = Math.max(28, Math.round(canvas.height * .113))
  return {
    width: canvas.width, height: canvas.height, left: rim, top,
    cell: (canvas.width - 2 * rim) / riverColumns,
    line: (canvas.height - top - Math.max(8, canvas.height * .035)) / riverRows,
  }
}

function pixelStar(c: Context, x: number, y: number, size: number, color: string) {
  rect(c, color, x - size, y - size * 3, size * 2, size * 6)
  rect(c, color, x - size * 3, y - size, size * 6, size * 2)
  rect(c, color, x - size * 2, y - size * 2, size * 4, size * 4)
}

function paintRushes(c: Context, x: number, y: number, scale: number, colors: Palette) {
  rect(c, colors.bankEdge, x - 5 * scale, y - scale, 14 * scale, 3 * scale)
  rect(c, colors.reeds, x - 3 * scale, y - 7 * scale, 2 * scale, 7 * scale)
  rect(c, colors.reeds, x + 2 * scale, y - 9 * scale, 2 * scale, 10 * scale)
  rect(c, colors.leaf, x + 6 * scale, y - 6 * scale, scale, 6 * scale)
  rect(c, colors.leaf, x - 5 * scale, y - 5 * scale, 4 * scale, scale)
  rect(c, colors.leaf, x + 3 * scale, y - 4 * scale, 5 * scale, scale)
  rect(c, colors.plank, x + scale, y - 12 * scale, 4 * scale, 5 * scale)
  rect(c, colors.plankLight, x + 2 * scale, y - 12 * scale, 2 * scale, 3 * scale)
  rect(c, colors.plank, x - 4 * scale, y - 9 * scale, 3 * scale, 4 * scale)
}

function paintBanks(c: Context, board: Board, layout: RiverLayout, colors: Palette, y: number, row: number) {
  const h = board.line
  const bankColor = row === 0 || row === riverRows - 1 ? colors.bank : colors.bankTrack
  rect(c, colors.bankEdge, 0, y, board.width, h + 1)
  rect(c, bankColor, 0, y + 2, board.width, h - 5)
  rect(c, colors.grass, 0, y + 2, board.width, 3)
  rect(c, colors.sand, 0, y + h - 5, board.width, 3)
  const docking = layout.checkpoints.includes(row)
  for (let x = -8, tile = 0; x < board.width; x += 43, tile++) {
    const ridge = (tile * 13 + row * 7) % 5
    rect(c, colors.grass, x + 4, y + 5, 10 + ridge * 2, Math.min(3, h * .12))
    rect(c, colors.grassLight, x + 6, y + 4, 5 + ridge, 1)
    rect(c, colors.sandLight, x + 5 + ridge, y + h - 4, 12 + ridge, 1)
    rect(c, colors.bankEdge, x + 32 - ridge, y + h - 2, 8 + ridge, 1)
    if (docking) {
      rect(c, colors.sand, x + 4, y + h * .49, 22 + ridge, 3)
      rect(c, colors.bankEdge, x + 5, y + h * .49 + 3, 17 + ridge, 1)
    }
    for (const [dx, dy] of terrainFlecks) {
      const tx = x + (tile % 2 ? 41 - dx : dx)
      const ty = y + 5 + ((dy + ridge) % 16) / 16 * Math.max(1, h - 13)
      rect(c, dy % 3 ? colors.grassLight : colors.bankEdge, tx, ty, dy % 2 ? 2 : 1, 1)
    }
    if ((tile + row) % 3 === 0 && h >= 15) {
      const xx = x + 31 + ridge
      const yy = y + h * .72
      rect(c, colors.bankEdge, xx - 2, yy, 7, 2)
      rect(c, colors.reeds, xx - 1, yy - 3, 5, 4)
      rect(c, colors.leaf, xx + 1, yy - 5, 2, 5)
      rect(c, colors.sandLight, xx, yy - 5, 4, 2)
    }
  }
  for (const x of [board.left * .53, board.width - board.left * .57]) {
    paintRushes(c, x, y + h * .74, Math.max(1, Math.min(1.5, h / 20)), colors)
  }
}

function paintWater(c: Context, board: Board, y: number, row: number, tick: number, colors: Palette, textured: boolean, level: 0 | 1) {
  const h = board.line
  if (!textured) rect(c, colors.water, 0, y, board.width, h + 1)
  const tide = c.createLinearGradient(0, y, 0, y + h)
  tide.addColorStop(0, level === 0 ? '#153e4969' : '#181639a1')
  tide.addColorStop(.52, level === 0 ? '#327e7f13' : '#22265766')
  tide.addColorStop(1, level === 0 ? '#20474b22' : '#0e233958')
  c.fillStyle = tide
  c.fillRect(0, Math.round(y), board.width, Math.ceil(h))
  rect(c, '#92d9c34d', 0, y + 1, board.width, 1)
  const flow = Math.floor(tick / (level ? 4 : 7)) * (row % 2 ? -1 : 1)
  for (let i = 0; i < board.width / 19 + 1; i++) {
    const width = 3 + (i * 53 + row * 7) % 13
    const x = ((i * 21 + row * 13 + flow) % board.width + board.width) % board.width
    const yy = y + h * (.23 + ((i * 19 + row * 8) % 10) * .058)
    const glint = '#cfefe5'
    c.globalAlpha = i % 3 === 0 ? .57 : .33
    rect(c, colors.waterLine, x - 2, yy + 1, width + 4, 1)
    rect(c, glint, x, yy, width, 1)
    if (i % 5 === 0) {
      rect(c, colors.waterLine, x + 4, yy + 3, width / 2, 1)
      rect(c, glint, x + width + 3, yy + 1, 1, 1)
    }
  }
  c.globalAlpha = 1
  for (const x of [board.left * .42, board.width - board.left * .46]) {
    paintRushes(c, x, y + h * .82, Math.max(1, Math.min(1.65, h / 21)), colors)
  }
}

function paintPlatform(c: Context, x: number, y: number, width: number, line: number, stone: boolean, colors: Palette, tick: number) {
  const h = Math.max(10, Math.round(line * .67))
  const top = Math.round(y + (line - h) / 2)
  rect(c, '#142e4578', x + 2, top + 5, width - 3, h)
  rect(c, stone ? colors.stone : colors.plankDark, x + 4, top, width - 8, h)
  rect(c, stone ? colors.stone : colors.plankDark, x + 2, top + 3, width - 4, h - 6)
  rect(c, stone ? colors.stoneLight : colors.plankLight, x + 5, top + 1, width - 10, h * .68)
  rect(c, stone ? colors.stone : colors.plank, x + 4, top + h * .56, width - 8, h * .22)
  if (stone) {
    for (let i = 9; i < width - 7; i += 13) {
      rect(c, colors.stone, x + i, top + h * .3, 5, 1)
      rect(c, colors.stone, x + i + 4, top + h * .3 + 1, 2, 2)
      rect(c, colors.reeds, x + i + 3, top + h * .59, 4, 1)
    }
  } else {
    rect(c, colors.plank, x + 7, top + h * .31, width - 14, 1)
    rect(c, colors.sandLight, x + 7, top + 2, width - 14, 1)
    for (const end of [x + 7, x + width - 10]) {
      rect(c, colors.plankDark, end - 1, top + 2, 5, h - 4)
      rect(c, colors.sandLight, end, top + 2, 2, h - 5)
      rect(c, colors.sand, end + 2, top + 4, 1, h - 6)
      rect(c, colors.plank, end + 1, top + h / 2, 3, 1)
    }
    for (let i = 13, tile = 0; i < width - 15; i += 39, tile++) {
      const relief = tile % 3
      for (const [xx, yy, len] of woodGrain) {
        if (i + xx + len > width - 11) continue
        const tone = yy % 3 === 0 ? colors.sand : yy % 3 === 1 ? colors.plank : colors.plankDark
        rect(c, tone, x + i + xx, top + h * (.22 + yy * .073) + relief * .3, len, 1)
      }
      if (i + 21 < width - 12) {
        rect(c, colors.plankDark, x + i + 19, top + h * .69, 5, 2)
        rect(c, colors.plank, x + i + 20, top + h * .7, 3, 1)
      }
    }
    const drifting = Math.floor(tick / 5) % 6
    c.globalAlpha = .7
    rect(c, colors.waterLine, x - 4 - drifting, top + h * .38, 5, 1)
    rect(c, '#c0dfbc', x + width - 2 + drifting, top + h * .69, 4, 1)
    rect(c, colors.waterLine, x + width * .33, top + h + 2, 7 + drifting, 1)
    c.globalAlpha = 1
  }
}

function paintLily(c: Context, x: number, y: number, width: number, line: number, phase: ReturnType<typeof riverLilyPhase>, tick: number) {
  const center = x + width / 2
  const top = y + line / 2 + (phase === 'bobbing' ? Math.round(Math.sin(tick / 3) * 2) : 0)
  const radius = width / 2 - 2
  const depth = Math.max(4, Math.min(line * .34, radius * .78))
  rect(c, '#d9e9c36b', center - radius + 1, top + depth + 2, radius * 2 - 2, 1)
  if (phase === 'submerged') {
    rect(c, '#092f4c6b', center - radius + 1, top - 2, radius * 2 - 2, 5)
    rect(c, '#81cfc2a8', center - 1, top - 2, 2, 2)
    return
  }
  rect(c, '#244956', center - radius, top - depth * .5, radius * 2, depth * 1.5)
  rect(c, '#325e52', center - radius + 3, top - depth, radius * 2 - 6, depth * 2)
  rect(c, '#628952', center - radius + 2, top - depth * .48, radius * 2 - 4, depth * 1.2)
  rect(c, '#94b967', center - radius + 5, top - depth + 1, radius * 2 - 10, depth)
  rect(c, '#b8cb75', center - radius + 5, top - depth + 1, Math.max(3, radius * .75), 1)
  rect(c, '#276359', center + 1, top, radius, 2)
  rect(c, '#d8bea3', center - 1, top - depth - 2, 3, 4)
  rect(c, '#df91a8', center - 3, top - depth - 1, 7, 2)
  if (phase === 'bobbing') {
    rect(c, '#ffd68a', center - radius - 1, top + depth + 1, radius * 2 + 2, 1)
    for (const side of [-1, 1]) {
      const bubble = center + side * (radius - 1)
      rect(c, '#fff4b5', bubble, top - depth - (tick % 8), 2, 2)
    }
  }
}

function paintWhirlpool(c: Context, x: number, y: number, width: number, height: number, tick: number) {
  const phase = tick / 17
  c.fillStyle = '#1b315dc9'
  c.beginPath()
  c.ellipse(x, y, width, height, 0, 0, 2 * Math.PI)
  c.fill()
  for (let ring = 0; ring < 3; ring++) {
    c.strokeStyle = ['#cef6efa6', '#6edddc', '#e6ffff'][ring]
    c.lineWidth = ring === 0 ? 1 : 1.3
    const radius = 1 - ring * .27
    c.beginPath()
    c.ellipse(x, y, width * radius, height * radius, 0, phase + ring * 1.7, phase + ring * 1.7 + Math.PI * 1.45)
    c.stroke()
  }
  for (let dot = 0; dot < 4; dot++) {
    const angle = phase * 1.35 + dot * Math.PI * .5
    rect(c, '#e7f5e4', x + Math.cos(angle) * width * 1.18, y + Math.sin(angle) * height, 1, 1)
  }
}

function paintGate(c: Context, board: Board, x: number, opened: boolean) {
  const h = Math.round(Math.min(board.line * 1.12, board.cell * 1.2))
  const w = Math.round(Math.min(board.cell * 1.26, h * 1.34))
  const y = board.top + board.line * .74 - h
  rect(c, '#425658', x - w / 2 - 4, y + h + 1, w + 8, 4)
  rect(c, '#736059', x - w / 2 - 2, y + h - 1, w + 4, 3)
  rect(c, '#543f40', x - w / 2, y + h * .23, w, h * .77)
  rect(c, '#946445', x - w / 2 + 2, y + h * .32, w - 4, h * .64)
  rect(c, opened ? '#84ad77' : '#455054', x - w / 4, y + h * .45, w / 2, h * .5)
  rect(c, opened ? '#e2d58a' : '#677470', x - w / 4 + 2, y + h * .62, w / 2 - 4, 2)
  rect(c, '#714b47', x - w / 2 - 3, y + h * .29, w + 6, 3)
  rect(c, '#b7774e', x - w / 2 - 1, y + h * .2, w + 2, h * .14)
  rect(c, '#c48250', x - w / 2 + 3, y + h * .1, w - 6, h * .14)
  rect(c, '#e3aa6c', x - w / 2 + 7, y, w - 14, Math.max(2, h * .15))
  rect(c, opened ? '#fff0aa' : '#bc8e64', x - w / 4 - 1, y + h * .9, w / 2 + 2, 2)
  pixelStar(c, x, y + h * .21, 1, opened ? '#fff3aa' : '#e8bd85')
  rect(c, opened ? '#fbd778' : '#df9e68', x - w * .47, y + h * .52, 2, 4)
  rect(c, opened ? '#fbd778' : '#df9e68', x + w * .43, y + h * .52, 2, 4)
}

function paintCard(c: Context, x: number, y: number, size: number, pulse: boolean) {
  const side = Math.round(size)
  const left = x - side / 2
  const top = y - side / 2
  rect(c, '#19363eaa', left - 2, top + 2, side + 4, side + 1)
  rect(c, '#6d453f', left - 1, top + 1, side + 2, side - 2)
  rect(c, '#aa6e3f', left, top, side, side)
  rect(c, '#e7b268', left + 1, top + 1, side - 2, side - 2)
  rect(c, pulse ? '#ffefab' : '#f5d789', left + 2, top + 2, side - 4, side - 4)
  rect(c, '#fff4c2', left + 3, top + 2, side - 6, 1)
  rect(c, '#c99550', left + 2, top + side - 3, side - 4, 1)
  pixelStar(c, x, y, 1, '#aa6e3f')
  if (pulse) {
    pixelStar(c, x + side * .68, y - side * .76, 1, '#fff0aa')
    rect(c, '#f0cb77', x - side * .66, y + side * .12, 2, 2)
  }
}

function paintBear(c: Context, board: Board, state: RiverState, artwork?: HTMLImageElement) {
  const player = riverBearPosition(state)
  const size = Math.min(board.cell * .98, board.line * 1.03)
  const px = size / bear.length
  const x = board.left + player.x * board.cell
  const y = board.top + (player.row + .52) * board.line
  const left = x - size / 2
  const top = y - size * .58 - player.lift * Math.min(7, board.line * .26)
  rect(c, 'rgba(24,55,66,.48)', x - size * .31, y + size * .37, size * .62, Math.max(2, size * .13))
  if (artwork) {
    const fitted = Math.round(size * 1.26)
    const fittedWidth = Math.round(fitted * artwork.naturalWidth / artwork.naturalHeight)
    c.save()
    c.translate(Math.round(x), Math.round(top + size * .96))
    if (state.face === 'left') c.scale(-1, 1)
    c.drawImage(artwork, -Math.round(fittedWidth / 2), -fitted, fittedWidth, fitted)
    c.restore()
    return
  }
  for (let row = 0; row < bear.length; row++) {
    const pixels = state.face === 'left' ? [...bear[row]].reverse() : bear[row]
    for (let column = 0; column < pixels.length; column++) {
      const color = bearColors[pixels[column]]
      if (!color) continue
      const rx = Math.round(left + column * px)
      const ry = Math.round(top + row * px)
      c.fillStyle = color
      c.fillRect(rx, ry, Math.round(left + (column + 1) * px) - rx, Math.round(top + (row + 1) * px) - ry)
    }
  }
}

function drawRiver(c: Context, board: Board, layout: RiverLayout, state: RiverState, level: 0 | 1, art: RiverArt) {
  const colors = palettes[level]
  const { width, height, top, line, left, cell } = board
  c.imageSmoothingEnabled = false
  rect(c, colors.water, 0, 0, width, height)
  if (art.water) {
    const water = art.water
    const scale = Math.max(width / water.naturalWidth, height / water.naturalHeight) * 1.1
    const wave = Math.sin(state.tick / 220) * 6
    const w = Math.ceil(water.naturalWidth * scale), h = Math.ceil(water.naturalHeight * scale)
    c.drawImage(water, Math.round((width - w) / 2 + wave), Math.round((height - h) / 2), w, h)
    if (level === 1) rect(c, '#362e704d', 0, top, width, height - top)
  }
  rect(c, colors.sky, 0, 0, width, top)
  rect(c, colors.bank, 0, top * .29, width, top * .75)
  rect(c, colors.far, 0, top * .5, width, top * .57)
  for (let x = 0; x < width; x += 21) {
    const size = 7 + (x * 11 % 16)
    const y = top - 2
    rect(c, colors.bankEdge, x + 8, y - size * .42, 3, size * .42)
    rect(c, colors.bank, x + 3, y - size * .74, 13, size * .45)
    rect(c, colors.grass, x + 5, y - size * .91, 9, size * .45)
    rect(c, colors.grass, x + 7, y - size, 5, size * .24)
    rect(c, colors.far, x + 4, y - size * .62, 5, 1)
    if (level === 1 && x % 42 === 0) rect(c, colors.sandLight, x + 11, y - size - 3, 2, 2)
    if (level === 0 && x % 63 === 0) rect(c, colors.grassLight, x + 7, y - size * .75, 2, 3)
  }

  for (let row = 0; row < riverRows; row++) {
    const y = top + line * row
    const lane = layout.lanes[row]
    if (!lane) paintBanks(c, board, layout, colors, y, row)
    else {
      paintWater(c, board, y, row, state.tick, colors, Boolean(art.water), level)
      c.save()
      c.beginPath()
      c.rect(left, y, cell * riverColumns, line)
      c.clip()
      for (const platform of lane) {
        if (platform.kind !== 'lily') paintPlatform(c, left + riverPlatformX(platform, state.tick) * cell, y, platform.width * cell, line, platform.kind === 'stone', colors, state.tick)
      }
      for (const platform of lane) {
        if (platform.kind === 'lily') paintLily(c, left + platform.start * cell, y, platform.width * cell, line, riverLilyPhase(platform, state.tick), state.tick)
      }
      for (const whirlpool of layout.whirlpools) {
        if (whirlpool.row === row) paintWhirlpool(c, left + riverWhirlpoolX(whirlpool, state.tick) * cell, y + line * .52, whirlpoolRadius * cell, line * .28, state.tick)
      }
      c.restore()
    }
  }
  rect(c, colors.floor, 0, top + riverRows * line, width, Math.max(1, height - top - riverRows * line))
  paintGate(c, board, left + layout.gate * cell, state.found === 0b111)
  const size = Math.max(9, Math.min(18, Math.min(line, cell) * .61))
  for (const card of layout.cards) {
    if ((state.found & (1 << card.slot)) || !riverCardAboveWater(layout, card, state.tick)) continue
    const x = riverCardX(layout, card, state.tick)
    if (x > .15 && x < riverColumns - .15) {
      paintCard(c, left + x * cell, top + (card.row + .48) * line, size, Math.floor(state.tick / 25) % 2 === 0)
    }
  }
  if (state.splash) {
    const { x, row, age } = state.splash
    const centerX = left + x * cell, centerY = top + (row + .56) * line
    const spread = 3 + age * .29
    c.globalAlpha = 1 - age / 30
    rect(c, '#c6eeeb', centerX - spread, centerY, spread * 2, 1)
    rect(c, '#c6eeeb', centerX - spread * .75, centerY - spread / 2, 2, 2)
    rect(c, '#c6eeeb', centerX + spread * .72, centerY - spread / 2.6, 2, 2)
    c.globalAlpha = 1
  }
  paintBear(c, board, state, art.agent)

  for (const slot of [0, 1, 2]) {
    const centerX = left + 7 + slot * 11
    const centerY = top - 10
    rect(c, '#253b49', centerX - 4, centerY - 4, 9, 9)
    pixelStar(c, centerX, centerY, 1, state.found & (1 << slot) ? '#ffee9c' : colors.far)
  }
}

export default function RiverCrossing({ level, paused, onCollect, onComplete }: ArcadeGameProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useRef(newRiver())
  const pending = useRef<RiverDirection | null>(null)
  const touch = useRef<{ x: number; y: number; id: number } | null>(null)
  const current = useRef({ paused, onCollect, onComplete })
  current.current = { paused, onCollect, onComplete }

  useEffect(() => {
    pending.current = null
    if (!paused) canvas.current?.focus({ preventScroll: true })
  }, [paused])

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d', { alpha: false })
    if (!element || !context) return
    const layout = riverLayouts[level]
    state.current = newRiver()
    let board = makeBoard(element)
    let previous = performance.now()
    let owed = 0
    let animation = 0
    let lastDrawn: RiverState | null = null
    const art: RiverArt = {}
    const water = new Image()
    const agent = new Image()
    water.onload = () => { art.water = water; lastDrawn = null }
    agent.onload = () => { art.agent = agent; lastDrawn = null }
    water.src = '/idea-playground/game-scenes/river-crossing.webp'
    agent.src = '/idea-playground/game-scenes/river-cagent.webp'
    const resize = new ResizeObserver(() => {
      if (!element.clientWidth || !element.clientHeight) return
      board = makeBoard(element)
      drawRiver(context, board, layout, state.current, level, art)
    })
    resize.observe(element)

    const frame = (now: number) => {
      const elapsed = Math.max(0, Math.min(50, now - previous))
      previous = now
      if (current.current.paused || document.hidden) owed = 0
      else {
        owed += elapsed
        while (owed >= riverStep && !state.current.complete) {
          const before = state.current
          const ready = !before.hop && !before.splash
          const input = ready ? pending.current : null
          if (ready) pending.current = null
          const next = stepRiver(layout, before, input)
          state.current = next.state
          owed -= riverStep
          if (next.state.splash) pending.current = null
          if (next.collected !== undefined) {
            current.current.onCollect(next.collected)
            owed = 0
          }
          if (next.state.complete) current.current.onComplete()
        }
      }
      if (lastDrawn !== state.current) {
        lastDrawn = state.current
        drawRiver(context, board, layout, state.current, level, art)
      }
      animation = requestAnimationFrame(frame)
    }

    animation = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(animation)
      resize.disconnect()
      water.onload = null
      agent.onload = null
    }
  }, [level])

  return <canvas
    ref={canvas}
    width={350}
    height={260}
    tabIndex={0}
    aria-label="River Crossing game"
    aria-description="Use arrow keys, WASD or swipe to hop. Jump off a bobbing lily before it sinks and avoid the swirling currents. Collect three cards to open the gate."
    data-river-level={level + 1}
    style={{ display: 'block', width: '100%', height: '100%', imageRendering: 'pixelated', touchAction: 'none' }}
    onKeyDown={event => {
      const direction = keys[event.key.toLowerCase()]
      if (!direction || current.current.paused || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      pending.current = direction
    }}
    onPointerDown={event => {
      if (current.current.paused || event.button !== 0) return
      touch.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerCancel={() => { touch.current = null }}
    onPointerUp={event => {
      const start = touch.current
      touch.current = null
      if (!start || start.id !== event.pointerId || current.current.paused) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return
      pending.current = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down')
    }}
  />
}
