import { parseCourseLesson, parseCoursePackInfo, type CourseLesson, type CoursePackInfo } from './course-pack';

export type MapTopic = {id:string;name:string;grammar:string;x:number;y:number;lesson?:CourseLesson};
export type TeacherMap = {id:string;name:string;topics:MapTopic[];topicsPerUnlock?:number;coursePack?:CoursePackInfo;imageUrl:string;imageFingerprint:string;imageVisualSpec?:string;updatedAt:string};
const coord=(v:unknown,fallback:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(3,Math.min(97,v)):fallback;
export function parseMapInput(input:unknown):Pick<TeacherMap,'id'|'name'|'topics'|'topicsPerUnlock'|'coursePack'> {
  if(!input||typeof input!=='object')throw new Error('Invalid map.');
  const m=input as any,id=String(m.id||''),name=String(m.name||'').trim();
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||!name||name.length>80)throw new Error('Give the map a name of up to 80 characters.');
  if(!Array.isArray(m.topics)||m.topics.length<1||m.topics.length>12)throw new Error('Add between 1 and 12 topics.');
  const ids=new Set<string>();
  const topics = m.topics.map((raw:any,index:number) => {
    const tid = String(raw?.id || '');
    const title = String(raw?.name || '').trim();
    const grammar = String(raw?.grammar || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(tid) || ids.has(tid)) throw new Error('The draft has an invalid topic.');
    if (title.length > 80 || grammar.length > 500) throw new Error(`Topic ${index + 1} can have up to 80 characters in its name and 500 in grammar focus.`);
    ids.add(tid);
    return {id:tid,name:title,grammar,x:coord(raw.x,15+(index%4)*23),y:coord(raw.y,25+Math.floor(index/4)*24),
      ...(raw.lesson === undefined ? {} : {lesson:parseCourseLesson(raw.lesson)})};
  });
  const topicsPerUnlock = m.topicsPerUnlock ?? 1;
  if (!Number.isInteger(topicsPerUnlock) || topicsPerUnlock < 1 || topicsPerUnlock > 12) throw new Error('Choose between 1 and 12 topics per unlock.');
  const coursePack = m.coursePack === undefined ? null : parseCoursePackInfo(m.coursePack);
  return {id,name,topics,topicsPerUnlock:Math.min(topicsPerUnlock,topics.length),...(coursePack ? {coursePack} : {})};
}
export function draftMaps(profile:unknown):TeacherMap[]{const p=profile&&typeof profile==='object'&&!Array.isArray(profile)?profile as Record<string,unknown>:{};return Array.isArray(p.teacherMapDrafts)?p.teacherMapDrafts as TeacherMap[]:[];}
type MapPlan = Pick<TeacherMap,'name'|'topics'>;

export function mapVisualInput(map:MapPlan) {
  return JSON.stringify({version:4,topics:map.topics.map(topic => topic.name.trim())});
}

export function mapArtworkMatches(map:TeacherMap) {
  const topics = map.topics.map(topic => topic.name.trim());
  return Boolean(map.imageUrl) && (
    map.imageVisualSpec === mapVisualInput(map) ||
    map.imageVisualSpec === JSON.stringify({version:3,topics}) ||
    map.imageVisualSpec === JSON.stringify({version:2,name:map.name.trim(),topics})
  );
}

export function incompleteMapTopic(topics:Pick<MapTopic,'name'|'grammar'>[]) {
  const index = topics.findIndex(topic => !topic.name.trim() || !topic.grammar.trim());
  return index < 0 ? '' : `Add a topic name and grammar focus for Topic ${index + 1} before generating the map.`;
}
