import pg from 'pg';
import {schema} from './schema.js';
const {Pool}=pg;
let pool, init;
export function getPool() {
 if(!pool){
  const connectionString=process.env.DATABASE_URL||process.env.POSTGRES_URL;
  if(!connectionString)throw new Error('DATABASE_NOT_CONFIGURED');
  const url=new URL(connectionString);
  if(!['postgres:','postgresql:'].includes(url.protocol))throw new Error('INVALID_DATABASE_URL');
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname))url.searchParams.set('sslmode','verify-full');
  const max=Math.min(5,Math.max(1,parseInt(process.env.DB_POOL_MAX||'3',10)||3));
  pool=new Pool({connectionString:url.toString(),max,idleTimeoutMillis:10000,connectionTimeoutMillis:10000});
  pool.on('error',err=>console.error('Database pool connection error:',err?.code||err?.name||'unknown'));
 }
 return pool;
}
export async function ready(){
 if(!init) init=(async()=>{
   const client=await getPool().connect();
   try {await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(58317409)');await client.query(schema);await client.query('COMMIT');}
   catch(err){await client.query('ROLLBACK').catch(()=>{});throw err;}finally{client.release();}
 })().catch(err=>{init=undefined;throw err;});
 return init;
}
export async function query(sql, params=[]){await ready();return getPool().query(sql,params);}
export async function transaction(fn){await ready();const c=await getPool().connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(err){await c.query('ROLLBACK').catch(()=>{});throw err;}finally{c.release();}}
