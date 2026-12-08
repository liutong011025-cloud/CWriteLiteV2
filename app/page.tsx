'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Home, BookOpen, UsersRound, Plus, ChevronRight, ArrowLeft, LogOut, Trash2, Pencil, Check, Map as MapIcon, PackageOpen, Flag, Download } from 'lucide-react';
import { toast } from 'sonner';
import { recoverableView, ScreenBoundary } from '@/components/lite/recoverable-screen';
import LoginPage from '@/components/auth/login-page';
import UserProfilePage from '@/components/stages/user-profile-page';
import UserSettingsPage from '@/components/stages/user-settings-page';
import NavigationPage from '@/components/stages/navigation-page';
import type { User, Character, Story, MapFlagItem } from '@/lib/types';
import { STAGES } from '@/lib/types';
import { editableStory } from '@/lib/story-plan';
import { api, Logo, IdeaPackButton, PortraitCard, WoodTitle, Bear, Modal } from '@/components/lite/common';
import CharacterStudio from '@/components/lite/character-studio';
import PageGuide from '@/components/lite/page-guide';
import PageTransition from '@/components/lite/page-transition';
import DeckCoach from '@/components/lite/deck-coach';
import { characterDeck, packCardKey } from '@/lib/character-library';
import StoryCanvasPage, { CanvasView } from '@/components/lite/story-canvas';
import { Mountain, WritingPage, FinishPage } from '@/components/lite/writing';
import {isDrama,writingType} from '@/lib/drama';
import DiscardDraft from '@/components/lite/discard-draft';
import CharacterPackCard from '@/components/lite/character-pack-card';
import AdventureMap from '@/components/lite/adventure-map';
import InspirationPlatformer from '@/components/lite/inspiration-platformer';
import StudentHome from '@/components/lite/student-home';
import { useIdeaBackpack } from '@/hooks/use-idea-backpack';
import MyLibrary from '@/components/lite/my-library';
import SharedLibrary from '@/components/lite/shared-library';
import { addInspirationCards, inspirationCards, type ChosenIdea } from '@/lib/inspiration-cards';
import TeacherDashboard from '@/components/teacher/teacher-dashboard';
import { adventureTopic, unlockedIndex, type AdventureTopicId } from '@/lib/adventure-topics';
import type { ArcadeGameId } from '@/lib/arcade-cards';
const JourneyMap = recoverableView(() => import('@/components/stages/journey-map'));
const ProcessRecorder = recoverableView(() => import('@/components/lite/process-recorder'), true);
const ProcessControls = recoverableView(() => import('@/components/lite/process-controls'), true);
const DramaEditor=recoverableView(async()=>{const m=await import('@/components/lite/drama');return {default:m.DramaEditor};});
const DramaFinish=recoverableView(async()=>{const m=await import('@/components/lite/drama');return {default:m.DramaFinish};});
const IdeaPlayground = recoverableView(() => import('@/components/lite/idea-playground'));
const WordMaze = recoverableView(() => import('@/components/lite/word-maze'));
const ArcadePlayground = recoverableView(() => import('@/components/lite/arcade/arcade-playground'));
const KnowledgeBackpack = recoverableView(() => import('@/components/lite/knowledge-backpack'));
type Screen = 'login' | 'home' | 'library' | 'shared-library' | 'library-map' | 'mailbox' | 'farm' | 'map' | 'explore' | 'characters' | 'studio' | 'detail' | 'canvas' | 'mountain' | 'write' | 'finish' | 'stories' | 'pack' | 'settings' | 'visits' | 'otherFarm' | 'teacher' | 'drama-scenes' | 'drama-write' | 'drama-finish' | 'idea-playground' | 'phrase-adventure' | 'word-maze' | 'knowledge-backpack' | ArcadeGameId;
type BackpackReturn = 'home' | 'idea-playground' | 'word-maze' | ArcadeGameId;
function isArcadeGame(screen: Screen): screen is ArcadeGameId {
    return screen === 'river-crossing' || screen === 'star-rescue' || screen === 'bubble-pop';
}
type Chapter = {
    mapImageUrl: string;
    mapFlags: MapFlagItem[];
    currentPin: {
        x: number;
        y: number;
    } | null;
};
type MapState = {
    activeChapterIndex: number;
    chapters: Chapter[];
    adventureUnlocked?: number;
};
const blankChapter = (i = 0): Chapter => ({ mapImageUrl: i ? '/secondmap.webp' : '/firstmap.webp', mapFlags: [], currentPin: null });
const initialMap: MapState = { activeChapterIndex: 0, chapters: [blankChapter()] };
export default function Page() {
    const [user, setUser] = useState<User | null>(null), [screen, setScreen] = useState<Screen>('login'), [loading, setLoading] = useState(true), [characters, setCharacters] = useState<Character[]>([]), [stories, setStories] = useState<Story[]>([]), [story, setStory] = useState<Story | null>(null), [editing, setEditing] = useState<Character | undefined>(), [detail, setDetail] = useState<Character | null>(null), [chosen, setChosen] = useState<string[]>([]), [profile, setProfile] = useState<any>({}), [mapState, setMapState] = useState<MapState>(initialMap), [saveStatus, setSaveStatus] = useState(''), [publishing, setPublishing] = useState(false), [confirmDelete, setConfirmDelete] = useState<Character | null>(null), [users, setUsers] = useState<any[]>([]), [other, setOther] = useState(''), [vocabUser, setVocabUser] = useState(''), [vocab, setVocab] = useState(''), [pack, setPack] = useState(false), [mapBusy, setMapBusy] = useState(false);
    const [packChosen,setPackChosen]=useState<string[]>([]);
    const [adventureComplete,setAdventureComplete]=useState<Story|null>(null);
    const [newAdventureUnlock,setNewAdventureUnlock]=useState<number|null>(null);
    const [exploreTopic,setExploreTopic]=useState<AdventureTopicId | null>(null);
    const [libraryChapter,setLibraryChapter]=useState(0);
    const [backpackReturn, setBackpackReturn] = useState<BackpackReturn>('home');
    const arcadeGame = isArcadeGame(screen) ? screen
        : screen === 'knowledge-backpack' && isArcadeGame(backpackReturn) ? backpackReturn : null;
    const inIdeaPlayground = screen === 'idea-playground' || screen === 'word-maze' || screen === 'phrase-adventure'
        || screen === 'knowledge-backpack' || arcadeGame !== null;
    const ideaBackpack = useIdeaBackpack(user?.role === 'student' ? user.id : null, inIdeaPlayground);
    const packScroller=useRef<HTMLDivElement>(null);
    const [creatingPin,setCreatingPin]=useState<{x:number;y:number;kind:'story'|'drama'}|null>(null);
    const creatingStory=useRef(false);
    const [pageTransition,setPageTransition]=useState('');
    const changingPage=useRef<Promise<void>|null>(null);
    const saving=useRef(false), queuedSaves=useRef(new Map<string,Story>());
    const [characterDeleteBusy,setCharacterDeleteBusy]=useState(false);
    const deletingCharacter=useRef(false);
    const [growthTrees,setGrowthTrees]=useState<number[]>([]);
    const profileGrowthRevision=useRef(0);
    const finishGrowthAnimation=useCallback(()=>setGrowthTrees([]),[]);
    const packDeck = characterDeck(characters, chosen);
    const deck = characterDeck([...characters,...(story?.characterSnapshots||[]).filter(saved=>!characters.some(c=>c.id===saved.id))], chosen);
    const storyDeck = deck.filter(c=>chosen.includes(c.id));
    const latest = useRef<Story | null>(null), pending = useRef<ReturnType<typeof setTimeout> | null>(null), queue = useRef(Promise.resolve()), mapRef = useRef(mapState);
    const chapter = mapState.chapters[mapState.activeChapterIndex] || blankChapter();
    const libraryMapChapter = mapState.chapters[libraryChapter] || blankChapter();
    const [studioReturn,setStudioReturn]=useState<'characters'|'drama-scenes'|'drama-write'>('characters');
    const [discardDraft,setDiscardDraft]=useState<Story|null>(null),[discardBusy,setDiscardBusy]=useState(false),[growthRetry,setGrowthRetry]=useState<string|null>(null),[growthBusy,setGrowthBusy]=useState(false);
    const refresh = useCallback(async () => { const growthRevision=profileGrowthRevision.current; const data = await api('/api/data'); setUser(data.user); setCharacters(data.characters); setStories(data.stories);
    // A farm read started before growth must not replace the newly grown trees.
    if(growthRevision===profileGrowthRevision.current)setProfile(data.profile || {}); if (data.mapState && typeof data.mapState === 'object') {
        const nextMap = {...initialMap, ...data.mapState, chapters: data.mapState.chapters?.length ? data.mapState.chapters : initialMap.chapters};
        setMapState(nextMap);
        mapRef.current = nextMap;
    } return data; }, []);
    useEffect(() => { api('/api/auth').then(async (d) => { if (d.user) {
        await refresh();
        setScreen('home');
    } }).catch(() => toast.error('Could not connect. Please refresh.')).finally(() => setLoading(false)); }, [refresh]);
    function save(s: Story) {
        setSaveStatus('Saving…');
        // While a request runs, keep the newest draft instead of queuing every older snapshot.
        queuedSaves.current.set(s.id,s);
        if(saving.current)return queue.current;
        saving.current=true;
        const operation=(async()=>{
            try {
                while(queuedSaves.current.size){
                    const [id,next]=queuedSaves.current.entries().next().value!;
                    queuedSaves.current.delete(id);
                    try {
                        const data=await api('/api/data',{action:'saveStory',story:next});
                        setStories(items=>[data.story,...items.filter(x=>x.id!==id)]);
                    } catch(error) {
                        if(!queuedSaves.current.has(id))queuedSaves.current.set(id,next);
                        throw error;
                    }
                }
                setSaveStatus('Saved');
            } catch(error) {
                setSaveStatus('Not saved — retry');toast.error((error as Error).message);
                throw error;
            } finally { saving.current=false; }
        })();
        queue.current=operation;void operation.catch(()=>{});
        return operation;
    }
    function update(s: Story) { s = editableStory(latest.current,s); latest.current = s; setStory(s); if (pending.current)
        clearTimeout(pending.current); pending.current = setTimeout(() => { void save(s); pending.current = null; }, 800); }
    async function flush() { if (pending.current) {
        clearTimeout(pending.current);
        pending.current = null;
        if (latest.current)
            await save(latest.current);
    } await queue.current; }
    useEffect(() => { const listener = (e: BeforeUnloadEvent) => { if (pending.current || saveStatus === 'Saving…' || saveStatus.startsWith('Not saved')) {
        e.preventDefault();
        e.returnValue = '';
    } }; window.addEventListener('beforeunload', listener); return () => window.removeEventListener('beforeunload', listener); }, [saveStatus]);
    useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [screen]);
    function changePage(message:string,action:()=>Promise<void>) {
        if(changingPage.current)return changingPage.current;
        const focused=document.activeElement instanceof HTMLElement?document.activeElement:null;
        setPageTransition(message);
        const operation=Promise.resolve().then(action).finally(()=>{
            changingPage.current=null;setPageTransition('');
            requestAnimationFrame(()=>{if(focused?.isConnected)focused.focus();});
        });
        changingPage.current=operation;
        return operation;
    }
    async function go(to: Screen) {
        if(to===screen)return;
        try { await changePage('Saving and opening your page…',async()=>{
            await flush();setScreen(to);
            if(['home','farm','library','library-map','mailbox','stories','map'].includes(to))void refresh().catch(()=>{});
        }); } catch { /* The save status already offers Retry; keep the current draft open. */ }
    }
    function event(type: string, payload: unknown) { void api('/api/data', { action: 'event', storyId: story?.id, type, payload }).catch(() => { }); }
    async function saveMap(next: MapState) { mapRef.current = next; setMapState(next); const result=await api('/api/data', { action: 'saveMap', state: next }); if(result.mapState){mapRef.current=result.mapState;setMapState(result.mapState);} }
    async function deleteCharacter(){
        if(!confirmDelete||deletingCharacter.current)return;
        const target=confirmDelete;deletingCharacter.current=true;setCharacterDeleteBusy(true);
        try{
            await flush();
            await api('/api/data',{action:'deleteCharacter',id:target.id});
            setCharacters(cards=>cards.filter(card=>card.id!==target.id));
            setChosen(ids=>ids.filter(id=>id!==target.id||latest.current?.characterIds.includes(id)));
            setConfirmDelete(null);
            if(screen==='detail'){setDetail(null);setScreen('characters');}
            toast.success(`${target.name} was removed from your character pack. Saved writing keeps its character.`);
        }catch(error){toast.error((error as Error).message);}finally{deletingCharacter.current=false;setCharacterDeleteBusy(false);}
    }
    async function newStory(pin?: {
        x: number;
        y: number;
    }, kind:'story'|'drama'='story', topic?:AdventureTopicId, inspirationIdeas?:ChosenIdea[], chapterIndex=mapState.activeChapterIndex) { if(creatingStory.current||changingPage.current)return; creatingStory.current=true; setCreatingPin({...pin||chapter.currentPin||{x:50,y:50},kind}); try { await changePage(`Starting your ${kind}…`,async()=>{await flush(); const r = await api('/api/data', { action: 'newStory', writingType:kind, pin: pin || chapter.currentPin, chapterIndex, adventureTopic:topic, inspirationIdeas }); latest.current = r.story; setStory(r.story); setChosen([]); setStudioReturn('characters'); setScreen(kind==='drama'?'drama-scenes':'characters'); setSaveStatus('Saved'); setStories(s => [r.story, ...s]);}); }catch(e){toast.error((e as Error).message);}finally{creatingStory.current=false;setCreatingPin(null);} }
    function openStory(s: Story) { s={...s,characterIds:Array.isArray(s.characterIds)?s.characterIds:[]}; latest.current = s; setStory(s); setChosen(s.characterIds); setStudioReturn('characters'); setScreen((isDrama(s) ? (s.stage==='drama-finish'?'drama-finish':'drama-scenes') : (s.stage === 'characters' ? 'characters' : ['canvas', 'mountain', 'write', 'finish'].includes(s.stage) ? s.stage : 'write')) as Screen); }
    async function finishExploration(kind:'story'|'drama',ideas:ChosenIdea[]) {
        if(!exploreTopic||changingPage.current)return;
        const draft=stories.filter(s=>s.status==='draft'&&s.canvas?.adventureTopic===exploreTopic&&writingType(s)===kind).sort((a,b)=>new Date(b.updatedAt).getTime()-new Date(a.updatedAt).getTime())[0];
        if(!draft){await newStory(undefined,kind,exploreTopic,ideas);return;}
        try {await changePage('Saving your ideas…',async()=>{
            await flush();
            let next=draft;
            if(ideas.length){
                if(kind==='story')next={...draft,canvas:addInspirationCards(draft.canvas,ideas)};
                else {const additions=inspirationCards(exploreTopic,ideas).map(card=>card.details||'').filter(Boolean);const existing=(draft.canvas.inspiration||'').split('\n').filter(Boolean);next={...draft,canvas:{...draft.canvas,inspiration:[...new Set([...existing,...additions])].join('\n').slice(0,1000)}};}
                await save(next);
            }
            openStory(next);
        });}catch(error){toast.error((error as Error).message);}
    }
    async function deleteDraft() {
        if(!discardDraft||discardBusy)return;
        const target=discardDraft;setDiscardBusy(true);
        try {
            await flush();
            const result=await api('/api/data',{action:'deleteStory',id:target.id,expectedUpdatedAt:target.updatedAt});
            setStories(items=>items.filter(item=>item.id!==target.id));
            if(result.mapState?.chapters?.length){mapRef.current=result.mapState;setMapState(result.mapState);}
            if(latest.current?.id===target.id){latest.current=null;setStory(null);setChosen([]);setSaveStatus('');}
            setDiscardDraft(null);toast.success('Your unfinished writing was deleted.');
        }catch(e){
            toast.error((e as Error).message);
            try {const data=await refresh();setDiscardDraft(data.stories.find((item:Story)=>item.id===target.id&&item.status==='draft')||null);}catch{}
        }finally{setDiscardBusy(false);}
    }
    async function toStage(stage: Screen, propagateError = false) { if (!latest.current)
        return; try { await changePage('Saving and opening your page…',async()=>{const s = { ...latest.current!, stage }; update(s); await flush(); setScreen(stage);}); } catch (error) { if(propagateError)throw error; /* Keep editing when the save could not finish. */ } }
    function toggle(id: string) { const card=characters.find(c=>c.id===id); const aliases=card?characters.filter(c=>packCardKey(c)===packCardKey(card)).map(c=>c.id):[id]; const remaining=chosen.filter(x=>!aliases.includes(x)); const ids = chosen.includes(id) ? remaining : [...remaining, id]; setChosen(ids); if (story && story.status !== 'published') {
        update({ ...story, characterIds: ids, characterSnapshots: ids.map(x => story.characterSnapshots.find(c => c.id === x) || characters.find(c => c.id === x)!).filter(Boolean) });
    } }
    function confirmPack(){
        const ids=packChosen.filter(id=>characters.some(c=>c.id===id)||latest.current?.characterSnapshots.some(c=>c.id===id));
        setChosen(ids);
        const current=latest.current;
        if(current&&current.status!=='published')update({...current,characterIds:ids,characterSnapshots:ids.map(id=>current.characterSnapshots.find(c=>c.id===id)||characters.find(c=>c.id===id)!).filter(Boolean)});
        setPack(false);
    }
    function togglePack(id:string){
        const card=characters.find(c=>c.id===id);const aliases=card?characters.filter(c=>packCardKey(c)===packCardKey(card)).map(c=>c.id):[id];
        setPackChosen(previous=>{const remaining=previous.filter(x=>!aliases.includes(x));return previous.includes(id)?remaining:[...remaining,id];});
    }
    async function startCanvas() { try { await changePage('Saving and opening your Story Canvas…',async()=>{
        let s = story;
        if (!s || s.status === 'published') {
            const r = await api('/api/data', { action: 'newStory', pin: chapter.currentPin, chapterIndex: mapState.activeChapterIndex });
            s = r.story;
        }
        const snapshots = characterDeck(chosen.map(id => s!.characterSnapshots.find(c => c.id === id) || characters.find(c => c.id === id)!).filter(Boolean));
        const castIds = snapshots.map(c=>c.id);
        const old = s!.canvas;
        const nodes = old.nodes.filter(n=>n.type!=='character'||castIds.includes(n.characterId||''));
        snapshots.forEach((c, i) => { if (!nodes.some(n => n.characterId === c.id))
            nodes.push({ id: crypto.randomUUID(), type: 'character', label: c.name, imageUrl: c.imageUrl, characterId: c.id, details: c.traits, x: 80 + (i % 4) * 200, y: 70 + Math.floor(i / 4) * 210 }); });
        const nodeIds = new Set(nodes.map(n=>n.id));
        const next = { ...s!, stage: 'canvas', characterIds: castIds, characterSnapshots: snapshots, canvas: { ...old, nodes, edges: old.edges.filter(e=>nodeIds.has(e.source)&&nodeIds.has(e.target)) } };
        setChosen(castIds);
        update(next);
        await flush();
        setScreen('canvas');
    });
    }
    catch (e) {
        toast.error((e as Error).message);
    } }
    async function savedCharacter(c: Character) { setCharacters(cs => [c, ...cs.filter(x => x.id !== c.id)]); setDetail(c); setScreen('detail'); setEditing(undefined); toast.success(`${c.name} is saved in your character deck.`); }
    const resume = stories.find(s => s.status === 'draft' && s.chapterIndex === mapState.activeChapterIndex);
    async function renameDramaTitle(title: string) {
        await changePage('Updating your drama title…',async()=>{
            await flush();
            const current=latest.current;
            if(!current||!isDrama(current)||current.status==='published'||current.stage!=='drama-finish')
                throw new Error('Open an unfinished drama to change its title.');
            const {story:saved}=await api('/api/data',{action:'saveStory',story:{...current,title}});
            latest.current=saved;
            setStory(saved);
            setStories(items=>[saved,...items.filter(item=>item.id!==saved.id)]);
            setSaveStatus('Saved');
        });
    }
    async function publish() { if (!story||changingPage.current)
        return; setPublishing(true); try { await changePage('Saving your finished writing…',async()=>{
        await flush();
        const result=await api('/api/data',{action:'saveStory',story:{...latest.current,status:'published',stage:isDrama(story)?'drama-finish':'finish'}});
        const s=result.story as Story;
        latest.current=s;setStory(s);setStories(items=>[s,...items.filter(x=>x.id!==s.id)]);setSaveStatus('Saved');
        if(result.mapState){const before=unlockedIndex(mapRef.current.adventureUnlocked),after=unlockedIndex(result.mapState.adventureUnlocked);setNewAdventureUnlock(after>before?after:null);mapRef.current=result.mapState;setMapState(result.mapState);}
        if(adventureTopic(s.canvas?.adventureTopic))setAdventureComplete(s);
        setScreen('map');
        toast.success(`Your ${writingType(s)} is saved on your map.`);
        void requestGrowth(s.id);
    });
    }
    catch (e) {
        toast.error((e as Error).message);
    }
    finally {
        setPublishing(false);
    } }
    async function requestGrowth(storyId: string) { setGrowthBusy(true); try {
        const result = await api('/api/ai', { kind: 'growth', storyId });
        if (result.growthStatus === 'pending') setGrowthRetry(storyId);
        else { setGrowthRetry(null); if(result.grownTreeIds?.length)setGrowthTrees(ids=>[...new Set([...ids,...result.grownTreeIds])]); if(result.profile){profileGrowthRevision.current++;setProfile(result.profile);} }
    } catch { setGrowthRetry(storyId); }
    finally { setGrowthBusy(false); } }
    async function updateMapArt(s: Story) { setMapBusy(true); try {
        const r = await api('/api/map-update', { storyId: s.id });
        if (r.mapState?.chapters?.length) { mapRef.current = r.mapState; setMapState(r.mapState); }
        if(r.error||r.previewArt?.source==='fal'&&!r.previewArt.backgroundRemoved)toast.info(r.message||'Your transparent map picture is being made. Check again shortly.');
        else if (r.previewArt) toast.success(r.previewArt.source==='local-preview' ? 'Local preview: example picture shown. No AI image was generated.' : r.reused ? 'Saved picture shown. No new AI request needed.' : 'Your writing map has a new illustration.');
        else toast.info(r.message || 'Story saved. Map illustration could not update; you can try again.');
    }
    catch {
        toast.info('Story saved. Map illustration can be retried.');
    }
    finally {
        setMapBusy(false);
    } }
    async function refreshChapterArt() {
        if(mapBusy)return;
        const works=stories.filter(s=>s.status==='published'&&s.chapterIndex===mapState.activeChapterIndex);
        setMapBusy(true);
        try {
            let updated=0,examples=0;const issues:string[]=[];
            for(const work of works){
                const r=await api('/api/map-update',{storyId:work.id});
                if(r.mapState?.chapters?.length){mapRef.current=r.mapState;setMapState(r.mapState);}
                if(r.error||r.previewArt?.source==='fal'&&!r.previewArt.backgroundRemoved)issues.push(r.message||'Your transparent map picture is being made. Check again shortly.');
                else if(r.previewArt){updated++;if(r.previewArt.source==='local-preview')examples++;}
                else issues.push(r.message||'Some pictures could not be made. Try again.');
            }
            if(issues.length)toast.info(issues[0]);
            else toast.success(examples ? 'Local preview: example pictures shown. No AI requests were sent.' : updated+' saved pictures are shown on your map.');
        }catch(e){toast.error((e as Error).message);}finally{setMapBusy(false);}
    }
    async function logout() { try { await changePage('Saving and signing out…',async()=>{await flush(); const response=await fetch('/api/auth',{method:'DELETE'}); if(!response.ok)throw new Error('Could not sign out yet. Please try again.'); setUser(null); setStory(null); latest.current = null; setScreen('login'); setCharacters([]); setStories([]); setMapState(initialMap); mapRef.current = initialMap; setProfile({}); setSaveStatus('');}); }catch(error){toast.error((error as Error).message);} }
    const storyFlow = Boolean(story) && ['characters', 'canvas', 'mountain', 'write', 'finish','drama-scenes','drama-write','drama-finish'].includes(screen);
    const stages = story&&isDrama(story)?[['drama-scenes','Create My Drama'],['drama-finish','Review & Finish']]:[['characters', 'Characters'], ['canvas', 'Story Canvas'], ['write', 'Start writing'], ['finish', 'Finish']];
    const recentDraft = screen === 'home' ? stories.find(item => item.status === 'draft') : undefined;
    function openWritingMap() {
        setLibraryChapter(Math.min(mapState.activeChapterIndex, mapState.chapters.length - 1));
        void go('library-map');
    }
    function openBackpack(from: BackpackReturn) {
        setBackpackReturn(from);
        void go('knowledge-backpack');
    }
    if (loading)
        return <main data-stage="login" className="initial-loading"><img src="/Cagentsit.webp" alt="Cagent"/><p>Opening your writing world…</p></main>;
    if (!user || screen === 'login')
        return <main data-stage="login"><LoginPage onLogin={async (u) => { await refresh(); setScreen('home'); }}/></main>;
    if (user.role === 'teacher') return <TeacherDashboard username={user.username} onLogout={() => void logout()}/>;
    const legacy = inIdeaPlayground || ['home', 'library', 'shared-library', 'mailbox', 'farm', 'settings', 'otherFarm', 'visits'].includes(screen);
    const screenTitles: Partial<Record<Screen, string>> = { 'library-map': 'My Writing Map', map: 'Writing Adventure', explore: 'CWrite Inspiration House', characters: 'Start a New Story', studio: 'Create a New Character', detail: 'My Character Card', canvas: 'Story Canvas', mountain: 'Your Story Mountain', write: 'Time to Write Your Story', finish: 'My Finished Story', stories: 'My Writing Board', pack: 'Character Card Pack', visits: 'Visit a Friend’s Farm', teacher: 'Teacher’s Word Collection','drama-scenes':'Set the scene','drama-write':'Write your scene','drama-finish':'My Finished Drama' };
    return <><main data-stage={screen} className={legacy ? 'legacy-stage' : 'lite-stage'} aria-busy={Boolean(pageTransition)} inert={Boolean(pageTransition)}>
      <ProcessRecorder userId={user.id} context={{stage:screen,workId:story?.id,workType:story?writingType(story):'platform',sectionIndex:story?.activeSection,sceneId:story?.canvas.drama?.scenes[story.canvas.drama.activeScene]?.id,characterId:screen==='studio'?editing?.id:undefined}}/>
      {screen === 'farm' && user.username === 'Tony' && <ProcessControls/>}
 {legacy ? null : <div className="storybook-app"><div className="story-shell"><header className="story-header"><div className="header-left"><button className="header-brand" onClick={() => void go('home')} aria-label="CWrite Lite home"><Logo white /></button>{screen!=='farm'&&<button type="button" className="header-back-button" aria-label="Back" title="Back" onClick={()=>void go(({'library-map':'library',map:'home',explore:'map',characters:'map',studio:editing?'detail':studioReturn,detail:'characters',canvas:'characters',mountain:'canvas',write:'canvas',finish:'write','drama-scenes':'map','drama-write':'map','drama-finish':'drama-scenes',stories:'farm',teacher:'farm',pack:'characters'} as Partial<Record<Screen,Screen>>)[screen]||'farm')}><ArrowLeft size={18}/><span>Back</span></button>}<div className="header-title"><WoodTitle>{screenTitles[screen]}</WoodTitle><PageGuide key={`${user.id}-${screen}`} screen={screen} userId={user.id} firstVisit={screen==='canvas'&&!profile.guideSeen?.canvas} onSeen={()=>{setProfile((p:any)=>({...p,guideSeen:{...p.guideSeen,canvas:true}}));void api('/api/data',{action:'guideSeen',screen:'canvas'}).catch(()=>{});}}/></div></div>{storyFlow && adventureTopic(story?.canvas.adventureTopic) && <span className="adventure-current-topic">{adventureTopic(story?.canvas.adventureTopic)?.name}</span>}<nav className="progress-nav" aria-label="Story progress">{storyFlow && stages.map(([id, label], i) => <span key={id}><button className={screen === id ? 'active' : ''} disabled={i > Math.max(0, stages.findIndex(([stageId]) => stageId === (story?.stage === 'mountain' ? 'write' : story?.stage === 'drama-write' ? 'drama-scenes' : story?.stage)))} onClick={() => void go(id as Screen)}>{screen === id && <span>✦</span>}{label}</button>{i < stages.length - 1 && <ChevronRight size={14}/>}</span>)}</nav><div className="header-user"><span>{user.username}</span><button className="icon-button" onClick={logout} aria-label="Log out"><LogOut size={16}/></button></div></header><div className="story-shell-body"><div className="story-content"><ScreenBoundary key={screen+"-"+story?.id}>
 {screen === 'characters' && <><WoodTitle>Who will be in your story?</WoodTitle><div className="character-deck-layout"><aside className="deck-pack-corner"><p>Open to see characters<br/>you created before.</p><IdeaPackButton onClick={() => { setPackChosen(chosen);setPack(true); void event('idea_pack_opened', {}); }}/></aside><div className="character-deck"><div className="deck-grid">{storyDeck.map(c => <div className="deck-item" key={c.id}><CharacterPackCard character={c} selected={chosen.includes(c.id)} onClick={() => toggle(c.id)} onDelete={characters.some(card=>card.id===c.id)?()=>setConfirmDelete(c):undefined}/><button className="card-detail-link" onClick={() => { setDetail(c); setScreen('detail'); }}>View card</button></div>)}<button className="new-character-card" onClick={() => { setStudioReturn('characters'); setEditing(undefined); setScreen('studio'); }}><Plus size={48}/><b>Create a New<br />Character</b></button>{!storyDeck.length && <div className="deck-empty"><span>✦</span><h2>Who joins this story?</h2><p>Open your pack or create a character.</p></div>}</div></div></div><div className="deck-bottom"><DeckCoach story={story} cast={deck.filter(c=>chosen.includes(c.id))}/><button className="purple-button" disabled={!chosen.length} onClick={startCanvas}>{chosen.length ? `Continue to Story Canvas (${chosen.length})` : 'Choose a character'}<ChevronRight size={18}/></button></div></>}
 {screen === 'studio' && <CharacterStudio initial={editing} onSaved={async c => { if(studioReturn!=='characters'&&latest.current&&isDrama(latest.current)){setCharacters(cs=>[c,...cs.filter(x=>x.id!==c.id)]);const s=latest.current;update({...s,characterIds:[...new Set([...s.characterIds,c.id])],characterSnapshots:[...s.characterSnapshots.filter(x=>x.id!==c.id),c]});await flush();setEditing(undefined);setScreen(studioReturn);toast.success(`${c.name} is ready for your drama.`);return;} await savedCharacter(c); if (!chosen.includes(c.id)) { const ids = [...chosen, c.id]; setChosen(ids); if (story && story.status !== 'published') update({ ...story, characterIds: ids, characterSnapshots: [...story.characterSnapshots.filter(x => ids.includes(x.id)), c] }); } }} onCancel={() => setScreen(studioReturn)}/>}
 {screen === 'detail' && detail && <><div className="character-detail"><div className="detail-portrait"><PortraitCard character={detail}/></div><section className="cream-panel character-facts"><header><h2>{detail.name}</h2>{characters.some(c=>c.id===detail.id)&&<div><button className="icon-button" aria-label="Edit character" onClick={() => { setEditing(detail); setScreen('studio'); }}><Pencil size={18}/></button><button className="icon-button" aria-label="Delete character" onClick={() => setConfirmDelete(detail)}><Trash2 size={18}/></button></div>}</header><dl>{[['Character type', detail.species], ['Age', detail.age], ['Appearance', detail.appearance], ['Traits', detail.traits], ['Background / Role', detail.background], ['Strength', detail.strength], ['Challenge', detail.challenge]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><div className="character-story-list"><h3>Appeared in {stories.filter(s => s.characterIds.includes(detail.id)).length === 1 ? '1 piece of writing' : `${stories.filter(s => s.characterIds.includes(detail.id)).length} pieces of writing`}</h3>{stories.filter(s => s.characterIds.includes(detail.id)).map(s => <button onClick={() => openStory(s)} key={s.id}><BookOpen size={18}/>{s.title}<ChevronRight size={16}/></button>)}{!stories.some(s => s.characterIds.includes(detail.id)) && <p>A new adventure is waiting.</p>}</div><button className="purple-button" onClick={() => { if (!chosen.includes(detail.id))
            toggle(detail.id); setScreen('characters'); }}><Plus size={16}/>Use in my story</button></section></div></>}
 {['drama-scenes','drama-write'].includes(screen) && story && isDrama(story) && <DramaEditor key={story.id} story={story} characters={characters} onDeleteCharacter={setConfirmDelete} onChange={update} onCreateCharacter={()=>{setStudioReturn('drama-scenes');setEditing(undefined);setScreen('studio');}} onBack={()=>go('map')} onContinue={()=>toStage('drama-finish',true)}/> }
 {screen === 'drama-finish' && story && isDrama(story) && <DramaFinish story={story} onBack={()=>toStage('drama-scenes')} onPublish={publish} onRename={renameDramaTitle} publishing={publishing}/> }
 {screen === 'canvas' && story && <StoryCanvasPage story={story} characters={characters} onChange={update} onContinue={() => void toStage('write')} onEvent={event}/>}
 {screen === 'mountain' && story && <Mountain story={story} onContinue={() => void toStage('write')}/>}
 {screen === 'write' && story && <WritingPage onBeforeCheck={flush} key={story.id} story={story} onChange={update} onCanvas={() => void toStage('canvas')} onFinish={() => void toStage('finish')} onEvent={event}/>}
 {screen === 'finish' && story && <FinishPage story={story} onChange={update} onBack={() => void toStage('write')} onPublish={publish} publishing={publishing}/>}
 {screen === 'stories' && <><WoodTitle>My Writing Board</WoodTitle><p className="page-intro">Every adventure leaves a little piece of you.</p><div className="stories-grid">{stories.map(s => <button className="cream-panel story-tile" key={s.id} onClick={() => openStory(s)}><div className="story-tile-art">{s.characterSnapshots[0]?.imageUrl ? <img src={s.characterSnapshots[0].imageUrl} alt=""/> : <BookOpen size={45}/>}</div><span className={`story-status ${s.status}`}>{s.status === 'published' ? 'On my map' : 'In progress'}</span><h2>{s.title}</h2><p>{s.content.slice(0, 120) || 'A new adventure is taking shape…'}</p><small>{new Date(s.updatedAt).toLocaleDateString()} · {isDrama(s)?`${s.canvas.drama?.scenes.length||0} scenes · Drama`:`${s.sections.filter(x => x.trim()).length}/5 sections · Story`}</small><b>{s.status === 'published' ? `Read ${writingType(s)}` : 'Continue writing'} →</b></button>)}<button className="new-story-tile" onClick={() => void go('map')}><Plus size={40}/>Start New Writing</button></div></>}
 {screen === 'characters' && pack && <Modal title="Character Idea Pack" wide onClose={() => setPack(false)}><p className="pack-instructions">Choose your characters, then confirm. Scroll sideways to see more cards.</p><div className="pack-cards character-pack-scroll" ref={packScroller}>{packDeck.map(c=><CharacterPackCard key={c.id} character={c} selected={packChosen.includes(c.id)} onClick={()=>togglePack(c.id)} onDelete={()=>setConfirmDelete(c)}/>)}</div>{packDeck.length>1&&<div className="pack-scroll-actions"><button type="button" className="outline-button" aria-label="Scroll characters left" onClick={()=>packScroller.current?.scrollBy({left:-250,behavior:"smooth"})}><ArrowLeft size={18}/></button><span>More characters</span><button type="button" className="outline-button" aria-label="Scroll characters right" onClick={()=>packScroller.current?.scrollBy({left:250,behavior:"smooth"})}><ChevronRight size={18}/></button></div>}{!packDeck.length&&<p>Your saved characters will appear here. Create a character to begin.</p>}<div className="pack-confirm-actions"><button className="outline-button" onClick={()=>setPack(false)}>Cancel</button><button className="purple-button" onClick={confirmPack}><Check size={17}/>Confirm characters</button></div></Modal>}

 {screen === 'teacher' && <><WoodTitle>Teacher’s word collection</WoodTitle><section className="cream-panel teacher-panel"><p>Add vocabulary to a student’s AI hints. Suggestions still follow their current writing.</p><label>Student username<input value={vocabUser} onChange={e => setVocabUser(e.target.value)}/></label><label>Words and short phrases <small>(one per line)</small><textarea value={vocab} onChange={e => setVocab(e.target.value)}/></label><button className="purple-button" onClick={async () => { try {
            await api('/api/data', { action: 'vocabulary', username: vocabUser, words: vocab.split('\n').filter(Boolean) });
            toast.success('Word collection saved.');
        }
        catch (e) {
            toast.error((e as Error).message);
        } }}>Save word collection</button><a className="outline-button" href="/api/research" download="cwrite-research.json"><Download size={17}/>Export research records</a></section></>}
 {screen === 'library-map' && <JourneyMap mapImageUrl={libraryMapChapter.mapImageUrl} mapFlags={libraryMapChapter.mapFlags} chapterIndex={libraryChapter} onPrevChapter={()=>setLibraryChapter(i=>Math.max(0,i-1))} onNextChapter={()=>setLibraryChapter(i=>Math.min(mapState.chapters.length-1,i+1))} canMoveToNextChapter={libraryChapter < mapState.chapters.length-1} storyState={{}} bookReviewState={{}} letterState={{}} onNavigate={()=>void go('map')} onGoProfile={()=>void go('library')} onGoProfileLabel="My Library" onEditStory={id=>{const work=stories.find(s=>s.id===id);if(work)openStory(work)}} drafts={stories.filter(s=>s.status==='draft' && s.chapterIndex===libraryChapter).map(s=>({id:s.id,title:s.title,pin:s.pin,workType:writingType(s)}))} onResumeDraft={id=>{const work=stories.find(s=>s.id===id);if(work)openStory(work)}} onStartJourney={(kind,pin)=>void newStory(pin,kind==='drama'?'drama':'story',undefined,undefined,libraryChapter)}/>}
 {screen === 'map' && <AdventureMap unlocked={unlockedIndex(mapState.adventureUnlocked)} newlyUnlocked={newAdventureUnlock} completed={adventureComplete} stories={stories} onContinue={()=>{setAdventureComplete(null);setNewAdventureUnlock(null);}} onExplore={topic=>{setExploreTopic(topic);setScreen('explore');}} onResumeDraft={openStory} onStartWriting={(topic,kind)=>void newStory(undefined,kind,topic)} onFarm={()=>void go('home')}/>}
 {screen === 'explore' && exploreTopic && <InspirationPlatformer topic={exploreTopic} topicName={adventureTopic(exploreTopic)?.name || ''} draftKinds={(['story','drama'] as const).filter(kind=>stories.some(s=>s.status==='draft'&&s.canvas?.adventureTopic===exploreTopic&&writingType(s)===kind))} onCancel={()=>void go('map')} onFinish={(kind,ideas)=>void finishExploration(kind,ideas)}/>}
 </ScreenBoundary></div></div><div className="shell-save-status" role="status">{storyFlow && saveStatus}<button onClick={() => latest.current && void save(latest.current)} hidden={!saveStatus.startsWith('Not saved')}>Retry</button></div></div></div>}
 {screen === 'home' && <StudentHome
   onGarden={() => void go('farm')}
   onWriting={() => void go('map')}
   onLibrary={() => void go('library')}
   onMailbox={() => void go('mailbox')}
   onJourney={openWritingMap}
   onReadShared={() => void go('shared-library')}
   onPlayground={() => void go('idea-playground')}
   onBackpack={() => openBackpack('home')}
   draft={recentDraft ? { title: recentDraft.title, open: () => openStory(recentDraft) } : undefined}
   onLogout={() => void logout()}
 />}
 {screen === 'idea-playground' && <ScreenBoundary>
   <IdeaPlayground
     onBack={() => void go('home')}
     onPhrase={() => void go('phrase-adventure')}
     onMaze={() => void go('word-maze')}
     onArcade={game => void go(game)}
     onBackpack={() => openBackpack('idea-playground')}
   />
 </ScreenBoundary>}
 {screen === 'phrase-adventure' && <ScreenBoundary>
   <InspirationPlatformer arcade topic="ocean" onCancel={() => void go('idea-playground')}
     onArcadeCollect={id => void ideaBackpack.collect(id)}/>
 </ScreenBoundary>}
 {arcadeGame && <div hidden={screen !== arcadeGame}>
   <ScreenBoundary>
     <ArcadePlayground key={arcadeGame}
       game={arcadeGame}
       paused={screen !== arcadeGame || Boolean(pageTransition)}
       playerId={user.id}
       unlockedLevel={ideaBackpack.arcadeUnlockedLevels[arcadeGame]}
       progressLoading={ideaBackpack.loading}
       progressFailed={ideaBackpack.loadFailed}
       onRetryProgress={ideaBackpack.retry}
       onCollect={id => void ideaBackpack.collect(id)}
       onCompleteLevel={ideaBackpack.completeArcadeLevel}
       onBack={() => void go('idea-playground')}
       onBackpack={() => openBackpack(arcadeGame)}
     />
   </ScreenBoundary>
 </div>}
 {(screen === 'word-maze' || (screen === 'knowledge-backpack' && backpackReturn === 'word-maze')) && <div hidden={screen !== 'word-maze'}>
   <ScreenBoundary>
     <WordMaze
       paused={screen !== 'word-maze'}
       progressLoading={ideaBackpack.loading}
       progressFailed={ideaBackpack.loadFailed}
       onRetryProgress={ideaBackpack.retry}
       playerId={user.id}
       unlockedLevel={ideaBackpack.unlockedLevel}
       onCompleteLevel={ideaBackpack.completeLevel}
       onCollect={id => void ideaBackpack.collect(id)}
       onBack={() => void go('idea-playground')}
       onBackpack={() => openBackpack('word-maze')}
     />
   </ScreenBoundary>
 </div>}
 {screen === 'knowledge-backpack' && <ScreenBoundary>
   {ideaBackpack.loading
     ? <div className="idea-backpack-status" role="status">
       <button type="button" onClick={() => void go(backpackReturn)}><ArrowLeft size={16} aria-hidden="true" /> Back</button>
       <span>Opening My Package…</span>
     </div>
     : <KnowledgeBackpack
       collectedIds={ideaBackpack.collectedIds}
       onBack={() => void go(backpackReturn)}
       onPlay={() => void go('idea-playground')}
       onCopyError={() => toast.error('Could not copy this card. You can select the text instead.')}
     />}
 </ScreenBoundary>}
 {screen === 'knowledge-backpack' && (ideaBackpack.loadFailed || ideaBackpack.saveFailed) && <div className="idea-backpack-status" role="status">
   <span>{ideaBackpack.saveFailed ? 'Some cards are waiting to be saved.' : 'My Package could not load.'}</span>
   <button type="button" onClick={ideaBackpack.retry}>Retry</button>
 </div>}
 {screen === 'library' && <MyLibrary stories={stories} mapState={mapState} onHome={()=>void go('home')} onLogout={()=>void logout()} onLumina={()=>void go('shared-library')} onWritingMap={openWritingMap} onOpenStory={openStory}/>}
 {screen === 'shared-library' && <SharedLibrary onBack={()=>void go('library')}/>}
 {screen === 'visits' && <NavigationPage currentUsername={user.username} onBack={() => void go('farm')} onSelectFarm={name => { setOther(name); setScreen('otherFarm'); }}/>}
 {(screen === 'farm' || screen === 'mailbox') && <UserProfilePage key={screen} initialView={screen === 'mailbox' ? 'writings' : 'farm'} onHome={() => void go('home')} userId={user.username} userRole={user.role} currentUsername={user.username} currentUserRole={user.role} avatarUrl={profile.avatarUrl} avatarEmoji={profile.avatarEmoji} trees={profile.trees || Array.from({ length: 12 }, (_, i) => ({ id: i + 1, stage: 2 }))} treeGrowthDetails={profile.treeGrowthDetails || {}} recentGrowthTreeIds={growthTrees} onGrowthAnimationComplete={finishGrowthAnimation} onEditStory={id => { const s = stories.find(s => s.id === id); if (s) openStory(s.status==='draft'?s:{ ...s, stage: isDrama(s)?'drama-scenes':'write' }); }} onBack={() => void go('map')} onOpenSettings={() => setScreen('settings')} onVisitOthersFarm={() => setScreen('visits')}/>}
 {screen === 'otherFarm' && <><button type="button" className="header-back-button other-farm-back" aria-label="Back" onClick={() => setScreen('visits')}><ArrowLeft size={18}/><span>Back</span></button><UserProfilePage key={other} userId={other} userRole="student" currentUsername={user.username} currentUserRole={user.role} onBack={() => setScreen('visits')} onOpenSettings={() => { }} isOtherFarm/></>}
 {screen === 'settings' && <UserSettingsPage userId={user.username} onBack={() => void go('farm')} onProfileUpdated={() => void refresh()}/>}

 {growthRetry&&<div className="growth-retry" role="status"><span>Your writing is saved. Growth check needs another try.</span><button className="outline-button" disabled={growthBusy} onClick={()=>void requestGrowth(growthRetry)}>{growthBusy?'Checking…':'Retry'}</button></div>}
 {discardDraft&&<DiscardDraft work={discardDraft} busy={discardBusy} onClose={()=>setDiscardDraft(null)} onConfirm={()=>void deleteDraft()}/> }
 {confirmDelete && <Modal title={`Delete ${confirmDelete.name}?`} onClose={()=>{if(!characterDeleteBusy)setConfirmDelete(null);}}><p>This removes the card from your character pack. Saved stories and drama scenes keep their own copy.</p><div className="draft-delete-actions"><button className="outline-button" disabled={characterDeleteBusy} onClick={()=>setConfirmDelete(null)}>Keep character</button><button className="danger-button" disabled={characterDeleteBusy} onClick={()=>void deleteCharacter()}>{characterDeleteBusy?'Deleting…':'Delete this character'}</button></div></Modal>}
 </main>{pageTransition&&<PageTransition message={pageTransition}/>}</>;
}
