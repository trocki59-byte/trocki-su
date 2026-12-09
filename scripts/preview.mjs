import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../worker/index.js';
const db=new DatabaseSync(':memory:');for(const f of ['0000_init','0001_customer_members','0002_company_setup','0003_company_profile'])db.exec(readFileSync('drizzle/'+f+'.sql','utf8'));
const env={ADMIN_KEY:'local-admin-test',DRIVER_KEY:'local-driver-test',DB:{prepare(sql){return {bind(...a){this.a=a;return this},async all(){return {results:db.prepare(sql).all(...(this.a||[]))}},async first(){return db.prepare(sql).get(...(this.a||[]))||null},async run(){const r=db.prepare(sql).run(...(this.a||[]));return {meta:{changes:r.changes}}}}},async batch(stmts){db.exec('BEGIN');try{const results=[];for(const s of stmts)results.push(await s.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}}};
http.createServer(async(req,res)=>{try{let body='';for await(const chunk of req)body+=chunk;const response=await worker.fetch(new Request('http://127.0.0.1:4173'+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:body}),env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}catch(e){res.writeHead(500);res.end('Preview error')}}).listen(4173,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:4173'));
