'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, LoaderCircle, Minus, Plus, Sprout, X } from 'lucide-react';
import { farmReflectionFallback, type FarmGrowthRecord, type FarmReflection } from '@/lib/farm-value-reflection';
import { farmValueLabel, farmValueMeaning } from './farm-values';
import './farm-growth-dialog.css';

type Snapshot = {
  reflection: FarmReflection | null;
  illustration: string;
  illustrationsEnabled: boolean;
  passage: { section: string; text: string } | null;
};

function highlighted(text: string, focus: string) {
  const index = focus ? text.indexOf(focus) : -1;
  if (index < 0) return text;
  return <>{text.slice(0, index)}<mark>{focus}</mark>{text.slice(index + focus.length)}</>;
}

function GrowthMoment({ treeId, index, record }: { treeId: number; index: number; record: FarmGrowthRecord }) {
  const quote = record.triggerSentence?.trim() || record.overallEvidence?.trim() || record.excerpt?.trim() || '';
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [imageState, setImageState] = useState<'idle' | 'busy' | 'ready' | 'failed'>('idle');
  const [textBusy, setTextBusy] = useState(Boolean(quote));
  const [read, setRead] = useState(false);
  const [activeWord, setActiveWord] = useState<string | null>(null);
  const wordDetailId = useId();
  const value = farmValueLabel(treeId);
  const fallback = farmReflectionFallback(treeId, record);
  const reflection = snapshot?.reflection ?? fallback;
  const vocabulary = reflection.vocabulary ?? fallback.vocabulary;
  const selectedWord = vocabulary?.find(word => word.phrase === activeWord);
  const sentenceStarter = selectedWord?.starter ?? fallback.vocabulary?.find(word => word.phrase === activeWord)?.starter;
  const url = `/api/farm-reflection?tree=${treeId}&record=${index}`;
  const passage = snapshot?.passage;

  useEffect(() => {
    const active = new AbortController();
    const options = { signal: active.signal, cache: 'no-store' as const };
    async function illustrate() {
      try {
        const response = await fetch(url + '&action=illustrate', { ...options, method: 'POST' });
        if (!response.ok) throw new Error('Illustration failed');
        if (response.status !== 202) {
          const result = await response.json() as { illustration: 'ready' | 'off' };
          if (!active.signal.aborted) setImageState(result.illustration === 'ready' ? 'ready' : 'idle');
          return;
        }
        // Another tab already started the same image. Wait for its saved result.
        for (let step = 0; step < 30 && !active.signal.aborted; step++) {
          await new Promise(resolve => setTimeout(resolve, 4_000));
          if (active.signal.aborted) return;
          const current = await fetch(url, options);
          if (!current.ok) break;
          const { illustration, illustrationsEnabled }: Snapshot = await current.json();
          if (illustration === 'ready') { setImageState('ready'); return; }
          if (!illustrationsEnabled) { setImageState('idle'); return; }
          if (illustration === 'failed') break;
        }
        throw new Error('Illustration unavailable');
      } catch {
        if (!active.signal.aborted) setImageState('failed');
      }
    }
    async function load() {
      let needsIllustration = false;
      try {
        const response = await fetch(url, options);
        if (!response.ok) return;
        const saved: Snapshot = await response.json();
        if (active.signal.aborted) return;
        setSnapshot(saved);
        if (saved.illustration === 'ready') setImageState('ready');
        needsIllustration = Boolean(quote && saved.illustrationsEnabled && saved.illustration !== 'ready');
        if (needsIllustration) setImageState('busy');
        if (quote && !saved.reflection) {
          setTextBusy(true);
          const result = await fetch(url + '&action=reflect', { ...options, method: 'POST' });
          if (result.ok && result.status !== 202) {
            const updated = await result.json() as { reflection: FarmReflection };
            if (!active.signal.aborted) setSnapshot(current => current && { ...current, reflection: updated.reflection });
          }
        }
      } catch {
        // The saved quote and value-specific exercise stay available.
      } finally {
        if (!active.signal.aborted) {
          setTextBusy(false);
          if (needsIllustration) void illustrate();
        }
      }
    }
    void load();
    return () => active.abort();
  }, [url, quote]);

  return <div className="farm-growth-layout">
    <div className="farm-growth-visual">
      <div className={`farm-growth-illustration ${imageState === 'ready' ? 'has-art' : ''}`}>
        <img
          src={imageState === 'ready' ? url + '&image=1' : '/cagent-director-v2.webp'}
          alt={imageState === 'ready' ? `Cagent illustrates ${value}` : 'Cagent'}
          onError={imageState === 'ready' ? () => setImageState('failed') : undefined}
        />
      </div>
      <p className="farm-growth-speech">{reflection.question}</p>
      {imageState === 'busy' && <p className="farm-growth-drawing" role="status"><LoaderCircle size={19} aria-hidden="true"/> Cagent is drawing your scene…</p>}
      {imageState === 'failed' && <p role="status" className="farm-growth-status">The illustration couldn’t load.</p>}
    </div>
    <div className="farm-growth-writing">
      <div className="farm-growth-source">
        <h3>{record.workTitle}</h3>
        {passage?.section && <span>{passage.section}</span>}
      </div>
      {quote && <div className="farm-growth-quote">
        <h4>{record.triggerSentence ? 'Your words' : 'Saved evidence'}</h4>
        <blockquote>“{highlighted(quote, reflection.focus)}”</blockquote>
      </div>}
      <section>
        <h4>Why it shows {value.toLowerCase()}</h4>
        <p>{reflection.explanation || farmValueMeaning(treeId)}</p>
        {textBusy && <p className="farm-growth-status" role="status">Cagent is reading this moment…</p>}
      </section>
      <section className="farm-growth-exercise">
        <h4>Try it in your next {record.workType === 'drama' ? 'scene' : 'story'}</h4>
        <p>{reflection.practice}</p>
      </section>
      {vocabulary?.length ? <section className="farm-growth-vocabulary">
        <h4>Words to try</h4>
        <div className="farm-growth-word-cards">
          {vocabulary.map(({ phrase }, index) => {
            const expanded = activeWord === phrase;
            const Icon = expanded ? Minus : Plus;
            return <button type="button" key={`${phrase}-${index}`} aria-expanded={expanded} aria-controls={wordDetailId}
              onClick={() => setActiveWord(expanded ? null : phrase)}>
              {phrase}<Icon size={14} aria-hidden="true"/>
            </button>;
          })}
        </div>
        <div id={wordDetailId} className="farm-growth-word-detail" hidden={!selectedWord}>
          {selectedWord && <p>{selectedWord.meaning}</p>}
          {sentenceStarter && <p className="farm-growth-sentence-starter">{sentenceStarter}</p>}
        </div>
      </section> : null}
      {passage && <div>
        <button type="button" className="outline-button" aria-expanded={read} onClick={() => setRead(!read)}>
          <BookOpen size={18}/> {read ? 'Hide passage' : record.workType === 'drama' ? 'Read my scene' : 'Read my story passage'}
        </button>
        {read && <p className="farm-growth-passage">{highlighted(passage.text, quote)}</p>}
      </div>}
    </div>
  </div>;
}

export default function FarmGrowthDialog({ treeId, records, onClose }: {
  treeId: number;
  records: FarmGrowthRecord[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const ordered = records.map((record, index) => ({ record, index })).sort((a, b) => b.record.timestamp - a.record.timestamp);
  const selected = ordered.find(item => item.index === selectedIndex) ?? ordered[0];

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  return <dialog ref={dialog} className="farm-growth-dialog" aria-labelledby={heading} onClose={onClose}>
    <header className="farm-growth-heading">
      <h2 id={heading}><Sprout aria-hidden="true"/> {farmValueLabel(treeId)}</h2>
      <button type="button" className="outline-button" aria-label="Close" onClick={() => dialog.current?.close()}><X size={22}/></button>
    </header>
    <div className="farm-growth-body">
      {ordered.length > 1 && <label className="farm-growth-records">Growth record
        <select value={selected.index} onChange={event => setSelectedIndex(Number(event.target.value))}>
          {ordered.map(({ record, index }) => <option value={index} key={index}>
            {record.workTitle}{record.timestamp ? ` · ${new Date(record.timestamp).toLocaleDateString()}` : ''}
          </option>)}
        </select>
      </label>}
      {selected
        ? <GrowthMoment key={`${treeId}:${selected.index}:${selected.record.timestamp}`} treeId={treeId} {...selected}/>
        : <div className="farm-growth-empty">
            <img src="/cagent-director-v2.webp" alt="Cagent"/>
            <div><p>{farmValueMeaning(treeId)}</p><p>When your writing shows this value, the moment that helped your tree grow will appear here.</p></div>
          </div>}
    </div>
  </dialog>;
}
