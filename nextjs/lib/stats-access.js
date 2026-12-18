import {createHmac,timingSafeEqual} from 'node:crypto';

// A private 256-bit link, stored only in server-side environment settings.
// The browser exchanges it for a short-lived HttpOnly signed session.
const validKey=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export const STATS_COOKIE='du_stats_session';
export const SESSION_SECONDS=60*60*24*7;
export function configuredKey(){const k=process.env.DU_STATS_LINK_KEY;return validKey(k)?k:null;}
export function authorizeLink(candidate,key=configuredKey()){return validKey(candidate)&&validKey(key)&&equal(candidate,key);}
const signature=(expires,key)=>createHmac('sha256',Buffer.from(key,'hex')).update('digital-udhar-stats:v1:'+expires).digest('hex');
export function issueSession(key=configuredKey(),now=Date.now()){
 if(!validKey(key))throw Error('Private stats not configured.');
 const expires=Math.floor(now/1000)+SESSION_SECONDS;
 return expires+'.'+signature(expires,key);
}
export function authorizeSession(value,key=configuredKey(),now=Date.now()){
 if(!validKey(key)||typeof value!=='string'||value.length>90)return false;
 const parts=value.split('.');if(parts.length!==2||!/^\d{10,12}$/.test(parts[0])||!validKey(parts[1]))return false;
 const expires=Number(parts[0]),seconds=Math.floor(now/1000);
 return Number.isSafeInteger(expires)&&expires>seconds&&expires<=seconds+SESSION_SECONDS&&equal(parts[1],signature(expires,key));
}
