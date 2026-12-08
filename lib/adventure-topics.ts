export const ADVENTURE_TOPICS = [
  { id: 'ocean', name: 'Ocean & Coral', x: 25, y: 53, viewX: 26, viewY: 48, background:'/adventure/scene-ocean.webp' },
  { id: 'space', name: 'Space & Alien Planets', x: 26, y: 25, viewX: 27, viewY: 18, background:'/adventure/scene-space.webp' },
  { id: 'rainforest', name: 'Rainforest & Animal Homes', x: 53, y: 27, viewX: 52, viewY: 16, background:'/adventure/scene-rainforest.webp' },
  { id: 'polar', name: 'Polar Ice', x: 84, y: 28, viewX: 84, viewY: 18, background:'/adventure/scene-polar.webp' },
  { id: 'wetlands', name: 'Rivers & Wetlands', x: 72, y: 50, viewX: 73, viewY: 39, background:'/adventure/scene-wetlands.webp' },
  { id: 'winter', name: 'Winter & Snowmen', x: 84, y: 75, viewX: 84, viewY: 66, background:'/adventure/scene-winter.webp' },
  { id: 'museum', name: 'Earth Museum', x: 51, y: 85, viewX: 51, viewY: 74, background:'/adventure/scene-museum.webp' },
] as const;
export type AdventureTopicId = typeof ADVENTURE_TOPICS[number]['id'];
export function adventureTopic(id: unknown) { return ADVENTURE_TOPICS.find(t => t.id === id); }
export function unlockedIndex(value: unknown) { return typeof value === 'number' && Number.isInteger(value) ? Math.max(0, Math.min(ADVENTURE_TOPICS.length - 1, value)) : 0; }
export function canOpenTopic(id: unknown, unlocked: unknown) { const index = ADVENTURE_TOPICS.findIndex(topic => topic.id === id); return index >= 0 && index <= unlockedIndex(unlocked); }
export function advanceAdventure(unlocked: unknown, id: unknown) { const highest = unlockedIndex(unlocked); const index = ADVENTURE_TOPICS.findIndex(topic => topic.id === id); return index === highest ? Math.min(highest + 1, ADVENTURE_TOPICS.length - 1) : highest; }
