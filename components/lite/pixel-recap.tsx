'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { adventureTopic, type AdventureTopicId } from '@/lib/adventure-topics';
import { christmasCagent } from '@/lib/cagent-outfit';
import './pixel-recap.css';

export type RecapIdea = { id: string; label: string; type: 'object' | 'setting' | 'goal'; imageUrl: string };
type Props = { topic: AdventureTopicId; ideas: string[]; onContinue: (ideas: RecapIdea[]) => void; onBack?: () => void };

const oceanIdeas: RecapIdea[] = [
  { id: 'coral', label: 'The coral is losing its colour. Who might notice first, and what could they do?', type: 'object', imageUrl: '/adventure/pixel/coral.svg' },
  { id: 'shell', label: 'A shell lies on the sand. Who left it here? Has its pearl been taken?', type: 'object', imageUrl: '/adventure/pixel/shell.svg' },
  { id: 'bottle', label: 'A bottle drifts past the reef. Is there a message inside? Who sent it?', type: 'object', imageUrl: '/adventure/pixel/bottle.svg' },
];

function CagentPortrait() {
  return <svg viewBox={christmasCagent ? '0 -5 32 41' : '0 0 32 36'} aria-hidden="true" shapeRendering="crispEdges">
    <path fill="#694227" d="M4 9h5V5h14v4h5v9h-4v7H8v-7H4z"/>
    <path fill="#f2eddd" d="M6 5h5V2h10v3h5v4h3v12h-5V11H8v10H3V9h3z"/>
    <path fill="#ce8840" d="M8 10h16v13H8z"/>
    <path fill="#f3bc78" d="M10 12h12v9H10z"/>
    <path fill="#3e2b22" d="M11 14h2v2h-2zm8 0h2v2h-2zm-5 4h4v2h-4z"/>
    <path fill={christmasCagent ? '#68162b' : '#16446d'} d="M7 24h18v9H7z"/>
    <path fill={christmasCagent ? '#ae273c' : '#2974a8'} d="M9 25h14v6H9z"/>
    {christmasCagent
      ? <><path fill="#ae273c" d="M8 4V0h3v-3h12v3h4v5H8z"/><path fill="#fff3dc" d="M6 4h19v3H6zM25-2h4v4h-4z"/></>
      : <path fill="#f7dc87" d="M14 27h4v2h-4z"/>}
    <path fill="#694227" d="M8 33h6v3H8zm10 0h6v3h-6z"/>
  </svg>;
}

export default function PixelRecap({ topic, ideas, onContinue, onBack }: Props) {
  const titleId = useId(), introId = useId();
  const panelRef = useRef<HTMLElement>(null), firstRef = useRef<HTMLInputElement>(null), continueRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef(onBack); backRef.current = onBack;
  const [selected, setSelected] = useState<number[]>([]);
  const discoveries = new Set(ideas.map(idea => idea.trim()));
  const choices = topic === 'ocean' ? oceanIdeas.filter(idea => discoveries.has(idea.label)) : ideas.filter(idea => idea.trim()).slice(0, 3).map((label, index) => ({ id: 'discovery-' + index, label, type: 'object' as const, imageUrl: '/adventure/pixel/star.svg' }));
  const selectedIdeas = choices.filter((_, index) => selected.includes(index));

  useEffect(() => {
    (firstRef.current || continueRef.current)?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && backRef.current) { event.preventDefault(); event.stopPropagation(); backRef.current(); return; }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)') || []);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => document.removeEventListener('keydown', handleKey, true);
  }, []);

  return <div className="pixel-recap-overlay">
    <section ref={panelRef} className="pixel-recap" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={introId}>
      <div className="pixel-recap-banner" style={{ backgroundImage: `url('/adventure/scene-${topic}.webp')` }} aria-hidden="true">
        <span className="pixel-recap-badge">✦ IDEA JOURNAL</span><span className="pixel-recap-star pixel-recap-star-one">✧</span><span className="pixel-recap-star pixel-recap-star-two">✦</span><div className="pixel-recap-cagent"><CagentPortrait/></div>
      </div>
      <div className="pixel-recap-content">
        <div className="pixel-recap-kicker">{adventureTopic(topic)?.name || 'YOUR ADVENTURE'} · IDEA JOURNAL</div>
        <h2 id={titleId}>Choose ideas for your story</h2>
        <p id={introId} className="pixel-recap-intro">{choices.length ? 'Choose any ideas you like. Keep your favourite ideas and their pictures for your writing.' : "You haven't opened any idea boxes yet. " + (onBack ? 'Go back to explore, or ' : '') + 'continue and imagine an idea of your own.'}</p>
        {choices.length > 0 && <fieldset className="pixel-recap-ideas"><legend className="pixel-recap-sr">Choose one or more ideas</legend>{choices.map((idea, index) => <label key={idea.label} className={'pixel-recap-choice' + (selected.includes(index) ? ' is-selected' : '')}>
          <input ref={index === 0 ? firstRef : undefined} type="checkbox" checked={selected.includes(index)} onChange={() => setSelected(current => current.includes(index) ? current.filter(n => n !== index) : [...current, index])}/>
          <span className="pixel-recap-image"><img src={idea.imageUrl} alt=""/></span><span className="pixel-recap-question">{idea.label}</span><span className="pixel-recap-check" aria-hidden="true">✓</span>
        </label>)}</fieldset>}
        <div className="pixel-recap-actions">{onBack && <button type="button" className="pixel-recap-back" onClick={onBack}>← Keep exploring</button>}<button type="button" className="pixel-recap-back" onClick={() => onContinue([])}>Skip ideas</button><button type="button" className="pixel-recap-continue" ref={continueRef} onClick={() => onContinue(selectedIdeas)}>Continue to writing <span aria-hidden="true">→</span></button></div>
      </div>
    </section>
  </div>;
}
