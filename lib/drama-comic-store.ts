import { prisma } from './prisma';

// Keep images outside Story JSON so neither login nor dashboard lists load the bytes.
export const comicAssetId = (storyId:string,slot:'preview'|'published') => `drama-comic:${slot}:${storyId}`;
const prefix = 'data:image/webp;base64,';
export const comicAssetValue = (image:Buffer) => prefix+image.toString('base64');
export function comicAssetImage(value:string) {
    if (!value.startsWith(prefix) || value.length>5_600_000) throw new Error('Invalid stored comic.');
    return Buffer.from(value.slice(prefix.length),'base64');
}

export async function saveComicPreview(storyId:string,hash:string,image:Buffer) {
    const id = comicAssetId(storyId,'preview');
    const data = {status:hash,imageUrl:comicAssetValue(image)};
    await prisma.assetGeneration.upsert({where:{id},create:{id,...data},update:data});
}
