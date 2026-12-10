import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { NextResponse } from 'next/server';
import * as storyTheater from '../lib/story-theater';

type MockVideoJob = {
  id: string;
  userId: string;
  storyId: string;
  revisionHash: string;
  model: string;
  status: string;
  errorMessage: string;
  outputUrl: string;
  plan: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
};

type FetchCall = {
  url: string;
  init?: RequestInit;
};

function setup(options: {
  loggedIn?: boolean;
  user?: { id: string; username: string; role: string };
  workerUrl?: string;
  workerSecret?: string;
  appBaseUrl?: string;
  initialJobs?: MockVideoJob[];
  fetchHandler?: (url: string, init?: RequestInit) => Promise<Response> | Response;
} = {}) {
  const savedEnv = {
    THEATER_WORKER_URL: process.env.THEATER_WORKER_URL,
    THEATER_WORKER_SECRET: process.env.THEATER_WORKER_SECRET,
    VIDEO_WORKER_URL: process.env.VIDEO_WORKER_URL,
    VIDEO_WORKER_SECRET: process.env.VIDEO_WORKER_SECRET,
    APP_BASE_URL: process.env.APP_BASE_URL,
  };

  const savedFetch = globalThis.fetch;

  const setOrDelete = (key: keyof typeof savedEnv, value?: string) => {
    if (value === undefined || value === '') {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  };

  setOrDelete('THEATER_WORKER_URL', options.workerUrl);
  setOrDelete('THEATER_WORKER_SECRET', options.workerSecret);
  delete process.env.VIDEO_WORKER_URL;
  delete process.env.VIDEO_WORKER_SECRET;
  setOrDelete('APP_BASE_URL', options.appBaseUrl);

  const currentUserObj =
    options.loggedIn === false
      ? null
      : (options.user ?? { id: 'user_alice', username: 'alice', role: 'student' });

  const stories = [
    {
      id: 'story_alice_1',
      userId: 'user_alice',
      title: 'The Bedroom Discovery',
      sections: ['A cozy room at dusk.', 'Sunlight streams through the window.'],
      canvas: {
        nodes: [
          { id: 'n1', type: 'object', label: 'Red Sweater', imageUrl: '/uploads/sweater.png' },
        ],
        edges: [],
      },
      characterIds: ['char_1'],
      characterSnapshots: [
        {
          id: 'char_1',
          name: 'Johnny',
          species: 'Boy',
          age: '10',
          appearance: 'Red cap',
          traits: 'Curious',
          background: 'Loves puzzles',
          imageUrl: '/uploads/johnny-snap.png',
          spriteUrl: '',
        },
        {
          id: 'char_snap_only',
          name: 'Akui',
          species: 'Boy',
          age: '10',
          appearance: 'Blue jacket',
          traits: 'Observant',
          background: 'Best friend',
          imageUrl: '/uploads/akui.png',
          spriteUrl: '',
        },
      ],
    },
    {
      id: 'drama_alice_1',
      userId: 'user_alice',
      title: 'Bedroom Drama',
      sections: [],
      canvas: {
        writingType: 'drama',
        drama: {
          scenes: [
            {
              id: 'ds1',
              name: 'Scene 1',
              backgroundPrompt: 'Cozy bedroom',
              settingDescription: 'Warm lamp and window',
              backgroundImageUrl: '/uploads/bg-room.png',
              actors: [{ characterId: 'char_1', x: 30, y: 85 }],
              lines: [{ id: 'l1', characterId: 'char_1', text: 'Look closely!' }],
            },
          ],
        },
      },
      characterIds: ['char_1'],
      characterSnapshots: [],
    },
    {
      id: 'story_bob_1',
      userId: 'user_bob',
      title: 'Bob Secret Story',
      sections: ['Private draft'],
      canvas: { nodes: [], edges: [] },
      characterIds: [],
      characterSnapshots: [],
    },
  ];

  const characters = [
    {
      id: 'char_1',
      userId: 'user_alice',
      name: 'Johnny',
      species: 'Boy',
      age: '10',
      appearance: 'Red cap',
      traits: 'Curious',
      background: 'Loves puzzles',
      imageUrl: '/uploads/johnny.png',
      spriteUrl: '/uploads/johnny-sprite.png',
    },
    {
      id: 'char_bob',
      userId: 'user_bob',
      name: 'BobHero',
      species: 'Robot',
      age: '99',
      appearance: 'Silver',
      traits: 'Quiet',
      background: 'Secret',
      imageUrl: '/uploads/bob.png',
      spriteUrl: '',
    },
  ];

  const videoJobs: MockVideoJob[] = [...(options.initialJobs ?? [])];
  let dbCalls = 0;
  let nextJobSeq = 1;
  const fetchCalls: FetchCall[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    fetchCalls.push({ url, init });
    if (options.fetchHandler) {
      return await options.fetchHandler(url, init);
    }
    return new Response(JSON.stringify({ error: 'Unexpected fetch' }), { status: 500 });
  }) as typeof fetch;

  const db = {
    story: {
      findFirst: async (query: { where: { id: string; userId: string } }) => {
        dbCalls++;
        return (
          stories.find((s) => s.id === query.where.id && s.userId === query.where.userId) ?? null
        );
      },
    },
    character: {
      findMany: async (query: { where: { id: { in: string[] }; userId: string } }) => {
        dbCalls++;
        assert.ok(query.where.userId, 'character query must be scoped to userId');
        return characters.filter(
          (c) => query.where.id.in.includes(c.id) && c.userId === query.where.userId,
        );
      },
    },
    videoJob: {
      findUnique: async (query: {
        where: { storyId_revisionHash: { storyId: string; revisionHash: string } };
      }) => {
        dbCalls++;
        const { storyId, revisionHash } = query.where.storyId_revisionHash;
        return (
          videoJobs.find((j) => j.storyId === storyId && j.revisionHash === revisionHash) ?? null
        );
      },
      findFirst: async (query: {
        where: {
          storyId: string;
          userId: string;
          model: string;
          plan?: { path: string[]; equals: string };
        };
      }) => {
        dbCalls++;
        return (
          videoJobs.find((j) => {
            if (j.storyId !== query.where.storyId) return false;
            if (j.userId !== query.where.userId) return false;
            if (j.model !== query.where.model) return false;
            if (query.where.plan) {
              const key = query.where.plan.path[0];
              if (j.plan[key] !== query.where.plan.equals) return false;
            }
            return true;
          }) ?? null
        );
      },
      findMany: async (query: {
        where: { storyId: string; userId: string; model: string };
      }) => {
        dbCalls++;
        return videoJobs
          .filter(
            (j) =>
              j.storyId === query.where.storyId &&
              j.userId === query.where.userId &&
              j.model === query.where.model,
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      },
      upsert: async (query: {
        where: { storyId_revisionHash: { storyId: string; revisionHash: string } };
        create: Omit<MockVideoJob, 'id' | 'createdAt' | 'updatedAt'>;
        update: Partial<MockVideoJob>;
      }) => {
        dbCalls++;
        const { storyId, revisionHash } = query.where.storyId_revisionHash;
        const existing = videoJobs.find(
          (j) => j.storyId === storyId && j.revisionHash === revisionHash,
        );
        if (existing) {
          Object.assign(existing, query.update, { updatedAt: new Date() });
          return existing;
        }
        const created: MockVideoJob = {
          id: `vj_${nextJobSeq++}`,
          ...query.create,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        videoJobs.push(created);
        return created;
      },
      update: async (query: { where: { id: string }; data: Partial<MockVideoJob> }) => {
        dbCalls++;
        const target = videoJobs.find((j) => j.id === query.where.id);
        assert.ok(target, `Expected VideoJob ${query.where.id} to exist`);
        Object.assign(target, query.data, { updatedAt: new Date() });
        return target;
      },
    },
  };

  const deps: Record<string, unknown> = {
    'next/server': { NextResponse },
    '@/lib/session': { currentUser: async () => currentUserObj },
    '@/lib/prisma': { prisma: db },
    '@/lib/story-theater': storyTheater,
  };

  const src = readFileSync('app/api/story-theater/route.ts', 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} as Record<string, (req: Request) => Promise<Response>> };
  new Function('require', 'module', 'exports', js)((name: string) => deps[name], mod, mod.exports);

  const cleanup = () => {
    globalThis.fetch = savedFetch;
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = v;
      }
    }
  };

  return {
    get: (query = '', headers?: Record<string, string>) =>
      mod.exports.GET(
        new Request(`https://test.invalid/api/story-theater${query}`, { headers }),
      ),
    post: (body: unknown) =>
      mod.exports.POST(
        new Request('https://test.invalid/api/story-theater', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: typeof body === 'string' ? body : JSON.stringify(body),
        }),
      ),
    dbCalls: () => dbCalls,
    fetchCalls: () => fetchCalls,
    videoJobs: () => videoJobs,
    cleanup,
  };
}

test('unauthenticated GET and POST return 401 without touching Prisma or worker', async () => {
  const ctx = setup({
    loggedIn: false,
    workerUrl: 'http://worker.internal:8787',
    workerSecret: 'secret-token',
  });
  try {
    const getResp = await ctx.get('?storyId=story_alice_1');
    const postResp = await ctx.post({ storyId: 'story_alice_1' });
    assert.equal(getResp.status, 401);
    assert.equal(postResp.status, 401);
    assert.equal(ctx.dbCalls(), 0);
    assert.equal(ctx.fetchCalls().length, 0);
  } finally {
    ctx.cleanup();
  }
});

test('unconfigured worker returns 503 on POST and graceful unconfigured payload on GET', async () => {
  const ctx = setup({
    loggedIn: true,
    workerUrl: '',
    workerSecret: '',
  });
  try {
    const postResp = await ctx.post({ storyId: 'story_alice_1' });
    assert.equal(postResp.status, 503);
    const postData = await postResp.json();
    assert.equal(postData.configured, false);

    const getResp = await ctx.get('?storyId=story_alice_1');
    assert.equal(getResp.status, 200);
    const getData = await getResp.json();
    assert.deepEqual(getData, { configured: false, styles: [], jobs: [] });
    assert.equal(ctx.fetchCalls().length, 0);
  } finally {
    ctx.cleanup();
  }
});

test('POST submits deterministic payload, upserts VideoJob, and hits cache on repeat request', async () => {
  let submittedPayload: Record<string, unknown> | null = null;
  let capturedAuth: string | null = null;

  const ctx = setup({
    loggedIn: true,
    workerUrl: 'http://worker.internal:8787/',
    workerSecret: 'top-secret-worker-key',
    appBaseUrl: 'https://cwrite.example.edu/',
    fetchHandler: async (url, init) => {
      assert.equal(url, 'http://worker.internal:8787/jobs');
      assert.equal(init?.method, 'POST');
      const hdrs = new Headers(init?.headers);
      capturedAuth = hdrs.get('authorization');
      submittedPayload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({
          jobId: 'job_abc123456789',
          status: 'queued',
          stage: 'queued',
          styleId: null,
          styleRationale: null,
          duration: 0,
          cached: false,
        }),
        { status: 202, headers: { 'Content-Type': 'application/json' } },
      );
    },
  });

  try {
    const firstResp = await ctx.post({
      storyId: 'story_alice_1',
      dramaId: 'drama_alice_1',
      quality: '720p30',
      styleOverride: 'auto',
    });
    assert.equal(firstResp.status, 202);
    const firstData = await firstResp.json();
    assert.equal(firstData.workerJobId, 'job_abc123456789');
    assert.equal(firstData.status, 'queued');
    assert.equal(capturedAuth, 'Bearer top-secret-worker-key');
    assert.equal(ctx.fetchCalls().length, 1);

    assert.ok(submittedPayload);
    const payload = submittedPayload as Record<string, any>;
    assert.equal(payload.storyId, 'story_alice_1');
    assert.equal(payload.quality, '720p30');
    assert.equal(payload.styleOverride, null);
    assert.equal(payload.characters.length, 2);
    assert.equal(payload.characters[0].imageUrl, 'https://cwrite.example.edu/uploads/johnny.png');
    assert.equal(payload.characters[1].id, 'char_snap_only');
    assert.equal(payload.characters[1].imageUrl, 'https://cwrite.example.edu/uploads/akui.png');
    assert.equal(
      payload.story.mindmap.nodes[0].imageUrl,
      'https://cwrite.example.edu/uploads/sweater.png',
    );
    assert.equal(
      payload.drama.scenes[0].backgroundImageUrl,
      'https://cwrite.example.edu/uploads/bg-room.png',
    );

    const savedJob = ctx.videoJobs()[0];
    assert.ok(savedJob);
    assert.equal(savedJob.model, storyTheater.THEATER_MODEL_TAG);
    assert.equal(savedJob.plan.mode, storyTheater.THEATER_JOB_MODE);
    assert.equal(savedJob.plan.workerJobId, 'job_abc123456789');

    // Simulate job completion in DB, then verify repeat POST hits cache without calling worker
    savedJob.status = 'succeeded';
    savedJob.outputUrl =
      '/api/story-theater?storyId=story_alice_1&workerJobId=job_abc123456789&stream=video';

    const cachedResp = await ctx.post({
      storyId: 'story_alice_1',
      dramaId: 'drama_alice_1',
      quality: '720p30',
      styleOverride: 'auto',
    });
    assert.equal(cachedResp.status, 200);
    const cachedData = await cachedResp.json();
    assert.equal(cachedData.cached, true);
    assert.equal(cachedData.status, 'succeeded');
    assert.equal(cachedData.outputUrl, savedJob.outputUrl);
    assert.equal(ctx.fetchCalls().length, 1, 'cached POST must not call worker again');
  } finally {
    ctx.cleanup();
  }
});

test('IDOR protection returns 404 for another user workerJobId without calling worker', async () => {
  const ctx = setup({
    loggedIn: true,
    user: { id: 'user_alice', username: 'alice', role: 'student' },
    workerUrl: 'http://worker.internal:8787',
    workerSecret: 'top-secret-worker-key',
    initialJobs: [
      {
        id: 'vj_bob_secret',
        userId: 'user_bob',
        storyId: 'story_bob_1',
        revisionHash: 'rev_bob_999',
        model: storyTheater.THEATER_MODEL_TAG,
        status: 'succeeded',
        errorMessage: '',
        outputUrl:
          '/api/story-theater?storyId=story_bob_1&workerJobId=job_bob_private99&stream=video',
        plan: {
          mode: storyTheater.THEATER_JOB_MODE,
          workerJobId: 'job_bob_private99',
          quality: '720p30',
        },
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      },
    ],
  });

  try {
    const videoAttempt = await ctx.get(
      '?storyId=story_alice_1&workerJobId=job_bob_private99&stream=video',
    );
    assert.equal(videoAttempt.status, 404);

    const previewAttempt = await ctx.get(
      '?storyId=story_alice_1&workerJobId=job_bob_private99&stream=preview',
    );
    assert.equal(previewAttempt.status, 404);

    const pollAttempt = await ctx.get('?storyId=story_alice_1&workerJobId=job_bob_private99');
    assert.equal(pollAttempt.status, 404);

    const invalidIdAttempt = await ctx.get('?storyId=story_alice_1&workerJobId=../etc/passwd');
    assert.equal(invalidIdAttempt.status, 400);

    assert.equal(ctx.fetchCalls().length, 0, 'IDOR attempts must never reach worker');
  } finally {
    ctx.cleanup();
  }
});

test('authorized owner GET polls worker, syncs VideoJob, and proxies Range video stream', async () => {
  const mp4Bytes = new TextEncoder().encode('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ');
  const ctx = setup({
    loggedIn: true,
    user: { id: 'user_alice', username: 'alice', role: 'student' },
    workerUrl: 'http://worker.internal:8787',
    workerSecret: 'top-secret-worker-key',
    initialJobs: [
      {
        id: 'vj_alice_1',
        userId: 'user_alice',
        storyId: 'story_alice_1',
        revisionHash: 'rev_alice_123',
        model: storyTheater.THEATER_MODEL_TAG,
        status: 'running',
        errorMessage: '',
        outputUrl: '',
        plan: {
          mode: storyTheater.THEATER_JOB_MODE,
          workerJobId: 'job_alice_ok01',
          quality: '720p30',
          styleOverride: null,
        },
        createdAt: new Date('2026-01-02T00:00:00Z'),
        updatedAt: new Date('2026-01-02T00:00:00Z'),
      },
    ],
    fetchHandler: async (url, init) => {
      const hdrs = new Headers(init?.headers);
      assert.equal(hdrs.get('authorization'), 'Bearer top-secret-worker-key');

      if (url === 'http://worker.internal:8787/jobs/job_alice_ok01') {
        return new Response(
          JSON.stringify({
            jobId: 'job_alice_ok01',
            storyId: 'story_alice_1',
            revisionHash: 'rev_alice_123',
            quality: '720p30',
            styleOverride: null,
            status: 'succeeded',
            stage: 'succeeded',
            styleId: 'campus_bright',
            styleRationale: 'Sunlit sketchbook fits a cozy bedroom discovery.',
            duration: 64.25,
            error: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url === 'http://worker.internal:8787/jobs/job_alice_ok01/video.mp4') {
        assert.equal(hdrs.get('range'), 'bytes=0-9');
        const slice = mp4Bytes.slice(0, 10);
        return new Response(slice, {
          status: 206,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Length': String(slice.byteLength),
            'Content-Range': `bytes 0-9/${mp4Bytes.byteLength}`,
            'Accept-Ranges': 'bytes',
          },
        });
      }

      if (url === 'http://worker.internal:8787/jobs/job_alice_ok01/preview.png') {
        return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
          status: 200,
          headers: { 'Content-Type': 'image/png', 'Content-Length': '4' },
        });
      }

      return new Response('not found', { status: 404 });
    },
  });

  try {
    const pollResp = await ctx.get('?storyId=story_alice_1&workerJobId=job_alice_ok01');
    assert.equal(pollResp.status, 200);
    const pollData = await pollResp.json();
    assert.equal(pollData.status, 'succeeded');
    assert.equal(pollData.styleId, 'campus_bright');
    assert.equal(
      pollData.outputUrl,
      '/api/story-theater?storyId=story_alice_1&workerJobId=job_alice_ok01&stream=video',
    );
    assert.equal(
      pollData.previewUrl,
      '/api/story-theater?storyId=story_alice_1&workerJobId=job_alice_ok01&stream=preview',
    );

    const synced = ctx.videoJobs()[0];
    assert.equal(synced.status, 'succeeded');
    assert.equal(synced.outputUrl, pollData.outputUrl);
    assert.equal(synced.plan.mode, storyTheater.THEATER_JOB_MODE);
    assert.equal(synced.plan.styleId, 'campus_bright');
    assert.equal(synced.plan.duration, 64.25);

    const streamResp = await ctx.get(
      '?storyId=story_alice_1&workerJobId=job_alice_ok01&stream=video',
      { Range: 'bytes=0-9' },
    );
    assert.equal(streamResp.status, 206);
    assert.equal(streamResp.headers.get('content-type'), 'video/mp4');
    assert.equal(streamResp.headers.get('content-range'), 'bytes 0-9/36');
    assert.equal(streamResp.headers.get('accept-ranges'), 'bytes');
    assert.equal(streamResp.headers.get('cache-control'), 'private, max-age=3600');
    assert.equal(await streamResp.text(), '0123456789');

    const previewResp = await ctx.get(
      '?storyId=story_alice_1&workerJobId=job_alice_ok01&stream=preview',
    );
    assert.equal(previewResp.status, 200);
    assert.equal(previewResp.headers.get('content-type'), 'image/png');
    assert.equal(previewResp.headers.get('cache-control'), 'private, max-age=3600');
  } finally {
    ctx.cleanup();
  }
});
