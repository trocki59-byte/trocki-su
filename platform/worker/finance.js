const financeFail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const finText=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const finInt=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)financeFail('Miktar, tutar veya oran geçersiz.');return v};
const finDay=v=>{const s=finText(v,10)||new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'});if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s)financeFail('Tarih geçersiz.');return s};
function finCalc(qty,price,discounts,vat){
 const base=BigInt(qty)*BigInt(price),d=discounts.reduce((a,x)=>a*(10000n-BigInt(x)),base);
 const net=Number((d+500000000000n)/1000000000000n);
 return {net,total:net+Math.round(net*vat/10000)};
}
export async function financeRoute(request,db,tenant,route,actor){
 const method=request.method,p=route.slice('/api/finance/'.length);
 const dbq=(sql,...args)=>db.prepare(sql).bind(tenant,...args);
 const one=async(sql,...args)=>dbq(sql,...args).first(), all=async(sql,...args)=>(await dbq(sql,...args).all()).results;
 const put=async(sql,...args)=>dbq(sql,...args).run();
 if(method==='GET'){
  if(p==='suppliers')return all('SELECT id,name,phone,address,brands FROM finance_suppliers WHERE tenant_id=? ORDER BY name');
  if(p==='accounts')return all('SELECT a.id,a.name,COALESCE((SELECT SUM(CASE WHEN m.direction=\'in\' THEN m.amount ELSE -m.amount END) FROM finance_movements m WHERE m.tenant_id=a.tenant_id AND m.account_id=a.id),0) AS balance FROM finance_accounts a WHERE a.tenant_id=? ORDER BY a.name');
  if(p==='invoices')return all("SELECT i.*, CASE WHEN i.order_id IS NOT NULL THEN COALESCE((SELECT c.amount FROM collections c WHERE c.tenant_id=i.tenant_id AND c.order_id=i.order_id),0) ELSE COALESCE((SELECT SUM(m.amount) FROM finance_movements m WHERE m.tenant_id=i.tenant_id AND m.invoice_id=i.id),0) END AS paid FROM finance_invoices i WHERE i.tenant_id=? ORDER BY i.issued DESC,i.number");
  if(p==='invoice'){
   const id=new URL(request.url).searchParams.get('id'),i=await one('SELECT * FROM finance_invoices WHERE tenant_id=? AND id=?',id);
   if(!i)financeFail('Fatura bulunamadı.',404);
   return {...i,lines:await all('SELECT * FROM finance_lines WHERE tenant_id=? AND invoice_id=?',id)};
  }
  if(p==='movements'){
   const src=`SELECT m.id,m.invoice_id,m.account_id,m.direction,m.method,m.amount,m.note,m.day FROM finance_movements m WHERE m.tenant_id=?1 UNION ALL SELECT c.order_id AS id,NULL,NULL,'in',c.method,c.amount,'Sipariş tahsilatı · '||o.customer_name,date(c.collected_at,'+3 hours') FROM collections c JOIN orders o ON o.tenant_id=c.tenant_id AND o.id=c.order_id WHERE c.tenant_id=?1 AND NOT EXISTS(SELECT 1 FROM finance_movements m WHERE m.tenant_id=c.tenant_id AND m.order_id=c.order_id)`;
   const sums=await all("SELECT method,SUM(CASE WHEN direction='in' THEN amount ELSE -amount END) AS amount FROM ("+src+") GROUP BY method");
   return {balance:{Nakit:0,Kart:0,Havale:0,...Object.fromEntries(sums.map(x=>[x.method,x.amount]))},records:await all('SELECT * FROM ('+src+') ORDER BY day DESC,id DESC LIMIT 500')};
  }
 }
 if(method!=='POST')financeFail('İşlem bulunamadı.',404);
 let b;try{b=await request.json()}catch{financeFail('Kayıt bilgileri okunamadı.')}
 if(!b||typeof b!=='object'||Array.isArray(b))financeFail('Kayıt bilgileri geçersiz.');
 const id=crypto.randomUUID();
 if(p==='suppliers'){
  const name=finText(b.name);if(!name)financeFail('Tedarikçi adı gerekli.');
  const fields=[name,finText(b.phone,40),finText(b.address,450),finText(b.brands,450)];
  if(b.id){const x=await put('UPDATE finance_suppliers SET name=?2,phone=?3,address=?4,brands=?5 WHERE tenant_id=?1 AND id=?6',...fields,b.id);if(!x.meta.changes)financeFail('Tedarikçi bulunamadı.',404);return{id:b.id};}
  await put('INSERT INTO finance_suppliers VALUES(?,?,?,?,?,?)',id,...fields);return{id};
 }
 if(p==='accounts'){
  const name=finText(b.name);if(!name)financeFail('Banka hesabı adı gerekli.');
  const existing=await one('SELECT id FROM finance_accounts WHERE tenant_id=? AND name=?',name);if(existing)return existing;
  await put('INSERT INTO finance_accounts VALUES(?,?,?)',id,name);return{id};
 }
 if(p==='invoices'){
  const kind=b.kind,party=finText(b.party_id,80),number=finText(b.number,80),issued=finDay(b.issued),orderId=finText(b.order_id,80)||null;
  if(!['purchase','sale'].includes(kind)||!party||!number||(orderId&&kind!=='sale'))financeFail('Fatura türü, numarası ve cari taraf gerekli.');
  const customer=kind==='sale',who=await one('SELECT name FROM '+(customer?'customers':'finance_suppliers')+' WHERE tenant_id=? AND id=?',party);
  if(!who)financeFail('Müşteri veya tedarikçi bulunamadı.',404);
  let source=b.lines,orig;
  if(orderId){
   orig=await one('SELECT * FROM orders WHERE tenant_id=? AND id=? AND customer_id=?',orderId,party);
   if(!orig)financeFail('Sipariş seçilen müşteriye ait değil.',404);
   source=JSON.parse(orig.items).map(x=>({product_id:x.product_id||x.id,qty:x.qty,price:x.unit_price??x.price,discounts:[0,0,0],vat:0}));
  }
  if(!Array.isArray(source)||source.length<1||source.length>40)financeFail('1 ile 40 arasında ürün satırı girin.');
  const lines=[],seen=new Set();
  for(const x of source){
   if(!x||typeof x!=='object')financeFail('Ürün satırı geçersiz.');
   const pid=finText(x.product_id,80);if(!pid||seen.has(pid))financeFail('Her ürün faturada bir kez yer alabilir.');seen.add(pid);
   const product=await one('SELECT name,size FROM products WHERE tenant_id=? AND id=?',pid);if(!product)financeFail('Ürün bulunamadı.',404);
   const qty=finInt(x.qty,1,100000),price=finInt(x.price,0,100000000),vat=finInt(x.vat??0,0,10000);
   if(!Array.isArray(x.discounts)||x.discounts.length!==3)financeFail('Üç iskonto alanını girin.');
   const ds=x.discounts.map(v=>finInt(v,0,10000)),calc=finCalc(qty,price,ds,vat);
   lines.push({pid,name:product.name+' '+product.size,qty,price,ds,vat,...calc});
  }
  const total=lines.reduce((s,l)=>s+l.total,0),net=lines.reduce((s,l)=>s+l.net,0);
  if(orig&&total!==orig.total)financeFail('Sipariş tutarı faturayla uyuşmuyor.',409);
  try{await db.batch([dbq('INSERT INTO finance_invoices(tenant_id,id,kind,supplier_id,customer_id,order_id,number,party_name,issued,net,total) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,kind,customer?null:party,customer?party:null,orderId,number,who.name,issued,net,total),...lines.map(l=>dbq('INSERT INTO finance_lines VALUES(?,?,?,?,?,?,?,?,?,?)',id,l.pid,l.name,l.qty,l.price,JSON.stringify(l.ds),l.vat,l.net,l.total))]);}
  catch(e){if(String(e.message).includes('UNIQUE'))financeFail('Bu fatura veya sipariş zaten kayıtlı.',409);throw e}
  return{id,total,net};
 }
 if(p==='discard'){
  const inv=await one('SELECT status FROM finance_invoices WHERE tenant_id=? AND id=?',finText(b.id,80));
  if(!inv)financeFail('Fatura bulunamadı.',404);
  if(inv.status!=='draft')financeFail('Kesinleşen fatura silinemez.',409);
  await db.batch([dbq("DELETE FROM finance_lines WHERE tenant_id=?1 AND invoice_id=?2 AND EXISTS(SELECT 1 FROM finance_invoices WHERE tenant_id=?1 AND id=?2 AND status='draft')",b.id),dbq("DELETE FROM finance_invoices WHERE tenant_id=? AND id=? AND status='draft'",b.id)]);
  return {id:b.id};
 }
 if(p==='post'){
  const inv=await one('SELECT status FROM finance_invoices WHERE tenant_id=? AND id=?',finText(b.id,80));if(!inv)financeFail('Fatura bulunamadı.',404);
  try{await put("UPDATE finance_invoices SET status='posted' WHERE tenant_id=? AND id=? AND status='draft'",b.id);}
  catch(e){if(String(e.message).includes('CHECK'))financeFail('Stok yetersiz. Fatura taslak olarak kaldı.',409);throw e}
  return{id:b.id,status:'posted'};
 }
 if(p==='movements'){
  const key=finText(b.request_id,80),direction=b.direction,method=b.method,amount=finInt(b.amount,1,1000000000000),acc=finText(b.account_id,80)||null,invoice=finText(b.invoice_id,80)||null,note=finText(b.note,450),day=finDay(b.day);
  if(!key||!['in','out'].includes(direction)||!['Nakit','Kart','Havale'].includes(method)||(method==='Havale')!==Boolean(acc)||(!note&&!invoice))financeFail('İşlem türü, ödeme yöntemi ve açıklama veya fatura gerekli.');
  const prior=await one('SELECT id,direction,method,amount,account_id,invoice_id FROM finance_movements WHERE tenant_id=? AND request_id=?',key);
  if(prior){
   if(prior.direction!==direction||prior.method!==method||prior.amount!==amount||prior.account_id!==acc||prior.invoice_id!==invoice)financeFail('Bu kayıt anahtarı daha önce kullanıldı.',409);
   return{id:prior.id};
  }
  if(acc&&!(await one('SELECT id FROM finance_accounts WHERE tenant_id=? AND id=?',acc)))financeFail('Banka hesabı bulunamadı.',404);
  const inv=invoice?await one('SELECT order_id FROM finance_invoices WHERE tenant_id=? AND id=?',invoice):null;
  if(invoice&&!inv)financeFail('Fatura bulunamadı.',404);
  const order=inv?.order_id||null;
  const write=dbq('INSERT INTO finance_movements VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,key,invoice,order,acc,direction,method,amount,note,day);
  try{
   if(order)await db.batch([write,dbq('INSERT INTO collections(tenant_id,order_id,amount,method,collected_at,collected_by,collected_by_name) VALUES(?,?,?,?,?,?,?)',order,amount,method,new Date().toISOString(),actor.id,actor.name)]);
   else await write.run();
  }catch(e){if(/invalid_invoice_balance|invalid_order_collection|UNIQUE/.test(e.message))financeFail('Fatura bakiyesini, teslimatı veya daha önce alınan ödemeyi kontrol edin.',409);throw e}
  return{id};
 }
 financeFail('İşlem bulunamadı.',404);
}
