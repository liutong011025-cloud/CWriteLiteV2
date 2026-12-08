import { resolve } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { adventureTopic } from './adventure-topics';
import { placeDramaBubble, type Rect } from './drama-bubble-layout';
import { DRAMA_ACTOR_WIDTH, sceneTitle } from './drama';
import { videoAsset } from './video-assets';
import type { ComicSource } from './drama-comic-source';

const CARD = 656, PAD = 24, GAP = 4, PICTURE = 640, STAGE = 440;
const INK = '#452f26', PAPER = '#fff8e9', BORDER = '#aa8354';
const fontfile = resolve('public/fonts/Nunito-Regular.ttf');
const escape = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;'})[c]!);
const color = (markup: string, foreground = INK) => `<span foreground="${foreground}">${markup}</span>`;
const bound = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const svg = (w: number, h: number, inside: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${inside}</svg>`);
const rect = (x: number,y: number,w: number,h: number,fill: string,stroke = 'none',r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;

async function text(markup: string, size: number, width: number, maxHeight?: number) {
    const make = (height?: number) => sharp({text:{text:markup, font:`Nunito ${size}`, fontfile, width, height, rgba:true, wrap:'word-char', spacing:2}}).png().toBuffer({resolveWithObject:true});
    const image = await make();
    return maxHeight && image.info.height > maxHeight ? make(maxHeight) : image;
}

async function stagePicture(scene: ComicSource['scenes'][number], source: ComicSource, get: (url:string)=>Promise<Buffer>) {
    const scale = scene.layout ? PICTURE/scene.layout.width : 1;
    const stage = {width:PICTURE,height:scene.layout ? Math.round(scene.layout.height*scale) : STAGE};
    const stageHeight=stage.height;
    const layers: OverlayOptions[] = [];
    const background = await get(scene.background);
    const topic = adventureTopic(source.topic);
    let wallpaper: Buffer;
    if (scene.background === '/adventure/world.webp' && topic) {
        const width = PICTURE * 2.5, height = Math.round(stageHeight * 2.5);
        const enlarged = await sharp(background).resize(width,height,{fit:'cover'}).png().toBuffer();
        wallpaper = await sharp(enlarged).extract({
            left:Math.round((width-PICTURE)*topic.viewX/100), top:Math.round((height-stageHeight)*topic.viewY/100), width:PICTURE, height:stageHeight,
        }).png().toBuffer();
    } else {
        wallpaper = await sharp(background).resize(PICTURE,stageHeight,{fit:'cover'}).png().toBuffer();
    }
    const cast = new Map(source.cast.map(c=>[c.id,c]));
    const actors: {id: string; name: string; bounds: Rect}[] = [];
    for (const actor of scene.actors) {
        const character = cast.get(actor.characterId);
        if (!character) throw new Error('A character is missing from the comic.');
        let picture = sharp(await get(character.image)).resize({width:Math.round(PICTURE*DRAMA_ACTOR_WIDTH/100*actor.scale)});
        if (actor.flipped) picture = picture.flop();
        const {data,info} = await picture.png().toBuffer({resolveWithObject:true});
        const left = Math.round(PICTURE*actor.x/100-info.width/2), top = Math.round(stageHeight*actor.y/100-info.height);
        const width = Math.min(PICTURE,left+info.width)-Math.max(left,0), height = Math.min(stageHeight,top+info.height)-Math.max(top,0);
        actors.push({id:character.id,name:character.name,bounds:{left,top,width:info.width,height:info.height}});
        if (width <= 0 || height <= 0) continue;
        const crop = width===info.width && height===info.height ? data : await sharp(data).extract({left:Math.max(-left,0),top:Math.max(-top,0),width,height}).png().toBuffer();
        layers.push({input:crop,left:Math.max(left,0),top:Math.max(top,0)});
    }
    const bounds = actors.map(a=>a.bounds), occupied: Rect[] = [];
    const shown = new Set<number>();
    for (const actor of actors) {
        const name = actor.name.trim() || 'Character';
        const label = await text(color(`<b>${escape(name)}</b>`),12,142,32);
        const labelWidth = label.info.width+14;
        const lx = Math.round(bound(actor.bounds.left+(actor.bounds.width-labelWidth)/2,3,PICTURE-labelWidth-3));
        const ly = Math.round(bound(actor.bounds.top+actor.bounds.height,0,stageHeight-label.info.height-11));
        layers.push({input:svg(labelWidth,label.info.height+8,rect(1,1,labelWidth-2,label.info.height+6,PAPER,BORDER,5)),left:lx,top:ly},{input:label.data,left:lx+7,top:ly+4});
    }
    for (const actor of actors) {
        const index = scene.lines.findIndex(line=>line.characterId===actor.id && line.kind!=='action');
        if (index < 0) continue;
        const line = scene.lines[index];
        const thought = line.kind==='thought';
        const title = actor.name.trim() || 'Character';
        const chars = Array.from(line.text.replace(/\s+/g,' '));
        const excerpt = chars.length > 116 ? chars.slice(0,115).join('').trimEnd()+'…' : chars.join('');
        const saved = scene.layout?.bubbles.find(b=>b.characterId===actor.id);
        const left = saved ? Math.round(bound(saved.left*scale,0,PICTURE-24)) : 0;
        const top = saved ? Math.round(bound(saved.top*scale,0,stageHeight-24)) : 0;
        const fixed = saved ? {left,top,
            width:Math.round(bound(saved.width*scale,24,PICTURE-left)), height:Math.round(bound(saved.height*scale,24,stageHeight-top)),
            side:saved.side, anchor:saved.anchor*scale,
        } : null;
        const pad = fixed ? Math.min(10,Math.max(4,Math.round(9*scale))) : 11;
        const textHeight = fixed ? Math.max(12,fixed.height-pad*2) : 133;
        const body = color(`<b>${escape(title)}</b>\n${escape(excerpt)}`,thought?'#4d426f':INK);
        const size = fixed ? Math.max(8,Math.round(saved!.fontSize*scale)) : 14;
        const bubbleText = await text(body,size,fixed?Math.max(12,fixed.width-pad*2):183,textHeight);
        const width = fixed?.width ?? Math.max(92,bubbleText.info.width+22), height = fixed?.height ?? bubbleText.info.height+17;
        const place = fixed ?? placeDramaBubble(actor.bounds,{width,height},stage,bounds,occupied);
        occupied.push(place);
        const x = Math.round(place.left), y = Math.round(place.top);
        const horizontal = place.side==='above'||place.side==='below';
        const ax = horizontal ? x+place.anchor : place.side==='left' ? x+width-1 : x+1;
        const ay = horizontal ? (place.side==='above'?y+height-1:y+1) : y+place.anchor;
        const dx = place.side==='left'?1:place.side==='right'?-1:0, dy = place.side==='above'?1:place.side==='below'?-1:0;
        const stroke = thought?'#8771ae':'#826042', fill = thought?'#f1eaff':'#fffdf3';
        const tail = thought ? [4,10].map((d,i)=>`<circle cx="${ax+dx*d}" cy="${ay+dy*d}" r="${i?2:3}" fill="${fill}" stroke="${stroke}"/>`).join('')
            : `<path d="M ${ax+dy*8} ${ay+dx*8} L ${ax+dx*10} ${ay+dy*10} L ${ax-dy*8} ${ay-dx*8}" fill="${fill}" stroke="${stroke}"/>`;
        layers.push({input:svg(PICTURE,stageHeight,rect(x+1,y+1,width-2,height-2,fill,stroke,11)+tail),left:0,top:0},{input:bubbleText.data,left:x+pad,top:y+(fixed?pad:8)});
        if (chars.length<=(fixed?45:116) && line.text===excerpt) shown.add(index);
    }
    return { image:await sharp(wallpaper).composite(layers).png().toBuffer(), stageHeight, needsTranscript:shown.size<scene.lines.length };
}

async function comicPanel(scene: ComicSource['scenes'][number], index: number, source: ComicSource, get: (url:string)=>Promise<Buffer>) {
    const {image,stageHeight,needsTranscript} = await stagePicture(scene,source,get);
    const heading = await text(color(`<b>${escape(sceneTitle(index,scene.name))}</b>`),24,CARD-36,69);
    const description = scene.description ? await text(color(escape(scene.description)),19,CARD-36,1900) : null;
    const cast = new Map(source.cast.map(c=>[c.id,c.name]));
    const lines = needsTranscript ? scene.lines.map(line=>{
        const label = line.kind==='action'?'Action':`${cast.get(line.characterId) || 'Character'} ${line.kind==='thought'?'thinks':'says'}`;
        return `<b>${escape(label)}:</b> ${escape(line.text)}`;
    }).join('\n') : '';
    const notes = scene.notes ? `<b>Stage directions:</b> ${escape(scene.notes)}` : '';
    const extras = [notes,lines].filter(Boolean).join('\n\n');
    const transcript = extras ? await text(color(extras,'#635044'),16,CARD-36,2450) : null;
    const artY = 16+heading.info.height+12, transcriptY = artY+stageHeight+13;
    const descriptionY = transcript ? transcriptY+transcript.info.height+12 : transcriptY;
    const height = descriptionY+(description?.info.height??0)+15;
    const elements: OverlayOptions[] = [
        {input:svg(CARD,height,`<rect width="${CARD}" height="${height}" fill="${PAPER}"/>`+rect(7,artY-1,PICTURE+2,stageHeight+2,INK,INK)),left:0,top:0},
        {input:heading.data,left:18,top:16},{input:image,left:8,top:artY},
    ];
    if (transcript) elements.push({input:transcript.data,left:18,top:transcriptY});
    if (description) elements.push({input:description.data,left:18,top:descriptionY});
    return {height,data:await sharp({create:{width:CARD,height,channels:4,background:'#f8eed7'}}).composite(elements).png().toBuffer()};
}

export async function renderDramaComic(source: ComicSource) {
    if (!source.scenes.length || source.scenes.length > 6) throw new Error('A comic needs between one and six scenes.');
    const cache = new Map<string,Promise<Buffer>>();
    const get = (url: string) => {
        let asset = cache.get(url);
        if (!asset) {
            asset = (async()=>{
                if (url.startsWith('/') && !/\.(?:png|jpe?g|webp)$/i.test(url)) throw new Error('Unsupported scene picture.');
                const raw = await videoAsset(url,8*1024*1024);
                const {format,width,height} = await sharp(raw,{limitInputPixels:24_000_000}).metadata();
                if (!format || !['png','jpeg','webp'].includes(format) || !width || !height || width*height>24_000_000) throw new Error('Unsupported scene picture.');
                return sharp(raw,{limitInputPixels:24_000_000}).autoOrient().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:94}).toBuffer();
            })();
            cache.set(url,asset);
        }
        return asset;
    };
    const columns = source.scenes.length===1?1:2;
    const width = PAD*2+columns*CARD+(columns-1)*GAP;
    const heading = await text(color(`<b>${escape(source.title || 'My Drama')}</b>`),37,width-2*PAD,105);
    const subheading = await text(color(`DRAMA COMIC  ·  ${source.scenes.length} ${source.scenes.length===1?'SCENE':'SCENES'}`,'#886640'),15,width-2*PAD);
    const elements: OverlayOptions[] = [{input:heading.data,left:PAD,top:PAD},{input:subheading.data,left:PAD,top:PAD+heading.info.height+8}];
    const gridTop=PAD+heading.info.height+subheading.info.height+27;
    let y = gridTop, row:Awaited<ReturnType<typeof comicPanel>>[]=[];
    for (const [index,scene] of source.scenes.entries()) {
        row.push(await comicPanel(scene,index,source,get));
        if (row.length===columns || index===source.scenes.length-1) {
            const rowHeight=Math.max(...row.map(panel=>panel.height));
            for(const [column,panel] of row.entries()) {
                const data=panel.height===rowHeight?panel.data:await sharp(panel.data).extend({bottom:rowHeight-panel.height,left:0,right:0,top:0,background:PAPER}).png().toBuffer();
                elements.push({input:data,left:PAD+column*(CARD+GAP),top:y});
            }
            if (row.length<columns) elements.push({input:svg(CARD,rowHeight,`<rect width="${CARD}" height="${rowHeight}" fill="${PAPER}"/>`),left:PAD+CARD+GAP,top:y});
            y+=rowHeight+GAP;
            row=[];
        }
    }
    const outerHeight=y+PAD;
    const frame=svg(width,outerHeight,rect(3,3,width-6,outerHeight-6,'#f8eed7',BORDER,13)+`<rect x="${PAD-GAP}" y="${gridTop-GAP}" width="${width-2*(PAD-GAP)}" height="${y-gridTop+GAP}" fill="${INK}"/>`);
    const result = sharp({create:{width,height:outerHeight,channels:3,background:PAPER}}).composite([{input:frame,left:0,top:0},...elements]);
    const image = await result.webp({quality:88}).toBuffer();
    if (image.length>3*1024*1024) {
        const smaller=await result.webp({quality:68}).toBuffer();
        if (smaller.length>4*1024*1024) throw new Error('The comic image is too large.');
        return smaller;
    }
    return image;
}
