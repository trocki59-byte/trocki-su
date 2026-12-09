const memberBytes=new TextEncoder();
const memberHex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
const memberRandom=(n=32)=>memberHex(crypto.getRandomValues(new Uint8Array(n)));
const memberDigest=async s=>memberHex(new Uint8Array(await crypto.subtle.digest('SHA-256',memberBytes.encode(s))));
const hashOk=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
function memberEqual(a,b){
 if(!hashOk(a)||!hashOk(b))return false;
 let diff=0;for(let i=0;i<64;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
export async function getMember(request,db){
 const token=request.headers.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
 if(!token)return null;
 return db.prepare('SELECT m.id,m.username FROM member_sessions s JOIN members m ON m.id=s.member_id WHERE s.token_hash=? AND s.expires_at>? AND s.credential_salt=m.salt').bind(await memberDigest(token),Date.now()).first();
}
export async function memberApi(request,db,path,json,err,ownerId){
 const now=Date.now();
 async function limit(bucket,max,window){
  const n=await db.prepare('INSERT INTO member_limits(bucket,n,expires_at) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET n=CASE WHEN expires_at<=? THEN 1 ELSE n+1 END,expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING n').bind(await memberDigest('ugur-rate:'+bucket),now+window,now,now).first();
  if(n.n>max)err('Çok fazla deneme yapıldı. Bir süre sonra tekrar deneyin.',429);
 }
 async function session(id,username,salt){
  const token=memberRandom();
  await db.batch([
   db.prepare('DELETE FROM member_sessions WHERE expires_at<=?').bind(now),
   db.prepare('DELETE FROM member_limits WHERE expires_at<=?').bind(now),
   db.prepare('INSERT INTO member_sessions(token_hash,member_id,expires_at,credential_salt) VALUES (?,?,?,?)').bind(await memberDigest(token),id,now+7*86400000,salt)
  ]);
  return {token,username};
 }
 if(request.method==='POST'&&['/api/member/signup','/api/member/login','/api/member/recover'].includes(path)){
  const b=await request.json();
  const username=typeof b?.username==='string'?b.username.trim().toLowerCase():'';
  if(!/^[a-z0-9][a-z0-9_.-]{3,31}$/.test(username)||!hashOk(b?.secret))err('Kullanıcı adı veya şifre geçersiz.');
  const ip=request.headers.get('cf-connecting-ip')||'unavailable';
  await limit(path+':ip:'+ip,path.endsWith('/signup')?12:45,3600000);
  await limit(path+':user:'+username,path.endsWith('/signup')?6:10,900000);
  if(path.endsWith('/signup')){
   const salt=memberRandom(16),id=crypto.randomUUID(),recovery=memberRandom(16);
   const created=await db.prepare('INSERT OR IGNORE INTO members(id,username,salt,secret_hash,recovery_hash,created_at) VALUES (?,?,?,?,?,?)').bind(id,username,salt,await memberDigest(salt+':'+b.secret),await memberDigest('recovery:'+recovery),now).run();
   if(!created.meta.changes)err('Bu kullanıcı adı kullanılıyor. Başka bir ad seçin.',409);
   return json({...await session(id,username,salt),recovery},201);
  }
  const member=await db.prepare('SELECT id,salt,secret_hash,recovery_hash FROM members WHERE username=?').bind(username).first();
  if(path.endsWith('/recover')){
   const entered=typeof b.recovery==='string'?b.recovery.trim().toLowerCase():'';
   if(!/^[0-9a-f]{32}$/.test(entered)||!memberEqual(await memberDigest('recovery:'+entered),member?.recovery_hash))err('Kullanıcı adı veya kurtarma kodu doğru değil.',401);
   const salt=memberRandom(16),recovery=memberRandom(16);
   const changed=await db.prepare('UPDATE members SET salt=?,secret_hash=?,recovery_hash=? WHERE id=? AND recovery_hash=?').bind(salt,await memberDigest(salt+':'+b.secret),await memberDigest('recovery:'+recovery),member.id,member.recovery_hash).run();
   if(!changed.meta.changes)err('Kurtarma kodu artık geçerli değil.',409);
   await db.prepare('DELETE FROM member_sessions WHERE member_id=?').bind(member.id).run();
   return json({...await session(member.id,username,salt),recovery});
  }
  const candidate=await memberDigest((member?.salt??'0'.repeat(32))+':'+b.secret);
  if(!memberEqual(candidate,member?.secret_hash))err('Kullanıcı adı veya şifre doğru değil.',401);
  return json(await session(member.id,username,member.salt));
 }
 const who=await getMember(request,db);
 if(!who)err('Sipariş için müşteri hesabınıza giriş yapın.',401);
 if(path==='/api/member/logout'&&request.method==='POST'){
  await db.prepare('DELETE FROM member_sessions WHERE token_hash=?').bind(await memberDigest(request.headers.get('authorization').slice(7))).run();
  return json({ok:true});
 }
 if(path==='/api/member/account'&&request.method==='GET'){
  const [profile,orders]=await Promise.all([
   db.prepare('SELECT name,phone,address,region FROM orders WHERE customer_id=? ORDER BY created_at DESC,id DESC LIMIT 1').bind(who.id).first(),
   db.prepare('SELECT id,status,items,total,created_at FROM orders WHERE customer_id=? ORDER BY created_at DESC,id DESC LIMIT 50').bind(who.id).all()
  ]);
  return json({username:who.username,accountId:who.id,isOwner:who.id===ownerId,profile,orders:orders.results});
 }
 return json({error:'İşlem bulunamadı.'},404);
}
