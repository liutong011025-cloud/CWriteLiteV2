import sharp from 'sharp';
import {hostedPicture} from '@/lib/sprite';

/** Verify the provider returned a real, browser-compatible map before saving it. */
export async function validateTeacherMapImage(url:string) {
  if (!hostedPicture(url)) throw new Error('Unexpected image host.');
  const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(20000)});
  if (!response.ok || !response.body || !response.headers.get('content-type')?.toLowerCase().startsWith('image/')) throw new Error('Map image is unavailable.');
  const limit = 12 * 1024 * 1024;
  if (Number(response.headers.get('content-length')) > limit) throw new Error('Map image is too large.');
  const reader = response.body.getReader(), chunks:Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('Map image is too large.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const info = await sharp(Buffer.concat(chunks)).metadata();
  const width = info.width || 0, height = info.height || 0, ratio = width / height;
  if (!['jpeg','png','webp'].includes(info.format || '') || width < 800 || height < 400 || ratio < 1.45 || ratio > 2.05) throw new Error('Map image has an unsuitable format or size.');
}
