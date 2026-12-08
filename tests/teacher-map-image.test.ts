import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {validateTeacherMapImage} from '../lib/teacher-map-image';

test('accepts a real wide map and rejects corrupt or unsuitable images', async () => {
  const original = globalThis.fetch;
  try {
    const image = await sharp({create:{width:1024,height:576,channels:3,background:'#e5d2ab'}}).webp().toBuffer();
    globalThis.fetch = async () => new Response(image,{headers:{'content-type':'image/webp'}});
    await validateTeacherMapImage('https://example.fal.media/map.webp');
    globalThis.fetch = async () => new Response('not an image',{headers:{'content-type':'image/webp'}});
    await assert.rejects(validateTeacherMapImage('https://example.fal.media/map.webp'));
    await assert.rejects(validateTeacherMapImage('https://untrusted.example/map.webp'));
  } finally { globalThis.fetch = original; }
});
