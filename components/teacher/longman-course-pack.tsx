'use client';

import { useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Compass, Download, GraduationCap, Lightbulb, PenLine, Theater } from 'lucide-react';
import { parseCoursePack } from '@/lib/course-pack';
import courseFile from '@/public/course-packs/longman-elect-4a.cwrite.json';
import './longman-course-pack.css';

const pack = parseCoursePack(courseFile);
const modules = [...new Set(pack.chapters.map(chapter => chapter.module))];

export default function CoursePack() {
  const [chapterNumber, setChapterNumber] = useState(1);
  const [kind, setKind] = useState<'story' | 'drama'>('story');
  const [view, setView] = useState<'teacher' | 'student'>('teacher');
  const [showHint, setShowHint] = useState(false);
  const chapter = pack.chapters[chapterNumber - 1];
  const task = chapter[kind];

  return <main className="course-pack">
    <div className="course-pack-nav">
      <a href="/" className="course-pack-brand"><img src="/cwrite-lite-logo.webp" alt="CWriteLite" /></a>
      <a href="/" className="course-pack-back"><ArrowLeft size={16} /> CWriteLite</a>
      <div className="course-pack-view-switch" role="group" aria-label="Preview view">
        <button type="button" aria-pressed={view === 'teacher'} onClick={() => setView('teacher')}><GraduationCap size={18} /> Teacher preview</button>
        <button type="button" aria-pressed={view === 'student'} onClick={() => setView('student')}><PenLine size={16} /> Student preview</button>
      </div>
    </div>

    <header className="course-pack-hero">
      <img src="/adventure/world.webp" alt="" />
      <div className="course-pack-hero-copy">
        <p>{pack.region} English · {pack.level}</p>
        <h1>{pack.title}</h1>
        <span>{pack.edition} · {pack.chapters.length} chapters</span>
      </div>
      {view === 'teacher' && <a className="course-pack-download" href="/course-packs/longman-elect-4a.cwrite.json" download><Download size={17} /> Download course pack</a>}
    </header>

    <div className="course-pack-body">
      <nav className="course-pack-map" aria-label="Course chapters">
        <h2><Compass size={23} /> Writing Map</h2>
        {modules.map(module => <section key={module}>
          <h3>{module}</h3>
          {pack.chapters.filter(item => item.module === module).map(item => <button key={item.chapter} type="button" aria-current={chapterNumber === item.chapter ? 'step' : undefined}
            onClick={() => { setChapterNumber(item.chapter); setShowHint(false); }}>
            <span className="course-pack-chapter-number">{item.chapter}</span>
            <span>{item.name}</span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>)}
        </section>)}
      </nav>

      <article className="course-pack-lesson" aria-labelledby="course-lesson-title">
        <div className="course-pack-lesson-heading">
          <div>
            <p>Chapter {chapter.chapter}{view === 'teacher' && ` · Textbook pp. ${chapter.pages}`}</p>
            <h2 id="course-lesson-title">{chapter.name}</h2>
          </div>
          <div className="course-pack-task-switch" role="group" aria-label="Writing type">
            <button type="button" aria-pressed={kind === 'story'} onClick={() => { setKind('story'); setShowHint(false); }}><BookOpen size={17} /> Story</button>
            <button type="button" aria-pressed={kind === 'drama'} onClick={() => { setKind('drama'); setShowHint(false); }}><Theater size={18} /> Drama</button>
          </div>
        </div>

        <section className="course-pack-mission">
          <h3>{task.title}</h3>
          <p>{task.prompt}</p>
          <ol>{task.plan.map(step => <li key={step}>{step}</li>)}</ol>
        </section>

        <div className="course-pack-language">
          <section>
            <h3>Grammar focus</h3>
            <p>{chapter.grammar}</p>
            <p className="course-pack-example">{chapter.example}</p>
          </section>
          <section>
            <h3>Word bank</h3>
            <ul>{chapter.words.map(word => <li key={word}>{word}</li>)}</ul>
          </section>
        </div>

        {view === 'teacher' ? <section className="course-pack-checks">
          <h3>What to look for</h3>
          <ul>{chapter.checks.map(check => <li key={check}>{check}</li>)}</ul>
        </section> : <div className="course-pack-hint">
          <img src="/cagent-board.webp" alt="" />
          <div>
            <button type="button" aria-expanded={showHint} aria-controls="course-pack-hint-text" onClick={() => setShowHint(current => !current)}><Lightbulb size={17} /> {showHint ? 'Hide sample hint' : 'See a sample Cagent hint'}</button>
            <p id="course-pack-hint-text" hidden={!showHint}>{task.hint}</p>
          </div>
        </div>}
      </article>
    </div>

    <p className="course-pack-source">Original CWriteLite writing activities aligned with the <a href={pack.source} target="_blank" rel="noreferrer">Pearson 4A contents and language focus</a>.</p>
  </main>;
}
