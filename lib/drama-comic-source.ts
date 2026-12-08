import { createHash } from 'node:crypto';
import { actorImage } from './sprite';
import type { Story } from './types';

export type ComicStory = Pick<Story, 'title' | 'canvas' | 'characterSnapshots'>;

export function dramaComicSource(story: ComicStory) {
    const scenes = (story.canvas.drama?.scenes ?? []).map(scene => ({
        id: scene.id, name: scene.name, background: scene.backgroundImageUrl,
        description: scene.sceneDescription?.trim() ?? '', notes: scene.notes?.trim() ?? '',
        layout: scene.comicLayout ? {
            width:scene.comicLayout.width, height:scene.comicLayout.height,
            bubbles:scene.comicLayout.bubbles.map(({characterId,left,top,width,height,side,anchor,fontSize})=>({characterId,left,top,width,height,side,anchor,fontSize})),
        } : undefined,
        actors: scene.actors.map(({characterId, x, y, scale, flipped}) => ({characterId, x, y, scale, flipped})),
        lines: scene.lines.filter(line => line.text.trim()).map(({characterId, kind, text}) => ({characterId, kind, text: text.trim()})),
    }));
    const used = new Set(scenes.flatMap(scene => scene.actors.map(actor => actor.characterId)));
    const cast = story.characterSnapshots.filter(character => used.has(character.id)).map(character => ({
        id: character.id, name: character.name, image: actorImage(character),
    })).sort((a,b) => a.id.localeCompare(b.id));
    return { title: story.title.trim(), topic: story.canvas.adventureTopic ?? '', scenes, cast };
}

export type ComicSource = ReturnType<typeof dramaComicSource>;
export const comicSourceHash = (source: ComicSource) => createHash('sha256').update('comic-v2\n').update(JSON.stringify(source)).digest('hex');
