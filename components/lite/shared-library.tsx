'use client';

import { useEffect, useState } from 'react';
import './shared-library.css';

type Student = { username: string };
type Work = { id:string; title:string; content:string; workType:'story'|'drama'; updatedAt:string; author:string };
type Panel = 'students'|'works'|'reading'|null;

export default function SharedLibrary({onBack}:{onBack:()=>void}) {
  const [panel,setPanel]=useState<Panel>(null);
  const [student,setStudent]=useState<string|null>(null);
  const [students,setStudents]=useState<Student[]>([]);
  const [works,setWorks]=useState<Work[]>([]);
  const [selected,setSelected]=useState<Work|null>(null);
  const [offset,setOffset]=useState(0);
  const [nextOffset,setNextOffset]=useState<number|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);

  useEffect(()=>{
    if(panel!=='students' && panel!=='works')return;
    const controller=new AbortController();
    setLoading(true); setError('');
    const params=new URLSearchParams({view:panel,offset:String(offset)});
    if(panel==='works' && student)params.set('student',student);
    fetch('/api/shared-library?'+params,{cache:'no-store',signal:controller.signal})
      .then(async response=>{const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to load the library.');return data;})
      .then(data=>{if(panel==='students')setStudents(data.students||[]);else setWorks(data.works||[]);setNextOffset(data.nextOffset??null);})
      .catch(e=>{if(e.name!=='AbortError')setError(e.message||'Unable to load the library.');})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[panel,student,offset,retry]);
  useEffect(()=>{if(!panel)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')setPanel(null)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[panel]);
  const startStudents=()=>{setOffset(0);setStudent(null);setPanel('students')};
  const startWorks=(name:string|null)=>{setOffset(0);setStudent(name);setPanel('works')};
  return <section className="shared-library" aria-label="LuminAI Library">
    <div className="shared-library-frame">
      <img className="shared-library-art" src="/shared-library-approved.webp" alt="Cagent welcomes you to a library full of books." />
      <button className="shared-library-hit shared-library-back" type="button" aria-label="Back to My Library" onClick={onBack}/>
      <button className="shared-library-hit shared-library-choose" type="button" aria-label="Choose a student" onClick={startStudents}/>
      <button className="shared-library-hit shared-library-browse" type="button" aria-label="Browse all writing" onClick={()=>startWorks(null)}/>
    </div>
    <nav className="shared-library-mobile" aria-label="Library navigation"><button onClick={onBack}>Back to My Library</button><button onClick={startStudents}>Choose a student</button><button onClick={()=>startWorks(null)}>Browse all</button></nav>
    {panel && <div className="shared-library-overlay" onClick={()=>setPanel(null)}><section className="shared-library-dialog" role="dialog" aria-modal="true" aria-labelledby="shared-library-title" onClick={e=>e.stopPropagation()}>
      <button type="button" className="shared-library-close" aria-label="Close" onClick={()=>setPanel(null)}>×</button>
      {panel==='reading' && selected ? <><button type="button" className="shared-library-return" onClick={()=>setPanel('works')}>← Back to books</button><h2 id="shared-library-title">{selected.title || 'Untitled'}</h2><p className="shared-library-byline">By {selected.author} · {selected.workType==='drama'?'Drama':'Story'}</p><article className="shared-library-reading">{selected.content || 'This writing has no text to display yet.'}</article></> : <>
        <h2 id="shared-library-title">{panel==='students'?'Choose a student':student ? `${student}’s writing`:'Browse all writing'}</h2>
        {panel==='works'&&student&&<button className="shared-library-return" type="button" onClick={startStudents}>← Choose another student</button>}
        {loading ? <p role="status">Opening the library…</p> : error ? <div role="alert"><p>{error}</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Try again</button></div> : panel==='students' ? students.length ? <div className="shared-library-list">{students.map(s=><button type="button" key={s.username} onClick={()=>startWorks(s.username)}><span>📚</span><strong>{s.username}</strong><span>View writing →</span></button>)}</div> : <p>No other students have published writing yet.</p> : works.length ? <div className="shared-library-list">{works.map(work=><button type="button" key={work.id} onClick={()=>{setSelected(work);setPanel('reading')}}><span>📖</span><strong>{work.title||'Untitled'}</strong><span>By {work.author} · {work.workType==='drama'?'Drama':'Story'} →</span></button>)}</div> : <p>No published writing to show yet.</p>}
        {!loading&&!error&&(offset>0||nextOffset!==null)&&<div className="shared-library-pages"><button type="button" disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-24))}>← Previous</button><button type="button" disabled={nextOffset===null} onClick={()=>setOffset(nextOffset!)}>Next →</button></div>}
      </>}
    </section></div>}
  </section>;
}
