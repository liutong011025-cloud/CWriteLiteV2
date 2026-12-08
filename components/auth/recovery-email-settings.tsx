'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function RecoveryEmailSettings() {
    const [enabled,setEnabled]=useState(false), [email,setEmail]=useState(''), [verified,setVerified]=useState('');
    const [password,setPassword]=useState(''), [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
    useEffect(()=>{
        const controller=new AbortController();
        const load=async()=>{
            try {
                const response=await fetch('/api/account-recovery?settings',{signal:controller.signal,cache:'no-store'});
                const state=await response.json();
                if(!controller.signal.aborted && response.ok && state.enabled){
                    setEnabled(true);setVerified(state.email);setEmail(current=>current||state.suggestedEmail);
                }
            } catch { /* Existing profile settings can still load. */ }
        };
        void load();
        const refresh=()=>void load();
        window.addEventListener('focus',refresh);
        return ()=>{controller.abort();window.removeEventListener('focus',refresh);};
    },[]);
    if(!enabled)return null;
    return <form className="space-y-3 border-t border-amber-200 pt-5" onSubmit={async event=>{
        event.preventDefault();setBusy(true);setMessage('');
        try{
            const response=await fetch('/api/account-recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'start-verify',email,password})});
            const data=await response.json();
            if(!response.ok)throw new Error(data.error||'Could not send the verification email.');
            setPassword('');setMessage('Check your inbox and open the verification link while signed in.');
        }catch(error){setMessage(error instanceof Error?error.message:'Please try again later.');}
        finally{setBusy(false);}
    }}>
        <h2 className="text-lg font-bold text-amber-950">Recovery email</h2>
        <p className="text-sm text-amber-900">{verified ? `Verified: ${verified}` : 'Verify an email so you can reset your password if you forget it.'}</p>
        <label htmlFor="account-recovery-email" className="block text-sm font-bold">Email address</label>
        <Input id="account-recovery-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} />
        <label htmlFor="account-recovery-password" className="block text-sm font-bold">Current password</label>
        <Input id="account-recovery-password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={event=>setPassword(event.target.value)} />
        <Button type="submit" disabled={busy||!password||!email||email.trim().toLowerCase()===verified}>{busy?'Sending…':'Send verification email'}</Button>
        {message&&<p className="text-sm" role="status">{message}</p>}
    </form>;
}
