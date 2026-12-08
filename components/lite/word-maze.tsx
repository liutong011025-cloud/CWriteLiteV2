'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, Backpack, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { type BackpackCardId } from '@/lib/backpack-cards'
import { useWordMazeSound } from '@/hooks/use-word-maze-sound'
import { advance, height, levels, mazeMural, newRound, spotlightPhase, width, type Direction, type MazeLevel, type Round } from '@/lib/word-maze-levels'
import './word-maze.css'

type WordMazeProps = {
  onCollect: (id: BackpackCardId) => void
  onBack: () => void
  onBackpack: () => void
  paused: boolean
  progressLoading: boolean
  progressFailed: boolean
  onRetryProgress: () => void
  unlockedLevel: number
  playerId: string
  onCompleteLevel: (id: MazeLevel['id']) => Promise<number>
}

const keyDirections = new Map<string, Direction>([
  ['arrowup', 'up'], ['w', 'up'], ['arrowleft', 'left'], ['a', 'left'],
  ['arrowdown', 'down'], ['s', 'down'], ['arrowright', 'right'], ['d', 'right'],
])

const letters = {
  W: ['10001', '10001', '10001', '10001', '10101', '11011', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  ' ': Array<string>(7).fill('00'),
} as const
const titleRows = Array.from({ length: 7 }, (_, row) =>
  (['W', 'O', 'R', 'D', ' ', 'M', 'A', 'Z', 'E'] as const).map(letter => letters[letter][row]).join('0'),
)
const titlePixels = titleRows.join('').split('')
const boardSize = { '--maze-columns': width, '--maze-rows': height } as CSSProperties
const muralPosition = {
  left: `${mazeMural.left / width * 100}%`,
  top: `${mazeMural.top / height * 100}%`,
  width: `${mazeMural.columns / width * 100}%`,
  height: `${mazeMural.rows / height * 100}%`,
  '--maze-title-columns': titleRows[0].length,
} as CSSProperties

function tilePosition(cell: number) {
  return { left: `${cell % width / width * 100}%`, top: `${Math.floor(cell / width) / height * 100}%` }
}

function wallTrim(cells: MazeLevel['cells'], cell: number) {
  const column = cell % width
  const row = Math.floor(cell / width)
  const edges = [
    row === 0 || cells[cell - width] !== '#' ? 'north' : '',
    column === width - 1 || cells[cell + 1] !== '#' ? 'east' : '',
    row === height - 1 || cells[cell + width] !== '#' ? 'south' : '',
    column === 0 || cells[cell - 1] !== '#' ? 'west' : '',
  ]
  return edges.filter(Boolean).join(' ')
}

function cardArtwork(id: BackpackCardId) {
  return `/word-maze/cards/${id}.webp`
}

export default function WordMaze({
  onBack, onBackpack, paused, progressLoading, progressFailed, onRetryProgress, unlockedLevel, playerId, onCollect, onCompleteLevel,
}: WordMazeProps) {
  const [levelIndex, setLevelIndex] = useState<number | null>(null)
  const [showHint, setShowHint] = useState(false)
  const hintedPlayer = useRef<string | null>(null)
  const sound = useWordMazeSound()
  const level = levelIndex === null ? null : levels[levelIndex]

  useEffect(() => {
    if (!progressLoading && !progressFailed) setLevelIndex(current => current ?? unlockedLevel)
  }, [progressLoading, progressFailed, unlockedLevel])

  useEffect(() => {
    if (!level || paused || hintedPlayer.current === playerId) return
    hintedPlayer.current = playerId
    const storageKey = `cwrite-word-maze-hint:${playerId}`
    try {
      if (localStorage.getItem(storageKey)) return
      localStorage.setItem(storageKey, 'seen')
    } catch {
      // The prompt can still appear when browser storage is unavailable.
    }
    setShowHint(true)
  }, [level, paused, playerId])

  useEffect(() => {
    if (!showHint) return
    const timer = window.setTimeout(() => setShowHint(false), 3400)
    return () => window.clearTimeout(timer)
  }, [showHint])

  const advanceLevel = useCallback(() => {
    setLevelIndex(current => current === null ? current : Math.min(current + 1, levels.length - 1))
  }, [])

  return <section className="word-maze" data-maze={level?.id ?? levels[0].id} aria-label="Word Maze">
    <header className="word-maze-header" aria-label="Game navigation">
      <button type="button" className="word-maze-icon-button" onClick={onBack} aria-label="Back to Idea Playground" title="Back to Idea Playground">
        <ArrowLeft size={21} aria-hidden="true" />
      </button>
      <div className="word-maze-header-actions">
        <button type="button" className="word-maze-icon-button" onClick={sound.toggle} aria-label={sound.enabled ? 'Mute game sound' : 'Turn on game sound'} title={sound.enabled ? 'Mute game sound' : 'Turn on game sound'}>
          {sound.enabled ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}
        </button>
        <button type="button" className="word-maze-icon-button" onClick={onBackpack} aria-label="My Package" title="My Package">
          <Backpack size={21} aria-hidden="true" />
        </button>
      </div>
    </header>
    {level
      ? <MazeRound
        key={level.id}
        level={level}
        showHint={showHint}
        paused={paused}
        onCollect={onCollect}
        onCompleteLevel={onCompleteLevel}
        onNext={levelIndex === levels.length - 1 ? undefined : advanceLevel}
        unlockSound={sound.unlock}
        playSound={sound.play}
      />
      : <div className="word-maze-playfield">
        <div className="word-maze-status" role="status">
          {progressFailed
            ? <><span>Could not load your maze progress.</span><button type="button" onClick={onRetryProgress}>Retry</button></>
            : 'Opening maze…'}
        </div>
      </div>}
  </section>
}

function MazeRound({
  level, showHint, onCollect, onCompleteLevel, paused, onNext, unlockSound, playSound,
}: Pick<WordMazeProps, 'onCollect' | 'onCompleteLevel' | 'paused'> & {
  level: MazeLevel
  showHint: boolean
  onNext?: () => void
  unlockSound: ReturnType<typeof useWordMazeSound>['unlock']
  playSound: ReturnType<typeof useWordMazeSound>['play']
}) {
  const [round, setRound] = useState(() => newRound(level))
  const [pickup, setPickup] = useState<BackpackCardId | null>(null)
  const [completion, setCompletion] = useState<'idle' | 'saving' | 'ready' | 'error'>('idle')
  const live = useRef(round)
  const readingCard = useRef(false)
  const requested = useRef<Direction | null>(null)
  const onCollectRef = useRef(onCollect)
  const board = useRef<HTMLDivElement>(null)
  const cardDialog = useRef<HTMLDialogElement>(null)
  const gesture = useRef<{ pointer: number; x: number; y: number } | null>(null)

  useEffect(() => { onCollectRef.current = onCollect }, [onCollect])

  useEffect(() => {
    for (const { id } of level.cards) {
      const image = new Image()
      image.src = cardArtwork(id)
    }
  }, [level])

  const saveCompletion = useCallback(() => {
    setCompletion('saving')
    void onCompleteLevel(level.id).then(
      () => setCompletion('ready'),
      () => setCompletion('error'),
    )
  }, [level.id, onCompleteLevel])

  useEffect(() => {
    if (completion !== 'ready' || paused || !onNext) return
    const timer = window.setTimeout(onNext, 650)
    return () => window.clearTimeout(timer)
  }, [completion, onNext, paused])

  useEffect(() => {
    if (!paused) board.current?.focus({ preventScroll: true })
  }, [paused])

  useEffect(() => {
    const dialog = cardDialog.current
    if (pickup && !paused && dialog && !dialog.open) dialog.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [pickup, paused])

  function closeCard() {
    readingCard.current = false
    cardDialog.current?.close()
    setPickup(null)
    board.current?.focus({ preventScroll: true })
  }

  const update = useCallback((next: Round) => {
    live.current = next
    setRound(next)
  }, [])

  const direct = useCallback((direction: Direction) => {
    if (paused || readingCard.current || live.current.status === 'won') return
    unlockSound()
    requested.current = direction
    if (live.current.status === 'ready' || live.current.status === 'caught') {
      if (live.current.status === 'ready') playSound('start')
      update({ ...live.current, status: 'playing' })
    }
  }, [paused, playSound, unlockSound, update])

  const waitHere = useCallback(() => {
    if (paused || readingCard.current || live.current.status !== 'playing') return
    requested.current = null
    update({ ...live.current, heading: null })
  }, [paused, update])

  useEffect(() => {
    if (paused || pickup || round.status !== 'playing') return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || readingCard.current) return
      const previous = live.current
      if (previous.status !== 'playing') return
      const { next, foundId } = advance(level, previous, requested.current)
      update(next)
      if (next.status === 'won') {
        playSound('clear')
        saveCompletion()
      }
      if (next.status === 'caught') {
        requested.current = null
        if (!foundId) playSound('caught')
      }
      if (foundId) {
        onCollectRef.current(foundId)
        readingCard.current = true
        setPickup(foundId)
        playSound('card')
      }
    }, 143)
    return () => window.clearInterval(timer)
  }, [level, paused, pickup, playSound, round.status, saveCompletion, update])

  useEffect(() => {
    if (paused) return
    const handleKey = (event: KeyboardEvent) => {
      if (readingCard.current || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
      if (event.code === 'Space' && event.target === board.current) {
        event.preventDefault()
        waitHere()
        return
      }
      const direction = keyDirections.get(event.key.toLowerCase())
      if (!direction) return
      event.preventDefault()
      direct(direction)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [paused, direct, waitHere])

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' && event.isPrimary) {
      gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY }
    }
  }

  function steerSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    if (start?.pointer !== event.pointerId) return
    const x = event.clientX - start.x
    const y = event.clientY - start.y
    if (Math.max(Math.abs(x), Math.abs(y)) < 14) return
    gesture.current = null
    direct(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up'))
  }

  function endSwipe(event: PointerEvent<HTMLDivElement>) {
    if (gesture.current?.pointer !== event.pointerId) return
    gesture.current = null
    if (event.type === 'pointerup') waitHere()
  }

  const foundCard = level.cards.find(card => card.id === pickup)
  const pickupPosition = pickup ? [...level.cardAt].find(([, card]) => card.id === pickup)?.[0] : undefined
  const openGate = round.found.size === level.cards.length

  return <>
    <div className="word-maze-playfield">
      <div className="word-maze-board-frame">
        <div
          className="word-maze-board"
          style={boardSize}
          role="group"
          aria-label="Word Maze game board"
          aria-description="Move with arrow keys, WASD, or a swipe. Press Space or tap to wait. Follow the one-way arrows and stay out of lit searchlights. Collect every star card and reach the exit."
          data-player-cell={round.player}
          data-round-status={round.status}
          ref={board}
          tabIndex={0}
          onPointerDown={startSwipe}
          onPointerMove={steerSwipe}
          onPointerUp={endSwipe}
          onPointerCancel={endSwipe}
        >
          <div className="word-maze-tiles" aria-hidden="true">
            {level.cells.map((tile, index) => {
              const feature = level.tileFeatures.get(index)
              const card = level.cardAt.get(index)
              const isSwitch = feature?.kind === 'switch'
              const isPassage = feature?.kind === 'tide-gate' || feature?.kind === 'shutter'
              const light = feature?.kind === 'spotlight' ? spotlightPhase(feature.variant, round.tick) : undefined
              return <span
                className={tile === '#' ? 'word-maze-wall' : 'word-maze-floor'}
                data-wall-trim={tile === '#' ? wallTrim(level.cells, index) : undefined}
                style={tile === '#' ? { '--maze-wall-x': index % width, '--maze-wall-y': Math.floor(index / width) } as CSSProperties : undefined}
                data-feature={feature?.kind}
                data-open={isPassage ? round.openPassages.has(index) : undefined}
                data-active={isSwitch ? round.switchActive : undefined}
                data-variant={isSwitch ? (round.switchActive ? 'iris' : 'amber') : feature?.variant}
                data-light={light}
                title={feature?.direction ? `One-way gate: ${feature.direction}` : light ? 'Searchlight · Wait for it to go dark' : undefined}
                key={index}
              >
                {round.lights.has(index) && <i className="word-maze-light" />}
                {feature?.symbol && <i className="word-maze-feature-icon">{feature.symbol}</i>}
                {card && !round.found.has(card.id) && <i className="word-maze-token">✦</i>}
                {tile === 'X' && <i className={openGate ? 'word-maze-exit is-open' : 'word-maze-exit'}>➜</i>}
              </span>
            })}
          </div>
          <div className="word-maze-title-mosaic" style={muralPosition} aria-hidden="true">
            <div className="word-maze-title-pixels">
              {titlePixels.map((pixel, index) => <span key={index} data-lit={pixel === '1' || undefined} />)}
            </div>
          </div>
          <div className="word-maze-mover word-maze-player" style={tilePosition(round.player)} data-facing={round.heading ?? 'right'} data-moving={round.status === 'playing' && !!round.heading} data-grace={round.grace > 0} aria-hidden="true">
            <img src="/idea-playground/guide-word-maze-overhead.webp" alt="" draggable={false} />
          </div>
          {round.beetles.map((beetle, index) => <div className="word-maze-mover" style={tilePosition(beetle.cell)} key={index} aria-hidden="true">
            <i className={`word-maze-beetle word-maze-beetle-${index}`} />
          </div>)}
          {pickupPosition !== undefined && <div className="word-maze-mover word-maze-collection" key={pickup} style={tilePosition(pickupPosition)} aria-hidden="true"><i /></div>}
          {showHint && !pickup && <p className="word-maze-first-hint" role="status">Use the arrow keys or swipe to move. Press Space or tap to wait. Collect the star cards to open the exit.</p>}
          {round.status === 'caught' && round.caughtByLight && <p className="word-maze-searchlight-note" role="status">Searchlight spotted you. Wait until it goes dark.</p>}
          {round.status === 'won' && <div className="word-maze-status" role="status">
            {completion === 'error'
              ? <><span>Your progress is waiting to be saved.</span><button type="button" onClick={saveCompletion}>Retry save</button></>
              : onNext ? 'Opening the next maze…' : completion === 'ready' ? 'All mazes complete!' : 'Saving your progress…'}
          </div>}
        </div>
      </div>
    </div>
    <dialog
      className="word-maze-card-dialog"
      ref={cardDialog}
      aria-labelledby="word-maze-card-term"
      aria-describedby="word-maze-card-meaning"
      onCancel={event => { event.preventDefault(); closeCard() }}
    >
      {foundCard && <>
        <div className="word-maze-discovery-heading"><Sparkles size={22} aria-hidden="true" /><span>Card found</span><small>{foundCard.kind}</small></div>
        <div className="word-maze-card-body">
          <div className="word-maze-card-copy">
            <h2 className="word-maze-card-term" id="word-maze-card-term">{foundCard.term}</h2>
            <p id="word-maze-card-meaning">{foundCard.meaning}</p>
            <p className="word-maze-example">{foundCard.example}</p>
          </div>
          <img
            className="word-maze-card-art"
            src={cardArtwork(foundCard.id)}
            alt=""
            width={320}
            height={320}
            draggable={false}
          />
        </div>
        <div className="word-maze-card-actions">
          <button type="button" autoFocus onClick={closeCard}>Continue <ArrowRight size={17} aria-hidden="true" /></button>
        </div>
      </>}
    </dialog>
  </>
}
