#!/usr/bin/env node
import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {validateConfig,localURL,sameOriginPath,comparePNG,normalizeText,normalizeIssue,classify,suiteExit,esc,runFingerprint,aggregateAttempts,compareElement,junit,replayConfig} from './core.mjs';
const usage=`Regression Sentinel v0.3.0
  node cli.mjs run --config scenario.json --base http://127.0.0.1:4100 --candidate http://127.0.0.1:4200 --out evidence
  Optional: --browser /path/to/chromium (otherwise Playwright's installed browser).
  Only loopback development/test apps. Fresh isolated browser contexts; no active personal session.
  Exit 0 = pass; 1 = regression; 2 = inconclusive/invalid run.`;
function args(argv){
  if(argv.length===0||argv[0]==='--help'||argv[0]==='help')return null;
  if(argv[0]!=='run')throw Error('Use run or --help');
  const out={};for(let i=1;i<argv.length;i+=2){const k=argv[i],v=argv[i+1];if(!['--config','--base','--candidate','--out','--browser'].includes(k)||!v||v.startsWith('--')||out[k])throw Error('Invalid/duplicate argument '+k);out[k]=v}
  for(const k of ['--config','--base','--candidate','--out'])if(!out[k])throw Error('Missing '+k);return out;
}
async function poll(fn,timeout,desc){
  const end=Date.now()+timeout;let last;
  do{try{last=await fn();if(last===true)return}catch(e){last=e.message}await new Promise(r=>setTimeout(r,80))}while(Date.now()<end);
  throw Error(desc+' (last: '+String(last).slice(0,160)+')');
}
async function capture(page,file,masks){
  await page.screenshot({path:file,animations:'disabled',caret:'hide',scale:'css',mask:masks.map(s=>page.locator(s)),maskColor:'#888888',timeout:10000});
}
async function elementSnapshot(page,selector){
  try{
    return await page.locator(selector).evaluateAll(els=>{
      if(els.length!==1)return {count:els.length};
      const e=els[0],r=e.getBoundingClientRect(),style=getComputedStyle(e);
      const n=v=>Math.round(v*100)/100;
      const rect={x:n(r.x),y:n(r.y),width:n(r.width),height:n(r.height)};
      const visible=r.width>0&&r.height>0&&style.visibility==='visible'&&style.display!=='none';
      return {count:1,tag:e.tagName.toLowerCase(),role:(e.getAttribute('role')??'').slice(0,80),visible,
        nativeDisabled:e.matches(':disabled'),ariaDisabled:e.getAttribute('aria-disabled')==='true',
        inViewport:visible&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight,rect};
    });
  }catch{return {count:null,error:true}}
}
async function runOne(browser,origin,scenario,vp,cfg,folder){
  const result={steps:[],issues:[],observations:Object.create(null),checkpoints:Object.create(null),structure:Object.create(null),fatal:null,issueOverflow:false,stepScreenshots:{},evidenceUnavailable:{}};
  const context=await browser.newContext({viewport:{width:vp.width,height:vp.height},deviceScaleFactor:1,locale:'en-US',timezoneId:'UTC',colorScheme:'light',reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
  const seen=(kind,message)=>{if(result.issues.length<100)result.issues.push({kind,message:normalizeIssue(message,origin)});else if(!result.issueOverflow){result.issueOverflow=true;result.issues.push({kind:'limit',message:'Additional diagnostics omitted after 100.'})}};
  const within=url=>{try {let u=new URL(url);return ['http:','https:'].includes(u.protocol)&&u.origin===origin}catch{return false}};
  await context.route('**/*',async route=>{
    if(within(route.request().url()))await route.continue();
    else{seen('blocked-request',route.request().method()+' '+route.request().url().split('?')[0]);await route.abort('blockedbyclient')}
  });
  if(typeof context.routeWebSocket==='function')await context.routeWebSocket('**/*',ws=>{seen('blocked-websocket',ws.url().split('?')[0]);ws.close({code:1008,reason:'Not allowed in isolated regression run'})});
  const page=await context.newPage();page.setDefaultTimeout(cfg.timeoutMs);
  page.on('console',m=>{if(m.type()==='error')seen('console-error',m.text())});
  page.on('pageerror',e=>seen('page-error',e.message));
  page.on('requestfailed',r=>{if(within(r.url()))seen('request-failed',r.method()+' '+r.url().split('?')[0]+' '+(r.failure()?.errorText??''))});
  page.on('response',r=>{if(r.status()>=400)seen('http-error',r.status()+' '+r.url().split('?')[0]);if(!within(r.url()))seen('external-response',r.url().split('?')[0])});
  context.on('page',p=>{if(p!==page){seen('unexpected-popup','Additional page opened');p.close().catch(()=>{})}});
  if(cfg.captureSteps)await mkdir(join(folder,'steps'));
  const evidenceMasks=[...new Set(scenario.steps.filter(s=>s.type==='checkpoint').flatMap(s=>s.mask))];
  const safeEvidence=async(name,index)=>{
    try{
      if(!within(page.url()))throw Error('Page outside the expected test origin');
      for(const sel of evidenceMasks)if(await page.locator(sel).count()===0)throw Error('Some configured mask selectors are absent');
      await capture(page,join(folder,name),evidenceMasks);
      return name;
    }catch(e){result.evidenceUnavailable[index]=normalizeIssue(e.message,origin).slice(0,300);return null}
  };
  try{
    for(const [index,s] of scenario.steps.entries()){
      const info={index:index+1,type:s.type,ok:false}, locator=s.selector?page.locator(s.selector):null;
      try{
        switch(s.type){
          case 'goto': await page.goto(sameOriginPath(s.path,origin),{waitUntil:'domcontentloaded',timeout:cfg.timeoutMs});if(!within(page.url()))throw Error('Page escaped expected test origin');break;
          case 'click': await locator.click(); break;
          case 'fill': await locator.fill(s.value);break;
          case 'check': await locator.check();break;
          case 'uncheck': await locator.uncheck();break;
          case 'select': await locator.selectOption(s.value);break;
          case 'assertText': await poll(async()=>{let x=normalizeText(await locator.innerText({timeout:250}));return x===normalizeText(s.value)||x},cfg.timeoutMs,'Exact text expected: '+s.value);break;
          case 'assertValue': await poll(async()=>{let x=await locator.inputValue({timeout:250});return x===s.value||x},cfg.timeoutMs,'Exact value expected: '+s.value);break;
          case 'assertVisible': await locator.waitFor({state:'visible',timeout:cfg.timeoutMs});break;
          case 'assertCount': await poll(async()=>{let n=await locator.count();return n===s.count||n},cfg.timeoutMs,'Expected count '+s.count);break;
          case 'observeText': result.observations[s.id]=normalizeText(await locator.innerText());break;
          case 'checkpoint':
            // Refuse missing mask selectors, preventing silent sensitive/uncontrolled snapshots.
            for(const sel of s.mask)if(await page.locator(sel).count()===0)throw Error('Configured mask selector absent: '+sel);
            await capture(page,join(folder,s.id+'.png'),s.mask);result.checkpoints[s.id]=s.id+'.png';
            result.structure[s.id]=Object.create(null);
            for(const e of s.elements)result.structure[s.id][e.id]=await elementSnapshot(page,e.selector);
            break;
          default:throw Error('Unexpected step');
        }
        if(!within(page.url()))throw Error('Page escaped expected test origin');
        info.ok=true;
      }catch(e){info.error=normalizeIssue(e.message,origin).slice(0,500);result.steps.push(info);result.failureScreenshot=await safeEvidence('failure.png',index+1);break}
      result.steps.push(info);
      if(cfg.captureSteps){
        const f=await safeEvidence('steps/step-'+(index+1)+'.png',index+1);
        if(f)result.stepScreenshots[index+1]=f;
      }
    }
  }catch(e){result.fatal=normalizeIssue(e.message,origin)}
  finally{await context.close()}
  return result;
}
function card(r){
  const badge=r.status==='pass'?'通过':r.status==='regression'?'发现退化':'基线不可信';
  const visual=r.visual.map(v=>`<div class="checkpoint"><b>${esc(v.id)}</b> <span>${v.missing?'缺少图像':((v.ratio??0)*100).toFixed(3)+'% 变化'}</span><div class="images">${v.baseline?`<figure><img src="${esc(v.baseline)}"><figcaption>基线</figcaption></figure>`:''}${v.candidate?`<figure><img src="${esc(v.candidate)}"><figcaption>候选</figcaption></figure>`:''}${v.diff?`<figure><img src="${esc(v.diff)}"><figcaption>差异 · 红色</figcaption></figure>`:''}</div></div>`).join('');
  const steps=['baseline','candidate'].map(side=>`<details><summary>${side==='baseline'?'基线':'候选'}执行步骤 / ${r[side].steps.length}</summary><ol>${r[side].steps.map(s=>`<li class="${s.ok?'':'bad'}">${esc(s.type)} · ${s.ok?'✓':esc(s.error)}</li>`).join('')}</ol>${r[side].issues.map(s=>`<div class="issue">${esc(s.kind)} • ${esc(s.message)}</div>`).join('')}${r[side].failureScreenshot?`<a href="${esc(r.key+'/'+side+'/'+r[side].failureScreenshot)}">失败现场截图（请先检查敏感内容）</a>`:''}</details>`).join('');
  const structural=(r.structure??[]).length?`<section class="checkpoint"><h3>元素级结构与布局对照</h3><div class="element-grid">${r.structure.map(x=>{
    const describe=a=>!a?'未采集':a.error?'无法读取':a.count!==1?'匹配 '+a.count+' 项':`${a.tag}${a.role?' / '+a.role:''} · ${a.visible?'布局可见':'布局不可见'} · ${a.nativeDisabled||a.ariaDisabled?'禁用标记':'无禁用标记'} · ${a.inViewport?'在视口内':'在视口外'} · [${a.rect.x}, ${a.rect.y}] ${a.rect.width}×${a.rect.height}`;
    return `<div class="element ${x.changes.length?'changed':''}"><b>${esc(x.checkpoint)}/${esc(x.id)}</b> <span>${x.changes.length?'有差异：'+esc(x.changes.join(', ')):'无超阈值变化'}</span><div>基线：${esc(describe(x.baseline))}</div><div>候选：${esc(describe(x.candidate))}</div></div>`;
  }).join('')}</div><small>仅检查配置指定元素的结构、布局与禁用标记；不是完整无障碍测试。</small></section>`:'';
  const f=r.failurePair;
  const failure=f?`<div class="checkpoint"><b>第 ${f.index} 步失败现场 · ${esc(f.type)}</b><p>基线成功执行该步骤后 vs 候选报错时；仅用于定位，不作为额外视觉断言。</p><div class="images">${f.baseline?`<figure><img src="${esc(f.baseline)}"><figcaption>基线同一步骤</figcaption></figure>`:`<p>基线截图不可用：${esc(f.baselineUnavailable)}</p>`}${f.candidate?`<figure><img src="${esc(f.candidate)}"><figcaption>候选失败时</figcaption></figure>`:`<p>候选截图不可用：${esc(f.candidateUnavailable??'未捕获')}</p>`}${f.diff?`<figure><img src="${esc(f.diff)}"><figcaption>现场像素差异</figcaption></figure>`:''}</div></div>`:'';
  return `<article><header><h2>${esc(r.title)} <small>${esc(r.viewport.id)} · ${r.viewport.width}×${r.viewport.height}</small></h2><span class="badge ${r.status}">${badge}</span></header>${r.reasons.length?`<ul class="risks">${r.reasons.map(s=>'<li>'+esc(s)+'</li>').join('')}</ul>`:'<p>此配置中的断言、错误与视觉阈值均通过。</p>'}${r.replayFile?`<p><a href="${esc(r.replayFile)}" download>下载当前失败分组的独立复现配置</a> · 用原测试版本和新的输出目录重跑</p>`:''}${failure}${structural}${visual}${r.observed.length?`<details><summary>观察值对比</summary>${r.observed.map(x=>`<p>${esc(x.id)} · ${esc(x.baseline)} → ${esc(x.candidate)} ${x.missing?'(not observed)':x.changed?'(changed)':''}</p>`).join('')}</details>`:''}${steps}</article>`;
}
function groupCard(r){
  if(r.attempts.length===1)return card(r);
  const labels={'repeated-regression':'重复确认退化','repeated-pass':'重复通过','unstable':'结果不稳定','unhealthy-baseline':'基线不可信'};
  return `<article class="group"><header><h2>${esc(r.title)} <small>${esc(r.viewport.id)}</small></h2><span class="badge ${r.status}">${labels[r.classification]}</span></header><p>重复 ${r.attempts.length} 次 · 通过 ${r.counts.pass} / 退化 ${r.counts.regression} / 不确定 ${r.counts.inconclusive}</p>${r.reasons.length?`<ul class="risks">${r.reasons.map(s=>'<li>'+esc(s)+'</li>').join('')}</ul>`:''}${r.replayFile?`<p><a href="${esc(r.replayFile)}" download>下载独立复现配置</a> · 含此场景、视口和重复设置</p>`:''}${r.attempts.map((a,i)=>`<details ${i===0?'open':''}><summary>第 ${i+1} 次 · ${esc(a.status)}</summary>${card(a)}</details>`).join('')}</article>`;
}
function reportHTML(report){
  const counts=Object.fromEntries(['pass','regression','inconclusive'].map(s=>[s,report.results.filter(r=>r.status===s).length]));
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'"><title>软件回归巡检员 · 巡检报告</title><style>
  *{box-sizing:border-box}body{margin:0;background:#eef1f5;color:#142530;font:15px/1.6 system-ui,sans-serif}main{max-width:1250px;margin:auto;padding:32px 24px}h1{font-size:36px;margin:0}.hero{background:#123b42;color:#fff;padding:28px;border-radius:18px}.hero p{color:#d1e5e4}small{font-size:13px;color:#647780}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:18px 0}.stat{background:#fff;padding:16px;border-radius:12px;box-shadow:0 2px 8px #2343}.num{font-size:30px;font-weight:800;display:block}.pass{color:#136d53;background:#d9f8e9}.regression{color:#a0213d;background:#ffe3e8}.inconclusive{color:#835500;background:#fff1c7}article{background:#fff;border:1px solid #d9e1e5;border-radius:14px;padding:20px;margin:16px 0}article header{display:flex;justify-content:space-between;gap:10px;align-items:center}h2{margin:0;font-size:20px}.badge{padding:5px 11px;border-radius:999px;white-space:nowrap;font-weight:bold}.risks{background:#fff2ed;border-radius:9px;padding:12px 12px 12px 32px}.checkpoint{margin:18px 0;padding:12px;background:#f0f4f5;border-radius:10px}.images{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.images figure{margin:0;min-width:0}.images img{width:100%;border:1px solid #ccd8dd;border-radius:7px;object-fit:contain;background:white}.images figcaption{text-align:center;color:#49616f;font-size:13px}.element-grid{display:grid;gap:8px}.element{padding:10px;border:1px solid #cbd5dc;border-radius:7px;overflow-wrap:anywhere;background:#fff}.element.changed{border-left:5px solid #b82b49;background:#fff1f4}.element span{font-size:13px;color:#713044}.bad,.issue{color:#a0213d}details{margin:10px 0}details summary{cursor:pointer;font-weight:600}code{overflow-wrap:anywhere}.meta{font-size:13px;color:#4d626e;overflow-wrap:anywhere}footer{color:#627580;text-align:center;margin:25px 0}@media(max-width:650px){main{padding:12px}.hero{padding:18px}h1{font-size:25px}.stats{gap:5px}.stat{padding:8px}.num{font-size:21px}.images{grid-template-columns:1fr}article header{flex-direction:column;align-items:flex-start}}
  </style><main><div class="hero"><small style="color:#c8e8e7">REGRESSION SENTINEL · LOCAL CI EVIDENCE</small><h1>软件回归巡检员</h1><p>相同操作路径 · 双版本独立运行 · 重复稳定性分析 · 元素结构对照 · CI 证据</p></div><div class="stats"><div class="stat"><span class="num" style="color:#136d53">${counts.pass}</span>通过</div><div class="stat"><span class="num" style="color:#a0213d">${counts.regression}</span>发现退化</div><div class="stat"><span class="num" style="color:#835500">${counts.inconclusive}</span>不确定 / 不稳定</div></div><p class="meta"><a href="junit.xml" download>下载 JUnit CI 报告</a> · <a href="report.json" download>JSON 证据</a><br>元素位置/尺寸容差：${report.config.domTolerancePx}px · 每组重复次数：${report.config.repeat} · 同步骤证据：${report.config.captureSteps?'开启':'关闭'}<br>视觉变化阈值：${(report.config.maxDiffRatio*100).toFixed(3)}% · 像素差阈值：${report.config.pixelThreshold} · 配置 SHA256：<code>${esc(report.configHash)}</code><br>浏览器 ${esc(report.browserVersion)} · ${esc(report.startedAt)}。视觉变化可能是有意的，需人工复核；不是所有问题都能被预定义路径覆盖。报告含截图、文本及错误，请审查后分享。</p>${report.results.map(groupCard).join('')}<footer>本地生成 · 没有自动发布 · 原始证据见 report.json</footer></main></html>`;
}
async function runPair(browser,base,candidate,sc,vp,config,out,key){
      const folder=join(out,key);await mkdir(folder,{recursive:true});for(const s of ['baseline','candidate','diff'])await mkdir(join(folder,s));
      const b=await runOne(browser,base,sc,vp,config,join(folder,'baseline'));
      const c=await runOne(browser,candidate,sc,vp,config,join(folder,'candidate'));
      const visual=[];
      for(const s of sc.steps.filter(s=>s.type==='checkpoint')){
        const id=s.id,brel=b.checkpoints[id]?key+'/baseline/'+id+'.png':null,crel=c.checkpoints[id]?key+'/candidate/'+id+'.png':null;
        if(!brel||!crel){visual.push({id,baseline:brel,candidate:crel,missing:true});continue}
        const x=comparePNG(await readFile(join(out,brel)),await readFile(join(out,crel)),config.pixelThreshold);
        let diff=null;if(x.diff){diff=key+'/diff/'+id+'.png';await writeFile(join(out,diff),x.diff)}
        const {diff:_,...stats}=x;visual.push({id,...stats,baseline:brel,candidate:crel,diff});
      }
      const observed=sc.steps.filter(s=>s.type==='observeText').map(s=>({id:s.id,baseline:b.observations[s.id]??null,candidate:c.observations[s.id]??null,missing:!Object.hasOwn(b.observations,s.id)||!Object.hasOwn(c.observations,s.id),changed:Object.hasOwn(b.observations,s.id)&&Object.hasOwn(c.observations,s.id)&&b.observations[s.id]!==c.observations[s.id]}));
      const structure=sc.steps.filter(s=>s.type==='checkpoint').flatMap(s=>s.elements.map(e=>{
        const baseline=b.structure[s.id]?.[e.id]??null,candidate=c.structure[s.id]?.[e.id]??null;
        return {checkpoint:s.id,id:e.id,baseline,candidate,changes:compareElement(baseline,candidate,config.domTolerancePx)};
      }));
      const verdict=classify(b,c,visual,observed,config.maxDiffRatio,structure);
      const failed=c.steps.find(s=>!s.ok);
      let failurePair=null;
      if(failed){
        const baseline=b.stepScreenshots[failed.index]?key+'/baseline/'+b.stepScreenshots[failed.index]:null;
        const candidate=c.failureScreenshot?key+'/candidate/'+c.failureScreenshot:null;
        let diff=null;
        if(baseline&&candidate){
          const x=comparePNG(await readFile(join(out,baseline)),await readFile(join(out,candidate)),config.pixelThreshold);
          if(x.diff){diff=key+'/diff/failure.png';await writeFile(join(out,diff),x.diff)}
        }
        failurePair={index:failed.index,type:failed.type,baseline,candidate,diff,baselineUnavailable:baseline?null:(b.evidenceUnavailable[failed.index]??(config.captureSteps?'Baseline did not complete this step.':'Step evidence disabled.')),candidateUnavailable:candidate?null:(c.evidenceUnavailable[failed.index]??'Screenshot not captured.')};
      }
      return {key,scenarioId:sc.id,title:sc.title,viewport:vp,...verdict,baseline:b,candidate:c,visual,observed,structure,failurePair};

}
async function compareRepeats(attempts,out,config){
  const instability=[];
  for(const side of ['baseline','candidate'])for(let i=0;i<attempts.length;i++)for(let j=i+1;j<attempts.length;j++){
    const a=attempts[i][side],b=attempts[j][side],prefix=side+' attempts '+(i+1)+' / '+(j+1)+': ';
    if(runFingerprint(a)!==runFingerprint(b))instability.push(prefix+'execution, diagnostic, observation or checkpoint signals varied');
    for(const cp of new Set([...Object.keys(a.structure),...Object.keys(b.structure)])){
      const x=a.structure[cp]??Object.create(null),y=b.structure[cp]??Object.create(null);
      for(const id of new Set([...Object.keys(x),...Object.keys(y)])){
        const changes=compareElement(Object.hasOwn(x,id)?x[id]:null,Object.hasOwn(y,id)?y[id]:null,config.domTolerancePx);
        if(changes.length)instability.push(prefix+'element '+cp+'/'+id+' '+changes.join(', '));
      }
    }
    for(const id of Object.keys(a.checkpoints)){
      if(!b.checkpoints[id])continue;
      const x=comparePNG(await readFile(join(out,attempts[i].key,side,a.checkpoints[id])),await readFile(join(out,attempts[j].key,side,b.checkpoints[id])),config.pixelThreshold);
      if(x.sizeMismatch||x.ratio>config.maxDiffRatio)instability.push(prefix+'checkpoint '+id+' '+(x.sizeMismatch?'size mismatch':(x.ratio*100).toFixed(3)+'% changed'));
    }
  }
  return instability;
}
async function main(){
  const opt=args(process.argv.slice(2));if(!opt){console.log(usage);return 0}
  const base=localURL(opt['--base']),candidate=localURL(opt['--candidate']);if(base===candidate)throw Error('Different origins required; use two local ports.');
  const configRaw=await readFile(opt['--config']);if(configRaw.length>256*1024)throw Error('Config too large');const rawConfig=JSON.parse(configRaw),config=validateConfig(rawConfig);
  const out=resolve(opt['--out']);await mkdir(out,{recursive:false});
  const exec=opt['--browser']??process.env.CHROME_PATH;const browser=await chromium.launch({headless:true,...(exec?{executablePath:exec}:{})});
  const report={version:3,startedAt:new Date().toISOString(),base,candidate,configHash:createHash('sha256').update(configRaw).digest('hex'),browserVersion:browser.version(),config,results:[]};
  try{
    for(const sc of config.scenarios)for(const vp of config.viewports){
      const key=sc.id.length+'-'+sc.id+'--'+vp.id,attempts=[];
      for(let n=1;n<=config.repeat;n++){
        const a=await runPair(browser,base,candidate,sc,vp,config,out,config.repeat===1?key:key+'/attempt-'+n);
        attempts.push(a);
        console.log('Attempt '+n+'/'+config.repeat,a.status.toUpperCase(),sc.id,vp.id,a.reasons.join(' | '));
      }
      const instability=await compareRepeats(attempts,out,config);
      const verdict=aggregateAttempts(attempts,instability,config.maxDiffRatio);
      let replayFile=null;
      if(verdict.status!=='pass'){
        replayFile=key+'/replay-config.json';
        const replay=replayConfig(config,sc,vp);
        let payload=JSON.stringify(replay,null,2);
        if(Buffer.byteLength(payload)>256*1024)payload=JSON.stringify(replay);
        if(Buffer.byteLength(payload)>256*1024){
          const raw={...rawConfig,scenarios:[rawConfig.scenarios.find(x=>x.id===sc.id)],viewports:[rawConfig.viewports.find(x=>x.id===vp.id)]};
          validateConfig(raw);payload=JSON.stringify(raw);
        }
        if(Buffer.byteLength(payload)>256*1024)throw Error('Replay config exceeded input limit');
        await writeFile(join(out,replayFile),payload);
      }
      report.results.push({...attempts[0],key:attempts[0].key,...verdict,attempts,instability,replayFile});
    }
  }finally{await browser.close()}
  report.exitCode=suiteExit(report.results);await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));await writeFile(join(out,'report.html'),reportHTML(report));await writeFile(join(out,'junit.xml'),junit(report));console.log('Report:',join(out,'report.html'));return report.exitCode;
}
try{process.exitCode=await main()}catch(e){console.error('INCONCLUSIVE:',e.message);process.exitCode=2}
