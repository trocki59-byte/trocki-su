import {page} from './ui.js';
import {customerPage,customerIcon,customerManifest} from './customer-ui.js';
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const str=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function passwordHash(password,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256));}
function phone(v){let p=str(v,30).replace(/\D/g,'');if(p.startsWith('90')&&p.length===12)p='0'+p.slice(2);if(p.length===10)p='0'+p;if(!/^0[2-5]\d{9}$/.test(p))fail('Telefon numarasını alan koduyla birlikte girin.');return p;}
const admin=u=>{if(u.role!=='admin')fail('Bu işlem yönetici yetkisi gerektirir.',403)};
const sales=u=>{if(u.role==='driver')fail('Bu işlem satış personeli yetkisi gerektirir.',403)};
const publicStaff='id,name,username,role,phone,active';
// A configured login PIN is separate from the long bootstrap/server key.
// Reserve the attempt atomically across IPs before testing a short PIN.
const pinEnabled=env=>!!env.ROOT_HASH||(env.ROOT_LOGIN_PASSWORD!==undefined&&env.ROOT_LOGIN_PASSWORD!==null)||(env.ROOT_LOGIN_PIN!==undefined&&env.ROOT_LOGIN_PIN!==null);
const rootAttemptId='root-pin-account-v1';
async function reserveRootAttempt(db,now){
 const until=now+900000;
 const r=await db.prepare('INSERT INTO login_attempts (id,count,until) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN login_attempts.until<=? THEN 1 ELSE login_attempts.count+1 END,until=CASE WHEN login_attempts.until<=? THEN excluded.until ELSE login_attempts.until END WHERE login_attempts.until<=? OR login_attempts.count<5').bind(rootAttemptId,until,now,now,now).run();
 if(!r.meta.changes)fail('Çok fazla hatalı giriş. 15 dakika sonra yeniden deneyin.',429);
}
async function identify(request,env){const key=request.headers.get('x-staff-key')||request.headers.get('authorization')?.replace(/^Bearer /,'');if(!key)fail('Giriş yapmanız gerekiyor.',401);if(!pinEnabled(env)&&env.ADMIN_KEY&&key===env.ADMIN_KEY)return {id:'root',name:'Yönetici',role:'admin'};const session=await env.DB.prepare('SELECT staff_id FROM sessions WHERE token_hash=? AND expires>?').bind(await sha(key),Date.now()).first();if(!session)fail('Oturumunuz sona erdi. Yeniden giriş yapın.',401);if(session.staff_id==='root')return {id:'root',name:'Yönetici',role:'admin'};const user=await env.DB.prepare('SELECT '+publicStaff+' FROM staff WHERE id=? AND active=1').bind(session.staff_id).first();if(!user)fail('Personel hesabı aktif değil.',401);return user;}
async function placeOrder(db,user,b,memberId=null){if(!/^[a-f0-9-]{36}$/i.test(b.request_id||''))fail('Sipariş anahtarı geçersiz.');const prior=await db.prepare('SELECT * FROM orders WHERE request_id=? AND created_by=?').bind(b.request_id,user.id).first();if(prior)return prior;
  const company=await db.prepare('SELECT configured FROM company WHERE id=1').first();if(!company.configured)fail('Önce şirket tanımını tamamlayın.');const c=await db.prepare('SELECT * FROM customers WHERE id=?').bind(str(b.customer_id,80)).first();if(!c)fail('Müşteri bulunamadı.',404);
  if(!['Telefon','WhatsApp'].includes(b.source)||!['Nakit','Kart','Havale'].includes(b.payment))fail('Sipariş kaynağı veya ödeme tercihi geçersiz.');if(!Array.isArray(b.items)||!b.items.length||b.items.length>50)fail('Siparişe en az bir ürün ekleyin.');
  const seen=new Set(),items=[];let total=0;for(const line of b.items){if(!Number.isInteger(line.qty)||line.qty<1||line.qty>999||seen.has(line.product_id))fail('Ürün miktarı geçersiz.');seen.add(line.product_id);const p=await db.prepare('SELECT p.*,b.name AS brand_name FROM products p JOIN brands b ON b.id=p.brand_id WHERE p.id=? AND p.active=1').bind(str(line.product_id,80)).first();if(!p||p.stock<line.qty)fail('Ürün stokta yok veya miktar stoktan fazla.');items.push({product_id:p.id,name:p.name,brand_name:p.brand_name,size:p.size,price:p.price,qty:line.qty,version:p.version});total+=p.price*line.qty;}
  if(memberId&&b.expected_total!==undefined&&b.expected_total!==total)fail('Ürün fiyatları değişti. Sepetinizi yenileyip tekrar onaylayın.',409);
  const id=crypto.randomUUID(),updates=items.map(i=>db.prepare('UPDATE products SET stock=CASE WHEN stock>=? AND active=1 AND version=? THEN stock-? ELSE -1 END,version=version+1 WHERE id=?').bind(i.qty,i.version,i.qty,i.product_id));
  try{await db.batch([...updates,db.prepare('INSERT INTO orders (id,request_id,created_by,customer_id,customer_name,phone,address,region,source,payment,note,items,total,created_at,customer_member_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,b.request_id,user.id,c.id,c.name,c.phone,c.address,c.region,b.source,b.payment,str(b.note,500),JSON.stringify(items),total,new Date().toISOString(),memberId)])}catch{const retry=await db.prepare('SELECT * FROM orders WHERE request_id=? AND created_by=?').bind(b.request_id,user.id).first();if(retry)return retry;fail('Stok veya fiyat değişti. Listeyi yenileyip tekrar deneyin.',409)}return await db.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();
}
const memberFields="m.id,m.customer_id,m.phone,m.first_name,m.last_name,c.address,c.region";
const readMember=(db,id)=>db.prepare("SELECT "+memberFields+" FROM customer_members m JOIN customers c ON c.id=m.customer_id WHERE m.id=?").bind(id).first();
async function customerSession(request,db){
 const token=request.headers.get('x-customer-key');if(!token)fail('Üye girişi gerekiyor.',401);
 const session=await db.prepare('SELECT member_id FROM customer_sessions WHERE token_hash=? AND expires>?').bind(await sha(token),Date.now()).first();if(!session)fail('Oturumunuz sona erdi.',401);
 const member=await readMember(db,session.member_id);if(!member)fail('Üye girişi gerekiyor.',401);return member
}
async function customerToken(db,id,remember){const token=crypto.randomUUID()+crypto.randomUUID(),now=Date.now();await db.prepare('DELETE FROM customer_sessions WHERE expires<?').bind(now).run();await db.prepare('INSERT INTO customer_sessions VALUES (?,?,?)').bind(await sha(token),id,now+(remember?604800000:43200000)).run();return token}
async function reserveCustomerLimit(db,key,limit,period){
 const id=await sha('customer-rate|'+key),now=Date.now();
 const r=await db.prepare('INSERT INTO login_attempts (id,count,until) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN login_attempts.until<=? THEN 1 ELSE login_attempts.count+1 END,until=CASE WHEN login_attempts.until<=? THEN excluded.until ELSE login_attempts.until END WHERE login_attempts.until<=? OR login_attempts.count<?').bind(id,now+period,now,now,now,limit).run();
 if(!r.meta.changes)fail('Çok fazla işlem yapıldı. Bir süre sonra tekrar deneyin.',429);
 return id
}
async function deliveryInfo(db,b){
 const first_name=str(b.first_name,60),last_name=str(b.last_name,60),address=str(b.address,600),region=str(b.region,100);
 if(first_name.length<2||last_name.length<2||address.length<10||!region)fail('Ad, soyad, açık adres ve bölge gerekli.');
 const company=await db.prepare('SELECT configured,regions FROM company WHERE id=1').first();
 if(!company?.configured)fail('Şirket henüz sipariş almıyor.',503);
 if(!String(company.regions).split('\n').map(s=>s.trim()).filter(Boolean).includes(region))fail('Hizmet bölgelerinden birini seçin.');
 return {first_name,last_name,address,region,name:first_name+' '+last_name};
}
const publicOrder=o=>({id:o.id,items:JSON.parse(o.items).map(i=>({name:i.name,brand_name:i.brand_name,size:i.size,price:i.price,qty:i.qty})),total:o.total,status:o.status,created_at:o.created_at,delivered_at:o.delivered_at,payment:o.payment,address:o.address,region:o.region});
async function customerApi(request,db,path,method){
 const ip=request.headers.get('cf-connecting-ip')||'local';
 if(path==='/customer/catalog'&&method==='GET'){
  const company=await db.prepare('SELECT name,regions,configured FROM company WHERE id=1').first();
  if(!company?.configured)return json({company:{name:'Troçki Su',regions:[],configured:0},products:[]});
  const products=(await db.prepare('SELECT p.id,p.name,p.size,p.price,CASE WHEN p.stock>0 THEN 1 ELSE 0 END AS available,b.name AS brand_name FROM products p JOIN brands b ON b.id=p.brand_id WHERE p.active=1 ORDER BY b.name,p.name,p.size').all()).results;
  return json({company:{name:company.name,regions:String(company.regions).split('\n').map(s=>s.trim()).filter(Boolean),configured:1},products});
 }
 if(path==='/customer/signup'&&method==='POST'){
  await reserveCustomerLimit(db,'signup|'+ip,12,3600000);
  const b=await request.json(),info=await deliveryInfo(db,b),number=phone(b.phone),password=typeof b.password==='string'?b.password:'';
  if(password.length<8||password.length>128)fail('Parola 8–128 karakter olmalı.');
  if(await db.prepare('SELECT id FROM customer_members WHERE phone=?').bind(number).first())fail('Bu telefonla zaten üyelik var. Giriş yapın.',409);
  const id=crypto.randomUUID(),customerId=crypto.randomUUID(),salt=crypto.randomUUID(),hash=await passwordHash(password,salt);
  try{await db.batch([db.prepare('INSERT INTO customers (id,name,phone,address,region) VALUES (?,?,?,?,?)').bind(customerId,info.name,number,info.address,info.region),db.prepare('INSERT INTO customer_members (id,customer_id,phone,first_name,last_name,password_hash,salt,created_at) VALUES (?,?,?,?,?,?,?,?)').bind(id,customerId,number,info.first_name,info.last_name,hash,salt,new Date().toISOString())])}catch{fail('Üyelik oluşturulamadı; telefonla daha önce kayıt olduysanız giriş yapın.',409)}
  return json({token:await customerToken(db,id,b.remember===true),member:await readMember(db,id)},201);
 }
 if(path==='/customer/login'&&method==='POST'){
  await reserveCustomerLimit(db,'login-ip|'+ip,40,900000);
  const b=await request.json(),number=phone(b.phone),key=await reserveCustomerLimit(db,'login-phone|'+number,8,900000);
  const password=typeof b.password==='string'?b.password:'',m=await db.prepare('SELECT id,password_hash,salt FROM customer_members WHERE phone=?').bind(number).first();
  if(!m||password.length>128||await passwordHash(password,m.salt)!==m.password_hash)fail('Telefon veya parola yanlış.',401);
  await db.prepare('DELETE FROM login_attempts WHERE id=?').bind(key).run();
  return json({token:await customerToken(db,m.id,b.remember===true),member:await readMember(db,m.id)});
 }
 const member=await customerSession(request,db);
 if(path==='/customer/me'&&method==='GET')return json(member);
 if(path==='/customer/me'&&method==='PATCH'){
  const info=await deliveryInfo(db,await request.json());
  await db.batch([db.prepare('UPDATE customers SET name=?,address=?,region=?,phone=? WHERE id=?').bind(info.name,info.address,info.region,member.phone,member.customer_id),db.prepare('UPDATE customer_members SET first_name=?,last_name=? WHERE id=?').bind(info.first_name,info.last_name,member.id)]);
  return json(await readMember(db,member.id));
 }
 if(path==='/customer/logout'&&method==='POST'){await db.prepare('DELETE FROM customer_sessions WHERE token_hash=?').bind(await sha(request.headers.get('x-customer-key'))).run();return json({ok:true})}
 if(path==='/customer/orders'&&method==='GET'){const records=(await db.prepare('SELECT * FROM orders WHERE customer_member_id=? ORDER BY created_at DESC LIMIT 200').bind(member.id).all()).results;return json(records.map(publicOrder))}
 if(path==='/customer/orders'&&method==='POST'){
  const b=await request.json(),prior=await db.prepare('SELECT * FROM orders WHERE request_id=? AND customer_member_id=?').bind(str(b.request_id,80),member.id).first();if(prior)return json(publicOrder(prior));
  await reserveCustomerLimit(db,'order|'+member.id,12,3600000);
  if(!Array.isArray(b.items)||b.items.some(i=>!i||!Number.isInteger(i.qty)||i.qty>99))fail('Her üründen en fazla 99 adet sipariş verebilirsiniz.');
  const company=await db.prepare('SELECT configured,regions FROM company WHERE id=1').first();if(!company?.configured||!String(company.regions).split('\n').map(s=>s.trim()).includes(member.region))fail('Adresiniz hizmet bölgesinde değil.');
  const result=await placeOrder(db,{id:'customer:'+member.id},{...b,customer_id:member.customer_id,source:'Telefon'},member.id);return json(publicOrder(result),201);
 }
 return json({error:'İşlem bulunamadı.'},404)
}

async function api(request,env,url){
 const db=env.DB,path=url.pathname.slice(4),method=request.method;
 if(!db)fail('Veritabanı henüz hazır değil.',503);
 if(path.startsWith('/customer/'))return customerApi(request,db,path,method);
 if(path==='/login'&&method==='POST'){
  const b=await request.json(),username=str(b.username,50).toLowerCase(),password=typeof b.password==='string'?b.password:'';
  const ip=request.headers.get('cf-connecting-ip')||'local',attemptId=await sha(ip+'|'+username),now=Date.now();const attempts=await db.prepare('SELECT * FROM login_attempts WHERE id=?').bind(attemptId).first();if(attempts&&attempts.until>now&&attempts.count>=10)fail('Çok fazla hatalı giriş. 15 dakika sonra yeniden deneyin.',429);
  let user=null;
  if(username==='yonetici'){
   if(pinEnabled(env)){
    await reserveRootAttempt(db,now);
    const strong=typeof env.ROOT_LOGIN_PASSWORD==='string'&&env.ROOT_LOGIN_PASSWORD.length>=8&&env.ROOT_LOGIN_PASSWORD.length<=128;const valid=env.ROOT_HASH?password.length<=128&&await passwordHash(password,env.ROOT_SALT)===env.ROOT_HASH:strong?password===env.ROOT_LOGIN_PASSWORD:env.ROOT_LOGIN_PASSWORD==null&&/^\d{4}$/.test(env.ROOT_LOGIN_PIN)&&password===env.ROOT_LOGIN_PIN;if(valid)user={id:'root',name:'Yönetici',role:'admin'};
   }else if(env.ADMIN_KEY&&password===env.ADMIN_KEY)user={id:'root',name:'Yönetici',role:'admin'};
  }else{const s=await db.prepare('SELECT * FROM staff WHERE username=? AND active=1').bind(username).first();if(s&&password.length<=200&&(await passwordHash(password,s.salt))===s.password_hash)user={id:s.id,name:s.name,role:s.role};}
  if(!user){await db.prepare('INSERT INTO login_attempts (id,count,until) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET count=excluded.count,until=excluded.until').bind(attemptId,attempts&&attempts.until>now?attempts.count+1:1,attempts&&attempts.until>now?attempts.until:now+900000).run();fail('Kullanıcı adı veya parola yanlış.',401)}
  await db.prepare('DELETE FROM login_attempts WHERE id=?').bind(attemptId).run();if(username==='yonetici'&&pinEnabled(env))await db.prepare('DELETE FROM login_attempts WHERE id=?').bind(rootAttemptId).run();const token=crypto.randomUUID()+crypto.randomUUID();await db.prepare('DELETE FROM sessions WHERE expires<?').bind(now).run();await db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await sha(token),user.id,now+43200000).run();return json({token,user});
 }
 const user=await identify(request,env);
 if(path==='/session')return json({user});
 if(path==='/notifications'&&method==='GET'){
  sales(user);const count=await db.prepare('SELECT COUNT(*) AS n FROM orders WHERE customer_member_id IS NOT NULL AND online_seen_at IS NULL').first();
  const orders=(await db.prepare('SELECT id,customer_name,total,status,created_at FROM orders WHERE customer_member_id IS NOT NULL AND online_seen_at IS NULL ORDER BY created_at DESC LIMIT 100').all()).results;
  return json({count:count.n,orders});
 }
 if(path==='/notifications/read'&&method==='POST'){
  sales(user);const b=await request.json(),now=new Date().toISOString();if(b.all===true)await db.prepare('UPDATE orders SET online_seen_at=? WHERE customer_member_id IS NOT NULL AND online_seen_at IS NULL').bind(now).run();else await db.prepare('UPDATE orders SET online_seen_at=? WHERE id=? AND customer_member_id IS NOT NULL AND online_seen_at IS NULL').bind(now,str(b.order_id,80)).run();return json({ok:true});
 }
 if(path==='/stats'){sales(user);const day=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'}),start=new Date(day+'T00:00:00+03:00').toISOString(),end=new Date(Date.parse(start)+86400000).toISOString();const orderStats=await db.prepare("SELECT COUNT(CASE WHEN created_at>=? AND created_at<? THEN 1 END) AS today_orders,COUNT(CASE WHEN status='Teslim edildi' AND delivered_at>=? AND delivered_at<? THEN 1 END) AS today_delivered,COALESCE(SUM(CASE WHEN status='Teslim edildi' AND delivered_at>=? AND delivered_at<? THEN total ELSE 0 END),0) AS today_total,COUNT(CASE WHEN status<>'Teslim edildi' THEN 1 END) AS active,COUNT(CASE WHEN status='Dağıtımda' THEN 1 END) AS dispatched FROM orders").bind(start,end,start,end,start,end).first();const paymentStats=await db.prepare("SELECT (SELECT COUNT(*) FROM collections WHERE collected_at>=? AND collected_at<?) AS today_collected_count,(SELECT COALESCE(SUM(amount),0) FROM collections WHERE collected_at>=? AND collected_at<?) AS today_collected_total,COUNT(*) AS pending_collection_count,COALESCE(SUM(o.total),0) AS pending_collection_total FROM orders o LEFT JOIN collections c ON c.order_id=o.id WHERE c.order_id IS NULL").bind(start,end,start,end).first();return json({...orderStats,...paymentStats})}
 if(path==='/reports'&&method==='GET'){
  sales(user);const kind=url.searchParams.get('kind');
  const day=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'}),start=new Date(day+'T00:00:00+03:00').toISOString(),end=new Date(Date.parse(start)+86400000).toISOString();
  const filters={today:['o.created_at>=? AND o.created_at<?',[start,end]],active:["o.status<>'Teslim edildi'",[]],dispatch:["o.status='Dağıtımda'",[]],delivered:["o.status='Teslim edildi' AND o.delivered_at>=? AND o.delivered_at<?",[start,end]]};
  if(!Object.hasOwn(filters,kind))fail('Geçersiz rapor türü.');
  const [where,args]=filters[kind];const sql='SELECT o.id,o.customer_name,o.source,CASE WHEN o.customer_member_id IS NOT NULL THEN \'Online\' ELSE o.source END AS channel,o.payment,o.items,o.total,o.status,o.created_at,o.delivered_at,COALESCE(s.name,CASE WHEN o.delivered_at IS NOT NULL AND length(o.driver_id)=0 THEN \'İşletme teslimatı\' END) AS driver_name FROM orders o LEFT JOIN staff s ON s.id=o.driver_id WHERE '+where+' ORDER BY '+(kind==='delivered'?'o.delivered_at':'o.created_at')+' DESC,o.id DESC';
  return json((await db.prepare(sql).bind(...args).all()).results);
 }
 if(path==='/collections'){
  sales(user);
  if(method==='GET'){
   const kind=url.searchParams.get('kind')||'pending';
   if(!['pending','today','all'].includes(kind))fail('Geçersiz tahsilat raporu.');
   const day=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'}),start=new Date(day+'T00:00:00+03:00').toISOString(),end=new Date(Date.parse(start)+86400000).toISOString();
   const where=kind==='pending'?"c.order_id IS NULL":kind==='today'?"c.collected_at>=? AND c.collected_at<?":"c.order_id IS NOT NULL";
   const sql="SELECT o.id AS order_id,o.customer_name,o.items,o.total,o.payment AS payment_preference,o.status,o.driver_id,o.version,o.created_at,o.delivered_at,COALESCE(s.name,CASE WHEN o.delivered_at IS NOT NULL AND length(o.driver_id)=0 THEN 'İşletme teslimatı' END) AS driver_name,c.amount,c.method,c.collected_at,c.collected_by_name FROM orders o LEFT JOIN collections c ON c.order_id=o.id LEFT JOIN staff s ON s.id=o.driver_id WHERE "+where+" ORDER BY "+(kind==='pending'?'COALESCE(o.delivered_at,o.created_at)':'c.collected_at')+" DESC,o.id DESC";
   return json((await db.prepare(sql).bind(...(kind==='today'?[start,end]:[])).all()).results);
  }
  if(method==='POST'){
   const b=await request.json(),id=str(b.order_id,80);
   if(!['Nakit','Kart','Havale'].includes(b.method))fail('Gerçek ödeme yöntemini seçin.');
   const o=await db.prepare('SELECT id,status,total FROM orders WHERE id=?').bind(id).first();
   if(!o)fail('Sipariş bulunamadı.',404);
   if(o.status!=='Teslim edildi')fail('Önce siparişi teslim edildi olarak işaretleyin.',409);
   await db.prepare("INSERT INTO collections (order_id,amount,method,collected_at,collected_by,collected_by_name) SELECT id,total,?,?,?,? FROM orders WHERE id=? AND status='Teslim edildi' ON CONFLICT(order_id) DO NOTHING").bind(b.method,new Date().toISOString(),user.id,user.name,id).run();
   const saved=await db.prepare('SELECT * FROM collections WHERE order_id=?').bind(id).first();
   if(!saved)fail('Tahsilat kaydedilemedi.',409);
   if(saved.method!==b.method)fail('Bu siparişin tahsilatı daha önce farklı yöntemle kaydedildi.',409);
   return json(saved);
  }
 }
 if(path==='/logout'&&method==='POST'){await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(request.headers.get('x-staff-key')||'')).run();return json({ok:true})}
 await db.prepare('INSERT OR IGNORE INTO company (id) VALUES (1)').run();
 if(path==='/company'&&method==='GET')return json(await db.prepare('SELECT * FROM company WHERE id=1').first());
 if(path==='/company'&&method==='POST'){admin(user);const b=await request.json();if(str(b.name,120).length<2||str(b.address,600).length<5||!str(b.regions,1500))fail('Şirket adı, adres ve en az bir hizmet bölgesi gerekli.');await db.prepare('UPDATE company SET name=?,phone=?,address=?,regions=?,tax_no=?,configured=1 WHERE id=1').bind(str(b.name,120),phone(b.phone),str(b.address,600),str(b.regions,1500),str(b.tax_no,40)).run();return json({ok:true})}
 if(path==='/bootstrap'){const company=await db.prepare('SELECT * FROM company WHERE id=1').first();return json({user,company,brands:user.role==='driver'?[]:(await db.prepare('SELECT * FROM brands ORDER BY name').all()).results,products:user.role==='driver'?[]:(await db.prepare('SELECT p.*,b.name AS brand_name FROM products p JOIN brands b ON b.id=p.brand_id ORDER BY b.name,p.name').all()).results,customers:user.role==='driver'?[]:(await db.prepare('SELECT * FROM customers ORDER BY name').all()).results,staff:user.role==='driver'?[]:(await db.prepare('SELECT '+publicStaff+' FROM staff'+(user.role==='admin'?'':" WHERE role='driver' AND active=1")+' ORDER BY name').all()).results});}
 if(path==='/customers'){sales(user);if(method==='GET')return json((await db.prepare('SELECT * FROM customers ORDER BY name').all()).results);if(method==='POST'){const b=await request.json(),id=str(b.id,80)||crypto.randomUUID();if(str(b.name,120).length<2||str(b.address,600).length<10||!str(b.region,100))fail('Müşteri adı, açık adres ve bölge gerekli.');if(b.id&&!await db.prepare('SELECT id FROM customers WHERE id=?').bind(id).first())fail('Müşteri bulunamadı.',404);await db.prepare('INSERT INTO customers (id,name,phone,address,region,note) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,phone=excluded.phone,address=excluded.address,region=excluded.region,note=excluded.note').bind(id,str(b.name,120),phone(b.phone),str(b.address,600),str(b.region,100),str(b.note,500)).run();return json(await db.prepare('SELECT * FROM customers WHERE id=?').bind(id).first());}}
 if(path==='/brands'){sales(user);if(method==='GET')return json((await db.prepare('SELECT * FROM brands ORDER BY name').all()).results);if(method==='POST'){admin(user);const b=await request.json(),id=str(b.id,80)||crypto.randomUUID();if(str(b.name,100).length<2)fail('Marka adını girin.');try{await db.prepare('INSERT INTO brands (id,name) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name').bind(id,str(b.name,100)).run()}catch{fail('Bu marka zaten kayıtlı.',409)}return json({id,name:str(b.name,100)})}}
 if(path==='/products'){sales(user);if(method==='GET')return json((await db.prepare('SELECT p.*,b.name AS brand_name FROM products p JOIN brands b ON b.id=p.brand_id ORDER BY p.name').all()).results);if(method==='POST'){admin(user);const b=await request.json(),id=str(b.id,80)||crypto.randomUUID();if(!str(b.name,120)||!str(b.size,80)||!Number.isSafeInteger(b.price)||b.price<0||b.price>100000000||!Number.isInteger(b.stock)||b.stock<0||b.stock>1000000)fail('Ürün adı, boy, fiyat ve stok bilgilerini kontrol edin.');if(!await db.prepare('SELECT id FROM brands WHERE id=?').bind(str(b.brand_id,80)).first())fail('Geçerli bir marka seçin.');const values=[str(b.brand_id,80),str(b.name,120),str(b.size,80),b.price,b.stock,b.active===0?0:1];if(b.id){if(!Number.isInteger(b.version))fail('Ürün sürümü gerekli.',409);const r=await db.prepare('UPDATE products SET brand_id=?,name=?,size=?,price=?,stock=?,active=?,version=version+1 WHERE id=? AND version=?').bind(...values,id,b.version).run();if(!r.meta.changes)fail('Ürün veya stok değişti. Listeyi yenileyin.',409)}else await db.prepare('INSERT INTO products (brand_id,name,size,price,stock,active,id) VALUES (?,?,?,?,?,?,?)').bind(...values,id).run();return json(await db.prepare('SELECT * FROM products WHERE id=?').bind(id).first())}}
 if(path==='/staff'){admin(user);if(method==='GET')return json((await db.prepare('SELECT '+publicStaff+' FROM staff ORDER BY name').all()).results);if(method==='POST'){const b=await request.json(),id=str(b.id,80)||crypto.randomUUID(),username=str(b.username,50).toLowerCase();if(!/^[a-z0-9_.-]{3,40}$/.test(username)||username==='yonetici'||str(b.name,120).length<2||!['admin','operator','driver'].includes(b.role))fail('Personel adı, kullanıcı adı (en az 3 Latin harf/rakam) ve rolü kontrol edin.');const old=b.id?await db.prepare('SELECT * FROM staff WHERE id=?').bind(id).first():null;if(b.id&&!old)fail('Personel bulunamadı.',404);if(user.id===id&&b.active===0)fail('Kendi hesabınızı pasife alamazsınız.');const password=typeof b.password==='string'?b.password:'';if((!old||password)&& (password.length<10||password.length>200))fail('Parola 10–200 karakter olmalı.');const salt=password||!old?crypto.randomUUID():old.salt;const hash=password||!old?await passwordHash(password,salt):old.password_hash;try{await db.prepare('INSERT INTO staff (id,name,username,role,phone,password_hash,salt,active) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,username=excluded.username,role=excluded.role,phone=excluded.phone,password_hash=excluded.password_hash,salt=excluded.salt,active=excluded.active').bind(id,str(b.name,120),username,b.role,b.phone?phone(b.phone):'',hash,salt,b.active===0?0:1).run()}catch{fail('Kullanıcı adı zaten kullanılıyor.',409)}if(old&&(password||b.active===0||old.role!==b.role))await db.prepare('DELETE FROM sessions WHERE staff_id=?').bind(id).run();return json(await db.prepare('SELECT '+publicStaff+' FROM staff WHERE id=?').bind(id).first())}}
 if(path==='/orders'&&method==='POST'){sales(user);return json(await placeOrder(db,user,await request.json()),201)}
 if(path==='/orders'&&method==='GET'){const sql=user.role==='driver'?"SELECT o.*,CASE WHEN o.customer_member_id IS NOT NULL THEN 'Online' ELSE o.source END AS channel,COALESCE(s.name,CASE WHEN o.delivered_at IS NOT NULL AND length(o.driver_id)=0 THEN 'İşletme teslimatı' END) AS driver_name FROM orders o LEFT JOIN staff s ON s.id=o.driver_id WHERE o.driver_id=? AND (o.status<>'Teslim edildi' OR o.delivered_at>?) ORDER BY o.created_at DESC":"SELECT o.*,CASE WHEN o.customer_member_id IS NOT NULL THEN 'Online' ELSE o.source END AS channel,COALESCE(s.name,CASE WHEN o.delivered_at IS NOT NULL AND length(o.driver_id)=0 THEN 'İşletme teslimatı' END) AS driver_name FROM orders o LEFT JOIN staff s ON s.id=o.driver_id WHERE o.status<>'Teslim edildi' OR o.id IN (SELECT id FROM orders WHERE status='Teslim edildi' ORDER BY delivered_at DESC LIMIT 300) ORDER BY o.created_at DESC";const stmt=db.prepare(sql);return json((await (user.role==='driver'?stmt.bind(user.id,new Date(Date.now()-86400000).toISOString()):stmt).all()).results)}
 if(path.startsWith('/orders/')&&method==='PATCH'){
  const id=path.split('/').pop(),b=await request.json(),o=await db.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();if(!o)fail('Sipariş bulunamadı.',404);if(user.role==='driver'&&o.driver_id!==user.id)fail('Bu teslimat size atanmadı.',403);if(!Number.isInteger(b.version)||b.version!==o.version)fail('Sipariş değişti. Listeyi yenileyin.',409);const statuses=['Yeni','Hazırlanıyor','Dağıtımda','Teslim edildi'],next=b.status||o.status;
  if(o.status==='Teslim edildi')fail('Teslim edilmiş sipariş değiştirilemez.');
  if(b.self_delivery===true){sales(user);if(next!=='Teslim edildi'||o.driver_id||str(b.driver_id,80))fail('İşletme teslimatı yalnızca dağıtıcı atanmamış siparişler için kullanılabilir.',409);const r=await db.prepare("UPDATE orders SET status='Teslim edildi',delivered_at=?,version=version+1 WHERE id=? AND version=? AND driver_id='' AND status<>'Teslim edildi'").bind(new Date().toISOString(),id,b.version).run();if(!r.meta.changes)fail('Sipariş değişti. Listeyi yenileyin.',409);return json({ok:true});}
  if(!statuses.includes(next)||!(next===o.status||statuses.indexOf(next)===statuses.indexOf(o.status)+1))fail('Sipariş durumları sırayla ilerletilir.');if(user.role==='driver'&&!['Dağıtımda','Teslim edildi'].includes(next))fail('Bu durum değişikliği dağıtıcıya açık değil.',403);
  const driverId=user.role==='driver'?o.driver_id:str(b.driver_id??o.driver_id,80);if(driverId&&!await db.prepare("SELECT id FROM staff WHERE id=? AND role='driver' AND active=1").bind(driverId).first())fail('Aktif bir dağıtıcı seçin.');if(['Dağıtımda','Teslim edildi'].includes(next)&&!driverId)fail('Önce dağıtıcı atayın.');
  const r=await db.prepare('UPDATE orders SET status=?,driver_id=?,delivered_at=?,version=version+1 WHERE id=? AND version=?').bind(next,driverId,next==='Teslim edildi'?new Date().toISOString():null,id,b.version).run();if(!r.meta.changes)fail('Sipariş eşzamanlı güncellendi. Listeyi yenileyin.',409);return json({ok:true});
 }
 return json({error:'İşlem bulunamadı.'},404);
}
export default {async fetch(request,env){const url=new URL(request.url),origin=request.headers.get('origin'),allowed=typeof env.APP_ORIGIN==='string'&&/^https:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(env.APP_ORIGIN)?env.APP_ORIGIN:'';const cors=r=>{if(allowed&&origin===allowed){r.headers.set('access-control-allow-origin',allowed);r.headers.set('vary','Origin');r.headers.set('access-control-allow-methods','GET, POST, PATCH, OPTIONS');r.headers.set('access-control-allow-headers','content-type, x-staff-key, x-customer-key, authorization')}return r};try{if(url.pathname.startsWith('/api/')){if(origin&&origin!==url.origin&&origin!==allowed)return json({error:'İstek kaynağı geçersiz.'},403);if(request.method==='OPTIONS')return cors(new Response(null,{status:204}));if(Number(request.headers.get('content-length')||0)>30000)fail('İstek çok büyük.',413);return cors(await api(request,env,url))}if(url.pathname==='/musteri/icon.svg')return new Response(customerIcon,{headers:{'content-type':'image/svg+xml','cache-control':'public,max-age=3600'}});if(url.pathname==='/musteri/manifest.webmanifest')return new Response(customerManifest,{headers:{'content-type':'application/manifest+json','cache-control':'no-store'}});return new Response(url.pathname==='/musteri/'||url.pathname==='/musteri'||url.pathname==='/musteri/index.html'?customerPage:page,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: https://sultanicecek.com.tr https://bodrumgurme.com https://buzdagisu.com.tr https://damlasumaltepe.com https://damlasusiparis.com https://felekoglu.com https://munzursumardin.com https://paketsu.com https://paketsu.com.tr https://www.abantsu.com.tr https://www.carmar.com.tr https://www.erikli.com.tr https://www.hayatsu.com.tr https://www.kardelensu.com https://www.paketsu.com https://www.pursu.com.tr https://www.sakasu.com.tr https://www.sirma.com.tr; base-uri 'none'; frame-ancestors 'self'"}})}catch(e){return cors(json({error:e.status?e.message:'İşlem tamamlanamadı. Yeniden deneyin.'},e.status||500))}}};
