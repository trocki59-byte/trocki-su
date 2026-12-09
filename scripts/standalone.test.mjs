import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { createInstallation } from './standalone.mjs';
const base='http://localhost:4185';
const pass='Bir Firma Uzun Deneme';
async function request(app,path,{method='GET',body,cookie,origin=base,header={}}={}){
 return app.fetch(new Request(base+path,{method,headers:{origin,'content-type':'application/json',...(cookie?{cookie}:{}),...header},body:body===undefined?undefined:JSON.stringify(body)}));
}
function cookie(r){return r.headers.get('set-cookie')?.split(';')[0]}
function setupBody(app,name){return {code:app.setupCode,password:pass,company:name,contact:'Test Yetkili',legalTitle:name+' A.Ş.'}}
test('two firms have separate pages, credentials, orders and persisted state',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'trocki-test-'));const aFile=join(dir,'a.sqlite'),bFile=join(dir,'b.sqlite');const a=createInstallation({dbPath:aFile,origin:base}), b=createInstallation({dbPath:bFile,origin:base});let restarted;
 try{
  assert.notEqual(a.setupCode,b.setupCode);
  const home=await (await request(a,'/')).text(), panel=await (await request(a,'/sirket')).text();
  assert.doesNotMatch(home,/<button[^>]+data-view="admin"|Şirket Girişi/);
  assert.match(panel,/<title>Troçki Su Yönetim/);
  assert.doesNotMatch(panel.split('</header>')[0],/>Sepetim/);
  for(const doc of [home,panel])for(const m of doc.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new Script(m[1]);
  assert.equal((await request(a,'/api/installation/setup',{method:'POST',body:{...setupBody(a,'Su A'),code:b.setupCode}})).status,403);
  assert.equal((await request(a,'/api/admin/orders')).status,401);
  const ra=await request(a,'/api/installation/setup',{method:'POST',body:setupBody(a,'Su A')});
  assert.equal(ra.status,201);assert.match(ra.headers.get('set-cookie'),/HttpOnly.*SameSite=Strict/);
  const rb=await request(b,'/api/installation/setup',{method:'POST',body:setupBody(b,'Su B')});assert.equal(rb.status,201);
  assert.equal((await request(a,'/api/installation/setup',{method:'POST',body:setupBody(a,'Su C')})).status,409);
  assert.equal((await request(b,'/api/admin/orders',{cookie:cookie(ra)})).status,401);
  assert.equal((await request(a,'/api/installation/login',{method:'POST',origin:'https://other.example',body:{password:pass}})).status,403);
  const sign=await request(a,'/api/member/signup',{method:'POST',body:{username:'customer-a',secret:'b'.repeat(64)}});assert.equal(sign.status,201);
  const authorization='Bearer '+(await sign.json()).token;
  const order=await request(a,'/api/orders',{method:'POST',header:{authorization},body:{name:'Deneme Müşterisi',phone:'05321234567',address:'Örnek Mahalle 20 Kat 2',region:'Merkez',payment:'Nakit',items:[{id:'p19',qty:1}],requestId:crypto.randomUUID()}});assert.equal(order.status,201);
  const o=await order.json(), read=(app,c)=>request(app,'/api/admin/orders',{cookie:c});
  assert.equal((await (await read(a,cookie(ra))).json()).length,1);
  assert.equal((await (await read(b,cookie(rb))).json()).length,0);
  const patch=await request(a,'/api/admin/orders/'+o.id,{method:'PATCH',cookie:cookie(ra),body:{driver:'Test',status:'Hazırlanıyor'}});assert.equal(patch.status,200);
  const track='/api/track/'+o.id+'?token='+o.token;
  assert.equal((await (await request(a,track)).json()).status,'Hazırlanıyor');
  assert.equal((await request(b,track)).status,404);
  const onRoad=await request(a,'/api/admin/orders/'+o.id,{method:'PATCH',cookie:cookie(ra),body:{driver:'Test',status:'Yolda'}});assert.equal(onRoad.status,200);
  assert.equal((await (await request(a,track)).json()).status,'Yolda');
  const add=await request(a,'/api/admin/products',{method:'POST',cookie:cookie(ra),body:{name:'Deneme 10L',category:'Pet şişe',size:'10 L',price:5500,stock:20}});assert.equal(add.status,200);
  assert.ok((await (await request(a,'/api/catalog')).json()).products.some(p=>p.name==='Deneme 10L'));
  assert.ok(!(await (await request(b,'/api/catalog')).json()).products.some(p=>p.name==='Deneme 10L'));
  const company=await (await request(a,'/api/admin/setup',{cookie:cookie(ra)})).json();
  assert.equal(company.contact,'Test Yetkili');
  assert.equal(company.legalTitle,'Su A A.Ş.');
  assert.equal((await (await request(a,'/api/catalog')).json()).settings.contact,undefined);
  const lo=await request(a,'/api/installation/logout',{method:'POST',cookie:cookie(ra),body:{}});assert.equal(lo.status,200);
  assert.equal((await read(a,cookie(ra))).status,401);
  a.close();
  restarted=createInstallation({dbPath:aFile,origin:base});assert.equal(restarted.setupCode,null);
  const bad=await request(restarted,'/api/installation/login',{method:'POST',body:{password:'Yanlış'}});assert.equal(bad.status,401);
  const login=await request(restarted,'/api/installation/login',{method:'POST',body:{password:pass}});assert.equal(login.status,200);
  assert.equal((await (await read(restarted,cookie(login))).json()).length,1);
  assert.equal((await (await request(restarted,'/api/catalog')).json()).settings.company,'Su A');
 }finally{a.close();b.close();restarted?.close();rmSync(dir,{recursive:true,force:true})}
});
