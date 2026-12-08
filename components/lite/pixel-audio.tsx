'use client';
import {useEffect, useRef, useState} from 'react';
import './pixel-audio.css';

// A small original, local chiptune. No audio service or downloads are needed.
const melody=[76,79,83,79,74,77,81,77,72,76,79,76,71,74,79,74,76,79,83,86,84,81,79,76,77,81,84,81,79,76,74,null];
const bass=[48,null,55,null,50,null,57,null,48,null,55,null,47,null,55,null,48,null,55,null,53,null,60,null,50,null,57,null,43,null,55,null];
const frequency=(note:number)=>440*Math.pow(2,(note-69)/12);
const STEP=.18;

export default function PixelAudio({active=true}:{active?:boolean}) {
 const ctxRef=useRef<AudioContext|null>(null),gainRef=useRef<GainNode|null>(null),timerRef=useRef<ReturnType<typeof setInterval>|null>(null);
 const wanted=useRef(true),alive=useRef(true),index=useRef(0),next=useRef(0);
 const startRef=useRef<()=>void>(()=>{});
 const [playing,setPlaying]=useState(false);
 useEffect(()=>{
  alive.current=true;
  function instrument(ctx:AudioContext,output:GainNode,note:number,time:number,type:OscillatorType,volume:number,duration:number){
   const oscillator=ctx.createOscillator(),envelope=ctx.createGain();
   oscillator.type=type;oscillator.frequency.setValueAtTime(frequency(note),time);
   envelope.gain.setValueAtTime(0.0001,time);envelope.gain.exponentialRampToValueAtTime(volume,time+.012);
   envelope.gain.exponentialRampToValueAtTime(.0001,time+duration);
   oscillator.connect(envelope);envelope.connect(output);oscillator.start(time);oscillator.stop(time+duration+.02);
  }
  function schedule(){
   const ctx=ctxRef.current,output=gainRef.current;if(!ctx||!output||ctx.state!=='running'||!wanted.current)return;
   if(next.current<ctx.currentTime)next.current=ctx.currentTime+.04;
   while(next.current<ctx.currentTime+.22){const step=index.current%melody.length;const lead=melody[step],low=bass[step];if(lead!==null)instrument(ctx,output,lead,next.current,'square',.09,.15);if(low!==null)instrument(ctx,output,low,next.current,'triangle',.13,.23);index.current++;next.current+=STEP;}
  }
  async function start(){
   if(!active||!wanted.current||!alive.current)return;
   try{
    let ctx=ctxRef.current;
    if(!ctx){ctx=new AudioContext();ctxRef.current=ctx;const output=ctx.createGain();output.gain.value=.22;output.connect(ctx.destination);gainRef.current=output;}
    if(ctx.state!=='running')await ctx.resume();
    if(!alive.current||!wanted.current||ctx.state!=='running')return;
    setPlaying(true);if(!timerRef.current){next.current=ctx.currentTime+.04;timerRef.current=setInterval(schedule,100);schedule();}
   }catch{if(alive.current)setPlaying(false);}
  }
  startRef.current=()=>{void start();};
  const unlock=()=>{if(wanted.current&&!timerRef.current)void start();};
  if(active)void start();
  window.addEventListener('pointerdown',unlock);window.addEventListener('keydown',unlock);
  return()=>{alive.current=false;startRef.current=()=>{};window.removeEventListener('pointerdown',unlock);window.removeEventListener('keydown',unlock);if(timerRef.current)clearInterval(timerRef.current);timerRef.current=null;const ctx=ctxRef.current;ctxRef.current=null;gainRef.current=null;if(ctx&&ctx.state!=='closed')void ctx.close().catch(()=>{});};
 },[active]);
 function toggle(){
  const ctx=ctxRef.current;
  if(playing){wanted.current=false;setPlaying(false);if(timerRef.current)clearInterval(timerRef.current);timerRef.current=null;if(ctx&&ctx.state==='running')void ctx.suspend();}
  else {wanted.current=true;startRef.current();}
 }
 return <button type="button" className="pixel-audio-toggle" onClick={toggle} aria-label={playing?'Turn game music off':'Turn game music on'} aria-pressed={playing} title={playing?'Turn music off':'Turn music on'}><span aria-hidden="true">{playing?'♫':'♪'}</span><span>{playing?'Music on':'Music off'}</span></button>;
}
