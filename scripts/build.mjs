import {mkdirSync,copyFileSync,cpSync,readFileSync,writeFileSync} from 'node:fs';
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/server/index.js',readFileSync('worker/ui.js','utf8').replace('export const page','const page')+'\n'+readFileSync('worker/index.js','utf8').replace("import {page} from './ui.js';",''));copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
cpSync('drizzle','dist/.openai/drizzle',{recursive:true});console.log('Worker and schema packaged.');
