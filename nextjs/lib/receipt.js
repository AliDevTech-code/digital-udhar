import {money,whatsappNumber} from './validation.js';
export function receiptMessage(r,shop) {
  const title=r.kind==='credit'?'Udhar':'Wasooli';
  return [shop+' — '+title+' Receipt','Receipt #'+r.id,'Date: '+r.entry_date,'Customer: '+r.customer_name,...(r.items||[]).map(i=>i.name+' × '+Number(i.qty)/1000+' — '+money(i.total)),'Total: '+money(r.total),'Remaining udhar: '+money(r.balance_after),...(r.note?['Note: '+r.note]:[]),'Shukriya!'].join('\n');
}
export function waLink(phone,message){const number=whatsappNumber(phone);return 'https://wa.me/'+(/^[1-9]\d{7,14}$/.test(number)?number:'')+'?text='+encodeURIComponent(message);}
export async function downloadReceipt(r,shop){
 const {jsPDF}=await import('jspdf');
 // Render text with browser fonts so Urdu and mixed-language names are retained.
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d'),width=840;
 canvas.width=width;canvas.height=12000;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,width,canvas.height);
 let y=48;
 const line=(value,size=29,bold=false,color='#122d27')=>{
  ctx.font=(bold?'700 ':'400 ')+size+'px Arial, sans-serif';ctx.fillStyle=color;
  let str=String(value??'');let current='';
  for(const word of str.split(/\s+/)){const next=current?current+' '+word:word;if(ctx.measureText(next).width>width-96&&current){ctx.fillText(current,48,y+size);y+=size+13;current=word;}else current=next;}
  if(current){while(ctx.measureText(current).width>width-96){let fragment=current;while(fragment.length>1&&ctx.measureText(fragment).width>width-96)fragment=fragment.slice(0,-1);ctx.fillText(fragment,48,y+size);y+=size+13;current=current.slice(fragment.length);}ctx.fillText(current,48,y+size);y+=size+13;}
 };
 line(shop,36,true,'#0b493c');line('DIGITAL UDHAR   •   RECEIPT #'+r.id,23,true,'#536e66');
 y+=16;line(r.kind==='credit'?'UDHAR / CREDIT':'WASOOLI / PAYMENT',34,true);line(r.entry_date,25);line('Customer: '+r.customer_name,29);if(r.customer_phone)line(r.customer_phone,25);
 y+=15;ctx.strokeStyle='#d5ded9';ctx.beginPath();ctx.moveTo(48,y);ctx.lineTo(width-48,y);ctx.stroke();y+=20;
 for(const i of r.items||[]){line(i.name,28,true);line(Number(i.qty)/1000+' × '+money(i.price)+'     '+money(i.total),25);y+=8;}
 line('Total: '+money(r.total),35,true,'#0b493c');line('Remaining balance: '+money(r.balance_after),27,true);if(r.note)line('Note: '+r.note,26);
 y+=14;line('Thank you!  ·  Digital Udhar',22,false,'#536e66');
 const trimmed=document.createElement('canvas');trimmed.width=width;trimmed.height=Math.min(y+48,canvas.height);trimmed.getContext('2d').drawImage(canvas,0,0);
 const height=80*trimmed.height/width;
 const doc=new jsPDF({orientation:height>=80?'portrait':'landscape',unit:'mm',format:[80,height],compress:true});
 doc.addImage(trimmed.toDataURL('image/jpeg',0.92),'JPEG',0,0,80,height);doc.save('Digital-Udhar-Receipt-'+r.id+'.pdf');
}
