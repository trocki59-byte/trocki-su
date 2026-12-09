import {bindAddressDirectory, directoryControls, mergeAddress} from './address-directory.mjs';
import {extras} from './company-extras.mjs';
import {page} from '../worker/ui.js';

const header=page.match(/<header>[\s\S]*?<\/header>/)[0];
const staffButtons=/<button type="button" data-view="(?:admin|driver)">[^<]*<\/button>/g;
const standaloneBrand=header.match(/<a class="brand"[\s\S]+?<\/a>/)[0];
const theme=header.match(/<button type="button" class="theme-toggle"[\s\S]+?<\/button>/)[0];
export const customerPage=page.replace(header,header.replace(staffButtons,''))
 .replace('<div><button data-view="admin">Şirket girişi</button> · <button data-view="driver">Dağıtıcı girişi</button></div>','')
 .replace(/\+\(account\.isOwner\?.*?\)\+/,"+")
 .replace("function setView(v){","function setView(v){if(!['shop','cart','track','account'].includes(v))v='shop';")
 .replace("else if(view==='admin'||view==='driver')staff();",'')
 .replace('<div class="field"><label for="address">Açık adres',directoryControls+'<div class="field"><label for="address">Açık adres')
 .replace("bindLocationForm($('#checkout'));","bindLocationForm($('#checkout'));bindAddressDirectory($('#checkout'));")
 .replace('function basket(){',mergeAddress.toString()+'\n'+bindAddressDirectory.toString()+'\nfunction basket(){')
 .replace(/async function staff\(\)[\s\S]*?(?=document\.addEventListener\('click')/,'');
function separateStaff(view,title){
 const nav='<nav aria-label="Personel menüsü"><details id="entry-menu" hidden><summary>Menü</summary></details></nav>';
 return page.replace(header,'<header><div class="top">'+standaloneBrand.replace('href="#shop"','href="'+(view==='admin'?'/sirket':'/dagitim')+'"')+nav+'<a href="/">Müşteri sitesi</a>'+theme+'<span hidden id="count"></span><span hidden id="accountNav"></span></div></header>')
 .replace('<title>TROÇKİ SU · Su siparişi</title>','<title>'+title+'</title>')
 .replace("function setView(v){","function setView(v){v='"+view+"';")
 .replace('<div><button data-view="admin">Şirket girişi</button> · <button data-view="driver">Dağıtıcı girişi</button></div>','')
 .replace("if(!key&&!memberToken){login();return}","if(view==='driver'&&!key){login();return}")
 .replace("function login(message=''){","function login(message=''){if(view==='admin')return companyLogin(message);")
 .replace("$('#logout').onclick=async()=>{","$('#logout').onclick=async()=>{if(view==='admin'){try{await api('installation/logout','POST',{});location.reload()}catch(err){toast(err.message)}return}");
}
const loginScript=String.raw`
async function companyLogin(message=''){
 app.innerHTML='<div class="loader">Şirket paneli açılıyor…</div>';
 let state;
 try{state=await api('installation/status')}catch(e){app.innerHTML='<div class="panel error">'+esc(e.message)+' <button class="secondary" onclick="location.reload()">Yeniden dene</button></div>';return}
 const fresh=!state.configured;
 const fields=fresh?'<p>Bu firmanın yönetici hesabını oluşturun. Kurulum kodu, programı başlatan kişinin ekranında yazar.</p><div class="field"><label>Kurulum kodu<input name="code" required autocomplete="off"></label></div><div class="field"><label>Şirket adı<input name="company" minlength="2" maxlength="100" required autocomplete="organization"></label></div><div class="field"><label>Ticari unvan<input name="legalTitle" minlength="2" maxlength="160" required></label></div><div class="field"><label>Yetkili kişi<input name="contact" minlength="2" maxlength="100" required autocomplete="name"></label></div>':'';
 app.innerHTML='<div class="narrow panel" style="max-width:480px;margin:45px auto"><div class="eyebrow" style="color:var(--green)">TROÇKİ SU · YÖNETİM</div><h2 style="margin:16px 0">'+(fresh?'İlk şirket kurulumu':'Şirket girişi')+'</h2><form id="company-login">'+fields+'<div class="field"><label>Yönetici şifresi<input name="password" type="password" required maxlength="256" '+(fresh?'minlength="12" autocomplete="new-password"':'autocomplete="current-password"')+'></label>'+(fresh?'<small>En az 12 karakter. Harf, rakam veya simge zorunluluğu yok.</small>':'')+'</div><div id="company-login-error" class="sub" role="alert">'+(!fresh&&message&&message!=='Personel şifresi geçersiz.'?esc(message):'')+'</div><button type="submit" class="primary full">'+(fresh?'Şirketi kur':'Giriş yap')+'</button></form></div>';
 $('#company-login').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget, btn=form.querySelector('button');btn.disabled=true;
  try{const entry=await api('installation/'+(fresh?'setup':'login'),'POST',Object.fromEntries(new FormData(form)));companyToken=entry.token||'';await loadCatalog();await staff()}
  catch(err){$('#company-login-error').textContent=err.message;btn.disabled=false}
 };
}
`;
export const companyPage=separateStaff('admin','Troçki Su Yönetim · Şirket paneli')
 .replace("let key=sessionStorage.getItem('ugur-staff')||'';","let key='', companyToken='';")
 .replace("'content-type':'application/json',...", "'content-type':'application/json',...(companyToken&&(path.startsWith('admin/')||path==='session'||path==='installation/logout')?{'x-company-session':companyToken}:{}),...")
 .replace("if(staffPath){key='';","if(staffPath){companyToken='';key='';")
 .replace("['products','Ürünler ve stok'],['settings','Şirket ayarları']", "['products','Ürünler ve stok'],['customers','Müşteriler'],['collections','Tahsilatlar'],['reports','Raporlar'],['settings','Şirket ayarları']")
 .replace("else if(adminTab==='products')productAdmin();else settingAdmin()", "else if(adminTab==='products')productAdmin();else if(adminTab==='settings')settingAdmin();else extraAdmin(adminTab)")
 .replace('async function staff(){',loginScript+extras+'\nasync function staff(){');
export const driverPage=separateStaff('driver','Troçki Su Dağıtım');
