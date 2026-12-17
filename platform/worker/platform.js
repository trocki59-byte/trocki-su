import {financeUI} from './finance-ui.js';
import {financeRoute} from './finance.js';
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
 // Existing slugs are rejected without consuming registration capacity.
 if(await db.prepare('SELECT id FROM tenants WHERE slug=?').bind(slug).first())platformError('Bu firma kodu kullanılıyor. Başka bir kod seçin.',409);
 const key=await platformSha('firm-register|'+ip),now=Date.now(),until=now+3600000;
 const limit=await db.prepare('INSERT INTO platform_limits (id,count,until) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=CASE WHEN platform_limits.until<=? THEN 1 ELSE platform_limits.count+1 END,until=CASE WHEN platform_limits.until<=? THEN excluded.until ELSE platform_limits.until END WHERE platform_limits.until<=? OR platform_limits.count<40').bind(key,until,now,now,now).run();
 if(!limit.meta.changes)platformError('Bir saat içinde çok sayıda firma açıldı. Mevcut firmanızı kullanın veya daha sonra tekrar deneyin.',429);
 const id=crypto.randomUUID().replaceAll('-',''),salt=crypto.randomUUID(),hash=await platformHash(pass,salt);
 const list=[db.prepare('INSERT INTO tenants(id,slug,root_hash,root_salt,created_at) VALUES(?,?,?,?,?)').bind(id,slug,hash,salt,new Date().toISOString()),db.prepare('INSERT INTO company(tenant_id,id,name,phone,address,regions,configured) VALUES(?,1,?,?,?,?,1)').bind(id,name,phone,address,regions)];
 if(b.seed===true){const brands=new Map([...new Set(sampleCatalog.map(p=>p.brand))].map(n=>[n,crypto.randomUUID()]));const bRows=[...brands].map(([name,bid])=>[id,bid,name]);list.push(db.prepare('INSERT INTO brands(tenant_id,id,name) VALUES '+bRows.map(()=>'(?,?,?)').join(',')).bind(...bRows.flat()));for(let i=0;i<sampleCatalog.length;i+=10){const chunk=sampleCatalog.slice(i,i+10);list.push(db.prepare('INSERT INTO products(tenant_id,id,brand_id,name,size,price,stock,active) VALUES '+chunk.map(()=>'(?,?,?,?,?,?,10,1)').join(',')).bind(...chunk.flatMap(p=>[id,crypto.randomUUID(),brands.get(p.brand),p.name,p.size,p.price])))}}
 try{await db.batch(list)}catch(e){if(await db.prepare('SELECT id FROM tenants WHERE slug=?').bind(slug).first())platformError('Bu firma kodu kullanılıyor.',409);throw e}
 return {slug,name,seeded:b.seed===true?sampleCatalog.length:0};
}
const TRIAL_MS=15*24*60*60*1000;
async function licenseState(db,firm){
 const ends=Date.parse(firm.created_at)+TRIAL_MS;
 if(!Number.isFinite(ends))platformError('Deneme süresi doğrulanamadı.',503);
 const paid=!!(await db.prepare('SELECT id FROM platform_limits WHERE id=? AND count=1').bind('license-paid:'+firm.id).first());
 return {active:paid||Date.now()<ends,paid,trial_ends_at:new Date(ends).toISOString(),days_left:Math.max(0,Math.ceil((ends-Date.now())/86400000))};
}
async function activateFirm(request,env,firm){
 const b=await request.json(),token=request.headers.get('x-staff-key')||'';
 if(!token||token.length>200)platformError('Yönetici girişi gerekiyor.',401);
 const session=await env.DB.prepare('SELECT staff_id FROM sessions WHERE tenant_id=? AND token_hash=? AND expires>?').bind(firm.id,await platformSha(token),Date.now()).first();
 if(session?.staff_id!=='root')platformError('Yönetici girişi gerekiyor.',403);
 if(typeof env.LICENSE_SIGNING_KEY!=='string'||env.LICENSE_SIGNING_KEY.length<32)platformError('Lisans servisi henüz yapılandırılmadı.',503);
 const code=bounded(b.code,128).replaceAll('-','').toLowerCase();
 if(!/^[a-f0-9]{64}$/.test(code))platformError('Aktivasyon kodu geçersiz.',400);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.LICENSE_SIGNING_KEY),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const signature=Uint8Array.from(code.match(/../g),v=>parseInt(v,16));
 if(!await crypto.subtle.verify('HMAC',key,signature,new TextEncoder().encode('trocki-su-license-v1:'+firm.slug)))platformError('Aktivasyon kodu bu firmaya ait değil.',403);
 await env.DB.prepare('INSERT INTO platform_limits(id,count,until) VALUES(?,1,0) ON CONFLICT(id) DO UPDATE SET count=1,until=0').bind('license-paid:'+firm.id).run();
 return licenseState(env.DB,firm);
}
function tenantPage(html,base=''){
 return html.replace('name="api-base" content=""','name="api-base" content="'+base+'"')
 .replace('<script>','<script>\n/* Firma kodu yalnızca sunucuda kayıtlı yalıtılmış çalışma alanına yönlendirir. */\n')
}
export const managerPage=tenantPage(page)
 .replace("<script>","<script>\n"+financeUI)
 .replace("...(admin?[['products'", "...(admin?[['suppliers','◇','Tedarikçiler'],['purchase-invoices','＋','Alış Faturaları'],['sale-invoices','▤','Satış Faturaları'],['cash','₺','Kasa'],['bank','▣','Banka'],['products'")
 .replace("else if(view==='customers')", "else if(state.user.role==='admin'&&financeViews.includes(view))financeView(content,view);else if(view==='customers')").replace("const API_BASE=$('meta[name=api-base]').content;","const firmaCode=new URLSearchParams(location.search).get('firma')||'';const API_BASE=$('meta[name=api-base]').content+'/t/'+encodeURIComponent(firmaCode);if(!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(firmaCode)){location.replace('../?yeni=1');throw Error('Firma kodu gerekli');}if(localStorage.getItem('trocki-device-recovery:'+firmaCode))localStorage.setItem('trocki-last-firma',firmaCode);")
 .replaceAll("'trocki-token'","'trocki-platform-token:'+firmaCode")
 .replace("action('product-new','＋ Ürün ekle'))","action('product-new','＋ Ürün ekle')+action('stock-initialize','Boş stokları 10 yap'))")
 .replace("function dashboard(el){","function customerShareAddress(){return new URL('../musteri/?firma='+encodeURIComponent(firmaCode),location.href).href}function customerShareCard(){const url=esc(customerShareAddress());return '<section class=\"panel\" style=\"margin-bottom:16px\"><h2 style=\"margin:0 0 8px\">Müşteri sipariş bağlantınız</h2><p>Müşterilerinize bu bağlantıyı gönderin. Üyelik ve sipariş ücretsizdir; ayrı lisans gerekmez.</p><p style=\"overflow-wrap:anywhere\"><a href=\"'+url+'\" target=\"_blank\" rel=\"noopener noreferrer\">'+url+'</a></p><button class=\"btn primary\" data-action=\"customer-link-copy\">Müşteri linkini kopyala</button> <a class=\"btn\" href=\"'+url+'\" target=\"_blank\" rel=\"noopener noreferrer\">Müşteri uygulamasını aç</a><p class=\"muted\">Müşteriler bağlantıyı telefon tarayıcısında açıp ana ekrana ekleyebilir.</p><a href=\"../?yeni=1\">Başka firma oluştur</a></section>'}function dashboard(el){")
 .replace("action('neworder','＋ Yeni sipariş'))+(!state.company.configured?","action('neworder','＋ Yeni sipariş'))+customerShareCard()+(!state.company.configured?")
 .replace("if(a==='theme'){toggleTheme();return}","if(a==='customer-link-copy'){try{await navigator.clipboard.writeText(customerShareAddress());toast('Müşteri bağlantısı kopyalandı.')}catch{toast('Bağlantıyı seçip kopyalayabilirsiniz.')}return}if(a==='theme'){toggleTheme();return}")
 .replace("if(a==='refresh'){await load();return}","if(a==='stock-initialize'){if(!confirm('Yalnızca stoku 0 olan satışa açık ürünlere 10 adet başlangıç stoğu girilsin mi? Mevcut pozitif stoklar değişmeyecek.'))return;b.disabled=true;try{const r=await api('/stock/initialize','POST',{});await load();toast(r.updated+' ürünün stoğu 10 yapıldı.')}catch(err){toast(err.message);b.disabled=false}return}if(a==='refresh'){await load();return}")
 .replace("function login(){root.innerHTML=", "let autoAttempted=false;async function deviceLogin(){const key=localStorage.getItem('trocki-device-recovery:'+firmaCode);if(!key||autoAttempted)return false;autoAttempted=true;try{const r=await api('/login','POST',{username:'yonetici',password:key});token=r.token;sessionStorage.setItem('trocki-platform-token:'+firmaCode,token);await load(true);return true}catch(e){return false}}function login(){if(!autoAttempted&&localStorage.getItem('trocki-device-recovery:'+firmaCode)){root.textContent='Çalışma alanınız açılıyor…';deviceLogin().then(ok=>{if(!ok)login()});return}root.innerHTML=")
 .replace("if(a==='logout'){try", "if(a==='logout'){autoAttempted=true;try")
 .replace("draft=blankDraft();login();return}","draft=blankDraft();location.assign('../?cikis=1');return}")
 .replace("<h1>Çalışma alanınıza giriş</h1><p class=\"muted\" style=\"font-size:14px\">Şirket hesabınızla günlük işlerinize devam edin.</p><form", "<h1>Bu firma bu cihazda kayıtlı değil</h1><p>Yeni firmanızı açın ve 15 gün şifresiz kullanın.</p><p><a class=\"btn primary\"> </a></p><details><summary>Mevcut personel veya eski firma erişimi</summary><form")
 .replace("<p><a class=\"btn primary\"> </a></p>", "<p><a class=\"btn primary\" href=\"../?yeni=1\">Ücretsiz denemeyi başlat</a></p>")
 .replace("Kurulum parolası şirket yetkilisine iletilir.</p>", "Kayıtlı personel veya eski firma erişimi.</p></details>")

 .replace("if(!response.ok){if(response.status===401", "if(!response.ok){if(response.status===402){licenseScreen();throw Error(data.error)}if(response.status===401")
 .replace("function themeButton(){", "function licenseScreen(){state=null;root.innerHTML='<main style=\"max-width:650px;margin:60px auto;padding:24px\"><h1>15 günlük deneme süreniz sona erdi</h1><p>Verileriniz güvenle korunuyor. Ödeme sonrası TROÇKİ SU yetkilisinden aldığınız lisans koduyla devam edin.</p><form id=\"licenseform\"><label>Aktivasyon kodu<input name=\"code\" required autocomplete=\"off\"></label><button type=\"submit\">Lisansı etkinleştir</button></form><p id=\"licenseerror\" role=\"status\"></p></main>';document.querySelector('#licenseform').onsubmit=async e=>{e.preventDefault();try{const key=localStorage.getItem('trocki-device-recovery:'+firmaCode);if(key){const r=await api('/login','POST',{username:'yonetici',password:key});token=r.token;sessionStorage.setItem('trocki-platform-token:'+firmaCode,token)}await api('/license/activate','POST',{code:e.target.elements.code.value});location.reload()}catch(err){document.querySelector('#licenseerror').textContent=err.message}}}function themeButton(){")
 .replace("else login()}finally{busy=false}","else if(!document.querySelector('#licenseform'))login()}finally{busy=false}");
export const memberPage=tenantPage(customerPage).replace("API=$('meta[name=api-base]').content;","API=$('meta[name=api-base]').content+'/t/'+encodeURIComponent(new URLSearchParams(location.search).get('firma')||'');const firmaCode=new URLSearchParams(location.search).get('firma')||'';if(!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(firmaCode)){location.replace('../');return;}")
 .replaceAll("'trocki-customer-token'","'trocki-platform-customer-token:'+firmaCode")
 .replace('<link rel="manifest" href="./manifest.webmanifest">','');
export function pwaManifest(role,slug,pages){
 if(!['sirket','musteri'].includes(role)||!regSlug.test(slug))platformError('Geçersiz uygulama adresi.',400);
 const origin=pages?'https://trocki59-byte.github.io/trocki-su/firmalar/':'https://trocki-su-firmalar.trocki59.chatgpt.site/';
 const start=origin+role+'/?firma='+encodeURIComponent(slug),icons='https://trocki59-byte.github.io/trocki-su/firmalar/icons/';
 return {id:start,start_url:start,scope:origin+role+'/',name:'Troçki Su · '+(role==='sirket'?'Şirket':'Müşteri')+' · '+slug,short_name:'Su '+(role==='sirket'?'Şirket':'Sipariş'),description:'Troçki Su yönetim ve sipariş uygulaması',display:'standalone',background_color:'#edf5f8',theme_color:'#0d514f',lang:'tr',icons:[192,512].map(size=>({src:icons+role+'-'+size+'.png',sizes:size+'x'+size,type:'image/png',purpose:'any'}))};
}
export function pwaPage(html,role){
 const script='<script>(function(){const slug=new URLSearchParams(location.search).get("firma");if(!slug||!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(slug))return;const role='+JSON.stringify(role)+',api=document.querySelector("meta[name=api-base]").content||location.origin,manifest=document.createElement("link");manifest.rel="manifest";manifest.crossOrigin="anonymous";manifest.href=api+"/app-manifest?role="+role+"&firma="+encodeURIComponent(slug)+"&entry="+(location.hostname==="trocki59-byte.github.io"?"pages":"site");document.head.appendChild(manifest);const icon=document.createElement("link");icon.rel="apple-touch-icon";icon.href="https://trocki59-byte.github.io/trocki-su/firmalar/icons/"+role+"-192.png";document.head.appendChild(icon);let installEvent;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvent=e});window.addEventListener("appinstalled",()=>{document.getElementById("pwa-install")?.remove()});document.addEventListener("DOMContentLoaded",()=>{if(matchMedia("(display-mode: standalone)").matches||navigator.standalone)return;const btn=document.createElement("button");btn.id="pwa-install";btn.type="button";btn.textContent="⇩ Uygulamayı yükle";btn.style.cssText="position:fixed;z-index:9999;right:14px;bottom:"+(role==="sirket"?"16px":"88px")+";border:0;border-radius:12px;background:#0d514f;color:#fff;padding:11px 15px;font:600 14px system-ui;box-shadow:0 3px 16px #0003;cursor:pointer";btn.onclick=async()=>{if(installEvent){const event=installEvent;installEvent=null;await event.prompt();const choice=await event.userChoice;if(choice.outcome==="accepted")btn.remove()}else{const ios=/iPad|iPhone|iPod/.test(navigator.userAgent);alert(ios?"Paylaş menüsünden Ana Ekrana Ekle seçeneğine dokunun.":"Chrome veya Edge adres çubuğundaki yükleme simgesini ya da üç nokta menüsündeki Uygulamayı yükle seçeneğini kullanın.")}};document.body.appendChild(btn);if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(()=>{})});})();</script>';
 return html.replace('</head>',script+'</head>');
}
export const pwaWorker="self.addEventListener('install',event=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));self.addEventListener('fetch',event=>{if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang=tr><meta charset=utf-8><title>Troçki Su</title><h2>İnternet bağlantısı gerekli.</h2><p>Bağlantınızı kontrol edip uygulamayı yeniden açın.</p></html>',{status:503,headers:{'content-type':'text/html; charset=utf-8'}})))});";
function htmlPage(html){return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',"content-security-policy":"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; img-src 'self' data: https:; base-uri 'none'; frame-ancestors 'self'"}})}
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get('origin'),cors=r=>{if(origin===platformOrigin){r.headers.set('access-control-allow-origin',platformOrigin);r.headers.set('vary','Origin');r.headers.set('access-control-allow-methods','GET, POST, PATCH, OPTIONS');r.headers.set('access-control-allow-headers','content-type, x-staff-key, x-customer-key, authorization')}return r};
 try{
  if(url.pathname==='/app-manifest'&&request.method==='GET'){
   const manifest=pwaManifest(url.searchParams.get('role'),url.searchParams.get('firma')||'',url.searchParams.get('entry')==='pages');
   return new Response(JSON.stringify(manifest),{headers:{'content-type':'application/manifest+json; charset=utf-8','access-control-allow-origin':platformOrigin,'cache-control':'no-store'}});
  }
  if(/^\/(sirket|musteri)\/sw\.js$/.test(url.pathname))return new Response(pwaWorker,{headers:{'content-type':'text/javascript; charset=utf-8','cache-control':'no-cache'}});
  if(url.pathname.startsWith('/api/platform/')||url.pathname.startsWith('/t/')){
   if(origin&&origin!==url.origin&&origin!==platformOrigin)return platformJson({error:'İstek kaynağı geçersiz.'},403);
   if(request.method==='OPTIONS')return cors(new Response(null,{status:204}));
   if(Number(request.headers.get('content-length')||0)>30000)platformError('İstek çok büyük.',413);
   if(url.pathname==='/api/platform/register'&&request.method==='POST')return cors(platformJson(await createFirm(env.DB,await request.json(),request.headers.get('cf-connecting-ip')||'local'),201));
   if(url.pathname==='/api/platform/lookup'&&request.method==='GET'){const slug=(url.searchParams.get('firma')||'').toLowerCase();if(!regSlug.test(slug))platformError('Geçerli firma kodu girin.');const row=await env.DB.prepare('SELECT t.slug,c.name FROM tenants t JOIN company c ON c.tenant_id=t.id AND c.id=1 WHERE t.slug=?').bind(slug).first();if(!row)platformError('Firma bulunamadı.',404);return cors(platformJson(row))}
   const match=url.pathname.match(/^\/t\/([a-z][a-z0-9-]{1,38}[a-z0-9])(\/api\/.*)$/);if(!match)platformError('Firma veya işlem bulunamadı.',404);
   const firm=await env.DB.prepare('SELECT id,slug,created_at,root_hash,root_salt FROM tenants WHERE slug=?').bind(match[1]).first();if(!firm)platformError('Firma bulunamadı.',404);
   const route=match[2];
   if(route==='/api/license'&&request.method==='GET')return cors(platformJson(await licenseState(env.DB,firm)));
   if(route==='/api/license/activate'&&request.method==='POST')return cors(platformJson(await activateFirm(request,env,firm)));
   if(!(await licenseState(env.DB,firm)).active){
    if(route.startsWith('/api/customer/')){
     if(route==='/api/customer/orders'&&request.method==='POST')platformError('Bu işletme şu anda yeni sipariş alamıyor. Daha sonra tekrar deneyin.',409);
    }else if(!['/api/login','/api/logout'].includes(route))platformError('15 günlük deneme süreniz sona erdi. TROÇKİ SU firma platformundan ücretli lisansınızı etkinleştirin.',402);
   }
   if(route.startsWith('/api/finance/')){
    const token=request.headers.get('x-staff-key')||'';
    if(!token||token.length>200)platformError('Yönetici oturumu gerekli.',401);
    const session=await env.DB.prepare('SELECT staff_id FROM sessions WHERE tenant_id=? AND token_hash=? AND expires>?').bind(firm.id,await platformSha(token),Date.now()).first();
    if(!session)platformError('Yönetici oturumu gerekli.',401);
    const actor=session.staff_id==='root'?{id:'root',name:'Yönetici'}:await env.DB.prepare("SELECT id,name FROM staff WHERE tenant_id=? AND id=? AND active=1 AND role='admin'").bind(firm.id,session.staff_id).first();
    if(!actor)platformError('Yönetici yetkisi gerekli.',403);
    return cors(platformJson(await financeRoute(request,env.DB,firm.id,route,actor)));
   }
   if(route==='/api/stock/initialize'&&request.method==='POST'){
    const token=request.headers.get('x-staff-key')||'';
    if(!token||token.length>200)platformError('Yönetici oturumu gerekli.',401);
    const session=await env.DB.prepare('SELECT staff_id FROM sessions WHERE tenant_id=? AND token_hash=? AND expires>?').bind(firm.id,await platformSha(token),Date.now()).first();
    if(!session)platformError('Yönetici oturumu gerekli.',401);
    if(session.staff_id!=='root'&&!(await env.DB.prepare("SELECT id FROM staff WHERE tenant_id=? AND id=? AND active=1 AND role='admin'").bind(firm.id,session.staff_id).first()))platformError('Yönetici yetkisi gerekli.',403);
    const updated=await env.DB.prepare('UPDATE products SET stock=10,version=version+1 WHERE tenant_id=? AND active=1 AND stock=0').bind(firm.id).run();
    return cors(platformJson({updated:updated.meta.changes,stock:10}));
   }
   url.pathname=route;const next=new Request(url,request);return cors(await baseWorker.fetch(next,{DB:tenantDB(env.DB,firm.id),ROOT_HASH:firm.root_hash,ROOT_SALT:firm.root_salt,APP_ORIGIN:platformOrigin}));
  }
  if(url.pathname==='/sirket/'||url.pathname==='/sirket')return htmlPage(pwaPage(managerPage,'sirket'));
  if(url.pathname==='/musteri/'||url.pathname==='/musteri')return htmlPage(pwaPage(memberPage,'musteri'));
  if(url.pathname==='/musteri/icon.svg')return new Response(customerIcon,{headers:{'content-type':'image/svg+xml'}});
  if(url.pathname==='/')return htmlPage(platformPage);
  return platformJson({error:'Sayfa bulunamadı.'},404);
 }catch(e){return cors(platformJson({error:e.status?e.message:'İşlem tamamlanamadı. Tekrar deneyin.'},e.status||500))}
}};
