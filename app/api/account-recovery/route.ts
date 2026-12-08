import { after } from 'next/server';
import { currentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { recoveryMailConfig } from '@/lib/account-recovery-mail';
import { consumeRecoveryToken, normalizeRecoveryEmail, requestPasswordReset, requestRecoveryEmail, validNewPassword } from '@/lib/account-recovery';
import { assistedRecoveryEnabled, queueStudentRecovery, redeemStudentRecovery } from '@/lib/student-recovery-code';
import { recoveryJson as json, recoveryError as failure, readRecoveryRequest } from '@/lib/recovery-request';

export const maxDuration = 30;

export async function GET(request:Request) {
    const enabled = Boolean(recoveryMailConfig());
    if (!new URL(request.url).searchParams.has('settings')) {
        const assisted=assistedRecoveryEnabled();
        return json({enabled:enabled||assisted,assisted,emailEnabled:enabled});
    }
    if (!enabled) return json({enabled});
    try {
        const user = await currentUser();
        if (!user || user.role!=='student') return json({enabled:false});
        const recovered = await prisma.recoveryEmail.findUnique({where:{userId:user.id},select:{email:true}});
        return json({enabled,email:recovered?.email ?? '',suggestedEmail:recovered?.email || user.email || ''});
    } catch { return failure('Account settings are temporarily unavailable.',503); }
}

export async function POST(request:Request) {
    const config=recoveryMailConfig();
    const assisted=assistedRecoveryEnabled();
    if (!config && !assisted) return failure('Account recovery is not available yet. Please contact your teacher.',503);
    const data=await readRecoveryRequest(request);
    if(data instanceof Response)return data;
    const {action,password,token}=data;
    const username=typeof data.username==='string' ? data.username.trim() : '';
    try {
        if (action==='start-assisted') {
            if (!assisted) return failure('Teacher-assisted recovery is not available.',503);
            const email=normalizeRecoveryEmail(data.email);
            if(!email||!username||username.length>40)return failure('Enter your username and the email on your account.',400);
            after(async()=>{
                try{await queueStudentRecovery(username,email);}
                catch{console.error('Could not record a student recovery request.');}
            });
            return json({ok:true});
        }
        if (action==='reset-code') {
            if (!assisted) return failure('Teacher-assisted recovery is not available.',503);
            if (!validNewPassword(password)) return failure('Choose a new password of at least 8 characters.',400);
            if (!username||username.length>40||typeof token!=='string'||token.length>60||!await redeemStudentRecovery(username,token,password))
                return failure('That code is invalid, expired, or has already been used.',400);
            return json({ok:true});
        }
        if (!config) return failure('Email recovery is not available yet. Please contact your teacher.',503);
        if (action==='start-reset') {
            const email=normalizeRecoveryEmail(data.email);
            if (!email || !username || username.length>40) return failure('Enter your username and recovery email.',400);
            after(async()=>{
                try { await requestPasswordReset(username,email,config); }
                catch { console.error('Could not process an account recovery email.'); }
            });
            return json({ok:true});
        }
        if (action==='start-verify') {
            const user=await currentUser();
            if (user?.role!=='student') return failure('Log in to your student account first.',401);
            const email=normalizeRecoveryEmail(data.email);
            if (!email || typeof password!=='string' || !password || password.length>128) return failure('Enter your email and current password.',400);
            const result=await requestRecoveryEmail(user.id,email,password,config);
            if (result==='wrong-password') return failure('Your current password is incorrect.',400);
            if (result==='limited') return failure('You may already have a verification email. Check your inbox or try again later.',429);
            return json({ok:true});
        }
        if (action==='verify' || action==='reset') {
            if (typeof token!=='string') return failure('This link is invalid or has expired.',400);
            const user=action==='verify' ? await currentUser() : null;
            if (action==='verify' && user?.role!=='student') return failure('Log in to the same student account in another tab, then return here and confirm.',401);
            if (action==='reset' && !validNewPassword(password)) return failure('Use at least 8 characters and no more than 72 bytes.',400);
            if (!await consumeRecoveryToken(action,token,typeof password==='string'?password:undefined,user?.id)) return failure('This link is invalid, has expired, or is for a different account.',400);
            return json({ok:true});
        }
        return failure('Invalid request.',400);
    } catch {
        console.error('Account recovery is temporarily unavailable.');
        return failure('We could not complete this request. Please try again later.',503);
    }
}
