// A suggestion only: never save or transmit the position, or infer a house number.
export function suggestCerkezkoyAddress(data,lat,lon,accuracy){
 if(![lat,lon,accuracy].every(Number.isFinite)||accuracy<0||accuracy>120)return null;
 const contains=(ring)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [ay,ax]=ring[i],[by,bx]=ring[j];
  if((ay>lat)!==(by>lat)&&lon<(bx-ax)*(lat-ay)/(by-ay)+ax)inside=!inside;
 }return inside};
 if(!data.district.some(contains))return null;
 const matches=data.neighborhoods.filter(([,rings])=>rings.some(contains));
 const neighborhood=matches.length===1?matches[0][0]:'';
 const sy=111195,sx=sy*Math.cos(lat*Math.PI/180);
 let best=Math.min(100,Math.max(32,accuracy+15))**2,street='';
 for(const [name,points] of data.roads){
  for(let i=1;i<points.length;i++){
   const [ay,ax]=points[i-1],[by,bx]=points[i];
   const x=(ax-lon)*sx,y=(ay-lat)*sy,dx=(bx-ax)*sx,dy=(by-ay)*sy;
   const p=dx*dx+dy*dy,t=p?Math.min(1,Math.max(0,-(x*dx+y*dy)/p)):0;
   const distance=(x+t*dx)**2+(y+t*dy)**2;
   if(distance<best){best=distance;street=name}
  }
 }
 return neighborhood||street?{neighborhood,street}:null;
}

export function bindLocationForm(form){
 const button=form.querySelector('#locate-address'),status=form.querySelector('#location-status');
 const apply=form.querySelector('#use-address'),address=form.querySelector('#address');
 let suggestion='',dataRequest;
 const tell=(message)=>{if(status.isConnected)status.textContent=message};
 const fail=(message)=>{button.disabled=false;tell(message)};
 apply.onclick=()=>{
  if(!suggestion)return;
  const entered=address.value.trim();
  if(entered.startsWith(suggestion)){address.focus();return}
  const next=suggestion+(entered?', '+entered:', ');
  if(next.length>address.maxLength){tell('Adres alanı dolu. Öneriyi kontrol edip adresi elle düzenleyin: '+suggestion);return}
  address.value=next;address.focus();address.setSelectionRange(next.length,next.length);
  apply.hidden=true;tell('Öneri eklendi. Bina, kat ve daire bilgilerini tamamlayın.');
 };
 button.onclick=()=>{
  apply.hidden=true;suggestion='';
  if(!navigator.geolocation){fail('Bu tarayıcı konum paylaşımını desteklemiyor. Adresi elle yazabilirsiniz.');return}
  button.disabled=true;tell('Konum bekleniyor…');
  const lookup=async({coords})=>{
   try{
    if(!Number.isFinite(coords.accuracy)||coords.accuracy>120){fail('Konum yeterince kesin değil. Tekrar deneyin veya adresi elle yazın.');return}
    dataRequest??=fetch(new URL('./cerkezkoy-map.json',document.baseURI)).then(r=>{if(!r.ok)throw Error('map');return r.json()});
    const result=suggestCerkezkoyAddress(await dataRequest,coords.latitude,coords.longitude,coords.accuracy);
    if(!form.isConnected)return;
    if(!result){fail('Bu konum için Çerkezköy adres önerisi bulunamadı. Adresi elle yazabilirsiniz.');return}
    suggestion=[result.neighborhood,result.street,'Çerkezköy / Tekirdağ'].filter(Boolean).join(', ');
    tell('Öneri: '+suggestion+'. Doğruysa adrese ekleyin.');apply.hidden=false;button.disabled=false;
   }catch{dataRequest=null;fail('Adres önerisi yüklenemedi. Adresi elle yazabilirsiniz.')}
  };
  try{navigator.geolocation.getCurrentPosition(lookup,e=>fail(e.code===1?'Konum izni verilmedi. Adresi elle yazabilirsiniz.':'Konum alınamadı. Tekrar deneyin veya adresi elle yazın.'),{enableHighAccuracy:true,timeout:12000,maximumAge:0})}
  catch{fail('Konum alınamadı. Adresi elle yazabilirsiniz.')}
 };
}
