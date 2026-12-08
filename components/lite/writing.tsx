'use client';
import {ChevronRight, Download, Printer, Map} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import type {Story} from '@/lib/types';
import {STAGES, QUESTIONS} from '@/lib/types';
import {Bear, WoodTitle} from './common';
export {default as WritingPage} from './story-writing-page';
export function Mountain({ story, onContinue }: {
    story: Story;
    onContinue: () => void;
}) { return <div className="mountain-page"><WoodTitle>Your story mountain</WoodTitle><p className="page-intro">A little climb. A big adventure. Plan what happens along the way.</p><div className="mountain-card cream-panel"><svg viewBox="0 0 1000 325" className="mountain-illustration" role="img" aria-label="Freytag story mountain with five stages"><defs><linearGradient id="mountain-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a1b279" stopOpacity=".3"/><stop offset="1" stopColor="#a1b279" stopOpacity=".03"/></linearGradient></defs><path d="M80 278L285 175L500 42L715 175L920 278Z" fill="url(#mountain-fill)"/><path d="M80 278L285 175L500 42L715 175L920 278" stroke="#778d4f" strokeWidth="6" strokeLinejoin="round" fill="none"/>{[[80, 278], [285, 175], [500, 42], [715, 175], [920, 278]].map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="18" fill={story.sections[i] ? '#8fa755' : '#fffaf0'} stroke="#75864f" strokeWidth="3"/><text x={x} y={y + 6} textAnchor="middle" fontSize="17" fill={story.sections[i] ? 'white' : '#75864f'}>{i + 1}</text></g>)}</svg><div className="mountain-stages">{STAGES.map((name, i) => <div key={name}><b>{i + 1} · {name}</b><p>{QUESTIONS[i]}</p></div>)}</div></div><div className="mountain-bottom"><Bear pose="Cagentsleep.webp" responsePose="cagent-thinking.webp" variant="review" hints={["How does the ending follow the choice?","Which detail makes your story clearer?"]} message="Your cards have ideas. Now turn them into your own story!"/><button className="purple-button" onClick={onContinue}>Let’s start writing<ChevronRight size={18}/></button></div></div>; }
export function FinishPage({ story, onChange, onBack, onPublish, publishing }: {
    story: Story;
    onChange: (s: Story) => void;
    onBack: () => void;
    onPublish: () => void;
    publishing: boolean;
}) {

    function download() { const blob = new Blob([story.title + '\n\n' + story.sections.join('\n\n')], { type: 'text/plain;charset=utf-8' }), url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = story.title.replace(/[^a-z0-9]/gi, '_') + '.txt'; a.click(); URL.revokeObjectURL(url); }
    return <div className="finish-page"><WoodTitle>Your story, ready to share</WoodTitle><div className="finish-layout"><article className="cream-panel story-paper"><label className="title-label"><span>Story title <small>Click below to edit</small></span><input aria-label="Story title" placeholder="Give your story a title" value={story.title} onChange={e => onChange({ ...story, title: e.target.value })} maxLength={120}/></label><div className="story-byline">An adventure by you · {story.sections.join(' ').trim().split(/\s+/).length} words</div>{story.sections.map((s, i) => <section key={i}><h3>{STAGES[i]}</h3><ReactMarkdown allowedElements={['p', 'strong', 'em', 'ul', 'ol', 'li', 'br']} unwrapDisallowed>{s}</ReactMarkdown></section>)}</article><aside><Bear pose="cagent-thinking.webp" responsePose="cagent-celebrate-v2.webp" variant="review" hints={["How does the ending follow the choice?","Which detail makes your story clearer?"]} message="Read it once more. Do your character’s choices make sense?"/><section className="cream-panel final-check"><h3>One last look</h3><p>Does my character have a goal?</p><p>Do my events connect to one another?</p><p>Does my ending follow my character’s choice?</p><p>Which part are you proudest of?</p><button className="outline-button" onClick={download}><Download size={16}/>Download story</button><button className="outline-button" onClick={() => window.print()}><Printer size={16}/>Print story</button><button className="text-button" onClick={onBack}>← Keep editing</button><button className="purple-button" disabled={publishing || !story.title.trim() || !story.sections.every(s => s.trim())} onClick={onPublish}><Map size={17}/>{publishing ? 'Saving your adventure…' : 'Save to My Writing Map'}</button></section></aside></div></div>;
}
