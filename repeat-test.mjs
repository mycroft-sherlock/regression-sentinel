// Actual Chromium, controlled local fault fixtures. No external services.
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const dir=process.argv[2]??await mkdtemp(join(tmpdir(),'regsent-repeat-'));
const servers=[];
async function server(side){
 const counts=new Map();
 const s=http.createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/favicon.ico'){res.statusCode=204;res.end();return}
  const n=(counts.get(path)??0)+1;counts.set(path,n);
  const candidate=side==='candidate';
  const broken=(path==='/stable'&&candidate)||(path==='/flaky'&&candidate&&n===2)||(path==='/unhealthy'&&!candidate&&n===2)||(path==='/mask'&&candidate);
  const bg=path==='/both'&&n===2?'#f24':'#fff';
  const mask=path==='/mask'&&candidate?'':'<span id="private">SYNTHETIC MASK</span>';
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.end('<!doctype html><meta name="viewport" content="width=device-width"><style>body{background:'+bg+';font:20px sans-serif}</style><h1 id="status">'+(broken?'Broken':'Ready')+'</h1>'+mask);
 });
 servers.push(s);return new Promise((r,j)=>{s.on('error',j);s.listen(0,'127.0.0.1',()=>r('http://127.0.0.1:'+s.address().port))});
}
try{
 const base=await server('baseline'),candidate=await server('candidate');
 const config={version:1,repeat:3,captureSteps:true,timeoutMs:500,maxDiffRatio:.002,viewports:[{id:'desktop',width:800,height:600}],scenarios:['clean','stable','flaky','both','unhealthy','mask'].map(id=>({id, title:id,steps:[{type:'goto',path:'/'+id},{type:'assertText',selector:'#status',value:'Ready'},{type:'checkpoint',id:'ready',...(id==='mask'?{mask:['#private']}:{})}]}))};
 await writeFile(join(dir,'config.json'),JSON.stringify(config));
 const out=join(dir,'evidence');
 const code=await new Promise((r,j)=>{const p=spawn(process.execPath,[fileURLToPath(new URL('./cli.mjs',import.meta.url)),'run','--config',join(dir,'config.json'),'--base',base,'--candidate',candidate,'--out',out],{stdio:'inherit'});p.on('error',j);p.on('exit',r)});
 assert.equal(code,2);
 const report=JSON.parse(await readFile(join(out,'report.json'),'utf8'));
 const by=Object.fromEntries(report.results.map(r=>[r.title,r]));
 assert.equal(by.clean.classification,'repeated-pass');
 assert.equal(by.stable.classification,'repeated-regression');
 assert.equal(by.flaky.classification,'unstable');
 assert.deepEqual(by.flaky.counts,{pass:2,regression:1,inconclusive:0});
 assert.equal(by.both.classification,'unstable');
 assert.deepEqual(by.both.counts,{pass:3,regression:0,inconclusive:0});
 assert.ok(by.both.instability.some(x=>x.includes('checkpoint ready')));
 assert.equal(by.unhealthy.classification,'unhealthy-baseline');
 assert.equal(by.mask.classification,'repeated-regression');
 for(const a of by.stable.attempts){
  assert.equal(a.failurePair.index,2);assert.equal(a.failurePair.baselineUnavailable,null);assert.equal(a.failurePair.candidateUnavailable,null);
  for(const f of ['baseline','candidate','diff'])assert.ok((await stat(join(out,a.failurePair[f]))).size>0);
 }
 for(const a of by.mask.attempts){
  assert.equal(a.failurePair.candidate,null);assert.match(a.failurePair.candidateUnavailable,/mask selectors are absent/);
  assert.ok(a.failurePair.baseline);
 }
 console.log('Verified 18 paired runs: stable pass/regression, intermittent candidate, synchronized visual instability, unhealthy baseline, mask refusal and same-step evidence. Evidence:',out);
}finally{await Promise.all(servers.map(s=>new Promise(r=>s.close(r))))}
