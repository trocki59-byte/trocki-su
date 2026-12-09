import {mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
import {buildWeb} from './build-two-web.mjs';
import {page} from '../worker/ui.js';
const api='https://ugur-su-siparis.trocki59.chatgpt.site';
if(!page.includes('name="ugur-api-base" content=""'))throw Error('API configuration marker missing');
mkdirSync('pages-dist',{recursive:true});
writeFileSync('pages-dist/index.html',page.replace('name="ugur-api-base" content=""','name="ugur-api-base" content="'+api+'"'));
writeFileSync('pages-dist/.nojekyll','');
copyFileSync('worker/cerkezkoy-map.json','pages-dist/cerkezkoy-map.json');
console.log('GitHub Pages client built with the shared order API.');

buildWeb({root:'pages-dist',api:'https://trocki-su-iki-web-api.trocki59.chatgpt.site',customer:'https://trocki59-byte.github.io/trocki-su/musteri/'});
