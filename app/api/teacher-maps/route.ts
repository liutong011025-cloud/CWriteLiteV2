import {NextRequest,NextResponse} from 'next/server';
import {createHash} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {currentUser} from '@/lib/session';
import {prisma} from '@/lib/prisma';
import {sameOrigin} from '@/lib/process-store';
import {claimAsset,finishAsset,failAsset} from '@/lib/asset-generation';
import {generateFalImage,getFalKey} from '@/lib/fal-images';
import {hostedPicture} from '@/lib/sprite';
import {validateTeacherMapImage} from '@/lib/teacher-map-image';
import {teacherMapPlan,teacherMapPrompt} from '@/lib/teacher-map-prompt';
import {locateTeacherMapMarkers,type MapMarker} from '@/lib/teacher-map-markers';
import {localPreviewEnabled} from '@/lib/local-preview';
import {draftMaps,incompleteMapTopic,mapVisualInput,parseMapInput,type TeacherMap} from '@/lib/teacher-maps';
export const maxDuration=180;
const fingerprint=(m:Pick<TeacherMap,'name'|'topics'>)=>createHash('sha256').update(mapVisualInput(m)).digest('hex');
const asJson=(v:unknown)=>v as Prisma.InputJsonValue;
async function teacher(){const user=await currentUser();return user?.role==='teacher'?user:null;}
export async function GET(){try{const user=await teacher();if(!user)return NextResponse.json({error:'Teacher access required.'},{status:403});const owner=await prisma.user.findUniqueOrThrow({where:{id:user.id},select:{profile:true}});return NextResponse.json({maps:draftMaps(owner.profile)},{headers:{'Cache-Control':'no-store'}})}catch{return NextResponse.json({error:'Could not load maps.'},{status:503})}}
export async function POST(req:NextRequest){
 const user=await teacher();if(!user)return NextResponse.json({error:'Teacher access required.'},{status:403});if(!sameOrigin(req))return NextResponse.json({error:'Invalid request origin.'},{status:403});
 try {const body=await req.json();
  if(body.action==='save'){
   let input;try{input=parseMapInput(body.map)}catch(e){return NextResponse.json({error:(e as Error).message},{status:400})}
   const saved=await prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id} FOR UPDATE`;const owner=await tx.user.findUniqueOrThrow({where:{id:user.id},select:{profile:true}});const profile=(owner.profile||{}) as Record<string,unknown>,maps=draftMaps(profile),old=maps.find(m=>m.id===input.id);if(old&&old.updatedAt!==body.map.updatedAt)return null;if(!old&&maps.length>=20)throw new Error('Map limit reached.');const map:TeacherMap={...input,imageUrl:old?.imageUrl||'',imageFingerprint:old?.imageFingerprint||'',imageVisualSpec:old?.imageVisualSpec||'',updatedAt:new Date().toISOString()};const next=old?maps.map(m=>m.id===map.id?map:m):[map,...maps];await tx.user.update({where:{id:user.id},data:{profile:asJson({...profile,teacherMapDrafts:next})}});return map});if(!saved)return NextResponse.json({error:'This draft changed in another tab. Reload before editing.'},{status:409});return NextResponse.json({map:saved});
  }
  if(body.action==='generate'){
   const owner=await prisma.user.findUniqueOrThrow({where:{id:user.id},select:{profile:true}});const map=draftMaps(owner.profile).find(m=>m.id===String(body.id||''));if(!map)return NextResponse.json({error:'Save the map first.'},{status:404});
   if (body.updatedAt && body.updatedAt !== map.updatedAt) {
    return NextResponse.json({error:'This draft changed in another tab. Reload before generating.'},{status:409});
   }
   const input=parseMapInput(map),version=fingerprint(input),claimId=`teacher-map:${createHash('sha256').update('text-to-image:'+user.id+':'+input.id+':'+version).digest('hex')}`;
   const incomplete = incompleteMapTopic(input.topics);
   if (incomplete) return NextResponse.json({error:incomplete},{status:400});
   if(map.imageUrl&&map.imageFingerprint===version)return NextResponse.json({map,reused:true});
   const mock=localPreviewEnabled();
   let imageUrl: string;
   let markers: MapMarker[];
   if (mock) {
    imageUrl = '/adventure/world.webp';
    markers = teacherMapPlan(input.topics);
   } else {
    if(!getFalKey())return NextResponse.json({error:'Image generation is not configured.'},{status:503});
    const claim = await claimAsset(claimId);
    if(!claim.claimed&&!claim.imageUrl)return NextResponse.json({error:'This map is still being generated. Try again shortly.'},{status:202});
    if(claim.imageUrl)imageUrl=claim.imageUrl;else {
     try {
      const picture = await generateFalImage({
        prompt: teacherMapPrompt(input.topics),
        aspectRatio: '16:9',
        resolution: '1K',
        outputFormat: 'webp',
      });
      imageUrl = picture.imageUrl;
      if (!hostedPicture(imageUrl)) throw new Error('Unexpected image host.');
      await finishAsset(claimId, imageUrl);
     } catch (error) {
      const { status } = error as {status?:number};
      if (typeof status !== 'number' || status < 400 || status >= 500 || status === 408 || status === 429) {
        return NextResponse.json({error:'The image request could not be confirmed. Please check the provider before retrying to avoid duplicate charges.'},{status:503});
      }
      await failAsset(claimId);
      throw error;
     }
    }
    try{await validateTeacherMapImage(imageUrl)}catch(e){console.error('Teacher map image validation failed',e instanceof Error?e.message:'error');return NextResponse.json({error:'The generated image could not be verified. It was not added to the draft; retrying will check the same image without generating another.'},{status:503})}
    try {
     markers = await locateTeacherMapMarkers(imageUrl, input.topics);
    } catch (error) {
     console.error('Teacher map topic placement failed', error instanceof Error ? error.message : 'error');
     return NextResponse.json({
      error:'Your topics are saved. We could not match every topic to the image. Try again to check the same image.',
     }, {status:502});
    }
   }
   const saved = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id} FOR UPDATE`;
    const current = await tx.user.findUniqueOrThrow({where:{id:user.id},select:{profile:true}});
    const profile = (current.profile || {}) as Record<string,unknown>;
    const maps = draftMaps(profile);
    const existing = maps.find(draft => draft.id === input.id);
    if (!existing || fingerprint(existing) !== version) return null;
    if (existing.imageUrl && existing.imageFingerprint === version) return existing;
    const next: TeacherMap = {
     ...existing,
     topics: existing.topics.map((topic, index) => ({...topic,...markers[index]})),
     imageUrl,
     imageFingerprint:version,
     imageVisualSpec:mapVisualInput(input),
     updatedAt:new Date().toISOString(),
    };
    await tx.user.update({where:{id:user.id},data:{profile:asJson({...profile,teacherMapDrafts:maps.map(draft=>draft.id===next.id?next:draft)})}});
    return next;
   });
   if(!saved)return NextResponse.json({error:'The map changed during generation. Save the latest version and generate again.'},{status:409});return NextResponse.json({map:saved,...(mock?{mock:true}:{})});
  }
  return NextResponse.json({error:'Unknown action.'},{status:400});
 }catch(e){console.error('Teacher maps failed',e instanceof Error?e.message:'error');return NextResponse.json({error:'Could not save or generate the map. Please try again.'},{status:503})}
}
