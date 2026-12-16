export class InputError extends Error {}
export function field(value, max, label, required=true) {
  const x = typeof value === 'string' ? value.trim() : '';
  if ((required && !x) || x.length > max) throw new InputError('Please enter a valid '+label+'.');
  return x;
}
export function email(value) {
  const text=field(value,190,'email').toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) throw new InputError('Enter a valid email address.');
  return text;
}
export function password(value) {
  if(typeof value !== 'string'||value.length<8||value.length>128) throw new InputError('Password must contain 8–128 characters.');
  return value;
}
export function phone(value) {
  let x=field(value,30,'phone number',false);
  if(x && !/^[+\d\s()-]{7,30}$/.test(x))throw new InputError('Enter a valid phone number.');
  if(x && !/^[1-9]\d{7,14}$/.test(whatsappNumber(x)))throw new InputError('Enter a valid phone number.');
  return x;
}
export function whatsappNumber(value) {
  let s=String(value||'').replace(/\D/g,''); if(s.startsWith('00'))s=s.slice(2);
  if(s.length===11&&s.startsWith('0'))s='92'+s.slice(1);return s;
}
export function id(value) {const s=String(value??'');if(!/^[1-9]\d{0,14}$/.test(s))throw new InputError('Invalid record.');return s;}
export function minorUnits(value, scale=2, whole=8){
  const s=typeof value==='number'?String(value):String(value??'').trim();
  if(!new RegExp('^\\d{1,'+whole+'}(?:\\.\\d{1,'+scale+'})?$').test(s))throw new InputError('Please enter a valid amount or quantity.');
  const [wholePart, fraction='']=s.split('.');const n=BigInt(wholePart)*10n**BigInt(scale)+BigInt(fraction.padEnd(scale,'0')||'0');
  if(n<=0n)throw new InputError('Amount and quantity must be greater than zero.');return n;
}
export function decimalMoney(value){
  const n=BigInt(value||0), a=n<0n?-n:n;
  return (n<0n?'-':'')+(a/100n).toString()+'.'+(a%100n).toString().padStart(2,'0');
}
export function money(value){
  const n=BigInt(value||0), a=n<0n?-n:n;
  return 'Rs '+(n<0n?'-':'')+(a/100n).toLocaleString('en-PK')+'.'+(a%100n).toString().padStart(2,'0');
}
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function validDate(value){const s=field(value,10,'date');const d=new Date(s+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==s||s<'1900-01-01'||s>today())throw new InputError('Choose a valid date, today or earlier.');return s;}
export function entryInput(body){
 const customerId=id(body.customerId);const kind=body.kind;
 if(!['credit','payment'].includes(kind))throw new InputError('Choose Udhar or Wasooli.');
 const date=validDate(body.date),note=field(body.note,500,'note',false);
 const key=field(body.requestKey,64,'request key');
 if(!/^[a-f0-9-]{32,64}$/i.test(key))throw new InputError('Refresh and try again.');
 let total=0n,items=[];
 if(kind==='payment')total=minorUnits(body.payment);
 else {
  if(!Array.isArray(body.items)||body.items.length<1||body.items.length>30)throw new InputError('Add 1–30 products.');
  items=body.items.map(x=>{const name=field(x?.name,150,'item name'),qty=minorUnits(x.qty,3,5),price=minorUnits(x.price,2,7);const line=(qty*price+500n)/1000n;if(line<=0n)throw new InputError('Item total is too small.');total+=line;return {name,qty:qty.toString(),price:price.toString(),total:line.toString()};});
 }
 if(total>9999999999n)throw new InputError('Transaction amount exceeds the supported limit.');
 return {customerId,kind,date,note,key,total:total.toString(),items};
}
export function csvCell(value) {let s=String(value??''); if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
