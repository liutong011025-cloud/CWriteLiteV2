'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ChangePassword(){
    const id=useId();
    const [open,setOpen]=useState(false), [busy,setBusy]=useState(false);
    const [current,setCurrent]=useState(''), [password,setPassword]=useState(''), [confirm,setConfirm]=useState('');
    const [message,setMessage]=useState(''), [error,setError]=useState('');
    return <section className="space-y-3 border-t border-amber-200 pt-5">
        <h2 className="text-lg font-bold text-amber-950">Account security</h2>
        {!open&&<Button type="button" variant="outline" onClick={()=>{setOpen(true);setMessage('');}}>Change password</Button>}
        {open&&<form className="space-y-3" onSubmit={async event=>{
            event.preventDefault();setError('');
            if(password!==confirm){setError('The new passwords do not match.');return;}
            setBusy(true);
            try{
                const response=await fetch('/api/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword:current,newPassword:password})});
                const result=await response.json();
                if(!response.ok)throw new Error(result.error||'Could not change your password.');
                setCurrent('');setPassword('');setConfirm('');setOpen(false);setMessage('Your password was changed. Other devices have been signed out.');
            }catch(reason){setError(reason instanceof Error?reason.message:'Try again later.');}
            finally{setBusy(false);}
        }}>
            <label htmlFor={id+'current'} className="block font-bold">Current password</label>
            <Input id={id+'current'} type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={e=>setCurrent(e.target.value)}/>
            <label htmlFor={id+'new'} className="block font-bold">New password</label>
            <Input id={id+'new'} type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)}/>
            <label htmlFor={id+'confirm'} className="block font-bold">Confirm new password</label>
            <Input id={id+'confirm'} type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={confirm} onChange={e=>setConfirm(e.target.value)}/>
            <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy}>{busy?'Saving…':'Save new password'}</Button>
                <Button type="button" variant="outline" disabled={busy} onClick={()=>{setOpen(false);setCurrent('');setPassword('');setConfirm('');setError('');}}>Cancel</Button>
            </div>
        </form>}
        {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
        {message&&<p role="status" className="text-sm">{message}</p>}
    </section>;
}
