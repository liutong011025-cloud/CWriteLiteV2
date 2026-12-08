export type InlineHint = { id:string; kind:'add'|'delete'|'revise'|'language'; anchor:string; question:string; source?:'gate'|'ai' };

/** Hints are safe only when they point to one unambiguous piece of the student's actual text. */
export function locateInlineHints(text:string,hints:InlineHint[]) {
  const positioned=hints.flatMap(h=>{
    if(!h.anchor) return h.source==='gate'?[{...h,start:text.length,end:text.length}]:[];
    const start=text.indexOf(h.anchor);
    if(start<0 || text.indexOf(h.anchor,start+1)!==-1)return [];
    return [{...h,start,end:start+h.anchor.length}];
  }).sort((a,b)=>a.end-b.end);
  return positioned.filter((hint,i)=>!i || hint.start>=positioned[i-1].end);
}

/** Replace only an exact, unique excerpt; a changed draft invalidates the hint. */
export function applyInlineHint(text:string,hint:InlineHint,value='') {
  const found=locateInlineHints(text,[hint])[0];
  if(!found)return null;
  if(hint.kind==='delete')return text.slice(0,found.start)+text.slice(found.end);
  const written=value.trim();if(!written)return null;
  if(hint.kind==='revise'||hint.kind==='language')return text.slice(0,found.start)+written+text.slice(found.end);
  const left=text.slice(0,found.end),right=text.slice(found.end);
  return left+(left && !/\s$/.test(left)?' ':'')+written+(right && !/^\s/.test(right)?' ':'')+right;
}
