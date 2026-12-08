'use client';

import { useEffect, useState } from 'react';
import { Check, Download, Pencil, Printer, Theater, X } from 'lucide-react';
import { toast } from 'sonner';
import type { Story } from '@/lib/types';
import { dramaProblems, sceneSettingText, sceneTitle } from '@/lib/drama';
import { FEATURES } from '@/lib/features';
import { Bear } from './common';
import DramaScenePreview from './drama-scene-preview';
import DramaVideoPanel from './drama-video';
export { DramaEditor } from './drama-editor';

export function DramaFinish({story,onBack,onPublish,onRename,publishing}:{story:Story;onBack:()=>Promise<void>;onPublish:()=>Promise<void>;onRename:(title:string)=>Promise<void>;publishing:boolean}) {
    const problems = dramaProblems(story);
    const scenes = story.canvas.drama?.scenes ?? [];
    const published = story.status === 'published';
    const endpoint = '/api/drama-comic/'+encodeURIComponent(story.id);
    const [attempt,setAttempt] = useState(0);
    const [loadedComic,setComic] = useState<{url:string; archived:boolean; title:string}|null>(null);
    const [newTitle,setNewTitle] = useState<string|null>(null);
    const [renaming,setRenaming] = useState(false);
    const title = story.title;
    const comic = loadedComic?.title===title ? loadedComic : null;
    const [failure,setFailure] = useState('');
    const [scriptOpen,setScriptOpen] = useState(false);
    const outdated = published && problems.length>0;

    useEffect(()=>{
        const controller = new AbortController();
        let objectUrl = '';
        async function load() {
            setComic(null);
            setFailure('');
            let archived = published;
            let response = archived ? await fetch(endpoint,{signal:controller.signal}) : null;
            if (archived && response?.status===404 && outdated) {
                if (!controller.signal.aborted) setFailure('This drama was saved before comics were available. Its original scenes and script are below.');
                return;
            }
            if (!response || response.status===404) {
                archived = false;
                response = await fetch(endpoint,{method:'POST',signal:controller.signal});
            }
            if (!response.ok) {
                const data = await response.json().catch(()=>null);
                throw new Error(data?.error || 'The comic could not load. Try again in a moment.');
            }
            const image = await response.blob();
            if (!controller.signal.aborted) {
                objectUrl = URL.createObjectURL(image);
                setComic({url:objectUrl,archived,title});
            }
        }
        void load().catch(err=>{if(!controller.signal.aborted) setFailure(err.message);});
        return () => { controller.abort(); if(objectUrl) URL.revokeObjectURL(objectUrl); };
    },[endpoint,published,outdated,attempt,title]);

    async function saveTitle() {
        const next = newTitle?.trim();
        if (!next || renaming) return;
        if (next===title) { setNewTitle(null); return; }
        setRenaming(true);
        try { await onRename(next); setNewTitle(null); }
        catch (error) { toast.error(error instanceof Error ? error.message : 'Could not change the title. Try again.'); }
        finally { setRenaming(false); }
    }

    function download() {
        const link = document.createElement('a');
        const url = URL.createObjectURL(new Blob([`${story.title}\n\n${story.content}`],{type:'text/plain;charset=utf-8'}));
        link.href=url;
        link.download=`${story.title.trim().slice(0,80)||'My drama'}.txt`;
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url),1000);
    }

    return <div className="finish-page drama-finish">
        <div className="finish-layout">
            <article className="cream-panel story-paper drama-script-paper drama-comic-paper">
                <div className="drama-comic-title">
                    {newTitle!==null ? <form onSubmit={event=>{event.preventDefault();void saveTitle();}} onKeyDown={event=>{if(event.key==='Escape'&&!renaming)setNewTitle(null);}}>
                        <input autoFocus aria-label="Drama title" value={newTitle} onFocus={event=>event.currentTarget.select()} onChange={event=>setNewTitle(event.target.value)} maxLength={120} required disabled={renaming}/>
                        <button type="submit" className="icon-button" aria-label="Save title" title="Save title" disabled={renaming||!newTitle.trim()}><Check size={20}/></button>
                        <button type="button" className="icon-button" aria-label="Cancel title edit" title="Cancel title edit" disabled={renaming} onClick={()=>setNewTitle(null)}><X size={20}/></button>
                    </form> : <><h2>{title}</h2>{!published&&<button type="button" className="icon-button" aria-label="Edit drama title" title="Edit title" disabled={publishing||(!comic&&!failure)} onClick={()=>setNewTitle(title)}><Pencil size={19}/></button>}</>}
                </div>
                <p className="story-byline">{scenes.length} scene{scenes.length===1?'':'s'} · {comic?.archived?'Saved comic':'Comic preview'}</p>
                {comic ? <img className="drama-comic-image" src={comic.url} alt={`Comic of ${story.title}, in ${scenes.length} scenes. The full scene descriptions and dialogue are in the script below.`}/>
                    : failure ? <div className="drama-comic-placeholder"><p role="status">{failure}</p>{!outdated&&<button type="button" className="outline-button" onClick={()=>setAttempt(n=>n+1)}>Try loading the comic again</button>}</div>
                    : <p className="drama-comic-placeholder" role="status">Putting your scenes together…</p>}
                <details open={scriptOpen||Boolean(failure)} onToggle={e=>{if(!failure)setScriptOpen(e.currentTarget.open);}} className="drama-comic-script">
                    <summary>Read the scene descriptions and script</summary>
                    <p className="drama-cast-list"><b>Cast: </b>{story.characterSnapshots.map(c=>c.name).join(', ')}</p>
                    {scenes.map((scene,index)=><section key={scene.id}>
                        <h3>{sceneTitle(index,scene.name)}</h3>
                        {!comic&&<DramaScenePreview scene={scene} characters={story.characterSnapshots} topicId={story.canvas.adventureTopic}/>}
                        {sceneSettingText(scene)&&<p className="drama-script-direction">{sceneSettingText(scene)}</p>}
                        {scene.notes&&<p className="drama-script-direction">[{scene.notes}]</p>}
                        {scene.lines.filter(line=>line.text.trim()).map(line=><p key={line.id} className={line.kind==='action'?'drama-script-direction':'drama-script-dialogue'}>{line.kind==='action'?`[${line.text}]`: <><b>{story.characterSnapshots.find(c=>c.id===line.characterId)?.name}{line.kind==='thought'?' thinks':' says'}: </b>{line.text}</>}</p>)}
                        {scene.sceneDescription?.trim()&&<p className="drama-script-description">{scene.sceneDescription}</p>}
                    </section>)}
                </details>
            </article>
            <aside>
                <Bear variant="review" pose="cagent-celebrate-v2.webp" responsePose="cagent-director-v2.webp" message={comic?.archived?'Your drama comic is saved. Read it aloud and bring your characters to life!':'Look through your comic. Are the scenes in the right order? When you’re happy with it, save it to your writing map.'}/>
                <section className="cream-panel final-check">
                    {!comic?.archived&&problems.map(p=><p className="error-text" key={p}>{p}</p>)}
                    {FEATURES.dramaVideo&&<DramaVideoPanel storyId={story.id}/>}
                    {comic?.archived&&<a className="outline-button" href={endpoint+'?download=1'}><Download size={16}/>Download comic</a>}
                    <button type="button" className="outline-button" onClick={download}><Download size={16}/>Download script</button>
                    <button type="button" className="outline-button" disabled={!comic} onClick={()=>window.print()}><Printer size={16}/>Print comic</button>
                    <button type="button" className="text-button" disabled={publishing} onClick={()=>void onBack().catch(e=>toast.error(e.message))}>← Keep editing</button>
                    {!comic?.archived&&<button type="button" className="purple-button" disabled={!comic||publishing||newTitle!==null||!!problems.length} onClick={()=>void onPublish()}><Theater size={17}/>{publishing?'Saving your drama…':'Save Comic to My Writing Map'}</button>}
                </section>
            </aside>
        </div>
    </div>;
}
