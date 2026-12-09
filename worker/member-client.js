// Derive the login secret in the browser, before contacting the server.
export async function deriveMemberSecret(username,password){
 const e=new TextEncoder(),u=username.trim().toLowerCase();
 const key=await crypto.subtle.importKey('raw',e.encode(password),'PBKDF2',false,['deriveBits']);
 const result=await crypto.subtle.deriveBits({name:'PBKDF2',salt:e.encode('ugur-su-members-v1:'+u),iterations:600000,hash:'SHA-256'},key,256);
 return Array.from(new Uint8Array(result),b=>b.toString(16).padStart(2,'0')).join('');
}
