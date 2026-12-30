// Isolated local request-policy and HTTP-diagnostics regression.
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'regsent-integration-'));
const servers=[];
function server(fn){const s=http.createServer(fn);servers.push(s);return new Promise((res,rej)=>{s.on('error',rej);s.listen(0,'127.0.0.1',()=>res('http://127.0.0.1:'+s.address().port))})}
let received=0;
try{
 const sink=await server((req,res)=>{received++;res.end('unexpected')});
 const base=await server((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><h1 id="status">Ready</h1>')});
 const candidate=await server((req,res)=>{
  if(req.url==='/missing.png'){res.statusCode=404;res.end('missing');return}
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.end('<!doctype html><h1 id="status">Ready</h1><img src="/missing.png"><img src="'+sink+'/not-authorized.png">');
 });
 const config={version:1,viewports:[{id:'desk',width:800,height:600}],scenarios:[{id:'network',steps:[{type:'goto',path:'/'},{type:'assertText',selector:'#status',value:'Ready'},{type:'checkpoint',id:'ready'}]}]};
 await writeFile(join(dir,'config.json'),JSON.stringify(config));
 const status=await new Promise((r,j)=>{const p=spawn(process.execPath,[fileURLToPath(new URL('cli.mjs',import.meta.url)),'run','--config',join(dir,'config.json'),'--base',base,'--candidate',candidate,'--out',join(dir,'out')],{stdio:'inherit'});p.on('error',j);p.on('exit',r)});
 assert.equal(status,1);const x=JSON.parse(await readFile(join(dir,'out','report.json'),'utf8')).results[0];assert.equal(received,0);assert.ok(x.candidate.issues.some(i=>i.kind==='blocked-request'));assert.ok(x.candidate.issues.some(i=>i.kind==='http-error'&&i.message.includes('404')));assert.equal(x.baseline.issues.length,0);console.log('Integration: expected 404 and blocked cross-origin local request; sink received 0 requests.');
}finally{await Promise.all(servers.map(s=>new Promise(r=>s.close(r))))}
