'use client';

import { useState } from 'react';
import { ArrowLeft, BookOpen, Feather, GraduationCap, LockKeyhole, MessageCircle, Theater } from 'lucide-react';
import { Modal } from './common';
import type { ReviewItem, WorkItem } from '../stages/user-profile-page';
import './personal-writing-board.css';

type Props = {
  username:string;
  works:WorkItem[];
  reviews:ReviewItem[];
  loading:boolean;
  error:string;
  onBack:()=>void;
  onStart?:()=>void;
  onEdit?:(work:WorkItem)=>void;
  onReview:(review:ReviewItem)=>void;
  activeReview:ReviewItem|null;
  onCloseReview:()=>void;
  onComic:(work:WorkItem)=>void;
};
const labels={story:'Story',drama:'Drama',review:'Book review',letter:'Letter'};
const date=(time:number)=>Number.isFinite(time)&&time>0?new Date(time).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';

export default function PersonalWritingBoard({username,works,reviews,loading,error,onBack,onStart,onEdit,onReview,activeReview,onCloseReview,onComic}:Props){
  const [filter,setFilter]=useState<'all'|'story'|'drama'|'draft'>('all');
  const [mailbox,setMailbox]=useState<'teacher'|'student'>('teacher');
  const [reading,setReading]=useState<WorkItem|null>(null);
  const visible=works.filter(work=>filter==='all'||(filter==='draft'?work.status==='draft':work.type===filter));
  const inbox=reviews.filter(review=>review.reviewerRole===mailbox);
  const unread=(role:string)=>reviews.filter(review=>review.reviewerRole===role&&!review.readAt).length;
  function feedbackCount(work:WorkItem){return reviews.filter(review=>review.storyId===work.id||(!review.storyId&&review.workType===work.type&&review.workTitle===work.title&&review.workContent===work.content)).length;}
  return <section className="personal-board" aria-label="My Writing Board" data-stage="userProfile">
    <div className="personal-board-shell">
      <header className="personal-board-banner">
        <button className="outline-button personal-board-back" type="button" onClick={onBack}><ArrowLeft size={17}/> My Farm</button>
        <div className="personal-board-heading">
          <p><LockKeyhole size={14}/> Your private writing space</p>
          <h1>My Writing Board</h1>
          <div>Welcome, {username}. Revisit your writing and see what readers noticed.</div>
        </div>
        <img src="/cagent-board.webp" alt="" className="personal-board-bear"/>
      </header>
      <div className="personal-board-grid">
        <section className="personal-board-panel" aria-labelledby="personal-shelf-title">
          <div className="personal-board-panel-head">
            <div><p className="personal-board-kicker">YOUR COLLECTION</p><h2 id="personal-shelf-title"><BookOpen size={23}/> My Writing</h2></div>
            {onStart&&<button className="purple-button" type="button" onClick={onStart}><Feather size={17}/> Start writing</button>}
          </div>
          <div className="personal-board-tabs" aria-label="Filter writing">
            {([['all','All writing'],['story','Stories'],['drama','Drama'],['draft','Drafts']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}
          </div>
          {visible.length>0 ? <div className="personal-board-shelf">
            {visible.map(work=>{
              const Icon=work.type==='drama'?Theater:BookOpen;
              const count=feedbackCount(work);
              return <article key={work.id} className={'personal-work-card '+(work.type==='drama'?'personal-work-drama':'')}>
                <div className="personal-work-motif" aria-hidden="true"><Icon size={30}/></div>
                <div className="personal-work-text">
                  <div className="personal-work-meta"><span>{labels[work.type]}</span><span>{work.status==='draft'?'Draft':'Published'}</span>{date(work.timestamp)&&<time dateTime={new Date(work.timestamp).toISOString()}>{date(work.timestamp)}</time>}</div>
                  <h3>{work.title}</h3>
                  <p>{work.content.trim()||'Your ideas are still taking shape.'}</p>
                  {count>0&&<small>{count} piece{count===1?'':'s'} of feedback</small>}
                </div>
                <div className="personal-work-actions">
                  <button className="outline-button" type="button" onClick={()=>setReading(work)}>Read</button>
                  {work.type==='drama'&&work.status!=='draft'&&<button className="outline-button" type="button" onClick={()=>onComic(work)}>View comic</button>}
                  {onEdit&&(work.type==='story'||work.type==='drama')&&<button className="text-button" type="button" onClick={()=>onEdit(work)}>{work.status==='draft'?'Continue writing':'Edit'}</button>}
                </div>
              </article>;
            })}
          </div>:<p className="personal-board-empty">{loading?'Opening your writing board…':error?'Your writing could not be loaded.':filter==='all'?'Your first piece will appear here when you start writing.':'No writing in this section yet.'}</p>}
        </section>
        <section className="personal-board-panel personal-board-mail" aria-labelledby="personal-mail-title">
          <div className="personal-board-panel-head"><div><p className="personal-board-kicker">NOTES FOR YOU</p><h2 id="personal-mail-title"><MessageCircle size={23}/> Feedback</h2></div></div>
          <div className="personal-board-tabs" aria-label="Feedback source">
            <button type="button" aria-pressed={mailbox==='teacher'} onClick={()=>setMailbox('teacher')}><GraduationCap size={17}/> Teacher {unread('teacher')>0&&<b>{unread('teacher')}</b>}</button>
            <button type="button" aria-pressed={mailbox==='student'} onClick={()=>setMailbox('student')}><MessageCircle size={16}/> Peers {unread('student')>0&&<b>{unread('student')}</b>}</button>
          </div>
          {inbox.length>0?<ul className="personal-board-inbox">{inbox.map(review=><li key={review.id}>
            <button type="button" onClick={()=>onReview(review)}>
              <strong>{review.workTitle||'Feedback'}{!review.readAt&&<span className="personal-inbox-new">New</span>}</strong>
              <small>{review.reviewerUsername}{date(review.createdAt)&&` · ${date(review.createdAt)}`}</small>
              <span>{review.content.trim()||`${review.trackedChanges?.length??0} suggested revision(s)`}</span>
            </button>
          </li>)}</ul>:<p className="personal-board-empty">{loading?'Checking feedback…':error?'Feedback could not be loaded.':mailbox==='teacher'?'Teacher feedback will appear here.':'Notes from classmates will appear here.'}</p>}
        </section>
      </div>
      {error&&<p role="status" className="personal-board-empty">{error}</p>}
    </div>
    {reading&&<Modal title={reading.title} onClose={()=>setReading(null)} wide>
      <div className="personal-board-reading">{reading.content||'There is no text here yet.'}</div>
    </Modal>}
    {activeReview&&<Modal title={activeReview.workTitle||'Feedback on your writing'} onClose={onCloseReview} wide>
      <div className="personal-board-review">
        <p className="personal-board-kicker">{activeReview.reviewerRole==='teacher'?'Teacher feedback':'Peer review'} · {activeReview.reviewerUsername}</p>
        {activeReview.content&&<p className="personal-board-reading">{activeReview.content}</p>}
        {activeReview.trackedChanges?.length ? <div className="personal-board-changes">
          <h3>Suggested revisions</h3>
          {activeReview.trackedChanges.map(change=><article key={change.sentenceId}>
            {change.context&&<small>{change.context}</small>}
            <del>{change.original}</del>
            {change.suggestion?<ins>{change.suggestion}</ins>:<em>Suggested removal</em>}
            {change.reason&&<p>{change.reason}</p>}
          </article>)}
        </div>:null}
        {activeReview.workContent&&<details><summary>Writing as reviewed</summary><div className="personal-board-reading">{activeReview.workContent}</div></details>}
      </div>
    </Modal>}
  </section>;
}
