import {writeFile} from 'node:fs/promises';
import {renderDramaComic} from '../lib/drama-comic-render.ts';
import sharp from 'sharp';
const actors=[{characterId:'fox',x:29,y:88,scale:1,flipped:false},{characterId:'rabbit',x:70,y:88,scale:1,flipped:false}];
const cast=[{id:'fox',name:'Fox',image:'/dramacharacter/Fox Vendor.webp'},{id:'rabbit',name:'Rabbit',image:'/dramacharacter/Rabbit Postman.webp'}];
const source={title:"The fox, the rabbit & the lost letter",topic:'ocean',cast,scenes:[
{id:'woods',name:'The forest',background:'/storybook-forest.webp',description:'The forest is quiet after the rain. Fox finds a letter under a tree and asks Rabbit to help.',notes:'',actors,lines:[{characterId:'fox',kind:'dialogue',text:'Can you help me find the owner of this letter?'},{characterId:'rabbit',kind:'thought',text:'I think I know whose letter this is.'}]},
{id:'home',name:'Back at the farm',background:'/farm-home-background.webp',description:'The friends hurry back to the farm to return the letter. Everyone gathers near the gate.',notes:'Fox points towards the fence.',actors:actors.map(a=>({...a,flipped:true})),lines:[{characterId:'fox',kind:'dialogue',text:'We returned the letter!'},{characterId:'rabbit',kind:'thought',text:'I am glad we worked together.'}]}
]};
const image=await renderDramaComic(source);
const md=await sharp(image).metadata();
console.log({bytes:image.length,width:md.width,height:md.height,format:md.format});
await writeFile('outputs/drama-comic-preview.webp',image);
