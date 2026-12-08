import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';
import sharp from 'sharp';
import { chromium } from '@playwright/test';

const database = new URL(process.env.DATABASE_URL ?? '');
if (database.hostname!=='127.0.0.1' || database.port!=='54349') throw new Error('Run only against the isolated local comic database.');
const origin = 'http://127.0.0.1:3038', db = new PrismaClient();
const ids:string[] = [], works:string[] = [], password = randomUUID();
async function create(role:'student'|'teacher') {
    const seed=await db.user.create({data:{username:'comic-check-'+randomUUID().slice(0,16),password:await hash(password,6),role}});
    ids.push(seed.id);
    const result=await fetch(origin+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:seed.username,password})});
    assert.equal(result.status,200,await result.text());
    return {id:seed.id,cookie:result.headers.get('set-cookie')!.split(';')[0]};
}
const headers=(cookie:string)=>({cookie,'Content-Type':'application/json'});
try {
    const [student,teacher,other]=await Promise.all([create('student'),create('teacher'),create('student')]);
    const character=await db.character.create({data:{userId:student.id,name:'Rabbit',imageUrl:'/dramacharacter/Rabbit Postman.webp'}});
    const scenes=[1,2].map(n=>({
        id:'scene-'+n,name:n===1?'By the reef':'At the farm',
        backgroundImageUrl:n===1?'/adventure/scene-ocean.webp':'/farm-home-background.webp',
        backgroundPrompt:'A place',sceneDescription:'Rabbit finds a letter beside a gate.',notes:'',
        actors:[{characterId:character.id,x:n===1?32:70,y:90,scale:.9,flipped:n===2}],
        lines:[{id:'speech-'+n,characterId:character.id,kind:n===1?'dialogue':'thought',text:'I know where this letter belongs.'}],
        comicLayout:{height:396,width:576,bubbles:[{characterId:character.id,side:n===1?'right':'left',width:177,height:95,left:n===1?307:161,top:170,anchor:39,fontSize:17}]},
    }));
    const work=await db.story.create({data:{userId:student.id,title:'A letter from the sea',status:'draft',stage:'drama-finish',characterIds:[character.id],characterSnapshots:[character],canvas:{writingType:'drama',nodes:[],edges:[],adventureTopic:'ocean',drama:{mode:'tableau',activeScene:1,scenes}}}});
    works.push(work.id);
    const url=origin+'/api/drama-comic/'+work.id;
    const publish=(title:string)=>fetch(origin+'/api/data',{method:'POST',headers:headers(student.cookie),body:JSON.stringify({action:'saveStory',story:{...work,title,status:'published'}})});
    assert.equal((await fetch(url,{headers:headers(teacher.cookie)})).status,404,'Draft should not have a downloadable comic');
    assert.equal((await fetch(url,{method:'POST',headers:headers(other.cookie)})).status,404,'Other students must not render a comic');
    assert.equal((await publish(work.title)).status,409,'The draft was not reviewed');
    const review=await fetch(url,{method:'POST',headers:headers(student.cookie)});
    assert.equal(review.status,200,review.ok?'':await review.text());
    assert.equal(review.headers.get('content-type'),'image/webp');
    const bytes=Buffer.from(await review.arrayBuffer());
    assert.equal((await sharp(bytes).metadata()).width,1364);
    assert.equal((await publish('Changed after review')).status,409,'Cannot save an image for a different draft');
    const saved=await publish(work.title);
    assert.equal(saved.status,200,saved.ok?'':await saved.text());
    assert.equal((await saved.json()).story.status,'published');
    const archived=await db.assetGeneration.findUniqueOrThrow({where:{id:'drama-comic:published:'+work.id}});
    assert.deepEqual(Buffer.from(archived.imageUrl.split(',')[1],'base64'),bytes);
    assert.equal(await db.assetGeneration.count({where:{id:'drama-comic:preview:'+work.id}}),0);
    for(const person of [student,teacher]) {
        const file=await fetch(url+'?download=1',{headers:headers(person.cookie)});
        assert.equal(file.status,200);
        assert.match(file.headers.get('content-disposition')??'',/attachment/);
        assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
    }
    assert.equal((await fetch(url,{headers:headers(other.cookie)})).status,404);
    console.log('Two-scene WebP: review, unchanged bytes in database, owner and teacher downloads, access control, and draft mismatch checks passed.');
    const browser=await chromium.launch({channel:'chrome',headless:true});
    try {
        const context=await browser.newContext({viewport:{width:1440,height:1000}});
        const cookieValue=student.cookie.slice(student.cookie.indexOf('=')+1);
        await context.addCookies([{name:'cwritel_session',value:cookieValue,url:origin,httpOnly:true,sameSite:'Lax'}]);
        await context.route('**/api/ai',route=>route.abort());
        const page=await context.newPage();
        await page.goto(origin);
        await page.locator('[data-farm-guide="board"]').click();
        await page.getByRole('button',{name:'View comic',exact:true}).click();
        const dialog=page.getByRole('dialog',{name:work.title});
        await dialog.getByRole('link',{name:'Download comic'}).waitFor();
        assert.equal(await dialog.getByRole('img').evaluate(img=>(img as HTMLImageElement).naturalWidth),1364);
        console.log('Writing Board: student reopened the saved comic and saw the download link.');

        await dialog.getByRole('button',{name:'Close'}).click();
        await page.locator('li').filter({hasText:work.title}).getByRole('button',{name:'Edit',exact:true}).click();
        await page.getByRole('textbox',{name:'Scene description',exact:true}).fill('Rabbit finds a new letter by the farm gate.');
        await page.getByRole('button',{name:'Review My Drama',exact:true}).click();
        const reviewPage=page.locator('.drama-finish');
        const editTitle=reviewPage.getByRole('button',{name:'Edit drama title'});
        await editTitle.click({timeout:30000});
        assert.equal(await reviewPage.getByText('Review My Drama',{exact:true}).count(),0);
        const renameTo='Rabbit and the letter';
        const titleField=reviewPage.getByRole('textbox',{name:'Drama title'});
        await titleField.fill(renameTo);
        assert.equal(await reviewPage.getByRole('button',{name:'Save Comic to My Writing Map'}).isDisabled(),true);
        const rebuilt=page.waitForResponse(response=>response.url().endsWith('/api/drama-comic/'+work.id)&&response.request().method()==='POST');
        await titleField.press('Enter');
        const renamedImage=await rebuilt;
        assert.equal(renamedImage.status(),200,renamedImage.ok()?'':await renamedImage.text());
        await reviewPage.getByRole('heading',{name:renameTo}).waitFor();
        const renamedBytes=Buffer.from(await reviewPage.getByRole('img',{name:/Comic of Rabbit and the letter/}).evaluate(async img=>{
            const response=await fetch((img as HTMLImageElement).src);
            const body=await response.arrayBuffer();
            return Array.from(new Uint8Array(body));
        }));
        assert.ok(renamedBytes.length>0);
        const renamedDraft=await db.story.findUniqueOrThrow({where:{id:work.id}});
        assert.equal(renamedDraft.title,renameTo);
        assert.equal(renamedDraft.stage,'drama-finish');
        const publishRequest=page.waitForResponse(response=>response.url().endsWith('/api/data')&&response.request().method()==='POST'&&response.request().postDataJSON()?.story?.status==='published');
        await reviewPage.getByRole('button',{name:'Save Comic to My Writing Map'}).click();
        const renamedResult=await publishRequest;
        assert.equal(renamedResult.status(),200,renamedResult.ok()?'':await renamedResult.text());
        const downloaded=await fetch(url+'?download=1',{headers:headers(teacher.cookie)});
        const newImage=Buffer.from(await downloaded.arrayBuffer());
        const digest=(buffer:Buffer)=>createHash('sha256').update(buffer).digest('hex');
        assert.equal(digest(newImage),digest(renamedBytes));
        console.log('Review title: edited and saved with Enter, rebuilt comic, published the matching image.');
    } finally { await browser.close(); }
} finally {
    await db.assetGeneration.deleteMany({where:{id:{in:works.flatMap(id=>['drama-comic:published:'+id,'drama-comic:preview:'+id])}}});
    await db.user.deleteMany({where:{id:{in:ids}}});
    await db.$disconnect();
}
