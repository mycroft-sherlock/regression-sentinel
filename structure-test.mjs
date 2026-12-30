// Actual Chromium local fixtures: element regression, CI report, replay.
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const dir=process.argv[2]??await mkdtemp(join(tmpdir(),'regsent-structure-'));
const servers=[];
async function serve(side){
 const counts=new Map();
 const server=http.createServer((req,res)=>{
  const route=new URL(req.url,'http://127.0.0.1').pathname;
  if(route==='/favicon.ico'){res.statusCode=204;res.end();return}
  const n=(counts.get(route)??0)+1;counts.set(route,n);
  const isCandidate=side==='candidate';
  let button='<button id="save">Save</button>',x=24;
  if(route==='/layout'&&isCandidate)x=38;
  if(route==='/semantics'&&isCandidate)button='<button id="save" role="checkbox" disabled aria-disabled="true">Save</button>';
  if(route==='/missing'&&isCandidate)button='';
  if(route==='/ambiguous'&&isCandidate)button+=button;
  if(route==='/baseline'&&!isCandidate)button='';
  if(route==='/both'&&n%2===0)x=48;
  res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');
  res.end('<!doctype html><meta name="viewport" content="width=device-width"><style>body{background:#f3f5f8;font:20px system-ui} #save{position:relative;left:'+x+'px;top:12px;width:100px;height:40px}</style><h1>Preferences</h1>'+button);
 });
 servers.push(server);return new Promise((r,j)=>{server.on('error',j);server.listen(0,'127.0.0.1',()=>r('http://127.0.0.1:'+server.address().port))});
}
async function run(config,out,base,candidate){
 return new Promise((r,j)=>{
  const p=spawn(process.execPath,[fileURLToPath(new URL('./cli.mjs',import.meta.url)),'run','--config',config,'--base',base,'--candidate',candidate,'--out',out],{stdio:'inherit'});p.on('error',j);p.on('exit',r);
 });
}
try{
 const base=await serve('baseline'),candidate=await serve('candidate');
 const names={clean:'正常对照',layout:'局部位置偏移（视觉阈值关闭）',semantics:'角色及禁用状态退化',missing:'候选元素丢失',ambiguous:'候选匹配重复',baseline:'基线选择器失效',both:'同版本同步布局波动'};
 const config={version:1,repeat:2,domTolerancePx:2,pixelThreshold:.1,maxDiffRatio:1,viewports:[{id:'desktop',width:800,height:600}],scenarios:Object.keys(names).map(id=>({id,title:names[id],steps:[{type:'goto',path:'/'+id},{type:'checkpoint',id:'constructor',elements:[{id:'toString',selector:'#save'}]}]}))};
 const cfg=join(dir,'config.json'),out=join(dir,'evidence');await writeFile(cfg,JSON.stringify(config));
 assert.equal(await run(cfg,out,base,candidate),2);
 const report=JSON.parse(await readFile(join(out,'report.json'),'utf8'));const by=Object.fromEntries(report.results.map(r=>[r.scenarioId,r]));
 assert.equal(by.clean.classification,'repeated-pass');assert.equal(by.clean.replayFile,null);
 for(const name of ['layout','semantics','missing','ambiguous'])assert.equal(by[name].classification,'repeated-regression');
 assert.deepEqual(by.layout.structure[0].changes,['x']);assert.equal(by.layout.structure[0].baseline.rect.x+14,by.layout.structure[0].candidate.rect.x);
 assert.ok(by.layout.visual[0].ratio<config.maxDiffRatio);
 assert.deepEqual(by.semantics.structure[0].changes,['role','nativeDisabled','ariaDisabled']);
 assert.deepEqual(by.missing.structure[0].changes,['match count 1 → 0']);
 assert.deepEqual(by.ambiguous.structure[0].changes,['match count 1 → 2']);
 assert.equal(by.baseline.classification,'unhealthy-baseline');
 assert.equal(by.both.classification,'unstable');assert.deepEqual(by.both.counts,{pass:2,regression:0,inconclusive:0});assert.ok(by.both.instability.some(s=>s.includes('element constructor/toString x')));
 for(const v of report.results.filter(r=>r.status!=='pass')){
  const replay=JSON.parse(await readFile(join(out,v.replayFile),'utf8'));assert.equal(replay.scenarios.length,1);assert.equal(replay.viewports.length,1);assert.equal(replay.scenarios[0].id,v.scenarioId);assert.equal(replay.repeat,2);assert.equal(replay.domTolerancePx,2);
 }
 const original=await readFile(join(out,'report.json'));const replayOut=join(dir,'replay-layout');
 assert.equal(await run(join(out,by.layout.replayFile),replayOut,base,candidate),1);
 const replay=JSON.parse(await readFile(join(replayOut,'report.json'),'utf8'));assert.equal(replay.results.length,1);assert.equal(replay.results[0].classification,'repeated-regression');assert.deepEqual(await readFile(join(out,'report.json')),original);
 const junit=await readFile(join(out,'junit.xml'),'utf8');assert.match(junit,/tests="7" failures="4" errors="2"/);assert.ok(!junit.includes('Save')&&!junit.includes('#save'));
 console.log('Verified 14 paired element checks + 2 replay pairs. JUnit 7 cases / 4 failures / 2 errors. Evidence:',out);
}finally{await Promise.all(servers.map(s=>new Promise(r=>s.close(r))))}
