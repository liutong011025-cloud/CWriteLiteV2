import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fal } from '@fal-ai/client';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { farmValueLabel } from '@/components/lite/farm-values';
import { claimAsset, failAsset, finishAsset } from '@/lib/asset-generation';
import { christmasCagent } from '@/lib/cagent-outfit';
import { chat } from '@/lib/deepseek';
import { farmIllustrationPrompt, farmReflectionFallback, farmReflectionPrompt, type FarmGrowthRecord, type FarmReflection } from '@/lib/farm-value-reflection';
import { generateFalImage, getFalKey } from '@/lib/fal-images';
import { localPreviewEnabled } from '@/lib/local-preview';
import { prisma } from '@/lib/prisma';
import { currentUser } from '@/lib/session';
import { isProcessAdmin, sameOrigin } from '@/lib/process-store';
import { STAGES } from '@/lib/types';
import { videoAsset } from '@/lib/video-assets';

export const maxDuration = 120;
const imagePrefix = 'data:image/webp;base64,';
const illustrationSettingId = 'farm-reflection:automatic-illustrations';
const privateHeaders = { 'Cache-Control': 'private, no-store' };
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: privateHeaders });

async function illustrationsEnabled() {
  const setting = await prisma.assetGeneration.findUnique({ where: { id: illustrationSettingId }, select: { status: true } });
  return setting?.status === 'enabled';
}

export async function PATCH(request: Request) {
  const user = await currentUser();
  if (!user) return reply({ error: 'Please log in.' }, 401);
  if (!isProcessAdmin(user) || !sameOrigin(request)) return reply({ error: 'Tony access required.' }, 403);
  const body = await request.json().catch(() => null);
  if (typeof body?.enabled !== 'boolean') return reply({ error: 'Choose on or off.' }, 400);
  const status = body.enabled ? 'enabled' : 'disabled';
  await prisma.assetGeneration.upsert({
    where: { id: illustrationSettingId },
    create: { id: illustrationSettingId, status },
    update: { status },
  });
  return reply({ illustrationsEnabled: body.enabled });
}

async function savedEvidence(request: Request) {
  const user = await currentUser();
  if (!user) return reply({ error: 'Please log in.' }, 401);
  const params = new URL(request.url).searchParams;
  const treeId = Number(params.get('tree'));
  const index = Number(params.get('record') ?? -1);
  const value = Number.isInteger(treeId) ? farmValueLabel(treeId) : '';
  const profile = user.profile as { treeGrowthDetails?: Record<number, FarmGrowthRecord[]> } | null;
  const records = profile?.treeGrowthDetails?.[treeId];
  const record = Number.isInteger(index) && Array.isArray(records) ? records[index] : undefined;
  if (!value || !record) return reply({ error: 'This growth record is unavailable.' }, 404);
  const quote = record.triggerSentence?.trim() || record.overallEvidence?.trim() || record.excerpt?.trim() || '';
  const digest = createHash('sha256').update(JSON.stringify([user.id, treeId, index, record.storyId, record.timestamp, quote])).digest('hex');
  const assetId = 'farm-reflection:v1:' + digest;
  const pictureId = assetId + (christmasCagent ? ':picture:christmas' : ':picture');
  return { userId: user.id, record, quote, value, treeId, textId: assetId + ':text', pictureId, params };
}

function parseReflection(raw: string, quote: string): FarmReflection {
  const result = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '')) as Partial<FarmReflection>;
  const { question, explanation, practice, focus, scene } = result;
  const valid = (part: unknown, limit: number) => typeof part === 'string' && Boolean(part.trim()) && part.length <= limit;
  if (!valid(question, 180) || !valid(explanation, 440) || !valid(practice, 320) || !valid(scene, 430))
    throw new Error('Invalid farm reflection');
  const vocabulary = Array.isArray(result.vocabulary) ? result.vocabulary.flatMap(item => {
    if (!item || !valid(item.phrase, 55) || !valid(item.meaning, 150)) return [];
    const starter = valid(item.starter, 125) && item.starter!.includes('___') ? item.starter : undefined;
    return [{ phrase: item.phrase, meaning: item.meaning, starter }];
  }).slice(0, 3) : [];
  return { question: question!, explanation: explanation!, practice: practice!, focus: typeof focus === 'string' && quote.includes(focus) ? focus : '', scene: scene!, vocabulary: vocabulary.length ? vocabulary : undefined };
}

async function passageFor(userId: string, record: FarmGrowthRecord, quote: string) {
  if (!record.storyId || !quote) return null;
  const work = await prisma.story.findFirst({ where: { id: record.storyId, userId }, select: { sections: true, content: true } });
  if (!work) return null;
  const sections = Array.isArray(work.sections) ? work.sections : [];
  const index = sections.findIndex(section => typeof section === 'string' && section.includes(quote));
  const source = index < 0 ? work.content : String(sections[index]);
  const offset = source.indexOf(quote);
  if (offset < 0) return null;
  const paragraph = source.split(/\n\s*\n/).find(part => part.includes(quote)) ?? source;
  const start = Math.max(0, paragraph.indexOf(quote) - 360);
  const end = Math.min(paragraph.length, paragraph.indexOf(quote) + quote.length + 360);
  return {
    section: index < 0 ? '' : record.workType === 'drama' ? `Scene ${index + 1}` : STAGES[index] ?? '',
    text: (start > 0 ? '…' : '') + paragraph.slice(start, end) + (end < paragraph.length ? '…' : ''),
  };
}

export async function GET(request: Request) {
  if (new URL(request.url).searchParams.has('settings')) {
    const user = await currentUser();
    if (!user) return reply({ error: 'Please log in.' }, 401);
    if (!isProcessAdmin(user)) return reply({ error: 'Tony access required.' }, 403);
    return reply({ illustrationsEnabled: await illustrationsEnabled() });
  }
  const source = await savedEvidence(request);
  if (source instanceof Response) return source;
  if (source.params.has('image')) {
    const asset = await prisma.assetGeneration.findUnique({ where: { id: source.pictureId }, select: { status: true, imageUrl: true } });
    if (asset?.status !== 'ready' || !asset.imageUrl.startsWith(imagePrefix)) return reply({ error: 'Illustration unavailable.' }, 404);
    return new Response(Buffer.from(asset.imageUrl.slice(imagePrefix.length), 'base64'), {
      headers: { ...privateHeaders, 'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  const [text, image, passage, automatic] = await Promise.all([
    prisma.assetGeneration.findUnique({ where: { id: source.textId }, select: { status: true, imageUrl: true } }),
    prisma.assetGeneration.findUnique({ where: { id: source.pictureId }, select: { status: true } }),
    passageFor(source.userId, source.record, source.quote),
    illustrationsEnabled(),
  ]);
  return reply({
    reflection: text?.status === 'ready' ? JSON.parse(text.imageUrl) : null,
    illustration: image?.status ?? 'empty',
    illustrationsEnabled: automatic,
    passage,
  });
}

export async function POST(request: Request) {
  const source = await savedEvidence(request);
  if (source instanceof Response) return source;
  const action = source.params.get('action');
  if (!source.quote || (action !== 'reflect' && action !== 'illustrate')) return reply({ error: 'No saved evidence for this request.' }, 400);
  if (action === 'illustrate' && !await illustrationsEnabled())
    return reply({ illustration: 'off' });
  const id = action === 'reflect' ? source.textId : source.pictureId;
  // The lock outlives a function invocation, so a terminated request can be retried.
  await prisma.assetGeneration.updateMany({
    where: { id, status: 'processing', updatedAt: { lt: new Date(Date.now() - 150_000) } },
    data: { status: 'failed' },
  });
  const claim = await claimAsset(id);
  if (!claim.claimed) {
    if (!claim.imageUrl) return reply({ pending: true }, 202);
    return reply(action === 'reflect' ? { reflection: JSON.parse(claim.imageUrl) } : { illustration: 'ready' });
  }

  try {
    const fallback = farmReflectionFallback(source.treeId, source.record);
    if (action === 'reflect') {
      const passage = await passageFor(source.userId, source.record, source.quote);
      const reflection = localPreviewEnabled() ? fallback : parseReflection(await chat({
        messages: [
          { role: 'system', content: farmReflectionPrompt(source.value) },
          { role: 'user', content: JSON.stringify({ quote: source.quote.slice(0, 1500), passage: passage?.text.slice(0, 2200) }) },
        ],
        temperature: 0.3,
        maxTokens: 650,
        timeout: 16_000,
      }), source.quote);
      // AssetGeneration also stores the small text cache under its separate key.
      await finishAsset(id, JSON.stringify(reflection));
      return reply({ reflection });
    }
    const reference = await readFile(resolve(christmasCagent ? 'public/cagent-christmas/cagent-director-v2.webp' : 'public/cagent-director-v2.webp'));
    let image: Buffer = reference;
    if (!await illustrationsEnabled()) {
      await failAsset(id);
      return reply({ illustration: 'off' });
    }
    if (!localPreviewEnabled()) {
      const text = await prisma.assetGeneration.findUnique({ where: { id: source.textId }, select: { status: true, imageUrl: true } });
      const scene = text?.status === 'ready' ? (JSON.parse(text.imageUrl) as FarmReflection).scene : fallback.scene;
      fal.config({ credentials: getFalKey() || undefined });
      const referenceUrl = await fal.storage.upload(new Blob([new Uint8Array(reference)], { type: 'image/webp' }));
      const output = await generateFalImage({ prompt: farmIllustrationPrompt(source.value, scene), imageUrls: [referenceUrl], aspectRatio: '4:5', resolution: '0.5K', outputFormat: 'webp' });
      image = await videoAsset(output.imageUrl, 4 * 1024 * 1024);
    }
    const webp = await sharp(image).resize({ width: 600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    await finishAsset(id, imagePrefix + webp.toString('base64'));
    return reply({ illustration: 'ready' });
  } catch (error) {
    await failAsset(id);
    console.warn('Farm reflection generation failed', { action, error: error instanceof Error ? error.name : 'Error' });
    return reply({ error: 'Cagent couldn’t finish this just now. Please try again.' }, 503);
  }
}
