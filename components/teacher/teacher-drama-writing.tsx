import { useState } from 'react';
import { sceneSettingText, sceneTitle } from '@/lib/drama';
import type { Character, DramaScene } from '@/lib/types';
import DramaScenePreview from '../lite/drama-scene-preview';

type Props = {
  scenes: DramaScene[];
  cast: Character[];
  topicId?: string;
  publishedWorkId?: string;
};

function SavedDramaComic({id}:{id:string}) {
  const [state,setState] = useState<'loading'|'ready'|'unavailable'>('loading');
  const url = '/api/drama-comic/'+encodeURIComponent(id);
  if (state==='unavailable') return null;
  return <div className="teacher-drama-comic">
    <img className="drama-comic-image" src={url} alt="Saved drama comic, including the scene descriptions and writing" loading="lazy" onLoad={()=>setState('ready')} onError={()=>setState('unavailable')}/>
    {state==='ready'&&<a href={url+'?download=1'}>Download saved comic</a>}
  </div>;
}

export default function TeacherDramaWriting({ scenes, cast, topicId, publishedWorkId }: Props) {
  const names = new Map(cast.map(character => [character.id, character.name]));

  return <>{publishedWorkId&&<SavedDramaComic key={publishedWorkId} id={publishedWorkId}/>}
  {scenes.map((scene, index) => {
    const background = sceneSettingText(scene);
    const actors = scene.actors || [];
    const lines = scene.lines || [];
    const sceneCast = actors.map(actor => names.get(actor.characterId)).filter(Boolean);
    const description = scene.sceneDescription?.trim();
    return (
      <article className="teacher-drama-scene" key={scene.id}>
        <h3>{sceneTitle(index, scene.name || '')}</h3>
        {(scene.backgroundImageUrl || sceneCast.length > 0) && (
          <DramaScenePreview scene={{ ...scene, actors, lines }} characters={cast} topicId={topicId} hideWords/>
        )}
        {sceneCast.length > 0 && <p><strong>Cast</strong> {sceneCast.join(', ')}</p>}
        {background && <p><strong>Background</strong> {background}</p>}
        {description && <p className="teacher-review-prose">{description}</p>}
        {scene.notes?.trim() && <p><strong>Stage directions</strong> {scene.notes}</p>}
        {lines.filter(line => line.text.trim()).map(line => (
          <p key={line.id} className="teacher-review-prose"><strong>{line.kind === 'action' ? 'Action' : `${names.get(line.characterId) || 'Character'} ${line.kind === 'thought' ? 'thinks' : 'says'}`}:</strong> {line.text}</p>
        ))}
      </article>
    );
  })}</>;
}
