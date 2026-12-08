'use client';
import { useEffect, useRef, useState } from 'react';
import { ADVENTURE_TOPICS, adventureTopic, type AdventureTopicId } from '@/lib/adventure-topics';
import type { Story } from '@/lib/types';
import type { AdventureProgress } from '@/lib/adventure-progress';
import AdventureWorks from './adventure-works';

type Feedback = { scores: number[]; comment: string; progress: AdventureProgress };
type StarFlight = { x:number; y:number; dx:number; dy:number };
const dimensions = ['Vocabulary diversity', 'Originality', 'Structure', 'Grammar', 'Educational meaning'];
function BirdFlock({variant}:{variant:string}) {
  return <span className={`adventure-bird-sprite ${variant}`} aria-hidden="true"><svg viewBox="0 0 100 42"><g transform="translate(12 5)"><path className="bird-wing-left" d="M20 14Q11 2 1 5Q8 7 15 16Z"/><path className="bird-wing-right" d="M20 14Q28 2 39 6Q31 7 25 16Z"/><ellipse cx="20" cy="16" rx="4" ry="3"/></g><g transform="translate(52 19) scale(.65)"><path className="bird-wing-left" d="M20 14Q11 2 1 5Q8 7 15 16Z"/><path className="bird-wing-right" d="M20 14Q28 2 39 6Q31 7 25 16Z"/><ellipse cx="20" cy="16" rx="4" ry="3"/></g></svg></span>;
}

export default function AdventureMap({ unlocked, newlyUnlocked, completed, stories, onContinue, onExplore, onResumeDraft, onStartWriting, onFarm }: {
  unlocked: number; newlyUnlocked:number|null; completed: Story | null; stories:Story[];
  onContinue: () => void; onExplore: (id: AdventureTopicId) => void;
  onResumeDraft: (draft: Story) => void;
  onStartWriting: (topic: AdventureTopicId, kind: 'story' | 'drama') => void;
  onFarm: () => void;
}) {
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [viewingTopic, setViewingTopic] = useState<AdventureTopicId | null>(null);
  const [revealing, setRevealing] = useState<number | null>(null);
  const [progress, setProgress] = useState<AdventureProgress>({count:0,totals:[0,0,0,0,0],comment:''});
  const [sparkles, setSparkles] = useState(false);
  const [barWidths,setBarWidths]=useState<number[]|null>(null),[resetBars,setResetBars]=useState(false);
  const [starFlights,setStarFlights]=useState<StarFlight[]>([]);
  const scoreTargets=useRef<(HTMLSpanElement|null)[]>([]),barTargets=useRef<(HTMLDivElement|null)[]>([]);
  const resultVisible=useRef(false), progressUpdated=useRef(false), mounted=useRef(true), initialProgress=useRef<Promise<void>|null>(null);
  const [feedbackState, setFeedbackState] = useState<'loading'|'ready'|'unavailable'>('loading');
  // The next cloud remains in place until the student presses Continue.
  const visibleUnlocked = completed && newlyUnlocked !== null ? newlyUnlocked - 1 : unlocked;
  useEffect(() => { mounted.current=true; initialProgress.current=fetch('/api/adventure-feedback').then(r=>r.ok?r.json():null).then(p=>{if(mounted.current && p && !progressUpdated.current)setProgress(p);}).catch(()=>{});return()=>{mounted.current=false;}; },[]);
  function updateProgress(next:AdventureProgress) {
    progressUpdated.current=true;
    const flights=scoreTargets.current.map((source,i)=>{const target=barTargets.current[i];if(!source||!target)return null;const a=source.getBoundingClientRect(),b=target.getBoundingClientRect();const x=a.left+a.width/2,y=a.top+a.height/2;return{x,y,dx:b.left+b.width*.7-x,dy:b.top+b.height/2-y};}).filter((v):v is StarFlight=>v!==null);
    setStarFlights(flights);
    const arrival=flights.length?1550:450;
    window.setTimeout(()=>{if(mounted.current){setSparkles(true);setBarWidths(next.totals.map((value,i)=>Math.floor(value/2)>Math.floor(progress.totals[i]/2)?100:(value%2)*50));}},arrival);
    window.setTimeout(()=>{if(mounted.current){setResetBars(true);setProgress(next);setBarWidths(null);window.setTimeout(()=>setResetBars(false),80);}},arrival+900);
    window.setTimeout(()=>{if(mounted.current){setSparkles(false);setStarFlights([]);}},arrival+1800);
  }
  useEffect(() => {
    if (!completed) return;
    resultVisible.current=true;
    setFeedback(null); setFeedbackState('loading');
    Promise.resolve(initialProgress.current).then(()=>fetch('/api/adventure-feedback', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({storyId:completed.id})}))
      .then(async response => { if (!response.ok) throw new Error('unavailable'); return response.json(); })
      .then(result => { if (!Array.isArray(result.scores) || result.scores.length !== 5 || result.scores.some((n:unknown) => !Number.isInteger(n) || Number(n)<1 || Number(n)>5) || typeof result.comment !== 'string' || !result.progress) throw new Error('invalid'); if(!mounted.current)return;setFeedback(result); setFeedbackState('ready');if(!resultVisible.current)updateProgress(result.progress); })
      .catch(() => { if(mounted.current)setFeedbackState('unavailable'); });
  }, [completed?.id]);
  useEffect(() => { if (revealing === null) return; const timer = window.setTimeout(() => setRevealing(null), 1200); return () => window.clearTimeout(timer); }, [revealing]);
  const drafts=stories.filter(s=>s.status==='draft'&&adventureTopic(s.canvas?.adventureTopic)).sort((a,b)=>new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime());
  const publishedByTopic = new Map<AdventureTopicId, Story[]>();
  for (const work of stories) {
    const topic = adventureTopic(work.canvas?.adventureTopic);
    if (work.status !== 'published' || !topic) continue;
    const works = publishedByTopic.get(topic.id) ?? [];
    works.push(work);
    publishedByTopic.set(topic.id, works);
  }
  const historyTopic = adventureTopic(viewingTopic);
  const history = historyTopic ? publishedByTopic.get(historyTopic.id) : undefined;
  const historyDraft = historyTopic && drafts.find(draft => draft.canvas.adventureTopic === historyTopic.id);
  return <section className="adventure-world-page">
    <div className="adventure-map-frame">
    <div className="adventure-world" aria-label="Writing adventure map">
      <img src="/adventure/world.webp" alt="An adventure island with a farm and seven writing worlds" />
      <div className="adventure-water-glimmer" aria-hidden="true" />
      <svg className="adventure-nature-motion" viewBox="0 0 1000 563" preserveAspectRatio="none" aria-hidden="true">
        <g className="adventure-wave"><path d="M174 230q9 -4 18 0t18 0 M243 257q9 -4 18 0t18 0 M328 294q8 -4 16 0t16 0"/><path d="M30 290q8 -4 16 0t16 0 M650 430q8 -4 16 0t16 0 M917 215q8 -4 16 0t16 0"/></g>
        <g className="adventure-leaves"><path d="M512 72q8 -12 14 1q-8 8 -14 -1 M547 111q6 -9 12 0q-6 7 -12 0 M755 220q6 -9 12 0q-6 7 -12 0"/></g>
      </svg>
      <BirdFlock variant="bird-flock-one"/><BirdFlock variant="bird-flock-two"/><BirdFlock variant="bird-flock-three"/>
      <span className="adventure-fish-sprite fish-school-one" aria-hidden="true"><img src="/adventure/fish.webp" alt="" /></span>
      <span className="adventure-fish-sprite fish-school-two" aria-hidden="true"><img src="/adventure/fish.webp" alt="" /></span>
      <span className="adventure-fish-sprite fish-school-three" aria-hidden="true"><img src="/adventure/fish.webp" alt="" /></span>
      <span className="adventure-ripple ripple-one" aria-hidden="true"/><span className="adventure-ripple ripple-two" aria-hidden="true"/><span className="adventure-ripple ripple-three" aria-hidden="true"/>
      {ADVENTURE_TOPICS.map((topic, i) => {
        const hasWorks = publishedByTopic.has(topic.id);
        const draft = drafts.find(draft => draft.canvas.adventureTopic === topic.id);
        const action = hasWorks ? 'view past work' : draft ? 'continue writing' : 'open';
        return <div key={topic.id}>
          {(i > visibleUnlocked || revealing === i) && <span className={`adventure-cloud cloud-variation-${i} ${revealing === i ? 'revealing' : ''}`} style={{left:`${topic.viewX}%`,top:`${topic.viewY}%`}} aria-hidden="true" />}
          {i <= visibleUnlocked && <div className="adventure-topic-position" style={{left:`${topic.x}%`,top:`${topic.y}%`}}>
            <button type="button" className="adventure-sign" aria-label={`${topic.name}, ${action}`} onClick={() => {
              if (hasWorks) setViewingTopic(topic.id);
              else if (draft) onResumeDraft(draft);
              else onExplore(topic.id);
            }}>
              {topic.name}
              {hasWorks ? <small className="adventure-draft-badge adventure-published-badge">View past work</small> : draft && <small className="adventure-draft-badge">Continue writing</small>}
            </button>
          </div>}
        </div>;
      })}
      <button type="button" className="adventure-farm-sign adventure-sign" style={{left:'17%',top:'88%'}} onClick={onFarm}>Home</button>
    </div>
    </div>
    <aside className={`adventure-progress ${sparkles?'is-sparkling':''} ${completed||resetBars?'no-entry-animation':''}`} aria-label="Writing progress">
      <div className="adventure-progress-heading"><span aria-hidden="true">✦</span><div><h2>Writing Progress</h2><p>{progress.count ? `${progress.count} ${progress.count === 1 ? 'adventure' : 'adventures'} completed` : 'Your adventure begins!'}</p></div></div>
      <div className="adventure-progress-bars">{dimensions.map((name,i)=><div className="adventure-progress-item" key={name}>
        <div className="adventure-progress-label"><span>{name}</span><b>Lv {Math.floor(progress.totals[i]/2)+1}</b></div>
        <div ref={node=>{barTargets.current[i]=node;}} className="adventure-progress-track" role="progressbar" aria-label={name} aria-valuemin={0} aria-valuemax={2} aria-valuenow={progress.totals[i]%2} aria-valuetext={`Level ${Math.floor(progress.totals[i]/2)+1}`}><span className={`adventure-progress-fill fill-${i}`} style={{width:`${barWidths?.[i]??(progress.totals[i]%2)*50}%`}}/>{sparkles&&<span className="adventure-progress-sparks" aria-hidden="true">★ ✦ ✧</span>}</div>
      </div>)}</div>
      <p className="adventure-progress-caption">Two stars unlock each new level</p>
      <div className="adventure-encouragement"><img src="/adventure/cagent.webp" alt="Cagent"/><div className="adventure-encouragement-bubble"><p>{progress.comment || 'Every story is a new adventure. I can’t wait to see what you create!'}</p></div></div>
    </aside>
    {!completed && historyTopic && history?.length && <AdventureWorks
      key={historyTopic.id}
      topicName={historyTopic.name}
      works={history}
      onResumeDraft={historyDraft ? () => { setViewingTopic(null); onResumeDraft(historyDraft); } : undefined}
      onClose={() => setViewingTopic(null)}
      onStartWriting={kind => { setViewingTopic(null); onStartWriting(historyTopic.id, kind); }}
    />}
    {completed && <div className="adventure-modal-backdrop"><section className="adventure-result" role="dialog" aria-modal="true" aria-labelledby="adventure-result-title">
      <div className="adventure-result-stars" aria-hidden="true">✦ ★ ✦</div><h2 id="adventure-result-title">Adventure complete!</h2><p>{adventureTopic(completed.canvas.adventureTopic)?.name} · {completed.title}</p>
      {feedbackState === 'loading' && <p role="status">Cagent is reading your writing…</p>}
      {feedback && <><div className="adventure-score-list">{dimensions.map((name,i)=><div key={name}><span>{name}</span><span ref={node=>{scoreTargets.current[i]=node;}} aria-label={`${feedback.scores[i]} out of 5 stars`}>{'★'.repeat(feedback.scores[i])}<i>{'☆'.repeat(5-feedback.scores[i])}</i></span></div>)}</div><blockquote>{feedback.comment}</blockquote><small>These stars are Cagent’s suggestions, not a grade.</small></>}
      {feedbackState === 'unavailable' && <p>Your writing is saved. Cagent’s feedback is not available right now.</p>}
      <button className="purple-button" type="button" onClick={()=>{resultVisible.current=false;if(feedback?.progress)updateProgress(feedback.progress);if(newlyUnlocked !== null)setRevealing(newlyUnlocked);onContinue();}}>Continue Adventure →</button>
    </section></div>}
    {starFlights.length>0 && <div className="adventure-star-flights" aria-hidden="true">{starFlights.map((star,i)=><span key={i} className="adventure-flying-star" style={{left:star.x,top:star.y,'--flight-x':`${star.dx}px`,'--flight-y':`${star.dy}px`,'--flight-delay':`${i*.08}s`} as React.CSSProperties}>★<i>✦</i></span>)}</div>}
  </section>;
}
