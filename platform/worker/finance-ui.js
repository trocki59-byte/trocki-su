export const financeUI=String.raw`
const financeViews=['suppliers','purchase-invoices','sale-invoices','cash','bank'];
const finApi=(path,method='GET',body)=>api('/finance/'+path,method,body);
const finOpt=(v,t)=>'<option value="'+esc(v)+'">'+esc(t)+'</option>';
const finLbl=(caption,input)=>'<label>'+caption+input+'</label>';
const finField=(name,required=false,value='')=>'<input name="'+name+'" type="text" maxlength="120" '+(required?'required ':'')+'value="'+esc(value)+'">';
const finDate=()=>'<input name="day" type="date" value="'+new Date().toLocaleDateString('en-CA',{timeZone:'Europe/Istanbul'})+'" required>';
const finButton=(label)=>'<button type="submit" class="btn primary">'+label+'</button>';
const finInfo=s=>'<p class="muted">'+esc(s)+'</p>';
const finPanel=(t,b)=>'<section class="panel" style="margin:14px 0"><h2>'+t+'</h2>'+b+'</section>';
function finSave(form,handler,refresh=()=>financeView($('#content'),view)){
 const btn=form.querySelector('button[type="submit"]');
 form.onsubmit=async e=>{e.preventDefault();if(btn.disabled)return;btn.disabled=true;try{await handler(new FormData(form));toast('Kaydedildi.');if(form.isConnected)await refresh();}catch(e){toast(e.message);btn.disabled=false;}};
}
function finMoney(v){
 const s=String(v??'').trim().replace(',','.');
 if(!/^\d{1,9}(\.\d{1,2})?$/.test(s))throw Error('Geçerli tutar veya yüzde girin.');
 return Math.round(Number(s)*100);
}
async function financeView(el,current){
 const titles={suppliers:'Tedarikçiler','purchase-invoices':'Alış Faturaları','sale-invoices':'Satış Faturaları',cash:'Kasa',bank:'Banka'};
 el.innerHTML=heading(titles[current],'Şirket içi kayıtlar')+'<div role="status">Yükleniyor…</div>';
 const active=()=>current===view&&el.isConnected;
 try{
  if(current==='suppliers'){
   const rows=await finApi('suppliers');if(!active())return;
   el.innerHTML=heading('Tedarikçiler','Tedarikçi kartlarını alış faturalarında kullanın.')+
    finPanel('Yeni tedarikçi','<form id="fin-supplier"><div class="formgrid">'+finLbl('Firma adı',finField('name',true))+finLbl('Telefon',finField('phone'))+finLbl('Adres',finField('address'))+finLbl('Tedarik ettiği markalar',finField('brands'))+'</div>'+finButton('Tedarikçiyi ekle')+'</form>')+
    '<div class="toolbar"><input id="fin-search" class="search" type="search" placeholder="Ad veya marka ara" aria-label="Tedarikçi ara"></div><div id="fin-sup-list"></div>';
   finSave(el.querySelector('#fin-supplier'),d=>finApi('suppliers','POST',Object.fromEntries(d)));
   const show=()=>{
    const target=el.querySelector('#fin-sup-list'),q=el.querySelector('#fin-search').value.toLocaleLowerCase('tr-TR');
    const found=rows.filter(r=>[r.name,r.phone,r.address,r.brands].join(' ').toLocaleLowerCase('tr-TR').includes(q));
    target.innerHTML=found.map(r=>finPanel(esc(r.name),'<details><summary>Düzenle</summary><form data-supplier="'+esc(r.id)+'"><div class="formgrid">'+['name','phone','address','brands'].map((f,i)=>finLbl(['Firma adı','Telefon','Adres','Markalar'][i],finField(f,i===0,r[f]))).join('')+'</div>'+finButton('Kaydet')+'</form></details>'+finInfo([r.phone,r.address,r.brands].filter(Boolean).join(' · ')))).join('')||finInfo('Tedarikçi bulunamadı.');
    target.querySelectorAll('form').forEach(f=>finSave(f,d=>finApi('suppliers','POST',{...Object.fromEntries(d),id:f.dataset.supplier})));
   };
   el.querySelector('#fin-search').oninput=show;show();return;
  }
  if(current==='purchase-invoices'||current==='sale-invoices'){
   const purchase=current==='purchase-invoices',kind=purchase?'purchase':'sale';
   const [all,suppliers]=await Promise.all([finApi('invoices'),purchase?finApi('suppliers'):Promise.resolve([])]);if(!active())return;
   const parties=purchase?suppliers:state.customers,rows=all.filter(i=>i.kind===kind),used=new Set(all.map(i=>i.order_id).filter(Boolean));
   const ordersOpt=()=>finOpt('','Siparişsiz satış')+orders.filter(o=>!used.has(o.id)).map(o=>finOpt(o.id,(o.customer_name||'')+' · '+money(o.total)+' · #'+o.id.slice(0,8))).join('');
   const prod=finOpt('','Ürün seçin')+state.products.filter(p=>p.active).map(p=>finOpt(p.id,p.name+' '+p.size)).join('');
   const line=()=>'<div class="panel fin-line" style="margin:10px 0"><div class="formgrid">'+finLbl('Ürün','<select name="product_id" required>'+prod+'</select>')+finLbl('Adet','<input name="qty" required type="number" min="1" max="100000" value="1">')+finLbl('Birim fiyatı (₺)','<input name="price" inputmode="decimal" required value="0">')+[1,2,3].map(i=>finLbl('İskonto '+i+' %','<input name="d'+i+'" inputmode="decimal" value="0" required>')).join('')+finLbl('KDV %','<input name="vat" inputmode="decimal" value="0" required>')+'</div><button type="button" class="btn" data-fin-remove>Satırı kaldır</button></div>';
   el.innerHTML=heading(titles[current],purchase?'Kesinleştirilen alış faturası stoğa giriş yapar.':'Siparişe bağlı fatura stoğu ikinci kez düşürmez.')+
    finPanel('Yeni fatura taslağı','<form id="fin-invoice"><div class="formgrid">'+finLbl('Fatura numarası',finField('number',true))+finLbl('Tarih',finDate())+finLbl(purchase?'Tedarikçi':'Müşteri','<select name="party_id" required>'+finOpt('','Seçin')+parties.map(p=>finOpt(p.id,p.name)).join('')+'</select>')+(purchase?'':finLbl('Mevcut sipariş','<select name="order_id">'+ordersOpt()+'</select>'))+'</div><div id="fin-lines">'+line()+'</div><button id="fin-add" type="button" class="btn">＋ Ürün satırı</button> '+finButton('Taslak kaydet')+'</form>')+
    finPanel('Kayıtlı faturalar',rows.map(i=>'<article class="panel" style="margin:8px 0"><b>'+esc(i.number)+' · '+esc(i.party_name)+'</b><p>'+esc(i.issued)+' · '+money(i.total)+' · '+(i.status==='posted'?'Kesinleşti · Kalan: '+money(Math.max(0,i.total-i.paid)):'Taslak')+'</p><button type="button" class="btn" data-fin-detail="'+esc(i.id)+'">Ayrıntı</button> '+(i.status==='draft'?'<button type="button" class="btn primary" data-fin-post="'+esc(i.id)+'">Kesinleştir</button> <button type="button" class="btn" data-fin-discard="'+esc(i.id)+'">Taslağı sil</button>':'')+'<div data-fin-info></div></article>').join('')||finInfo('Henüz kayıt yok.'));
   const form=el.querySelector('#fin-invoice'),lines=form.querySelector('#fin-lines'),order=form.elements.order_id,add=form.querySelector('#fin-add');
   if(order)order.onchange=()=>{const o=orders.find(x=>x.id===order.value);if(o)form.elements.party_id.value=o.customer_id;lines.hidden=!!o;add.hidden=!!o;lines.querySelectorAll('input,select,button').forEach(x=>x.disabled=!!o);};
   add.onclick=()=>{if(lines.children.length<40)lines.insertAdjacentHTML('beforeend',line());};
   lines.addEventListener('click',e=>{if(e.target.matches('[data-fin-remove]')&&lines.children.length>1)e.target.closest('.fin-line').remove();});
   lines.addEventListener('change',e=>{if(e.target.name!=='product_id'||purchase)return;const p=state.products.find(p=>p.id===e.target.value);if(p)e.target.closest('.fin-line').querySelector('[name="price"]').value=(p.price/100).toFixed(2);});
   finSave(form,d=>finApi('invoices','POST',{kind,party_id:d.get('party_id'),number:d.get('number'),issued:d.get('day'),order_id:d.get('order_id')||null,lines:order?.value?[]:Array.from(lines.children,r=>{const get=n=>r.querySelector('[name="'+n+'"]').value;return {product_id:get('product_id'),qty:Number(get('qty')),price:finMoney(get('price')),discounts:[1,2,3].map(i=>finMoney(get('d'+i))),vat:finMoney(get('vat'))};})}));
   const op=(selector,verb,prompt)=>el.querySelectorAll(selector).forEach(btn=>btn.onclick=async()=>{if(!confirm(prompt))return;btn.disabled=true;try{await finApi(verb,'POST',{id:btn.getAttribute(selector.slice(1,-1))});toast('Kaydedildi.');if(verb==='post')await load();else if(active())await financeView(el,current);}catch(e){toast(e.message);btn.disabled=false;}});
   op('[data-fin-post]','post','Fatura kesinleşsin mi? Stok hareketi işlenebilir.');
   op('[data-fin-discard]','discard','Bu taslak silinsin mi?');
   el.querySelectorAll('[data-fin-detail]').forEach(btn=>btn.onclick=async()=>{try{const i=await finApi('invoice?id='+encodeURIComponent(btn.dataset.finDetail)),t=btn.parentElement.querySelector('[data-fin-info]');t.innerHTML='<ul>'+i.lines.map(l=>'<li>'+esc(l.name)+' · '+l.qty+' adet · '+money(l.total)+' · iskonto '+JSON.parse(l.discounts).map(d=>'%'+(d/100)).join(' / ')+'</li>').join('')+'</ul>';}catch(e){toast(e.message);}});
   return;
  }
  const bank=current==='bank',[report,accounts,invoices]=await Promise.all([finApi('movements'),bank?finApi('accounts'):Promise.resolve([]),finApi('invoices')]);if(!active())return;
  const list=report.records.filter(m=>bank?m.method==='Havale':m.method!=='Havale');
  el.innerHTML=heading(titles[current],bank?'Gelen havale ve banka ödemelerini elle kaydedin.':'Nakit tahsilat ve ödemeleri takip edin. Kart ayrı gösterilir.',bank?'':'<button type="button" class="btn" data-nav="collections">Sipariş tahsilatları</button>')+
   finPanel('Bakiyeler',bank?'<p>Toplam banka hareketi: <b>'+money(report.balance.Havale)+'</b></p>'+accounts.map(a=>'<p>'+esc(a.name)+' · '+money(a.balance)+'</p>').join('')+(list.some(x=>!x.account_id)?finInfo('Eski havaleler hesap atanmadan gösterilir.'):'')+'<form id="fin-account">'+finLbl('Banka hesabı adı',finField('name',true))+finButton('Hesap ekle')+'</form>':'<p>Nakit: <b>'+money(report.balance.Nakit)+'</b> · Kart: '+money(report.balance.Kart)+'</p>')+
   finPanel('Yeni hareket',bank&&!accounts.length?finInfo('Önce bir banka hesabı ekleyin.'):'<form id="fin-move"><div class="formgrid">'+finLbl('İşlem','<select name="direction"><option value="in">Tahsilat</option><option value="out">Ödeme</option></select>')+finLbl('Tutar (₺)','<input name="amount" required inputmode="decimal">')+finLbl('Tarih',finDate())+(bank?finLbl('Banka hesabı','<select name="account_id" required>'+accounts.map(a=>finOpt(a.id,a.name)).join('')+'</select>'):finLbl('Yöntem','<select name="method"><option>Nakit</option><option>Kart</option></select>'))+finLbl('İlgili fatura','<select name="invoice_id"></select>')+finLbl('Açıklama',finField('note'))+'</div>'+finButton(bank?'Banka hareketini kaydet':'Kasa hareketini kaydet')+'</form>')+
   finPanel('Son hareketler',list.map(m=>{const invoice=invoices.find(i=>i.id===m.invoice_id),a=accounts.find(a=>a.id===m.account_id);return '<p>'+esc(m.day)+' · '+esc(a?.name||m.method)+' · '+(m.direction==='in'?'+':'−')+money(m.amount)+' · '+esc([invoice?.party_name,m.note].filter(Boolean).join(' · '))+'</p>';}).join('')||finInfo('Henüz hareket yok.'));
  const acct=el.querySelector('#fin-account');if(acct)finSave(acct,d=>finApi('accounts','POST',Object.fromEntries(d)));
  const move=el.querySelector('#fin-move');if(move){
   const key=crypto.randomUUID(),select=move.elements.invoice_id,dir=move.elements.direction;
   const filter=()=>{select.innerHTML=finOpt('','Faturasız hareket')+invoices.filter(i=>i.status==='posted'&&i.paid<i.total&&i.kind===(dir.value==='in'?'sale':'purchase')).map(i=>finOpt(i.id,i.number+' · '+i.party_name+' · '+money(i.total-i.paid))).join('');};
   dir.onchange=filter;filter();
   select.onchange=()=>{const i=invoices.find(x=>x.id===select.value);if(i)move.elements.amount.value=((i.total-i.paid)/100).toFixed(2);};
   finSave(move,d=>finApi('movements','POST',{...Object.fromEntries(d),method:bank?'Havale':d.get('method'),amount:finMoney(d.get('amount')),request_id:key}));
  }
 }catch(e){if(active()){el.innerHTML=heading(titles[current],'');const m=document.createElement('p');m.textContent=e.message;el.append(m);}}
}
`;
