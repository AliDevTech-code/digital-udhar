'use client';
import {useCallback,useEffect,useState} from 'react';
import {AlertCircle,ArrowLeft,CheckCircle2,Eye,EyeOff,LogOut,ShieldCheck,Wallet,X} from 'lucide-react';
import {AdminPanel} from '../billing-panel.jsx';
async function request(path='',payload){
 const res=await fetch('/api/ledger'+path,{method:payload?'POST':'GET',headers:payload?{'Content-Type':'application/json'}:undefined,body:payload?JSON.stringify(payload):undefined,cache:'no-store',credentials:'same-origin'});
 const data=await res.json().catch(()=>({error:'Unexpected server response.'}));
 if(!res.ok||data.error)throw new Error(data.error||'Please try again.');return data;
}
export default function AdminPortal(){
 const [session,setSession]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reveal,setReveal]=useState(false),[message,setMessage]=useState(null);
 const toast=useCallback((text,kind='error')=>setMessage({text,kind}),[]);
 const check=useCallback(async()=>{try{const status=await request('?admin_session=1');setSession(status);setError('');}catch(e){setSession({admin:false});setError(e.message);}},[]);
 useEffect(()=>{check();},[check]);
 useEffect(()=>{if(!message)return;const timeout=setTimeout(()=>setMessage(null),6000);return()=>clearTimeout(timeout);},[message]);
 async function login(e){e.preventDefault();setBusy(true);setError('');try{await request('',{action:'admin_login',...Object.fromEntries(new FormData(e.currentTarget))});await check();}catch(e){setError(e.message);}finally{setBusy(false);}}
 async function signOut(){setBusy(true);try{await request('',{action:'logout'});setSession({admin:false});setMessage(null);setError('');}catch(e){toast(e.message);}finally{setBusy(false);}}
 return <main className="admin-portal"><header className="admin-portal-header"><div className="brand"><div className="brand-logo"><Wallet size={24}/></div><div>Digital Udhar<span>ADMIN PORTAL</span></div></div>{session?.admin&&<button className="btn secondary" disabled={busy} onClick={signOut}><LogOut size={17}/> Sign out</button>}</header>
 {!session?<div className="billing-empty"><div className="spinner"/><p>Checking access…</p></div>:!session.admin?<section className="auth-card admin-login-card"><div className="auth-icon"><ShieldCheck size={27}/></div><h1>Admin sign in</h1><p>Use your registered administrator email and password.</p><form onSubmit={login}><label className="field"><span>Email address</span><input name="email" type="email" autoComplete="email" placeholder="Admin email" required/></label><label className="field"><span>Password</span><div className="input-wrap"><input name="password" type={reveal?'text':'password'} autoComplete="current-password" minLength={8} maxLength={128} required placeholder="Your password"/><button type="button" aria-label={reveal?'Hide password':'Show password'} onClick={()=>setReveal(!reveal)}>{reveal?<EyeOff size={19}/>:<Eye size={19}/>}</button></div></label>{error&&<div className="inline-error" role="alert"><AlertCircle size={17}/>{error}</div>}<button className="btn primary wide" disabled={busy}>{busy?'Signing in…':'Admin sign in'} <ShieldCheck size={17}/></button></form><a className="text-button back" href="/"><ArrowLeft size={16}/> Back to Digital Udhar</a></section>:session.enabled?<AdminPanel request={request} toast={toast}/>:<section className="panel"><h1>Admin panel</h1><p>Subscriptions are currently disabled.</p></section>}
 {message&&<div role="status" className={'toast '+message.kind}>{message.kind==='success'?<CheckCircle2 size={19}/>:<AlertCircle size={19}/>}<span>{message.text}</span><button aria-label="Dismiss notification" onClick={()=>setMessage(null)}><X size={15}/></button></div>}</main>;
}
