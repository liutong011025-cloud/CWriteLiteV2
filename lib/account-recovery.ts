import { createHash, randomBytes } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import type { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { sendRecoveryMail, type RecoveryAction } from './account-recovery-mail';

const digest = (input:string) => createHash('sha256').update(input).digest('hex');
const lifetime = 30 * 60_000;
const hour = 60 * 60_000;
const day = 24 * hour;
type Tx = Prisma.TransactionClient;
type Send = typeof sendRecoveryMail;
type MailConfig = Parameters<Send>[0];

export function normalizeRecoveryEmail(input:unknown) {
    const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
    return email.length<=254 && /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/.test(email) ? email : '';
}

export function validNewPassword(input:unknown): input is string {
    return typeof input === 'string' && Array.from(input).length >= 8 && Buffer.byteLength(input,'utf8') <= 72;
}

async function takeLimit(db:Tx, key:string, max:number, duration:number) {
    const now = new Date(), expiresAt = new Date(now.getTime()+duration);
    const result = await db.$queryRaw<{count:number}[]>`
        INSERT INTO "AccountRecoveryLimit" ("key","count","expiresAt") VALUES (${key},1,${expiresAt})
        ON CONFLICT ("key") DO UPDATE SET
            "count"=CASE WHEN "AccountRecoveryLimit"."expiresAt"<=${now} THEN 1 ELSE "AccountRecoveryLimit"."count"+1 END,
            "expiresAt"=CASE WHEN "AccountRecoveryLimit"."expiresAt"<=${now} THEN ${expiresAt} ELSE "AccountRecoveryLimit"."expiresAt" END
        WHERE "AccountRecoveryLimit"."expiresAt"<=${now} OR "AccountRecoveryLimit"."count"<${max}
        RETURNING "count"`;
    return result.length>0;
}

export async function lockStudent(tx:Tx,id:string) {
    const [owner] = await tx.$queryRaw<{password:string}[]>`SELECT password FROM "User" WHERE id=${id} AND role='student' FOR UPDATE`;
    return owner;
}

async function issue(userId:string, email:string, action:RecoveryAction, config:MailConfig, send:Send, expectedPassword?:string) {
    const token = randomBytes(32).toString('base64url'), tokenDigest=digest(token);
    const now = Date.now(), expiresAt = new Date(now+lifetime);
    const issued = await prisma.$transaction(async tx=>{
        const owner = await lockStudent(tx,userId);
        if (!owner || (expectedPassword!==undefined && owner.password!==expectedPassword)) return false;
        if (action==='reset' && (await tx.recoveryEmail.findUnique({where:{userId},select:{email:true}}))?.email!==email) return false;
        const existing=await tx.accountRecoveryToken.findUnique({where:{userId_purpose:{userId,purpose:action}},select:{email:true,expiresAt:true}});
        if(existing?.email===email && existing.expiresAt.getTime()>now+lifetime-5*60_000) return false;
        if (!await takeLimit(tx,'mail:student:'+userId,4,hour)) return false;
        if (!await takeLimit(tx,'mail:recipient:'+digest(email),6,hour)) return false;
        if (!await takeLimit(tx,'mail:daily',180,day)) return false;
        await tx.accountRecoveryToken.upsert({where:{userId_purpose:{userId,purpose:action}},create:{userId,purpose:action,digest:tokenDigest,email,expiresAt},update:{digest:tokenDigest,email,expiresAt}});
        return true;
    });
    if (!issued) return false;
    try {
        await send(config,email,action,token);
        return true;
    } catch (error) {
        await prisma.accountRecoveryToken.deleteMany({where:{digest:tokenDigest}});
        throw error;
    }
}

export async function requestRecoveryEmail(userId:string,email:string,password:string,config:MailConfig,send:Send=sendRecoveryMail) {
    if (!await takeLimit(prisma,'verify:student:'+userId,8,hour)) return 'limited';
    const owner=await prisma.user.findUnique({where:{id:userId},select:{role:true,password:true}});
    if (owner?.role!=='student' || !await compare(password,owner.password)) return 'wrong-password';
    return await issue(userId,email,'verify',config,send,owner.password) ? 'sent' : 'limited';
}

export async function requestPasswordReset(username:string,email:string,config:MailConfig,send:Send=sendRecoveryMail) {
    const owner=await prisma.user.findUnique({where:{username},select:{id:true,role:true,recoveryEmail:{select:{email:true}}}});
    if (owner?.role==='student' && owner.recoveryEmail?.email===email) await issue(owner.id,email,'reset',config,send);
}

export async function consumeRecoveryToken(action:RecoveryAction,token:string,password?:string,studentId?:string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
    const tokenDigest=digest(token);
    const record=await prisma.accountRecoveryToken.findUnique({where:{digest:tokenDigest}});
    if (!record || record.purpose!==action || record.expiresAt<=new Date()) return false;
    if (action==='verify' && record.userId!==studentId) return false;
    if (action==='reset' && !validNewPassword(password)) return false;
    const replacement=action==='reset' ? await hash(password!,12) : null;
    return prisma.$transaction(async tx=>{
        if (!await lockStudent(tx,record.userId)) return false;
        if (action==='reset' && (await tx.recoveryEmail.findUnique({where:{userId:record.userId},select:{email:true}}))?.email!==record.email) return false;
        const claim=await tx.accountRecoveryToken.deleteMany({where:{digest:tokenDigest,expiresAt:{gt:new Date()}}});
        if (claim.count!==1) return false;
        if (action==='verify') {
            await tx.recoveryEmail.upsert({where:{userId:record.userId},create:{userId:record.userId,email:record.email},update:{email:record.email,verifiedAt:new Date()}});
            await tx.accountRecoveryToken.deleteMany({where:{userId:record.userId,purpose:'reset'}});
        } else {
            await tx.user.update({where:{id:record.userId},data:{password:replacement!}});
            await tx.accountRecoveryToken.deleteMany({where:{userId:record.userId}});
            await tx.studentRecoveryRequest.updateMany({where:{userId:record.userId,status:{in:['pending','issued']}},data:{status:'dismissed',codeDigest:null,codeExpiresAt:null}});
            await tx.session.deleteMany({where:{userId:record.userId}});
        }
        return true;
    });
}
