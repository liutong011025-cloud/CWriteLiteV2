'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { ADVENTURE_TOPICS } from '@/lib/adventure-topics';
import { COURSE_PACK_MAX_BYTES, parseCoursePack } from '@/lib/course-pack';
import { incompleteMapTopic, mapArtworkMatches, type MapTopic, type TeacherMap } from '@/lib/teacher-maps';

const newTopic = (): MapTopic => ({id:crypto.randomUUID(),name:'',grammar:'',x:50,y:50});
const ORIGINAL_MAP_NAME = 'Original Writing Adventure';
const newDraft = (): TeacherMap => ({
  id: crypto.randomUUID(),
  name: 'My Writing Adventure',
  topics: ADVENTURE_TOPICS.slice(0,3).map(({name,x,y}) => ({...newTopic(),name,x,y})),
  topicsPerUnlock: 1,
  imageUrl: '',
  imageFingerprint: '',
  updatedAt: '',
});

function editableSettings(map:TeacherMap) {
  return JSON.stringify({
    name: map.name,
    topics: map.topics.map(({id,name,grammar}) => ({id,name,grammar})),
    topicsPerUnlock: map.topicsPerUnlock ?? 1,
  });
}

async function submitMap(body:object): Promise<{map:TeacherMap; reused?:boolean}> {
  const response = await fetch('/api/teacher-maps', {
    method: 'POST',
    headers: {'content-type':'application/json'},
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.map) throw new Error(data?.error || 'Could not update the map. Please try again.');
  return data;
}

export default function TeacherMapEditor() {
  const [maps,setMaps] = useState<TeacherMap[]>([]);
  const [draft,setDraft] = useState<TeacherMap|null>(null);
  const [selected,setSelected] = useState<string|null>(null);
  const [dragTarget,setDragTarget] = useState<string|null>(null);
  const [loading,setLoading] = useState(true);
  const [working,setWorking] = useState('');
  const [message,setMessage] = useState('');
  const upload = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const draggedTopic = useRef<string|null>(null);

  useEffect(() => {
    const request = new AbortController();
    fetch('/api/teacher-maps', {signal:request.signal})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setMaps(data.maps);
        setDraft(data.maps[0] ?? null);
      })
      .catch(error => {if (!request.signal.aborted) setMessage(error.message)})
      .finally(() => {if (!request.signal.aborted) setLoading(false)});
    return () => request.abort();
  }, []);

  const savedDraft = maps.find(map => map.id === draft?.id);
  const dirty = !!draft && (!savedDraft || editableSettings(savedDraft) !== editableSettings(draft));
  useEffect(() => {
    if (!dirty) return;
    const warn = (event:BeforeUnloadEvent) => {event.preventDefault();event.returnValue=''};
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function openMap(map:TeacherMap|null) {
    if (map?.id === draft?.id) return;
    if (dirty && !window.confirm('Discard unsaved changes to this draft?')) return;
    setDraft(map);
    setSelected(null);
    setMessage('');
  }

  function updateTopic(id:string, fields:Partial<Pick<MapTopic,'name'|'grammar'>>) {
    setDraft(current => current && {...current,topics:current.topics.map(topic => topic.id === id ? {...topic,...fields} : topic)});
    setMessage('');
  }

  function reorderTopic(id:string, to:number) {
    if (!draft) return;
    const from = draft.topics.findIndex(topic => topic.id === id);
    if (from < 0 || from === to || to < 0 || to >= draft.topics.length) return;
    const topics = [...draft.topics];
    const [topic] = topics.splice(from, 1);
    topics.splice(to, 0, topic);
    setDraft({...draft,topics});
    setMessage('');
  }

  async function run(action:'save'|'generate') {
    if (!draft || inFlight.current) return;
    if (action === 'generate' && (dirty || incompleteMapTopic(draft.topics))) return;
    inFlight.current = true;
    setWorking(action === 'save' ? 'Saving topics…' : 'Generating the map and locating topic regions…');
    setMessage('');
    try {
      const body = action === 'save' ? {action,map:draft} : {action,id:draft.id,updatedAt:draft.updatedAt};
      const {map,reused} = await submitMap(body);
      setMaps(all => [map,...all.filter(item => item.id !== map.id)]);
      setDraft(map);
      if (action === 'save') setMessage('Topics saved.');
      else setMessage(reused ? 'The existing map matches your saved topics.' : 'Map ready. Topic signs have been placed automatically.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update the map.');
    } finally {
      inFlight.current = false;
      setWorking('');
    }
  }

  async function importCoursePack(file: File) {
    if (inFlight.current) return;
    inFlight.current = true;
    setWorking('Importing the course pack…');
    setMessage('');
    try {
      if (file.size > COURSE_PACK_MAX_BYTES) throw new Error('Select a course pack file under 128 KB.');
      const contents = await file.text();
      let data: unknown;
      try { data = JSON.parse(contents.replace(/^\uFEFF/, '')); }
      catch { throw new Error('This file does not contain valid course pack JSON.'); }
      const {chapters, ...coursePack} = parseCoursePack(data);
      if (dirty && !window.confirm('Discard unsaved changes to the current draft and import this course pack?')) return;
      const imported: TeacherMap = {
        id: crypto.randomUUID(),
        name: coursePack.title,
        topics: chapters.map(({name, grammar, ...lesson}) => ({...newTopic(), name, grammar, lesson})),
        coursePack,
        topicsPerUnlock: 1,
        imageUrl: '',
        imageFingerprint: '',
        updatedAt: '',
      };
      const {map} = await submitMap({action:'save', map:imported});
      setMaps(existing => [map, ...existing]);
      setDraft(map);
      setSelected(null);
      setMessage(`Imported ${chapters.length} ${chapters.length === 1 ? 'chapter' : 'chapters'} into Map drafts.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'The course pack could not be imported.');
    } finally {
      inFlight.current = false;
      setWorking('');
    }
  }

  if (loading) return <p>Loading your map drafts…</p>;
  const incomplete = draft && incompleteMapTopic(draft.topics);
  const perUnlock = draft ? Math.min(draft.topicsPerUnlock ?? 1, draft.topics.length) : 1;
  const previewImage = draft ? (mapArtworkMatches(draft) ? draft.imageUrl : '') : '/adventure/world.webp';
  const previewTopics = draft?.topics ?? ADVENTURE_TOPICS;

  return (
    <>
      <h1>Writing Map</h1>
      <div className="teacher-map-layout">
        <section className="teacher-drafts">
          <h2>Map drafts</h2>
          <button type="button" className="teacher-new-map" disabled={!!working} onClick={() => openMap(newDraft())}>＋ New map</button>
          <div className="teacher-course-template">
            <button type="button" disabled={!!working} onClick={() => upload.current?.click()}>Upload course pack</button>
            <input ref={upload} type="file" accept=".json,application/json" hidden aria-label="Course pack file" onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void importCoursePack(file);
            }} />
            <a href="/course-packs/longman-elect-4a" target="_blank" rel="noreferrer">Preview Longman Elect 4A</a>
          </div>
          <button type="button" className="teacher-list" aria-pressed={!draft} disabled={!!working} onClick={() => openMap(null)}>
            {ORIGINAL_MAP_NAME}<span>{ADVENTURE_TOPICS.length} topics · Built-in</span>
          </button>
          {maps.map(map => (
            <button type="button" className="teacher-list" aria-pressed={draft?.id === map.id} key={map.id}
              disabled={!!working} onClick={() => openMap(map)}>
              {map.name}<span>{map.topics.length} topics</span>
            </button>
          ))}
          <p className="teacher-map-note">Drafts are for teacher preview. They are not assigned to students yet.</p>
        </section>
        <section className="teacher-map-editor">
          <fieldset disabled={!!working}>
            <div className="teacher-map-editor-grid">
              <div className="teacher-map-result">
                {draft ? (
                  <label className="teacher-field">
                    Map name
                    <input value={draft.name} maxLength={80} onChange={event => setDraft({...draft,name:event.target.value})}/>
                  </label>
                ) : <h2>{ORIGINAL_MAP_NAME}</h2>}
                {draft?.coursePack && <p className="teacher-topic-instruction">{draft.coursePack.region} · {draft.coursePack.level} · {draft.coursePack.edition}</p>}
                <div className="teacher-map teacher-map-preview">
                  {previewImage ? (
                    <>
                      <img src={previewImage} alt="Writing map preview" onError={() => setMessage('The map image could not be opened.')}/>
                      {previewTopics.map((topic,index) => (
                        <button type="button" key={topic.id} title={topic.name}
                          className={`teacher-map-pin ${selected===topic.id?'selected':''}`}
                          style={{left:`${topic.x}%`,top:`${topic.y}%`}}
                          onClick={() => {
                            setSelected(topic.id);
                            document.getElementById(`teacher-topic-${topic.id}`)?.scrollIntoView({block:'nearest'});
                          }}>{index+1}. {topic.name}</button>
                      ))}
                    </>
                  ) : (
                    <div className="teacher-map-placeholder">
                      <strong>Your adventure map will appear here</strong>
                      <p>Save your topics, then generate the map. The topic signs are placed automatically.</p>
                    </div>
                  )}
                </div>
                {(working || message) && <p role="status">{working || message}</p>}
              </div>
              <div className="teacher-topic-settings">
                {draft ? <>
                  <div className="teacher-row">
                    <h2>Topics</h2>
                    <button type="button" disabled={draft.topics.length >= 12} onClick={() => {
                      setDraft({...draft,topics:[...draft.topics,newTopic()]});
                      setMessage('');
                    }}>＋ Add topic</button>
                  </div>
                  <label className="teacher-unlock-setting">
                    Topics per unlock
                    <select value={perUnlock} onChange={event => setDraft({...draft,topicsPerUnlock:Number(event.target.value)})}>
                      {draft.topics.map((_,index) => <option key={index} value={index+1}>{index+1}</option>)}
                    </select>
                  </label>
                  <p className="teacher-topic-instruction">Drag the handle to reorder topics and change their unlock groups.</p>
                  <ol className="teacher-topic-order">
                    {draft.topics.map((topic,index) => (
                      <li key={topic.id} id={`teacher-topic-${topic.id}`}
                        className={`${dragTarget===topic.id?'drop-target':''} ${selected===topic.id?'selected':''}`}
                        onDragOver={event => {
                          if (!draggedTopic.current) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect='move';
                          setDragTarget(topic.id);
                        }}
                        onDrop={event => {
                          event.preventDefault();
                          if (draggedTopic.current) reorderTopic(draggedTopic.current,index);
                          draggedTopic.current=null;
                          setDragTarget(null);
                        }}>
                        <div className="teacher-topic-row">
                          <button type="button" className="teacher-drag-handle" aria-label={`Drag topic ${index+1}`}
                            title="Drag to reorder" draggable onDragStart={event => {
                              draggedTopic.current=topic.id;
                              event.dataTransfer.setData('text/plain',topic.id);
                              event.dataTransfer.effectAllowed='move';
                            }} onDragEnd={() => {draggedTopic.current=null;setDragTarget(null)}}>
                            <GripVertical size={17} aria-hidden="true"/>
                          </button>
                          <strong>Topic {index+1}</strong>
                          <small>Unlock group {Math.floor(index/perUnlock)+1}</small>
                          <div className="teacher-topic-reorder">
                            <button type="button" disabled={index===0} title="Move up" aria-label={`Move topic ${index+1} up`} onClick={() => reorderTopic(topic.id,index-1)}><ArrowUp size={15}/></button>
                            <button type="button" disabled={index===draft.topics.length-1} title="Move down" aria-label={`Move topic ${index+1} down`} onClick={() => reorderTopic(topic.id,index+1)}><ArrowDown size={15}/></button>
                          </div>
                        </div>
                        <label className="teacher-field">Topic name
                          <input value={topic.name} maxLength={80} onChange={event => updateTopic(topic.id,{name:event.target.value})}/>
                        </label>
                        <label className="teacher-field">Grammar focus
                          <textarea value={topic.grammar} maxLength={500} placeholder="e.g. past tense or because clauses" onChange={event => updateTopic(topic.id,{grammar:event.target.value})}/>
                        </label>
                        {topic.lesson && <details className="teacher-course-lesson">
                          <summary>Chapter {topic.lesson.chapter} · View writing tasks</summary>
                          <p>{topic.lesson.module} · pp. {topic.lesson.pages}</p>
                          <p><strong>Word bank</strong> {topic.lesson.words.join(' · ')}</p>
                          <p><strong>Grammar example</strong> {topic.lesson.example}</p>
                          {(['story', 'drama'] as const).map(kind => {
                            const task = topic.lesson![kind];
                            return <div key={kind}>
                              <h3>{kind === 'story' ? 'Story' : 'Drama'} · {task.title}</h3>
                              <p>{task.prompt}</p>
                              <ol>{task.plan.map((step, index) => <li key={index}>{step}</li>)}</ol>
                              <p><strong>Sample Cagent hint</strong> {task.hint}</p>
                            </div>;
                          })}
                          <h3>What to look for</h3>
                          <ul>{topic.lesson.checks.map((check, index) => <li key={index}>{check}</li>)}</ul>
                        </details>}
                        <button type="button" className="teacher-topic-remove" disabled={draft.topics.length===1} onClick={() => {
                          const topics=draft.topics.filter(item => item.id!==topic.id);
                          setDraft({...draft,topics,topicsPerUnlock:Math.min(perUnlock,topics.length)});
                          setMessage('');
                        }}>Remove topic</button>
                      </li>
                    ))}
                  </ol>
                  <div className="teacher-map-actions">
                    <button type="button" onClick={() => void run('save')}>Save topics</button>
                    <button type="button" disabled={dirty || !!incomplete} onClick={() => void run('generate')}>✦ Generate map image</button>
                  </div>
                  {(incomplete || dirty) && <p className="teacher-topic-instruction">{incomplete || 'Save the topic settings before generating the map.'}</p>}
                  <p className="teacher-map-note">Image generation and automatic topic placement use Fal AI and may incur a charge. Saving topics is free.</p>
                </> : <>
                  <h2>Topics</h2>
                  <ol className="teacher-original-topics">
                    {ADVENTURE_TOPICS.map(topic => (
                      <li key={topic.id} id={`teacher-topic-${topic.id}`} className={selected === topic.id ? 'selected' : undefined}>{topic.name}</li>
                    ))}
                  </ol>
                </>}
              </div>
            </div>
          </fieldset>
        </section>
      </div>
    </>
  );
}
