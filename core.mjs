import {PNG} from 'pngjs';
import pixelmatch from 'pixelmatch';
export const LIMITS = {cases:30, steps:60, viewports:4, text:1000};
const safeId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$/;
const loopback = new Set(['127.0.0.1','localhost','[::1]']);
export function localURL(value){
  let u; try {u = new URL(value)} catch {throw Error('Invalid local URL')}
  if(!['http:','https:'].includes(u.protocol)||!loopback.has(u.hostname)||u.username||u.password||u.hash||u.search)
    throw Error('Use an explicit loopback HTTP(S) base URL, without credentials, query or fragment.');
  if(u.pathname!=='/') throw Error('Base URL must be the origin root; specify paths in steps.');
  return u.origin;
}
function fail(s){throw Error(s)}
function obj(x){return x&&typeof x==='object'&&!Array.isArray(x)}
function str(x,name,max=LIMITS.text){if(typeof x!=='string'||!x.trim()||x.length>max)fail('Invalid '+name);return x}
function integer(x,name,min,max){if(!Number.isInteger(x)||x<min||x>max)fail('Invalid '+name);return x}
function checkKeys(x,keys,name){for(const k of Object.keys(x))if(!keys.includes(k))fail('Unknown '+name+' field: '+k)}
function id(x){if(typeof x!=='string'||!safeId.test(x))fail('Invalid safe ID');return x}
export function sameOriginPath(path,origin){str(path,'path',500);if(!path.startsWith('/')||path.startsWith('//')||path.includes('\\'))fail('Use a relative /path');let u=new URL(path,origin);if(u.origin!==origin)fail('Path escapes base origin');return u.href}
export function validateConfig(c){
  if(!obj(c))fail('Config must be an object');
  checkKeys(c,['version','viewports','scenarios','pixelThreshold','maxDiffRatio','timeoutMs','repeat','captureSteps','domTolerancePx'],'config');
  if(c.version!==1)fail('Unsupported config version');
  const pixelThreshold=c.pixelThreshold??0.1,maxDiffRatio=c.maxDiffRatio??0.005;
  for(const [name,v] of [['pixelThreshold',pixelThreshold],['maxDiffRatio',maxDiffRatio]])if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1)fail('Invalid '+name);
  const timeoutMs=integer(c.timeoutMs??5000,'timeoutMs',250,30000);
  const domTolerancePx=integer(c.domTolerancePx??2,'domTolerancePx',0,100);
  const repeat=integer(c.repeat??1,'repeat',1,5);
  const captureSteps=c.captureSteps??false;
  if(typeof captureSteps!=='boolean')fail('Invalid captureSteps');
  if(!Array.isArray(c.viewports)||!c.viewports.length||c.viewports.length>LIMITS.viewports)fail('Invalid viewports');
  const vpIds=new Set();
  const viewports=c.viewports.map(v=>{
    if(!obj(v))fail('Invalid viewport');checkKeys(v,['id','width','height'],'viewport');
    const name=id(v.id);if(vpIds.has(name))fail('Duplicate viewport ID');vpIds.add(name);
    return {id:name,width:integer(v.width,'width',320,1920),height:integer(v.height,'height',240,1440)};
  });
  if(!Array.isArray(c.scenarios)||!c.scenarios.length||c.scenarios.length>LIMITS.cases)fail('Invalid scenarios');
  const scenarioIDs=new Set();
  const scenarios=c.scenarios.map(s=>{
    if(!obj(s))fail('Invalid scenario');checkKeys(s,['id','title','steps'],'scenario');
    const name=id(s.id);if(scenarioIDs.has(name))fail('Duplicate scenario ID');scenarioIDs.add(name);
    if(!Array.isArray(s.steps)||!s.steps.length||s.steps.length>LIMITS.steps)fail('Invalid steps');
    if(s.steps[0]?.type!=='goto')fail('First step must be goto');
    const checkpoints=new Set(), observationIds=new Set();
    const steps=s.steps.map(x=>{
      if(!obj(x))fail('Invalid step');
      const type=x.type;
      if(type==='goto'){checkKeys(x,['type','path'],'goto');sameOriginPath(x.path,'http://localhost:8000');return {type,path:x.path}}
      if(type==='checkpoint'){
        checkKeys(x,['type','id','mask','elements'],'checkpoint');const key=id(x.id);if(key==='failure')fail('Reserved checkpoint ID');if(checkpoints.has(key))fail('Duplicate checkpoint');checkpoints.add(key);
        const mask=x.mask??[];if(!Array.isArray(mask)||mask.length>10)fail('Invalid masks');mask.forEach(s=>str(s,'mask selector',300));
        const elements=x.elements??[];if(!Array.isArray(elements)||elements.length>20)fail('Invalid elements (max 20 per checkpoint)');
        const ids=new Set();
        const probes=elements.map(e=>{
          if(!obj(e))fail('Invalid element');checkKeys(e,['id','selector'],'element');
          const name=id(e.id);if(ids.has(name))fail('Duplicate element ID');ids.add(name);
          return {id:name,selector:str(e.selector,'element selector',300)};
        });
        return {type,id:key,mask:[...mask],elements:probes};
      }
      const selectors=['click','fill','check','uncheck','select','assertText','assertValue','assertVisible','assertCount','observeText'];
      if(!selectors.includes(type))fail('Unsupported step: '+type);
      const xsel=str(x.selector,'selector',300),out={type,selector:xsel};
      // Input values are deliberately literal and local, not interpolated from environment variables.
      if(['fill','select','assertText','assertValue'].includes(type)){checkKeys(x,['type','selector','value'],'step');if(typeof x.value!=='string'||x.value.length>LIMITS.text)fail('Invalid value');out.value=x.value}
      else if(type==='assertCount'){checkKeys(x,['type','selector','count'],'step');out.count=integer(x.count,'count',0,10000)}
      else if(type==='observeText'){checkKeys(x,['type','selector','id'],'step');out.id=id(x.id);if(observationIds.has(out.id))fail('Duplicate observation ID');observationIds.add(out.id)}
      else checkKeys(x,['type','selector'],'step');
      return out;
    });
    if(!checkpoints.size)fail('Each scenario needs a checkpoint');
    return {id:name,title:str(s.title??name,'title',120),steps};
  });
  if(viewports.length*scenarios.length*repeat>240)fail('Too many paired runs (max 240)');
  if(captureSteps&&viewports.length*repeat*scenarios.reduce((n,s)=>n+s.steps.length,0)>600)fail('Too many step screenshots (max 1200 across both versions)');
  if(viewports.length*repeat*scenarios.reduce((n,s)=>n+s.steps.reduce((a,x)=>a+(x.elements?.length??0),0),0)>4000)fail('Too many element probes (max 8000 across both versions)');
  return {version:1,viewports,scenarios,pixelThreshold,maxDiffRatio,timeoutMs,repeat,captureSteps,domTolerancePx};
}
export function comparePNG(a,b,threshold=.1){
  const x=PNG.sync.read(a),y=PNG.sync.read(b);
  if(x.width!==y.width||x.height!==y.height)return {sizeMismatch:true,width:x.width,height:x.height,candidateWidth:y.width,candidateHeight:y.height,ratio:1,changed:null,diff:null};
  const d=new PNG({width:x.width,height:x.height});
  const changed=pixelmatch(x.data,y.data,d.data,x.width,x.height,{threshold,includeAA:false,alpha:.24,diffColor:[220,20,60]});
  return {sizeMismatch:false,width:x.width,height:x.height,changed,ratio:changed/(x.width*x.height),diff:PNG.sync.write(d)};
}
export function normalizeText(s){return String(s??'').replace(/\s+/g,' ').trim().slice(0,2000)}
export function normalizeIssue(s,base){return normalizeText(String(s).split(base).join('<origin>'))}
export function issueSignature(issue){return JSON.stringify([issue.kind,issue.message])}
export function newIssues(base,candidate){const counts=new Map();for(const x of base)counts.set(issueSignature(x),(counts.get(issueSignature(x))??0)+1);const added=[];for(const x of candidate){const k=issueSignature(x),n=counts.get(k)??0;if(n)counts.set(k,n-1);else added.push(x)}return added}
export function classify(base,candidate,visual,observed,maxDiffRatio,structure=[]){
  if(base.fatal||base.issues.length||base.steps.some(x=>!x.ok))return {status:'inconclusive',reasons:['Baseline is not clean; investigate or fix baseline first.']};
  if(structure.some(x=>!x.baseline||x.baseline.count!==1||x.baseline.error))return {status:'inconclusive',reasons:['Baseline element probe missing, ambiguous, or unreadable; fix the baseline selector first.']};
  const reasons=[];
  if(candidate.fatal)reasons.push('Candidate run did not complete.');
  for(const step of candidate.steps)if(!step.ok)reasons.push('Step '+step.index+' '+step.type+': '+step.error);
  for(const issue of newIssues(base.issues,candidate.issues))reasons.push(issue.kind+': '+issue.message);
  for(const v of visual)if(v.missing||v.sizeMismatch||v.ratio>maxDiffRatio)reasons.push('Visual checkpoint '+v.id+': '+(v.missing?'missing':v.sizeMismatch?'size changed':(v.ratio*100).toFixed(3)+'% changed'));
  for(const o of observed)if(o.missing)reasons.push('Observation missing: '+o.id);else if(o.changed)reasons.push('Observed text changed: '+o.id);
  for(const x of structure)if(x.changes.length)reasons.push('Element '+x.checkpoint+'/'+x.id+': '+x.changes.join(', '));
  return {status:reasons.length?'regression':'pass',reasons};
}
export function suiteExit(results){return results.some(r=>r.status==='inconclusive')?2:results.some(r=>r.status==='regression')?1:0}
export function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

// Compare stable, meaningful signals; retain complete per-attempt evidence.
export function runFingerprint(run){
  return JSON.stringify({
    fatal:run.fatal??null,
    steps:run.steps.map(s=>[s.index,s.type,s.ok,s.error??null]),
    issues:run.issues.map(issueSignature).sort(),
    observations:Object.entries(run.observations??{}).sort(([a],[b])=>a.localeCompare(b)),
    checkpoints:Object.keys(run.checkpoints??{}).sort()
  });
}
export function regressionFingerprint(attempt,limit){
  return JSON.stringify({
    candidate:runFingerprint(attempt.candidate),
    visual:attempt.visual.filter(v=>v.missing||v.sizeMismatch||v.ratio>limit).map(v=>[v.id,!!v.missing,!!v.sizeMismatch]),
    observed:attempt.observed.filter(o=>o.missing||o.changed).map(o=>[o.id,!!o.missing,!!o.changed]),
    structure:(attempt.structure??[]).filter(x=>x.changes.length).map(x=>[x.checkpoint,x.id,x.changes])
  });
}
export function aggregateAttempts(attempts,instability,limit){
  if(!attempts.length)throw Error('No attempts');
  const counts={pass:0,regression:0,inconclusive:0};
  for(const a of attempts)counts[a.status]++;
  if(attempts.length===1)return {status:attempts[0].status,reasons:attempts[0].reasons,classification:'single',counts};
  if(counts.inconclusive)return {status:'inconclusive',classification:'unhealthy-baseline',counts,reasons:['At least one baseline attempt is unhealthy. Do not trust this group.',...instability]};
  if(instability.length||Object.values(counts).filter(Boolean).length>1||new Set(attempts.map(a=>regressionFingerprint(a,limit))).size>1)
    return {status:'inconclusive',classification:'unstable',counts,reasons:['Results or same-version evidence varied between attempts. Investigate instability; not a pass.',...instability]};
  if(counts.regression===attempts.length)return {status:'regression',classification:'repeated-regression',counts,reasons:attempts[0].reasons};
  return {status:'pass',classification:'repeated-pass',counts,reasons:[]};
}

// Compare selected rendered elements, never collecting their text, input values or HTML.
export function compareElement(a,b,tolerance=2){
  if(!a||!b)return ['snapshot missing'];
  if(a.error||b.error)return ['probe unreadable'];
  if(a.count!==b.count)return ['match count '+a.count+' → '+b.count];
  if(a.count!==1)return [];
  const changes=[];
  for(const k of ['tag','role','visible','nativeDisabled','ariaDisabled','inViewport'])if(a[k]!==b[k])changes.push(k);
  if(!!a.rect!==!!b.rect)changes.push('bounds availability');
  else if(a.rect&&b.rect)for(const k of ['x','y','width','height'])if(Math.round(Math.abs(a.rect[k]-b.rect[k])*100)/100>tolerance)changes.push(k);
  return changes;
}
export function xml(s){
  // XML 1.0 excludes ASCII control characters and unpaired surrogates.
  return esc([...String(s??'')].filter(c=>{const n=c.codePointAt(0);return n===9||n===10||n===13||(n>=32&&n<=0xd7ff)||(n>=0xe000&&n<=0xfffd)||(n>=0x10000&&n<=0x10ffff)}).join(''));
}
export function junit(report){
  const r=report.results,failures=r.filter(x=>x.status==='regression').length,errors=r.filter(x=>x.status==='inconclusive').length;
  // One case per group, never dump raw screenshots, diagnostics, selectors or literal values into CI output.
  return '<?xml version="1.0" encoding="UTF-8"?>\n<testsuites tests="'+r.length+'" failures="'+failures+'" errors="'+errors+'"><testsuite name="Regression Sentinel" tests="'+r.length+'" failures="'+failures+'" errors="'+errors+'" skipped="0">'+r.map(x=>{
    const name=xml(x.scenarioId+' / '+x.viewport.id),kind=x.status==='regression'?'failure':x.status==='inconclusive'?'error':null;
    const summary=xml(x.classification+'; pass='+x.counts.pass+', regression='+x.counts.regression+', inconclusive='+x.counts.inconclusive);
    return '<testcase classname="regression-sentinel" name="'+name+'">'+(kind?'<'+kind+' message="'+summary+'">Inspect local report.html and replay-config.json.</'+kind+'>':'')+'</testcase>';
  }).join('')+'</testsuite></testsuites>\n';
}
export function replayConfig(config,scenario,viewport){
  return validateConfig({...config,scenarios:[scenario],viewports:[viewport]});
}
