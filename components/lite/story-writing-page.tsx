'use client';
import {useEffect, useRef, useState} from 'react';
import {Bold, Check, ChevronRight, Italic, List, Maximize2, Undo2, ArrowRight} from 'lucide-react';
import {toast} from 'sonner';
import type {Story} from '@/lib/types';
import {STAGES, QUESTIONS} from '@/lib/types';
import {sectionSignature} from '@/lib/story-plan';
import {trackProcess} from '@/lib/process-bus';
import {locateInlineHints, type InlineHint} from '@/lib/inline-writing';
import {api, Modal, WoodTitle} from './common';
import {CanvasView} from './story-canvas';
import WritingCoach from './story-advice-coach';
import InlineWriting from './inline-writing';

export default function WritingPage({story,onChange,onCanvas,onFinish,onEvent,onBeforeCheck}:{
  story:Story;onChange:(story:Story)=>void;onCanvas:()=>void;onFinish:()=>void;
  onEvent:(type:string,payload:unknown)=>void;onBeforeCheck:()=>Promise<void>;
}) {
  const [error,setError]=useState(''),[fullCanvas,setFullCanvas]=useState(false),[canvasCollapsed,setCanvasCollapsed]=useState(false);
  const [history,setHistory]=useState<string[]>([]),[advice,setAdvice]=useState(''),[busy,setBusy]=useState(false),[checking,setChecking]=useState(false);
  const [hints,setHints]=useState<InlineHint[]>([]),[inlineView,setInlineView]=useState(false),[approvals,setApprovals]=useState<string[]>(Array(5).fill(''));
  const editor=useRef<HTMLTextAreaElement>(null);
  const requestState=useRef({request:0,inFlight:false,text:'',section:0});
  const i=story.activeSection,text=story.sections[i]||'';
  requestState.current.text=text;requestState.current.section=i;
  const visibleHints=locateInlineHints(text,hints);
  const showingHints=inlineView&&visibleHints.length>0;
  useEffect(()=>{
    let active=true;setApprovals(Array(5).fill(''));
    void api('/api/section-gate?storyId='+encodeURIComponent(story.id)).then(r=>{if(active)setApprovals(r.signatures);}).catch(()=>{});
    return()=>{active=false;};
  },[story.id]);
  useEffect(()=>{
    setHints([]);setInlineView(false);setAdvice('');setBusy(false);setError('');
    requestState.current.request++;requestState.current.inFlight=false;
    return()=>{requestState.current.request++;requestState.current.inFlight=false;};
  },[story.id,i]);

  async function askAdvice(){
    const state=requestState.current;
    if(state.inFlight||checking)return;
    const request=++state.request,snapshot=state.text,section=state.section;
    state.inFlight=true;setBusy(true);
    try{
      await onBeforeCheck();
      if(request!==state.request||state.text!==snapshot||state.section!==section)return;
      const result=await api('/api/inline-feedback',{storyId:story.id,section,text:snapshot});
      if(request!==state.request||state.text!==snapshot||state.section!==section)return;
      const nextHints=locateInlineHints(snapshot,Array.isArray(result.hints)?result.hints:[]);
      setAdvice(String(result.advice||''));setHints(nextHints);setInlineView(nextHints.length>0);
      onEvent('writing_advice_requested',{section,count:nextHints.length});
      trackProcess('RS_AI_OUTPUT_SHOWN',{kind:'writingAdvice',sectionIndex:section,advice:result.advice,hints:nextHints},'system');
    }catch{
      if(request===state.request)toast.info('Cagent’s advice is not available just now. You can keep writing.');
    }finally{
      if(request===state.request){state.inFlight=false;setBusy(false);}
    }
  }
  async function checkPart(target:number){
    requestState.current.request++;requestState.current.inFlight=false;setBusy(false);
    setChecking(true);setError('');
    try{
      await onBeforeCheck();
      const result=await api('/api/section-gate',{storyId:story.id,section:i});
      onEvent('section_check_used',{section:i,pass:result.pass});
      if(!result.pass){
        const question=String(result.question||result.message||'Could you add more detail?');
        setHints([{id:'section-check',kind:'add',anchor:'',question:question.endsWith('?')?question:question.replace(/[.!]+$/,'')+'?',source:'gate'}]);
        setInlineView(true);
      }else{
        setApprovals(a=>a.map((value,j)=>j===i?result.signature:value));
        if(target===5)onFinish();else section(target);
      }
    }catch(e){setError((e as Error).message);}finally{setChecking(false);}
  }
  function isUnlocked(index:number){return index===0||Array.from({length:index},(_,j)=>approvals[j]===sectionSignature(story,j)).every(Boolean);}
  function write(value:string){
    requestState.current.text=value;
    setHints(current=>locateInlineHints(value,current));
    onChange({...story,sections:story.sections.map((s,j)=>j===i?value:s)});
  }
  function section(index:number){setHistory([]);onChange({...story,activeSection:index});onEvent('section_changed',{from:i,to:index});}
  function format(prefix:string,suffix=prefix){
    setInlineView(false);trackProcess('REV_TEXT_FORMAT',{sectionIndex:i,prefix,suffix,beforeText:text});
    const area=editor.current!,start=area.selectionStart,end=area.selectionEnd;
    setHistory(h=>[...h,text]);write(text.slice(0,start)+prefix+text.slice(start,end)+suffix+text.slice(end));
    requestAnimationFrame(()=>{area.focus();area.setSelectionRange(start+prefix.length,end+prefix.length);});
  }
  return <div className="writing-page">
    <div className="writing-top"><div><h1>{story.title==='Untitled adventure'?'Let your story unfold':story.title}</h1></div></div>
    <div className="writing-progress-board"><div className="section-tabs" role="group" aria-label="Writing stages">
      {STAGES.map((stage,j)=><button key={stage} className={j===i?'active':''} disabled={checking||(j>i&&!isUnlocked(j))} onClick={()=>section(j)}><span>{approvals[j]===sectionSignature(story,j)&&j!==i?<Check size={13}/>:j+1}</span>{stage}</button>)}
    </div></div>
    <div className="writing-layout"><section className="writing-editor cream-panel">
      <WoodTitle>{i+1} — {STAGES[i]}</WoodTitle><p>{QUESTIONS[i]}</p>
      <div className="editor-box"><div className="editor-toolbar">
        <button onClick={()=>format('**')} aria-label="Bold"><Bold size={16}/></button>
        <button onClick={()=>format('_')} aria-label="Italic"><Italic size={16}/></button>
        <button onClick={()=>format('\n- ','')} aria-label="Add list"><List size={17}/></button>
        <button disabled={!history.length} onClick={()=>{write(history[history.length-1]);setHistory(h=>h.slice(0,-1));}} data-process-code="REV_TEXT_UNDO" aria-label="Undo insertion"><Undo2 size={16}/></button>
        <span>Write in your own words</span>
      </div>
      {showingHints&&<InlineWriting text={text} hints={visibleHints} onChange={value=>{setHistory(h=>[...h,text]);write(value);}} onDismiss={id=>setHints(current=>current.filter(h=>h.id!==id))} onEdit={()=>{setInlineView(false);requestAnimationFrame(()=>editor.current?.focus());}} onAction={(hint,action)=>onEvent('inline_suggestion_'+action,{section:i,kind:hint.kind,source:hint.source})}/>}
      <textarea ref={editor} aria-label={`Write ${STAGES[i]}`} value={text} hidden={showingHints} disabled={checking} onChange={e=>write(e.target.value)} placeholder="Start writing here…" spellCheck maxLength={30000}/>
      <div className="editor-word-count">{text.trim()?text.trim().split(/\s+/).length:0} words</div></div>
      {error&&<p role="alert" className="error-text">{error}</p>}
      <div className="editor-bottom"><button className="purple-button" disabled={checking} onClick={()=>void checkPart(i+1)}>{checking?'Cagent is reading…':i<4?'Next section':'Review my story'}<ChevronRight size={17}/></button></div>
      <button className="text-button" onClick={onCanvas}>← Back to Story Canvas</button>
    </section><aside className="writing-sidebar">
      <WritingCoach message={advice} busy={busy} disabled={checking} onAsk={()=>void askAdvice()}/>
      <section className="cream-panel canvas-preview"><header><h3>My Story Canvas</h3><div>
        <button className="icon-button" aria-label={canvasCollapsed?'Show story canvas':'Hide story canvas'} onClick={()=>setCanvasCollapsed(v=>!v)}><ChevronRight size={16} style={{transform:canvasCollapsed?'rotate(90deg)':'rotate(-90deg)'}}/></button>
        <button className="icon-button" data-process-code="NAV_CANVAS_VIEW" aria-label="Expand canvas" onClick={()=>setFullCanvas(true)}><Maximize2 size={16}/></button>
      </div></header>{!canvasCollapsed&&<CanvasView value={story.canvas} small/>}
      {!canvasCollapsed&&<button className="tiny-button" onClick={()=>setFullCanvas(true)}><Maximize2 size={14}/>View Full Canvas<ArrowRight size={13}/></button>}</section>
    </aside></div>
    {fullCanvas&&<Modal title="My Story Canvas" wide onClose={()=>setFullCanvas(false)}><CanvasView value={story.canvas}/><button className="outline-button" onClick={onCanvas}>Edit my canvas</button></Modal>}
  </div>;
}
