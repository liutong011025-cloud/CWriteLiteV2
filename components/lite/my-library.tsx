'use client';

import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { Story } from '@/lib/types';
import { isDrama } from '@/lib/drama';
import './my-library.css';

type Props = { stories: Story[]; mapState?: unknown; onHome:()=>void; onWritingMap:()=>void; onLumina:()=>void; onOpenStory:(story:Story)=>void; onLogout?:()=>void };
const dimensions = ['Vocabulary', 'Ideas', 'Structure', 'Grammar', 'Meaning'];
type Rating = { scores:number[]; comment:string; ratedAt:string; storyUpdatedAt:string };

export default function MyLibrary({ stories, mapState, onHome, onWritingMap, onLumina, onOpenStory, onLogout }:Props) {
  const [kind,setKind] = useState<'story'|'drama'>('story');
  const [dimension,setDimension] = useState(0);
  const [panel,setPanel] = useState<'writing'|'growth'|null>(null);
  const [muted,setMuted] = useState(true);
  const audio = useRef<HTMLAudioElement | null>(null);
  const mutedRef = useRef(true);
  useEffect(()=>{
    const player=new Audio('/yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3');
    player.loop=true;player.volume=.3;audio.current=player;
    let initiallyMuted=false;try{initiallyMuted=localStorage.getItem('cwrite-home-muted')==='true'}catch{}
    mutedRef.current=initiallyMuted;setMuted(initiallyMuted);
    const play=()=>{if(!mutedRef.current)void player.play().catch(()=>{})};
    play();window.addEventListener('pointerdown',play,{once:true});window.addEventListener('keydown',play,{once:true});
    return()=>{window.removeEventListener('pointerdown',play);window.removeEventListener('keydown',play);player.pause();audio.current=null};
  },[]);
  const toggleMusic=()=>{const next=!muted;mutedRef.current=next;setMuted(next);try{localStorage.setItem('cwrite-home-muted',String(next))}catch{} if(next)audio.current?.pause();else void audio.current?.play().catch(()=>{})};
  useEffect(()=>{ if(!panel)return; const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setPanel(null)}; window.addEventListener('keydown',close); return ()=>window.removeEventListener('keydown',close); },[panel]);
  const state = mapState && typeof mapState === 'object' ? mapState as {adventureRatings?:Record<string,Rating>} : {};
  const ratings = Object.entries(state.adventureRatings || {}).flatMap(([id,r]) => {
    const story = stories.find(s => s.id === id);
    return story && r && Array.isArray(r.scores) && r.scores.length === 5 && r.scores.every(n => Number.isFinite(n) && n >= 1 && n <= 5) ? [{story,r}] : [];
  });
  const averages = dimensions.map((_,i)=>ratings.length ? ratings.reduce((sum,x)=>sum+x.r.scores[i],0)/ratings.length : 0);
  const point = (i:number,value:number) => { const a = -Math.PI/2 + i*Math.PI*2/5; return `${100+Math.cos(a)*value*15},${100+Math.sin(a)*value*15}`; };
  const works = stories.filter(s => isDrama(s) === (kind === 'drama')).sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt));
  const openWriting = (type:'story'|'drama')=>{setKind(type);setPanel('writing')};
  return <main className="my-library" aria-label="My Library">
    <div className="my-library-image-frame">
      <img className="my-library-image" src="/my-library-new.webp" alt="A welcoming library with Cagent reading, a door to LuminAI Library, books and a writing growth chart." />
      <button type="button" className="my-library-sound" onClick={toggleMusic} aria-label={muted?'Turn music on':'Turn music off'} title={muted?'Turn music on':'Turn music off'}>{muted?<VolumeX/>:<Volume2/>}</button>
      <button type="button" className="my-library-hotspot my-library-home-hit" onClick={onHome} aria-label="Home" />
      <button type="button" className="my-library-hotspot my-library-lumina-hit" onClick={onLumina} aria-label="Go to LuminAI Library" />
      <button type="button" className="my-library-hotspot my-library-map-hit" onClick={onWritingMap} aria-label="Open my writing map" />
      <button type="button" className="my-library-hotspot my-library-story-hit" onClick={()=>openWriting('story')} aria-label="Show my stories" />
      <button type="button" className="my-library-hotspot my-library-drama-hit" onClick={()=>openWriting('drama')} aria-label="Show my drama writing" />
      <button type="button" className="my-library-hotspot my-library-books-hit" onClick={()=>openWriting('story')} aria-label="Open my writing" />
      <button type="button" className="my-library-hotspot my-library-growth-hit" onClick={()=>setPanel('growth')} aria-label="Open my writing growth" />
      {dimensions.map((name,index)=><button key={name} type="button" className={`my-library-hotspot my-library-dimension-hit my-library-dimension-${index}`} onClick={()=>{setDimension(index);setPanel('growth')}} aria-label={`View ${name} growth and related writing`}/>)}
      <span className="my-library-sample">Example books and chart — select to see yours</span>
    </div>
    <nav className="my-library-mobile-actions" aria-label="Library navigation"><button onClick={onHome}>Home</button><button onClick={onLumina}>Go to LuminAI Library</button><button onClick={onWritingMap}>Writing Map</button><button onClick={()=>openWriting('story')}>My Writing</button><button onClick={()=>setPanel('growth')}>Writing Growth</button><button onClick={toggleMusic}>{muted?'Turn music on':'Turn music off'}</button>{onLogout&&<button onClick={onLogout}>Sign out</button>}</nav>
    {panel && <div className="my-library-overlay" onClick={()=>setPanel(null)}><section className="my-library-dialog" role="dialog" aria-modal="true" aria-labelledby="library-dialog-title" onClick={e=>e.stopPropagation()}>
      <button type="button" className="my-library-close" onClick={()=>setPanel(null)} aria-label="Close">×</button>
      {panel==='writing' ? <><h2 id="library-dialog-title">My Writing</h2><div className="my-library-tabs" role="group" aria-label="Writing type">{(['story','drama'] as const).map(k=><button key={k} aria-pressed={kind===k} onClick={()=>setKind(k)}>{k==='story'?'Story':'Drama'}</button>)}</div>
        {works.length ? <div className="my-library-shelf">{works.map(s=><button className="my-library-book" key={s.id} onClick={()=>onOpenStory(s)}><strong>{s.title || 'Untitled'}</strong><small>{s.status==='draft'?'Continue draft':'Open writing'} →</small></button>)}</div> : <p>Your {kind} writing will appear here. Start a new adventure to fill your shelf!</p>}
      </> : <><h2 id="library-dialog-title">Writing Growth</h2>{ratings.length ? <><p>Cagent feedback across {ratings.length} {ratings.length===1?'piece':'pieces'} of writing</p><div className="my-library-radar"><svg viewBox="0 0 200 200" role="img" aria-label="Average Cagent feedback on five writing dimensions">{[1,2,3,4,5].map(n=><polygon key={n} points={dimensions.map((_,i)=>point(i,n)).join(' ')} fill="none" stroke="#b6a5b1" strokeWidth=".7"/>)}{dimensions.map((_,i)=><line key={i} x1="100" y1="100" x2={point(i,5).split(',')[0]} y2={point(i,5).split(',')[1]} stroke="#b6a5b1" strokeWidth=".7"/>)}<polygon points={averages.map((v,i)=>point(i,v)).join(' ')} fill="#b56fbb" fillOpacity=".45" stroke="#874b8b" strokeWidth="2"/></svg><div className="my-library-dimensions">{dimensions.map((d,i)=><button key={d} aria-pressed={dimension===i} onClick={()=>setDimension(i)}>{d} <b>{averages[i].toFixed(1)}/5</b></button>)}</div></div><p>These are Cagent’s estimates, not grades. Choose a dimension to see its writing.</p><div className="my-library-evidence"><strong>{dimensions[dimension]} in your writing</strong>{ratings.map(({story,r})=><button key={story.id} onClick={()=>onOpenStory(story)}><span>{story.title || 'Untitled'}</span><b>{r.scores[dimension]}/5 →</b></button>)}</div></> : <p>Your writing feedback will appear here after Cagent reviews an adventure.</p>}</>}
    </section></div>}
  </main>;
}
