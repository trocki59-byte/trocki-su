import test from 'node:test';
import assert from 'node:assert/strict';
import {createInstallation} from './standalone.mjs';
const origin='https://api.su.test';
const customer='https://musteri.su.test', company='https://firma.su.test';
test('separate web origins share orders; collection and report stay private',async()=>{
 const env=createInstallation({dbPath:':memory:',origin,customerOrigin:customer,companyOrigin:company});
 const request=(path,{from=customer,method='GET',auth,body}={})=>env.fetch(new Request(origin+path,{method,headers:{origin:from,'content-type':'application/json',...auth},body:body?JSON.stringify(body):undefined}));
 const assertStatus=async(r,s)=>{assert.equal(r.status,s,await r.clone().text());return r};
 try{
  const first=await assertStatus(await request('/api/installation/setup',{from:company,method:'POST',body:{code:env.setupCode,password:'Deneme sirketi parola',company:'Örnek Su',contact:'Yetkili Kişi',legalTitle:'Örnek Su Ltd.'}}),201);
  assert.equal(first.headers.get('access-control-allow-origin'),company);
  const staff={'x-company-session':(await first.json()).token};
  assert.ok(staff['x-company-session']);
  await assertStatus(await request('/api/admin/customers',{auth:staff}),403);
  await assertStatus(await request('/api/admin/customers',{from:company}),401);
  const sign=await assertStatus(await request('/api/member/signup',{method:'POST',body:{username:'ornek',secret:'b'.repeat(64)}}),201);
  const auth={authorization:'Bearer '+(await sign.json()).token};
  await assertStatus(await request('/api/admin/customers',{from:company,auth}),401);
  const r=await assertStatus(await request('/api/orders',{method:'POST',auth,body:{name:'Örnek Alıcı',phone:'05321234567',address:'Merkez Sokak No 17',region:'Merkez',payment:'Nakit',requestId:crypto.randomUUID(),items:[{id:'p19',qty:2}]}}),201);
  const o=await r.json();
  const place=await request('/api/admin/orders',{from:company,auth:staff});assert.equal((await place.json()).length,1);
  const collect={from:company,method:'POST',auth:staff,body:{method:'Kart'}};
  await assertStatus(await request('/api/admin/collections/'+o.id,collect),409);
  for (const status of ['Hazırlanıyor','Yolda','Teslim edildi']) await assertStatus(await request('/api/admin/orders/'+o.id,{from:company,method:'PATCH',auth:staff,body:{status,driver:'Deneme'}}),200);
  assert.equal((await (await request('/api/track/'+o.id+'?token='+o.token)).json()).status,'Teslim edildi');
  await assertStatus(await request('/api/admin/collections/'+o.id,collect),201);
  await assertStatus(await request('/api/admin/collections/'+o.id,collect),409);
  const list=await (await request('/api/admin/customers',{from:company,auth:staff})).json();
  assert.equal(list[0].name,'Örnek Alıcı');
  const day=new Date(Date.now()+10800000).toISOString().slice(0,10);
  const report=await (await request('/api/admin/reports?date='+day,{from:company,auth:staff})).json();
  assert.equal(report.total,20000);assert.equal(report.card,20000);assert.equal(report.delivered,1);
  await assertStatus(await request('/api/admin/reports?date='+day,{auth:staff}),403);
  await assertStatus(await request('/api/installation/logout',{from:company,method:'POST',auth:staff,body:{}}),200);
  await assertStatus(await request('/api/admin/orders',{from:company,auth:staff}),401);
 }finally{env.close()}
});
