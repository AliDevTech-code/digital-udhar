import {randomBytes,createHash,scrypt as rawScrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {query} from './db.js';
import {InputError} from './validation.js';
const scrypt=promisify(rawScrypt);
const hash=(v)=>createHash('sha256').update(v).digest('hex');
export const cookieName='du_session';
// This optional server-only secret is used solely to create a missing reserved admin.
export function adminSetupConfigured(){const value=process.env.DU_ADMIN_SETUP_CODE;return typeof value==='string'&&value.length>=24&&value.length<=128;}
export function verifyAdminSetupCode(code){
 if(!adminSetupConfigured()||typeof code!=='string'||code.length>128)return false;
 return timingSafeEqual(Buffer.from(hash(code),'hex'),Buffer.from(hash(process.env.DU_ADMIN_SETUP_CODE),'hex'));
}

const options={N:16384,r:8,p:1,maxmem:64*1024*1024};
export async function hashPassword(password){const salt=randomBytes(16);const key=await scrypt(password,salt,64,options);return salt.toString('hex')+':'+key.toString('hex');}
export async function verifyPassword(password,encoded){try{if(typeof password!=='string'||password.length>128)return false;const [salt,expected]=String(encoded).split(':');if(!/^[0-9a-f]{32}$/i.test(salt)||!/^[0-9a-f]{128}$/i.test(expected))return false;const key=await scrypt(password,Buffer.from(salt,'hex'),64,options);return timingSafeEqual(key,Buffer.from(expected,'hex'));}catch{return false;}}
export const dummyHash='8c9d5bd79a6f2e973e2701fa1a2f9900'+':'+'00'.repeat(64);
export async function currentUser(req){
 const token=req.cookies.get(cookieName)?.value;
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null;
 const {rows}=await query('SELECT u.id,u.shop,u.owner,u.email,u.phone FROM du_sessions s JOIN du_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()',[hash(token)]);return rows[0]||null;
}
export async function session(response,userId,req){
 const old=req.cookies.get(cookieName)?.value;
 if(old)await query('DELETE FROM du_sessions WHERE token_hash=$1',[hash(old)]);
 const token=randomBytes(32).toString('hex');
 await query("INSERT INTO du_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hash(token),userId]);
 response.cookies.set(cookieName,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:604800});
 return response;
}
export async function logout(response,req){const token=req.cookies.get(cookieName)?.value;if(token)await query('DELETE FROM du_sessions WHERE token_hash=$1',[hash(token)]);response.cookies.set(cookieName,'',{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:0});return response;}
export async function throttle(req, key, max=8){
 const ip=(req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim();
 const result=await query(`INSERT INTO du_rate_limits(attempt_key,attempts,expires_at) VALUES($1,1,now()+interval '15 minutes')
 ON CONFLICT(attempt_key) DO UPDATE SET attempts=CASE WHEN du_rate_limits.expires_at<=now() THEN 1 ELSE du_rate_limits.attempts+1 END, expires_at=CASE WHEN du_rate_limits.expires_at<=now() THEN EXCLUDED.expires_at ELSE du_rate_limits.expires_at END RETURNING attempts`,[hash(key+'|'+ip)]);
 if(result.rows[0].attempts>max)throw new InputError('Too many requests. Try again after 15 minutes.');
 if(Math.random()<0.03){await query('DELETE FROM du_rate_limits WHERE expires_at<now()');await query('DELETE FROM du_sessions WHERE expires_at<now()');}
}
