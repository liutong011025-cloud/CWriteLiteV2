import type { AdventureTopicId } from '@/lib/adventure-topics';

export type PixelPlatform = { x: number; y: number; w: number };
export type PixelGap = { start: number; end: number };
export type PixelEnemy = { x: number; kind: 'crab' | 'urchin' | 'wave' | 'fish' | 'boomerang' };
export type PixelLevel = {
  platforms: PixelPlatform[];
  bridges: PixelPlatform[];
  gaps: PixelGap[];
  boxes: number[];
  enemies: PixelEnemy[];
};

// Distances are measured in the same 480 x 240 world units as the game canvas.
// At the current jump speed, 70 units of open ground can be crossed with room to spare.
const ocean: PixelLevel = {
  platforms: [{x:205,y:168,w:75},{x:235,y:126,w:70},{x:275,y:88,w:64},{x:520,y:171,w:78},{x:570,y:129,w:66},{x:800,y:160,w:68},{x:835,y:118,w:75},{x:870,y:78,w:70},{x:1190,y:169,w:78},{x:1230,y:126,w:70},{x:1480,y:158,w:72},{x:1510,y:116,w:65},{x:1870,y:169,w:80},{x:1910,y:127,w:68},{x:2160,y:165,w:65}],
  bridges: [{x:635,y:148,w:110},{x:1325,y:144,w:100},{x:1950,y:148,w:110}],
  gaps: [{start:230,end:300},{start:1275,end:1345},{start:1915,end:1975}],
  boxes: [390,1040,1710],
  enemies: [{x:660,kind:'crab'},{x:940,kind:'urchin'},{x:1200,kind:'wave'},{x:1425,kind:'fish'},{x:1600,kind:'crab'},{x:1840,kind:'boomerang'},{x:2000,kind:'urchin'}],
};

// Translate whole clusters together: each gap keeps its stepping platforms and
// bridge aligned, while later worlds change route timing and enemy order.
const variations: Record<AdventureTopicId, { shifts: [number,number,number]; kinds: PixelEnemy['kind'][] }> = {
  ocean:      { shifts:[0,0,0],       kinds:['crab','urchin','wave','fish','crab','boomerang','urchin'] },
  space:      { shifts:[25,-70,45],   kinds:['fish','wave','urchin','boomerang','fish','wave','urchin'] },
  rainforest: { shifts:[-20,50,-70],  kinds:['crab','boomerang','urchin','fish','wave','crab','urchin'] },
  polar:      { shifts:[30,60,-30],   kinds:['fish','urchin','boomerang','crab','wave','fish','urchin'] },
  wetlands:   { shifts:[-25,-40,65],  kinds:['crab','wave','urchin','fish','boomerang','crab','urchin'] },
  winter:     { shifts:[35,40,-55],   kinds:['fish','urchin','wave','crab','boomerang','fish','urchin'] },
  museum:     { shifts:[-35,-60,35],  kinds:['boomerang','urchin','fish','wave','crab','wave','urchin'] },
};

export function getPixelLevel(topic: AdventureTopicId): PixelLevel {
  const config = variations[topic] || variations.ocean;
  const offset = (x: number) => config.shifts[x < 750 ? 0 : x < 1550 ? 1 : 2];
  const variantIndex = Object.keys(variations).indexOf(topic);
  return {
    platforms: ocean.platforms.map((p,i) => ({ ...p, x: p.x + offset(p.x), y: i<3 || topic==='ocean' ? p.y : Math.max(82,Math.min(176,p.y+((variantIndex*7+i*5)%15)-7)), w: i<3 || topic==='ocean' ? p.w : Math.max(55,p.w+((variantIndex*11+i*3)%17)-8) })),
    bridges: ocean.bridges.map(b => ({ ...b, x: b.x + offset(b.x) })),
    gaps: ocean.gaps.map(g => ({ start: g.start + offset(g.start), end: g.end + offset(g.start) })),
    boxes: ocean.boxes.map(x => x + offset(x)),
    enemies: ocean.enemies.map((e,i) => ({ x:e.x + offset(e.x), kind:config.kinds[i] })),
  };
}
