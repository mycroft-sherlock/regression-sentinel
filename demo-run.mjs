import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('./',import.meta.url));
const css=`*{box-sizing:border-box}body{margin:0;background:#edf1f5;color:#173039;font:16px system-ui,sans-serif}main{max-width:780px;margin:30px auto;padding:22px}nav{border-bottom:1px solid #bccbd2;padding:17px 24px;background:#123b42;color:white;font-weight:bold}section{padding:26px;background:white;border:1px solid #d8e1e5;border-radius:14px}h1{font-size:28px;margin-top:0}label{display:block;margin:16px 0}input[type=number]{font-size:18px;width:100px;padding:8px;border:1px solid #bdc6cf;border-radius:8px}button{border:0;background:#176b62;color:white;font-weight:700;padding:12px 18px;border-radius:8px;margin-top:8px}#total{font-weight:bold;font-size:34px;color:#123b42}#message,#status{padding:16px;background:#e2f3eb;border-radius:8px}#clock{display:inline-block;min-width:170px}small{color:#617580}.settings-bad #options{padding-top:100px;background:#fde4e9}@media(max-width:500px){main{margin:10px auto;padding:10px}section{padding:18px}}`;
function html(title,body,script='',extra=''){return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>${css}</style><body class="${extra}"><nav>Sandbox · Fictional test application</nav><main>${body}<p><small>Local synthetic data · No purchase or live service</small></p></main><script>${script}</script></body></html>`}
function create(mode){
  return http.createServer((req,res)=>{
    const route=new URL(req.url,'http://127.0.0.1').pathname;res.setHeader('Content-Type','text/html; charset=utf-8');res.setHeader('Cache-Control','no-store');
    if(route==='/favicon.ico'){res.statusCode=204;res.end();return}
    if(route==='/'){
      res.end(html('Cart','<section id="cart"><h1>Cart preview</h1><p>Training item · ¥50.00 each</p><label>Quantity <input type="number" value="1" min="1" id="qty"></label><button id="calculate">Calculate</button><p id="total">¥ 50.00</p><button id="apply">Apply 10% discount</button></section>',`const total=document.querySelector('#total'), qty=document.querySelector('#qty');let n=50;document.querySelector('#calculate').onclick=()=>{n=Number(qty.value)*50;total.textContent='¥ '+n.toFixed(2)};document.querySelector('#apply').onclick=()=>total.textContent='¥ '+(n*${mode==='bad'?0.95:0.9}).toFixed(2);`));
    }else if(route==='/settings'){
      res.end(html('Settings','<section id="options"><h1>Display preferences</h1><label><input type="checkbox" id="compact"> Compact mode</label><p id="clock">Last checked: <span>00:00</span></p><button id="save">Save preferences</button><p id="message">Not saved</p></section>',"document.querySelector('#clock span').textContent=Date.now().toString();document.querySelector('#save').onclick=()=>document.querySelector('#message').textContent='Preferences saved';",mode==='bad'?'settings-bad':''));
    }else if(route==='/health'){
      res.end(html('Health','<section id="health"><h1>Service health</h1><p id="status">Ready</p><button id="refresh">Refresh</button></section>',`document.querySelector('#refresh').onclick=()=>{${mode==='bad'?"console.error('Synthetic failure: cache refresh failed'); setTimeout(()=>{throw new Error('Synthetic runtime crash')},1);":"document.querySelector('#status').textContent='Ready';"}};`));
    }else{res.statusCode=404;res.end('Not found')}
  });
}
const servers=[];
async function start(mode){const s=create(mode);servers.push(s);await new Promise((r,j)=>{s.once('error',j);s.listen(0,'127.0.0.1',r)});return 'http://127.0.0.1:'+s.address().port}
async function run(args){return new Promise((r,j)=>{const p=spawn(process.execPath,[resolve(root,'cli.mjs'),...args],{stdio:'inherit'});p.on('error',j);p.on('exit',code=>r(code))})}
try{
  const base=await start('clean'),same=await start('clean'),bad=await start('bad');
  const prefix=process.argv[2]??'demo-evidence';
  const opts=['--config',resolve(root,'demo-scenario.json'),'--base',base];
  const clean=await run(['run',...opts,'--candidate',same,'--out',prefix+'-clean']);
  const reg=await run(['run',...opts,'--candidate',bad,'--out',prefix+'-regression']);
  const invalid=await run(['run','--config',resolve(root,'demo-scenario.json'),'--base',bad,'--candidate',same,'--out',prefix+'-bad-baseline']);
  console.log('Expected exit codes: clean=0, regression=1, unhealthy baseline=2. Actual:',clean,reg,invalid);
  assert.deepEqual([clean,reg,invalid],[0,1,2]);
  const read=async suffix=>JSON.parse(await readFile(prefix+suffix+'/report.json','utf8'));
  const a=await read('-clean'),b=await read('-regression'),c=await read('-bad-baseline');
  assert.equal(a.results.length,6);assert.ok(a.results.every(r=>r.status==='pass'&&r.visual.every(v=>v.ratio===0)));
  assert.equal(b.results.length,6);assert.ok(b.results.every(r=>r.status==='regression'));
  for(const r of b.results){
    if(r.key.includes('checkout'))assert.ok(r.reasons.some(s=>s.includes('95.00')));
    if(r.key.includes('settings'))assert.ok(r.visual.some(v=>v.ratio>b.config.maxDiffRatio));
    if(r.key.includes('health'))assert.ok(r.candidate.issues.some(i=>i.kind==='page-error')&&r.candidate.issues.some(i=>i.kind==='console-error'));
  }
  assert.equal(c.results.filter(r=>r.status==='inconclusive').length,4); // two cart assertions and two runtime error cases; visual differences are directional.
  console.log('All exact demo assertions passed.');
}finally{await Promise.all(servers.map(s=>new Promise(r=>s.close(r))))}
