'use client';
import {useEffect,useState} from 'react';
import OfflinePortal from './portal';
import {readVault} from '../../lib/offline-vault.js';
export default function Recovery(){
 const [show,setShow]=useState(false);
 useEffect(()=>{readVault().then(v=>{if(v||new URLSearchParams(location.search).get('recover')==='1')setShow(true);else location.replace('/');}).catch(()=>location.replace('/'));},[]);
 return show?<OfflinePortal legacyOnly/>:<div className="splash"><div className="spinner"/><p>Opening your khata…</p></div>;
}
