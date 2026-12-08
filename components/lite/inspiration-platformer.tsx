'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AdventureTopicId } from '@/lib/adventure-topics';
import { arcadePhraseCards } from '@/lib/arcade-cards';
import PixelClue from './pixel-clue';
import PixelRecap from './pixel-recap';
import type { RecapIdea } from './pixel-recap';
import PixelAudio from './pixel-audio';
import { getPixelLevel, type PixelPlatform, type PixelEnemy, type PixelGap } from './pixel-levels';
import { christmasCagent } from '@/lib/cagent-outfit';
import './inspiration-platformer.css';

type Kind = 'story' | 'drama';
type Props = { topic: AdventureTopicId; onCancel: () => void } & (
  | { arcade?: false; topicName: string; draftKinds?: Kind[]; onFinish: (kind: Kind, ideas: RecapIdea[]) => void }
  | { arcade: true; onArcadeCollect?: (id: (typeof arcadePhraseCards)[number]['id']) => void }
);
type Theme = { clues: string[]; ground: string; edge: string; creature: string };
const themes: Record<AdventureTopicId, Theme> = {
 ocean:{clues:['A shell lies on the sand. Who left it here? Has its pearl been taken?', 'The coral is losing its colour. Who might notice first, and what could they do?', 'A bottle drifts past the reef. Is there a message inside? Who sent it?'],ground:'#d5a660',edge:'#f8dd8d',creature:'#dc795e'},
 space:{clues:['A tiny planet has gone dark. What happened to its sun?', 'An alien footprint leads to a locked door. Who could be inside?', 'A spaceship has landed without a pilot. Where did they go?'],ground:'#806ba2',edge:'#c7abe2',creature:'#bb94de'},
 rainforest:{clues:['A lemur hears a strange call. Who is asking for help?', 'A treehouse is hidden in the leaves. Who built it?', 'A trail of colourful feathers leads into the forest. What will you find?'],ground:'#517f46',edge:'#aad46b',creature:'#a786bd'},
 polar:{clues:['There are tracks across the ice. Who made them?', 'A small animal cannot find its family. What happens next?', 'The ice is cracking. How could the animals help one another?'],ground:'#80b9c8',edge:'#e0f7f3',creature:'#86b2d4'},
 wetlands:{clues:['Something is floating down the river. Where did it come from?', 'A bird cannot reach its nest. Who could help?', 'The water looks different today. What changed upstream?'],ground:'#708c59',edge:'#c5d897',creature:'#7ba66b'},
 winter:{clues:['A snowman has lost its scarf. Who might have borrowed it?', 'Footprints appear outside a snow-covered house. Where do they lead?', 'A snowflake refuses to melt. What is its secret?'],ground:'#96bdc9',edge:'#edfaff',creature:'#9bbed1'},
 museum:{clues:['A museum exhibit is empty. Where has it gone?', 'An ancient fossil begins to glow. What could it be telling you?', 'The little globe is spinning by itself. Which world will it show?'],ground:'#9b8065',edge:'#e6cca0',creature:'#c58f72'},
};
const W=480,H=240,GROUND=198, END=2300;
const hasGround=(x:number,gaps:PixelGap[])=>!gaps.some(gap=>x>=gap.start&&x<gap.end);
function bridgeY(bridge:PixelPlatform,time:number){return bridge.y+Math.sin(time/700+bridge.x)*3;}
function enemyPosition(enemy:PixelEnemy,time:number){
 return {x:enemy.x+(enemy.kind==='crab'?Math.sin(time/950+enemy.x)*32:enemy.kind==='fish'?Math.sin(time/1500+enemy.x)*42:0),y:enemy.kind==='fish'?GROUND-29+Math.sin(time/700)*17:GROUND-11};
}
// Short, predictable gaps between attacks give students time to choose a route.
function projectile(enemy:PixelEnemy,time:number){
 const phase=((time+enemy.x*7)%3800)/3800;
 if(enemy.kind==='wave' && phase>.15 && phase<.75){const travel=(phase-.15)/.6;return {x:enemy.x-18-travel*165,y:GROUND-20,kind:'wave' as const};}
 if(enemy.kind==='boomerang' && phase>.12 && phase<.9){const travel=(phase-.12)/.78;return {x:enemy.x-20-Math.sin(travel*Math.PI)*125,y:GROUND-30-Math.sin(travel*Math.PI)*28,kind:'boomerang' as const};}
 return null;
}
type Game = { mode:'hub'|'level'; kind:Kind; x:number; y:number; vy:number; camera:number; facing:number; moving:boolean; hit:number[]; defeated:number[]; invulnerable:number; finished:boolean; checkpoint:number };
function initialGame(mode: Game['mode'], kind: Kind): Game {
 const x = mode === 'level' ? 55 : 85;
 return {mode,kind,x,y:GROUND,vy:0,camera:0,facing:1,moving:false,hit:[],defeated:[],invulnerable:0,finished:false,checkpoint:mode==='level'?55:65};
}
const rect=(c:CanvasRenderingContext2D,color:string,x:number,y:number,w:number,h:number)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),w,h)};
function bear(c:CanvasRenderingContext2D,x:number,feet:number,moving:boolean,jumping:boolean,face:number,t:number){
 c.save();c.translate(Math.round(x),Math.round(feet));c.scale(face,1);const step=moving&&!jumping&&Math.floor(t/110)%2===0;
 rect(c,'#6b3f22',-10,-26,5,6);rect(c,'#6b3f22',6,-26,5,6);
 rect(c,'#c9c2b2',-9,-30,18,5);rect(c,'#fff8e9',-7,-32,14,6);rect(c,'#f5efe1',-11,-27,5,16);rect(c,'#f5efe1',7,-27,5,16);rect(c,'#d2cabc',-12,-22,4,3);rect(c,'#d2cabc',8,-20,4,3);
 rect(c,'#925522',-8,-25,16,15);rect(c,'#db994d',-7,-24,14,12);rect(c,'#f0ba75',-5,-18,10,5);rect(c,'#382d25',-4,-21,2,2);rect(c,'#382d25',3,-21,2,2);rect(c,'#493026',-2,-17,4,2);
 rect(c,christmasCagent?'#68162b':'#173d66',-8,-12,16,10);
 rect(c,christmasCagent?'#ae273c':'#276fa4',-7,-11,14,8);
 // Tiny contrasting pixels retain Cagent's glasses, wig curls and sweater detail.
 rect(c,'#fdf9ed',-10,-28,3,3);rect(c,'#fdf9ed',7,-28,3,3);rect(c,'#e7e0d3',-11,-17,3,3);rect(c,'#e7e0d3',8,-17,3,3);
 rect(c,'#5b4934',-6,-22,5,1);rect(c,'#5b4934',1,-22,5,1);rect(c,'#5b4934',-6,-22,1,4);rect(c,'#5b4934',5,-22,1,4);rect(c,'#61452d',-1,-20,2,1);
 rect(c,'#f4d68f',-1,-16,2,1);
 if(christmasCagent){
  rect(c,'#cf4052',-5,-8,2,4);rect(c,'#cf4052',4,-8,2,4);
  rect(c,'#70192b',-8,-35,13,5);rect(c,'#ab243a',-6,-38,10,5);
  rect(c,'#c03448',0,-40,8,4);rect(c,'#af293b',6,-38,5,4);
  rect(c,'#fff3dc',-9,-33,17,4);rect(c,'#fff3dc',9,-38,4,4);
 }else{
  rect(c,'#99c9d6',-5,-8,2,4);rect(c,'#99c9d6',4,-8,2,4);rect(c,'#f4e7b6',-2,-9,4,2);
 }
 if(jumping){rect(c,'#ad6b2d',-12,-16,4,7);rect(c,'#ad6b2d',8,-16,4,7);rect(c,'#633d29',-8,-2,6,4);rect(c,'#633d29',3,-2,6,4);}
 else {rect(c,'#ad6b2d',-11,-10,4,6);rect(c,'#ad6b2d',7,-10,4,6);rect(c,'#633d29',step?-9:-7,-2,6,4);rect(c,'#633d29',step?3:1,-2,6,4);}
 c.restore();
}
function door(c:CanvasRenderingContext2D,x:number,y:number,label?:string){rect(c,'#69432e',x-4,y-4,54,68);rect(c,'#dbb270',x,y,46,60);rect(c,'#795035',x+6,y+7,34,53);rect(c,'#9b6541',x+10,y+10,26,50);rect(c,'#f9d96c',x+28,y+34,3,4);rect(c,'#fff2c7',x-7,y-18,60,13);c.fillStyle='#5a402a';c.font='bold 8px monospace';c.textAlign='center';if(label)c.fillText(label,x+23,y-9)}
function pixelBackground(c:CanvasRenderingContext2D,img:HTMLImageElement|null,theme:Theme,offset:number,level:boolean,gaps:PixelGap[]){
 if(img?.complete&&img.naturalWidth){const width=W*1.4,shift=(offset*.13)%width;c.drawImage(img,-shift,0,width,H);c.drawImage(img,width-shift,0,width,H);}else rect(c,'#78c9ca',0,0,W,H);
 // Draw terrain segments independently so every missing section reads as a deep gap.
 const sections=level?[{start:0,end:gaps[0].start},...gaps.map((gap,i)=>({start:gap.end,end:gaps[i+1]?.start??END+100}))]:[{start:0,end:W}];
 if(level){for(const gap of gaps){const x=gap.start-offset,width=gap.end-gap.start;if(x>W||x+width<0)continue;rect(c,'#9e744c',x,GROUND,width,H-GROUND);rect(c,'#795638',x+3,GROUND+10,width-6,H-GROUND-10);rect(c,'#bb9060',x+3,GROUND+7,3,14);rect(c,'#bb9060',x+width-6,GROUND+7,3,14);}}
 for(const section of sections){const start=Math.max(0,section.start-offset),end=Math.min(W,section.end-offset);if(end<=start)continue;rect(c,theme.edge,start,GROUND,end-start,6);rect(c,theme.ground,start,GROUND+6,end-start,H-GROUND-6);for(let x=Math.ceil((start+offset)/32)*32-offset;x<end;x+=32){rect(c,'#ffffff22',x,GROUND+9,Math.min(13,end-x),2);if(x+16<end)rect(c,'#49321e33',x+16,GROUND+17,Math.min(6,end-x-16),3);}}
}
function drawPlatform(c:CanvasRenderingContext2D,p:PixelPlatform,camera:number,theme:Theme){
 const x=p.x-camera;if(x>W+20||x+p.w<0)return;
 rect(c,'#54463d',x,p.y+3,p.w,10);rect(c,theme.ground,x+2,p.y+4,p.w-4,7);rect(c,theme.edge,x,p.y,p.w,4);
 for(let i=8;i<p.w-8;i+=18){rect(c,'#ffffff44',x+i,p.y+1,5,2);rect(c,'#533e3044',x+i+5,p.y+7,4,2);}
}
function drawBridge(c:CanvasRenderingContext2D,b:PixelPlatform,camera:number,time:number){
 const x=b.x-camera,y=bridgeY(b,time);if(x>W+20||x+b.w<0)return;
 // The gently swaying rope and planks share one collision surface, so walking feels stable.
 rect(c,'#70503b',x-2,y-17,3,21);rect(c,'#70503b',x+b.w-1,y-17,3,21);
 for(let i=0;i<b.w;i+=12){rect(c,'#e3c892',x+i,y-13,10,2);rect(c,'#805a36',x+i,y,11,6);rect(c,'#d5ae71',x+i+1,y,9,3);if(i%24===0)rect(c,'#bf9b66',x+i,y-12,2,12);}
}
function drawEnemy(c:CanvasRenderingContext2D,enemy:PixelEnemy,camera:number,time:number,theme:Theme){
 const pos=enemyPosition(enemy,time),x=pos.x-camera,y=pos.y;if(x < -35 || x > W+35)return;
 if(enemy.kind==='crab'){
  rect(c,'#773d39',x-10,y-7,20,15);rect(c,'#e47e64',x-9,y-8,18,12);rect(c,'#e8a27c',x-14,y-11,5,6);rect(c,'#e8a27c',x+9,y-11,5,6);
  rect(c,'#7d4040',x-10,y+8,5,3);rect(c,'#7d4040',x+5,y+8,5,3);rect(c,'#fff6df',x-6,y-5,4,4);rect(c,'#fff6df',x+2,y-5,4,4);rect(c,'#30323a',x-5,y-4,2,2);rect(c,'#30323a',x+3,y-4,2,2);
 }else if(enemy.kind==='urchin'){
  rect(c,'#5b5276',x-9,y-7,18,15);rect(c,'#9983b2',x-7,y-9,14,15);for(let i=-8;i<=8;i+=8){rect(c,'#5b5276',x+i-1,y-13,3,5);rect(c,'#5b5276',x+i-1,y+5,3,5)}rect(c,'#fff7df',x-5,y-4,3,3);rect(c,'#fff7df',x+3,y-4,3,3);
 }else if(enemy.kind==='fish'){
  rect(c,'#b57941',x-10,y-7,19,14);rect(c,'#f6bd70',x-8,y-9,16,16);rect(c,'#e69063',x-15,y-4,6,8);rect(c,'#fff9e0',x+1,y-5,5,5);rect(c,'#354356',x+3,y-4,2,3);rect(c,theme.edge,x-3,y-12,4,4);rect(c,theme.edge,x-3,y+7,4,4);
 }else if(enemy.kind==='wave'){
  rect(c,'#225e80',x-12,y-10,24,19);rect(c,'#56bcd2',x-9,y-14,18,18);rect(c,'#eefbee',x-7,y-7,5,5);rect(c,'#eefbee',x+3,y-7,5,5);rect(c,'#173d56',x-5,y-6,2,3);rect(c,'#173d56',x+5,y-6,2,3);rect(c,'#28546a',x-16,y-3,6,4);
 }else{
  rect(c,'#7d456b',x-12,y-9,24,17);rect(c,'#d08cb9',x-10,y-13,20,15);rect(c,'#fff8e5',x-7,y-7,5,5);rect(c,'#fff8e5',x+3,y-7,5,5);rect(c,'#593958',x-5,y-6,2,3);rect(c,'#593958',x+5,y-6,2,3);rect(c,'#e9c596',x-15,y-1,6,4);
 }
}
function drawProjectile(c:CanvasRenderingContext2D,p:NonNullable<ReturnType<typeof projectile>>,camera:number,time:number){
 const x=p.x-camera,y=p.y;if(x < -25 || x > W+25)return;
 if(p.kind==='wave') {rect(c,'#d9faff',x-11,y-7,7,3);rect(c,'#65e4fd',x-15,y-4,5,8);rect(c,'#c5f8ff',x-9,y-3,9,6);rect(c,'#298db2',x-11,y+5,7,2);}
 else {c.save();c.translate(Math.round(x),Math.round(y));c.rotate(time/140);rect(c,'#7a4b3c',-8,-6,4,13);rect(c,'#f3bd65',-6,-5,3,11);rect(c,'#7a4b3c',-5,-6,12,4);rect(c,'#f7d584',-3,-5,8,2);c.restore();}
}
type PhraseArtwork = {
 background: HTMLImageElement;
 run: HTMLImageElement;
 jump: HTMLImageElement;
};
type PhraseEffect = { x: number; y: number; at: number; kind: 'takeoff' | 'card' };
type PhraseSurface = PixelPlatform & { kind: 'ledge' | 'ferry' | 'lift' | 'crumbling' };
const phraseEnd=2440;
const phraseGaps:PixelGap[]=[{start:213,end:271},{start:535,end:740},{start:1260,end:1454},{start:1760,end:1840},{start:2040,end:2152}];
const phraseLedges:PixelPlatform[]=[
 {x:199,y:173,w:38}, {x:491,y:167,w:48},
 {x:541,y:127,w:41}, {x:613,y:103,w:39}, {x:682,y:136,w:52},
 {x:880,y:168,w:77}, {x:980,y:136,w:90},
 {x:1680,y:163,w:57}, {x:1725,y:132,w:54}, {x:1818,y:150,w:112},
 {x:2154,y:155,w:48},
];
const phrasePlanks:PixelPlatform[]=[{x:1276,y:168,w:46},{x:1345,y:142,w:44},{x:1416,y:165,w:41}];
const phraseBoxes=[{x:365,bottom:145},{x:1042,bottom:88},{x:1885,bottom:89}];
const phraseEnemies:PixelEnemy[]=[{x:830,kind:'crab'},{x:1167,kind:'urchin'},{x:1626,kind:'crab'},{x:2335,kind:'urchin'}];
const phraseVents=[{x:780,offset:200},{x:968,offset:920},{x:1660,offset:1400},{x:2215,offset:1200},{x:2286,offset:400}];
const phraseMarkers=[{x:462,text:'RIDE OR CLIMB'},{x:1140,text:'KEEP MOVING'},{x:1515,text:'WATCH THE STEAM'},{x:1994,text:'TIME THE LIFT'}];
const phraseCheckpoints=[55,462,753,1113,1515,1935,2160];
const plankBreak=660;
const plankRebuild=2600;

function phraseVent(vent: (typeof phraseVents)[number], time:number){
 const phase=(time+vent.offset)%3400;
 return {warning:phase<750,active:phase>=750&&phase<1650,height:78*Math.min(1,(phase-750)/145,(1650-phase)/145)};
}

function phraseSurfaces(time:number,drops:Map<number,number>):PhraseSurface[]{
 const surfaces:PhraseSurface[]=phraseLedges.map(ledge=>({...ledge,kind:'ledge'}));
 surfaces.push({x:538+(1-Math.cos(time/1080))*72,y:174+Math.sin(time/520)*2,w:61,kind:'ferry'});
 surfaces.push({x:2073,y:173-(1-Math.cos((time+440)/630))*23,w:48,kind:'lift'});
 for(const plank of phrasePlanks){
  const elapsed=time-(drops.get(plank.x)??Infinity);
  if(elapsed<plankBreak||elapsed>=plankRebuild)surfaces.push({...plank,kind:'crumbling'});
 }
 return surfaces.sort((a,b)=>a.y-b.y);
}

function overlapsSurface(x:number,surface:PixelPlatform){
 return x+8>surface.x&&x-8<surface.x+surface.w;
}

function stepPhraseRun(g:Game,dt:number,time:number,dx:number,wantsJump:boolean,drops:Map<number,number>){
 const previousTime=time-dt*16.667;
 const surfaces=phraseSurfaces(time,drops);
 const standing=phraseSurfaces(previousTime,drops).find(surface=>Math.abs(g.y-surface.y)<.25&&overlapsSurface(g.x,surface));
 const ride=standing&&surfaces.find(surface=>surface.kind===standing.kind&&(surface.kind==='ferry'||surface.x===standing.x));
 if(standing&&ride){
  g.x+=ride.x-standing.x;
  g.y=ride.y;
 }
 const canJump=!!ride||g.y===GROUND&&hasGround(g.x,phraseGaps);
 const previousY=g.y;
 g.moving=!!dx;
 if(dx)g.facing=dx;
 g.x=Math.max(14,Math.min(phraseEnd+5,g.x+dx*2.25*dt));
 if(wantsJump&&canJump)g.vy=-7.5;
 g.vy+=.36*dt;
 g.y+=g.vy*dt;
 if(g.vy>=0){
  const landing=surfaces.find(surface=>overlapsSurface(g.x,surface)&&previousY<=surface.y+.3&&g.y>=surface.y);
  if(landing){
   g.y=landing.y;
   g.vy=0;
   if(landing.kind==='crumbling'&&time-(drops.get(landing.x)??-Infinity)>=plankRebuild)drops.set(landing.x,time);
  }else if(previousY<=GROUND&&g.y>=GROUND&&hasGround(g.x,phraseGaps)){
   g.y=GROUND;
   g.vy=0;
  }
 }
 g.invulnerable=Math.max(0,g.invulnerable-dt);
 const respawn=(notice:string)=>{
  g.x=g.checkpoint;g.y=GROUND;g.vy=0;g.moving=false;g.invulnerable=56;
  g.camera=Math.max(0,g.checkpoint-160);
  drops.clear();
  return {card:-1,notice,respawned:true};
 };
 if(g.y>H+25)return respawn('Back at the trail marker. Try a different jump.');
 if(!g.invulnerable&&phraseVents.some(vent=>{
  const burst=phraseVent(vent,time);
  return burst.active&&Math.abs(g.x-vent.x)<13&&g.y>GROUND-burst.height+3;
 }))return respawn('Wait for the steam to clear before crossing.');
 for(const enemy of phraseEnemies){
  if(g.defeated.includes(enemy.x))continue;
  const position=enemyPosition(enemy,time),top=position.y-12;
  if(enemy.kind==='crab'&&g.vy>0&&Math.abs(g.x-position.x)<17&&previousY<=top&&g.y>=top){
   g.defeated.push(enemy.x);g.y=top;g.vy=-5;g.invulnerable=22;
  }else if(!g.invulnerable&&Math.abs(g.x-position.x)<19&&g.y>top&&g.y-29<position.y+10){
   return respawn(enemy.kind==='urchin'?'Jump over the urchin. Its spines are sharp.':'Jump above the crab or wait for it to turn.');
  }
 }
 if(g.y<=GROUND){
  const marker=phraseCheckpoints.findLast(point=>g.x>=point);
  if(marker!==undefined&&marker>g.checkpoint)g.checkpoint=marker;
 }
 const card=g.vy<0?phraseBoxes.findIndex((box,index)=>!g.hit.includes(index)&&Math.abs(g.x-box.x)<21&&previousY-30>=box.bottom&&g.y-30<=box.bottom):-1;
 if(card>=0){g.hit.push(card);g.vy=.5;}
 g.camera=Math.max(0,Math.min(phraseEnd-W+75,g.x-160));
 g.finished=g.x>phraseEnd-25&&g.y===GROUND;
 return {card,notice:'',respawned:false};
}

const phraseArtPath='/idea-playground/game-scenes';
const phraseCoast = { rock: '#516a64', dark: '#293f40', stone: '#68817a', moss: '#86a274', sand: '#e3ca8f' };

function loadedImage(path:string){
 const image=new Image();
 image.src=path;
 return image;
}

function drawPhraseCliff(c:CanvasRenderingContext2D,start:number,end:number,y:number,depth:number,camera:number,isLand:boolean){
 const left=start-camera,right=end-camera;
 if(right<=0||left>=W||depth<5)return;
 const visibleStart=Math.max(0,left),visibleEnd=Math.min(W,right),visibleWidth=visibleEnd-visibleStart;
 rect(c,phraseCoast.dark,visibleStart,y,visibleWidth,depth);
 rect(c,phraseCoast.rock,visibleStart+1,y+2,Math.max(1,visibleWidth-2),Math.max(1,depth-5));
 rect(c,phraseCoast.stone,visibleStart,y+4,visibleWidth,Math.min(depth-4,5));
 rect(c,phraseCoast.sand,visibleStart,y,visibleWidth,2);
 rect(c,phraseCoast.moss,visibleStart,y+2,visibleWidth,2);
 if(left>0)rect(c,'#abd097',left,y+4,2,Math.min(8,depth-4));
 if(right<W)rect(c,'#314c4c',right-2,y+4,2,depth-4);
 const tile=13;
 for(let wx=Math.ceil((visibleStart+camera)/tile)*tile;wx<visibleEnd+camera-3;wx+=tile){
  const x=wx-camera,pattern=(Math.abs(wx)+Math.round(y)*19)%37;
  rect(c,pattern%3===0?'#b7b58a':'#405951',x,y+5,3+pattern%5,1);
  rect(c,'#6f8780',x+2,y+Math.min(depth-2,8+pattern%4),4+pattern%4,2);
  if(!isLand)continue;
  rect(c,'#3b5550',x+pattern%5,y+17+pattern%6,6+pattern%6,2);
  rect(c,'#819389',x+1,y+28+pattern%8,4+pattern%5,1);
  if(pattern%6===0&&wx>start+8&&wx<end-8){
   rect(c,'#54865c',x,y-3,1,3);
   rect(c,'#e7ce9d',x-1,y-4,2,1);
  }
 }
}

function drawPhraseCoast(c:CanvasRenderingContext2D,art:PhraseArtwork|null,offset:number,gaps:PixelGap[],time:number){
 const sky=c.createLinearGradient(0,0,0,H);
 sky.addColorStop(0,'#61a4c0');sky.addColorStop(1,'#275c5c');
 c.fillStyle=sky;c.fillRect(0,0,W,H);
 const image=art?.background;
 if(image?.complete&&image.naturalWidth){
  const span=590;
  const scroll=offset*.16;
  const base=Math.floor(scroll/span);
  for(let tile=base;tile<=base+1;tile++){
   const x=tile*span-scroll;
   if(tile%2===0)c.drawImage(image,Math.round(x),0,span,H);
   else{
    c.save();c.translate(Math.round(x+span),0);c.scale(-1,1);
    c.drawImage(image,0,0,span,H);c.restore();
   }
  }
 }
 const starts=[0,...gaps.map(gap=>gap.end)];
 const ends=[...gaps.map(gap=>gap.start),phraseEnd+100];
 for(let i=0;i<starts.length;i++)drawPhraseCliff(c,starts[i],ends[i],GROUND,H-GROUND,offset,true);
 for(const gap of gaps){
  const left=gap.start-offset,right=gap.end-offset;
  if(left>=W||right<=0)continue;
  const bedY=GROUND+25,edge=Math.max(0,left),length=Math.min(W,right)-edge;
  rect(c,'#254d54',edge,bedY,length,H-bedY);
  rect(c,'#407078',edge,bedY,length,3);
  rect(c,'#628e8a',edge,bedY,length,1);
  for(let wx=gap.start+6;wx<gap.end-5;wx+=12){
   const ripple=(Math.floor(time/180)+wx)%6;
   rect(c,'#a8c0aa',wx-offset+ripple,bedY+4+wx%4,3+ripple,1);
   rect(c,'#39626b',wx-offset-ripple,bedY+10,7,1);
  }
 }
}

function drawPhraseSurface(c:CanvasRenderingContext2D,surface:PhraseSurface,camera:number,time:number,dropAt:number|undefined){
 const {y,w,kind}=surface,x=surface.x-camera;
 if(x>=W+15||x+w<=-15)return;
 if(kind==='ledge'){
  drawPhraseCliff(c,surface.x,surface.x+w,y,12,camera,false);
  return;
 }
 if(kind==='lift'){
  for(const side of [x+2,x+w-4]){
   rect(c,'#284546',side-1,109,5,112);
   rect(c,'#668685',side+1,109,1,112);
   for(let notch=114;notch<221;notch+=11)rect(c,'#acc5a8',side,notch,3,1);
  }
  rect(c,'#598790',x,y+1,w,10);
  rect(c,'#243b3e',x+2,y+8,w-4,4);
  rect(c,'#c2dfbd',x,y,w,3);
  for(let notch=5;notch<w-4;notch+=7)rect(c,'#eac077',x+notch,y+4,3,3);
  return;
 }
 const shaking=dropAt!==undefined&&time-dropAt>=0&&time-dropAt<plankBreak;
 const tint=shaking&&Math.floor(time/75)%2?'#efae70':'#c5925e';
 rect(c,'#303d3c',x,y+3,w,8);
 rect(c,tint,x,y,w,5);
 rect(c,'#ecd19a',x,y,w,2);
 for(let notch=4;notch<w-2;notch+=7)rect(c,'#795d4c',x+notch,y+2,1,4);
 if(kind==='ferry'){
  rect(c,'#687f78',x+2,y+9,w-4,3);
  for(const post of [x+3,x+w-5]){
   rect(c,'#754b32',post,y-13,3,17);
   rect(c,'#eed4a1',post-1,y-13,5,3);
  }
  rect(c,'#e6b974',x+4,y-8,w-8,1);
 }else{
  rect(c,'#48675b',x+5,y+8,2,7);
  rect(c,'#48675b',x+w-7,y+8,2,7);
  rect(c,'#fff0b7',x+w/2-3,y+2,6,1);
 }
}

function drawPhraseVent(c:CanvasRenderingContext2D,vent:(typeof phraseVents)[number],camera:number,time:number){
 const x=vent.x-camera;
 if(x< -22||x>W+22)return;
 const burst=phraseVent(vent,time);
 rect(c,'#39504c',x-14,GROUND-5,28,5);
 rect(c,burst.warning?'#f3bb70':'#779a85',x-12,GROUND-6,24,2);
 for(const bar of [-9,-4,1,6])rect(c,'#304743',x+bar,GROUND-5,2,4);
 if(!burst.active&&!burst.warning)return;
 const height=burst.active?burst.height:12;
 for(let particle=0;particle<14;particle++){
  const age=(time*(burst.active ? .004 : .002)+particle*.21)%1;
  const y=GROUND-7-age*height;
  const drift=Math.sin(age*7+particle*2)*(burst.active?11:6);
  rect(c,age<.32?'#fff1c7b8':'#d4f2e1a6',x+drift-2,y,burst.active?5+particle%5:3,burst.active?4:2);
 }
}

function drawPhraseMarker(c:CanvasRenderingContext2D,x:number,label:string,active:boolean){
 if(x< -65||x>W+65)return;
 c.font='bold 8px monospace';
 const width=Math.ceil(c.measureText(label).width)+12;
 rect(c,'#374c43',x-2,GROUND-26,4,26);
 rect(c,'#314940',x-width/2-1,GROUND-30,width+2,12);
 rect(c,active?'#a5cc9d':'#d5bd87',x-width/2,GROUND-31,width,11);
 c.fillStyle='#253f38';c.textAlign='center';c.fillText(label,x,GROUND-23);
}

function drawPhraseBox(c:CanvasRenderingContext2D,x:number,bottom:number,opened:boolean,time:number){
 if(x < -24 || x > W+24)return;
 const y=bottom-28;
 if(!opened){
  const light=c.createRadialGradient(x,y+13,3,x,y+13,26);
  light.addColorStop(0,'#ffe7a15a');light.addColorStop(1,'#ffe7a100');
  c.fillStyle=light;c.fillRect(x-27,y-13,54,54);
 }
 rect(c,'#4d493d',x-15,y+1,30,25);
 rect(c,'#565042',x-12,y-2,24,31);
 rect(c,opened?'#877f65':'#a36a42',x-13,y+1,26,25);
 rect(c,opened?'#a29978':'#d49453',x-10,y+4,20,19);
 rect(c,opened?'#c2b391':'#f7ca77',x-11,y+1,22,3);
 rect(c,opened?'#665f50':'#815237',x-10,y+23,20,3);
 for(const pin of [-11,9])for(const iy of [5,20])rect(c,opened?'#c2af86':'#ffdd95',x+pin,y+iy,2,1);
 if(opened){rect(c,'#d5c9a1',x-4,y+13,8,1);return;}
 rect(c,'#946342',x-6,y+5,12,15);rect(c,'#f5cf79',x-5,y+6,10,13);
 rect(c,'#fff1b1',x-2,y+7,4,10);rect(c,'#fff1b1',x-4,y+10,8,4);
 rect(c,'#e0b36a',x-4,y+18,8,1);
 if(Math.floor(time/550)%2===0){rect(c,'#fff4c9',x-20,y-1,3,1);rect(c,'#ffe0a0',x+17,y+3,1,3);}
}

function drawPhraseGate(c:CanvasRenderingContext2D,x:number,label:string,color:string){
 const floor=GROUND,y=floor-58;
 rect(c,'#253d3e',x-2,y+11,46,48);rect(c,'#253d3e',x+4,y+5,34,15);rect(c,'#253d3e',x+11,y-2,20,11);
 rect(c,'#8a856d',x,y+11,42,47);rect(c,'#8a856d',x+6,y+6,30,13);rect(c,'#b6af8c',x+12,y+1,18,8);
 rect(c,'#d2c39b',x+4,y+12,3,44);rect(c,'#d2c39b',x+35,y+12,4,44);
 rect(c,'#2d4e4b',x+9,y+18,24,37);
 rect(c,color,x+13,y+16,16,9);rect(c,color,x+11,y+23,20,32);
 rect(c,'#ffedbb66',x+15,y+20,4,33);
 rect(c,'#394b4c',x-2,floor-5,46,5);rect(c,'#dec69c',x,floor-5,42,2);
 rect(c,'#314441',x-3,y-14,48,9);
 c.fillStyle='#ffebc0';c.font='bold 8px monospace';c.textAlign='center';c.fillText(label,x+21,y-7);
}

function drawPhraseRunner(c:CanvasRenderingContext2D,g:Game,art:PhraseArtwork|null,time:number){
 const airborne=g.vy!==0;
 const image=airborne?art?.jump:art?.run;
 const x=g.x-g.camera;
 if(!image?.complete||!image.naturalWidth){bear(c,x,g.y,g.moving,airborne,g.facing,time);return;}
 const height=airborne?34:35,width=height*image.naturalWidth/image.naturalHeight;
 const stride=!airborne&&g.moving&&Math.floor(time/86)%2===0;
 const airAngle=airborne?(g.vy<0?-.065:.08):stride?-.035:0;
 if(!airborne){c.fillStyle='#1b343c66';c.beginPath();c.ellipse(x,g.y-1,12,2.7,0,0,2*Math.PI);c.fill();}
 c.save();
 c.translate(Math.round(x),Math.round(g.y)-(stride?1:0));
 c.scale(g.facing,1);c.rotate(airAngle);
 c.drawImage(image,-width/2,-height,width,height);
 c.restore();
}

function drawPhraseEffect(c:CanvasRenderingContext2D,effect:PhraseEffect|null,camera:number,time:number){
 if(!effect)return;
 const age=(time-effect.at)/440;
 if(age<0||age>=1||effect.x-camera < -38||effect.x-camera>W+38)return;
 c.save();c.globalAlpha=1-age;
 for(let i=0;i<8;i++){
  const angle=i*Math.PI/4,distance=4+17*age;
  const x=effect.x-camera+Math.cos(angle)*distance,y=effect.y+Math.sin(angle)*distance-age*8;
  const color=i%2===0?'#fff0b3':'#bbede4';
  rect(c,color,x,y,i%3===0?3:2,2);
  if(effect.kind==='card'&&i%3===0)rect(c,color,x+1,y-1,1,4);
 }
 c.restore();
}

export default function InspirationPlatformer(props: Props){
 const {topic,onCancel}=props;
 const arcade=props.arcade===true;
 const initialMode=arcade?'level':'hub';
 const {platforms,bridges,gaps,boxes,enemies}=useMemo(()=>getPixelLevel(topic),[topic]);
 const canvas=useRef<HTMLCanvasElement>(null);const stage=useRef<HTMLDivElement>(null);const held=useRef(new Set<string>());const jump=useRef(false);const action=useRef(false);const modal=useRef(false);const last=useRef(0);const gameTime=useRef(0);const frame=useRef(0);
 const phraseDialog=useRef<HTMLDialogElement>(null);
 const [nearDoor,setNearDoor]=useState<Kind|null>(null);const [mode,setMode]=useState<Game['mode']>(initialMode);const [kind,setKind]=useState<Kind>('story');const [clue,setClue]=useState<number|null>(null);const [progress,setProgress]=useState(0);const [notice,setNotice]=useState('');const [atDoor,setAtDoor]=useState(false);const [recap,setRecap]=useState(false);const [doorPositions,setDoorPositions]=useState({start:25,end:END});
 const [mounted,setMounted]=useState(false);
 const [phraseHint,setPhraseHint]=useState(false);
 const state=useRef<Game>(initialGame(initialMode,'story'));
 const phrase=arcade&&clue!==null?arcadePhraseCards[clue]:null;
 const onArcadeCollect=props.arcade?props.onArcadeCollect:undefined;
 const images=useRef<{farm:HTMLImageElement|null;level:HTMLImageElement|null}>({farm:null,level:null});
 const phraseArtwork=useRef<PhraseArtwork|null>(null);
 const phraseEffect=useRef<PhraseEffect|null>(null);
 const phraseDrops=useRef(new Map<number,number>());
 const phraseNoticeExpiry=useRef(0);
 const lastPhrasePose=useRef({ feet:GROUND, velocity:0, cards:0 });
 const theme=themes[topic]||themes.ocean;
 const begin=useCallback((selected:Kind)=>{held.current.clear();jump.current=false;action.current=false;gameTime.current=0;state.current=initialGame('level',selected);phraseDrops.current.clear();phraseNoticeExpiry.current=0;phraseEffect.current=null;lastPhrasePose.current={feet:GROUND,velocity:0,cards:0};setNearDoor(null);setKind(selected);setMode('level');setProgress(0);setAtDoor(false);setRecap(false);setNotice('');},[]);
 const dismiss=()=>{modal.current=false;setClue(null);requestAnimationFrame(()=>stage.current?.focus());};
 useEffect(()=>{setMounted(true);},[]);
 useEffect(()=>{if(arcade&&mounted)stage.current?.focus({preventScroll:true});},[arcade,mounted]);
 useEffect(()=>{
  if(!arcade||!mounted)return;
  try{
   const key='cwrite-phrase-coastal-controls';
   if(localStorage.getItem(key))return;
   localStorage.setItem(key,'seen');
  }catch{}
  setPhraseHint(true);
  const timer=window.setTimeout(()=>setPhraseHint(false),5000);
  return()=>window.clearTimeout(timer);
 },[arcade,mounted]);
 useEffect(()=>{
  if (!arcade) return;
  for (const card of arcadePhraseCards) {
   loadedImage(`/idea-playground/cards/${card.id}.webp`);
  }
  phraseArtwork.current={
   background:loadedImage(`${phraseArtPath}/phrase-adventure.webp`),
   run:loadedImage(`${phraseArtPath}/phrase-cagent-run.webp`),
   jump:loadedImage(`${phraseArtPath}/phrase-cagent-jump.webp`),
  };
  return()=>{phraseArtwork.current=null;};
 },[arcade]);
 const collectedClue=useRef(onArcadeCollect);
 useEffect(()=>{collectedClue.current=onArcadeCollect;},[onArcadeCollect]);
 useEffect(()=>{if(phrase)collectedClue.current?.(phrase.id);},[phrase]);
 useEffect(()=>{
  const dialog=phraseDialog.current;
  if(arcade&&(clue!==null||recap)&&dialog&&!dialog.open)dialog.showModal();
  return ()=>{if(dialog?.open)dialog.close();};
 },[arcade,clue,recap]);
 useEffect(()=>{
  if(arcade)return;
  images.current={farm:loadedImage('/farm-home-background.webp'),level:loadedImage(`/adventure/scene-${topic}.webp`)};
  return()=>{images.current={farm:null,level:null};};
 },[arcade,topic]);
 useEffect(()=>{
  const keyMap:Record<string,string>={a:'left',arrowleft:'left',d:'right',arrowright:'right',w:'jump',arrowup:'jump',' ':'jump',e:'action'};
  const down=(e:KeyboardEvent)=>{if(modal.current){if(!arcade&&e.key==='Escape'){e.preventDefault();dismiss();}return;}const target=e.target as HTMLElement;if(target?.closest('input,textarea,select,[contenteditable="true"]'))return;const k=keyMap[e.key.toLowerCase()];if(!k)return;if(target?.closest('button,a'))return;e.preventDefault();if(k==='jump'&&!e.repeat)jump.current=true;else if(k==='action'&&!e.repeat)action.current=true;else if(k==='left'||k==='right')held.current.add(k);};
  const up=(e:KeyboardEvent)=>{const k=keyMap[e.key.toLowerCase()];if(k)held.current.delete(k);};const clear=()=>{held.current.clear();jump.current=false;};window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',clear);
  function tick(timestamp:number){const c=canvas.current?.getContext('2d');if(!c){frame.current=requestAnimationFrame(tick);return;}c.imageSmoothingEnabled=false;const g=state.current;const dt=last.current?Math.min((timestamp-last.current)/16.667,2):1;last.current=timestamp;if(!modal.current&&!g.finished)gameTime.current+=dt*16.667;const time=gameTime.current;
   if(arcade&&!modal.current&&!g.finished){
    const dx=Number(held.current.has('right'))-Number(held.current.has('left'));
    const outcome=stepPhraseRun(g,dt,time,dx,jump.current,phraseDrops.current);
    jump.current=false;
    if(outcome.respawned){
     held.current.clear();
     phraseEffect.current=null;
     phraseNoticeExpiry.current=time+2500;
     setNotice(outcome.notice);
    }else if(phraseNoticeExpiry.current&&time>=phraseNoticeExpiry.current){
     phraseNoticeExpiry.current=0;
     setNotice('');
    }
    if(outcome.card>=0){
     modal.current=true;
     held.current.clear();
     setClue(outcome.card);
    }
    if(g.finished){
     held.current.clear();
     setRecap(true);
    }
    setProgress(g.finished?100:Math.min(99,Math.round(g.x/phraseEnd*100)));
   }else if(!arcade&&!modal.current&&!g.finished){const dx=(Number(held.current.has('right'))-Number(held.current.has('left')));g.moving=!!dx;if(dx)g.facing=dx;const standingBridge=g.mode==='level'?bridges.find(b=>Math.abs(g.y-bridgeY(b,time-dt*16.667))<1&&g.x+8>b.x&&g.x-8<b.x+b.w):undefined;if(standingBridge)g.y=bridgeY(standingBridge,time);const grounded=(g.y===GROUND&&(g.mode==='hub'||hasGround(g.x,gaps)))||platforms.some(p=>Math.abs(g.y-p.y)<.2&&g.x+8>p.x&&g.x-8<p.x+p.w)||!!standingBridge;g.x=Math.max(14,Math.min(g.mode==='hub'?466:END+5,g.x+dx*2.2*dt));if(g.mode==='level'&&jump.current&&grounded){g.vy=-7.5;}jump.current=false;if(g.mode==='level'){let previousY=g.y;g.vy+=.36*dt;g.y+=g.vy*dt;if(g.vy>=0){for(const p of platforms){if(g.x+8>p.x&&g.x-8<p.x+p.w&&previousY<=p.y&&g.y>=p.y){g.y=p.y;g.vy=0;break;}}for(const b of bridges){const top=bridgeY(b,time);if(g.x+8>b.x&&g.x-8<b.x+b.w&&previousY<=top+.5&&g.y>=top){g.y=top;g.vy=0;break;}}if(previousY<=GROUND&&g.y>=GROUND&&hasGround(g.x,gaps)){g.y=GROUND;g.vy=0;}}if(g.y>H+35){g.x=55;g.y=GROUND;g.vy=0;g.camera=0;g.invulnerable=95;held.current.clear();setNotice('A gap! Jump onto a ledge or bridge and try again.');setTimeout(()=>setNotice(''),2600);}
    if(g.vy<0){boxes.forEach((bx,i)=>{if(!g.hit.includes(i)&&Math.abs(g.x-bx)<22&&previousY-30>=145&&g.y-30<=145){g.hit.push(i);g.vy=.5;modal.current=true;held.current.clear();setClue(i);}});}
    g.camera=Math.max(0,Math.min(END-W+75,g.x-160));g.invulnerable=Math.max(0,g.invulnerable-dt);
    for(const enemy of enemies){if(g.defeated.includes(enemy.x))continue;const pos=enemyPosition(enemy,time),shot=projectile(enemy,time),enemyTop=pos.y-12;const stomp=enemy.kind!=='urchin'&&g.vy>0&&Math.abs(g.x-pos.x)<17&&previousY<=enemyTop&&g.y>=enemyTop;if(stomp){g.defeated.push(enemy.x);g.y=enemyTop;g.vy=-5;g.invulnerable=22;setNotice('Nice jump! Watch out for spiky sea urchins.');setTimeout(()=>setNotice(''),2600);continue;}const hitEnemy=Math.abs(g.x-pos.x)<19&&g.y>enemyTop&&g.y-29<pos.y+10;const hitShot=shot&&Math.abs(g.x-shot.x)<16&&g.y>shot.y-8&&g.y-29<shot.y+8;if((hitEnemy||hitShot)&&!g.invulnerable){g.x=55;g.y=GROUND;g.vy=0;g.camera=0;g.invulnerable=95;held.current.clear();setNotice(enemy.kind==='urchin'?'Spiky urchins cannot be stomped. Try again from the start!':hitShot?'Watch out for attacks! Try again from the start.':'Oops! Try again from the start.');setTimeout(()=>setNotice(''),2600);break;}}
    if(g.x>END-35&&!g.finished){g.finished=true;held.current.clear();setAtDoor(true);setRecap(true);}setProgress(Math.min(100,Math.round(g.x/END*100)));
   }else {const nearby=Math.abs(g.x-174)<50?'story':Math.abs(g.x-330)<50?'drama':null;setNearDoor(current=>current===nearby?current:nearby);if(action.current&&nearby)begin(nearby);}action.current=false;}
   c.clearRect(0,0,W,H);
   if(arcade){
    const scene=phraseArtwork.current;
    const previous=lastPhrasePose.current;
    if(g.hit.length>previous.cards){
     const box=phraseBoxes[g.hit[g.hit.length-1]];
     phraseEffect.current={x:box.x,y:box.bottom-14,at:time,kind:'card'};
    }else if(g.vy<-3&&previous.velocity===0){
     phraseEffect.current={x:g.x,y:previous.feet-3,at:time,kind:'takeoff'};
    }
    lastPhrasePose.current={feet:g.y,velocity:g.vy,cards:g.hit.length};
    drawPhraseCoast(c,scene,g.camera,phraseGaps,time);
    phraseMarkers.forEach(marker=>drawPhraseMarker(c,marker.x-g.camera,marker.text,g.checkpoint>=marker.x));
    phraseVents.forEach(vent=>drawPhraseVent(c,vent,g.camera,time));
    phraseSurfaces(time,phraseDrops.current).forEach(surface=>drawPhraseSurface(c,surface,g.camera,time,phraseDrops.current.get(surface.x)));
    if(g.camera<65)drawPhraseGate(c,3-g.camera,'START','#75aaa1');
    phraseBoxes.forEach((box,index)=>drawPhraseBox(c,box.x-g.camera,box.bottom,g.hit.includes(index),time));
    phraseEnemies.forEach(enemy=>{
     if(g.defeated.includes(enemy.x))return;
     drawEnemy(c,enemy,g.camera,time,theme);
    });
    const exit=phraseEnd-g.camera;
    if(exit<W+60&&exit>-80)drawPhraseGate(c,exit-19,'FINISH','#b5b775');
    if(g.invulnerable<1||Math.floor(time/100)%2)drawPhraseRunner(c,g,scene,time);
    drawPhraseEffect(c,phraseEffect.current,g.camera,time);
   }else if(g.mode==='hub'){
    pixelBackground(c,images.current.farm,themes.rainforest,g.camera,false,gaps);
    // Two doors are part of the painted farm setting.
    rect(c,'#805236',111,66,282,132);rect(c,'#be8b57',116,72,272,126);rect(c,'#714a36',102,61,299,14);rect(c,'#e3bd7e',117,77,270,7);rect(c,'#69472e',190,51,125,19);rect(c,'#fae5aa',194,54,117,12);door(c,151,130);door(c,307,130);bear(c,g.x,g.y,g.moving,false,g.facing,time);
   }else{
    const cam=g.camera;pixelBackground(c,images.current.level,theme,cam,true,gaps);platforms.forEach(p=>drawPlatform(c,p,cam,theme));bridges.forEach(b=>drawBridge(c,b,cam,time));if(cam<80)door(c,2-cam,138);boxes.forEach((bx,i)=>{const x=bx-cam;if(x < -25 || x > W+25)return;rect(c,'#7e552b',x-13,117,27,28);rect(c,g.hit.includes(i)?'#aeaa86':'#f5c656',x-11,119,23,23);rect(c,'#ffe992',x-9,121,19,3);c.fillStyle=g.hit.includes(i)?'#e2e1c8':'#79521d';c.textAlign='center';c.font='bold 16px monospace';c.fillText(g.hit.includes(i)?'·':'?',x,138);});
    enemies.forEach(enemy=>{if(!g.defeated.includes(enemy.x)){drawEnemy(c,enemy,cam,time,theme);const shot=projectile(enemy,time);if(shot)drawProjectile(c,shot,cam,time);}});
    const doorX=END-cam;if(doorX<W+60&&doorX>-80)door(c,doorX-23,138);const doorStart=Math.round(25-cam),doorEnd=Math.round(doorX);setDoorPositions(previous=>previous.start===doorStart&&previous.end===doorEnd?previous:{start:doorStart,end:doorEnd});if(g.invulnerable<1||Math.floor(time/100)%2)bear(c,g.x-cam,g.y,g.moving,g.vy!==0,g.facing,time);
   }
   frame.current=requestAnimationFrame(tick);
  }frame.current=requestAnimationFrame(tick);
  return()=>{cancelAnimationFrame(frame.current);last.current=0;window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',clear);held.current.clear();};
 },[arcade,begin,theme,platforms,bridges,gaps,boxes,enemies]);
 const press=(key:string)=>(e:React.PointerEvent<HTMLButtonElement>)=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);if(key==='jump')jump.current=true;else held.current.add(key);};
 const release=(key:string)=>()=>held.current.delete(key);
 return mounted ? createPortal(<section className={arcade?'pixel-adventure pixel-adventure--arcade':'pixel-adventure'} aria-label={arcade?'Phrase Adventure game':'CWrite inspiration game'}>
  <div ref={stage} className="pixel-game-stage" tabIndex={0} aria-label={arcade?'Game area: Arrow keys or A and D to move, W or Space to jump':'Game area: A and D to move, W or space to jump, E to enter a door'}><canvas ref={canvas} width={W} height={H} aria-label={mode==='hub'?'Farm house with Story and Drama doors':arcade?'Side-scrolling adventure with phrase boxes and creatures':'Side scrolling adventure with idea boxes and creatures'} />
   <PixelAudio/>
   <header className="pixel-adventure-header">
    <div><h2>{arcade?'Phrase Adventure':mode==='hub'?'Choose your story door':'Your adventure begins →'}</h2>
    {!arcade&&<p>{mode==='hub'?'Walk to a door and press E, or choose one below.':'Go right → A/D to move · W or Space to jump. Discover ideas and avoid spikes!'}</p>}</div>
    <button type="button" className="pixel-back" onClick={onCancel}>{arcade?'← Back to Idea Playground':'← Back to map'}</button>
   </header>
   {!props.arcade&&mode==='hub'&&<><div className="pixel-house-title">CWrite Inspiration House</div>{(['story','drama'] as const).map(doorKind=><div key={doorKind} className={`pixel-door-overlay ${doorKind}`}><button type="button" className="pixel-door-label" onClick={()=>begin(doorKind)} aria-label={`Enter ${doorKind} door${props.draftKinds?.includes(doorKind)?' · Continue draft':''}`}>{doorKind==='story'?'STORY':'DRAMA'}</button><button type="button" className="pixel-door-hitbox" onClick={()=>begin(doorKind)} aria-label={`Open ${doorKind} door`} />{nearDoor===doorKind&&<span className="pixel-enter-prompt" role="status"><kbd>E</kbd> Enter</span>}</div>)}</>}
   {mode==='level'&&<div className="pixel-game-progress" role="progressbar" aria-label="Journey progress" aria-valuenow={progress}><span style={{width:`${progress}%`}}/></div>}
   {!props.arcade&&mode==='level'&&<><div className="pixel-level-name">{props.topicName} · {kind==='story'?'Story':'Drama'}</div>{doorPositions.start>=0&&doorPositions.start<480&&<span className="pixel-level-door-label" style={{left:`${doorPositions.start/480*100}%`}}>{kind==='story'?'STORY':'DRAMA'}</span>}{doorPositions.end>0&&doorPositions.end<480&&<span className="pixel-level-door-label" style={{left:`${doorPositions.end/480*100}%`}}>WRITE</span>}<button type="button" className="pixel-skip" onClick={()=>{held.current.clear();state.current.finished=true;setRecap(true);}}>{atDoor?'Enter writing door →':'Skip to writing →'}</button></>}
   {notice&&<div className="pixel-game-notice" role="status">{notice}</div>}
   {arcade&&phraseHint&&!notice&&!phrase&&!recap&&<p className="phrase-first-instructions" role="status">Head right with the arrows and press Space to jump, or use the touch controls. Jump under the glowing boxes to collect sentence starters.</p>}
   <div className="pixel-controls" aria-label="Touch controls"><button type="button" aria-label="Move left" onPointerDown={press('left')} onPointerUp={release('left')} onPointerCancel={release('left')} onLostPointerCapture={release('left')}>◀</button><button type="button" aria-label="Move right" onPointerDown={press('right')} onPointerUp={release('right')} onPointerCancel={release('right')} onLostPointerCapture={release('right')}>▶</button>{mode==='level'&&<button type="button" aria-label="Jump" onPointerDown={press('jump')}>JUMP ↑</button>}</div>
  </div>
  {!props.arcade&&clue!==null&&<PixelClue topic={topic} clue={theme.clues[clue]} onContinue={dismiss}/>}
  {!props.arcade&&recap&&<PixelRecap topic={topic} ideas={state.current.hit.map(i=>theme.clues[i])} onContinue={ideas=>props.onFinish(kind,ideas)} onBack={()=>{setRecap(false);state.current.finished=false;if(atDoor){state.current.x=END-75;setAtDoor(false);}requestAnimationFrame(()=>stage.current?.focus());}}/>}
  {arcade&&(phrase||recap)&&<dialog
   className="pixel-dialog phrase-adventure-dialog" ref={phraseDialog} aria-labelledby="phrase-adventure-dialog-title"
   onCancel={event=>{event.preventDefault();if(phrase)dismiss();else onCancel();}}
  >
   {phrase
    ? <><small>PHRASE FOUND</small><div className="phrase-adventure-card-layout">
       <div><h3 id="phrase-adventure-dialog-title">{phrase.term}</h3><p>{phrase.meaning}</p><blockquote>{phrase.example}</blockquote></div>
       <img className="phrase-adventure-card-art" src={`/idea-playground/cards/${phrase.id}.webp`} alt="" width={320} height={320} />
       </div><button type="button" autoFocus onClick={dismiss}>Keep exploring</button></>
    : <><h3 id="phrase-adventure-dialog-title">Run complete!</h3>
      {state.current.hit.length>0
       ? <ul>{state.current.hit.map(index=><li key={index}><strong>{arcadePhraseCards[index].term}</strong> {arcadePhraseCards[index].example}</li>)}</ul>
       : <p>Jump beneath the glowing boxes to find sentence starters on your next run.</p>}
      <div className="phrase-adventure-dialog-actions">
       <button type="button" autoFocus onClick={()=>{begin('story');requestAnimationFrame(()=>stage.current?.focus());}}>Play again</button>
       <button type="button" onClick={onCancel}>Back to Idea Playground</button>
      </div></>}
  </dialog>}
 </section>, document.body) : null;
}
