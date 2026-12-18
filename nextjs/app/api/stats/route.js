import {NextResponse} from 'next/server';
import {authorizeLink,authorizeSession,configuredKey,issueSession,STATS_COOKIE,SESSION_SECONDS} from '../../../lib/stats-access.js';
import {aggregateStats} from '../../../lib/stats-data.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'};
const reply=(body,status=200)=>NextResponse.json(body,{status,headers});
const cookieOptions={httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/api/stats',maxAge:SESSION_SECONDS};
function sameOrigin(req){
 try{
  const origin=new URL(req.headers.get('origin'));
  const loopback=['localhost','127.0.0.1','[::1]'].includes(origin.hostname);
  return origin.host===req.headers.get('host')&&(origin.protocol==='https:'||(origin.protocol==='http:'&&loopback))&&(!req.headers.get('sec-fetch-site')||req.headers.get('sec-fetch-site')==='same-origin');
 }catch{return false;}
}
export async function GET(req){
 // Reject unauthenticated requests before doing any database work.
 if(!authorizeSession(req.cookies.get(STATS_COOKIE)?.value))return reply({error:'Private stats access required.'},401);
 try{return reply(await aggregateStats());}catch(err){console.error('Aggregate stats query failed:',err?.code||err?.name||'unknown');return reply({error:'Stats are temporarily unavailable. Try again.'},503);}
}
export async function POST(req){
 if(!sameOrigin(req)||!req.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid request.'},403);
 if(Number(req.headers.get('content-length')||0)>512)return reply({error:'Invalid request.'},413);
 const text=await req.text();if(text.length>512)return reply({error:'Invalid request.'},413);
 let body;try{body=JSON.parse(text);}catch{return reply({error:'Invalid request.'},400);}
 const key=configuredKey();
 if(!key||!authorizeLink(body?.key,key))return reply({error:'Private link is invalid or expired.'},401);
 const res=reply({ok:true});res.cookies.set(STATS_COOKIE,issueSession(key),cookieOptions);return res;
}
export async function DELETE(req){
 if(!sameOrigin(req))return reply({error:'Invalid request.'},403);
 const res=reply({ok:true});res.cookies.set(STATS_COOKIE,'',{...cookieOptions,maxAge:0});return res;
}
