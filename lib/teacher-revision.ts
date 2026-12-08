import type { Character, StoryCanvas } from './types';

export type ReviewWork = { content?: string; sections?: unknown; canvas?: StoryCanvas | null; characterSnapshots?: Character[] };
export type ReviewSentence = {id:string; text:string; context:string};
export type ReviewPassage = {label:string; paragraphs:ReviewSentence[][]};
export type TrackedChange = {sentenceId:string; original:string; suggestion:string; reason:string; context:string};
export const MAX_TRACKED_CHANGES=40;
export const REVIEW_BATCH_SIZE=12;

export function reviewPassages(work: ReviewWork): ReviewPassage[] {
    const split = (text:string,key:string,context:string) => text.split(/\n\s*\n/).map((paragraph,p)=>
        paragraph.trim().split(/\n+|(?<=[.!?。！？])\s+/).map((line,i)=>({id:`${key}:${p}:${i}`,text:line.trim(),context})).filter(line=>line.text)
    ).filter(lines=>lines.length);
    const scenes=work.canvas?.writingType==='drama'?work.canvas.drama?.scenes:undefined;
    if(scenes?.length){
        const cast=new Map((work.characterSnapshots||[]).map(c=>[c.id,c.name]));
        return scenes.map((scene,index)=>{
            const label=scene.name?.trim()||`Scene ${index+1}`;
            const notes=[
                {text:scene.sceneDescription||'',context:'Scene description'},
                {text:scene.notes||'',context:'Stage direction'},
                ...(scene.lines||[]).map(line=>({text:line.text,context:line.kind==='action'?'Action':`${cast.get(line.characterId)||'Character'} ${line.kind==='thought'?'thinks':'says'}`})),
            ];
            return {label,paragraphs:notes.flatMap((item,i)=>split(item.text,`scene:${index}:${i}`,`${label} · ${item.context}`))};
        });
    }
    const text=work.content?.trim()||(Array.isArray(work.sections)?work.sections.filter(x=>typeof x==='string').join('\n\n'):'');
    return [{label:'',paragraphs:split(text,'story','')}];
}

export function reviewSentences(work:ReviewWork) {
    return reviewPassages(work).flatMap(passage=>passage.paragraphs.flat());
}

export function trackedChanges(input:unknown, source:ReviewSentence[]):TrackedChange[] {
    if (!Array.isArray(input)) return [];
    const available=new Map(source.map(row=>[row.id,row]));
    const seen=new Set<string>();
    return input.slice(0,MAX_TRACKED_CHANGES).flatMap(row=>{
        if(!row||typeof row.sentenceId!=='string'||typeof row.suggestion!=='string'||seen.has(row.sentenceId))return [];
        const original=available.get(row.sentenceId);
        const suggestion=row.suggestion.trim();
        const reason=typeof row.reason==='string'?row.reason.trim().slice(0,300):'';
        if(!original||original.text.length>1500||suggestion.length>1500||suggestion===original.text||(!suggestion&&!reason))return [];
        seen.add(row.sentenceId);
        return [{sentenceId:original.id,original:original.text,suggestion,reason,context:original.context}];
    });
}
