import {query} from './db.js';

export async function aggregateStats(){
 // All figures are aggregate, server-synced, current nondeleted ledger rows.
 // No shop, customer, email, phone, transaction notes or raw records leave this API.
 const sql=`WITH active_entries AS (
  SELECT e.user_id,e.kind,e.total
  FROM du_entries e JOIN du_customers c ON c.id=e.customer_id AND c.user_id=e.user_id
  WHERE e.deleted_at IS NULL AND c.deleted_at IS NULL
 )
 SELECT (SELECT COUNT(*) FROM du_users)::text AS registered,
  COUNT(DISTINCT user_id)::text AS active_shops,
  (COUNT(DISTINCT user_id) FILTER (WHERE kind='credit'))::text AS udhar_shops,
  (COUNT(DISTINCT user_id) FILTER (WHERE kind='payment'))::text AS wasooli_shops,
  COUNT(*)::text AS total_entries,
  (COUNT(*) FILTER (WHERE kind='credit'))::text AS udhar_entries,
  (COUNT(*) FILTER (WHERE kind='payment'))::text AS wasooli_entries,
  COALESCE(SUM(total) FILTER (WHERE kind='credit'),0)::text AS total_udhar,
  COALESCE(SUM(total) FILTER (WHERE kind='payment'),0)::text AS total_wasooli,
  COALESCE(SUM(CASE WHEN kind='credit' THEN total ELSE -total END),0)::text AS total_baqaya
 FROM active_entries`;
 const {rows}=await query(sql);
 return {...rows[0],as_of:new Date().toISOString()};
}
