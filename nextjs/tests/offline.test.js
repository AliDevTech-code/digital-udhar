import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canWrite,project,makeCustomer,makeEntry,afterAck,localCsv} from '../lib/offline-model.js';
import {today} from '../lib/validation.js';
const a='ab231234-1def-4bcd-9abc-012345678901',b='ab231234-1def-4bcd-9abc-012345678902',c='ab231234-1def-4bcd-9abc-012345678903';
const snapshot={user:{id:'1'},billing:{mode:'test',writeAllowed:true,activeUntil:'2100-01-01'},customers:[],entries:[],syncedAt:'2026-12-17T00:00:00Z'};
const customer=makeCustomer({name:'Ali',phone:'',address:''},a);
const credit=makeEntry({customerId:'local:'+a,kind:'credit',date:today(),items:[{name:'Rice',qty:'2',price:'125'}],note:''},b);
const payment=makeEntry({customerId:'local:'+a,kind:'payment',date:today(),payment:'50',note:''},c);
test('offline projections preserve exact amounts, customer history and pending state',()=>{const v=project(snapshot,[customer,credit,payment]);assert.equal(v.totals.balance,20000n);assert.equal(v.totals.credit,25000n);assert.equal(v.totals.payment,5000n);assert.equal(v.customers[0].entry_count,'2');assert.equal(v.entries.length,2);assert(v.entries.every(x=>x.offlinePending));assert.match(localCsv(v),/Pending sync/);assert.throws(()=>project(snapshot,[customer,payment]),/exceeds/);assert.equal(snapshot.customers.length,0);});
test('offline acknowledgement maps customer ID and retains unacknowledged transaction',()=>{const latest={...snapshot,customers:[{id:'99',name:'Ali',credit:'0',payment:'0',balance:'0',entry_count:'0',phone:'',address:''}]};const v=afterAck({snapshot,operations:[customer,credit]},[{opId:a,kind:'customer',id:'99'}],latest);assert.equal(v.operations.length,1);assert.equal(v.operations[0].payload.customerId,'99');assert.equal(project(v.snapshot,v.operations).totals.balance,25000n);assert.throws(()=>afterAck({snapshot,operations:[customer]},[{opId:a,kind:'customer',id:'99'}],{...latest,user:{id:'2'}}),/Invalid sync/);});

test('integrated dashboard shows complete totals and filters only cached entries',async()=>{
 const {dashboardProjection}=await import('../lib/offline-model.js');
 const v={snapshot:{...snapshot,historyComplete:false},operations:[customer,credit,payment]};
 const data=dashboardProjection(v,{customer:'local:'+a,kind:'payment',q:'ali'});
 assert.equal(data.totals.credit,'25000');assert.equal(data.totals.payment,'5000');assert.equal(data.totals.count,'2');
 assert.equal(data.entries.length,1);assert.equal(data.entries[0].kind,'payment');assert.equal(data.historyComplete,false);assert.equal(data.local,true);assert.equal(data.customers[0].offlineSnapshot,snapshot.syncedAt);
 assert.equal(dashboardProjection(v,{q:'not found'}).entries.length,0);
});

test('sync acknowledgement preserves entries recorded during an in-flight upload',()=>{
 const latest={...snapshot,customers:[{id:'99',name:'Ali',credit:'0',payment:'0',balance:'0',entry_count:'0',phone:'',address:''}]};
 const local={snapshot,operations:[customer,credit,payment],deviceId:'test-device'};
 const v=afterAck(local,[{opId:a,kind:'customer',id:'99'}],latest);
 assert.equal(v.deviceId,'test-device');assert.equal(v.aliases['local:'+a],'99');
 assert.deepEqual(v.operations.map(o=>o.payload.customerId),['99','99']);assert.equal(project(v.snapshot,v.operations).totals.balance,20000n);
});

test('previously expired offline accounts are free without discarding their journal',async()=>{const expired={...snapshot,billing:{mode:'test',writeAllowed:false,activeUntil:'2000-01-01'}};assert.equal(canWrite(expired),true);assert.equal(canWrite(null),false);const {dashboardProjection}=await import('../lib/offline-model.js');const view=dashboardProjection({snapshot:expired,operations:[customer,credit,payment]});assert.equal(view.billing.mode,'disabled');assert.equal(view.billing.writeAllowed,true);assert.equal(view.totals.credit,'25000');assert.equal(view.totals.payment,'5000');});
