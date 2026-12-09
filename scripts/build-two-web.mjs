import {streetDirectory} from './address-directory.mjs';
import cerkezkoy from '../worker/cerkezkoy-map.json' with {type:'json'};
import {createHash} from 'node:crypto';
import {mkdirSync,writeFileSync,copyFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {customerPage,companyPage} from './standalone-ui.mjs';
function urlOf(v){const u=new URL(v);if((u.protocol!=='https:'&&!(u.protocol==='http:'&&u.hostname==='localhost'))||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Geçerli bir HTTPS site adresi gerekli (yerel testte http://localhost kullanılabilir).');return u.origin}
export function buildWeb({root,api,customer}) {
 const apiURL=urlOf(api);
 const customerURL=customer?new URL(customer):null;
 if(customerURL&&(customerURL.username||customerURL.password||!['http:','https:'].includes(customerURL.protocol)||(customerURL.protocol==='http:'&&customerURL.hostname!=='localhost')))throw Error('Müşteri bağlantısı geçersiz.');
 for(const [name,template] of [['musteri',customerPage],['sirket',companyPage]]){
  const out=resolve(root,name);mkdirSync(out,{recursive:true});
  let html=template.replace('name="ugur-api-base" content=""','name="ugur-api-base" content="'+apiURL+'"');
  // Navegation links remain valid under a GitHub Pages repository prefix.
  if(name==='sirket')html=html.replace('href="/sirket"','href="./"').replace('<a href="/">Müşteri sitesi</a>',customerURL?'<a href="'+customerURL.href.replace(/[&"<>]/g,(c)=>({'&':'&amp;','"':'&quot;','<':'&lt;','>':'&gt;'}[c]))+'">Müşteri sitesi</a>':'');
  // Hash only the bundled application scripts; injected script will not run.
  html=html.replaceAll('<button class="secondary" onclick="location.reload()">Yeniden dene</button>','<a class="secondary" href="">Yeniden dene</a>');
  const hashes=Array.from(html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g),m=>"'sha256-"+createHash('sha256').update(m[1].replaceAll('\r\n','\n')).digest('base64')+"'");
  const csp="default-src 'none'; script-src "+hashes.join(' ')+"; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self' "+apiURL+"; base-uri 'none'; form-action 'self'";
  html=html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'">');
  writeFileSync(resolve(out,'index.html'),html);writeFileSync(resolve(out,'.nojekyll'),'');
  if(name==='musteri'){copyFileSync(fileURLToPath(new URL('../worker/cerkezkoy-map.json',import.meta.url)),resolve(out,'cerkezkoy-map.json'));writeFileSync(resolve(out,'cerkezkoy-addresses.json'),JSON.stringify(streetDirectory(cerkezkoy)));}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(!process.env.TS_API_ORIGIN)throw Error('TS_API_ORIGIN: firma sipariş sunucusunun adresi gerekli.');
 buildWeb({root:process.argv[2]||'web-dist',api:process.env.TS_API_ORIGIN,customer:process.env.TS_CUSTOMER_URL});
}
