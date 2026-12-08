import { NextResponse } from 'next/server';

export const recoveryJson = (data:object,status=200) => NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export const recoveryError = (error:string,status:number) => recoveryJson({error},status);

export async function readRecoveryRequest(request:Request):Promise<Record<string,unknown>|Response> {
    if (request.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase()!=='application/json'
        || ['cross-site','same-site'].includes(request.headers.get('sec-fetch-site')||''))
        return recoveryError('Invalid request.',400);
    if (Number(request.headers.get('content-length'))>4096) return recoveryError('Invalid request.',413);
    const reader=request.body?.getReader();
    if(!reader)return recoveryError('Invalid request.',400);
    const decoder=new TextDecoder();
    let text='', size=0;
    try {
        for (;;) {
            const {value,done}=await reader.read();
            if(done)break;
            size+=value.byteLength;
            if(size>4096){await reader.cancel();return recoveryError('Invalid request.',413);}
            text+=decoder.decode(value,{stream:true});
        }
        const data=JSON.parse(text+decoder.decode());
        return data && typeof data==='object' && !Array.isArray(data) ? data : recoveryError('Invalid request.',400);
    } catch {return recoveryError('Invalid request.',400);}
    finally{reader.releaseLock();}
}
