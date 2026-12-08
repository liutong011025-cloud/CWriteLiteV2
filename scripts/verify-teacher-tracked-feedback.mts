import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { chromium } from '@playwright/test';

const url=new URL(process.env.DATABASE_URL??'');
if(url.hostname!=='127.0.0.1'||url.port!=='54349')throw Error('Use the isolated local test database.');
const origin='http://127.0.0.1:3190', prisma=new PrismaClient();
const suffix=randomUUID().slice(0,12), password=randomUUID(), users:string[]=[], names:string[]=[];
async function account(prefix:string,role:'teacher'|'student'){
    const row=await prisma.user.create({data:{username:prefix+'-'+suffix,role,password:await hash(password,6)}});
    users.push(row.id);names.push(row.username);
    const signed=await fetch(origin+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:row.username,password})});
    assert.equal(signed.status,200,await signed.text());
    return {...row,cookie:signed.headers.get('set-cookie')!.split(';')[0]};
}
const post=(path:string,cookie:string,data:object,method='POST')=>fetch(origin+path,{method,headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});
try {
    const teacher=await account('teacher','teacher'), student=await account('writer','student'), peer=await account('peer','student');
    const original='A rabbit found a blue key. She ran into the woods.\n\nThe wind shook the small trees.';
    const story=await prisma.story.create({data:{userId:student.id,title:'A key in the woods',content:original,status:'published',stage:'finish',canvas:{writingType:'story',nodes:[],edges:[]}}});
    const draft=await prisma.story.create({data:{userId:student.id,title:'The unfinished forest',content:'A new beginning.',status:'draft',stage:'write',canvas:{writingType:'story',nodes:[],edges:[]}}});
    const review=await post('/api/teacher-dashboard',teacher.cookie,{action:'track',storyId:story.id,version:story.updatedAt.toISOString(),start:0});
    assert.equal(review.status,200,review.ok?'':await review.text());
    const {changes,recommendation}=await review.json();
    assert.ok(changes.length>0 && recommendation);
    const feedback=await post('/api/teacher-dashboard',teacher.cookie,{action:'feedback',storyId:story.id,version:story.updatedAt.toISOString(),content:'Try this optional revision.',changes});
    assert.equal(feedback.status,200,feedback.ok?'':await feedback.text());
    const peerReview=await post('/api/reviews',peer.cookie,{work_interaction_id:story.id,author_username:student.username,content:'I liked the blue key!'});
    assert.equal(peerReview.status,200,peerReview.ok?'':await peerReview.text());
    assert.equal((await prisma.story.findUniqueOrThrow({where:{id:story.id}})).content,original);
    const own=await fetch(origin+'/api/reviews',{headers:{cookie:student.cookie}});
    const ownReviews=(await own.json()).reviews;
    assert.deepEqual(ownReviews.find((r:any)=>r.reviewerRole==='teacher').trackedChanges,changes);
    assert.equal((await fetch(origin+'/api/reviews?user_id='+student.username,{headers:{cookie:peer.cookie}})).status,403);
    const visible=async(cookie:string)=>(await (await fetch(origin+'/api/user-works?view=board&user_id='+student.username,{headers:{cookie}})).json()).stories;
    assert.ok((await visible(student.cookie)).some((row:any)=>row.id===draft.id));
    assert.ok(!(await visible(peer.cookie)).some((row:any)=>row.id===draft.id));
    console.log('Teacher revision and peer note saved; original text stayed unchanged; feedback and draft access checked.');

    const browser=await chromium.launch({channel:'chrome',headless:true});
    try{
        const context=await browser.newContext({viewport:{width:1440,height:950}});
        await context.addCookies([{name:'cwritel_session',value:student.cookie.split('=')[1],url:origin,httpOnly:true,sameSite:'Lax'}]);
        await context.route('**/api/ai',route=>route.abort());
        const page=await context.newPage();
        await page.goto(origin);
        await page.locator('[data-farm-guide="board"]').click();
        await page.getByRole('heading',{name:'My Writing Board'}).waitFor();
        await page.getByRole('button',{name:/A key in the woods.*New/}).waitFor();
        await page.screenshot({path:'outputs/writing-board-preview.png',fullPage:true});
        const marked=page.waitForResponse(r=>r.url().endsWith('/api/reviews/mark-read')&&r.request().method()==='PATCH');
        await page.getByRole('button',{name:/A key in the woods.*New/}).click();
        const dialog=page.getByRole('dialog');
        await dialog.getByText('Suggested revisions').waitFor();
        assert.equal(await dialog.locator('del').first().innerText(),changes[0].original);
        assert.equal(await dialog.locator('ins').first().innerText(),changes[0].suggestion);
        assert.equal((await marked).status(),200);
        await dialog.getByRole('button',{name:'Close'}).click();
        await page.getByRole('button',{name:/^Peers/}).click();
        await page.getByText('I liked the blue key!').waitFor();
        await page.getByRole('button',{name:'Drafts',exact:true}).click();
        await page.getByRole('heading',{name:draft.title}).waitFor();
        await page.setViewportSize({width:390,height:844});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
        await page.getByRole('button',{name:'Continue writing',exact:true}).click();
        await page.locator('main[data-stage="write"]').waitFor();
        await page.goto(origin);
        await page.locator('[data-farm-guide="board"]').click();
        await page.getByRole('button',{name:'My Farm',exact:true}).click();
        await page.locator('[data-farm-guide="board"]').waitFor();
        const count=await (await fetch(origin+'/api/reviews?count',{headers:{cookie:student.cookie}})).json();
        assert.equal(count.unreadCount,1,'Only the opened review is marked read.');
        console.log('Writing Board rendered tracked changes and peer notes; draft filters, mobile layout and individual read status passed.');
    }finally{await browser.close();}
}finally{
    await prisma.workReview.deleteMany({where:{authorUsername:{in:names}}});
    await prisma.user.deleteMany({where:{id:{in:users}}});
    await prisma.$disconnect();
}
