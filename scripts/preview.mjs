import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.js';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync('drizzle/0000_init.sql','utf8'));sqlite.exec(readFileSync('drizzle/0001_collections.sql','utf8'));
const DB={prepare(sql){return {a:[],bind(...a){this.a=a;return this},async first(){return sqlite.prepare(sql).get(...this.a)||null},async all(){return {results:sqlite.prepare(sql).all(...this.a)}},async run(){const r=sqlite.prepare(sql).run(...this.a);return {meta:{changes:r.changes}}}}},async batch(list){sqlite.exec('BEGIN');try{const out=[];for(const s of list)out.push(await s.run());sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}}};
let queue=Promise.resolve();http.createServer((req,res)=>{queue=queue.then(async()=>{try{let body='';for await(const chunk of req)body+=chunk;const response=await worker.fetch(new Request('http://127.0.0.1:4173'+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:body}),{DB,ADMIN_KEY:'local-admin-test'});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}catch{res.writeHead(500);res.end('Preview error')}})}).listen(4173,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4173'));
