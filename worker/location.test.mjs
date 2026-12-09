import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestCerkezkoyAddress } from './location.js';
const ring=[[41.27,27.97],[41.29,27.97],[41.29,28.01],[41.27,28.01],[41.27,27.97]];
const data={district:[ring],neighborhoods:[['Örnek Mahallesi',[ring]]],roads:[['Deneme Sokak',[[41.28,27.98],[41.28,28]]]]};
test('matches a known street and the containing neighborhood',()=>{
 assert.deepEqual(suggestCerkezkoyAddress(data,41.2802,27.99,25),{neighborhood:'Örnek Mahallesi',street:'Deneme Sokak'});
});
test('rejects rough locations and coordinates outside the district',()=>{
 assert.equal(suggestCerkezkoyAddress(data,41.28,27.99,2000),null);
 assert.equal(suggestCerkezkoyAddress(data,41.3,27.99,10),null);
});
test('never promotes a far-away street to an address',()=>{
 assert.deepEqual(suggestCerkezkoyAddress(data,41.285,27.99,20),{neighborhood:'Örnek Mahallesi',street:''});
});
test('missing map coverage does not produce an invented address',()=>{
 assert.equal(suggestCerkezkoyAddress({district:[ring],neighborhoods:[],roads:[]},41.28,27.99,20),null);
});
test('checkout asks on click, fetches only static data, and requires accepting suggestion',async(t)=>{
 const {bindLocationForm}=await import('./location.js');
 const el={button:{},status:{isConnected:true},apply:{hidden:true},address:{value:'Bina 5',maxLength:600,focus(){},setSelectionRange(){}}};
 const refs={'#locate-address':el.button,'#location-status':el.status,'#use-address':el.apply,'#address':el.address};
 const form={isConnected:true,querySelector(s){return refs[s]}};
 let asked=0,got;
 t.mock.method(globalThis,'fetch',async(url,options)=>{got=String(url);assert.equal(options,undefined);return {ok:true,json:async()=>data}});
 const old=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{getCurrentPosition:(ok)=>{asked++;return ok({coords:{latitude:41.2802,longitude:27.99,accuracy:25}})}}}});
 globalThis.document={baseURI:'https://example.com/ugur-su/#cart'};
 t.after(()=>{if(old)Object.defineProperty(globalThis,'navigator',old);else delete globalThis.navigator;delete globalThis.document});
 bindLocationForm(form);
 assert.equal(asked,0);assert.equal(got,undefined);
 el.button.onclick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(asked,1);assert.equal(got,'https://example.com/ugur-su/cerkezkoy-map.json');
 assert.equal(el.address.value,'Bina 5');assert.equal(el.apply.hidden,false);
 el.apply.onclick();
 assert.match(el.address.value,/Örnek Mahallesi, Deneme Sokak.*Bina 5$/);assert.equal(el.apply.hidden,true);
});
