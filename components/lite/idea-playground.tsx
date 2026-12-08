'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Backpack, Volume2, VolumeX } from 'lucide-react'
import { prepareIdeaPlaygroundSound, useIdeaPlaygroundSound } from '@/hooks/use-idea-playground-sound'
import type { ArcadeGameId } from '@/lib/arcade-cards'
import './idea-playground.css'

type IdeaPlaygroundProps = {
  onBack: () => void
  onMaze: () => void
  onPhrase: () => void
  onArcade: (game: ArcadeGameId) => void
  onBackpack: () => void
}

const artwork = '/idea-playground'
const portraitLayout = '(max-width: 759px), (max-aspect-ratio: 6/5)'

const games = [
  {
    id: 'phrase-adventure',
    name: 'Phrase Adventure',
    description: 'Jump across platforms and open treasure boxes to find sentence starters for what happens next.',
    color: '#f7ce75',
    action: 'jump',
    position: [7.5, 27.5, 14.3, 33.2],
    portrait: [17.7, 14.1, 29.2, 16.8],
    guide: [17.5, 1.3, 'right'],
    portraitGuide: ['left', 1.19],
  },
  {
    id: 'word-maze',
    name: 'Word Maze',
    description: 'Explore the maze, dodge the beetles and collect words and phrases you can use in your writing.',
    color: '#9ae5d2',
    action: 'scout',
    position: [25.6, 27, 14.5, 33.2],
    portrait: [53.7, 14.4, 27, 16.6],
    guide: [33.8, 1.24, 'right'],
    portraitGuide: ['right', 1.19],
  },
  {
    id: 'river-crossing',
    name: 'River Crossing',
    description: 'Hop between floating logs to discover “What if?” ideas and details that bring a setting to life.',
    color: '#9adbea',
    action: 'paddle',
    position: [42.7, 23.0, 14.6, 37.3],
    portrait: [11, 34, 33.4, 19.7],
    guide: [48.8, 1.18, 'right'],
    portraitGuide: ['left', 1.19],
  },
  {
    id: 'star-rescue',
    name: 'Star Stack',
    description: 'Turn and drop falling space cargo. Complete rows to uncover ideas for what characters could say and do in a tense scene.',
    color: '#dbbbf3',
    action: 'orbit',
    position: [60.7, 27, 15.4, 33.1],
    portrait: [54.5, 34, 34.7, 19.8],
    guide: [67.5, 1.24, 'left'],
    portraitGuide: ['right', 1.19],
  },
  {
    id: 'bubble-pop',
    name: 'Bubble Pop',
    description: 'Wait for the launcher to line up with the moving bubbles, then fire. Match three to uncover proverbs and vivid expressions.',
    color: '#ffbcca',
    action: 'blow',
    position: [77.8, 28.5, 15.0, 32.1],
    portrait: [26.5, 56.5, 46.8, 24],
    guide: [84, 1.3, 'left'],
    portraitGuide: ['right', 1.24],
  },
] as const

type Game = typeof games[number]
type GameId = Game['id']
const doorSoundIds = games.map(game => game.id)
const gameArtwork = {
  'phrase-adventure': ['phrase-adventure', 'phrase-cagent-run', 'phrase-cagent-jump'],
  'word-maze': ['maze-garden', 'maze-seaside', 'maze-lantern', 'maze-stars'],
  'river-crossing': ['river-crossing', 'river-cagent'],
  'star-rescue': ['star-rescue', 'star-cagent'],
  'bubble-pop': ['bubble-pop'],
} as const satisfies Record<GameId, readonly string[]>
type Point = readonly [number, number]

// Interior outlines traced on 1000×563 desktop and 570×1013 portrait copies of the artwork.
const doorInteriors = {
  'phrase-adventure': {
    desktop: [[108, 338], [105, 241], [107, 229], [114, 218], [124, 210], [136, 205], [149, 204],
      [162, 207], [173, 215], [181, 227], [185, 241], [188, 338]],
    portrait: [[146, 306], [146, 222], [151, 210], [159, 200], [169, 192], [182, 188], [195, 186],
      [208, 189], [220, 198], [228, 208], [233, 222], [230, 306]],
  },
  'word-maze': {
    desktop: [[287, 331], [285, 223], [302, 205], [348, 205], [365, 223], [365, 332]],
    portrait: [[338, 307], [338, 211], [354, 194], [404, 194], [421, 211], [421, 307]],
  },
  'river-crossing': {
    desktop: [[451, 330], [450, 222], [453, 210], [461, 195], [472, 185], [486, 180], [499, 177],
      [513, 178], [526, 184], [537, 194], [546, 207], [551, 222], [553, 331]],
    portrait: [[111, 538], [109, 438], [112, 425], [120, 410], [132, 399], [145, 393], [160, 389],
      [174, 391], [188, 397], [199, 404], [209, 415], [216, 429], [218, 516], [211, 538]],
  },
  'star-rescue': {
    desktop: [[642, 331], [642, 243], [646, 228], [652, 216], [661, 207], [673, 202], [684, 199],
      [695, 201], [706, 207], [714, 216], [721, 227], [726, 242], [726, 330]],
    portrait: [[362, 539], [362, 453], [366, 441], [372, 431], [381, 423], [393, 416], [406, 413],
      [421, 416], [434, 422], [444, 431], [450, 442], [455, 455], [455, 539]],
  },
  'bubble-pop': {
    desktop: [[815, 339], [812, 251], [814, 239], [818, 227], [825, 219], [836, 212], [849, 207],
      [861, 208], [873, 213], [885, 220], [895, 230], [899, 241], [903, 253], [900, 339]],
    portrait: [[233, 799], [233, 787], [230, 775], [221, 767], [221, 679], [223, 668], [230, 657],
      [241, 647], [254, 638], [269, 632], [284, 630], [299, 632], [313, 638], [325, 647], [336, 659],
      [344, 671], [348, 684], [347, 762], [340, 771], [335, 785], [336, 799]],
  },
} as const satisfies Record<GameId, { desktop: readonly Point[]; portrait: readonly Point[] }>

function portalShade(outline: readonly Point[], [sceneWidth, sceneHeight]: Point, [x, y, width, height]: readonly [number, number, number, number]) {
  const vertices = outline.map(([left, top]) => {
    const localX = (left / sceneWidth * 100 - x) / width * 100
    const localY = (top / sceneHeight * 100 - y) / height * 100
    return `${localX.toFixed(2)}% ${localY.toFixed(2)}%`
  })
  return `polygon(${vertices.join(', ')})`
}

function guideArtwork(id: GameId) {
  const filename = id === 'word-maze' ? 'guide-word-maze-overhead' : `guide-${id}`
  return `${artwork}/${filename}.webp`
}

function portalPosition(game: Game) {
  const [left, top, width, height] = game.position
  const [mobileLeft, mobileTop, mobileWidth, mobileHeight] = game.portrait
  const interior = doorInteriors[game.id]
  return {
    '--door-left': `${left}%`, '--door-top': `${top}%`, '--door-width': `${width}%`, '--door-height': `${height}%`,
    '--portrait-left': `${mobileLeft}%`, '--portrait-top': `${mobileTop}%`, '--portrait-width': `${mobileWidth}%`, '--portrait-height': `${mobileHeight}%`,
    '--door-shade': portalShade(interior.desktop, [1000, 563], game.position),
    '--portrait-door-shade': portalShade(interior.portrait, [570, 1013], game.portrait),
    '--portal-color': game.color,
  } as CSSProperties
}

function guidePosition(game: Game) {
  const [x, scale, speechSide] = game.guide
  return {
    '--guide-x': `${x}%`, '--guide-scale': scale,
    '--guide-speech-direction': speechSide === 'right' ? 1 : -1,
    '--portal-color': game.color, '--portrait-guide-scale': game.portraitGuide[1],
  } as CSSProperties
}

export default function IdeaPlayground({ onBack, onMaze, onPhrase, onArcade, onBackpack }: IdeaPlaygroundProps) {
  const [selected, setSelected] = useState<GameId | null>(null)
  const sound = useIdeaPlaygroundSound(selected, doorSoundIds)
  const pointerPress = useRef<{ id: GameId; type: string; wasSelected: boolean } | null>(null)
  const warmedGames = useRef(new Set<GameId>())
  const active = games.find(game => game.id === selected)
  const destinations: Record<GameId, () => void> = {
    'phrase-adventure': onPhrase,
    'word-maze': onMaze,
    'river-crossing': () => onArcade('river-crossing'),
    'star-rescue': () => onArcade('star-rescue'),
    'bubble-pop': () => onArcade('bubble-pop'),
  }

  useEffect(() => {
    for (const game of games) {
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = guideArtwork(game.id)
    }
  }, [])

  useEffect(() => {
    if (!selected || warmedGames.current.has(selected)) return
    warmedGames.current.add(selected)
    for (const key of gameArtwork[selected]) {
      const image = new Image()
      image.src = `${artwork}/game-scenes/${key}.webp`
    }
  }, [selected])

  function openGame(game: Game, keyboard: boolean) {
    const press = pointerPress.current
    pointerPress.current = null
    if (!keyboard && press?.id === game.id && press.type !== 'mouse' && !press.wasSelected) {
      setSelected(game.id)
      return
    }
    destinations[game.id]()
  }

  return <section className="idea-playground" aria-labelledby="idea-playground-title"
    onClickCapture={prepareIdeaPlaygroundSound}
    onKeyDown={event => {
      if (event.key === 'Escape') setSelected(null)
      else if (!event.repeat) prepareIdeaPlaygroundSound()
    }}>
    <header className="idea-playground-header">
      <button type="button" aria-label="Back to village" title="Back to Village" onClick={onBack}><ArrowLeft aria-hidden="true" /></button>
      <div className="idea-playground-header-actions">
        <button type="button" aria-label={sound.enabled ? 'Mute door sounds' : 'Enable door sounds'}
          title={sound.enabled ? 'Mute door sounds' : 'Enable door sounds'} onClick={sound.toggle}>
          {sound.enabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
        </button>
        <button type="button" aria-label="My Package" title="My Package" onClick={onBackpack}><Backpack aria-hidden="true" /></button>
      </div>
    </header>
    <h1 id="idea-playground-title">Idea Playground</h1>

    <div className="idea-playground-stage">
      <picture className="idea-playground-scene-art" aria-hidden="true">
        <source media={portraitLayout} srcSet={`${artwork}/hall-integrated-mobile.webp`} />
        <img className="idea-playground-hall" src={`${artwork}/hall-integrated.webp`} alt="" fetchPriority="high" draggable={false} />
      </picture>
      <img className="idea-playground-idle" data-active={Boolean(active)} src={`${artwork}/cagent.webp`} alt="" draggable={false} />

      <nav className="idea-playground-portals" aria-label="Games">
        {games.map(game => {
          const isSelected = selected === game.id
          return <div key={game.id} className="idea-portal" style={portalPosition(game)} data-selected={isSelected}>
            <button
              type="button"
              data-portal={game.id}
              data-selected={isSelected}
              className="idea-portal-button"
              aria-label={game.name}
              aria-description={game.description}
              onPointerEnter={event => { if (event.pointerType === 'mouse') setSelected(game.id) }}
              onPointerLeave={event => {
                if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-visible')) {
                  setSelected(current => current === game.id ? null : current)
                }
              }}
              onPointerDown={event => { pointerPress.current = { id: game.id, type: event.pointerType, wasSelected: isSelected } }}
              onPointerCancel={() => { pointerPress.current = null }}
              onFocus={() => setSelected(game.id)}
              onBlur={() => setSelected(current => current === game.id ? null : current)}
              onClick={event => openGame(game, event.detail === 0)}
            >
              <span className="idea-portal-shade" aria-hidden="true" />
              <span className="idea-portal-name">
                {isSelected ? <>Play {game.name}<ArrowRight size={17} aria-hidden="true" /></> : game.name}
              </span>
            </button>
          </div>
        })}
      </nav>

      {active && <div key={active.id} className="idea-playground-guide" data-game={active.id}
        data-speech-side={active.guide[2]} data-portrait-side={active.portraitGuide[0]}
        style={guidePosition(active)} aria-hidden="true">
        <img className="idea-playground-guide-bear" data-guide-action={active.action} src={guideArtwork(active.id)} alt="" draggable={false} />
        <p className="idea-playground-speech">{active.description}</p>
      </div>}
    </div>
  </section>
}
