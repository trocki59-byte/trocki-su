import http from 'node:http';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import worker from '../worker/index.js';
import {customerPage,companyPage,driverPage} from './standalone-ui.mjs';
const derive=promisify(scrypt);
const noStore={'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
const reply=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{...noStore,...headers}});
const fail=(error,status)=>reply({error},status);
const hash=v=>createHash('sha256').update(v).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const hour=3600000;

function migrations(db){
 db.exec('CREATE TABLE IF NOT EXISTS standalone_migrations (name TEXT PRIMARY KEY)');
 for(const dir of [new URL('../drizzle/',import.meta.url),new URL('./standalone-sql/',import.meta.url)]){
  for(const file of readdirSync(dir).filter(f=>/^\d{4}_.*\.sql$/.test(f)).sort()){
   const key=dir.pathname.split('/').filter(Boolean).at(-1)+'/'+file;
   db.exec('BEGIN IMMEDIATE');
   try{
    if(!db.prepare('SELECT 1 FROM standalone_migrations WHERE name=?').get(key)){
     db.exec(readFileSync(new URL(file,dir),'utf8'));db.prepare('INSERT INTO standalone_migrations VALUES (?)').run(key);
    }
    db.exec('COMMIT');
   }catch(error){db.exec('ROLLBACK');throw error}
  }
 }
}
function dbBinding(db){
 return {
  prepare(sql){
   const stmt=db.prepare(sql);let args=[];
   return {bind(...values){args=values;return this},all(){return {results:stmt.all(...args)}},first(){return stmt.get(...args)??null},run(){return {meta:{changes:Number(stmt.run(...args).changes)}}}};
  },
  batch(statements){db.exec('BEGIN IMMEDIATE');try{const rows=statements.map(s=>s.run());db.exec('COMMIT');return rows}catch(e){db.exec('ROLLBACK');throw e}}
 };
}
export function createInstallation({dbPath,origin,driverKey,customerOrigin,companyOrigin}){
 const db=new DatabaseSync(dbPath);db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');
 try{migrations(db)}catch(e){db.close();throw e}
 const isHTTPS=new URL(origin).protocol==='https:';
 const owner=()=>db.prepare('SELECT * FROM installation_owner WHERE id=1').get();
 const setupCode=owner()?null:randomBytes(16).toString('hex');
 const codeHash=setupCode?Buffer.from(hash(setupCode),'hex'):null;
 const internalKey=token();
 const env={DB:dbBinding(db),ADMIN_KEY:internalKey,DRIVER_KEY:driverKey};
 const cookieName='ts_company_'+hash(origin).slice(0,16);
 const cookiePattern=new RegExp('(?:^|;\\s*)'+cookieName+'=([a-f0-9]{64})(?:;|$)');
 const getCookie=r=>r.headers.get('cookie')?.match(cookiePattern)?.[1];
 const cookie=(v,age)=>cookieName+'='+v+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+age+(isHTTPS?'; Secure':'');
 function makeSession(status,r){
  const old=sessionToken(r), value=token(), now=Date.now();
  db.prepare('DELETE FROM installation_sessions WHERE expiry<=? OR hash=?').run(now,old?hash(old):'');
  db.prepare('INSERT INTO installation_sessions(hash,expiry) VALUES (?,?)').run(hash(value),now+8*hour);
  return r.headers.get('origin')===origin?reply({ok:true},status,{'set-cookie':cookie(value,28800)}):reply({ok:true,token:value},status);
 }
 const sessionToken=r=>{
  if(r.headers.get('origin')===companyOrigin&&companyOrigin&&companyOrigin!==origin){
   const v=r.headers.get('x-company-session')||'';return /^[a-f0-9]{64}$/.test(v)?v:null;
  }
  return getCookie(r);
 };
 const privatePath=p=>/^\/api\/(?:admin(?:\/|$)|driver(?:\/|$)|installation(?:\/|$)|session$)/.test(p);
 const publicPath=p=>p==='/cerkezkoy-map.json'||/^\/api\/(?:catalog$|orders$|member\/|track\/)/.test(p);
 function isAllowed(from,p){return from===origin||(from&&privatePath(p)&&from===companyOrigin)||(from&&publicPath(p)&&(from===customerOrigin||from===companyOrigin));}
 const isAdmin=r=>{const c=sessionToken(r);return c&&!!db.prepare('SELECT 1 FROM installation_sessions WHERE hash=? AND expiry>?').get(hash(c),Date.now())};
 let closed=false;
 async function fetchApplication(r){
  const p=new URL(r.url).pathname, method=r.method, reqOrigin=r.headers.get('origin');
  if(p.startsWith('/api/')){
   if(reqOrigin&&!isAllowed(reqOrigin,p))return fail('İstek kaynağı geçersiz.',403);
   if(!['GET','HEAD','OPTIONS'].includes(method)&&!isAllowed(reqOrigin,p))return fail('İstek kaynağı doğrulanamadı.',403);
   if(method==='OPTIONS')return reqOrigin&&isAllowed(reqOrigin,p)?new Response(null,{status:204}):fail('İstek kaynağı geçersiz.',403);
   if(p==='/api/installation/status'&&method==='GET')return reply({configured:!!owner()});
   if(p==='/api/installation/logout'&&method==='POST'){
    const v=sessionToken(r);if(v)db.prepare('DELETE FROM installation_sessions WHERE hash=?').run(hash(v));
    return reply({ok:true},200,{'set-cookie':cookie('',0)});
   }
   if(['/api/installation/setup','/api/installation/login'].includes(p)&&method==='POST'){
    const isSetup=p.endsWith('/setup'), current=owner();
    if(isSetup&&current)return fail('Şirket zaten kuruldu.',409);
    if(!isSetup&&!current)return fail('İlk şirket kurulumu gerekli.',409);
    let fields;
    try{const raw=await r.text();if(raw.length>4000)return fail('İstek çok büyük.',413);fields=JSON.parse(raw);if(!fields||typeof fields!=='object'||Array.isArray(fields))throw Error()}catch{return fail('Geçersiz form.',400)}
    if(isSetup&&(!codeHash||typeof fields.code!=='string'||!timingSafeEqual(codeHash,Buffer.from(hash(fields.code.trim()),'hex'))))return fail('Kurulum kodu geçersiz.',403);
    const password=fields.password;
    if(typeof password!=='string'||password.length>256||(!isSetup&&!password))return fail('Şifre geçersiz.',400);
    if(isSetup&&password.trim().length<12)return fail('Yönetici şifresi en az 12 karakter olmalı.',400);
    if(!isSetup){
     const now=Date.now(), slot=Math.floor(now/(15*60000));
     const count=db.prepare('INSERT INTO installation_login_limit(id,slot,attempts) VALUES (1,?,1) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN slot=excluded.slot THEN attempts+1 ELSE 1 END,slot=excluded.slot RETURNING attempts').get(slot).attempts;
     if(count>8)return fail('Çok fazla giriş denemesi. 15 dakika içinde yeniden deneyin.',429);
     const proof=await derive(password,Buffer.from(current.salt,'hex'),64);
     if(!timingSafeEqual(proof,Buffer.from(current.password_hash,'hex')))return fail('Yönetici şifresi hatalı.',401);
     db.prepare('DELETE FROM installation_login_limit').run();
     return makeSession(200,r);
    }
    const company=typeof fields.company==='string'?fields.company.trim():'', contact=typeof fields.contact==='string'?fields.contact.trim():'', legalTitle=typeof fields.legalTitle==='string'?fields.legalTitle.trim():'';
    if(company.length<2||company.length>100||contact.length<2||contact.length>100||legalTitle.length<2||legalTitle.length>160)return fail('Şirket adı, ticari unvan ve yetkili kişi gerekli.',400);
    const salt=randomBytes(32), proof=await derive(password,salt,64);
    const catalog=await worker.fetch(new Request(origin+'/api/catalog'),env);if(!catalog.ok)return fail('Veritabanı hazırlanamadı.',503);
    db.exec('BEGIN IMMEDIATE');
    try{
     if(owner()){db.exec('ROLLBACK');return fail('Şirket zaten kuruldu.',409)}
     db.prepare('INSERT INTO installation_owner VALUES (1,?,?)').run(salt.toString('hex'),proof.toString('hex'));
     db.prepare('UPDATE settings SET company=?, legal_title=?, authorized_name=?, setup_complete=1 WHERE id=1').run(company,legalTitle,contact);
     db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    return makeSession(201,r);
   }
   if(/^\/api\/admin\/(?:collections(?:\/|$)|reports$|customers$)/.test(p)){
    if(!isAdmin(r))return fail('Şirket girişi gerekli.',401);
    if(p==='/api/admin/customers'&&method==='GET')return reply(db.prepare(`
      WITH last_order AS (SELECT customer_id,name,phone,region,status,ROW_NUMBER() OVER(PARTITION BY customer_id ORDER BY created_at DESC,id DESC) AS n,COUNT(*) OVER(PARTITION BY customer_id) AS orders FROM orders WHERE customer_id IS NOT NULL)
      SELECT m.username,coalesce(o.name,'') AS name,coalesce(o.phone,'') AS phone,coalesce(o.region,'') AS region,coalesce(o.orders,0) AS orders FROM members m LEFT JOIN last_order o ON o.customer_id=m.id AND o.n=1 ORDER BY m.created_at DESC LIMIT 250`).all());
    if(p==='/api/admin/collections'&&method==='GET')return reply(db.prepare(`
      SELECT o.id,o.name,o.total,o.payment,coalesce(c.method,'') AS method,c.collected_at FROM orders o LEFT JOIN collections c ON c.order_id=o.id WHERE o.status='Teslim edildi' ORDER BY c.collected_at IS NOT NULL,o.created_at DESC LIMIT 300`).all());
    if(p.startsWith('/api/admin/collections/')&&method==='POST'){
     let b;try{b=await r.json()}catch{return fail('Tahsilat bilgisi geçersiz.',400)}
     if(!['Nakit','Kart'].includes(b?.method))return fail('Tahsilat yöntemini seçin.',400);
     const id=p.split('/').pop(), o=db.prepare('SELECT status FROM orders WHERE id=?').get(id);
     if(!o)return fail('Sipariş bulunamadı.',404);
     if(o.status!=='Teslim edildi')return fail('Önce siparişi teslim edildi olarak işaretleyin.',409);
     const result=db.prepare("INSERT OR IGNORE INTO collections SELECT id,total,?,? FROM orders WHERE id=? AND status='Teslim edildi'").run(b.method,new Date().toISOString(),id);
     return result.changes?reply({ok:true},201):fail('Bu siparişin tahsilatı zaten kaydedildi.',409);
    }
    if(p==='/api/admin/reports'&&method==='GET'){
     const day=new URL(r.url).searchParams.get('date')||'';
     if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return fail('Rapor tarihi geçersiz.',400);
     const noon=new Date(day+'T12:00:00Z');if(!Number.isFinite(+noon)||noon.toISOString().slice(0,10)!==day)return fail('Rapor tarihi geçersiz.',400);
     const start=new Date(day+'T00:00:00+03:00'),end=new Date(+start+86400000);
     const sums=db.prepare("SELECT count(*) AS count,coalesce(sum(total),0) AS total,coalesce(sum(CASE WHEN method='Nakit' THEN total ELSE 0 END),0) AS cash,coalesce(sum(CASE WHEN method='Kart' THEN total ELSE 0 END),0) AS card FROM collections WHERE collected_at>=? AND collected_at<?").get(start.toISOString(),end.toISOString());
     const activity=db.prepare("SELECT count(*) AS orders,coalesce(sum(CASE WHEN status='Teslim edildi' THEN 1 ELSE 0 END),0) AS delivered FROM orders WHERE created_at>=? AND created_at<?").get(start.toISOString(),end.toISOString());
     const pending=db.prepare("SELECT coalesce(sum(o.total),0) AS pending FROM orders o LEFT JOIN collections c ON c.order_id=o.id WHERE o.status='Teslim edildi' AND c.order_id IS NULL").get();
     return reply({...sums,...activity,...pending,date:day});
    }
    return fail('İşlem bulunamadı.',404);
   }
   const headers=new Headers(r.headers);headers.delete('origin');headers.delete('x-company-session');
   if(headers.get('x-staff-key')===internalKey)headers.delete('x-staff-key');
   if(p.startsWith('/api/admin/')||p==='/api/session'){
    if(isAdmin(r)&&!headers.has('x-staff-key'))headers.set('x-staff-key',internalKey);
   }
   if(!owner()&&(p==='/api/orders'||p==='/api/member/signup'))return fail('İşletme henüz siparişe açılmadı.',503);
   return worker.fetch(new Request(r,{headers}),env);
  }
  if(p==='/cerkezkoy-map.json')return reqOrigin&&!isAllowed(reqOrigin,p)?fail('İstek kaynağı geçersiz.',403):worker.fetch(r,env);
  const html=p==='/'?customerPage:p==='/sirket'||p==='/sirket/'?companyPage:p==='/dagitim'||p==='/dagitim/'?driverPage:null;
  if(!html||!['GET','HEAD'].includes(method))return fail('Sayfa bulunamadı.',404);
  return new Response(method==='HEAD'?null:html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"}});
 }
 return {setupCode,fetch:async r=>{try{const result=await fetchApplication(r);const from=r.headers.get('origin');const path=new URL(r.url).pathname;if(from&&from!==origin&&isAllowed(from,path)){result.headers.set('access-control-allow-origin',from);result.headers.set('vary','Origin');result.headers.set('access-control-allow-methods','GET, POST, PATCH, OPTIONS');result.headers.set('access-control-allow-headers','content-type, authorization, x-company-session');}return result}catch(e){if(process.env.TS_DEBUG==='1')console.error(e);return fail('İşlem tamamlanamadı.',500)}},close(){if(!closed){closed=true;db.close()}}};
}
export function listenInstallation({dbPath,origin,port,driverKey,customerOrigin,companyOrigin}){
 const app=createInstallation({dbPath,origin,driverKey,customerOrigin,companyOrigin});
 const server=http.createServer(async(req,res)=>{
  try{
   if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\')){res.writeHead(400).end();return}
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>16000){res.writeHead(413).end();return}chunks.push(chunk)}
   const body=['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks);
   const response=await app.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,body}));
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{if(!res.headersSent)res.writeHead(500);res.end()}
 });
 server.on('close',()=>app.close());
 server.on('error',e=>{console.error('Sunucu başlatılamadı:',e.message);app.close();process.exitCode=1});
 server.listen(port,'127.0.0.1',()=>{
  console.log('Müşteri sitesi: '+origin+'/\nŞirket paneli: '+origin+'/sirket');
  if(app.setupCode)console.log('İlk kurulum kodu (yalnız yetkili kişi için): '+app.setupCode);
  if(driverKey)console.log('Dağıtım ekranı: '+origin+'/dagitim');
 });
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 process.umask(0o077);
 const port=Number(process.env.TS_PORT||4185);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('TS_PORT, 1024 ile 65535 arasında olmalı.');
 const origin=new URL(process.env.TS_ORIGIN||'http://localhost:'+port).origin;
 if(!origin.startsWith('https://')&&origin!=='http://localhost:'+port)throw Error('Dış bağlantı için HTTPS gerekir.');
 const dbPath=resolve(process.env.TS_DB_PATH||'veri/trocki-su.sqlite');
 mkdirSync(dirname(dbPath),{recursive:true,mode:0o700});
 const allowedOrigin=v=>{if(!v)return undefined;const u=new URL(v);if(u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='localhost'))throw Error('Web uygulaması adresi HTTPS olmalı.');return u.origin};
 listenInstallation({dbPath,origin,port,driverKey:process.env.TS_DRIVER_KEY,customerOrigin:allowedOrigin(process.env.TS_CUSTOMER_ORIGIN),companyOrigin:allowedOrigin(process.env.TS_COMPANY_ORIGIN)});
}
