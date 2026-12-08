'use client';
import { useState } from 'react';
import { applyInlineHint, locateInlineHints, type InlineHint } from '@/lib/inline-writing';

export default function InlineWriting({text,hints,onChange,onDismiss,onEdit,onAction}:{text:string;hints:InlineHint[];onChange:(value:string)=>void;onDismiss:(id:string)=>void;onEdit:()=>void;onAction:(hint:InlineHint,action:'accepted'|'dismissed')=>void}) {
  const [open,setOpen]=useState(''),[values,setValues]=useState<Record<string,string>>({});
  const positions=locateInlineHints(text,hints);let cursor=0;
  function confirm(hint:InlineHint){
    const value=values[hint.id]??((hint.kind==='revise'||hint.kind==='language')?hint.anchor:'');
    const next=applyInlineHint(text,hint,value);
    if(next===null)return;
    onChange(next);onAction(hint,'accepted');onDismiss(hint.id);setOpen('');
  }
  return <div className="inline-writing-preview" aria-label="Your writing with optional Cagent questions">
    {positions.map(hint=>{const before=text.slice(cursor,hint.end);cursor=hint.end;return <span key={hint.id}>
      {before&&<span className="inline-writing-original" onClick={onEdit} title="Click to edit your writing">{before}</span>}
      <span className={`inline-writing-hint hint-${hint.kind}`}>
        <button type="button" className="inline-hint-close" aria-label="Dismiss suggestion" onClick={()=>{onAction(hint,'dismissed');onDismiss(hint.id);}}>×</button>
        <button type="button" className="inline-hint-question" aria-expanded={open===hint.id} onClick={()=>setOpen(open===hint.id?'':hint.id)}>{hint.question}</button>
        {open===hint.id&&<span className="inline-hint-actions">
          {hint.kind!=='delete'&&<textarea aria-label={hint.kind==='add'?'Write an addition':'Edit this excerpt'} value={values[hint.id]??((hint.kind==='revise'||hint.kind==='language')?hint.anchor:'')} onChange={e=>setValues(v=>({...v,[hint.id]:e.target.value}))} placeholder="Write your idea here…" onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();confirm(hint);}}}/>}
          <button type="button" className="inline-hint-confirm" aria-label={hint.kind==='delete'?'Confirm removal':hint.kind==='add'?'Add to my writing':'Apply my edit'} onClick={()=>confirm(hint)}>✓</button>
        </span>}
      </span>
    </span>;})}
    {text.slice(cursor)&&<span className="inline-writing-original" onClick={onEdit} title="Click to edit your writing">{text.slice(cursor)}</span>}
    {!text&&<span className="inline-writing-empty" onClick={onEdit}>Click here to start writing.</span>}
    <button type="button" className="inline-writing-edit" onClick={onEdit}>Edit my writing</button>
  </div>;
}
