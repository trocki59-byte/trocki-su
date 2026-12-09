import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
const origin='https://trocki59-byte.github.io';
test('Pages preflight permits only the configured origin and staff headers',async()=>{const r=await worker.fetch(new Request('https://api.local/api/session',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'content-type,x-staff-key'}}),{});assert.equal(r.status,204);assert.equal(r.headers.get('access-control-allow-origin'),origin);assert.match(r.headers.get('access-control-allow-headers'),/x-staff-key/)});
test('unrelated sites cannot preflight or post',async()=>{for(const method of ['OPTIONS','POST']){const r=await worker.fetch(new Request('https://api.local/api/orders',{method,headers:{Origin:'https://unrelated.example'}}),{});assert.equal(r.status,403);assert.equal(r.headers.get('access-control-allow-origin'),null)}});
test('API errors are readable from Pages without exposing credentials',async()=>{const r=await worker.fetch(new Request('https://api.local/api/catalog',{headers:{Origin:origin}}),{});assert.equal(r.status,503);assert.equal(r.headers.get('access-control-allow-origin'),origin);assert.equal(r.headers.get('access-control-allow-credentials'),null)});
