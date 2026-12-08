import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { comicSourceHash, dramaComicSource, type ComicStory } from '@/lib/drama-comic-source';
import { renderDramaComic } from '@/lib/drama-comic-render';
import { comicAssetId, comicAssetImage, saveComicPreview } from '@/lib/drama-comic-store';

export const maxDuration = 60;
type Context = {params: Promise<{id:string}>};
const storyFields = {id:true,userId:true,title:true,status:true,stage:true,canvas:true,characterSnapshots:true} as const;
const error = (message:string,status:number) => NextResponse.json({error:message},{status});

function picture(image:Uint8Array, download = false) {
    return new Response(new Uint8Array(image),{headers:{
        'Content-Type':'image/webp',
        'X-Content-Type-Options':'nosniff',
        'Cache-Control':'private, no-store',
        ...(download?{'Content-Disposition':'attachment; filename="drama-comic.webp"'}:{}),
    }});
}

export async function GET(request:Request,{params}:Context) {
    const user = await currentUser();
    if (!user) return error('Please log in.',401);
    const {id} = await params;
    const where = {id,status:'published',...(user.role==='teacher'?{}:{userId:user.id})};
    const published = await prisma.story.findFirst({where,select:{id:true}});
    if (!published) return error('No saved comic yet.',404);
    const strip = await prisma.assetGeneration.findUnique({where:{id:comicAssetId(id,'published')},select:{imageUrl:true}});
    const download = new URL(request.url).searchParams.has('download');
    if (strip) return picture(comicAssetImage(strip.imageUrl),download);

    // Older dramas have scene data, but predate the published comic archive.
    const legacy = await prisma.story.findFirst({where,select:{title:true,canvas:true,characterSnapshots:true}}) as ComicStory | null;
    if (legacy?.canvas?.writingType !== 'drama' || !legacy.canvas.drama?.scenes?.length)
        return error('No saved comic yet.',404);
    try {
        return picture(await renderDramaComic(dramaComicSource(legacy)),download);
    } catch (err) {
        console.error('Legacy drama comic failed to render',err instanceof Error ? err.name : 'Error');
        return error('The saved scenes couldn’t be displayed as a comic.',503);
    }
}

export async function POST(_request:Request,{params}:Context) {
    const user = await currentUser();
    if (!user) return error('Please log in.',401);
    const {id} = await params;
    const story = await prisma.story.findFirst({where:{id,userId:user.id},select:storyFields});
    const work = story as unknown as ComicStory | null;
    if (!story || work?.canvas?.writingType!=='drama' || story.stage!=='drama-finish') return error('Open Review My Drama to prepare the comic.',404);
    const source = dramaComicSource(work), sourceHash = comicSourceHash(source);
    try {
        const cached = await prisma.assetGeneration.findFirst({where:{id:comicAssetId(id,'preview'),status:sourceHash},select:{imageUrl:true}});
        if (cached) return picture(comicAssetImage(cached.imageUrl));
        const image = await renderDramaComic(source);
        await saveComicPreview(id,sourceHash,image);
        return picture(image);
    } catch (err) {
        console.error('Drama comic preview failed',err instanceof Error ? err.name : 'Error');
        return error('The comic couldn’t load. Your drama is still saved. Try again in a moment.',503);
    }
}
