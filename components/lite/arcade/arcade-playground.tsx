'use client'

import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { ArrowLeft, ArrowRight, Backpack, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { arcadeCardPacks, arcadeProgressVersion, type ArcadeCard, type ArcadeCardId, type ArcadeGameId } from '@/lib/arcade-cards'
import { useWordMazeSound } from '@/hooks/use-word-maze-sound'
import type { ArcadeGameProps, ArcadeLevel, ArcadeSlot } from './arcade-game-types'
import RiverCrossing from './river-crossing'
import StarRescue from './star-rescue'
import BubblePop from './bubble-pop'
import './arcade-playground.css'

const scenes = {
  'river-crossing': {
    Game: RiverCrossing,
    hint: 'Use the arrows or swipe to hop. Ride logs, hop off sinking lilies, and find three cards.',
  },
  'star-rescue': {
    Game: StarRescue,
    hint: 'Use ← / → to move, ↑ to turn and Space to drop. Fill cargo rows to recover three cards. On touch, use the buttons.',
  },
  'bubble-pop': {
    Game: BubblePop,
    hint: 'The launcher aims by itself. Press Space or tap at the right moment. Match three of a kind to free the star bubbles.',
  },
} satisfies Record<ArcadeGameId, { Game: ComponentType<ArcadeGameProps>; hint: string }>

type Props = {
  game: ArcadeGameId
  playerId: string
  unlockedLevel: number
  progressLoading: boolean
  progressFailed: boolean
  paused: boolean
  onCollect: (id: ArcadeCardId) => void
  onCompleteLevel: (game: ArcadeGameId, level: ArcadeLevel) => Promise<number>
  onRetryProgress: () => void
  onBack: () => void
  onBackpack: () => void
}

const artwork = (id: ArcadeCardId) => `/idea-playground/cards/${id}.webp`

export default function ArcadePlayground({
  game, playerId, unlockedLevel, progressLoading, progressFailed, paused,
  onCollect, onCompleteLevel, onRetryProgress, onBack, onBackpack,
}: Props) {
  const [level, setLevel] = useState<ArcadeLevel | null>(null)
  const [round, setRound] = useState(0)
  const [hint, setHint] = useState(false)
  const showedHint = useRef(false)
  const sound = useWordMazeSound()
  const { Game, hint: instructions } = scenes[game]
  const pack = arcadeCardPacks[game]

  useEffect(() => {
    if (!progressLoading && !progressFailed) setLevel(current => current ?? (unlockedLevel > 0 ? 1 : 0))
  }, [progressLoading, progressFailed, unlockedLevel])

  useEffect(() => {
    if (level === null || paused || showedHint.current) return
    showedHint.current = true
    try {
      const version = arcadeProgressVersion[game]
      const key = `cwrite-arcade-hint:${playerId}:${game}${version === 1 ? '' : `:v${version}`}`
      if (localStorage.getItem(key)) return
      localStorage.setItem(key, 'seen')
    } catch {}
    setHint(true)
  }, [level, paused, playerId, game])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(false), 4600)
    return () => window.clearTimeout(timer)
  }, [hint])

  const next = useCallback(() => setLevel(1), [])
  const restart = useCallback(() => setRound(current => current + 1), [])

  return <section className="arcade-playground" data-arcade={game} aria-label={pack.title}
    onKeyDownCapture={sound.unlock} onPointerDownCapture={sound.unlock}>
    <header className="arcade-game-header" aria-label="Game navigation">
      <button type="button" aria-label={sound.enabled ? 'Mute game sound' : 'Turn on game sound'}
        title={sound.enabled ? 'Mute game sound' : 'Turn on game sound'} onClick={sound.toggle}>
        {sound.enabled ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}
      </button>
      <button type="button" onClick={onBackpack} aria-label="My Package" title="My Package"><Backpack size={20} aria-hidden="true" /></button>
      <button type="button" onClick={onBack} aria-label="Back to Idea Playground" title="Back to Idea Playground"><ArrowLeft size={21} aria-hidden="true" /></button>
    </header>
    {level === null ? <div className="arcade-game-status" role="status">
      {progressFailed
        ? <><p>Could not load your game progress.</p><button type="button" onClick={onRetryProgress}>Retry</button></>
        : <p>Opening game…</p>}
    </div> : <ArcadeRound key={`${level}:${round}`} Game={Game} game={game} level={level} paused={paused}
      instructions={hint && !paused ? instructions : null} onCollect={onCollect} onCompleteLevel={onCompleteLevel}
      onNext={next} onRestart={restart} playSound={sound.play} />}
  </section>
}

function ArcadeRound({
  Game, game, level, paused, instructions, onCollect, onCompleteLevel, onNext, onRestart, playSound,
}: Pick<Props, 'game' | 'paused' | 'onCollect' | 'onCompleteLevel'> & {
  Game: ComponentType<ArcadeGameProps>
  level: ArcadeLevel
  instructions: string | null
  onNext: () => void
  onRestart: () => void
  playSound: ReturnType<typeof useWordMazeSound>['play']
}) {
  const [queue, setQueue] = useState<ArcadeCard[]>([])
  const [finish, setFinish] = useState<'playing' | 'saving' | 'ready' | 'error'>('playing')
  const slots = useRef(new Set<ArcadeSlot>())
  const finishing = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const cards = arcadeCardPacks[game].levels[level]
  const pickup = queue[0]

  useEffect(() => {
    for (const card of cards) {
      const preload = new Image()
      preload.src = artwork(card.id)
    }
  }, [cards])

  useEffect(() => {
    const current = dialog.current
    if (pickup && !paused && current && !current.open) current.showModal()
    return () => { if (current?.open) current.close() }
  }, [paused, pickup])

  useEffect(() => {
    if (finish !== 'ready' || paused || pickup || level === 1) return
    const timer = window.setTimeout(onNext, 650)
    return () => window.clearTimeout(timer)
  }, [finish, paused, pickup, level, onNext])

  const discover = useCallback((slot: ArcadeSlot) => {
    if (slots.current.has(slot)) return
    slots.current.add(slot)
    const card = cards[slot]
    setQueue(current => [...current, card])
    onCollect(card.id)
    playSound('card')
  }, [cards, onCollect, playSound])

  const save = useCallback(() => {
    setFinish('saving')
    void onCompleteLevel(game, level).then(() => setFinish('ready'), () => setFinish('error'))
  }, [game, level, onCompleteLevel])

  const complete = useCallback(() => {
    if (finishing.current || slots.current.size !== cards.length) return
    finishing.current = true
    playSound('clear')
    save()
  }, [cards.length, playSound, save])

  function continueGame() {
    dialog.current?.close()
    setQueue(current => current.slice(1))
    field.current?.querySelector<HTMLElement>('[tabindex]')?.focus({ preventScroll: true })
  }

  return <>
    <div className="arcade-game-field" data-level={level + 1} data-collected={slots.current.size} ref={field}>
      <Game level={level} paused={paused || Boolean(pickup) || finish !== 'playing'} onCollect={discover} onComplete={complete} onEffect={playSound} />
    </div>
    {instructions && !pickup && finish === 'playing' && <p className="arcade-game-hint" role="status">{instructions}</p>}
    {finish !== 'playing' && !pickup && <div className="arcade-game-status" role="status">
      {finish === 'error'
        ? <><p>Your progress is waiting to be saved.</p><button type="button" onClick={save}>Retry save</button></>
        : finish === 'ready' && level === 1
          ? <><p>Both levels complete!</p><button type="button" onClick={onRestart}>Replay this level</button></>
          : <p>{level === 0 ? 'Opening the next level…' : 'Saving your progress…'}</p>}
    </div>}
    <dialog className="arcade-card-dialog" ref={dialog} aria-labelledby="arcade-card-title" aria-describedby="arcade-card-meaning"
      onCancel={event => { event.preventDefault(); continueGame() }}>
      {pickup && <>
        <header><Sparkles size={19} aria-hidden="true" /><strong>Card found</strong><small>{pickup.kind}</small></header>
        <div className="arcade-card-body">
          <div>
            <h2 id="arcade-card-title">{pickup.term}</h2>
            <p id="arcade-card-meaning">{pickup.meaning}</p>
            <p className="arcade-card-example">{pickup.example}</p>
          </div>
          <img src={artwork(pickup.id)} alt="" width={320} height={320} draggable={false} />
        </div>
        <button type="button" onClick={continueGame} autoFocus>Continue <ArrowRight size={17} aria-hidden="true" /></button>
      </>}
    </dialog>
  </>
}
