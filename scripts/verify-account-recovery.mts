import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { prisma } from '../lib/prisma';
import { consumeRecoveryToken, normalizeRecoveryEmail, requestPasswordReset, requestRecoveryEmail } from '../lib/account-recovery';
import { recoveryMailConfig, sendRecoveryMail } from '../lib/account-recovery-mail';

const database = new URL(process.env.DATABASE_URL ?? '');
if (database.hostname!=='127.0.0.1' || database.port!=='54349') throw new Error('Use the isolated local test database.');
const config={tenant:'test-tenant',client:'test-client',secret:'test-secret',origin:'https://preview.example.test',mode:'functional' as const};
const tag=randomUUID().slice(0,12), email=`student-${tag}@example.test`, original='Original password 42', replacement='Replacement password 53';
const sent:{email:string;action:'verify'|'reset';token:string}[]=[];
const capture:typeof sendRecoveryMail=async (_config,to,action,token)=>{sent.push({email:to,action,token});};
const originalHash=await hash(original,6);
const ids:string[]=[];
try {
    assert.equal(recoveryMailConfig(),null,'The feature stays disabled without mail credentials');
    assert.equal(normalizeRecoveryEmail(' STUDENT@Example.Test '),'student@example.test');
    assert.equal(normalizeRecoveryEmail('not an address'),'');
    const create=async(role:string)=>{
        const record=await prisma.user.create({data:{username:role+'-'+tag,role,password:originalHash,email}});
        ids.push(record.id);return record;
    };
    const student=await create('student'), teacher=await create('teacher');
    await requestPasswordReset(student.username,email,config,capture);
    assert.equal(sent.length,0,'An old email on file is not verified');
    assert.equal(await requestRecoveryEmail(teacher.id,email,original,config,capture),'wrong-password');
    assert.equal(await requestRecoveryEmail(student.id,email,'wrong password',config,capture),'wrong-password');
    assert.equal(await requestRecoveryEmail(student.id,email,original,config,capture),'sent');
    const verification=sent.at(-1)!;
    assert.equal(verification.action,'verify');
    assert.equal(await consumeRecoveryToken('verify',verification.token,undefined,teacher.id),false);
    assert.equal(await consumeRecoveryToken('reset',verification.token,replacement),false);
    assert.equal(await consumeRecoveryToken('verify',verification.token,undefined,student.id),true);
    assert.equal(await consumeRecoveryToken('verify',verification.token,undefined,student.id),false);
    assert.equal((await prisma.recoveryEmail.findUniqueOrThrow({where:{userId:student.id}})).email,email);
    await requestPasswordReset(student.username,'other@example.test',config,capture);
    assert.equal(sent.length,1);
    await requestPasswordReset(student.username,email,config,capture);
    await requestPasswordReset(student.username,email,config,capture);
    assert.equal(sent.length,2,'Do not resend repeatedly');
    const expired=sent.at(-1)!;
    await prisma.accountRecoveryToken.update({where:{userId_purpose:{userId:student.id,purpose:'reset'}},data:{expiresAt:new Date(0)}});
    assert.equal(await consumeRecoveryToken('reset',expired.token,replacement),false);
    await requestPasswordReset(student.username,email,config,capture);
    const reset=sent.at(-1)!;
    assert.notEqual(reset.token,expired.token);
    await prisma.session.create({data:{token:'old-'+tag,userId:student.id,expiresAt:new Date(Date.now()+3600000)}});
    assert.equal(await consumeRecoveryToken('reset',reset.token,'short'),false);
    const race=await Promise.all([consumeRecoveryToken('reset',reset.token,replacement),consumeRecoveryToken('reset',reset.token,replacement)]);
    assert.equal(race.filter(Boolean).length,1,'Only one concurrent use is accepted');
    const saved=await prisma.user.findUniqueOrThrow({where:{id:student.id}});
    assert.equal(await compare(replacement,saved.password),true);
    assert.equal(await compare(original,saved.password),false);
    assert.equal(await prisma.session.count({where:{userId:student.id}}),0);
    console.log('Verified-email enrollment, password change, expiry, single use, rate control and session revocation passed. No email sent.');

    const savedFetch=globalThis.fetch;
    const calls:{url:string;options?:RequestInit}[]=[];
    try {
        globalThis.fetch=async (url,options)=>{
            calls.push({url:String(url),options});
            return calls.length===1 ? Response.json({access_token:'fake-graph-token'}) : new Response(null,{status:202});
        };
        await sendRecoveryMail(config,email,'reset',reset.token);
        assert.equal(calls.length,2);
        assert.equal(calls[1].url,'https://graph.microsoft.com/v1.0/users/cwrite%40eduhk.hk/sendMail');
        const message=JSON.parse(String(calls[1].options?.body)).message;
        assert.deepEqual(message.toRecipients,[{emailAddress:{address:email}}]);
        assert.match(message.body.content,/https:\/\/preview\.example\.test\/account-recovery#reset=/);
        assert.equal(message.body.content.includes(replacement),false);
        console.log('Microsoft Graph sender and recovery link verified with a mock.');
        calls.length=0;
        let stored:string|null=null;
        const delegated={...config,mode:'delegated' as const,refreshToken:'initial-test-token',encryptionKey:Buffer.alloc(32,7)};
        const store={read:async()=>stored,rotate:async (_id:string,previous:string|null,next:string)=>{assert.equal(previous,stored);stored=next;}};
        globalThis.fetch=async (url,options)=>{
            calls.push({url:String(url),options});
            if(calls.length%2===0)return new Response(null,{status:202});
            return Response.json({access_token:'fake-graph-token',refresh_token:'rotated-test-token-'+calls.length,scope:'Mail.Send'});
        };
        await sendRecoveryMail(delegated,email,'reset',reset.token,store);
        await sendRecoveryMail(delegated,email,'verify',reset.token,store);
        assert.equal(calls[0].options?.body?.toString().includes('grant_type=refresh_token'),true);
        assert.equal(calls[2].options?.body?.toString().includes('refresh_token=rotated-test-token-1'),true);
        assert.equal(calls[1].url,'https://graph.microsoft.com/v1.0/me/sendMail');
        assert.equal(JSON.parse(String(calls[1].options?.body)).message.from.emailAddress.address,'liut@eduhk.hk');
        assert.ok(stored);
        assert.equal(String(stored).includes('rotated-test-token'),false);
        globalThis.fetch=async()=>Response.json({access_token:'fake-graph-token',scope:'User.Read'});
        await assert.rejects(sendRecoveryMail(delegated,email,'verify',reset.token,store),/permission is missing/);
        console.log('Delegated Outlook sender, send scope and encrypted token rotation verified with a mock.');
    }finally{globalThis.fetch=savedFetch;}
} finally {
    await prisma.user.deleteMany({where:{id:{in:ids}}});
    await prisma.$disconnect();
}
