'use client'

import { useState } from 'react'
import { ArrowLeft, ArrowRight, Backpack, BookOpen, Check, Copy, Eye, Footprints, Heart, Lightbulb, Link2, MapPin, MessageCircle, Quote, Sparkles } from 'lucide-react'
import { arcadeCardPacks, arcadePhraseCards } from '@/lib/arcade-cards'
import { backpackCardImage, backpackCards, mazeCardPacks, type BackpackCard } from '@/lib/backpack-cards'
import './knowledge-backpack.css'

type KnowledgeBackpackProps = {
  collectedIds: readonly string[]
  onBack: () => void
  onPlay: () => void
  onCopyError?: () => void
}

const cardIcons = {
  Action: Footprints,
  Feeling: Heart,
  'Story link': Link2,
  Senses: Eye,
  Place: MapPin,
  Dialogue: MessageCircle,
  'Story idea': Lightbulb,
  Proverb: Quote,
  Description: Sparkles,
  'Sentence pattern': BookOpen,
}

const packCollections: readonly { id: string; title: string; game?: string; cards: readonly BackpackCard[] }[] = [
  { id: 'phrase-adventure', title: 'Phrase Adventure', cards: arcadePhraseCards },
  ...mazeCardPacks.map(pack => ({ ...pack, game: 'Word Maze' })),
  ...Object.entries(arcadeCardPacks).map(([id, pack]) => ({
    id,
    title: pack.title,
    cards: pack.levels.flatMap<BackpackCard>(level => level),
  })),
]

export default function KnowledgeBackpack({ collectedIds, onBack, onPlay, onCopyError }: KnowledgeBackpackProps) {
  const [copied, setCopied] = useState<BackpackCard['id'] | null>(null)
  const [copyMessage, setCopyMessage] = useState('')
  const collected = new Set(collectedIds)
  const collections = packCollections.map(pack => ({
    ...pack,
    total: pack.cards.length,
    cards: pack.cards.filter(card => collected.has(card.id)),
  })).filter(({ cards }) => cards.length > 0)
  const cardCount = collections.reduce((count, collection) => count + collection.cards.length, 0)

  async function copyPhrase(card: BackpackCard) {
    try {
      await navigator.clipboard.writeText(card.term)
      setCopied(card.id)
      setCopyMessage(`Copied “${card.term}”.`)
    } catch {
      setCopied(null)
      setCopyMessage('Could not copy. You can select the phrase to copy it.')
      onCopyError?.()
    }
  }

  return (
    <section className="knowledge-backpack" aria-labelledby="knowledge-backpack-title">
      <div className="knowledge-backpack-inner">
        <div className="knowledge-backpack-nav">
          {cardCount > 0 && (
            <button type="button" className="knowledge-backpack-play" onClick={onPlay}>
              Idea Playground <ArrowRight size={17} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="knowledge-backpack-back" onClick={onBack}>
            <ArrowLeft size={18} aria-hidden="true" />
            Back
          </button>
        </div>

        <header className="knowledge-backpack-header">
          <div>
            <h1 id="knowledge-backpack-title">My Package</h1>
            <p>Keep the words and phrases you find, then try them in your own writing.</p>
            <span className="knowledge-backpack-count">
              <Backpack size={17} aria-hidden="true" />
              {cardCount} of {backpackCards.length} cards collected
            </span>
          </div>
          <img
            className="knowledge-backpack-cagent"
            src="/student-village/backpack.webp"
            alt=""
            draggable={false}
          />
        </header>

        <p className="knowledge-backpack-status" role="status">{copyMessage}</p>

        {cardCount ? (
          collections.map(({ id, title, game, total, cards }) => (
            <section key={id} className="knowledge-backpack-collection" aria-labelledby={`backpack-collection-${id}`}>
              <div className="knowledge-backpack-collection-heading">
                <div>
                  {game && <p className="knowledge-backpack-game">{game}</p>}
                  <h2 id={`backpack-collection-${id}`}>{title}</h2>
                </div>
                <span>{cards.length} of {total} collected</span>
              </div>
              <ul className="knowledge-backpack-grid">
                {cards.map(card => {
                  const Icon = cardIcons[card.kind]
                  return (
                    <li key={card.id} className="knowledge-backpack-card" data-kind={card.kind}>
                      <img className="knowledge-backpack-art" src={backpackCardImage(card.id)}
                        alt="" width={320} height={320} loading="lazy" decoding="async" draggable={false} />
                      <span className="knowledge-backpack-kind"><Icon size={15} aria-hidden="true" /> {card.kind}</span>
                      <h3>{card.term}</h3>
                      <p>{card.meaning}</p>
                      <p className="knowledge-backpack-example">{card.example}</p>
                      <button
                        type="button"
                        className="knowledge-backpack-copy"
                        onClick={() => void copyPhrase(card)}
                        aria-label={`Copy ${card.term}`}
                      >
                        {copied === card.id
                          ? <><Check size={15} aria-hidden="true" /> Copied</>
                          : <><Copy size={15} aria-hidden="true" /> Copy phrase</>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        ) : (
          <div className="knowledge-backpack-empty">
            <Backpack size={38} aria-hidden="true" />
            <h2>No cards collected yet</h2>
            <p>Collect illustrated cards as you explore Idea Playground.</p>
            <button type="button" className="knowledge-backpack-play" onClick={onPlay}>
              Idea Playground <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
