'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { isDrama } from '@/lib/drama';
import type { Story } from '@/lib/types';
import { CanvasView } from './story-canvas';

function SavedComic({ work }: { work: Story }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');
  const comicUrl = '/api/drama-comic/' + encodeURIComponent(work.id);
  const sceneCount = work.canvas?.drama?.scenes?.length;

  return <section aria-label="Drama comic">
    {status === 'loading' && <p role="status">Opening your comic…</p>}
    {status !== 'missing' && <img
      className="drama-comic-image"
      src={comicUrl}
      alt={sceneCount ? `Comic of ${work.title} with ${sceneCount} scenes` : `Comic of ${work.title}`}
      onLoad={() => setStatus('ready')}
      onError={() => setStatus('missing')}
    />}
    {status === 'missing' && <p role="status">The comic is unavailable.</p>}
    {work.content?.trim() && <details className="adventure-work-script" open={status === 'missing'}>
      <summary>Read the script</summary>
      <p className="adventure-work-text">{work.content}</p>
    </details>}
  </section>;
}

function SavedStory({ work }: { work: Story }) {
  const canvas = work.canvas;
  const nodes = Array.isArray(canvas?.nodes) ? canvas.nodes : [];
  const edges = Array.isArray(canvas?.edges) ? canvas.edges : [];
  const content = work.content?.trim() || (Array.isArray(work.sections) ? work.sections.filter(Boolean).join('\n\n') : '');

  return <div className="adventure-story-review">
    <section aria-label="Story Canvas">
      <h4>Story Canvas</h4>
      {nodes.length > 0
        ? <div className="adventure-work-canvas" role="region" aria-label="Saved Story Canvas" tabIndex={0}>
            <CanvasView value={{ ...canvas, nodes, edges }} readOnly />
          </div>
        : <p>No Story Canvas was saved with this story.</p>}
    </section>
    <section className="adventure-work-paper" aria-label="Story text">
      <h4>Story text</h4>
      <p className="adventure-work-text">{content || 'No story text was saved.'}</p>
    </section>
  </div>;
}

export default function AdventureWorks({ topicName, works, onClose, onResumeDraft, onStartWriting }: {
  topicName: string;
  works: Story[];
  onClose: () => void;
  onResumeDraft?: () => void;
  onStartWriting: (kind: 'story' | 'drama') => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const choiceId = useId();
  const [selectedId, setSelectedId] = useState('');
  const [choosingKind, setChoosingKind] = useState(false);
  const ordered = [...works].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const work = ordered.find(item => item.id === selectedId) ?? ordered[0];

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return <dialog ref={dialog} className="adventure-works" aria-labelledby={titleId} onClose={onClose}>
    <header className="adventure-works-header">
      <div>
        <p>{topicName}</p>
        <h2 id={titleId}>My past work</h2>
      </div>
      <button type="button" className="outline-button" aria-label="Back to map" onClick={() => dialog.current?.close()}><X size={20}/></button>
    </header>
    <div className="adventure-works-body">
      <div className="adventure-works-actions">
        {ordered.length > 1 && <label>Choose a work
          <select value={work.id} onChange={event => setSelectedId(event.target.value)}>
            {ordered.map(item => <option key={item.id} value={item.id}>{isDrama(item) ? 'Drama' : 'Story'} · {item.title}</option>)}
          </select>
        </label>}
        {onResumeDraft
          ? <button type="button" className="outline-button" onClick={onResumeDraft}>Continue writing</button>
          : <button type="button" className="outline-button" aria-expanded={choosingKind} aria-controls={choiceId} onClick={() => setChoosingKind(open => !open)}>Write again</button>}
      </div>
      <fieldset id={choiceId} className="adventure-write-again" hidden={!choosingKind}>
        <legend>What would you like to write?</legend>
        <div>
          <button type="button" className="outline-button" onClick={() => onStartWriting('story')}>Story</button>
          <button type="button" className="outline-button" onClick={() => onStartWriting('drama')}>Drama</button>
        </div>
      </fieldset>
      <article key={work.id} className="adventure-work">
        <h3>{work.title}</h3>
        {isDrama(work) ? <SavedComic work={work}/> : <SavedStory work={work}/>}
      </article>
    </div>
  </dialog>;
}
