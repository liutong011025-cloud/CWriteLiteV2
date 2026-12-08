import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const functionalMailbox='cwrite@eduhk.hk';
const delegatedMailbox='liut@eduhk.hk';
const delegatedScope='https://graph.microsoft.com/Mail.Send offline_access';
type CommonConfig={tenant:string;client:string;secret:string;origin:string};
export type RecoveryMailConfig=CommonConfig & (
    {mode:'functional'} | {mode:'delegated';refreshToken:string;encryptionKey:Buffer}
);

export function recoveryMailConfig():RecoveryMailConfig|null {
    const tenant = process.env.CWRITE_MAIL_TENANT_ID;
    const client = process.env.CWRITE_MAIL_CLIENT_ID;
    const secret = process.env.CWRITE_MAIL_CLIENT_SECRET;
    const site = process.env.CWRITE_ACCOUNT_ORIGIN;
    const id = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
    if (process.env.CWRITE_ACCOUNT_RECOVERY !== 'true' || !tenant || !client || !secret || !site || !id.test(tenant) || !id.test(client)) return null;
    try {
        const origin = new URL(site);
        if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) return null;
        const common={tenant,client,secret,origin:origin.origin};
        const mode=process.env.CWRITE_MAIL_MODE||'functional';
        if(mode==='functional')return {...common,mode};
        if(mode!=='delegated')return null;
        const refreshToken=process.env.CWRITE_MAIL_REFRESH_TOKEN?.trim();
        const key=process.env.CWRITE_MAIL_TOKEN_KEY?.trim();
        if(!refreshToken||!key||!/^[a-f\d]{64}$/i.test(key))return null;
        return {...common,mode,refreshToken,encryptionKey:Buffer.from(key,'hex')};
    } catch { return null; }
}

export type RecoveryAction = 'verify' | 'reset';
type GrantStore={
    read:(id:string)=>Promise<string|null>;
    rotate:(id:string,previous:string|null,next:string)=>Promise<void>;
};
const databaseGrantStore:GrantStore={
    async read(id){
        const {prisma}=await import('./prisma');
        return (await prisma.recoveryMailGrant.findUnique({where:{id},select:{sealedRefreshToken:true}}))?.sealedRefreshToken??null;
    },
    async rotate(id,previous,next){
        const {prisma}=await import('./prisma');
        if(previous!==null){
            await prisma.recoveryMailGrant.updateMany({where:{id,sealedRefreshToken:previous},data:{sealedRefreshToken:next}});
        }else{
            await prisma.recoveryMailGrant.createMany({data:[{id,sealedRefreshToken:next}],skipDuplicates:true});
        }
    },
};

function sealRefreshToken(key:Buffer,id:string,secret:string) {
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(Buffer.from(id));
    const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}
function openRefreshToken(key:Buffer,id:string,value:string) {
    const data=Buffer.from(value,'base64url');
    const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(data.subarray(12,28));
    return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8');
}

async function graphAccessToken(config:RecoveryMailConfig,store:GrantStore) {
    const params=new URLSearchParams({client_id:config.client,client_secret:config.secret});
    let prior:string|null=null,id='';
    if(config.mode==='delegated'){
        id=createHash('sha256').update(JSON.stringify([config.tenant,config.client,config.origin,delegatedMailbox,config.refreshToken])).digest('hex');
        prior=await store.read(id);
        params.set('grant_type','refresh_token');
        params.set('scope',delegatedScope);
        params.set('refresh_token',prior?openRefreshToken(config.encryptionKey,id,prior):config.refreshToken);
    }else{
        params.set('scope','https://graph.microsoft.com/.default');
        params.set('grant_type','client_credentials');
    }
    const grant=await fetch(`https://login.microsoftonline.com/${config.tenant}/oauth2/v2.0/token`,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        body:params,
    });
    if (!grant.ok) throw new Error('Mail authorization failed.');
    const response = await grant.json();
    if (typeof response?.access_token !== 'string') throw new Error('No mail authorization token.');
    if(config.mode==='delegated'){
        const scopes=String(response.scope||'').toLowerCase().split(/\s+/);
        if(!scopes.some(scope=>scope==='mail.send'||scope==='https://graph.microsoft.com/mail.send'))throw new Error('Send-only mailbox permission is missing.');
        if(typeof response.refresh_token==='string'&&response.refresh_token&&response.refresh_token!==params.get('refresh_token'))
            await store.rotate(id,prior,sealRefreshToken(config.encryptionKey,id,response.refresh_token));
    }
    return response.access_token as string;
}

export async function sendRecoveryMail(config:RecoveryMailConfig, email:string, action:RecoveryAction, token:string, store:GrantStore=databaseGrantStore) {
    const accessToken=await graphAccessToken(config,store);
    const sender=config.mode==='delegated'?delegatedMailbox:functionalMailbox;
    const link = `${config.origin}/account-recovery#${action}=${token}`;
    const subject = action === 'verify' ? 'Verify your CWriteLite recovery email' : 'Reset your CWriteLite password';
    const body = action === 'verify'
        ? 'Open the link and confirm to use this email to recover your CWriteLite account.'
        : 'Open the link to choose a new password for your CWriteLite account.';
    const mailbox=config.mode==='delegated'?'me':`users/${encodeURIComponent(sender)}`;
    const delivered = await fetch(`https://graph.microsoft.com/v1.0/${mailbox}/sendMail`,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json'},
        body:JSON.stringify({message:{...(config.mode==='delegated'?{from:{emailAddress:{address:sender}}}:{}),subject,body:{contentType:'Text',content:`${body}\n\n${link}\n\nThis link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.`},toRecipients:[{emailAddress:{address:email}}]},saveToSentItems:false}),
    });
    if (delivered.status !== 202) throw new Error('The mail server did not accept the request.');
}
