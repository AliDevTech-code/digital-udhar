import {test} from 'node:test';
import assert from 'node:assert/strict';
import {entryInput,minorUnits,validDate,today,phone,whatsappNumber,csvCell,InputError} from '../lib/validation.js';
import {statementMessage,waLink} from '../lib/receipt.js';
import {normalizeTid} from '../lib/billing.js';
import {hashPassword,verifyPassword} from '../lib/auth.js';
const seed={customerId:'1',date:today(),note:'',requestKey:'a'.repeat(32)};
test('exact integer amounts and rounded item subtotal',()=>{assert.equal(minorUnits('125.25'),12525n);assert.equal(entryInput({...seed,kind:'credit',items:[{name:'Rice',qty:'1.235',price:'12.50'}]}).total,'1544');assert.equal(entryInput({...seed,kind:'payment',payment:'12.50'}).total,'1250');});
test('reject invalid amounts, future days and empty item',()=>{for(const n of ['-2','0','1e9','2.001','abcd'])assert.throws(()=>minorUnits(n),InputError);assert.throws(()=>validDate('2040-01-01'),InputError);assert.throws(()=>validDate('2025-02-31'),InputError);assert.throws(()=>entryInput({...seed,kind:'credit',items:[]}),InputError);});
test('Pakistan WhatsApp, CSV and receipt output',()=>{assert.equal(whatsappNumber('0300 1234567'),'923001234567');assert.throws(()=>phone('???'),InputError);assert.equal(csvCell('=2+2'),'"\'=2+2"');assert.match(waLink('03001234567','Credit'),/^https:\/\/wa\.me\/923001234567\?text=/);assert.match(statementMessage({id:1,name:'Ali',credit:'30100',payment:'10000',balance:'20100',entry_count:'3'},'Test shop'),/Remaining balance \/ Baqaya: Rs 201\.00/);});
test('password salted and verified; wrong passwords rejected',async()=>{const a=await hashPassword('example-password');const b=await hashPassword('example-password');assert.notEqual(a,b);assert.equal(await verifyPassword('example-password',a),true);assert.equal(await verifyPassword('incorrect',a),false);});

test('TID normalization prevents formatting variations and rejects pasted SMS text',()=>{assert.equal(normalizeTid(' test-12 3456 '),'TEST123456');assert.equal(normalizeTid('TEST123456'),'TEST123456');assert.throws(()=>normalizeTid('Payment Rs 300, TID: 123456'),InputError);assert.throws(()=>normalizeTid('12'),InputError);});
