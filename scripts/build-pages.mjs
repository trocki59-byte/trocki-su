import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {page} from '../worker/ui.js';
const {api_base}=JSON.parse(readFileSync('deployment.json','utf8'));if(!/^https:\/\/[a-z0-9.-]+$/.test(api_base))throw Error('API adresi geçersiz.');
mkdirSync('pages-dist',{recursive:true});writeFileSync('pages-dist/index.html',page.replace('name="api-base" content=""','name="api-base" content="'+api_base+'"'));writeFileSync('pages-dist/.nojekyll','');console.log('Troçki Su Pages client built.');
