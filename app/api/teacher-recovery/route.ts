import { currentUser } from '@/lib/session';
import { assistedRecoveryEnabled, handleStudentRecovery, pendingStudentRecovery, recoveryApprover } from '@/lib/student-recovery-code';
import { readRecoveryRequest, recoveryError, recoveryJson } from '@/lib/recovery-request';

export async function GET() {
    if (!assistedRecoveryEnabled() || !recoveryApprover(await currentUser())) return recoveryError('Recovery administrator access required.',403);
    try { return recoveryJson({requests:await pendingStudentRecovery()}); }
    catch { return recoveryError('Could not load password recovery requests.',503); }
}

export async function POST(request:Request) {
    const user=await currentUser();
    if (!assistedRecoveryEnabled() || !user || !recoveryApprover(user)) return recoveryError('Recovery administrator access required.',403);
    const input=await readRecoveryRequest(request);
    if(input instanceof Response)return input;
    const {userId,requestedAt,action,verified}=input;
    if (typeof userId!=='string' || !userId || userId.length>100 || typeof requestedAt!=='string' || !Number.isFinite(Date.parse(requestedAt))
        || (action!=='issue' && action!=='dismiss') || (action==='issue' && verified!==true)) return recoveryError('Confirm the student’s identity before generating a code.',400);
    try {
        const result=await handleStudentRecovery(userId,user.id,action,new Date(requestedAt));
        return result ? recoveryJson(result) : recoveryError('This request has already been handled or has expired. Refresh the list.',409);
    } catch {return recoveryError('Could not finish this request. Try again.',503);}
}
