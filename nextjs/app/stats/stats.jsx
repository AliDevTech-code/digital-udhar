'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Wallet,Users,Store,ReceiptText,ArrowUpRight,ArrowDownLeft,RefreshCw,LockKeyhole,ShieldCheck,LogOut,AlertCircle} from 'lucide-react';
import {money} from '../../lib/validation.js';
import styles from './stats.module.css';

const number=v=>BigInt(v||0).toLocaleString('en-PK');
const dateTime=v=>new Intl.DateTimeFormat('en-PK',{timeZone:'Asia/Karachi',dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
function Metric({label,value,sub,icon:Icon,color='green'}){
 return <article className={styles.metric}><div className={styles.metricTop}><span>{label}</span><span className={styles[color]}><Icon size={21}/></span></div><strong>{value}</strong>{sub&&<small>{sub}</small>}</article>;
}
async function api(method='GET',body){
 const res=await fetch('/api/stats',{method,credentials:'same-origin',cache:'no-store',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
 const out=await res.json().catch(()=>({error:'Unable to load stats.'}));
 if(!res.ok)throw Object.assign(Error(out.error||'Unable to load stats.'),{status:res.status});return out;
}
export default function Stats(){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[locked,setLocked]=useState(false),[error,setError]=useState('');
 const initialized=useRef(false),sequence=useRef(0);
 const refresh=useCallback(async(key=null)=>{
  const run=++sequence.current;setLoading(true);setError('');
  try{
   if(key)await api('POST',{key});
   const latest=await api();if(run!==sequence.current)return;setData(latest);setLocked(false);
  }catch(e){
   if(run!==sequence.current)return;
   if(e.status===401){setData(null);setLocked(true);}
   if(e.status!==401||key)setError(e.message||'Unable to connect. Try again.');
  }finally{if(run===sequence.current)setLoading(false);}
 },[]);
 useEffect(()=>{
  const open=()=>{
   const key=location.hash.slice(1);
   if(key)history.replaceState(history.state,'',location.pathname);
   refresh(key||null);
  };
  if(!initialized.current){initialized.current=true;open();}
  // Opening the private link in an already open stats tab must also work.
  const hashChanged=()=>{if(location.hash)open();};
  window.addEventListener('hashchange',hashChanged);
  return()=>window.removeEventListener('hashchange',hashChanged);
 },[refresh]);
 const close=async()=>{if(loading)return;const run=++sequence.current;setLoading(true);setError('');try{await api('DELETE');if(run===sequence.current){setData(null);setLocked(true);}}catch(e){if(run===sequence.current)setError('Unable to close access. Try again.');}finally{if(run===sequence.current)setLoading(false);}};
 return <main className={styles.page}>
  <header className={styles.header}><div className={styles.brand}><span className={styles.logo}><Wallet size={25}/></span><div><strong>Digital Udhar</strong><small>APP STATISTICS</small></div></div><div className={styles.private}><LockKeyhole size={14}/> Private</div></header>
  <section className={styles.heading}><div><h1>App overview</h1><p>Registrations aur poori app ka aggregate khata.</p></div>{data&&<button className={styles.button} onClick={()=>refresh()} disabled={loading}><RefreshCw size={17} className={loading?styles.spin:''}/> Refresh</button>}</section>
  {error&&<div className={styles.error} role="alert"><AlertCircle size={18}/><span>{error}</span></div>}
  {!data?(<section className={styles.locked}>
    {loading?<><div className={styles.spinner}/><h2>Opening private stats…</h2></>:locked?<><span className={styles.lockIcon}><ShieldCheck size={29}/></span><h2>Private access required</h2><p>Apna private stats link kholein. Alag email ya password ki zaroorat nahi.</p></>:<><h2>Unable to load stats</h2><p>Internet connection check karke dobara try karein.</p><button className={styles.button} onClick={()=>refresh()}><RefreshCw size={16}/> Retry</button></>}
  </section>):<>
   <section className={styles.balance}><div><p><Wallet size={19}/> TOTAL BAQAYA</p><h2>{money(data.total_baqaya)}</h2><small>All shops · outstanding balance</small></div><div className={styles.balanceArt}><Wallet size={54} strokeWidth={1.4}/></div></section>
   <div className={styles.grid}>
    <Metric label="Registered shops" value={number(data.registered)} sub="Total accounts created" icon={Users}/>
    <Metric label="Active ledger shops" value={number(data.active_shops)} sub="At least one saved transaction" icon={Store} color="blue"/>
    <Metric label="Shops recording Udhar" value={number(data.udhar_shops)} sub="Unique shops with Udhar" icon={ArrowUpRight} color="orange"/>
    <Metric label="Shops recording Wasooli" value={number(data.wasooli_shops)} sub="Unique shops with Wasooli" icon={ArrowDownLeft}/>
    <Metric label="Total Udhar" value={money(data.total_udhar)} sub={number(data.udhar_entries)+' Udhar entries'} icon={ArrowUpRight} color="orange"/>
    <Metric label="Total Wasooli" value={money(data.total_wasooli)} sub={number(data.wasooli_entries)+' Wasooli entries'} icon={ArrowDownLeft}/>
    <Metric label="Total transactions" value={number(data.total_entries)} sub="Udhar + Wasooli" icon={ReceiptText} color="blue"/>
   </div>
   <footer className={styles.footer}><div><strong>Updated: {dateTime(data.as_of)}</strong><p>Server-synced data only. Deleted entries excluded. Pending offline entries appear after sync. No individual customer or shop records displayed.</p></div><button className={styles.button} onClick={close} disabled={loading}><LogOut size={16}/> Close access</button></footer>
  </>}
 </main>;
}
