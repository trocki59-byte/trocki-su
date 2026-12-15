import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {deflateSync} from 'node:zlib';
import {platformPage} from '../worker/platform-home.js';
import {managerPage,memberPage,pwaPage,pwaWorker} from '../worker/platform.js';
import {customerIcon} from '../worker/customer-ui.js';
export function buildPlatformPages(destination){
 const base=JSON.parse(readFileSync(new URL('../deployment.json',import.meta.url),'utf8')).api_base;
 if(!/^https:\/\/[a-z0-9.-]+$/.test(base))throw Error('Platform sunucu adresi geçersiz.');
 const html=s=>s.replace('name="api-base" content=""','name="api-base" content="'+base+'"');
 mkdirSync(resolve(destination,'sirket'),{recursive:true});mkdirSync(resolve(destination,'musteri'),{recursive:true});
 writeFileSync(resolve(destination,'index.html'),html(platformPage));writeFileSync(resolve(destination,'sirket/index.html'),html(pwaPage(managerPage,'sirket')));writeFileSync(resolve(destination,'musteri/index.html'),html(pwaPage(memberPage,'musteri')));writeFileSync(resolve(destination,'musteri/icon.svg'),customerIcon);
 for(const role of ['sirket','musteri'])writeFileSync(resolve(destination,role,'sw.js'),pwaWorker);
 mkdirSync(resolve(destination,'icons'),{recursive:true});
 for(const role of ['sirket','musteri'])for(const size of [192,512])writeFileSync(resolve(destination,'icons',role+'-'+size+'.png'),makeIcon(size,role));
 console.log('Firma platformu Pages ekranları hazır.');
}

function makeIcon(n,role){
 const crc=b=>{let x=0xffffffff;for(const v of b){x^=v;for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0)}return (x^0xffffffff)>>>0};
 const chunk=(name,data)=>{const tag=Buffer.from(name),z=Buffer.alloc(12+data.length);z.writeUInt32BE(data.length,0);tag.copy(z,4);data.copy(z,8);z.writeUInt32BE(crc(Buffer.concat([tag,data])),8+data.length);return z};
 const header=Buffer.alloc(13);header.writeUInt32BE(n,0);header.writeUInt32BE(n,4);header[8]=8;header[9]=2;
 const raw=Buffer.alloc(n*(1+n*3));for(let y=0;y<n;y++)for(let x=0;x<n;x++){const xx=(x-n/2)/n,yy=(y-n/2)/n;const drop=(xx*xx+(yy-.12)**2<.055&&yy>-.02)||(yy>=-.31&&yy<=.09&&Math.abs(xx)<(yy+.31)*.58);const i=y*(1+n*3)+1+x*3;const c=drop?(role==='sirket'?[111,216,184]:[134,210,255]):(role==='sirket'?[13,81,79]:[19,59,93]);raw[i]=c[0];raw[i+1]=c[1];raw[i+2]=c[2]}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
