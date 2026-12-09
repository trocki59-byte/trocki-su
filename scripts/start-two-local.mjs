import {createServer} from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {listenInstallation} from './standalone.mjs';
import {buildWeb} from './build-two-web.mjs';
const api='http://localhost:4185',customerOrigin='http://localhost:4186',companyOrigin='http://localhost:4187';
const path='yerel-web';
buildWeb({root:path,api,customer:customerOrigin});
mkdirSync('veri',{recursive:true,mode:0o700});
listenInstallation({port:4185,origin:api,dbPath:'veri/trocki-su.sqlite',customerOrigin,companyOrigin});
for(const [port,kind] of [[4186,'musteri'],[4187,'sirket']]){
 const app=createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  const f=p==='/'||p==='/index.html'?'index.html':p==='/cerkezkoy-map.json'&&kind==='musteri'?'cerkezkoy-map.json':null;
  if(!f){res.writeHead(404).end();return}
  res.writeHead(200,{'content-type':f.endsWith('.html')?'text/html; charset=utf-8':'application/json; charset=utf-8','cache-control':'no-store'}).end(readFileSync(path+'/'+kind+'/'+f));
 });
 app.on('error',err=>{console.error('Yerel bağlantı açılamadı:',err.message);process.exit(1)});
 app.listen(port,'127.0.0.1',()=>console.log((kind==='musteri'?'Müşteri uygulaması: ':'Şirket uygulaması: ')+'http://localhost:'+port+'/'));
}
