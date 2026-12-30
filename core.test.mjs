import test from 'node:test';
import assert from 'node:assert/strict';
import {PNG} from 'pngjs';
import {validateConfig,localURL,sameOriginPath,comparePNG,normalizeIssue,newIssues,classify,suiteExit,esc} from './core.mjs';
const example=()=>({version:1,viewports:[{id:'desktop',width:1000,height:700}],scenarios:[{id:'flow',steps:[{type:'goto',path:'/'},{type:'checkpoint',id:'a'}]}]});
test('loopback roots only, canonical origins',()=>{assert.equal(localURL('http://localhost:8080/'),'http://localhost:8080');assert.equal(localURL('http://[::1]:3000'),'http://[::1]:3000');for(const v of ['https://example.com','file:///tmp/a','http://user@localhost:2','http://localhost:2/path','http://localhost:2/?q=1'])assert.throws(()=>localURL(v))});
test('path same origin',()=>{assert.equal(sameOriginPath('/x?q=1','http://localhost:8'),'http://localhost:8/x?q=1');for(const v of ['//example.com','https://example.com','/\\example.com'])assert.throws(()=>sameOriginPath(v,'http://localhost:8'))});
test('defaults applied',()=>{let c=validateConfig(example());assert.equal(c.timeoutMs,5000);assert.equal(c.maxDiffRatio,.005)});
test('reject malformed, unknown fields and unsafe IDs',()=>{for(const fn of [c=>c.version=2,c=>c.viewports[0].id='../bad',c=>c.pixelThreshold=-.1,c=>c.unknown=true,c=>c.scenarios[0].steps.push({type:'exec',command:'foo'}),c=>c.viewports[0].width=99999]){let c=example();fn(c);assert.throws(()=>validateConfig(c))}});
test('reject duplicate ids, no checkpoint, wrong initial action',()=>{for(const fn of [c=>c.viewports.push(c.viewports[0]),c=>c.scenarios.push(c.scenarios[0]),c=>c.scenarios[0].steps.pop(),c=>c.scenarios[0].steps.push({type:'checkpoint',id:'a'}),c=>c.scenarios[0].steps.reverse()]){let c=example();fn(c);assert.throws(()=>validateConfig(c))}});
test('valid deterministic action types',()=>{let c=example();c.scenarios[0].steps.splice(1,0,{type:'fill',selector:'#id',value:'x'},{type:'assertCount',selector:'.row',count:2},{type:'observeText',selector:'p',id:'text'},{type:'check',selector:'#check'},{type:'assertValue',selector:'#id',value:'x'});assert.equal(validateConfig(c).scenarios[0].steps.length,7)});
test('duplicate observation, missing mask and out of bounds counts',()=>{for(const steps of [[{type:'observeText',selector:'a',id:'x'},{type:'observeText',selector:'b',id:'x'}],[{type:'checkpoint',id:'b',mask:['']}],[{type:'assertCount',selector:'p',count:-1}]]){let c=example();c.scenarios[0].steps.push(...steps);assert.throws(()=>validateConfig(c))}});
function png(w,h,rgba){let p=new PNG({width:w,height:h});for(let i=0;i<w*h;i++)p.data.set(rgba,i*4);return PNG.sync.write(p)}
test('identical raster zero differences',()=>{let a=png(4,4,[255,255,255,255]);assert.equal(comparePNG(a,a).ratio,0)});
test('different raster all pixels counted',()=>{let a=png(4,4,[255,255,255,255]),b=png(4,4,[0,0,0,255]);assert.equal(comparePNG(a,b).changed,16);assert.equal(comparePNG(a,b).ratio,1)});
test('dimensions mismatch cannot pass',()=>{assert.equal(comparePNG(png(4,3,[0,0,0,255]),png(4,4,[0,0,0,255])).sizeMismatch,true)});
test('issue comparison normalizes origin and counts duplicate instances',()=>{assert.equal(normalizeIssue('GET http://localhost:4/abc','http://localhost:4'),'GET <origin>/abc');let a={kind:'console',message:'x'};assert.deepEqual(newIssues([a],[a,a]),[a])});
const clean=()=>({fatal:null,issues:[],steps:[{ok:true}]});
test('unhealthy baseline is inconclusive instead of false regression',()=>{let b=clean();b.issues.push({kind:'console',message:'old'});assert.equal(classify(b,clean(),[],[],.1).status,'inconclusive')});
test('candidate assertion and error trigger regression',()=>{let c=clean();c.steps=[{ok:false,index:1,type:'assertText',error:'unexpected'}];c.issues.push({kind:'page-error',message:'oops'});assert.equal(classify(clean(),c,[],[],.1).reasons.length,2)});
test('visual threshold strict boundary and observed changes',()=>{assert.equal(classify(clean(),clean(),[{id:'x',ratio:.01}],[],.01).status,'pass');assert.equal(classify(clean(),clean(),[{id:'x',ratio:.011}],[],.01).status,'regression');assert.equal(classify(clean(),clean(),[],[{id:'text',changed:true}],.01).status,'regression')});
test('missing checkpoint and screenshot size mismatch',()=>{assert.equal(classify(clean(),clean(),[{id:'x',missing:true}],[],.01).status,'regression');assert.equal(classify(clean(),clean(),[{id:'x',sizeMismatch:true}],[],.01).status,'regression')});
test('exit precedence and HTML escaping',()=>{assert.equal(suiteExit([{status:'pass'}]),0);assert.equal(suiteExit([{status:'pass'},{status:'regression'}]),1);assert.equal(suiteExit([{status:'regression'},{status:'inconclusive'}]),2);assert.equal(esc('<img onerror="x">&'), '&lt;img onerror=&quot;x&quot;&gt;&amp;')});
test('failure screenshot name is reserved and missing observation is not mislabeled',()=>{let c=example();c.scenarios[0].steps[1].id='failure';assert.throws(()=>validateConfig(c));assert.deepEqual(classify(clean(),clean(),[],[{id:'x',missing:true,changed:false}],0).reasons,['Observation missing: x'])});

import {runFingerprint,aggregateAttempts} from './core.mjs';
test('repeat and step evidence limits',()=>{
 let c=example();c.repeat=3;c.captureSteps=true;assert.equal(validateConfig(c).repeat,3);
 for(const val of [0,6,1.5,'3']){c.repeat=val;assert.throws(()=>validateConfig(c))}
 c.repeat=2;c.captureSteps='yes';assert.throws(()=>validateConfig(c));
});
test('large repeat/capture combinations are rejected',()=>{
 let c=example();c.repeat=5;c.scenarios=Array.from({length:30},(_,i)=>({...c.scenarios[0],id:'s'+i}));c.viewports=Array.from({length:4},(_,i)=>({...c.viewports[0],id:'v'+i}));assert.throws(()=>validateConfig(c),/paired runs/);
 c.repeat=2;c.captureSteps=true;c.scenarios.forEach(s=>s.steps.splice(1,0,{type:'click',selector:'button'}));assert.throws(()=>validateConfig(c),/step screenshots/);
});
const attempt=(status,extra={})=>({status,reasons:status==='regression'?['found']:[],candidate:{...clean(),observations:{},checkpoints:{}},visual:[],observed:[],...extra});
test('single attempt preserves verdict',()=>{assert.equal(aggregateAttempts([attempt('regression')],[],.01).classification,'single')});
test('stable pass, repeated regression and mixed status',()=>{
 assert.equal(aggregateAttempts([attempt('pass'),attempt('pass')],[],.01).classification,'repeated-pass');
 assert.equal(aggregateAttempts([attempt('regression'),attempt('regression')],[],.01).classification,'repeated-regression');
 assert.equal(aggregateAttempts([attempt('regression'),attempt('pass')],[],.01).status,'inconclusive');
});
test('any unhealthy baseline takes priority',()=>assert.equal(aggregateAttempts([attempt('regression'),attempt('inconclusive')],['baseline varied'],.01).classification,'unhealthy-baseline'));
test('same-version instability cannot pass even with matching paired outcomes',()=>assert.equal(aggregateAttempts([attempt('pass'),attempt('pass')],['baseline visual changed'],.01).classification,'unstable'));
test('different regression checkpoints do not count as stable regression',()=>{
 const a=attempt('regression',{visual:[{id:'a',ratio:.1}]}),b=attempt('regression',{visual:[{id:'b',ratio:.1}]});
 assert.equal(aggregateAttempts([a,b],[],.01).classification,'unstable');
});
test('repeat fingerprint ignores issue order but preserves multiplicity',()=>{
 const a={...clean(),issues:[{kind:'x',message:'x'},{kind:'y',message:'y'}]},b={...a,issues:[...a.issues].reverse()};
 assert.equal(runFingerprint(a),runFingerprint(b));b.issues.push(b.issues[0]);assert.notEqual(runFingerprint(a),runFingerprint(b));
});

import {compareElement,junit,replayConfig} from './core.mjs';
const element=(rect={x:1,y:2,width:30,height:15})=>({count:1,tag:'button',role:'',visible:true,nativeDisabled:false,ariaDisabled:false,inViewport:true,rect});
test('element settings validated and normalized; duplicate IDs rejected',()=>{
 const c=example();c.domTolerancePx=3;c.scenarios[0].steps[1].elements=[{id:'save',selector:'#save'}];assert.equal(validateConfig(c).domTolerancePx,3);
 c.scenarios[0].steps[1].elements.push({id:'save',selector:'#different'});assert.throws(()=>validateConfig(c),/Duplicate element/);
 c.scenarios[0].steps[1].elements.pop();c.domTolerancePx=-1;assert.throws(()=>validateConfig(c));
});
test('layout changes beyond tolerance; exact boundary ignored',()=>{
 const a=element(),b=element({...a.rect,x:3,y:5,width:33});assert.deepEqual(compareElement(a,b,2),['y','width']);
});
test('structural signal checks count, semantic attributes, visibility, and missing captures',()=>{
 const a=element(),b={...a,role:'checkbox',visible:false,nativeDisabled:true,inViewport:false};
 assert.deepEqual(compareElement(a,b),['role','visible','nativeDisabled','inViewport']);
 assert.deepEqual(compareElement(a,{count:0}),['match count 1 → 0']);
 assert.deepEqual(compareElement(a,{count:2}),['match count 1 → 2']);
 assert.deepEqual(compareElement(a,null),['snapshot missing']);
 assert.deepEqual(compareElement(a,{count:null,error:true}),['probe unreadable']);
});
test('unhealthy element baseline is inconclusive even with regression elsewhere',()=>{
 const a=clean(),b=clean(),st=[{checkpoint:'ready',id:'save',baseline:{count:0},candidate:element(),changes:['match count 0 → 1']}];
 assert.equal(classify(a,b,[{id:'ready',ratio:1}],[],.01,st).status,'inconclusive');
 st[0].baseline=element();st[0].candidate={count:0};assert.equal(classify(a,b,[],[],1,st).status,'regression');
});
test('replay is independently validated and retains exact scenario, viewport and safety settings',()=>{
 const c=validateConfig({...example(),repeat:3,captureSteps:true,domTolerancePx:5});
 const r=replayConfig(c,c.scenarios[0],c.viewports[0]);assert.deepEqual(r,c);
 assert.throws(()=>replayConfig(c,{...c.scenarios[0],steps:[]},c.viewports[0]));
});
test('JUnit maps group outcomes and does not leak raw diagnostic or scenario title',()=>{
 const report={results:['pass','regression','inconclusive'].map((status,i)=>({status,scenarioId:'a<&'+i,viewport:{id:'desk'},title:'SECRET',classification:'single',counts:{pass:0,regression:0,inconclusive:0},reasons:['PRIVATE']}))};
 const x=junit(report);assert.match(x,/tests="3" failures="1" errors="1"/);assert.equal((x.match(/<testcase /g)||[]).length,3);
 assert.ok(x.includes('a&lt;&amp;0'));assert.ok(!x.includes('SECRET')&&!x.includes('PRIVATE'));assert.match(x,/<failure /);assert.match(x,/<error /);
});

test('fractional rectangle boundaries compare at captured precision',()=>{
 const a=element({x:985.3,y:2,width:30,height:15}),b=element({x:999.3,y:2,width:30,height:15});
 assert.deepEqual(compareElement(a,b,14),[]);assert.deepEqual(compareElement(a,b,13),['x']);
});
