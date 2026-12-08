'use client';

import {useEffect, useState} from 'react';
import './preview.css';

type Place = {
  id: string; name: string; image: string; description: string;
  area: [number, number, number, number]; sign: [number, number, number, number];
  bear: [number, number, number]; bubble: [number, number, number];
};

const places: Place[] = [
  {id:'writing', name:'Writing Studio', image:'writing.png', description:'Choose a topic, gather ideas and create your own story or drama, step by step.', area:[37.1,2,28.5,68], sign:[43.8,11.9,15.8,7.8], bear:[62,54,8.1], bubble:[71,66,18]},
  {id:'idea', name:'Idea Playground', image:'idea.png', description:'Play with prompts and explore characters, settings and surprises to spark a new idea.', area:[20.5,12.6,18.9,23], sign:[27.3,12.8,10.7,6.4], bear:[37.5,23.5,5.7], bubble:[20,35,17]},
  {id:'journey', name:'My Journey', image:'journey.png', description:'Follow your writing map to see the places you have explored and the adventures you have completed.', area:[2.8,25,16.4,21.5], sign:[5.8,30.4,9.7,6.4], bear:[17.6,32,6], bubble:[24,32,18]},
  {id:'bookshelf', name:'My Bookshelf', image:'bookshelf.png', description:'Find your saved stories and dramas, continue a draft or read a piece you have finished.', area:[7.3,45,29.4,48.5], sign:[20.3,61.7,12,7.6], bear:[33.5,65.7,9.7], bubble:[43.5,72,18]},
  {id:'backpack', name:'My Backpack', image:'backpack.png', description:'Keep the characters and creative materials you have collected ready for your next story.', area:[79.4,18,17.7,22], sign:[86.6,18,9.2,6.5], bear:[79.5,23.7,5.8], bubble:[64,39,16]},
  {id:'garden', name:'Little Garden', image:'garden.png', description:'Visit your value garden and see how the values in your writing help your plants grow.', area:[76.3,43.5,22,24], sign:[85.4,43.6,9.4,6.8], bear:[74.5,51.1,7.8], bubble:[57,68,17]},
];

export default function InteractionPreview() {
  const [active,setActive]=useState<string|null>(null);
  const [opened,setOpened]=useState<string|null>(null);
  const place=places.find(item=>item.id===active);
  const selected=places.find(item=>item.id===opened);
  useEffect(()=>{if(!opened)return;const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpened(null)};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey)},[opened]);
  return <main className="interaction-preview">
    <div className="interaction-scene" onMouseLeave={()=>setActive(null)}>
      <img className="interaction-background" src="/interaction-preview/scene.png" alt="CWrite village with six places to explore" draggable={false}/>
      {places.map(item=><button key={item.id} type="button" className="interaction-area" style={{left:`${item.area[0]}%`,top:`${item.area[1]}%`,width:`${item.area[2]}%`,height:`${item.area[3]}%`}} aria-label={`Go to ${item.name}`} onMouseEnter={()=>setActive(item.id)} onFocus={()=>setActive(item.id)} onClick={()=>setOpened(item.id)}/>)}
      <img className="interaction-bear" src={`/interaction-preview/${place?.image || 'writing.png'}`} alt="" style={{left:`${place?.bear[0] ?? 67}%`,top:`${place?.bear[1] ?? 66}%`,width:`${place?.bear[2] ?? 9}%`}} draggable={false}/>
      {place && <>
        <div aria-hidden="true" className="interaction-sign" style={{left:`${place.sign[0]}%`,top:`${place.sign[1]}%`,width:`${place.sign[2]}%`,height:`${place.sign[3]}%`}}>Go to {place.name}</div>
        <div className="interaction-bubble" data-tail={['idea','backpack','garden'].includes(place.id)?'right':'left'} style={{left:`${place.bubble[0]}%`,top:`${place.bubble[1]}%`,width:`${place.bubble[2]}%`}} role="status">{place.description}</div>
      </>}
      <div className="interaction-hint">Hover over a place to explore</div>
    </div>
    <nav className="interaction-mobile-nav" aria-label="Explore the village">{places.map(item=><button key={item.id} onFocus={()=>setActive(item.id)} onClick={()=>{setActive(item.id);setOpened(item.id)}}>Go to {item.name}</button>)}</nav>
    {selected && <div className="interaction-dialog-backdrop" onClick={()=>setOpened(null)}><section className="interaction-dialog" role="dialog" aria-modal="true" aria-labelledby="interaction-dialog-title" onClick={event=>event.stopPropagation()}><button className="interaction-dialog-close" onClick={()=>setOpened(null)} aria-label="Close">×</button><h1 id="interaction-dialog-title">{selected.name}</h1><p>{selected.description}</p><p className="interaction-dialog-note">This is an interaction preview. The destination is not connected yet.</p><button className="interaction-dialog-back" onClick={()=>setOpened(null)}>Back to the village</button></section></div>}
  </main>;
}
