'use client';

import { useMemo, useRef, useState } from 'react';
import { Check, PencilLine, Sparkles, X } from 'lucide-react';
import { MAX_TRACKED_CHANGES, REVIEW_BATCH_SIZE, reviewSentences, type ReviewSentence, type ReviewWork, type TrackedChange } from '@/lib/teacher-revision';
import TeacherDramaWriting from './teacher-drama-writing';
import TeacherFeedbackInput from './teacher-feedback-input';

type Work = ReviewWork & {id:string; title:string; status:string; updatedAt:string};
type Proposal = TrackedChange & {decision:'pending'|'accepted'|'dismissed'};

export default function TeacherWorkReview({work}:{work:Work}){
  const [mode,setMode]=useState<'overview'|'track'>('overview');
  const [proposals,setProposals]=useState<Record<string,Proposal>>({});
  const [recommendation,setRecommendation]=useState('');
  const [feedback,setFeedback]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const running=useRef(false);
  const [progress,setProgress]=useState(0);
  const [reviewing,setReviewing]=useState(false);
  const [checked,setChecked]=useState(0);
  const [selected,setSelected]=useState<string|null>(null);
  const [manual,setManual]=useState('');
  const sentences=useMemo(()=>reviewSentences(work),[work]);
  const accepted=Object.values(proposals).filter(p=>p.decision==='accepted');
  const scenes=work.canvas?.writingType==='drama'?work.canvas.drama?.scenes:undefined;
  const text=work.content?.trim() || (Array.isArray(work.sections)?work.sections.join('\n\n'):'');

  async function request(action:string,extra:Record<string,unknown>={}){
    const response=await fetch('/api/teacher-dashboard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,storyId:work.id,version:work.updatedAt,...extra})});
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Could not complete this request.');
    return data;
  }
  async function review(){
    if(running.current)return;
    running.current=true;setMode('track');setBusy(true);setReviewing(true);setNotice('');setProgress(checked);
    try{
      // Sequential requests keep the review responsive and avoid sending a whole class's writing at once.
      const stop=Math.min(sentences.length,checked+REVIEW_BATCH_SIZE*4);
      for(let start=checked;start<stop;start+=REVIEW_BATCH_SIZE){
        const next=await request('track',{start});
        if(start===0)setRecommendation(next.recommendation||'');
        setProposals(current=>{
          const merged={...current};
          for(const change of (next.changes||[]) as TrackedChange[]){
            if(!merged[change.sentenceId])merged[change.sentenceId]={...change,decision:'pending'};
          }
          return merged;
        });
        setChecked(Math.min(start+REVIEW_BATCH_SIZE,stop));setProgress(Math.min(start+REVIEW_BATCH_SIZE,stop));
      }
      setNotice(stop<sentences.length?'This batch is ready. Select Review more sentences to continue.':'Review complete. Choose which suggestions to send.');
    }catch(error){setNotice(error instanceof Error?error.message:'Cagent suggestions are unavailable.');}
    finally{running.current=false;setBusy(false);setReviewing(false);}
  }
  async function polish(){
    if(running.current)return;
    running.current=true;setBusy(true);setNotice('');
    try{const data=await request('advice',{mode:'polish',feedback});setRecommendation(data.message||'');}
    catch(error){setNotice(error instanceof Error?error.message:'Could not polish feedback.');}
    finally{running.current=false;setBusy(false);}
  }
  async function submit(){
    if(running.current)return;
    running.current=true;setBusy(true);setNotice('');
    try{
      await request('feedback',{content:feedback,changes:accepted});
      setFeedback('');setProposals({});setSelected(null);setRecommendation('');setChecked(0);setNotice('Feedback sent to the student’s Writing Board.');
    }catch(error){setNotice(error instanceof Error?error.message:'Could not send feedback.');}
    finally{running.current=false;setBusy(false);}
  }
  function decide(proposal:Proposal, decision:Proposal['decision']){
    if(decision==='accepted'&&proposal.decision!=='accepted'&&accepted.length>=MAX_TRACKED_CHANGES){
      setNotice('Send up to 40 tracked changes at a time.');return;
    }
    setProposals(current=>({...current,[proposal.sentenceId]:{...proposal,decision}}));
  }
  function saveManual(sentence:ReviewSentence){
    const suggestion=manual.trim();
    if(!suggestion||suggestion===sentence.text)return;
    decide({sentenceId:sentence.id,original:sentence.text,context:sentence.context,suggestion,reason:'',decision:proposals[sentence.id]?.decision??'pending'},'accepted');
    setSelected(null);
  }

  return <div className="teacher-grid teacher-review-grid">
    <section aria-labelledby="student-writing-title">
      <h2 id="student-writing-title">Student writing</h2>
      <div className="teacher-tabs">
        <button type="button" onClick={()=>setMode('overview')} aria-pressed={mode==='overview'}>Overview</button>
        <button type="button" onClick={()=>setMode('track')} aria-pressed={mode==='track'}>Track Changes{accepted.length>0&&` · ${accepted.length}`}</button>
      </div>
      {mode==='overview' ? (scenes?.length ? <TeacherDramaWriting scenes={scenes} cast={work.characterSnapshots||[]} topicId={work.canvas?.adventureTopic} publishedWorkId={work.status==='published'?work.id:undefined}/>
        : <div className="teacher-review-prose">{text?text.split(/\n\s*\n/).map((paragraph,i)=><p key={i}>{paragraph}</p>):<p>No writing yet.</p>}</div>) :
        <div className="teacher-track-list">
          <p>Review Cagent’s suggestions or add your own. Accepted changes are sent as feedback.</p>
          {sentences.map((sentence,index)=>{
            const proposal=proposals[sentence.id];
            const show=proposal&&proposal.decision!=='dismissed';
            return <article key={sentence.id} className="teacher-track-row" data-state={proposal?.decision}>
              <div className="teacher-track-meta"><span>{sentence.context||`Sentence ${index+1}`}</span><button type="button" aria-label={`Suggest edit for sentence ${index+1}`} onClick={()=>{setManual(show?proposal.suggestion:sentence.text);setSelected(sentence.id);}} disabled={busy}><PencilLine size={16}/> Suggest edit</button></div>
              <p>{show?<del>{sentence.text}</del>:sentence.text}</p>
              {show&&<div className="teacher-track-proposal">
                {proposal.suggestion?<ins>{proposal.suggestion}</ins>:<i>Suggested removal</i>}
                {proposal.reason&&<p>{proposal.reason}</p>}
                <div className="teacher-track-actions">
                  {proposal.decision==='accepted'?<><span><Check size={16}/> Accepted for feedback</span><button type="button" onClick={()=>decide(proposal,'pending')} disabled={busy}>Undo</button></>:
                  <><button type="button" onClick={()=>decide(proposal,'accepted')} disabled={busy}><Check size={16}/> Accept</button><button type="button" onClick={()=>decide(proposal,'dismissed')} disabled={busy}><X size={16}/> Dismiss</button></>}
                </div>
              </div>}
              {selected===sentence.id&&<form onSubmit={event=>{event.preventDefault();saveManual(sentence);}}>
                <label className="teacher-field">Your suggested wording<textarea autoFocus value={manual} maxLength={1500} onChange={e=>setManual(e.target.value)} /></label>
                <div className="teacher-track-actions"><button disabled={busy||!manual.trim()||manual.trim()===sentence.text}>Keep change</button><button type="button" onClick={()=>setSelected(null)}>Cancel</button></div>
              </form>}
              {!show&&proposal?.decision==='dismissed'&&<button type="button" disabled={busy} onClick={()=>decide(proposal,'pending')}>Restore dismissed suggestion</button>}
            </article>;
          })}
        </div>}
    </section>
    <section aria-labelledby="teacher-feedback-title">
      <h2 id="teacher-feedback-title">Teacher feedback</h2>
      <div className="teacher-cagent teacher-review-tools">
        <img src="/cagent-board.webp" alt="Cagent"/>
        <div>
          <button type="button" disabled={busy||!sentences.length} onClick={()=>{if(checked>=sentences.length){setMode('track');setNotice('All sentences have already been reviewed.');}else void review();}}><Sparkles size={16}/> {checked>0&&checked<sentences.length?'Review more sentences':'Help me review'}</button>
          <button type="button" disabled={busy||!feedback.trim()} onClick={()=>void polish()}>Help me polish</button>
        </div>
      </div>
      {reviewing&&<p role="status">Reviewing sentences… {progress}/{sentences.length}</p>}
      {recommendation&&<aside className="teacher-optional-review">
        <strong>Optional recommendation</strong><p>{recommendation}</p>
        <div className="teacher-track-actions"><button type="button" disabled={busy} onClick={()=>{setFeedback(current=>[current.trim(),recommendation].filter(Boolean).join('\n\n').slice(0,6000));setRecommendation('');}}>Add to feedback</button><button type="button" onClick={()=>setRecommendation('')}>Dismiss</button></div>
      </aside>}
      {accepted.length>0&&<p className="teacher-track-count">{accepted.length} accepted change{accepted.length===1?'':'s'} ready to send</p>}
      <TeacherFeedbackInput feedback={feedback} setFeedback={setFeedback} submit={()=>void submit()} canSubmit={!busy&&work.status==='published'&&(Boolean(feedback.trim())||accepted.length>0)} />
      {work.status!=='published'&&<p>Feedback can be sent once this work is published.</p>}
      {notice&&<p role="status" className="teacher-notice">{notice}</p>}
    </section>
  </div>;
}
