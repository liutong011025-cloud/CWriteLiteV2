export const COURSE_PACK_MAX_BYTES = 128 * 1024;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The course pack contains an invalid entry.');
  return value as Record<string, unknown>;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`Enter ${field} using up to ${max} characters.`);
  }
  return value.trim();
}

function list(value: unknown, field: string, count: number, max: number): string[] {
  if (!Array.isArray(value) || !value.length || value.length > count) {
    throw new Error(`Include between 1 and ${count} entries for ${field}.`);
  }
  return value.map(entry => text(entry, field, max));
}

function task(value: unknown) {
  const data = object(value);
  return {
    title: text(data.title, 'a writing task title', 100),
    prompt: text(data.prompt, 'a writing prompt', 1500),
    plan: list(data.plan, 'planning steps', 6, 250),
    hint: text(data.hint, 'a Cagent sample hint', 400),
  };
}

export function parseCoursePackInfo(value: unknown) {
  const data = object(value);
  const source = text(data.source, 'a source URL', 500);
  let url: URL | undefined;
  try { url = new URL(source); } catch { /* Report the same error for invalid and non-HTTPS links. */ }
  if (url?.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Use a public HTTPS link for the course pack source.');
  }
  return {
    title: text(data.title, 'the course pack title', 80),
    edition: text(data.edition, 'the edition', 80),
    level: text(data.level, 'the grade level', 60),
    region: text(data.region, 'the region', 60),
    source,
  };
}

export function parseCourseLesson(value: unknown) {
  const data = object(value);
  if (typeof data.chapter !== 'number' || !Number.isInteger(data.chapter) || data.chapter < 1 || data.chapter > 999) {
    throw new Error('Chapter numbers must be whole numbers from 1 to 999.');
  }
  return {
    chapter: data.chapter,
    module: text(data.module, 'a module name', 100),
    pages: text(data.pages, 'the textbook page range', 60),
    example: text(data.example, 'a grammar example', 400),
    words: list(data.words, 'words in the word bank', 20, 100),
    checks: list(data.checks, 'teacher review points', 8, 240),
    story: task(data.story),
    drama: task(data.drama),
  };
}

export function parseCoursePack(value: unknown) {
  const data = object(value);
  if (data.format !== 'cwrite-course-pack' || data.version !== 1) {
    throw new Error('Select a CWrite course pack in version 1 JSON format.');
  }
  if (!Array.isArray(data.chapters) || !data.chapters.length || data.chapters.length > 12) {
    throw new Error('Course packs must include 1 to 12 chapters.');
  }
  const chapters = data.chapters.map(value => {
    const chapter = object(value);
    return {
      ...parseCourseLesson(chapter),
      name: text(chapter.name, 'a chapter name', 80),
      grammar: text(chapter.grammar, 'a chapter’s grammar focus', 500),
    };
  });
  if (new Set(chapters.map(chapter => chapter.chapter)).size !== chapters.length) {
    throw new Error('Give each chapter a unique number.');
  }
  return {...parseCoursePackInfo(data), chapters};
}

export type CoursePackInfo = ReturnType<typeof parseCoursePackInfo>;
export type CourseLesson = ReturnType<typeof parseCourseLesson>;
