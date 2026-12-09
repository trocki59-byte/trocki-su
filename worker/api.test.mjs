import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from './index.js';
function setup(){const db=new DatabaseSync(':memory:');for(const f of ['0000_init','0001_customer_members','0002_company_setup','0003_company_profile'])db.exec(readFileSync(new URL('../drizzle/'+f+'.sql',import.meta.url),'utf8'));return {DB:{prepare(sql){return {bind(...args){this.args=args;return this},async all(){return {results:db.prepare(sql).all(...(this.args||[]))}},async first(){return db.prepare(sql).get(...(this.args||[]))||null},async run(){const r=db.prepare(sql).run(...(this.args||[]));return {meta:{changes:r.changes}}}}},async batch(stmts){db.exec('BEGIN');try{const r=[];for(const s of stmts)r.push(await s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}},ADMIN_KEY:'admin-secret',DRIVER_KEY:'driver-secret'};}
async function req(env,path,method='GET',body,key,member){return worker.fetch(new Request('https://test.local'+path,{method,headers:{'content-type':'application/json',...(key?{'x-staff-key':key}:{}),...(member||env.testMember?{authorization:'Bearer '+(member||env.testMember)}:{})},body:body?JSON.stringify(body):undefined}),env)}
async function memberSetup(){const e=setup();const r=await req(e,'/api/member/signup','POST',{username:'sample',secret:'d'.repeat(64)});assert.equal(r.status,201);e.testMember=(await r.json()).token;return e;}
const order={name:'Deneme Müşterisi',phone:'05321234567',address:'Deneme Mahallesi No 12 Daire 3',region:'Merkez',payment:'Nakit',items:[{id:'p19',qty:2}],requestId:'11111111-1111-4111-8111-111111111111'};
test('protected APIs reject anonymous and driver admin writes',async()=>{const e=setup();assert.equal((await req(e,'/api/admin/orders')).status,401);assert.equal((await req(e,'/api/admin/products','POST',{},'driver-secret')).status,403)});
test('catalog and order totals use server prices, retry is idempotent, token protects tracking',async()=>{const e=await memberSetup();const r=await req(e,'/api/orders','POST',{...order,total:1});assert.equal(r.status,201);const a=await r.json();assert.equal(a.total,200);assert.equal((await (await req(e,'/api/orders','POST',order)).json()).id,a.id);assert.equal((await req(e,'/api/track/'+a.id+'?token=wrong')).status,404);assert.equal((await req(e,'/api/track/'+a.id+'?token='+a.token)).status,200);const list=await (await req(e,'/api/admin/orders','GET',null,'admin-secret')).json();assert.equal(list.length,1)});
test('rejects malformed phone, empty basket, fractional qty and stock shortage',async()=>{const e=await memberSetup();for(const patch of [{phone:'123'},{items:[]},{items:[{id:'p19',qty:1.5}]},{items:[{id:'p19',qty:999}]}])assert.equal((await req(e,'/api/orders','POST',{...order,...patch})).status,400)});
test('staff can assign then driver follows state machine',async()=>{const e=await memberSetup();const a=await (await req(e,'/api/orders','POST',order)).json();assert.equal((await req(e,'/api/admin/orders/'+a.id,'PATCH',{driver:'Dağıtıcı 1',status:'Hazırlanıyor'},'admin-secret')).status,200);assert.equal((await req(e,'/api/driver/orders/'+a.id,'PATCH',{status:'Teslim edildi'},'driver-secret')).status,400);assert.equal((await req(e,'/api/driver/orders/'+a.id,'PATCH',{status:'Yolda'},'driver-secret')).status,200);assert.equal((await req(e,'/api/driver/orders/'+a.id,'PATCH',{status:'Teslim edildi'},'driver-secret')).status,200)});
test('stale product form cannot restore sold stock',async()=>{const e=await memberSetup();const d=await (await req(e,'/api/catalog')).json(),p=d.products[0];await req(e,'/api/orders','POST',order);const r=await req(e,'/api/admin/products','POST',{...p,price:11000,expectedStock:p.stock,expectedPrice:p.price,expectedActive:p.active},'admin-secret');assert.equal(r.status,409);const fresh=await (await req(e,'/api/catalog')).json();assert.equal(fresh.products[0].stock,98)});
test('stale driver assignment is rejected',async()=>{const e=await memberSetup();const a=await (await req(e,'/api/orders','POST',order)).json();await req(e,'/api/admin/orders/'+a.id,'PATCH',{driver:'Ali',status:'Hazırlanıyor'},'admin-secret');const r=await req(e,'/api/admin/orders/'+a.id,'PATCH',{driver:'Veli',expectedDriver:'',status:'Hazırlanıyor'},'admin-secret');assert.equal(r.status,409)});
test('active orders are retained beyond 300 newer delivered records',async()=>{const e=await memberSetup();const a=await (await req(e,'/api/orders','POST',order)).json();const inserts=[];for(let i=0;i<301;i++)inserts.push(e.DB.prepare("INSERT INTO orders (id,token,request_id,name,phone,address,region,payment,note,items,total,status,driver,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind('done'+i,'token','r'+i,'Test','05321234567','Test adresi','Merkez','Nakit','','[]',100,'Teslim edildi','Ali','2099-01-01'));await e.DB.batch(inserts);const list=await (await req(e,'/api/admin/orders','GET',null,'admin-secret')).json();assert.ok(list.some(o=>o.id===a.id))});
test('new orders require membership; account history returns only its own data',async()=>{
 const e=setup();
 assert.equal((await req(e,'/api/orders','POST',order)).status,401);
 const enroll=async(name,secret)=>{
  const r=await req(e,'/api/member/signup','POST',{username:name,secret});
  assert.equal(r.status,201);return r.json();
 };
 const a=await enroll('testmusteri','a'.repeat(64)),b=await enroll('ikincimusteri','b'.repeat(64));
 const created=await req(e,'/api/orders','POST',order,null,a.token);assert.equal(created.status,201);
 assert.equal((await req(e,'/api/orders','POST',order,null,b.token)).status,409);
 const mine=await (await req(e,'/api/member/account','GET',null,null,a.token)).json();
 const other=await (await req(e,'/api/member/account','GET',null,null,b.token)).json();
 assert.equal(mine.profile.phone,order.phone);assert.equal(mine.profile.address,order.address);
 assert.equal(mine.orders.length,1);assert.equal(other.orders.length,0);assert.equal(other.profile,null);
 assert.equal((await req(e,'/api/member/logout','POST',{},null,a.token)).status,200);
 assert.equal((await req(e,'/api/member/account','GET',null,null,a.token)).status,401);
});
test('account recovery rotates codes, revokes older sessions and changes the login credentials',async()=>{
 const e=setup(),username='yenileme';
 const post=(p,b)=>req(e,'/api/member/'+p,'POST',{username,...b});
 const first=await (await post('signup',{secret:'c'.repeat(64)})).json();
 assert.match(first.recovery,/^[0-9a-f]{32}$/);
 assert.equal((await post('recover',{secret:'e'.repeat(64),recovery:'0'.repeat(32)})).status,401);
 const fixed=await post('recover',{secret:'e'.repeat(64),recovery:first.recovery});assert.equal(fixed.status,200);
 assert.notEqual((await fixed.json()).recovery,first.recovery);
 assert.equal((await req(e,'/api/member/account','GET',null,null,first.token)).status,401);
 assert.equal((await post('login',{secret:'c'.repeat(64)})).status,401);
 assert.equal((await post('login',{secret:'e'.repeat(64)})).status,200);
 assert.equal((await post('recover',{secret:'f'.repeat(64),recovery:first.recovery})).status,401);
});
test('only the designated, authenticated member gains owner permissions',async()=>{
 const e=setup();
 const enroll=async(username)=>await (await req(e,'/api/member/signup','POST',{username,secret:'7'.repeat(64)})).json();
 const a=await enroll('owner-test'),b=await enroll('other-test');
 const info=await (await req(e,'/api/member/account','GET',null,null,a.token)).json();
 assert.match(info.accountId,/^[0-9a-f-]{36}$/);assert.equal(info.isOwner,false);
 assert.equal((await req(e,'/api/admin/orders','GET',null,null,a.token)).status,401);
 e.OWNER_MEMBER_ID=info.accountId;
 const sessionA=await req(e,'/api/session','GET',null,null,a.token);
 assert.equal(sessionA.status,200);assert.equal((await sessionA.json()).role,'admin');
 assert.equal((await req(e,'/api/admin/orders','GET',null,null,b.token)).status,401);
 assert.equal((await req(e,'/api/admin/orders','GET',null,'driver-secret',b.token)).status,403);
 assert.equal((await req(e,'/api/admin/orders','GET',null,null,info.accountId)).status,401);
});
test('company setup is confined to administrators and the manager name stays private',async()=>{
 const e=setup(),body={company:'Örnek Su Şirketi',contact:'Yetkili Örnek',legalTitle:'Örnek Ticaret A.Ş.',phone:'',businessAddress:''};
 assert.equal((await req(e,'/api/admin/setup','POST',body)).status,401);
 assert.equal((await req(e,'/api/admin/setup','POST',body,'driver-secret')).status,403);
 const initial=await (await req(e,'/api/admin/setup','GET',null,'admin-secret')).json();
 assert.equal(initial.complete,false);
 assert.equal((await req(e,'/api/admin/setup','POST',{...body,contact:''},'admin-secret')).status,400);
 assert.equal((await req(e,'/api/admin/setup','POST',body,'admin-secret')).status,200);
 const after=await (await req(e,'/api/admin/setup','GET',null,'admin-secret')).json();
 assert.deepEqual(after,{complete:true,...body});
 const catalog=await (await req(e,'/api/catalog')).json();
 assert.equal(catalog.settings.company,body.company);
 assert.ok(!JSON.stringify(catalog).includes(body.contact));
 assert.equal((await req(e,'/api/admin/setup','POST',{...body,company:'Başka',contact:'Başka'},'admin-secret')).status,409);
});
test('four-character customer credentials work and repeated incorrect logins are limited',async()=>{
 const e=setup(),username='kisatest';
 const {deriveMemberSecret}=await import('./member-client.js');
 const secret=await deriveMemberSecret(username,'3816');
 const auth=(path,value)=>req(e,'/api/member/'+path,'POST',{username,secret:value});
 assert.equal((await auth('signup',secret)).status,201);
 assert.equal((await auth('login',secret)).status,200);
 for(let i=0;i<4;i++)assert.equal((await auth('login','f'.repeat(64))).status,401);
 assert.equal((await auth('login','f'.repeat(64))).status,429);
});
test('administrator first setup requires a legal title and keeps private details out of the catalogue',async()=>{
 const e=setup(),body={company:'Örnek Su',legalTitle:'Örnek Su Dağıtım Limited Şirketi',contact:'Örnek Yetkili',phone:'',businessAddress:'Kapalı örnek adres'};
 assert.equal((await req(e,'/api/admin/setup','POST',{...body,legalTitle:''},'admin-secret')).status,400);
 assert.equal((await req(e,'/api/admin/setup','POST',body,'admin-secret')).status,200);
 const snapshot=await (await req(e,'/api/admin/setup','GET',null,'admin-secret')).json();
 assert.equal(snapshot.legalTitle,body.legalTitle);assert.equal(snapshot.businessAddress,body.businessAddress);
 const catalog=await (await req(e,'/api/catalog')).json();
 assert.ok(!JSON.stringify(catalog).includes(body.businessAddress));
 assert.ok(!JSON.stringify(catalog).includes(body.contact));
});
