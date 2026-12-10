import { createHash } from 'node:crypto';

export const THEATER_MODEL_TAG = 'cwrite-theater-v3';
export const THEATER_JOB_MODE = 'theater-v3';
export const THEATER_QUALITIES = ['720p30', '720p24', '1080p30'] as const;

export type TheaterQuality = (typeof THEATER_QUALITIES)[number];

export type TheaterWorkerConfig = {
  url: string;
  secret: string;
};

export type TheaterCharacterInput = {
  id: string;
  name: string;
  species: string;
  age: string;
  appearance: string;
  traits: string;
  background: string;
  imageUrl: string;
  spriteUrl: string;
};

export type TheaterMindmapNodePayload = {
  id: string;
  type: string;
  label: string;
  imageUrl: string;
};

export type TheaterDramaScenePayload = {
  id: string;
  name: string;
  backgroundPrompt: string;
  sceneDescription: string;
  backgroundImageUrl: string;
  actors: unknown[];
  lines: unknown[];
};

export type TheaterDramaPayload = {
  id: string;
  title: string;
  scenes: TheaterDramaScenePayload[];
};

export type TheaterSubmissionPayload = {
  storyId: string;
  revisionHash: string;
  quality: TheaterQuality;
  styleOverride: string | null;
  story: {
    storyId: string;
    title: string;
    username: string;
    sections: string[];
    mindmap: {
      nodes: TheaterMindmapNodePayload[];
      edges: unknown[];
    };
    characters: TheaterCharacterInput[];
    drama: TheaterDramaPayload | null;
  };
  drama: TheaterDramaPayload | null;
  characters: TheaterCharacterInput[];
};

export type StoryRecordLike = {
  id: string;
  title: string;
  sections: unknown;
  canvas: unknown;
  characterIds: string[];
  characterSnapshots?: unknown;
};

export type DramaRecordLike = {
  id: string;
  title: string;
  canvas: unknown;
  characterIds?: string[];
  characterSnapshots?: unknown;
};

export type CharacterLike = {
  id?: unknown;
  name?: unknown;
  species?: unknown;
  age?: unknown;
  appearance?: unknown;
  traits?: unknown;
  background?: unknown;
  imageUrl?: unknown;
  spriteUrl?: unknown;
};

const WORKER_JOB_ID_PATTERN = /^[a-zA-Z0-9_-]{4,64}$/;

export function getTheaterWorkerConfig(): TheaterWorkerConfig | null {
  const url = (process.env.THEATER_WORKER_URL || process.env.VIDEO_WORKER_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const secret = (process.env.THEATER_WORKER_SECRET || process.env.VIDEO_WORKER_SECRET || '').trim();
  if (!url || !secret) {
    return null;
  }
  return { url, secret };
}

export function isValidWorkerJobId(id: string): boolean {
  return WORKER_JOB_ID_PATTERN.test(id);
}

export function normalizeTheaterQuality(raw?: unknown): TheaterQuality {
  if (raw === '720p24' || raw === '1080p30' || raw === '720p30') {
    return raw;
  }
  return '720p30';
}

export function normalizeStyleOverride(raw?: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'auto') {
    return null;
  }
  return trimmed;
}

export function resolvePublicAssetUrl(rawUrl: unknown, appBaseUrl?: string): string {
  if (typeof rawUrl !== 'string') {
    return '';
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return '';
  }
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return trimmed;
  }
  const base = (appBaseUrl ?? process.env.APP_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!base) {
    return trimmed;
  }
  return `${base}${trimmed}`;
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return fallback;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function buildTheaterRevisionHash(
  story: StoryRecordLike,
  drama: DramaRecordLike | null,
  quality: TheaterQuality,
  styleOverride: string | null,
): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        v: THEATER_MODEL_TAG,
        storyId: story.id,
        title: story.title,
        sections: story.sections,
        canvas: story.canvas,
        characterIds: story.characterIds,
        characterSnapshots: story.characterSnapshots ?? [],
        dramaId: drama?.id ?? null,
        dramaTitle: drama?.title ?? null,
        dramaCanvas: drama?.canvas ?? null,
        quality,
        styleOverride: styleOverride || 'auto',
      }),
    )
    .digest('hex');
}

function normalizeCharacter(raw: CharacterLike, appBaseUrl?: string): TheaterCharacterInput | null {
  const id = asString(raw.id).trim();
  if (!id) {
    return null;
  }
  return {
    id,
    name: asString(raw.name, 'Character').trim() || 'Character',
    species: asString(raw.species),
    age: asString(raw.age),
    appearance: asString(raw.appearance),
    traits: asString(raw.traits),
    background: asString(raw.background),
    imageUrl: resolvePublicAssetUrl(raw.imageUrl, appBaseUrl),
    spriteUrl: resolvePublicAssetUrl(raw.spriteUrl, appBaseUrl),
  };
}

export function resolveStoryCharacters(
  dbChars: CharacterLike[],
  snapshots: unknown,
  appBaseUrl?: string,
): TheaterCharacterInput[] {
  const byId = new Map<string, TheaterCharacterInput>();
  const order: string[] = [];

  for (const raw of dbChars || []) {
    const normalized = normalizeCharacter(raw, appBaseUrl);
    if (!normalized) {
      continue;
    }
    if (!byId.has(normalized.id)) {
      order.push(normalized.id);
    }
    byId.set(normalized.id, normalized);
  }

  const snapshotList: CharacterLike[] = Array.isArray(snapshots)
    ? (snapshots as CharacterLike[])
    : snapshots && typeof snapshots === 'object'
      ? Object.values(snapshots as Record<string, CharacterLike>)
      : [];

  for (const raw of snapshotList) {
    const normalized = normalizeCharacter(raw, appBaseUrl);
    if (!normalized) {
      continue;
    }
    const existing = byId.get(normalized.id);
    if (!existing) {
      order.push(normalized.id);
      byId.set(normalized.id, normalized);
      continue;
    }
    byId.set(normalized.id, {
      id: existing.id,
      name: existing.name || normalized.name,
      species: existing.species || normalized.species,
      age: existing.age || normalized.age,
      appearance: existing.appearance || normalized.appearance,
      traits: existing.traits || normalized.traits,
      background: existing.background || normalized.background,
      imageUrl: existing.imageUrl || normalized.imageUrl,
      spriteUrl: existing.spriteUrl || normalized.spriteUrl,
    });
  }

  return order.map((id) => byId.get(id)!).filter(Boolean);
}

export function buildTheaterSubmissionPayload(params: {
  story: StoryRecordLike;
  drama: DramaRecordLike | null;
  username: string;
  characters: TheaterCharacterInput[];
  revisionHash: string;
  quality: TheaterQuality;
  styleOverride: string | null;
  appBaseUrl?: string;
}): TheaterSubmissionPayload {
  const { story, drama, username, characters, revisionHash, quality, styleOverride, appBaseUrl } = params;
  const canvasObj = asRecord(story.canvas);
  const rawNodes = Array.isArray(canvasObj.nodes) ? canvasObj.nodes : [];
  const rawEdges = Array.isArray(canvasObj.edges) ? canvasObj.edges : [];

  const nodes: TheaterMindmapNodePayload[] = rawNodes
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((node, index) => ({
      id: asString(node.id, `n${index}`),
      type: asString(node.type, 'idea'),
      label: asString(node.label ?? node.text),
      imageUrl: resolvePublicAssetUrl(node.imageUrl, appBaseUrl),
    }));

  const sections: string[] = Array.isArray(story.sections)
    ? story.sections.map((section) => asString(section))
    : [];

  let dramaPayload: TheaterDramaPayload | null = null;
  if (drama) {
    const dramaCanvas = asRecord(drama.canvas);
    const dramaBlock = asRecord(dramaCanvas.drama);
    const rawScenes = Array.isArray(dramaBlock.scenes) ? dramaBlock.scenes : [];
    const scenes: TheaterDramaScenePayload[] = rawScenes
      .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
      .map((scene, index) => ({
        id: asString(scene.id, `ds${index + 1}`),
        name: asString(scene.name, `Scene ${index + 1}`),
        backgroundPrompt: asString(scene.backgroundPrompt),
        sceneDescription: asString(scene.sceneDescription ?? scene.settingDescription),
        backgroundImageUrl: resolvePublicAssetUrl(scene.backgroundImageUrl, appBaseUrl),
        actors: Array.isArray(scene.actors) ? scene.actors : [],
        lines: Array.isArray(scene.lines) ? scene.lines : [],
      }));
    dramaPayload = {
      id: drama.id,
      title: asString(drama.title),
      scenes,
    };
  }

  return {
    storyId: story.id,
    revisionHash,
    quality,
    styleOverride,
    story: {
      storyId: story.id,
      title: asString(story.title, 'Untitled Story') || 'Untitled Story',
      username: username || 'Student Author',
      sections,
      mindmap: {
        nodes,
        edges: rawEdges,
      },
      characters,
      drama: dramaPayload,
    },
    drama: dramaPayload,
    characters,
  };
}

export function buildTheaterProxyUrls(storyId: string, workerJobId: string): {
  outputUrl: string;
  previewUrl: string;
} {
  const base = `/api/story-theater?storyId=${encodeURIComponent(storyId)}&workerJobId=${encodeURIComponent(workerJobId)}`;
  return {
    outputUrl: `${base}&stream=video`,
    previewUrl: `${base}&stream=preview`,
  };
}

export async function fetchTheaterWorker(path: string, init: RequestInit = {}): Promise<Response> {
  const config = getTheaterWorkerConfig();
  if (!config) {
    throw new Error('Story Theater worker is not configured.');
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${config.secret}`);
  return fetch(`${config.url}${normalizedPath}`, {
    ...init,
    headers,
    cache: 'no-store',
  });
}
