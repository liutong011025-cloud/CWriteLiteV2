import { createHash, randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
import { prisma } from './prisma';
import { lockStudent, normalizeRecoveryEmail, validNewPassword } from './account-recovery';

const codeHash = (code:string) => createHash('sha256').update('student-reset-code-v1:').update(code).digest('hex');
const hours = 60*60*1000;
const codeLifetime=30*60*1000;
const pendingLifetime=7*24*hours;

export function recoveryApprover(user?:{role:string;username:string}|null) {
    return user?.role==='teacher' && (process.env.CWRITE_RECOVERY_APPROVERS||'').split(',').map(name=>name.trim()).filter(Boolean).includes(user.username);
}

export function assistedRecoveryEnabled() {
    return process.env.CWRITE_ASSISTED_RECOVERY==='true' && Boolean(process.env.CWRITE_RECOVERY_APPROVERS?.split(',').some(name=>name.trim()));
}

export async function queueStudentRecovery(username:string, email:string) {
    const owner=await prisma.user.findUnique({where:{username},select:{id:true,role:true,email:true,recoveryEmail:{select:{email:true}}}});
    if (owner?.role!=='student' || !email || normalizeRecoveryEmail(owner.recoveryEmail?.email || owner.email)!==email) return;
    const now=new Date(), hourAgo=new Date(now.getTime()-hours);
    await prisma.$executeRaw`
        INSERT INTO "StudentRecoveryRequest" ("userId","email","status","requestedAt")
        SELECT id,${email},'pending',${now} FROM "User" WHERE id=${owner.id} AND role='student'
        ON CONFLICT ("userId") DO UPDATE SET "email"=EXCLUDED."email","status"='pending',"requestedAt"=EXCLUDED."requestedAt",
            "codeDigest"=NULL,"codeExpiresAt"=NULL,"handledBy"=NULL
        WHERE "StudentRecoveryRequest"."requestedAt"<${hourAgo}
            AND ("StudentRecoveryRequest"."codeExpiresAt" IS NULL OR "StudentRecoveryRequest"."codeExpiresAt"<=${now})`;
}

export async function pendingStudentRecovery() {
    const records=await prisma.studentRecoveryRequest.findMany({
        where:{status:'pending',requestedAt:{gt:new Date(Date.now()-pendingLifetime)},user:{role:'student'}},
        orderBy:{requestedAt:'asc'},take:100,
        select:{userId:true,email:true,requestedAt:true,user:{select:{username:true}}},
    });
    return records.map(({user,...request})=>({...request,username:user.username}));
}

export async function handleStudentRecovery(userId:string, approverId:string, action:'issue'|'dismiss', requestedAt:Date) {
    const value=randomBytes(10).toString('hex').toUpperCase();
    const now=Date.now(), expiresAt=new Date(now+codeLifetime);
    const result=await prisma.$transaction(async tx=>{
        if (!await lockStudent(tx,userId)) return false;
        const changed=await tx.studentRecoveryRequest.updateMany({
            where:{userId,status:'pending',requestedAt:{equals:requestedAt,gt:new Date(now-pendingLifetime)}},
            data:action==='issue'
                ? {status:'issued',codeDigest:codeHash(value),codeExpiresAt:expiresAt,handledBy:approverId}
                : {status:'dismissed',codeDigest:null,codeExpiresAt:null,handledBy:approverId},
        });
        return changed.count===1;
    });
    if (!result) return null;
    return action==='issue' ? {ok:true,code:value.match(/.{4}/g)!.join('-'),expiresAt} : {ok:true};
}

export async function redeemStudentRecovery(username:string, code:string, password:string) {
    const value=code.replace(/[\s-]/g,'').toUpperCase();
    if (!/^[0-9A-F]{20}$/.test(value) || !validNewPassword(password)) return false;
    const digest=codeHash(value);
    const record=await prisma.studentRecoveryRequest.findUnique({
        where:{codeDigest:digest},select:{userId:true,status:true,codeExpiresAt:true,user:{select:{username:true,role:true}}},
    });
    if(!record || record.status!=='issued' || !record.codeExpiresAt || record.codeExpiresAt<=new Date()
        || record.user.username!==username || record.user.role!=='student') return false;
    const replacement=await hash(password,12);
    return prisma.$transaction(async tx=>{
        if(!await lockStudent(tx,record.userId))return false;
        const claim=await tx.studentRecoveryRequest.updateMany({
            where:{userId:record.userId,status:'issued',codeDigest:digest,codeExpiresAt:{gt:new Date()}},
            data:{status:'used',codeDigest:null,codeExpiresAt:null},
        });
        if(claim.count!==1)return false;
        await tx.user.update({where:{id:record.userId},data:{password:replacement}});
        await tx.session.deleteMany({where:{userId:record.userId}});
        await tx.accountRecoveryToken.deleteMany({where:{userId:record.userId}});
        return true;
    });
}
