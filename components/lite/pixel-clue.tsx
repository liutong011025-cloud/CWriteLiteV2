'use client';

import { useEffect, useRef } from 'react';
import type { AdventureTopicId } from '@/lib/adventure-topics';
import './pixel-clue.css';

type Props = { topic: AdventureTopicId; clue: string; onContinue: () => void };

/** Small story objects are illustrations, not answers for the student. */
function ClueArt({ topic, clue }: Pick<Props, 'topic' | 'clue'>) {
  const lower = clue.toLowerCase();
  if (topic === 'ocean' && lower.includes('shell')) return <svg viewBox="0 0 40 40" aria-hidden="true" shapeRendering="crispEdges"><path fill="#8e5260" d="M5 22h3v-7h4v-4h5V8h6v3h5v4h4v7h3v7H5z"/><path fill="#ffd6c4" d="M8 22h3v-7h4v-3h10v3h4v7h3v5H8z"/><path fill="#f5a6a4" d="M11 17h3v8h-3zm7-5h3v13h-3zm8 5h3v8h-3z"/><path fill="#fff5d6" d="M16 27h8v3h-8zM20 22h3v3h-3z"/></svg>;
  if (topic === 'ocean' && lower.includes('bottle')) return <svg viewBox="0 0 40 40" aria-hidden="true" shapeRendering="crispEdges"><path fill="#6a5142" d="M16 5h8v4h-8z"/><path fill="#427e83" d="M15 9h10v5h3v3h3v15h-3v3H12v-3H9V17h3v-3h3z"/><path fill="#b6eddf" d="M17 11h6v5h4v3h2v11h-2v3H13v-3h-2V19h2v-3h4z"/><path fill="#fdf4d4" d="M14 21h12v8H14z"/><path fill="#bc8d68" d="M16 23h8v1h-8zm0 3h6v1h-6z"/></svg>;
  if (topic === 'ocean') return <svg viewBox="0 0 40 40" aria-hidden="true" shapeRendering="crispEdges"><path fill="#d8796f" d="M17 31V17h-4v-5h-3V8H7v7h4v5h6V7h4v8h5v-4h4V8h3v7h-4v4h-8v12z"/><path fill="#f9bba1" d="M18 29V10h2v19zm-9-17h3v2H9zm21-2h2v2h-2z"/><path fill="#e9c795" d="M8 30h24v4H8z"/></svg>;
  const icons: Record<Exclude<AdventureTopicId, 'ocean'>, string> = { space: '✦', rainforest: '❀', polar: '❄', wetlands: '≈', winter: '❄', museum: '✧' };
  return <div className="pixel-clue-symbol" aria-hidden="true">{icons[topic as Exclude<AdventureTopicId, 'ocean'>] || '✦'}</div>;
}

function CagentPortrait() {
  return <svg viewBox="0 0 32 36" aria-hidden="true" shapeRendering="crispEdges"><path fill="#694227" d="M4 9h5V5h14v4h5v9h-4v7H8v-7H4z"/><path fill="#f2eddd" d="M6 5h5V2h10v3h5v4h3v12h-5V11H8v10H3V9h3z"/><path fill="#ce8840" d="M8 10h16v13H8z"/><path fill="#f3bc78" d="M10 12h12v9H10z"/><path fill="#3e2b22" d="M11 14h2v2h-2zm8 0h2v2h-2zm-5 4h4v2h-4z"/><path fill="#16446d" d="M7 24h18v9H7z"/><path fill="#2974a8" d="M9 25h14v6H9z"/><path fill="#f7dc87" d="M14 27h4v2h-4z"/><path fill="#694227" d="M8 33h6v3H8zm10 0h6v3h-6z"/></svg>;
}

export default function PixelClue({ topic, clue, onContinue }: Props) {
  const continueRef = useRef<HTMLButtonElement>(null);
  const continueHandler = useRef(onContinue);
  continueHandler.current = onContinue;
  useEffect(() => {
    continueRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); continueHandler.current(); }
      else if (event.key === 'Tab') { event.preventDefault(); continueRef.current?.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, []);
  return <div className="clue-card-overlay">
    <section className="clue-card" role="dialog" aria-modal="true" aria-labelledby="clue-card-heading" aria-describedby="clue-card-text">
      <div className="clue-card-scene" aria-hidden="true" style={{ backgroundImage: `url('/adventure/scene-${topic}.webp')` }}>
        <span className="clue-card-spark clue-card-spark-one">✦</span><span className="clue-card-spark clue-card-spark-two">✧</span>
        <div className="clue-card-illustration"><ClueArt topic={topic} clue={clue}/></div>
        <span className="clue-card-discovery">✦ DISCOVERY!</span>
      </div>
      <div className="clue-card-content">
        <div className="clue-card-speaker"><div className="clue-card-avatar"><CagentPortrait/></div><span>CAGENT</span></div>
        <div className="clue-card-copy"><h3 id="clue-card-heading">What if…</h3><p id="clue-card-text">{clue}</p></div>
        <button ref={continueRef} type="button" onClick={onContinue}>Keep exploring <span aria-hidden="true">→</span></button>
      </div>
    </section>
  </div>;
}
