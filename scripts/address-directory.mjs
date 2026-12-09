export function streetDirectory(map){
 const plots=map.neighborhoods.map(([name,rings])=>{
  const out=new Set(), bounds=[Infinity,Infinity,-Infinity,-Infinity];
  for(const points of rings)for(const [y,x] of points){
   bounds[0]=Math.min(y,bounds[0]);bounds[1]=Math.min(x,bounds[1]);
   bounds[2]=Math.max(y,bounds[2]);bounds[3]=Math.max(x,bounds[3]);
  }
  return {name,rings,bounds,out};
 });
 const contains=(ring,y,x)=>{
  let inRing=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [a,b]=ring[i],[c,d]=ring[j];
   if((a>y)!==(c>y)&&x<(d-b)*(y-a)/(c-a)+b)inRing=!inRing;
  }
  return inRing;
 };
 for(const [raw,points] of map.roads){
  const name=raw.trim();if(!name)continue;
  for(const p of plots){
   if(p.out.has(name))continue;
   const [y0,x0,y1,x1]=p.bounds;
   const inside=(y,x)=>y>=y0&&y<=y1&&x>=x0&&x<=x1&&p.rings.some(r=>contains(r,y,x));
   if(points.some(([y,x])=>inside(y,x))){p.out.add(name);continue}
   for(let i=1;i<points.length;i++){
    const [a,b]=points[i-1],[c,d]=points[i];
    if(Math.max(a,c)<y0||Math.min(a,c)>y1||Math.max(b,d)<x0||Math.min(b,d)>x1)continue;
    const steps=Math.min(256,Math.ceil(Math.max(Math.abs(a-c),Math.abs(b-d))/.0002));
    let found=false;
    for(let n=1;n<steps;n++)if(inside(a+(c-a)*n/steps,b+(d-b)*n/steps)){found=true;break}
    if(found){p.out.add(name);break}
   }
  }
 }
 const compare=new Intl.Collator('tr-TR',{numeric:true,sensitivity:'base'}).compare;
 return Object.fromEntries(plots.sort((a,b)=>compare(a.name,b.name)).map(({name,out})=>[name,Array.from(out).sort(compare)]));
}

export function mergeAddress(value,previous,next){
 const trim=s=>s.trim().replace(/^,\s*|,\s*$/g,'').trim();
 let details=trim(value);
 if(previous&&(details===previous||details.startsWith(previous+',')))details=trim(details.slice(previous.length));
 if(next&&(details===next||details.startsWith(next+',')))return details;
 return [next,details].filter(Boolean).join(', ');
}

export const directoryControls='<fieldset class="field" id="address-directory"><legend>Çerkezköy adres seçimi</legend><div class="row fields"><div class="field"><label for="district-neighborhood">Mahalle</label><select id="district-neighborhood" disabled><option>Mahalleler yükleniyor…</option></select></div><div class="field"><label for="district-street">Sokak / cadde</label><select id="district-street" disabled><option>Önce mahalle seçin</option></select></div></div><button type="button" class="secondary" id="insert-directory-address" hidden>Seçimi adrese ekle</button><p class="sub" id="directory-status" role="status">Adresinizi listeden seçin ya da aşağıya elle yazın.</p></fieldset>';

export function bindAddressDirectory(form){
 const neighborhood=form.querySelector('#district-neighborhood'),street=form.querySelector('#district-street'),address=form.querySelector('#address');
 const status=form.querySelector('#directory-status'),add=form.querySelector('#insert-directory-address');
 if(!neighborhood||!street||!address||!status||!add)return;
 const tell=s=>status.textContent=s;
 const setOptions=(select,placeholder,list=[])=>select.replaceChildren(new Option(placeholder,''),...list.map(n=>new Option(n,n)));
 let previous='', directory={};
 const prefix=()=>[neighborhood.value,street.value].filter(Boolean).join(', ');
 const safeToReplace=()=>!address.value.trim()||(previous&&(address.value.trim()===previous||address.value.trim().startsWith(previous+',')));
 const apply=(next)=>{
  const value=mergeAddress(address.value,previous,next);
  if(value.length>address.maxLength){tell('Adres çok uzun. Lütfen elle düzenleyin.');return}
  address.value=value;address.dataset.edited='1';previous=next;add.hidden=true;
  if(next)tell('Adres eklendi. Bina, kat ve daire bilgilerini tamamlayın.');
 };
 neighborhood.onchange=()=>{
  const list=Object.hasOwn(directory,neighborhood.value)?directory[neighborhood.value]:[];
  setOptions(street,neighborhood.value?(list.length?'Sokak veya cadde seçin':'Listede sokak yok'):'Önce mahalle seçin',list);
  street.disabled=list.length===0;add.hidden=!neighborhood.value;
  if(previous&&safeToReplace())apply('');
  add.hidden=!neighborhood.value;
  tell(list.length?'Sokaklar mahalleye göre listelendi.':neighborhood.value?'Sokağı açık adres alanına elle yazabilirsiniz.':'Mahalle seçebilir veya adresi elle yazabilirsiniz.');
 };
 street.onchange=()=>{
  if(!street.value)return;
  if(safeToReplace())apply(prefix());
  else{add.hidden=false;tell('Kayıtlı veya yazdığınız adres korunuyor. Yeni seçimi eklemek için düğmeye dokunun.')}
 };
 add.onclick=()=>{if(neighborhood.value){apply(prefix());address.focus()}};
 fetch(new URL('./cerkezkoy-addresses.json',document.baseURI),{cache:'no-cache'})
  .then(r=>{if(!r.ok)throw Error();return r.json()})
  .then(data=>{if(!form.isConnected)return;directory=data;setOptions(neighborhood,'Mahalle seçin',Object.keys(data));neighborhood.disabled=false})
  .catch(()=>{if(!form.isConnected)return;setOptions(neighborhood,'Adres listesi açılamadı');tell('Adres listesi yüklenemedi. Açık adresi elle yazabilirsiniz.')});
}
