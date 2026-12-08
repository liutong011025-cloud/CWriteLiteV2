'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Mode='request'|'verify'|'reset'|'code';
export default function AccountRecoveryPage() {
    const [mode,setMode]=useState<Mode|null>(null), [token,setToken]=useState('');
    const [username,setUsername]=useState(''), [email,setEmail]=useState(''), [password,setPassword]=useState(''), [confirmation,setConfirmation]=useState('');
    const [busy,setBusy]=useState(false), [done,setDone]=useState(false), [message,setMessage]=useState('');
    const [methods,setMethods]=useState<{assisted:boolean;emailEnabled:boolean}|null>(null);
    useEffect(()=>{
        const params=new URLSearchParams(window.location.hash.slice(1));
        const reset=params.get('reset'), verify=params.get('verify');
        const value=reset||verify;
        if(value){setToken(value);setMode(reset?'reset':'verify');}
        else setMode('request');
        const controller=new AbortController();
        fetch('/api/account-recovery',{signal:controller.signal,cache:'no-store'})
            .then(response=>response.ok?response.json():null)
            .then(data=>{if(!controller.signal.aborted)setMethods({assisted:data?.assisted===true,emailEnabled:data?.emailEnabled===true});})
            .catch(()=>{if(!controller.signal.aborted)setMethods({assisted:false,emailEnabled:false});});
        return ()=>controller.abort();
    },[]);
    function useCode(){setMode('code');setToken('');setDone(false);setMessage('');}
    const title=mode==='verify'?'Verify your recovery email':mode==='reset'||mode==='code'?'Choose a new password':'Forgot your password?';
    return <main className="grid min-h-screen place-items-center bg-[#f6eedb] px-4 py-8">
        <section className="w-full max-w-md space-y-5 rounded-2xl border border-amber-200 bg-[#fffdf7] p-6 shadow">
            <img src="/cwrite-lite-logo.webp" alt="CWriteLite" className="mx-auto w-36" />
            <h1 className="text-2xl font-extrabold text-[#614629]">{title}</h1>
            {mode==='request'&&!done&&<p>{methods?.assisted?'Enter your username and the email on your account. Your teacher can give you a one-time code after checking your identity.':'Enter your username and the email you verified in CWriteLite.'}</p>}
            {mode==='verify'&&!done&&<p>Confirm this email while signed in to the student account you want to recover.</p>}
            {mode&&!done&&<form className="space-y-3" onSubmit={async event=>{
                event.preventDefault();setMessage('');
                if((mode==='reset'||mode==='code') && password!==confirmation){setMessage('The two passwords do not match.');return;}
                setBusy(true);
                try {
                    const action=mode==='request'?(methods?.assisted?'start-assisted':'start-reset'):mode==='code'?'reset-code':mode;
                    const response=await fetch('/api/account-recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,username,email,password,token})});
                    const data=await response.json();
                    if(!response.ok)throw new Error(data.error||'Please try again later.');
                    if(token)window.history.replaceState(null,'',window.location.pathname);
                    setPassword('');setConfirmation('');setToken('');setDone(true);
                    setMessage(mode==='request'?(methods?.assisted?'If the details match, your teacher will see your request. Ask for your one-time code, then enter it here.':'If that username and verified email match, we’ll send a reset link. If you never verified an email, ask your teacher for help.'):mode==='verify'?'Your recovery email is verified.':'Your password was updated. Log in with your new password.');
                } catch(error){setMessage(error instanceof Error?error.message:'Please try again later.');}
                finally{setBusy(false);}
            }}>
                {(mode==='request'||mode==='code')&&<>
                    <label htmlFor="recover-username" className="block font-bold">Username</label>
                    <Input id="recover-username" autoComplete="username" required maxLength={40} value={username} onChange={event=>setUsername(event.target.value)} />
                </>}
                {mode==='request'&&<>
                    <label htmlFor="recover-email" className="block font-bold">{methods?.assisted?'Email on your account':'Recovery email'}</label>
                    <Input id="recover-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={event=>setEmail(event.target.value)} />
                </>}
                {mode==='code'&&<>
                    <label htmlFor="recover-code" className="block font-bold">One-time code from your teacher</label>
                    <Input id="recover-code" autoComplete="one-time-code" spellCheck={false} required maxLength={60} value={token} onChange={event=>setToken(event.target.value)} />
                </>}
                {(mode==='reset'||mode==='code')&&<>
                    <label htmlFor="recover-password" className="block font-bold">New password</label>
                    <Input id="recover-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={event=>setPassword(event.target.value)} />
                    <label htmlFor="recover-confirm" className="block font-bold">Confirm new password</label>
                    <Input id="recover-confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={confirmation} onChange={event=>setConfirmation(event.target.value)} />
                </>}
                <Button type="submit" disabled={busy||mode==='request'&&!methods?.assisted&&!methods?.emailEnabled}>{busy?'Please wait…':mode==='request'?(methods?.assisted?'Request a reset code':'Send reset link'):mode==='verify'?'Confirm email':'Set new password'}</Button>
            </form>}
            {message&&<p role="status" className="rounded-xl bg-amber-100 p-3 text-sm text-amber-950">{message}</p>}
            {mode==='request'&&methods?.assisted&&<Button type="button" variant="outline" onClick={useCode} disabled={busy}>I have a reset code</Button>}
            {mode==='request'&&methods&&!methods.assisted&&!methods.emailEnabled&&<p role="status">Password recovery is not available here. Please contact your teacher.</p>}
            <a className="inline-block text-sm font-bold text-violet-900 underline" href="/">{mode==='verify'?'Back to CWriteLite':'Back to login'}</a>
        </section>
    </main>;
}
