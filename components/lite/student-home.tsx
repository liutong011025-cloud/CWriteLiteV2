'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, BookOpen, Compass, Feather, LogOut, MessageCircle, NotebookPen, Volume2, VolumeX } from 'lucide-react'
import { prepareIdeaPlaygroundSound } from '@/hooks/use-idea-playground-sound'
import './student-home.css'

type StudentHomeProps = {
  onGarden: () => void
  onWriting: () => void
  onLibrary: () => void
  onMailbox: () => void
  onJourney: () => void
  onReadShared: () => void
  onPlayground: () => void
  onBackpack: () => void
  draft?: { title: string; open: () => void }
  onLogout: () => void | Promise<void>
}

const MUSIC = '/yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3'

type PlaceId = 'idea' | 'writing' | 'journey' | 'bookshelf' | 'backpack' | 'garden'

type VillagePlace = {
  id: PlaceId
  name: string
  description: string
  area: [left: number, top: number, width: number, height: number]
  sign: [left: number, top: number, width: number, height: number]
  bear: [left: number, top: number, width: number]
  bubble: [left: number, top: number, width: number]
}

const places: VillagePlace[] = [
  { id: 'idea', name: 'Idea Playground', description: 'Choose a game and collect words, expressions and ideas for your writing.', area: [20.5, 13, 18, 23.5], sign: [27.4, 13.7, 10.3, 5.6], bear: [35.4, 29.7, 6.4], bubble: [19.9, 40.7, 15.5] },
  { id: 'writing', name: 'Writing Studio', description: 'Choose a topic, plan your ideas and write your own story or drama.', area: [39.6, 12, 24.4, 58.5], sign: [44.3, 12.8, 14.5, 7.5], bear: [64.2, 47.4, 8.5], bubble: [69.5, 32.1, 16.8] },
  { id: 'journey', name: 'My Journey', description: 'See the pieces you have written and the places you have explored on your writing map.', area: [3, 29, 16.1, 17.8], sign: [6.3, 32.3, 8.7, 5.6], bear: [17.7, 33.6, 7.1], bubble: [4.3, 47.7, 14.8] },
  { id: 'bookshelf', name: 'My Bookshelf', description: 'Open your saved stories and dramas, return to a draft or look back at your writing growth.', area: [9.3, 48.4, 25.4, 45.5], sign: [20.4, 65.2, 11.5, 6.8], bear: [34.4, 70.2, 9.1], bubble: [40.8, 67.5, 16.5] },
  { id: 'backpack', name: 'My Package', description: 'Find the illustrated writing cards you collected in Idea Playground, with meanings and examples.', area: [79.8, 18.8, 16.1, 20.5], sign: [86.8, 19.2, 8.1, 5.6], bear: [76.4, 25.4, 6.3], bubble: [66.4, 40.2, 16.5] },
  { id: 'garden', name: 'Little Garden', description: 'Visit your value garden and see how the values in your writing help your plants grow.', area: [77.4, 45.8, 20.8, 20.5], sign: [85.9, 46.5, 8.3, 5.6], bear: [71, 48.8, 7.8], bubble: [65.7, 65.9, 16.7] },
]

function position([left, top, width, height]: [number, number, number, number?]) {
  return { left: left + '%', top: top + '%', width: width + '%', height: height === undefined ? undefined : height + '%' }
}

export default function StudentHome({ onGarden, onWriting, onLibrary, onMailbox, onJourney, onReadShared, onPlayground, onBackpack, draft, onLogout }: StudentHomeProps) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const mutedRef = useRef(true)
  const [muted, setMuted] = useState(true)
  const [accountOpen, setAccountOpen] = useState(false)
  const [activePlace, setActivePlace] = useState<PlaceId | null>(null)
  const active = places.find(place => place.id === activePlace)
  const openPlayground = () => {
    prepareIdeaPlaygroundSound()
    onPlayground()
  }
  const destinations: Record<PlaceId, () => void> = {
    idea: openPlayground,
    backpack: onBackpack,
    writing: onWriting,
    journey: onJourney,
    bookshelf: onLibrary,
    garden: onGarden,
  }

  useEffect(() => {
    const player = new Audio(MUSIC)
    player.loop = true
    player.volume = 0.3
    audio.current = player
    let savedMuted = false
    try { savedMuted = localStorage.getItem('cwrite-home-muted') === 'true' } catch {}
    mutedRef.current = savedMuted
    setMuted(savedMuted)
    const play = () => { if (!mutedRef.current) void player.play().catch(() => {}) }
    play()
    window.addEventListener('pointerdown', play, { once: true })
    window.addEventListener('keydown', play, { once: true })
    return () => {
      window.removeEventListener('pointerdown', play)
      window.removeEventListener('keydown', play)
      player.pause()
      audio.current = null
    }
  }, [])

  const toggleMusic = () => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    try { localStorage.setItem('cwrite-home-muted', String(next)) } catch {}
    if (next) audio.current?.pause()
    else void audio.current?.play().catch(() => {})
  }

  const steps = [
    { name: 'Find ideas', description: 'Find words and phrases that help your readers picture what happens.', icon: Compass, action: 'Open Idea Playground', open: openPlayground },
    { name: 'Write', description: 'Plan your ideas. Turn them into a story or drama.', icon: Feather, action: 'Open Writing Studio', open: onWriting },
    { name: 'Get feedback & revise', description: 'See what a reader noticed. Choose one thing to make clearer.', icon: MessageCircle, action: 'Open feedback', open: onMailbox },
    { name: 'Share', description: 'Publish from your writing page. Visit the library to read published work.', icon: BookOpen, action: 'Visit LuminAI Library', open: onReadShared },
    { name: 'Reflect', description: 'Look back at your work and choose what to try in your next piece.', icon: NotebookPen, action: 'Open My Bookshelf', open: onLibrary },
  ]

  return <div className="student-home">
    <div className="student-home-scene" onMouseLeave={() => setActivePlace(null)}>
      <img className="student-home-art" src="/student-village/scene.webp" alt="CWrite. Unleash Creativity, Empower Expression." width={1672} height={903} fetchPriority="high" draggable={false} />
      <nav className="student-home-hotspots" aria-label="CWrite village">
        {places.map(place => <button
          type="button"
          key={place.id}
          className="student-home-hotspot"
          style={position(place.area)}
          aria-label={`Go to ${place.name}`}
          aria-description={place.description}
          onMouseEnter={() => setActivePlace(place.id)}
          onFocus={() => setActivePlace(place.id)}
          onBlur={() => setActivePlace(null)}
          onClick={destinations[place.id]}
        />)}
      </nav>

      {active && <>
        <div className="student-home-sign" data-place={active.id} style={position(active.sign)} aria-hidden="true">
          <span>Go to {active.name}</span>
        </div>
        <img className="student-home-bear" src={`/student-village/${active.id}.webp`} alt="" style={position(active.bear)} draggable={false} />
        <p className="student-home-bubble" style={position(active.bubble)} aria-hidden="true">{active.description}</p>
      </>}

      <button className="student-home-mailbox" type="button" onClick={onMailbox}><MessageCircle size={17} aria-hidden="true" /> Feedback</button>
      <button type="button" className="student-home-music" onClick={toggleMusic} aria-label={muted ? 'Turn music on' : 'Turn music off'} title={muted ? 'Turn music on' : 'Turn music off'}>{muted ? <VolumeX/> : <Volume2/>}</button>
      <div className="student-home-account" onKeyDown={event => {
        if (event.key === 'Escape' && accountOpen) {
          setAccountOpen(false)
          event.currentTarget.querySelector('button')?.focus()
        }
      }}>
        <button type="button" className="student-home-account-button" onClick={() => setAccountOpen(open => !open)} aria-label="My account" aria-expanded={accountOpen} />
        {accountOpen && <div className="student-home-menu"><button type="button" onClick={() => { setAccountOpen(false); void onLogout() }}><LogOut size={17} aria-hidden="true" /> Sign out</button></div>}
      </div>
    </div>

    <nav className="student-home-mobile-nav" aria-label="CWrite village">
      {places.map(place => <button key={place.id} type="button" onClick={destinations[place.id]}>{place.name}</button>)}
    </nav>

    <section className="student-home-workshop" aria-labelledby="student-home-title">
      <div className="student-home-workshop-heading">
        <h1 id="student-home-title">Your Writing Workshop</h1>
        {draft
          ? <button className="student-home-continue" type="button" onClick={draft.open}>
            <span><strong>Continue writing</strong><small>{draft.title || 'Untitled draft'}</small></span><ArrowRight size={18} aria-hidden="true" />
          </button>
          : <button className="student-home-continue" type="button" onClick={onWriting}><strong>Start new writing</strong><ArrowRight size={18} aria-hidden="true" /></button>}
      </div>
      <ol className="student-home-steps">
        {steps.map(({ name, description, icon: Icon, action, open }) => <li key={name}>
          <Icon className="student-home-step-icon" size={22} aria-hidden="true" />
          <h2>{name}</h2>
          <p>{description}</p>
          {open && <button type="button" onClick={open}>{action}<ArrowRight size={14} aria-hidden="true" /></button>}
        </li>)}
      </ol>
    </section>
  </div>
}
