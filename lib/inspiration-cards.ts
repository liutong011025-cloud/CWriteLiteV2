import type { CanvasNode, StoryCanvas } from './types';

export type ChosenIdea = { id: string; label: string; type: 'object' | 'setting' | 'goal'; imageUrl: string };
const oceanNames: Record<string,string> = {coral:'Coral',shell:'Shell',bottle:'Message in a Bottle'};

/** Keep images local and bounded; selected ideas remain editable in the canvas. */
export function inspirationCards(topic: string | undefined, raw: unknown): CanvasNode[] {
 if (!topic || !Array.isArray(raw)) return [];
 return raw.slice(0,3).flatMap((item: any, i: number) => {
  if (!item || typeof item.id !== 'string' || typeof item.label !== 'string') return [];
  const id = item.id, label = item.label.trim().slice(0,300);
  const allowed = topic === 'ocean' ? Object.prototype.hasOwnProperty.call(oceanNames,id) : /^discovery-[0-2]$/.test(id);
  if (!allowed || !label) return [];
  const imageUrl = topic === 'ocean' ? `/adventure/pixel/${id}.svg` : '/adventure/pixel/star.svg';
  return [{id:`inspiration-${topic}-${id}`,type:'object' as const,label:oceanNames[id] || `Discovery ${i+1}`,details:label,imageUrl,x:260+i*180,y:140}];
 });
}
export function addInspirationCards(canvas:StoryCanvas, selected:unknown):StoryCanvas {
 const additions=inspirationCards(canvas.adventureTopic,selected).map(({details,...card})=>card);
 const ids=new Set(canvas.nodes.map(node=>node.id));
 return {...canvas,nodes:[...canvas.nodes,...additions.filter(node=>!ids.has(node.id))]};
}
