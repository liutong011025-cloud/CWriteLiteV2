'use client';
import {useEffect,useMemo,useState} from 'react';
import {ADVENTURE_TOPICS} from '@/lib/adventure-topics';
import type {Character,Story} from '@/lib/types';
import TeacherMapEditor from './teacher-map-editor';
import TeacherWorkReview from './teacher-work-review';
import './teacher-dashboard.css';
type Work={id:string;title:string;status:string;content:string;sections:Story['sections'];canvas:Story['canvas'];characterSnapshots?:Character[];updatedAt:string};
type Student={id:string;username:string;unlocked:number;progress:{count:number;totals:number[]};stories:Work[]};
type Tab='Home'|'Writing Map'|'Students'|'LuminAI Library';
const dimensions=['Vocabulary diversity','Originality','Structure','Grammar','Educational meaning'];
const colors=['#e8c05b','#ab92ce','#8ab98e','#7bb4cc','#d49a85'];
export default function TeacherDashboard({username,onLogout}:{username:string;onLogout:()=>void}){
 const [tab,setTab]=useState<Tab>('Home'),[students,setStudents]=useState<Student[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[selected,setSelected]=useState<string|null>(null),[workId,setWorkId]=useState<string|null>(null),[summary,setSummary]=useState(''),[busy,setBusy]=useState(false),[kind,setKind]=useState<'story'|'drama'>('story');
 useEffect(()=>{fetch('/api/teacher-dashboard').then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setStudents(d.students)}).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[]);
 const student=students.find(s=>s.id===selected),work=student?.stories.find(s=>s.id===workId),works=students.flatMap(s=>s.stories.map(w=>({student:s,work:w}))),published=works.filter(x=>x.work.status==='published');
 const studentsWithoutWorks = students.filter(student => student.stories.length === 0);
 const averages=useMemo(()=>dimensions.map((_,i)=>{const rated=students.filter(s=>s.progress.count>0);return rated.length?rated.reduce((sum,s)=>sum+s.progress.totals[i]/s.progress.count,0)/rated.length:null}),[students]);
 async function requestSummary(){setBusy(true);setError('');try{const r=await fetch('/api/teacher-dashboard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'summary'})});const d=await r.json();if(!r.ok)throw Error(d.error);setSummary(d.message);}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 function open(s:Student,w?:Work){setSelected(s.id);setWorkId(w?.id||null);setTab('Students')}
 return <div className="teacher-studio"><header className="teacher-header"><img src="/cwrite-lite-logo.webp" alt="CWrite lite"/><nav>{(['Home','Writing Map','Students','LuminAI Library'] as Tab[]).map(x=><button key={x} className={tab===x?'active':''} onClick={()=>{setTab(x);setSelected(null);setWorkId(null)}}>{x}</button>)}</nav><span>{username}</span><button onClick={onLogout}>Log out</button></header><main className={tab === 'Writing Map' ? 'teacher-main teacher-main-map' : 'teacher-main'}>{loading?<p>Loading students…</p>:<>
 {tab==='Home'&&<><h1>Classroom overview</h1><p>Explore your students’ writing journeys.</p><div className="teacher-kpis"><div><small>STUDENTS</small><strong>{students.length}</strong></div><div><small>PUBLISHED WORKS</small><strong>{published.length}</strong></div><div><small>STUDENTS WITHOUT WORKS</small><strong>{studentsWithoutWorks.length}</strong></div></div><div className="teacher-grid"><section><h2>Writing adventure</h2><p>The current student map, shown fully unlocked.</p><div className="teacher-map"><img src="/adventure/world.webp" alt="Writing adventure map"/>{ADVENTURE_TOPICS.map(t=><span key={t.id} style={{left:`${t.x}%`,top:`${t.y}%`}}>{t.name}</span>)}</div></section><section><h2>Class writing profile</h2><p>Average of each rated student's Cagent scores.</p>{dimensions.map((d,i)=><div className="teacher-score" key={d}><span>{d}</span><b>{averages[i]===null?'—':averages[i]!.toFixed(1)+' / 5'}</b><div><i style={{background:colors[i],width:`${(averages[i]||0)*20}%`}}/></div></div>)}<div className="teacher-cagent"><img src="/adventure/cagent.webp" alt="Cagent"/><div><p>{summary || "Explore the class results and support every writer’s next step."}</p><button disabled={busy} onClick={()=>void requestSummary()}>Ask Cagent for a class overview</button></div></div></section></div><section aria-labelledby="teacher-students-without-works">
   <div className="teacher-row">
     <h2 id="teacher-students-without-works">Students with no works yet</h2>
     <button onClick={()=>setTab('Students')}>View all students →</button>
   </div>
   {studentsWithoutWorks.length > 0 ? (
     <>
       <p>Showing {Math.min(6,studentsWithoutWorks.length)} of {studentsWithoutWorks.length} students with no saved writing.</p>
       {studentsWithoutWorks.slice(0,6).map(student => (
         <button className="teacher-list teacher-student-row" key={student.id} onClick={()=>open(student)}>
           <span>{student.username}</span><span>No works yet →</span>
         </button>
       ))}
     </>
   ) : <p>No students in this list.</p>}
 </section></>}
 <div hidden={tab!=='Writing Map'}><TeacherMapEditor/></div>
 {tab==='Students'&&!student&&<><h1>Students &amp; progress</h1><p>Select a student to review their writing.</p><section>{students.length?students.map(s=><button className="teacher-list" key={s.id} onClick={()=>open(s)}>{s.username}<span>{s.stories.length} works · {s.progress.count} rated →</span></button>):<p>No student accounts found.</p>}</section></>}
 {tab==='Students'&&student&&!work&&<><button onClick={()=>setSelected(null)}>← Students</button><h1>{student.username}</h1><p>{student.stories.length} works</p><section><h2>Writing</h2>{student.stories.length?student.stories.map(w=><button className="teacher-list" key={w.id} onClick={()=>open(student,w)}>{w.title}<span>{w.status} →</span></button>):<p>No writing yet.</p>}</section></>}
 {tab==='Students'&&student&&work&&<><button onClick={()=>setWorkId(null)}>← {student.username}</button><h1>{work.title}</h1><p>{student.username} · {work.status}</p><TeacherWorkReview key={work.id} work={work}/></>}
 {tab==='LuminAI Library'&&<><h1>LuminAI Library</h1><p>Published student writing</p><div className="teacher-tabs"><button aria-pressed={kind==='story'} onClick={()=>setKind('story')}>Story</button><button aria-pressed={kind==='drama'} onClick={()=>setKind('drama')}>Drama</button></div><section>{published.filter(x=>(x.work.canvas?.writingType==='drama'?'drama':'story')===kind).map(({student:s,work:w})=><button className="teacher-list" key={w.id} onClick={()=>open(s,w)}>{w.title}<span>{s.username} →</span></button>)}</section></>}
 </>}{error&&<p role="status" className="teacher-notice">{error}</p>}</main></div>
}
