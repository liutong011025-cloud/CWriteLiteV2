'use client';

import { useEffect, useRef, useState } from 'react';
import './inspiration-explore.css';

export type InspirationIdea = { label: string; type: 'object' | 'setting' | 'goal' };
type Point = { x: number; y: number };
type Direction = 'up' | 'down' | 'left' | 'right';
type Discovery = { id: string; x: number; y: number; icon: string; name: string; prompt: string; example: string; type: InspirationIdea['type'] };

const discoveries: Discovery[] = [
  { id: 'bottle', x: 25, y: 73, icon: '✉', name: 'A message in a bottle', prompt: 'Who left this message? What could it say?', example: 'A lost fish left a map inside.', type: 'object' },
  { id: 'coral', x: 52, y: 57, icon: '✿', name: 'A quiet coral reef', prompt: 'What is different about this reef? Who might need help?', example: 'The coral has lost its colours.', type: 'setting' },
  { id: 'shell', x: 78, y: 72, icon: '✦', name: 'A mysterious shell', prompt: 'Where did this shell come from? What secret could it hold?', example: 'The shell can open a hidden door.', type: 'object' },
];
const keys: Record<string, Direction> = { w: 'up', arrowup: 'up', s: 'down', arrowdown: 'down', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
const start = { x: 50, y: 85 };
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const distance = (a: Point, b: Point) => Math.hypot((a.x - b.x) * 1.2, (a.y - b.y) * 1.8);

export default function InspirationExplore({ onContinue, onSkip }: { onContinue: (idea: InspirationIdea) => void; onSkip: () => void }) {
  const [position, setPosition] = useState<Point>(start);
  const positionRef = useRef(position);
  const [active, setActive] = useState<Discovery | null>(null);
  const activeRef = useRef<Discovery | null>(null);
  const [answer, setAnswer] = useState('');
  const [visited, setVisited] = useState<string[]>([]);
  const [moving, setMoving] = useState(false);
  const [facing, setFacing] = useState<'left' | 'right'>('right');
  const dialogRef = useRef<HTMLElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const held = useRef(new Set<Direction>());
  const last = useRef(0);
  const nearest = discoveries.reduce((best, item) => distance(position, item) < distance(position, best) ? item : best, discoveries[0]);
  const nearby = distance(position, nearest) < 18 ? nearest : null;
  function open(item: Discovery) {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    held.current.clear();
    setMoving(false);
    setAnswer('');
    setActive(item);
    activeRef.current = item;
    setVisited(v => v.includes(item.id) ? v : [...v, item.id]);
  }
  function close() { setActive(null); activeRef.current = null; requestAnimationFrame(() => previousFocus.current?.focus()); }

  useEffect(() => {
    if (!active) return;
    function handleDialogKey(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, input, select, [tabindex]:not([tabindex="-1"])') || []);
      if (!focusable.length) return;
      const first = focusable[0], lastItem = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); lastItem.focus(); }
      else if (!event.shiftKey && document.activeElement === lastItem) { event.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', handleDialogKey);
    return () => document.removeEventListener('keydown', handleDialogKey);
  }, [active]);

  useEffect(() => {
    function down(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (activeRef.current || target?.closest('input,textarea,select,[contenteditable="true"]') || (target?.closest('button,a') && !target.closest('.inspiration-game'))) return;
      const key = event.key.toLowerCase();
      if (keys[key]) { event.preventDefault(); held.current.add(keys[key]); }
      if (key === 'e' && !event.repeat) {
        const item = discoveries.find(d => distance(positionRef.current, d) < 18);
        if (item) { event.preventDefault(); open(item); }
      }
    }
    function up(event: KeyboardEvent) { const dir = keys[event.key.toLowerCase()]; if (dir) held.current.delete(dir); }
    function clear() { held.current.clear(); setMoving(false); }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
    let frame = 0;
    const tick = (time: number) => {
      const dt = last.current ? Math.min((time - last.current) / 1000, .05) : 0;
      last.current = time;
      const h = held.current;
      const dx = Number(h.has('right')) - Number(h.has('left'));
      const dy = Number(h.has('down')) - Number(h.has('up'));
      if ((dx || dy) && !activeRef.current) {
        const unit = Math.hypot(dx, dy);
        const p = positionRef.current;
        const next = { x: clamp(p.x + dx / unit * 24 * dt, 7, 93), y: clamp(p.y + dy / unit * 30 * dt, 48, 91) };
        positionRef.current = next; setPosition(next); setMoving(true);
        if (dx) setFacing(dx < 0 ? 'left' : 'right');
      } else setMoving(false);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); held.current.clear(); last.current = 0; };
  }, []);
  const press = (dir: Direction) => (event: React.PointerEvent<HTMLButtonElement>) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); held.current.add(dir); };
  const release = (dir: Direction) => () => held.current.delete(dir);

  return <section className="inspiration-explore" aria-label="Ocean inspiration exploration">
    <div className="inspiration-heading"><div><span className="inspiration-kicker">OCEAN &amp; CORAL · A LITTLE DISCOVERY</span><h2>Find a story beneath the waves</h2><p>Explore the reef and discover an idea for your writing.</p></div><button className="inspiration-skip" type="button" onClick={onSkip}>Skip exploration →</button></div>
    <div className="inspiration-game" aria-label="Ocean exploration area">
      <div className="inspiration-help"><b>Explore the reef</b><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys to move · <kbd>E</kbd> to discover</span></div>
      {discoveries.map(item => <button type="button" key={item.id} style={{left:`${item.x}%`,top:`${item.y}%`}} className={`inspiration-discovery ${visited.includes(item.id)?'visited':''} ${nearby?.id===item.id?'nearby':''}`} aria-label={`${item.name}${nearby?.id===item.id?', explore':'; move closer to explore'}`} onClick={() => { if (distance(positionRef.current, item) < 18) open(item); }}><span>{item.icon}</span><i aria-hidden="true">✧</i></button>)}
      <div className={`inspiration-player ${moving?'moving':''} ${facing==='left'?'face-left':''}`} style={{left:`${position.x}%`,top:`${position.y}%`}} aria-label="Cagent explorer"><span className="inspiration-shadow"/><img src="/Cagentnormal.webp" alt="" draggable={false}/></div>
      {nearby && !active && <button type="button" className="inspiration-interact" onClick={() => open(nearby)}><kbd>E</kbd> Explore {nearby.name}</button>}
      <div className="inspiration-count">✦ {visited.length} / {discoveries.length} discovered</div>
    </div>
    <div className="inspiration-bottom"><p>Walk near a glowing discovery, then press <b>E</b> to explore.</p><div className="inspiration-dpad" aria-label="Movement controls"><button type="button" aria-label="Move up" onPointerDown={press('up')} onPointerUp={release('up')} onPointerCancel={release('up')} onLostPointerCapture={release('up')}>▲</button><button type="button" aria-label="Move left" onPointerDown={press('left')} onPointerUp={release('left')} onPointerCancel={release('left')} onLostPointerCapture={release('left')}>◀</button><button type="button" aria-label="Move down" onPointerDown={press('down')} onPointerUp={release('down')} onPointerCancel={release('down')} onLostPointerCapture={release('down')}>▼</button><button type="button" aria-label="Move right" onPointerDown={press('right')} onPointerUp={release('right')} onPointerCancel={release('right')} onLostPointerCapture={release('right')}>▶</button></div></div>
    {active && <div className="inspiration-dialog-shade" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}><section ref={dialogRef} className="inspiration-dialog" role="dialog" aria-modal="true" aria-labelledby="discovery-title"><button type="button" className="inspiration-close" onClick={close} aria-label="Close discovery">×</button><div className="inspiration-dialog-icon">{active.icon}</div><span className="inspiration-kicker">YOU DISCOVERED</span><h3 id="discovery-title">{active.name}</h3><p>{active.prompt}</p><label htmlFor="inspiration-answer">Your idea <small>— a few words are enough</small></label><textarea id="inspiration-answer" autoFocus value={answer} onChange={e => setAnswer(e.target.value)} maxLength={300} placeholder={`For example: ${active.example}`}/><div className="inspiration-actions"><button type="button" className="inspiration-back" onClick={close}>Keep exploring</button><button type="button" className="inspiration-use" disabled={!answer.trim()} onClick={() => onContinue({label: answer.trim(), type: active.type})}>Use my idea →</button></div><p className="inspiration-note">Your idea will be saved with your writing. You can decide how to use it.</p></section></div>}
  </section>;
}
