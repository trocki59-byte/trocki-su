import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.js';
import {page} from '../worker/ui.js';
import {tenantDB} from '../worker/tenant-db.js';
import {runInNewContext} from 'node:vm';
function setup(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../drizzle/0000_platform.sql',import.meta.url),'utf8'));sqlite.prepare('INSERT INTO tenants (id,slug,root_hash,root_salt,created_at) VALUES (?,?,?,?,?)').run('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','test-firma','test','test',new Date().toISOString());const DB={prepare(sql){return {args:[],bind(...a){this.args=a;return this},async first(){return sqlite.prepare(sql).get(...this.args)||null},async all(){return {results:sqlite.prepare(sql).all(...this.args)}},async run(){const r=sqlite.prepare(sql).run(...this.args);return {meta:{changes:r.changes}}}}},async batch(list){sqlite.exec('BEGIN');try{const out=[];for(const s of list)out.push(await s.run());sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}}};return {rawDB:DB,DB:tenantDB(DB,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),ADMIN_KEY:'root-test-secret',APP_ORIGIN:'https://firma-demo.example',sqlite}}
async function call(e,path,method='GET',body,token='root-test-secret'){return worker.fetch(new Request('https://api.example/api'+path,{method,headers:{'content-type':'application/json',...(token?{'x-staff-key':token}:{})},body:body?JSON.stringify(body):undefined}),e)}
async function data(e,path,method,body,token){const r=await call(e,path,method,body,token);const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d}
async function fixture(){const e=setup();await data(e,'/company','POST',{name:'Deneme Dağıtım',phone:'02121234567',address:'Deneme merkez adresi',regions:'Merkez'});const c=await data(e,'/customers','POST',{name:'Müşteri A',phone:'05321234567',address:'Deneme Sokak No 12 Daire 4',region:'Merkez'});const b=await data(e,'/brands','POST',{name:'Deneme Su'});const p=await data(e,'/products','POST',{brand_id:b.id,name:'Damacana',size:'19 L',price:12500,stock:5});const u=await data(e,'/staff','POST',{name:'Dağıtıcı A',username:'dagitici1',role:'driver',phone:'05321234568',password:'DenemeParola123!'});return {e,c,p,u}}
const order=(c,p)=>({request_id:crypto.randomUUID(),customer_id:c.id,source:'Telefon',payment:'Nakit',items:[{product_id:p.id,qty:2}],note:'Zile basın'});
test('anonymous cannot read company data or place orders',async()=>{const e=setup();for(const path of ['/company','/customers','/products','/orders','/staff'])assert.equal((await call(e,path,'GET',null,'')).status,401);assert.equal((await call(e,'/orders','POST',{},'')).status,401)});
test('new installation has empty company and no products; company is configurable',async()=>{const e=setup();const d=await data(e,'/company');assert.equal(d.configured,0);assert.equal((await data(e,'/products')).length,0);await data(e,'/company','POST',{name:'Şirket B',phone:'02121234567',address:'Şirket adresi',regions:'Merkez\nSahil'});assert.equal((await data(e,'/company')).name,'Şirket B')});
test('manual order uses saved customer and server price, snapshots sale and prevents retries',async()=>{const {e,c,p}=await fixture();const b=order(c,p),o=await data(e,'/orders','POST',{...b,total:1});assert.equal(o.total,25000);assert.equal(o.source,'Telefon');assert.equal((await data(e,'/products'))[0].stock,3);assert.equal((await data(e,'/orders','POST',b)).id,o.id);assert.equal((await data(e,'/products'))[0].stock,3);assert.equal((await data(e,'/orders')).length,1);await data(e,'/customers','POST',{...c,name:'Yeni ad'});assert.equal((await data(e,'/orders'))[0].customer_name,'Müşteri A')});
test('invalid quantities and unknown customers cannot reduce stock',async()=>{const {e,c,p}=await fixture();for(const qty of [0,-1,1.5,99])assert.equal((await call(e,'/orders','POST',{...order(c,p),items:[{product_id:p.id,qty}]})).status,400);assert.equal((await call(e,'/orders','POST',{...order(c,p),customer_id:'unknown'})).status,404);assert.equal((await data(e,'/products'))[0].stock,5)});
test('stale product edits cannot undo sales',async()=>{const {e,c,p}=await fixture();await data(e,'/orders','POST',order(c,p));assert.equal((await call(e,'/products','POST',{...p,price:15000})).status,409);assert.equal((await data(e,'/products'))[0].stock,3)});
test('driver has own login, only sees assigned orders, cannot edit company or others orders',async()=>{const {e,c,p,u}=await fixture();const u2=await data(e,'/staff','POST',{name:'Dağıtıcı B',username:'dagitici2',role:'driver',phone:'',password:'DenemeParola456!'});const first=await data(e,'/orders','POST',order(c,p));const second=await data(e,'/orders','POST',{...order(c,p),source:'WhatsApp',items:[{product_id:p.id,qty:1}]});await data(e,'/orders/'+first.id,'PATCH',{version:0,status:'Hazırlanıyor',driver_id:u.id});await data(e,'/orders/'+second.id,'PATCH',{version:0,status:'Hazırlanıyor',driver_id:u2.id});const session=await data(e,'/login','POST',{username:'dagitici1',password:'DenemeParola123!'},'');const headers=session.token;const list=await data(e,'/orders','GET',null,headers);assert.equal(list.length,1);assert.equal(list[0].id,first.id);assert.equal((await call(e,'/company','POST',{name:'X'},headers)).status,403);assert.equal((await call(e,'/orders/'+second.id,'PATCH',{version:1,status:'Dağıtımda'},headers)).status,403);await data(e,'/orders/'+first.id,'PATCH',{version:1,status:'Dağıtımda'},headers);await data(e,'/orders/'+first.id,'PATCH',{version:2,status:'Teslim edildi'},headers);assert.equal((await data(e,'/orders','GET',null,headers))[0].status,'Teslim edildi');assert.ok(!(await data(e,'/staff'))[0].password_hash)});
test('disabled staff loses existing session immediately',async()=>{const {e,u}=await fixture();const s=await data(e,'/login','POST',{username:'dagitici1',password:'DenemeParola123!'},'');await data(e,'/staff','POST',{...u,active:0,password:''});assert.equal((await call(e,'/orders','GET',null,s.token)).status,401)});
test('independent installations never share customers',async()=>{const {e}=await fixture();assert.equal((await data(e,'/customers')).length,1);assert.equal((await data(setup(),'/customers')).length,0)});
test('Pages preflight permits its origin and blocks unrelated origins',async()=>{const e=setup();const a=await worker.fetch(new Request('https://api.example/api/company',{method:'OPTIONS',headers:{origin:'https://firma-demo.example'}}),e);assert.equal(a.status,204);assert.equal(a.headers.get('access-control-allow-origin'),'https://firma-demo.example');const b=await worker.fetch(new Request('https://api.example/api/company',{method:'POST',headers:{origin:'https://evil.example'}}),e);assert.equal(b.status,403)});
test('daily sales statistics count more than 300 completed orders',async()=>{const {e,c,p}=await fixture();const o=await data(e,'/orders','POST',order(c,p));const now=new Date().toISOString(),list=[];for(let i=0;i<305;i++)list.push(e.DB.prepare("INSERT INTO orders (id,request_id,created_by,customer_id,customer_name,phone,address,region,source,payment,note,items,total,status,created_at,delivered_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind('done'+i,crypto.randomUUID(),'root',c.id,c.name,c.phone,c.address,c.region,'Telefon','Nakit','','[]',10000,'Teslim edildi',now,now));await e.DB.batch(list);const stats=await data(e,'/stats');assert.equal(stats.today_orders,306);assert.equal(stats.today_delivered,305);assert.equal(stats.today_total,3050000);assert.equal(stats.active,1)});
test('stock changing between read and transaction cannot create an order',async()=>{const {e,c,p}=await fixture();const original=e.rawDB.batch;e.rawDB.batch=async list=>{await e.DB.prepare('UPDATE products SET stock=0,version=version+1 WHERE id=?').bind(p.id).run();return original(list)};const r=await call(e,'/orders','POST',order(c,p));assert.equal(r.status,409);assert.equal((await data(e,'/orders')).length,0);assert.equal((await data(e,'/products'))[0].stock,0)});
test('dashboard renders every KPI and sections for zero or populated stats',()=>{const source=page.slice(page.indexOf('function dashboard('),page.indexOf('function customers('));for(const today_orders of [0,1]){const el={innerHTML:''};runInNewContext(source+';dashboard(el)',{el,state:{company:{configured:1},products:[],customers:[],staff:[],user:{role:'admin'}},orders:[],stats:{today_orders,active:1,dispatched:1,today_total:25000,today_delivered:1},heading:()=>'',action:()=>'',empty:()=>'',money:n=>String(n),esc:s=>String(s),today:()=>true,date:()=>''});for(const label of ['Aktif sipariş','Dağıtımda','Bugün teslim edilen tutar','Son siparişler'])assert.ok(el.innerHTML.includes(label),label+' must remain visible')}});
test('administrator PIN is distinct from server key and only works through login',async()=>{
 const e=setup();e.ROOT_LOGIN_PIN='8642';
 assert.equal((await call(e,'/company','GET',null,'root-test-secret')).status,401);
 assert.equal((await call(e,'/company','GET',null,'8642')).status,401);
 assert.equal((await call(e,'/login','POST',{username:'yonetici',password:'root-test-secret'},'')).status,401);
 const session=await data(e,'/login','POST',{username:'yonetici',password:'8642'},'');
 assert.equal(session.user.role,'admin');assert.equal((await call(e,'/company','GET',null,session.token)).status,200);
 await data(e,'/staff','POST',{name:'Test dağıtıcı',username:'driver1',role:'driver',password:'PersonelTest123!'},session.token);
 assert.equal((await data(e,'/login','POST',{username:'driver1',password:'PersonelTest123!'},'')).user.role,'driver');
});
test('PIN attempts are limited across multiple IPs, with no concurrent bypass',async()=>{
 const e=setup();e.ROOT_LOGIN_PIN='8642';
 const login=(n,p)=>worker.fetch(new Request('https://api.example/api/login',{method:'POST',headers:{'content-type':'application/json','cf-connecting-ip':'198.51.100.'+n},body:JSON.stringify({username:'yonetici',password:p})}),e);
 const statuses=(await Promise.all(Array.from({length:9},(_,i)=>login(i+1,'7777')))).map(r=>r.status);
 assert.equal(statuses.filter(s=>s===401).length,5);assert.equal(statuses.filter(s=>s===429).length,4);
 assert.equal((await login(20,'8642')).status,429);
 e.sqlite.exec('UPDATE login_attempts SET until=0');
 assert.equal((await login(20,'8642')).status,200);
});
test('water catalog has 163 distinct products, all brands, unit price and image or illustrated fallback',()=>{
 const catalog=JSON.parse(readFileSync(new URL('../catalog/water-products.json',import.meta.url),'utf8')).products;
 assert.equal(catalog.length,163);
 assert.equal(new Set(catalog.map(p=>[p.brand,p.name,p.size].join('|'))).size,163);
 assert.equal(new Set(catalog.map(p=>p.brand)).size,13);
 assert.ok(catalog.every(p=>Number.isInteger(p.price)&&p.price>0&&p.stock===0&&(!p.photo||p.photo.startsWith('https://'))));
 const start=page.indexOf('const productPhotos='),end=page.indexOf('function products(',start);
 assert.ok(start>0&&end>start);
 const source=page.slice(start,end);
 const render=runInNewContext(source+';productPhoto',{esc:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))});
 for(const p of catalog){const html=render({...p,brand_name:p.brand});assert.ok(html.includes('Temsili görsel'));if(p.photo)assert.ok(html.includes('src="'+p.photo.replaceAll('&','&amp;')+'"'));else assert.ok(!html.includes('<img'))}
 assert.ok(!render({brand_name:'<script>',name:'Damacana',size:'19 L'}).includes('<script>'));
 assert.ok(page.slice(end,page.indexOf('function newOrder(',end)).includes('productPhoto(p)'));
});
test('four dashboard reports match KPI filters and include deliveries beyond recent list limit',async()=>{
 const {e,c,p,u}=await fixture(),now=new Date().toISOString(),old=new Date(Date.now()-3*86400000).toISOString();
 const samples=[['today-new','Yeni',now,null,12500],['old-active','Hazırlanıyor',old,null,25000],['today-dispatch','Dağıtımda',now,null,37500],['old-delivered-today','Teslim edildi',old,now,48000],['today-delivered','Teslim edildi',now,now,52000],['old-delivered','Teslim edildi',old,old,10000]];
 const list=samples.map(([id,status,created,delivered,total])=>e.DB.prepare("INSERT INTO orders (id,request_id,created_by,customer_id,customer_name,phone,address,region,source,payment,note,items,total,status,created_at,delivered_at,driver_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,crypto.randomUUID(),'root',c.id,c.name,c.phone,c.address,c.region,'Telefon','Nakit','','[]',total,status,created,delivered,u.id));
 for(let i=0;i<305;i++)list.push(e.DB.prepare("INSERT INTO orders (id,request_id,created_by,customer_id,customer_name,phone,address,region,source,payment,note,items,total,status,created_at,delivered_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind('extra'+i,crypto.randomUUID(),'root',c.id,c.name,c.phone,c.address,c.region,'Telefon','Nakit','','[]',10000,'Teslim edildi',old,now));
 await e.DB.batch(list);
 const stats=await data(e,'/stats');
 const today=await data(e,'/reports?kind=today'),active=await data(e,'/reports?kind=active'),dispatch=await data(e,'/reports?kind=dispatch'),delivered=await data(e,'/reports?kind=delivered');
 assert.equal(today.length,stats.today_orders);assert.equal(active.length,stats.active);assert.equal(dispatch.length,stats.dispatched);assert.equal(delivered.length,stats.today_delivered);
 assert.equal(delivered.reduce((n,o)=>n+o.total,0),stats.today_total);
 assert.ok(delivered.some(o=>o.id==='old-delivered-today'));assert.ok(!today.some(o=>o.id==='old-delivered-today'));assert.ok(active.some(o=>o.id==='old-active'));assert.equal(dispatch[0].id,'today-dispatch');
 assert.equal(dispatch[0].driver_name,'Dağıtıcı A');assert.ok(!delivered.some(o=>o.id==='old-delivered'));
 assert.equal((await call(e,'/reports?kind=invalid')).status,400);assert.equal((await call(e,'/reports?kind=today','GET',null,'')).status,401);
 const driver=await data(e,'/login','POST',{username:'dagitici1',password:'DenemeParola123!'},'');assert.equal((await call(e,'/reports?kind=today','GET',null,driver.token)).status,403);
});
test('all four dashboard KPI cards are accessible navigable buttons',()=>{
 const section=page.slice(page.indexOf('function dashboard('),page.indexOf('function customers('));
 for(const kind of ['today','active','dispatch','delivered'])assert.match(section,new RegExp('<button[^>]*data-nav="report-'+kind+'"'));
});
test('report body renders order details, correct total and empty explanation',()=>{
 const start=page.indexOf('function reportBody('),end=page.indexOf('async function reportView(',start);assert.ok(start>0&&end>start);
 const render=runInNewContext(page.slice(start,end)+';reportBody',{esc:s=>String(s).replaceAll('<','&lt;'),money:n=>'TL '+n,date:s=>s||'',badge:s=>s,empty:()=>'<p>Henüz sipariş yok</p>'});
 const rows=[{id:'order-1',customer_name:'Müşteri A',status:'Teslim edildi',created_at:'2026-12-13',delivered_at:'2026-12-14',total:12500,payment:'Nakit',source:'Telefon',driver_name:'Dağıtıcı A',items:'[{"qty":2,"brand_name":"Sultan Su","name":"Damacana","size":"19 L","price":6250}]'}];
 const html=render('delivered',rows);for(const t of ['Müşteri A','TL 12500','2 × Sultan Su Damacana','Dağıtıcı A','2026-12-14','Tahsilat'])assert.ok(html.includes(t),t);
 assert.ok(render('active',[]).includes('Henüz sipariş yok'));
});
test('collection is independent of delivery, uses actual method and cannot be double-counted',async()=>{
 const {e,c,p,u}=await fixture(),o=await data(e,'/orders','POST',order(c,p));
 assert.equal((await call(e,'/collections','POST',{order_id:o.id,method:'Nakit'})).status,409);
 const unpaid=await data(e,'/collections?kind=pending');assert.equal(unpaid.length,1);assert.equal(unpaid[0].status,'Yeni');assert.equal(unpaid[0].total,25000);const openStats=await data(e,'/stats');assert.equal(openStats.pending_collection_total,25000);assert.equal(openStats.today_collected_total,0);
 for(const status of ['Hazırlanıyor','Dağıtımda','Teslim edildi']){const before=(await data(e,'/orders')).find(x=>x.id===o.id);await data(e,'/orders/'+o.id,'PATCH',{status,version:before.version,driver_id:u.id})}
 let s=await data(e,'/stats');assert.equal(s.today_total,25000);assert.equal(s.today_collected_total,0);assert.equal(s.pending_collection_total,25000);
 const pending=await data(e,'/collections?kind=pending');assert.equal(pending.length,1);assert.equal(pending[0].total,25000);
 assert.equal((await call(e,'/collections','POST',{order_id:o.id,method:'Yanlış'})).status,400);
 const collected=await data(e,'/collections','POST',{order_id:o.id,method:'Kart',amount:1});
 assert.equal(collected.amount,25000);assert.equal(collected.method,'Kart');
 const repeated=await Promise.all([data(e,'/collections','POST',{order_id:o.id,method:'Kart'}),data(e,'/collections','POST',{order_id:o.id,method:'Kart'})]);assert.ok(repeated.every(x=>x.order_id===o.id));
 assert.equal((await call(e,'/collections','POST',{order_id:o.id,method:'Nakit'})).status,409);
 const today=await data(e,'/collections?kind=today'),all=await data(e,'/collections?kind=all');assert.equal(today.length,1);assert.equal(all.length,1);assert.equal(today[0].amount,25000);
 assert.equal(today[0].customer_name,c.name);assert.equal(today[0].method,'Kart');assert.equal((await data(e,'/collections?kind=pending')).length,0);
 s=await data(e,'/stats');assert.equal(s.today_total,25000);assert.equal(s.today_collected_total,25000);assert.equal(s.today_collected_count,1);assert.equal(s.pending_collection_total,0);assert.equal(s.pending_collection_count,0);
 assert.equal((await data(e,'/products'))[0].stock,3);
});
test('collections enforce role and authenticated access',async()=>{
 const {e}=await fixture();assert.equal((await call(e,'/collections?kind=today','GET',null,'')).status,401);assert.equal((await call(e,'/collections?kind=bad')).status,400);
 const d=await data(e,'/login','POST',{username:'dagitici1',password:'DenemeParola123!'},'');
 assert.equal((await call(e,'/collections?kind=all','GET',null,d.token)).status,403);assert.equal((await call(e,'/collections','POST',{order_id:'bad',method:'Kart'},d.token)).status,403);
});
test('dashboard provides separate received and pending collection controls, not delivery amount',()=>{
 const s=page.slice(page.indexOf('function dashboard('),page.indexOf('function customers('));assert.match(s,/<button[^>]*data-nav="collection-today"/);assert.match(s,/<button[^>]*data-nav="collections"/);assert.ok(s.includes('stats.today_collected_total'));assert.ok(s.includes('stats.pending_collection_total'));assert.ok(page.includes('Tahsilatı kaydet'));
});
test('pending collection cards display active order status and only enable collection after delivery',()=>{
 const start=page.indexOf('function collectionBody('),end=page.indexOf('async function collectionView(',start);assert.ok(start>0&&end>start);
 const render=runInNewContext(page.slice(start,end)+';collectionBody',{esc:s=>String(s??''),money:n=>'TL '+n,date:s=>s||'',badge:s=>s,empty:()=>''});
 const o={order_id:'test-order',customer_name:'Test',items:'[]',total:33200,payment_preference:'Nakit',created_at:'2026-12-14T11:00:00Z',delivered_at:null,driver_name:'',status:'Yeni'};
 const active=render('pending',[o]);assert.ok(active.includes('Yeni'));assert.ok(active.includes('TL 33200'));assert.ok(!active.includes('data-action="collection-record"'));assert.ok(active.includes('Teslimat tamamlanınca'));
 const done=render('pending',[{...o,status:'Teslim edildi',delivered_at:'2026-12-14T11:01:00Z'}]);assert.ok(done.includes('data-action="collection-record"'));
});
test('unassigned order may be explicitly delivered by business and then collected without driver account',async()=>{
 const {e,c,p,u}=await fixture();const o=await data(e,'/orders','POST',order(c,p));await data(e,'/orders/'+o.id,'PATCH',{status:'Hazırlanıyor',version:o.version});
 const prep=(await data(e,'/orders')).find(x=>x.id===o.id);
 assert.equal((await call(e,'/orders/'+o.id,'PATCH',{status:'Dağıtımda',version:prep.version})).status,400);
 assert.equal((await call(e,'/orders/'+o.id,'PATCH',{status:'Teslim edildi',version:prep.version})).status,400);
 assert.equal((await call(e,'/orders/'+o.id,'PATCH',{status:'Teslim edildi',self_delivery:true,version:prep.version-1})).status,409);
 const driver=await data(e,'/login','POST',{username:'dagitici1',password:'DenemeParola123!'},'');
 assert.equal((await call(e,'/orders/'+o.id,'PATCH',{status:'Teslim edildi',self_delivery:true,version:prep.version},driver.token)).status,403);
 await data(e,'/orders/'+o.id,'PATCH',{status:'Teslim edildi',self_delivery:true,version:prep.version});
 const delivered=(await data(e,'/orders')).find(x=>x.id===o.id);assert.equal(delivered.status,'Teslim edildi');assert.equal(delivered.driver_name,'İşletme teslimatı');assert.ok(delivered.delivered_at);
 const pending=await data(e,'/collections?kind=pending');assert.equal(pending[0].status,'Teslim edildi');assert.equal(pending[0].driver_name,'İşletme teslimatı');assert.equal((await data(e,'/stats')).today_collected_total,0);
 await data(e,'/collections','POST',{order_id:o.id,method:'Nakit'});assert.equal((await data(e,'/stats')).today_collected_total,o.total);
 const assigned=await data(e,'/orders','POST',{...order(c,p),items:[{product_id:p.id,qty:1}]});await data(e,'/orders/'+assigned.id,'PATCH',{status:'Hazırlanıyor',driver_id:u.id,version:assigned.version});const a=(await data(e,'/orders')).find(x=>x.id===assigned.id);assert.equal((await call(e,'/orders/'+a.id,'PATCH',{status:'Teslim edildi',self_delivery:true,version:a.version})).status,409);
});
const memberPayload=(name,phone)=>({first_name:name,last_name:'Deneme',phone,address:'Deneme Mahallesi, Test Sokak No 12',region:'Merkez',password:'SuDeneme123!'});
async function customerCall(e,path,method='GET',body,token=''){return worker.fetch(new Request('https://api.example/api/customer'+path,{method,headers:{'content-type':'application/json',...(token?{'x-customer-key':token}:{})},body:body?JSON.stringify(body):undefined}),e)}
async function customerData(e,path,method,body,token){const r=await customerCall(e,path,method,body,token);const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d}
test('separate customer members order from the live catalog and issue persistent company notifications',async()=>{
 const {e,p}=await fixture();const cat=await customerData(e,'/catalog');assert.equal(cat.company.name,'Deneme Dağıtım');assert.equal(cat.products[0].id,p.id);assert.equal(cat.products[0].available,1);assert.ok(!('stock' in cat.products[0]));assert.ok(!('version' in cat.products[0]));
 const a=await customerData(e,'/signup','POST',memberPayload('Birinci','05321110001'));const b=await customerData(e,'/signup','POST',memberPayload('İkinci','05321110002'));assert.notEqual(a.token,b.token);
 assert.equal((await customerCall(e,'/signup','POST',memberPayload('Başka','05321110001'))).status,409);
 assert.equal((await customerCall(e,'/login','POST',{phone:'05321110001',password:'wrong-password'})).status,401);
 const login=await customerData(e,'/login','POST',{phone:'05321110001',password:'SuDeneme123!'});assert.equal(login.member.first_name,'Birinci');assert.ok(!('password_hash' in login.member));
 assert.equal((await customerCall(e,'/orders','GET',null,'')).status,401);
 assert.equal((await call(e,'/orders','GET',null,a.token)).status,401);
 const req={request_id:crypto.randomUUID(),payment:'Nakit',items:[{product_id:p.id,qty:2,price:1}],customer_id:b.member.customer_id,source:'WhatsApp'};
 const orderA=await customerData(e,'/orders','POST',req,a.token);assert.equal(orderA.total,25000);assert.equal(orderA.status,'Yeni');
 const duplicate=await customerData(e,'/orders','POST',req,a.token);assert.equal(duplicate.id,orderA.id);
 const hist=await customerData(e,'/orders','GET',null,a.token);assert.equal(hist.length,1);assert.equal(hist[0].id,orderA.id);assert.ok(!('phone' in hist[0]));assert.ok(!('created_by' in hist[0]));
 assert.equal((await customerData(e,'/orders','GET',null,b.token)).length,0);
 assert.equal((await customerCall(e,'/orders','POST',{...req,request_id:crypto.randomUUID(),items:[{product_id:p.id,qty:999}]},b.token)).status,400);
 const companyOrders=await data(e,'/orders');assert.equal(companyOrders.length,1);assert.equal(companyOrders[0].id,orderA.id);assert.equal(companyOrders[0].channel,'Online');assert.equal(companyOrders[0].customer_name,'Birinci Deneme');assert.equal((await data(e,'/products'))[0].stock,3);
 const notifications=await data(e,'/notifications');assert.equal(notifications.count,1);assert.equal(notifications.orders[0].id,orderA.id);
 assert.equal((await call(e,'/notifications','GET',null,a.token)).status,401);
 await data(e,'/notifications/read','POST',{order_id:orderA.id});assert.equal((await data(e,'/notifications')).count,0);assert.equal((await data(e,'/orders')).length,1);
 await customerData(e,'/logout','POST',{},a.token);assert.equal((await customerCall(e,'/orders','GET',null,a.token)).status,401);
});
test('customer signup requires real fields, service region and private credentials; manual customer does not grant member access',async()=>{
 const {e,c}=await fixture();
 assert.equal((await customerCall(e,'/signup','POST',{...memberPayload('A','05321112222'),first_name:''})).status,400);
 assert.equal((await customerCall(e,'/signup','POST',{...memberPayload('Deneme','05321112222'),region:'Hizmet dışı'})).status,400);
 assert.equal((await customerCall(e,'/signup','POST',{...memberPayload('Deneme','05321112222'),password:'1234'})).status,400);
 const m=await customerData(e,'/signup','POST',{...memberPayload('Müşteri','05321112222'),phone:c.phone});
 assert.notEqual(m.member.customer_id,c.id);assert.equal((await customerData(e,'/orders','GET',null,m.token)).length,0);
 const updated=await customerData(e,'/me','PATCH',{first_name:'Müşteri',last_name:'Yeni',address:'Yeni Sokak No 22 Kat 1',region:'Merkez'},m.token);assert.equal(updated.address,'Yeni Sokak No 22 Kat 1');assert.equal(updated.phone,c.phone);
});
test('customer app and API are separate, browser assets and cross-origin requests are supported',async()=>{
 const e=setup();
 const pageResponse=await worker.fetch(new Request('https://api.example/musteri/'),e),html=await pageResponse.text();
 assert.equal(pageResponse.status,200);assert.ok(html.includes('Suyunuz kapınızda.'));assert.ok(html.includes('Üye ol'));assert.ok(html.includes('Sipariş ver'));assert.ok(html.includes('Siparişlerim'));assert.ok(html.includes('manifest.webmanifest'));
 assert.ok(!html.includes('Çalışma alanınıza giriş'));assert.ok(html.includes('Sultan Su|'));
 const manifest=await worker.fetch(new Request('https://api.example/musteri/manifest.webmanifest'),e);assert.equal((await manifest.json()).display,'standalone');
 const cors=await worker.fetch(new Request('https://api.example/api/customer/orders',{method:'OPTIONS',headers:{origin:'https://firma-demo.example','access-control-request-headers':'x-customer-key'}}),e);assert.match(cors.headers.get('access-control-allow-headers'),/x-customer-key/);
 assert.ok(page.includes('Bildirimler'));assert.ok(page.includes('setInterval(()=>pollNotifications(),12000)'));assert.ok(page.includes('data-action="notification-read"'));assert.ok(page.includes('<option>Online</option>'));
});
test('customer checkout rejects a stale displayed total and stock remains unchanged; online source survives report',async()=>{
 const {e,p}=await fixture(),m=await customerData(e,'/signup','POST',memberPayload('Üye','05321115555'));
 const req={request_id:crypto.randomUUID(),payment:'Nakit',items:[{product_id:p.id,qty:1}],expected_total:100};
 assert.equal((await customerCall(e,'/orders','POST',req,m.token)).status,409);assert.equal((await data(e,'/products'))[0].stock,5);assert.equal((await data(e,'/notifications')).count,0);
 await customerData(e,'/orders','POST',{...req,expected_total:12500},m.token);
 assert.equal((await data(e,'/reports?kind=today'))[0].channel,'Online');assert.equal((await data(e,'/notifications')).count,1);
 assert.equal((await call(e,'/notifications','GET',null,m.token)).status,401);
});
test('customer script is scoped to avoid protected browser globals and starts loading',async()=>{
 const {customerPage}=await import('../worker/customer-ui.js');const source=customerPage.match(/<script>([\s\S]*?)<\/script>/)[1];
 const sandbox={document:{querySelector:()=>({content:'',innerHTML:''}),addEventListener:()=>{}},localStorage:{getItem:()=>null},sessionStorage:{getItem:()=>null},crypto,fetch:()=>new Promise(()=>{})};
 for(const key of ['top','screen','history'])Object.defineProperty(sandbox,key,{value:{},writable:false,configurable:false});
 assert.doesNotThrow(()=>runInNewContext(source,sandbox));
});
