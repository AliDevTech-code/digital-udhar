import {money,whatsappNumber,today} from './validation.js';

// One receipt for the customer's complete active khata, not a single purchase.
export function statementMessage(c,shop){
 return [shop+' — Customer Khata','Customer: '+c.name,'As of: '+today(),'Total Udhar: '+money(c.credit),'Total Wasooli: '+money(c.payment),'Remaining balance / Baqaya: '+money(c.balance),'Transactions: '+(c.entry_count||'0'),...(c.offlineSnapshot?['Offline copy · Last synced '+c.offlineSnapshot.slice(0,10)]:[]),...(c.offlinePending?['Local balance — pending sync']:[]),'Shukriya!'].join('\n');
}
export function waLink(phone,message){const number=whatsappNumber(phone);return 'https://wa.me/'+(/^[1-9]\d{7,14}$/.test(number)?number:'')+'?text='+encodeURIComponent(message);}
export async function downloadStatement(c,shop,PDF){
 const jsPDF=PDF||(await import('jspdf')).jsPDF;
 // Browser font rendering preserves Urdu and mixed-language names.
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),width=840;
 canvas.width=width;canvas.height=3600;ctx.fillStyle='#fff';ctx.fillRect(0,0,width,canvas.height);
 let y=44;
 const line=(value,size=28,bold=false,color='#122d27')=>{
  ctx.font=(bold?'700 ':'400 ')+size+'px Arial, sans-serif';ctx.fillStyle=color;
  let current='';
  for(const word of String(value??'').split(/\s+/)){const next=current?current+' '+word:word;if(ctx.measureText(next).width>width-96&&current){ctx.fillText(current,48,y+size);y+=size+13;current=word;}else current=next;}
  if(current){while(ctx.measureText(current).width>width-96){let segment=current;while(segment.length>1&&ctx.measureText(segment).width>width-96)segment=segment.slice(0,-1);ctx.fillText(segment,48,y+size);y+=size+13;current=current.slice(segment.length);}ctx.fillText(current,48,y+size);y+=size+13;}
 };
 const divider=()=>{y+=16;ctx.strokeStyle='#d5ded9';ctx.beginPath();ctx.moveTo(48,y);ctx.lineTo(width-48,y);ctx.stroke();y+=22;};
 line(shop,36,true,'#0b493c');line('DIGITAL UDHAR · CUSTOMER KHATA',23,true,'#536e66');divider();
 line('Balance receipt',36,true);if(c.offlineSnapshot)line('Offline copy · Last synced '+c.offlineSnapshot.slice(0,10),23,false,'#536e66');if(c.offlinePending)line('Local balance — pending sync',24,true,'#9a5b16');line('Date: '+today(),25);line('Customer: '+c.name,29,true);if(c.phone)line('Phone: '+c.phone,24);divider();
 line('Total Udhar: '+money(c.credit),29,true);line('Total Wasooli: '+money(c.payment),29,true);line('Transactions: '+(c.entry_count||'0'),25);
 if(c.last_activity)line('Latest transaction date: '+c.last_activity,23);
 divider();line('REMAINING / BAQAYA',25,true,'#536e66');line(money(c.balance),42,true,'#0b493c');divider();line('Thank you! · Digital Udhar',22,false,'#536e66');
 const trimmed=document.createElement('canvas');trimmed.width=width;trimmed.height=y+44;trimmed.getContext('2d').drawImage(canvas,0,0);
 const height=80*trimmed.height/width,doc=new jsPDF({orientation:height>=80?'portrait':'landscape',unit:'mm',format:[80,height],compress:true});
 doc.addImage(trimmed.toDataURL('image/jpeg',0.94),'JPEG',0,0,80,height);
 doc.save('Digital-Udhar-Khata-'+c.id+'-'+today()+'.pdf');
}
