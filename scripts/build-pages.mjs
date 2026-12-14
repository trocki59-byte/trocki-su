import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {page} from '../worker/ui.js';
import {customerPage,customerIcon,customerManifest} from '../worker/customer-ui.js';
const {api_base}=JSON.parse(readFileSync('deployment.json','utf8'));if(!/^https:\/\/[a-z0-9.-]+$/.test(api_base))throw Error('API adresi geçersiz.');
mkdirSync('pages-dist',{recursive:true});writeFileSync('pages-dist/index.html',page.replace('name="api-base" content=""','name="api-base" content="'+api_base+'"'));writeFileSync('pages-dist/.nojekyll','');console.log('Troçki Su Pages client built.');

mkdirSync('pages-dist/musteri',{recursive:true});writeFileSync('pages-dist/musteri/index.html',customerPage.replace('name="api-base" content=""','name="api-base" content="'+api_base+'"'));writeFileSync('pages-dist/musteri/icon.svg',customerIcon);writeFileSync('pages-dist/musteri/manifest.webmanifest',customerManifest);console.log('Customer Pages client built.');

import {buildPlatformPages} from "../platform/scripts/build-pages.mjs";
buildPlatformPages("pages-dist/firmalar");
