import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
export async function PATCH(request:Request) {
    const user=await currentUser();
    if(!user)return NextResponse.json({error:'Please log in.'},{status:401});
    const body=await request.json().catch(()=>null);
    const ids=Array.isArray(body?.review_ids)?body.review_ids.filter((id:unknown)=>typeof id==='string'&&id.length<=100).slice(0,25):[];
    if(!ids.length)return NextResponse.json({error:'Pick a review.'},{status:400});
    await prisma.workReview.updateMany({where:{id:{in:ids},authorUsername:user.username,readAt:null},data:{readAt:new Date()}});
    return NextResponse.json({success:true});
}
export async function POST() { const u = await currentUser(); if (!u)
    return NextResponse.json({ error: 'Please log in.' }, { status: 401 }); await prisma.workReview.updateMany({ where: { authorUsername: u.username, readAt: null }, data: { readAt: new Date() } }); return NextResponse.json({ success: true }); }
