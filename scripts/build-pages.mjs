import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
import {page} from '../worker/ui.js';
const api='https://ugur-su-siparis.trocki59.chatgpt.site';
if(!page.includes('name="ugur-api-base" content=""'))throw Error('API configuration marker missing');
mkdirSync('pages-dist',{recursive:true});
writeFileSync('pages-dist/index.html',page.replace('name="ugur-api-base" content=""','name="ugur-api-base" content="'+api+'"'));
writeFileSync('pages-dist/.nojekyll','');
copyFileSync('worker/cerkezkoy-map.json','pages-dist/cerkezkoy-map.json');
console.log('GitHub Pages client built with the shared order API.');
