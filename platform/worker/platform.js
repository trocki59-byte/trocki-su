import baseWorker from './index.js';
import {tenantDB} from './tenant-db.js';
import {platformPage} from './platform-home.js';
import {page} from './ui.js';
import {customerPage,customerIcon} from './customer-ui.js';
import {sampleCatalog} from './sample-catalog.js';
const regSlug=/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/;
const platformOrigin='https://trocki59-byte.github.io';
const platformJson=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const bounded=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const platformHex=v=>Array.from(new Uint8Array(v),b=>b.toString(16).padStart(2,'0')).join('');
async function platformHash(password,salt){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);return platformHex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256))}
async function platformSha(value){return platformHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))}
function platformPhone(v){let n=bounded(v,30).replace(/\D/g,'');if(n.startsWith('90')&&n.length===12)n='0'+n.slice(2);if(n.length===10)n='0'+n;return /^0[2-5]\d{9}$/.test(n)?n:''}
function platformError(message,status=400){throw Object.assign(Error(message),{status})}
async function createFirm(db,b,ip){
 const slug=bounded(b.slug,40).toLowerCase(),name=bounded(b.name,120),address=bounded(b.address,600),phone=platformPhone(b.phone),regions=bounded(b.regions,1500).split('\n').map(x=>x.trim()).filter(Boolean).join('\n'),pass=typeof b.password==='string'?b.password:'';
 if(!regSlug.test(slug)||name.length<2||!phone||address.length<5||!regions)platformError('Firma adı, benzersiz firma kodu, telefon, adres ve hizmet bölgeleri gerekli.');
 if(pass.length<8||pass.length>128)platformError('Yönetici parolası en az 8 karakter olmalıdır.');
 const key=await platformSha('firm-register|'+ip),now=Date.now(),until=now+3600000;
 const limit=await db.prepare('INSERT INTO platform_limits (id,count,until) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN platform_limits.until<=? THEN 1 ELSE platform_limits.count+1 END,until=CASE WHEN platform_limits.until<=? THEN excluded.until ELSE platform_limits.until END WHERE platform_limits.until<=? OR platform_limits.count<6').bind(key,until,now,now,now).run();
 if(!limit.meta.changes)platformError('Çok fazla firma kaydı denendi. Daha sonra tekrar deneyin.',429);
 if(await db.prepare('SELECT id FROM tenants WHERE slug=?').bind(slug).first())platformError('Bu firma kodu kullanılıyor. Başka bir kod seçin.',409);
 const id=crypto.randomUUID().replaceAll('-',''),salt=crypto.randomUUID(),hash=await platformHash(pass,salt);
 const list=[db.prepare('INSERT INTO tenants(id,slug,root_hash,root_salt,created_at) VALUES(?,?,?,?,?)').bind(id,slug,hash,salt,new Date().toISOString()),db.prepare('INSERT INTO company(tenant_id,id,name,phone,address,regions,configured) VALUES(?,1,?,?,?,?,1)').bind(id,name,phone,address,regions)];
 if(b.seed===true){const brands=new Map([...new Set(sampleCatalog.map(p=>p.brand))].map(n=>[n,crypto.randomUUID()]));const bRows=[...brands].map(([name,bid])=>[id,bid,name]);list.push(db.prepare('INSERT INTO brands(tenant_id,id,name) VALUES '+bRows.map(()=>'(?,?,?)').join(',')).bind(...bRows.flat()));for(let i=0;i<sampleCatalog.length;i+=10){const chunk=sampleCatalog.slice(i,i+10);list.push(db.prepare('INSERT INTO products(tenant_id,id,brand_id,name,size,price,stock,active) VALUES '+chunk.map(()=>'(?,?,?,?,?,?,0,1)').join(',')).bind(...chunk.flatMap(p=>[id,crypto.randomUUID(),brands.get(p.brand),p.name,p.size,p.price])))}}
 try{await db.batch(list)}catch(e){if(await db.prepare('SELECT id FROM tenants WHERE slug=?').bind(slug).first())platformError('Bu firma kodu kullanılıyor.',409);throw e}
 return {slug,name,seeded:b.seed===true?sampleCatalog.length:0};
}
function tenantPage(html,base=''){
 return html.replace('name="api-base" content=""','name="api-base" content="'+base+'"')
 .replace('<script>','<script>\n/* Firma kodu yalnızca sunucuda kayıtlı yalıtılmış çalışma alanına yönlendirir. */\n')
}
export const managerPage=tenantPage(page).replace("const API_BASE=$('meta[name=api-base]').content;","const firmaCode=new URLSearchParams(location.search).get('firma')||'';const API_BASE=$('meta[name=api-base]').content+'/t/'+encodeURIComponent(firmaCode);if(!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(firmaCode)){location.replace('../');throw Error('Firma kodu gerekli');}")
 .replaceAll("'trocki-token'","'trocki-platform-token:'+firmaCode");
export const memberPage=tenantPage(customerPage).replace("API=$('meta[name=api-base]').content;","API=$('meta[name=api-base]').content+'/t/'+encodeURIComponent(new URLSearchParams(location.search).get('firma')||'');const firmaCode=new URLSearchParams(location.search).get('firma')||'';if(!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(firmaCode)){location.replace('../');return;}")
 .replaceAll("'trocki-customer-token'","'trocki-platform-customer-token:'+firmaCode")
 .replace('<link rel="manifest" href="./manifest.webmanifest">','');
function htmlPage(html){return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',"content-security-policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: https:; base-uri 'none'; frame-ancestors 'self'"}})}
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get('origin'),cors=r=>{if(origin===platformOrigin){r.headers.set('access-control-allow-origin',platformOrigin);r.headers.set('vary','Origin');r.headers.set('access-control-allow-methods','GET, POST, PATCH, OPTIONS');r.headers.set('access-control-allow-headers','content-type, x-staff-key, x-customer-key, authorization')}return r};
 try{
  if(url.pathname.startsWith('/api/platform/')||url.pathname.startsWith('/t/')){
   if(origin&&origin!==url.origin&&origin!==platformOrigin)return platformJson({error:'İstek kaynağı geçersiz.'},403);
   if(request.method==='OPTIONS')return cors(new Response(null,{status:204}));
   if(Number(request.headers.get('content-length')||0)>30000)platformError('İstek çok büyük.',413);
   if(url.pathname==='/api/platform/register'&&request.method==='POST')return cors(platformJson(await createFirm(env.DB,await request.json(),request.headers.get('cf-connecting-ip')||'local'),201));
   if(url.pathname==='/api/platform/lookup'&&request.method==='GET'){const slug=(url.searchParams.get('firma')||'').toLowerCase();if(!regSlug.test(slug))platformError('Geçerli firma kodu girin.');const row=await env.DB.prepare('SELECT t.slug,c.name FROM tenants t JOIN company c ON c.tenant_id=t.id AND c.id=1 WHERE t.slug=?').bind(slug).first();if(!row)platformError('Firma bulunamadı.',404);return cors(platformJson(row))}
   const match=url.pathname.match(/^\/t\/([a-z][a-z0-9-]{1,38}[a-z0-9])(\/api\/.*)$/);if(!match)platformError('Firma veya işlem bulunamadı.',404);
   const firm=await env.DB.prepare('SELECT id,root_hash,root_salt FROM tenants WHERE slug=?').bind(match[1]).first();if(!firm)platformError('Firma bulunamadı.',404);
   url.pathname=match[2];const next=new Request(url,request);return cors(await baseWorker.fetch(next,{DB:tenantDB(env.DB,firm.id),ROOT_HASH:firm.root_hash,ROOT_SALT:firm.root_salt,APP_ORIGIN:platformOrigin}));
  }
  if(url.pathname==='/sirket/'||url.pathname==='/sirket')return htmlPage(managerPage);
  if(url.pathname==='/musteri/'||url.pathname==='/musteri')return htmlPage(memberPage);
  if(url.pathname==='/musteri/icon.svg')return new Response(customerIcon,{headers:{'content-type':'image/svg+xml'}});
  if(url.pathname==='/')return htmlPage(platformPage);
  return platformJson({error:'Sayfa bulunamadı.'},404);
 }catch(e){return cors(platformJson({error:e.status?e.message:'İşlem tamamlanamadı. Tekrar deneyin.'},e.status||500))}
}};
