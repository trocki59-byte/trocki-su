import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {platformPage} from '../worker/platform-home.js';
import {managerPage,memberPage} from '../worker/platform.js';
import {customerIcon} from '../worker/customer-ui.js';
export function buildPlatformPages(destination){
 const base=JSON.parse(readFileSync(new URL('../deployment.json',import.meta.url),'utf8')).api_base;
 if(!/^https:\/\/[a-z0-9.-]+$/.test(base))throw Error('Platform sunucu adresi geçersiz.');
 const html=s=>s.replace('name="api-base" content=""','name="api-base" content="'+base+'"');
 mkdirSync(resolve(destination,'sirket'),{recursive:true});mkdirSync(resolve(destination,'musteri'),{recursive:true});
 writeFileSync(resolve(destination,'index.html'),html(platformPage));writeFileSync(resolve(destination,'sirket/index.html'),html(managerPage));writeFileSync(resolve(destination,'musteri/index.html'),html(memberPage));writeFileSync(resolve(destination,'musteri/icon.svg'),customerIcon);
 console.log('Firma platformu Pages ekranları hazır.');
}
