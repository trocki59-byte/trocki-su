import { getMember, memberApi } from './member-api.js';
import {page} from './ui.js';
import cerkezkoyMap from './cerkezkoy-map.json' with { type: 'json' };
const defaults=[['p19','Sultan Damacana','Damacana','19 L',10000,100],['pglass','Sultan Cam Damacana','Damacana','19 L cam',18000,30],['p05','Sultan Doğal Kaynak Suyu','Pet şişe','0,5 L · 12 adet',6000,80],['p15','Sultan Doğal Kaynak Suyu','Pet şişe','1,5 L · 6 adet',6000,80],['p5','Sultan Doğal Kaynak Suyu','Pet şişe','5 L',4500,80],['p10','Sultan Doğal Kaynak Suyu','Pet şişe','10 L',6500,50],['pglasssmall','Sultan Cam Şişe','Cam şişe','330 ml · 12 adet',15000,30]];
const statuses=['Alındı','Hazırlanıyor','Yolda','Teslim edildi'];
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const err=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
const text=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
async function seed(db){await db.batch([...defaults.map(p=>db.prepare('INSERT OR IGNORE INTO products (id,name,category,size,price,stock) VALUES (?,?,?,?,?,?)').bind(...p)),db.prepare('INSERT OR IGNORE INTO settings (id,company,phone,regions,notice) VALUES (1,?,?,?,?)').bind('','','Merkez','Örnek katalog ve fiyatlar. Gerçek satış öncesinde şirket tarafından güncellenmelidir.')]);}
async function staff(request,env){
 const key=request.headers.get('x-staff-key');
 if(key&&env.ADMIN_KEY&&key===env.ADMIN_KEY)return 'admin';
 if(env.OWNER_MEMBER_ID&&request.headers.has('authorization')){
  const member=await getMember(request,env.DB);
  if(member&&member.id===env.OWNER_MEMBER_ID)return 'admin';
 }
 return key&&env.DRIVER_KEY&&key===env.DRIVER_KEY?'driver':null;
}
async function api(request,env,url){
 const db=env.DB;if(!db)return json({error:'Veritabanı bağlantısı henüz hazır değil.'},503);
 const p=url.pathname,method=request.method;
 if(p.startsWith('/api/member/'))return memberApi(request,db,p,json,err,env.OWNER_MEMBER_ID);
 const role=/^\/api\/(?:session$|admin(?:\/|$)|driver(?:\/|$))/.test(p)?await staff(request,env):null;
 await seed(db);
 if(p.startsWith('/api/admin')||p.startsWith('/api/driver')||p==='/api/session'){if(!role)err('Personel şifresi geçersiz.',401);if(p.startsWith('/api/admin')&&role!=='admin')err('Bu işlem şirket yetkisi gerektirir.',403);}
 if(p==='/api/session')return json({role});
 if(p==='/api/catalog')return json({products:(await db.prepare('SELECT * FROM products WHERE active=1 ORDER BY rowid').all()).results,settings:await db.prepare("SELECT CASE WHEN setup_complete=1 THEN company ELSE '' END AS company,phone,regions,notice FROM settings WHERE id=1").first()});
 if(p==='/api/orders'&&method==='POST'){
 const member=await getMember(request,db);if(!member)err('Sipariş için müşteri hesabınıza giriş yapın.',401);
 const b=await request.json();if(!/^[0-9a-f-]{36}$/i.test(b.requestId||''))err('Sipariş anahtarı geçersiz.');
 const prior=await db.prepare('SELECT id,token,total,customer_id FROM orders WHERE request_id=?').bind(b.requestId).first();if(prior){if(prior.customer_id!==member.id)err('Sipariş anahtarı başka bir siparişe ait.',409);return json({id:prior.id,token:prior.token,total:prior.total/100});}
 const name=text(b.name,100),phone=text(b.phone,30).replace(/\D/g,''),address=text(b.address,600),region=text(b.region,100),note=text(b.note,500);
 if(name.length<2||address.length<10||!region)err('Adınızı ve açık teslimat adresinizi doldurun.');
 if(!/^(?:0?5\d{9}|905\d{9})$/.test(phone))err('Geçerli bir cep telefonu girin (05xx xxx xx xx).');
 if(!['Nakit','Kart'].includes(b.payment))err('Ödeme tercihi geçersiz.');
 const settings=await db.prepare('SELECT regions FROM settings WHERE id=1').first();if(!settings.regions.split('\n').map(s=>s.trim()).includes(region))err('Bu bölgeye teslimat yapılamıyor.');
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>30)err('Sepetiniz boş veya geçersiz.');
 const seen=new Set(),items=[];let total=0;
 for(const line of b.items){if(!Number.isInteger(line.qty)||line.qty<1||line.qty>99||seen.has(line.id))err('Ürün adedi geçersiz.');seen.add(line.id);const product=await db.prepare('SELECT * FROM products WHERE id=? AND active=1').bind(line.id).first();if(!product||product.stock<line.qty)err('Ürün stokta yok veya seçilen adet stoktan fazla.');items.push({id:product.id,name:product.name,size:product.size,qty:line.qty,price:product.price});total+=product.price*line.qty;}
 const id=crypto.randomUUID(),token=crypto.randomUUID()+crypto.randomUUID();
 const updates=items.map(i=>db.prepare('UPDATE products SET stock=CASE WHEN stock>=? AND active=1 AND price=? THEN stock-? ELSE -1 END WHERE id=?').bind(i.qty,i.price,i.qty,i.id));
 try{await db.batch([...updates,db.prepare('INSERT INTO orders (id,token,request_id,name,phone,address,region,payment,note,items,total,created_at,customer_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,token,b.requestId,name,phone,address,region,b.payment,note,JSON.stringify(items),total,new Date().toISOString(),member.id)]);}catch(e){const retry=await db.prepare('SELECT id,token,total,customer_id FROM orders WHERE request_id=?').bind(b.requestId).first();if(retry){if(retry.customer_id!==member.id)err('Sipariş anahtarı başka bir siparişe ait.',409);return json({id:retry.id,token:retry.token,total:retry.total/100});}err('Stok veya fiyat değişti. Sepetinizi yenileyip tekrar deneyin.',409);}
 return json({id,token,total:total/100},201);
 }
 if(p.startsWith('/api/track/')){const row=await db.prepare('SELECT id,status,items,total,created_at,payment FROM orders WHERE id=? AND token=?').bind(p.split('/').pop(),url.searchParams.get('token')||'').first();if(!row)err('Sipariş bulunamadı veya takip anahtarı yanlış.',404);return json(row);}
 if((p==='/api/admin/orders'||p==='/api/driver/orders')&&method==='GET'){const result=await db.prepare(role==='admin'?"SELECT * FROM orders WHERE status<>'Teslim edildi' OR id IN (SELECT id FROM orders WHERE status='Teslim edildi' ORDER BY created_at DESC LIMIT 300) ORDER BY created_at DESC":"SELECT * FROM orders WHERE driver<>'' AND status<>'Teslim edildi' ORDER BY created_at ASC").all();return json(result.results.map(({token,request_id,customer_id,...o})=>o));}
 if(/^\/api\/(admin|driver)\/orders\//.test(p)&&method==='PATCH'){
 const b=await request.json(),id=p.split('/').pop(),o=await db.prepare('SELECT * FROM orders WHERE id=?').bind(id).first();if(!o)err('Sipariş bulunamadı.',404);
 const status=b.status||o.status,driver=role==='admin'?text(b.driver??o.driver,80):o.driver;
 if(b.expectedDriver!==undefined&&b.expectedDriver!==o.driver)err('Dağıtıcı ataması değişti. Listeyi yenileyin.',409);
 if(!statuses.includes(status))err('Sipariş durumu geçersiz.');if(role==='driver'&&(!o.driver||!['Yolda','Teslim edildi'].includes(status)))err('Bu işlem dağıtıcıya açık değil.',403);
 if(status!==o.status&&statuses.indexOf(status)!==statuses.indexOf(o.status)+1)err('Sipariş durumları sırayla ilerletilmelidir.');if(['Yolda','Teslim edildi'].includes(status)&&!driver)err('Önce bir dağıtıcı atayın.');
 const result=await db.prepare('UPDATE orders SET status=?,driver=? WHERE id=? AND status=? AND driver=?').bind(status,driver,id,o.status,o.driver).run();if(!result.meta.changes)err('Sipariş güncellendi, listeyi yenileyin.',409);return json({ok:true});
 }
 if(p==='/api/admin/products'&&method==='GET')return json((await db.prepare('SELECT * FROM products ORDER BY rowid').all()).results);
 if(p==='/api/admin/products'&&method==='POST'){const b=await request.json();const id=text(b.id,80)||crypto.randomUUID(),name=text(b.name,120),size=text(b.size,80),category=text(b.category,60);if(!name||!size||!category||!Number.isSafeInteger(b.price)||b.price<0||!Number.isInteger(b.stock)||b.stock<0||b.stock>1000000)err('Ürün adı, boy, fiyat ve stok bilgilerini kontrol edin.');if(b.id){if(!Number.isInteger(b.expectedStock)||!Number.isInteger(b.expectedPrice)||!Number.isInteger(b.expectedActive))err('Ürün bilgilerini yenileyin.',409);const result=await db.prepare('UPDATE products SET name=?,category=?,size=?,price=?,stock=?,active=? WHERE id=? AND stock=? AND price=? AND active=?').bind(name,category,size,b.price,b.stock,b.active===0?0:1,id,b.expectedStock,b.expectedPrice,b.expectedActive).run();if(!result.meta.changes)err('Ürün veya stok değişti. Sayfayı yenileyip tekrar düzenleyin.',409);}else await db.prepare('INSERT INTO products (id,name,category,size,price,stock,active) VALUES (?,?,?,?,?,?,?)').bind(id,name,category,size,b.price,b.stock,b.active===0?0:1).run();return json({ok:true});}
 if(p==='/api/admin/setup'&&method==='GET'){
  const v=await db.prepare('SELECT company,authorized_name,legal_title,business_address,phone,setup_complete FROM settings WHERE id=1').first();
  return json({complete:v.setup_complete===1,company:v.company,contact:v.authorized_name,legalTitle:v.legal_title,businessAddress:v.business_address,phone:v.phone});
 }
 if(p==='/api/admin/setup'&&method==='POST'){
  const b=await request.json(),company=text(b.company,100),contact=text(b.contact,100),legalTitle=text(b.legalTitle,160),phone=text(b.phone,30),businessAddress=text(b.businessAddress,250);
  if(company.length<2||contact.length<2||legalTitle.length<2)err('Şirket adı, ticari unvan ve yetkili kişinin adı zorunludur.');
  const r=await db.prepare('UPDATE settings SET company=?, authorized_name=?, legal_title=?, phone=COALESCE(?,phone), business_address=?, setup_complete=1 WHERE id=1 AND setup_complete=0').bind(company,contact,legalTitle,phone||null,businessAddress).run();
  if(!r.meta.changes)err('Şirket kurulumu zaten tamamlandı. Şirket ayarlarından düzenleyebilirsiniz.',409);
  return json({ok:true});
 }
 if(p==='/api/admin/settings'&&method==='POST'){const b=await request.json();if(!text(b.company,100)||!text(b.regions,1000))err('Şirket adı ve en az bir hizmet bölgesi gerekli.');await db.prepare('UPDATE settings SET company=?,phone=?,regions=?,notice=?,authorized_name=COALESCE(?,authorized_name),legal_title=COALESCE(?,legal_title),business_address=COALESCE(?,business_address) WHERE id=1').bind(text(b.company,100),text(b.phone,30),text(b.regions,1000),text(b.notice,800),text(b.contact,100)||null,typeof b.legalTitle==='string'?text(b.legalTitle,160):null,typeof b.businessAddress==='string'?text(b.businessAddress,250):null).run();return json({ok:true});}
 return json({error:'İşlem bulunamadı.'},404);
}
const pagesOrigin='https://trocki59-byte.github.io';
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get('origin');
 const cors=response=>{if(origin===pagesOrigin){response.headers.set('access-control-allow-origin',pagesOrigin);response.headers.set('vary','Origin');response.headers.set('access-control-allow-methods','GET, POST, PATCH, OPTIONS');response.headers.set('access-control-allow-headers','content-type, x-staff-key, authorization');}return response};
 try{
  if(url.pathname==='/cerkezkoy-map.json' && (request.method==='GET'||request.method==='HEAD'))return new Response(request.method==='HEAD'?null:JSON.stringify(cerkezkoyMap),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public, max-age=3600','x-content-type-options':'nosniff'}});
  if(url.pathname.startsWith('/api/')){
   if(origin&&origin!==url.origin&&origin!==pagesOrigin)return json({error:'İstek kaynağı geçersiz.'},403);
   if(request.method==='OPTIONS')return cors(new Response(null,{status:204}));
   if(Number(request.headers.get('content-length')||0)>16000)return cors(json({error:'İstek çok büyük.'},413));
   return cors(await api(request,env,url));
  }
  return new Response(page,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'self'"}});
 }catch(e){return cors(json({error:e.status?e.message:'İşlem tamamlanamadı. Lütfen yeniden deneyin.'},e.status||500));}
}};
