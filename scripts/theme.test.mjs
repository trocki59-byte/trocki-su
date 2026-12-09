import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {page} from '../worker/ui.js';
function theme(saved,systemDark,blocked=false){const document={documentElement:{dataset:{}}};const localStorage={getItem(){if(blocked)throw Error('blocked');return saved}};const boot=page.match(/<script id="theme-init">([\s\S]*?)<\/script>/)?.[1];assert.ok(boot,'theme initialization script exists');runInNewContext(boot,{document,localStorage,matchMedia:()=>({matches:systemDark})});return document.documentElement.dataset.theme}
test('saved theme takes priority over phone theme',()=>{assert.equal(theme('light',true),'light');assert.equal(theme('dark',false),'dark')});
test('first visit follows device and blocked storage remains usable',()=>{assert.equal(theme(null,true),'dark');assert.equal(theme(null,false),'light');assert.equal(theme(null,true,true),'dark')});
test('theme button switches and stores preference',()=>{const script=page.match(/\/\*theme-controls\*\/([\s\S]*?)\/\*end-theme-controls\*\//)?.[1];assert.ok(script);const attrs={},document={documentElement:{dataset:{theme:'light'}},querySelector(){return button}},store={};const button={setAttribute:(k,v)=>attrs[k]=v,addEventListener:(type,fn)=>button.click=fn};runInNewContext(script,{document,localStorage:{setItem:(k,v)=>store[k]=v}});button.click();assert.equal(document.documentElement.dataset.theme,'dark');assert.equal(store['ugur-theme'],'dark');assert.equal(attrs['aria-pressed'],'true');button.click();assert.equal(document.documentElement.dataset.theme,'light')});
