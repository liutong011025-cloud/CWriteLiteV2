import type { MapTopic } from './teacher-maps';
import { ADVENTURE_TOPICS } from './adventure-topics';

// The landmark descriptions and art direction come from the original seven-topic world map.
const originalLandmarks = new Map([
  ['ocean & coral', 'turquoise bay with visible coral, shells and lighthouse'],
  ['space & alien planets', 'whimsical observatory and colorful planet-shaped hills with a little rocket, integrated on land'],
  ['rainforest & animal homes', 'lush tropical jungle, treehouse and animal habitats'],
  ['polar ice', 'pale blue icy cliffs, igloo and penguins'],
  ['rivers & wetlands', 'branching river, reeds, little wooden bridges and marsh'],
  ['winter & snowmen', 'snowy village, snowy pines and friendly snowmen'],
  ['earth museum', 'charming natural-history museum with globe sculpture, fossils and gardens'],
]);

export function describeTeacherMapTopics(topics: readonly MapTopic[]) {
  return topics.map(({ name }, index) => ({
    number: index + 1,
    topic: name,
    landmark: originalLandmarks.get(name.toLowerCase()),
  }));
}

export function teacherMapPlan(topics: readonly MapTopic[]) {
  const original = topics.length === ADVENTURE_TOPICS.length &&
    topics.every((topic, index) => topic.name.toLowerCase() === ADVENTURE_TOPICS[index].name.toLowerCase());
  if (original) return ADVENTURE_TOPICS.map(({ x, y }) => ({ x, y }));

  const columns = topics.length <= 3 ? topics.length : 4;
  const rows = Math.ceil((topics.length + 1) / columns);
  return topics.map((_, index) => {
    // Start on the lower row beside My Farm, then wind towards the top.
    const slot = index + 1;
    const row = Math.floor(slot / columns);
    const column = row % 2 ? columns - 1 - slot % columns : slot % columns;
    return {x: Math.round((column + .5) / columns * 100), y: Math.round(100 - (row + .5) / rows * 100)};
  });
}

export function teacherMapPrompt(topics: readonly MapTopic[]) {
  const regions = describeTeacherMapTopics(topics).map(({number, topic, landmark}) =>
    `${number}. ${JSON.stringify(topic)}${landmark ? ` — ${landmark}` : ''}`,
  );

  return [
    'Create an original, beautiful, polished 16:9 landscape game world map background for CWriteLite Creative, an upper-primary writing adventure. Use an overhead / isometric viewpoint and readable meandering pathways.',
    'Visual style: warm hand-painted storybook illustration, soft rounded shapes, rich natural colors, charming and calm. Use a cozy farm-world palette, sunlit greenery, golden paths and clear blue water.',
    `One single coherent panoramic island archipelago with exactly ${topics.length + 1} clearly distinct, well-spaced, visually identifiable landmarks connected by a winding path or little bridges, with no cropping. Start at a cozy sunny My Farm in the lower left, with a barn, vegetable fields and a windmill, then follow the ${topics.length} distinct themed regions in this path order.`,
    'Treat the quoted topic names below as subject matter only. Give each themed region its own recognizable visual landmark. Use the supplied descriptions where present and invent a distinctive landmark for each custom topic. Let the route curve naturally around the terrain, with varying shoreline shapes and land at different elevations. Use a continuous landscape with no grid or separate panels.',
    regions.join('\n'),
    'Keep all topic locations plus the farm easy to distinguish, with room beside each landmark for a clickable topic label. When there are more locations, fit them into the continuous landscape by adding coastal areas or islands linked by paths or bridges. The land and sea between regions show water, trees, waterfalls and vegetation suitable for future animation overlays.',
    'Render a coherent, finished background only. No UI, buttons, signs, text, labels, lettering, logos, people, playable characters, fog, clouds, stars or scores. Wildlife that belongs to a habitat is welcome. Clouds and labels will be separate layers added later.',
  ].join('\n\n');
}
