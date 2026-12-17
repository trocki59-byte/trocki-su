import {mkdirSync,readFileSync,writeFileSync,cpSync,copyFileSync} from 'node:fs';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';
import {platformPage} from '../worker/platform-home.js';
import {managerPage,memberPage} from '../worker/platform.js';
for(const html of [platformPage,managerPage,memberPage])for(const match of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new Script(match[1]);
function strip(name){return readFileSync('worker/'+name,'utf8').replace(/^import .*;\n/gm,'').replace(/^export const /gm,'const ').replace(/^export (async )?function /gm,'$1function ')}
const bundle=[strip('ui.js'),strip('customer-ui.js'),strip('index.js').replace('export default {','const baseWorker = {'),strip('tenant-db.js'),strip('platform-home.js'),strip('sample-catalog.js'),strip('finance.js'),strip('finance-ui.js'),strip('platform.js')].join('\n');
mkdirSync('dist/server',{recursive:true});mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/server/index.js',bundle);copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');cpSync('drizzle','dist/.openai/drizzle',{recursive:true});
const module=await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'));assert.equal(typeof module.default.fetch,'function');console.log('Platform browser scripts and Worker bundle verified.');
