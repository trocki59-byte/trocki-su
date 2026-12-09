export const extras=String.raw`
async function extraAdmin(tab){
 const title={customers:'Müşteriler',collections:'Tahsilatlar',reports:'Günlük rapor'}[tab];
 const target=$('#admincontent');
 target.innerHTML='<div class="panel"><h3>'+title+'</h3><div id="extra-content" aria-live="polite">Yükleniyor…</div></div>';
 const area=$('#extra-content');
 try{
  if(tab==='customers'){
   const rows=await api('admin/customers');
   if(!area.isConnected)return;
   area.innerHTML='<p class="sub">Kayıtlı müşteriler ve son siparişlerindeki iletişim bilgileri. En yeni 250 hesap gösterilir.</p>'+(rows.length?rows.map(r=>'<article class="order"><h3>'+esc(r.name||r.username)+'</h3><p>'+esc(r.username)+(r.phone?' · '+esc(r.phone):'')+(r.region?' · '+esc(r.region):'')+'</p><small>'+r.orders+' sipariş</small></article>').join(''):'<p>Henüz müşteri yok.</p>');
  }else if(tab==='collections'){
   const rows=await api('admin/collections');
   if(!area.isConnected)return;
   area.innerHTML='<p class="sub">Teslim edilmiş siparişlerin tam ödemesini kaydeder. Karttan para çekilmez. En yeni 300 kayıt gösterilir.</p>'+(rows.length?rows.map(r=>'<article class="order"><h3>'+esc(r.name)+' · '+money(r.total)+'</h3><small>#'+esc(r.id.slice(0,8).toUpperCase())+'</small>'+(r.collected_at?'<p>Tahsil edildi · '+esc(r.method)+' · '+new Date(r.collected_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})+'</p>':'<form class="order-controls" data-collect="'+esc(r.id)+'"><select name="method" aria-label="Ödeme yöntemi"><option'+(r.payment==='Nakit'?' selected':'')+'>Nakit</option><option'+(r.payment==='Kart'?' selected':'')+'>Kart</option></select><button class="primary">Tahsilatı kaydet</button></form>')+'</article>').join(''):'<p>Henüz teslim edilmiş sipariş yok.</p>');
   area.querySelectorAll('[data-collect]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();if(!confirm('Ödemenin tamamını aldınız mı? Bu işlem tahsilatı kaydeder.'))return;const b=f.querySelector('button');b.disabled=true;try{await api('admin/collections/'+f.dataset.collect,'POST',Object.fromEntries(new FormData(f)));await extraAdmin(tab);toast('Tahsilat kaydedildi.')}catch(err){b.disabled=false;toast(err.message)}});
  }else{
   const day=new Date(Date.now()+10800000).toISOString().slice(0,10);
   area.innerHTML='<form id="report-form" class="row"><label>Rapor tarihi<input name="date" type="date" required value="'+day+'"></label><button class="secondary">Göster</button></form><div id="report-data" aria-live="polite"></div>';
   const form=area.querySelector('form'),report=area.querySelector('#report-data');
   const run=async()=>{report.textContent='Yükleniyor…';try{
    const r=await api('admin/reports?date='+encodeURIComponent(form.elements.date.value));
    report.innerHTML='<div class="stats">'+[['O gün alınan sipariş',r.orders],['Bunlardan teslim edilen',r.delivered],['O gün tahsil edilen',money(r.total)],['Tahsil edilen sipariş',r.count],['Nakit',money(r.cash)],['Kart',money(r.card)],['Tüm bekleyen tahsilat',money(r.pending)]].map(([label,n])=>'<div class="stat"><small>'+label+'</small><strong>'+n+'</strong></div>').join('')+'</div><p class="sub">Tarih Türkiye saatine göre hesaplanır.</p>';
   }catch(error){report.textContent=error.message}};
   form.onsubmit=e=>{e.preventDefault();run()};await run();
  }
 }catch(e){if(area.isConnected)area.textContent=e.message}
}
`;
