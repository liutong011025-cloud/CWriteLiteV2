import { compare, hash } from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { currentUser, sessionToken } from '@/lib/session';
import { validNewPassword } from '@/lib/account-recovery';
import { readRecoveryRequest, recoveryError, recoveryJson } from '@/lib/recovery-request';

export async function POST(request:Request) {
    const data=await readRecoveryRequest(request);
    if(data instanceof Response)return data;
    const {currentPassword,newPassword}=data;
    if(typeof currentPassword!=='string'||!currentPassword||currentPassword.length>128||!validNewPassword(newPassword))
        return recoveryError('Enter your current password and choose a new password of at least 8 characters.',400);
    try{
        const token=await sessionToken();
        const user=await currentUser();
        if(!token||!user)return recoveryError('Please log in again.',401);
        if(!await compare(currentPassword,user.password))return recoveryError('Your current password is incorrect.',400);
        if(await compare(newPassword,user.password))return recoveryError('Choose a different password.',400);
        const replacement=await hash(newPassword,12);
        const changed=await prisma.$transaction(async tx=>{
            // Serializes password changes and recovery. The checked password must still be current.
            const account=await tx.user.updateMany({where:{id:user.id,password:user.password},data:{password:replacement}});
            if(account.count!==1)return false;
            const current=await tx.session.findFirst({where:{token,userId:user.id,expiresAt:{gt:new Date()}},select:{token:true}});
            if(!current)throw new Error('The session changed.');
            await tx.session.deleteMany({where:{userId:user.id,token:{not:token}}});
            await tx.accountRecoveryToken.deleteMany({where:{userId:user.id}});
            await tx.studentRecoveryRequest.updateMany({where:{userId:user.id,status:{in:['pending','issued']}},data:{status:'dismissed',codeDigest:null,codeExpiresAt:null}});
            return true;
        });
        return changed?recoveryJson({ok:true}):recoveryError('Your password has changed. Log in again.',409);
    }catch{return recoveryError('Could not change the password. Try again.',503);}
}
