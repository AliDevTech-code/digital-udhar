import {query,transaction} from './db.js';
import {InputError,field,id,phone} from './validation.js';
export const PRICE=300, DAYS=30;
export function adminEmail(){return String(process.env.DU_ADMIN_EMAIL||'').trim().toLowerCase();}
export function isAdmin(user){return Boolean(user?.email&&adminEmail()&&user.email.toLowerCase()===adminEmail());}
export function mode(){
 const value=process.env.DU_SUBSCRIPTION_MODE;
 if(value==='test')return 'test';
 if(value==='live'&&details())return 'live';
 return 'disabled';
}
function details(){
 try{const number=phone(process.env.DU_JAZZCASH_NUMBER),name=field(process.env.DU_JAZZCASH_NAME,120,'payment recipient');return number?{number,name}:null;}catch{return null;}
}
export function normalizeTid(value){
 const tid=String(typeof value==='string'?value:'').trim().toUpperCase().replace(/[\s-]+/g,'');
 if(!/^[A-Z0-9]{4,80}$/.test(tid))throw new InputError('Paste only the transaction ID (TID) from your payment receipt.');
 return tid;
}
function enabled(){const m=mode();if(m==='disabled')throw new InputError('Subscription is not enabled.');return m;}
function adminOnly(user){if(!isAdmin(user))throw new InputError('Admin access required.');}
const expiry="GREATEST(trial_started_at + interval '30 days',COALESCE(paid_until,trial_started_at))";
async function ensure(userId,m,client={query}){
 await client.query('INSERT INTO du_subscriptions(user_id,mode) VALUES($1,$2) ON CONFLICT(user_id,mode) DO NOTHING',[userId,m]);
}
async function state(userId,m,client={query}){
 await ensure(userId,m,client);
 return (await client.query(`SELECT trial_started_at,trial_started_at + interval '30 days' AS trial_end,paid_until,${expiry} AS active_until,${expiry}>now() AS active,paid_until>now() AS paid_active FROM du_subscriptions WHERE user_id=$1 AND mode=$2`,[userId,m])).rows[0];
}
export async function billingStatus(user){
 const m=mode(),admin=isAdmin(user);
 if(m==='disabled')return {mode:m,admin,writeAllowed:true,amount:PRICE,days:DAYS};
 const s=await state(user.id,m);
 const {rows:payments}=await query('SELECT id,tid,amount_pkr,status,submitted_at,reviewed_at,review_note,approved_until FROM du_subscription_payments WHERE user_id=$1 AND mode=$2 ORDER BY submitted_at DESC,id DESC LIMIT 10',[user.id,m]);
 return {mode:m,admin,amount:PRICE,days:DAYS,writeAllowed:admin||s.active,state:admin?'admin':s.active?(s.paid_active?'paid':'trial'):'expired',
  trialEnd:s.trial_end,activeUntil:s.active_until,paidUntil:s.paid_until,payments,paymentDetails:m==='live'?details():null};
}
export async function assertWriteAllowed(user){
 const m=mode();if(m==='disabled'||isAdmin(user))return;
 const s=await state(user.id,m);if(!s.active)throw new InputError('Subscription expired. Renew to add, edit or delete khata entries. Your existing data is safe.');
}
export async function submitPayment(user,body){
 const m=enabled(),tid=normalizeTid(body.tid);
 if(isAdmin(user))throw new InputError('The admin account does not need a subscription.');
 return transaction(async c=>{
  await ensure(user.id,m,c);
  await c.query('SELECT user_id FROM du_subscriptions WHERE user_id=$1 AND mode=$2 FOR UPDATE',[user.id,m]);
  const pending=await c.query("SELECT id FROM du_subscription_payments WHERE user_id=$1 AND mode=$2 AND status='pending'",[user.id,m]);
  if(pending.rows.length)throw new InputError('A payment is already pending. Wait for admin review.');
  const exists=await c.query('SELECT id FROM du_subscription_payments WHERE mode=$1 AND tid=$2',[m,tid]);
  if(exists.rows.length)throw new InputError('This TID has already been submitted.');
  try{await c.query('INSERT INTO du_subscription_payments(user_id,mode,tid,amount_pkr) VALUES($1,$2,$3,$4)',[user.id,m,tid,PRICE]);}
  catch(err){if(err?.code==='23505')throw new InputError('This TID or a pending request already exists.');throw err;}
  return {ok:true};
 });
}
export async function reviewPayment(admin,body){
 adminOnly(admin);const m=enabled(),paymentId=id(body.id),decision=body.decision;
 if(!['approved','rejected'].includes(decision))throw new InputError('Choose approve or reject.');
 const note=field(body.note,250,'review note',false);
 if(decision==='approved'&&body.verified!==true)throw new InputError(m==='test'?'Confirm that this is a test approval.':'Confirm the JazzCash payment in the receiving account before approval.');
 return transaction(async c=>{
  const initial=(await c.query('SELECT user_id FROM du_subscription_payments WHERE id=$1 AND mode=$2',[paymentId,m])).rows[0];
  if(!initial)throw new InputError('Payment request not found.');
  // Lock subscription first, then the payment; repeated reviews cannot renew twice.
  await c.query('SELECT user_id FROM du_subscriptions WHERE user_id=$1 AND mode=$2 FOR UPDATE',[initial.user_id,m]);
  const payment=(await c.query('SELECT id,user_id,status,amount_pkr FROM du_subscription_payments WHERE id=$1 AND mode=$2 FOR UPDATE',[paymentId,m])).rows[0];
  if(!payment||payment.status!=='pending')throw new InputError('This request has already been reviewed.');
  if(String(payment.user_id)===String(admin.id))throw new InputError('Admin cannot approve their own payment.');
  let until=null;
  if(decision==='approved'){
   if(payment.amount_pkr!==PRICE)throw new InputError('Unexpected payment amount.');
   until=(await c.query(`UPDATE du_subscriptions SET paid_until=GREATEST(now(),${expiry}) + interval '30 days' WHERE user_id=$1 AND mode=$2 RETURNING paid_until`,[payment.user_id,m])).rows[0].paid_until;
  }
  await c.query('UPDATE du_subscription_payments SET status=$1,reviewed_at=now(),reviewed_by=$2,review_note=$3,approved_until=$4 WHERE id=$5 AND mode=$6',[decision,admin.id,note,until,paymentId,m]);
  return {ok:true};
 });
}
export async function adminData(user,params){
 adminOnly(user);const m=enabled();
 const view=params.get('view')==='users'?'users':'payments',status=params.get('status')||'pending',q=field(params.get('q'),120,'search',false);
 const offset=Math.min(1000000,Math.max(0,parseInt(params.get('offset')||'0',10)||0)),limit=50;
 const stats=(await query(`SELECT COUNT(*) AS users,COUNT(*) FILTER(WHERE s.user_id IS NOT NULL AND GREATEST(s.trial_started_at+interval '30 days',COALESCE(s.paid_until,s.trial_started_at))>now()) AS active,COUNT(*) FILTER(WHERE s.user_id IS NOT NULL AND GREATEST(s.trial_started_at+interval '30 days',COALESCE(s.paid_until,s.trial_started_at))<=now()) AS expired,(SELECT COUNT(*) FROM du_subscription_payments WHERE mode=$1 AND status='pending') AS pending FROM du_users u LEFT JOIN du_subscriptions s ON s.user_id=u.id AND s.mode=$1`,[m])).rows[0];
 let rows;
 if(view==='users'){
  ({rows}=await query(`SELECT u.id,u.shop,u.owner,u.email,u.created_at,s.trial_started_at+interval '30 days' AS trial_end,s.paid_until,GREATEST(s.trial_started_at+interval '30 days',COALESCE(s.paid_until,s.trial_started_at)) AS active_until,CASE WHEN u.email=$5 THEN 'admin' WHEN s.user_id IS NULL THEN 'not_started' WHEN s.paid_until>now() THEN 'paid' WHEN s.trial_started_at+interval '30 days'>now() THEN 'trial' ELSE 'expired' END AS state FROM du_users u LEFT JOIN du_subscriptions s ON s.user_id=u.id AND s.mode=$1 WHERE ($2='' OR u.shop ILIKE '%'||$2||'%' OR u.email ILIKE '%'||$2||'%' OR u.owner ILIKE '%'||$2||'%') ORDER BY u.created_at DESC,u.id DESC LIMIT $3 OFFSET $4`,[m,q,limit+1,offset,adminEmail()]));
 }else{
  if(!['pending','approved','rejected','all'].includes(status))throw new InputError('Invalid payment status.');
  ({rows}=await query(`SELECT p.id,p.user_id,p.tid,p.amount_pkr,p.status,p.submitted_at,p.reviewed_at,p.review_note,p.approved_until,u.shop,u.owner,u.email FROM du_subscription_payments p JOIN du_users u ON u.id=p.user_id WHERE p.mode=$1 AND ($2='all' OR p.status=$2) AND ($3='' OR p.tid ILIKE '%'||$3||'%' OR u.shop ILIKE '%'||$3||'%' OR u.email ILIKE '%'||$3||'%') ORDER BY p.submitted_at DESC,p.id DESC LIMIT $4 OFFSET $5`,[m,status,q,limit+1,offset]));
 }
 return {mode:m,stats,view,rows:rows.slice(0,limit),more:rows.length>limit,offset,limit};
}
