import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import platform,{managerPage,memberPage,pwaManifest,pwaPage} from '../worker/platform.js';
import {tenantDB,scopeSQL} from '../worker/tenant-db.js';
const setup=()=>{const sqlite=new DatabaseSync(':memory:');sqlite.exec('PRAGMA foreign_keys=ON');sqlite.exec(readFileSync(new URL('../drizzle/0000_platform.sql',import.meta.url),'utf8'));sqlite.exec(readFileSync(new URL('../drizzle/0001_finance.sql',import.meta.url),'utf8'));const DB={prepare(sql){return {sql,args:[],bind(...a){this.args=a;return this},async first(){return sqlite.prepare(sql).get(...this.args)||null},async all(){return {results:sqlite.prepare(sql).all(...this.args)}},async run(){let r=sqlite.prepare(sql).run(...this.args);return {meta:{changes:r.changes}}}}},async batch(stmts){sqlite.exec('BEGIN');try{const out=stmts.map(s=>({meta:{changes:sqlite.prepare(s.sql).run(...s.args).changes}}));sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}}};return {DB,sqlite}}
const req=(e,path,method='GET',body,token='',customer=false,origin='')=>platform.fetch(new Request('https://platform.example'+path,{method,headers:{'content-type':'application/json',...(token?{[customer?'x-customer-key':'x-staff-key']:token}:{}),...(origin?{origin}:{})},body:body?JSON.stringify(body):undefined}),e)
async function api(e,path,method,body,token,customer){const r=await req(e,path,method,body,token,customer);const d=await r.json();assert.ok(r.ok,JSON.stringify({path,status:r.status,d}));return d}
const reg=(slug,name,password,seed=false)=>({slug,name,password,seed,phone:'02121234567',address:'Örnek İşletme Adresi',regions:'Merkez\nSahil'});
const create=async(e,slug,name,pass,seed=false)=>api(e,'/api/platform/register','POST',reg(slug,name,pass,seed));
const tenant=(s,path)=>'/t/'+s+'/api'+path;
const login=(e,s,password)=>api(e,tenant(s,'/login'),'POST',{username:'yonetici',password});
test('self-registration creates two independent company workspaces and optional catalog automatically',async()=>{
 const e=setup(),a=await create(e,'test-firma-a','Firma A Su','FirmaA!123',true),b=await create(e,'test-firma-b','Firma B Su','FirmaB!456');
 assert.equal(a.seeded,163);assert.equal(b.seeded,0);assert.ok(!('root_hash'in a));
 assert.equal((await req(e,'/api/platform/register','POST',reg('test-firma-a','Başka','Deneme1234'))).status,409);
 const ka=(await login(e,a.slug,'FirmaA!123')).token,kb=(await login(e,b.slug,'FirmaB!456')).token;
 assert.equal((await req(e,tenant(a.slug,'/login'),'POST',{username:'yonetici',password:'FirmaB!456'})).status,401);
 assert.equal((await req(e,tenant(b.slug,'/company'),'GET',null,ka)).status,401);
 const pa=await api(e,tenant(a.slug,'/products'),'GET',null,ka),pb=await api(e,tenant(b.slug,'/products'),'GET',null,kb);
 assert.equal(pa.length,163);assert.equal(pb.length,0);assert.ok(pa.every(p=>p.stock===10));assert.ok(!('tenant_id' in pa[0]));
 const ca=await api(e,tenant(a.slug,'/customer/catalog')),cb=await api(e,tenant(b.slug,'/customer/catalog'));assert.equal(ca.company.name,'Firma A Su');assert.equal(cb.company.name,'Firma B Su');
 assert.equal((await api(e,'/api/platform/lookup?firma=test-firma-a')).name,'Firma A Su');
 assert.equal((await req(e,'/api/platform/lookup?firma=missing')).status,404);
 assert.equal(e.sqlite.prepare('SELECT COUNT(*) AS n FROM tenants').get().n,2);
});
test('cross-tenant customer, products, staff, orders, notification and collection boundaries are enforced',async()=>{
 const e=setup();const a='abc-su',b='xyz-su';await create(e,a,'ABC Su','FirmaA!123');await create(e,b,'XYZ Su','FirmaB!456');
 const ka=(await login(e,a,'FirmaA!123')).token,kb=(await login(e,b,'FirmaB!456')).token;
 const ba=await api(e,tenant(a,'/brands'),'POST',{name:'Sultan Su'},ka),bb=await api(e,tenant(b,'/brands'),'POST',{name:'Sultan Su'},kb);assert.notEqual(ba.id,bb.id);
 const pa=await api(e,tenant(a,'/products'),'POST',{brand_id:ba.id,name:'Damacana',size:'19 L',price:15000,stock:5},ka);
 const pb=await api(e,tenant(b,'/products'),'POST',{brand_id:bb.id,name:'Damacana',size:'19 L',price:18500,stock:6},kb);
 assert.equal((await req(e,tenant(b,'/products'),'POST',{id:pa.id,version:pa.version,brand_id:bb.id,name:pa.name,size:pa.size,price:1,stock:99},kb)).status,409);
 const input={first_name:'Test',last_name:'Müşteri',phone:'05321110000',address:'Test Sokak No 12 Daire 4',region:'Merkez',password:'Musteri123!'};const ma=await api(e,tenant(a,'/customer/signup'),'POST',input),mb=await api(e,tenant(b,'/customer/signup'),'POST',input);
 assert.notEqual(ma.member.customer_id,mb.member.customer_id);assert.equal((await req(e,tenant(b,'/customer/orders'),'GET',null,ma.token,true)).status,401);
 const oa=await api(e,tenant(a,'/customer/orders'),'POST',{request_id:crypto.randomUUID(),payment:'Nakit',items:[{product_id:pa.id,qty:2}]},ma.token,true);
 assert.equal((await req(e,tenant(b,'/customer/orders'),'POST',{request_id:crypto.randomUUID(),payment:'Nakit',items:[{product_id:pa.id,qty:1}]},mb.token,true)).status,400);
 assert.equal((await api(e,tenant(a,'/notifications'),'GET',null,ka)).count,1);assert.equal((await api(e,tenant(b,'/notifications'),'GET',null,kb)).count,0);
 assert.equal((await api(e,tenant(b,'/orders'),'GET',null,kb)).length,0);
 assert.equal((await api(e,tenant(a,'/orders'),'GET',null,ka))[0].id,oa.id);
 assert.equal((await req(e,tenant(b,'/orders/'+oa.id),'PATCH',{status:'Teslim edildi',self_delivery:true,version:0},kb)).status,404);
 assert.equal((await api(e,tenant(b,'/products'),'GET',null,kb))[0].stock,6);
 assert.equal((await api(e,tenant(a,'/products'),'GET',null,ka))[0].stock,3);
 assert.equal((await api(e,tenant(a,'/collections?kind=pending'),'GET',null,ka))[0].total,30000);
 assert.equal((await api(e,tenant(b,'/collections?kind=pending'),'GET',null,kb)).length,0);
 await api(e,tenant(a,'/orders/'+oa.id),'PATCH',{status:'Teslim edildi',self_delivery:true,version:0},ka);
 await api(e,tenant(a,'/collections'),'POST',{order_id:oa.id,method:'Nakit'},ka);
 assert.equal((await api(e,tenant(a,'/stats'),'GET',null,ka)).today_collected_total,30000);assert.equal((await api(e,tenant(b,'/stats'),'GET',null,kb)).today_collected_total,0);
 await api(e,tenant(b,'/notifications/read'),'POST',{all:true},kb);assert.equal((await api(e,tenant(a,'/notifications'),'GET',null,ka)).count,1);
 assert.equal((await api(e,tenant(b,'/customer/orders'),'GET',null,mb.token,true)).length,0);assert.equal((await api(e,tenant(a,'/customer/orders'),'GET',null,ma.token,true))[0].status,'Teslim edildi');
});
test('missing or invalid firm never reaches existing company storage, scoped SQL rejects unscoped commands',async()=>{
 const e=setup();assert.equal((await req(e,'/t/nonexist/api/customer/catalog')).status,404);assert.equal((await req(e,'/api/orders')).status,404);
 assert.throws(()=>scopeSQL('SELECT * FROM tenants','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'));assert.throws(()=>scopeSQL('SELECT * FROM orders','invalid'));assert.throws(()=>scopeSQL('UPDATE orders SET status=?','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'));
 assert.ok(managerPage.includes("'trocki-platform-token:'+firmaCode"));assert.ok(memberPage.includes("'trocki-platform-customer-token:'+firmaCode"));assert.ok(managerPage.includes("+'/t/'+encodeURIComponent(firmaCode)"));
});
test('15-day trial preserves data and requires firm-specific activation',async()=>{
 const {createHmac}=await import('node:crypto');
 const e=setup();e.LICENSE_SIGNING_KEY='test-key-only-immutable-not-production-0123456789';
 const a='trial-firma-a',b='trial-firma-b';await create(e,a,'Trial firma A','TrialRecoveryA1234');await create(e,b,'Trial firma B','TrialRecoveryB1234');
 const ka=(await login(e,a,'TrialRecoveryA1234')).token;
 assert.equal((await api(e,tenant(a,'/license'))).days_left,15);
 await api(e,tenant(a,'/brands'),'POST',{name:'Kalıcı Marka'},ka);
 e.sqlite.prepare('UPDATE tenants SET created_at=? WHERE slug=?').run(new Date(Date.now()-15*86400000-1000).toISOString(),a);
 assert.equal((await req(e,tenant(a,'/brands'),'GET',null,ka)).status,402);
 assert.equal((await req(e,tenant(a,'/brands'),'POST',{name:'Bloke'},ka)).status,402);
 assert.equal((await req(e,tenant(a,'/license/activate'),'POST',{code:'a'.repeat(64)},ka)).status,403);
 const sign=s=>createHmac('sha256',e.LICENSE_SIGNING_KEY).update('trocki-su-license-v1:'+s).digest('hex');
 assert.equal((await req(e,tenant(a,'/license/activate'),'POST',{code:sign(b)},ka)).status,403);
 assert.equal((await req(e,tenant(a,'/license/activate'),'POST',{code:sign(a)})).status,401);
 assert.equal((await api(e,tenant(a,'/license/activate'),'POST',{code:sign(a)},ka)).paid,true);
 assert.equal((await api(e,tenant(a,'/brands'),'GET',null,ka))[0].name,'Kalıcı Marka');
 assert.equal((await api(e,tenant(b,'/license'))).paid,false);
});

test('multiple legitimate trial registrations are allowed and duplicates do not consume quota',async()=>{
 const e=setup();
 for(let i=0;i<8;i++)await create(e,'shared-ip-'+i,'Deneme '+i,'PrivateRecovery1234');
 for(let i=0;i<45;i++)assert.equal((await req(e,'/api/platform/register','POST',reg('shared-ip-0','Tekrar','PrivateRecovery1234'))).status,409);
 await create(e,'shared-ip-new','Yeni deneme','PrivateRecovery1234');
 assert.equal(e.sqlite.prepare("SELECT count FROM platform_limits WHERE id NOT LIKE 'license-%'").get().count,9);
});

test('trial catalog starts with 10 and bulk initialization is tenant-bound, admin-only and preserves positive stock',async()=>{
 const e=setup();const a='stok-test-a',b='stok-test-b';await create(e,a,'A Su','Password12345',true);await create(e,b,'B Su','Password12346',true);
 const ka=(await login(e,a,'Password12345')).token,kb=(await login(e,b,'Password12346')).token;
 const pa=await api(e,tenant(a,'/products'),'GET',null,ka);
 assert.equal(pa.length,163);assert.ok(pa.every(p=>p.stock===10));
 const row=pa[0];const firm=e.sqlite.prepare('SELECT id FROM tenants WHERE slug=?').get(a);
 e.sqlite.prepare('UPDATE products SET stock=0 WHERE tenant_id=? AND id=?').run(firm.id,row.id);
 assert.equal((await req(e,tenant(a,'/stock/initialize'),'POST',{})).status,401);
 assert.equal((await req(e,tenant(a,'/stock/initialize'),'POST',{},kb)).status,401);
 assert.equal((await api(e,tenant(a,'/stock/initialize'),'POST',{},ka)).updated,1);
 assert.equal((await api(e,tenant(a,'/stock/initialize'),'POST',{},ka)).updated,0);
 assert.ok((await api(e,tenant(b,'/products'),'GET',null,kb)).every(p=>p.stock===10));
 assert.ok(managerPage.includes('Boş stokları 10 yap'));
});

test('customer link is visible in manager panel; customer membership does not need a separate license',async()=>{
 const e=setup();const a='customer-link-demo';await create(e,a,'Link Su','Recovery123456',true);
 assert.ok(managerPage.includes('Müşteri sipariş bağlantınız'));assert.ok(managerPage.includes('Müşteri linkini kopyala'));assert.ok(managerPage.includes("new URL('../musteri/?firma='"));
 const cat=await api(e,tenant(a,'/customer/catalog'));assert.equal(cat.products.length,163);assert.ok(cat.products.every(p=>p.available));
 e.sqlite.prepare('UPDATE tenants SET created_at=? WHERE slug=?').run(new Date(Date.now()-16*86400000).toISOString(),a);
 assert.equal((await req(e,tenant(a,'/customer/catalog'))).status,200);
 assert.equal((await req(e,tenant(a,'/customer/orders'),'POST',{})).status,409);
});

test('installable company and customer manifests have independent firm-scoped start URLs and icons',async()=>{
 const slug='pwa-firma-a',a=pwaManifest('sirket',slug,true),b=pwaManifest('musteri',slug,true);
 assert.notEqual(a.id,b.id);assert.equal(a.start_url,'https://trocki59-byte.github.io/trocki-su/firmalar/sirket/?firma=pwa-firma-a');assert.equal(b.start_url,'https://trocki59-byte.github.io/trocki-su/firmalar/musteri/?firma=pwa-firma-a');
 assert.deepEqual(a.icons.map(i=>i.sizes),['192x192','512x512']);assert.equal(b.display,'standalone');assert.ok(pwaPage(managerPage,'sirket').includes('Uygulamayı yükle'));assert.ok(pwaPage(memberPage,'musteri').includes('Uygulamayı yükle'));
 const e=setup(),r=await req(e,'/app-manifest?role=sirket&firma=pwa-firma-a&entry=pages');assert.equal(r.status,200);assert.equal((await r.json()).id,a.id);
 assert.equal((await req(e,'/musteri/sw.js')).status,200);assert.equal((await req(e,'/app-manifest?role=wrong&firma=pwa-firma-a')).status,400)
});

test('saved firm resumes from platform page instead of restarting a trial',async()=>{
 const {platformPage}=await import('../worker/platform-home.js');const {runInNewContext}=await import('node:vm');
 const startup=[...platformPage.matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
 const simulate=(entries,query='')=>{let target='';const m=new Map(Object.entries(entries));const storage={getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),key:i=>[...m.keys()][i],get length(){return m.size}};runInNewContext(startup,{URL,URLSearchParams,localStorage:storage,sessionStorage:{getItem:()=>null},location:{href:'https://trocki59-byte.github.io/trocki-su/firmalar/'+query,search:query,replace:u=>target=u}});return target};
 const saved={'trocki-last-firma':'firma-test','trocki-device-recovery:firma-test':'device-secret'};
 assert.equal(simulate(saved),'https://trocki59-byte.github.io/trocki-su/firmalar/sirket/?firma=firma-test');
 assert.equal(simulate({'trocki-device-recovery:firma-test':'device-secret'}),'https://trocki59-byte.github.io/trocki-su/firmalar/sirket/?firma=firma-test');
 assert.equal(simulate(saved,'?yeni=1'),'');assert.equal(simulate(saved,'?cikis=1'),'');assert.equal(simulate({'trocki-last-firma':'firma-test'}),'');
 assert.ok(managerPage.includes("location.assign('../?cikis=1')"));assert.ok(managerPage.includes('../?yeni=1'));
});

test('accounting stays in tenant, posts purchase once and keeps manual bank receipts out of cash',async()=>{
 const e=setup(),s='account-su',t='isolated-su';await create(e,s,'Firma A','TestingAcctA123',true);await create(e,t,'Firma B','TestingAcctB123');
 const k=(await login(e,s,'TestingAcctA123')).token,l=(await login(e,t,'TestingAcctB123')).token;
 const send=(p,m,b)=>api(e,tenant(s,'/finance/'+p),m,b,k);
 const v=await send('suppliers','POST',{name:'Kaynak Suları'});
 const [p]=await api(e,tenant(s,'/products'),'GET',null,k);
 const inv=await send('invoices','POST',{kind:'purchase',party_id:v.id,number:'A-1',lines:[{product_id:p.id,qty:2,price:10000,discounts:[1000,500,200],vat:0}]});
 assert.equal(inv.total,16758);
 const stock=async()=> (await api(e,tenant(s,'/products'),'GET',null,k)).find(x=>x.id===p.id).stock;
 assert.equal(await stock(),10);
 await send('post','POST',{id:inv.id}); await send('post','POST',{id:inv.id});
 assert.equal(await stock(),12);
 const account=await send('accounts','POST',{name:'İşletme hesabı'});
 await send('movements','POST',{direction:'in',method:'Havale',amount:1000,account_id:account.id,note:'Test',request_id:crypto.randomUUID()});
 const report=await send('movements','GET');assert.equal(report.balance.Nakit,0);assert.equal(report.balance.Havale,1000);
 assert.deepEqual(await api(e,tenant(t,'/finance/suppliers'),'GET',null,l),[]);
 assert.equal((await req(e,tenant(t,'/finance/post'),'POST',{id:inv.id},l)).status,404);
});

test('order invoice preserves stock and bank collection is counted once; independent shortage rolls back',async()=>{
 const e=setup(),s='fin-order-su';await create(e,s,'Finance Order','TestingAcctC123',true);
 const k=(await login(e,s,'TestingAcctC123')).token;
 const f=(p,b)=>req(e,tenant(s,'/finance/'+p),b?'POST':'GET',b,k);
 const send=(p,b)=>api(e,tenant(s,'/finance/'+p),b?'POST':'GET',b,k);
 const [p]=await api(e,tenant(s,'/products'),'GET',null,k);
 const member=await api(e,tenant(s,'/customer/signup'),'POST',{first_name:'Örnek',last_name:'Kişi',phone:'05321110005',address:'Test Sokak 12',region:'Merkez',password:'SampleAcctA123'});
 const order=await api(e,tenant(s,'/customer/orders'),'POST',{request_id:crypto.randomUUID(),payment:'Nakit',items:[{product_id:p.id,qty:2}]},member.token,true);
 const stock=async()=> (await api(e,tenant(s,'/products'),'GET',null,k)).find(x=>x.id===p.id).stock;
 const inv=await send('invoices',{kind:'sale',party_id:member.member.customer_id,order_id:order.id,number:'S-42'});
 await send('post',{id:inv.id});assert.equal(await stock(),8);
 const account=await send('accounts',{name:'Banka'});
 const move={direction:'in',method:'Havale',account_id:account.id,invoice_id:inv.id,amount:inv.total,request_id:crypto.randomUUID()};
 assert.equal((await f('movements',move)).status,409);
 await api(e,tenant(s,'/orders/'+order.id),'PATCH',{status:'Teslim edildi',self_delivery:true,version:0},k);
 assert.equal((await send('movements',move)).id,(await send('movements',move)).id);
 assert.equal((await f('movements',{...move,request_id:crypto.randomUUID()})).status,409);
 const {balance,records}=await send('movements');assert.equal(balance.Havale,inv.total);assert.equal(balance.Nakit,0);assert.equal(records.length,1);
 assert.equal((await send('invoices'))[0].paid,inv.total);
 assert.equal((await req(e,tenant(s,'/collections'),'POST',{order_id:order.id,method:'Nakit'},k)).status,409);
 const draft=await send('invoices',{kind:'sale',party_id:member.member.customer_id,number:'S-43',lines:[{product_id:p.id,qty:9,price:10000,discounts:[0,0,0]}]});
 assert.equal((await f('post',{id:draft.id})).status,409);assert.equal(await stock(),8);
 await send('discard',{id:draft.id});assert.equal((await send('invoices')).length,1);
});
