'use strict';
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict'), http=require('node:http');
const {spawn}=require('node:child_process');
const root=__dirname;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 const file=path.resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 const ext=path.extname(file);
 res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json'})[ext]||'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'time-lab-ui-'));
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port+'/';
 let cleanup=()=>{},ask;
 try {
  if(process.env.TIME_LAB_DOM_TEST){
   const {JSDOM,VirtualConsole}=require('jsdom');
   const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
   const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>console.error(e.message));
   const d=await JSDOM.fromURL(base,{pretendToBeVisual:true,resources:'usable',runScripts:'dangerously',virtualConsole,
    beforeParse(w){
     for(const [k,v] of Object.entries({indexedDB,IDBKeyRange,structuredClone,TextEncoder,TextDecoder,fetch}))Object.defineProperty(w,k,{value:v});
     w.HTMLElement.prototype.scrollIntoView=function(){};
     w.scrollTo=function(){};
     if(!w.HTMLDialogElement.prototype.showModal){
      w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
      w.HTMLDialogElement.prototype.close=function(){this.open=false};
     }
    }
   });ask=async expression=>d.window.eval(expression);
   cleanup=()=>d.window.close();
  }else{
  const chrome=spawn(process.env.CHROMIUM||'chromium',['--headless','--no-sandbox','--disable-gpu','--disable-background-networking',
 '--no-first-run','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,base],{stdio:'ignore'});
  cleanup=()=>chrome.kill('SIGTERM');
  const portfile=path.join(profile,'DevToolsActivePort');
  for(let i=0;i<60&&!fs.existsSync(portfile);i++)await pause(100);
  const dbg=fs.readFileSync(portfile,'utf8').split('\n')[0];
  const [target]=(await (await fetch('http://127.0.0.1:'+dbg+'/json/list')).json()).filter(x=>x.type==='page');
  const ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok,bad)=>{ws.onopen=ok;ws.onerror=bad;});
  cleanup=()=>{ws.close();chrome.kill('SIGTERM');};
  let seq=0,pending=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const r=pending.get(m.id);pending.delete(m.id);r(m);}};
  ask=async expression=>{
   const id=++seq;const done=new Promise(ok=>pending.set(id,ok));
   ws.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,awaitPromise:true,returnByValue:true}}));
   const m=await done; if(m.result?.exceptionDetails)throw Error(m.result.exceptionDetails.exception?.description||'page evaluation failed');
   return m.result?.result?.value;
  };
  }
  for(let i=0;i<80;i++){
   if(await ask("typeof state==='object'&&!!state&&typeof PayrollExtras==='object'"))break;
   if(i===79)throw Error('app did not initialize');
   await pause(120);
  }
  const r=await ask(`(async()=>{
   const emp={id:'12345678-1111-1111-1111-123456789abc',name:'架空テスト従業員',mode:'daily',rate:1000};
   const mode={mode:'fixed',effectiveFrom:'2026-11-16',monthlyBase:251256,rate:1000,specialSalary:0,
     special:{...PayrollCore.specialDefaults(),rate:1000,enabled:false}};
   state={...initial(),employees:[emp],selected:emp.id,month:'2027-01',salaryMonth:'2027-01',payrollV07:{
     profiles:{},periods:{},taxTables:{},employeeConditions:{[emp.id]:[mode]},
     extraProfiles09:{[emp.id]:{deductionSettings10:{insured:'yes',eiMethod11:'custom',eiCustomRate11:1.45}}}
   }};
   $('#salaryMonth').value='2027-01';
   render();
   await $('#startPay07').onclick();
   const g=livePay();
   document.querySelector('button[data-tab="employeeManager132"]').click();
   [...document.querySelectorAll('#employeeManager132 button')].find(x=>x.textContent==='設定確認').click();
   const jan=$('#employeeReviewBody').textContent;$('#employeeReview').close();
   $('#salaryMonth').value='2026-12';state.salaryMonth='2026-12';render();
   [...document.querySelectorAll('#employeeManager132 button')].find(x=>x.textContent==='設定確認').click();
   const dec=$('#employeeReviewBody').textContent;$('#employeeReview').close();
   await $('#startPay07').onclick();
   const december=livePay();
   PayrollCore.freeze(payPeriod(),december,'2026-12-18T00:00:00Z');
   const frozenBefore=JSON.stringify(payPeriod().snapshot);
   [...document.querySelectorAll('#employeeManager132 button')].find(x=>x.textContent==='設定確認').click();
   const frozen=$('#employeeReviewBody').textContent;$('#employeeReview').close();
   const frozenUnchanged=frozenBefore===JSON.stringify(payPeriod().snapshot);
   $('#salaryMonth').value='2027-01';state.salaryMonth='2027-01';
   state.payrollV07.extraProfiles09[emp.id].deductionSettings10.insured='unknown';render();
   [...document.querySelectorAll('#employeeManager132 button')].find(x=>x.textContent==='設定確認').click();
   const unknown=$('#employeeReviewBody').textContent;
   return {decemberInsurance:december.ei.amount,frozen,frozenUnchanged,unknown,gross:g.gross,insurance:g.ei.amount,statutory:g.ei.statutoryAmount,covered:g.ei.employerCoveredAmount,taxBase:g.taxBase,income:g.tax.amount,year:g.tax.year,source:g.ei.source,jan,dec};
  })()`);
  assert.equal(r.gross,251256);assert.equal(r.insurance,1250);assert.equal(r.statutory,1256);
  assert.equal(r.covered,6);assert.equal(r.taxBase,250006);assert.equal(r.income,5940);assert.equal(r.year,2027);
  for(const screen of [r.jan,r.dec,r.frozen,r.unknown]){
   assert.match(screen,/雇用保険料率0\.5％/);
   assert.doesNotMatch(screen,/1\.45%|旧方式|支給分〜/);
  }
  assert.equal(r.decemberInsurance,3650);assert.equal(r.frozenUnchanged,true);
  assert.match(r.unknown,/加入状況を確認/);
  const revision=await ask(`(async()=>{
   $('#employeeReview').close();
   const id=employee().id, store=payStore(), key=id+':2026-12';
   const history=store.employeeConditions[id];
   history.push({...history[0],monthlyBase:270000,effectiveFrom:'2027-01-10'});
   store.extraProfiles09[id].deductionSettings10.insured='yes';
   const before=JSON.stringify(store.periods[key]);
   const january=JSON.stringify(payPeriod());
   render();
   $('#employeeList132 section button').click();
   const current=$('#employeeReviewBody').textContent;
   $('#employeeReview').close();
   showTimeLabPage14('payrollHistory14');
   const open=()=>[...document.querySelectorAll('#historyRecords14 button')].find(el=>el.textContent==='再計算').click();
   open();
   const preview=$('#recalculateAmounts').textContent;
   $('#cancelRecalculation').click();
   const cancelled=JSON.stringify(store.periods[key])===before;
   open();
   await $('#saveRecalculation').onclick();
   return {current,preview,cancelled,gross:store.periods[key].snapshot.gross,
     prior:store.periods[key].revisions.map(s=>s.gross),
     otherMonth:salaryMonth()==='2027-01' && JSON.stringify(payPeriod())===january};
  })()`);
  assert.match(revision.current,/270,000円/);
  assert.doesNotMatch(revision.current,/適用開始日|変更履歴|251,256円/);
  assert.match(revision.preview,/251,256円270,000円/);
  assert.equal(revision.cancelled,true);
  assert.equal(revision.gross,270000);
  assert.deepEqual(revision.prior,[251256]);
  assert.equal(revision.otherMonth,true);
  console.log((process.env.TIME_LAB_DOM_TEST?'Local simulated DOM':'Chrome')+': actual TIME LAB scripts, Payroll entry and Settings Review with fake January/December payroll',r.insurance,r.income,r.year);
 } finally {cleanup();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
