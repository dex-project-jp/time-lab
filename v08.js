'use strict';
function employeeHistory(){return payStore().employeeConditions?.[employee().id]||[]}
function legacyConditions(){const raw=state.payPeriods?.[employee().id+':'+salaryMonth()]||{mode:employee().mode,rate:employee().rate};return EmployeeCore.legacy(employee(),payStore(),raw,payPeriod())}
function employeePlan(){return EmployeeCore.plan(PeriodCore.rows(state,employee().id,salaryMonth()),salaryMonth(),employeeHistory(),legacyConditions())}
function conditionText(c){return `${c.mode==='daily'?'日給月給':c.mode==='fixed'?'固定給':'時給'} / ${c.mode==='fixed'?'月額基本給 '+yen(c.monthlyBase):'基本時給 '+yen(c.rate)} / ${c.mode!=='fixed'&&c.special.enabled?specialWeekdays[c.special.weekday]+'を土曜扱い・'+c.special.hours+'時間・'+c.special.multiplier+'倍':'土曜出勤手当なし'} / ${c.effectiveFrom}から`}
let employeeEditorKey='';
function fillEmployeeSettings(force=false){if(!state||!employee())return;const key=employee().id+':'+salaryMonth();if(!force&&employeeEditorKey===key)return;employeeEditorKey=key;let c=EmployeeCore.at(employeeHistory(),PeriodCore.period(salaryMonth()).start,legacyConditions());$('#empName08').value=employee().name;$('#empMode08').value=c.mode;$('#empRate08').value=c.rate;$('#empMonthlyBase132').value=c.monthlyBase??'';$('#empStart08').value=employeeHistory().length?c.effectiveFrom:PeriodCore.period(salaryMonth()).start;$('#empSpecialSalary08').value=c.specialSalary;$('#empSaturday08').checked=c.special.enabled;$('#empWeekday08').value=c.special.weekday??'';$('#empHours08').value=c.special.hours;$('#empMultiplier08').value=c.special.multiplier;$('#empLegal08').value=c.special.legalBasis;$('#empLegalConfirmed08').checked=c.special.legalConfirmed;$('#empLegalKind08').value=c.special.legalKind;$('#empHistory08').textContent=employeeHistory().map(conditionText).join('\n')||'旧設定を引き継ぎます。保存するまで既存情報は変更しません。'}
function salaryMetrics08(r){if(!r)return '';if(r.dayPay){const d=r.dayPay;return `<div class="day-cards08"><div><small>通常出勤日数</small><strong>${d.regularDays}<em>日</em></strong><span>基本給 ${yen(d.base)}</span></div><div><small>土曜出勤日数</small><strong>${d.saturdayDays}<em>日</em></strong><span>土曜出勤手当 ${yen(d.allowance)}</span></div></div>`}if(r.options?.mode==='hourly')return `<div class="day-cards08"><div><small>合計実働時間</small><strong>${hm(r.summary.minutes)}</strong></div><div><small>給与計算用時間</small><strong>${hm(r.summary.payroll)}</strong><span>期間合計後15分切上げ</span></div></div>`;return '<p>旧計算方式の保存済み給与です。金額を保護しています。</p>'}
const dailyPayView07=dailyPayView;dailyPayView=function(r,print=false){if(!r.dayPay)return dailyPayView07(r,print);const d=r.dayPay;const lines=d.segments||[{regularDays:d.regularDays,saturdayDays:d.saturdayDays,rate:d.rate,specialHours:8,multiplier:d.multiplier}];const formula=lines.map(x=>`${x.start?x.start+'〜'+x.end+'：':''}通常 ${x.regularDays}日 × ${yen(x.rate)} × 8時間 ／ 土曜 ${x.saturdayDays}日 × ${yen(x.rate)} × ${x.specialHours}時間 × ${x.multiplier}倍`).map(esc).join('<br>');return salaryMetrics08(r)+(print?`<p>合計出勤 ${d.totalDays}日<br>${formula}</p>`:`<details><summary>月間集計の詳細・計算根拠</summary><p>合計出勤日数 ${d.totalDays}日 / 実働 ${hm(r.summary.minutes)} / 給与時間 ${hm(r.summary.payroll)}<br>${formula}<br>基本給 ${yen(d.base)}・土曜出勤手当 ${yen(d.allowance)}。特別給与・その他は別加算。</p></details>`)};
const attendanceCards06=attendanceCards;attendanceCards=function(s,p,opt,label){if(opt.mode!=='daily')return attendanceCards06(s,p,opt,label);try{let q=label?.startsWith('未保存')&&tableDraft?EmployeeCore.plan(tableDraft.rows.map(x=>({...x,reviewed:x.confirmed&&!TableCore.selectionIssue(x)})),salaryMonth(),employeeHistory(),legacyConditions()):employeePlan(),r={dayPay:q.dayPay,summary:s,options:opt};return salaryMetrics08(r)+`<p class="review-count08">要確認 ${s.pending}日</p><details><summary>月間集計の詳細</summary><p>合計出勤 ${s.days}日 / 午前 ${s.amCount}回・午後 ${s.pmCount}回 / 実働 ${hm(s.minutes)}<br>休み確認済み ${s.off}日・未入力 ${s.empty}日・将来未入力 ${s.future}日</p></details>`}catch(e){return '<p>'+esc(e.message)+'</p>'}};
function rowOld08(r){return state.months[employee().id+':'+r.date.slice(0,7)]?.rows[+r.date.slice(8)]}
let savedChecks08=new Map();
const renderAttendance06=renderAttendance;renderAttendance=function(){renderAttendance06();if(!state)return;for(let b of document.querySelectorAll('#attendanceRows .date-link[data-edit-saved]')){const r=PeriodCore.rows(state,employee().id,salaryMonth()).find(x=>x.date===b.dataset.editSaved);let input=document.createElement('input');input.type='checkbox';input.className='saved-check08';input.dataset.savedCheck=r.date;input.setAttribute('aria-label',r.date+' 確認済み');input.checked=savedChecks08.has(r.date)?savedChecks08.get(r.date):!!r.reviewed;input.disabled=!input.checked&&!EmployeeCore.eligible(r);b.parentElement.prepend(input)}$('#attendanceSalary').hidden=true;$('#attendanceImport').hidden=!tableDraft;};
function showSavedCount() {
  const checked = document.querySelectorAll('#attendanceRows [data-saved-check]:checked').length;
  $('#savedCheckStatus08').textContent = checked
    ? checked+'日を選択。「選択を保存」で反映します。'
    : '選択なし。保存しても打刻は残ります。';
}
$('#attendanceRows').addEventListener('change',event=>{
  if (!event.target.dataset.savedCheck) return;
  savedChecks08.set(event.target.dataset.savedCheck,event.target.checked);
  showSavedCount();
});
function selectSavedRows(checked) {
  const rows = PeriodCore.rows(state,employee().id,salaryMonth());
  const eligible = new Set(rows.filter(row=>EmployeeCore.eligible(row)).map(row=>row.date));
  for (const box of document.querySelectorAll('#attendanceRows [data-saved-check]')) {
    const date = box.dataset.savedCheck;
    if (checked && !eligible.has(date)) continue;
    savedChecks08.set(date,checked);
    box.checked = checked;
    box.disabled = !checked && !eligible.has(date);
  }
  showSavedCount();
}
$('#checkSaved08').onclick = () => selectSavedRows(true);
$('#clearSaved08').onclick = () => selectSavedRows(false);
$('#saveSavedChecks08').onclick=async()=>{try{let rows=PeriodCore.rows(state,employee().id,salaryMonth());for(let [date,value]of savedChecks08){let r=rows.find(r=>r.date===date);if(!r)continue;if(value&&!r.reviewed&&!EmployeeCore.eligible(r))throw Error(date+'は時刻を個別確認してください');let old=rowOld08(r);if(!old||old.reviewed===value)continue;old.history||=[];old.history.push({at:new Date().toISOString(),times:[...old.times],am:old.am,pm:old.pm,reviewed:old.reviewed,reason:'確認チェックの一括保存'});old.reviewed=value;if(!value){const md=state.months[employee().id+':'+date.slice(0,7)];for(let im of md.images){if(im.references?.[old.day])im.references[old.day].active=false;let gridRow=im.localCandidates?.find(x=>x.day===old.day)?.gridRow;for(let ref of im.v05ReferenceCells||[])if(ref.row===gridRow)ref.confirmed=false}}}await persistPay();savedChecks08.clear();render();$('#savedCheckStatus08').textContent='確認状態を保存し、勤怠・未確定給与を再計算しました。'}catch(e){$('#savedCheckStatus08').textContent=e.message}};
for(let id of ['#employee','#salaryMonth'])$(id).addEventListener('change',()=>{savedChecks08.clear();employeeEditorKey='';fillEmployeeSettings(true)});
// Closed details keep their original DOM nodes and input state intact.
function fold08(el,title,id){if(!el||el.tagName==='DETAILS')return;const d=document.createElement('details');if(id)d.id=id;d.className='fold08';const s=document.createElement('summary');s.textContent=title;el.before(d);d.append(s,el);return d}
fold08($('#photoPair'),'写真を撮影・選択','captureFold08');fold08($('#tableFlow'),'解析結果を貼り付け・内容確認','importFold08');
fold08($('#savedAttendance'),'勤怠詳細・日別の確認','attendanceFold08');
for(let sec of document.querySelectorAll('.pay-columns > section'))fold08(sec,sec.querySelector('h3').textContent==='支給'?'支給明細':'控除明細',sec.querySelector('h3').textContent==='支給'?'earningsFold08':'deductionsFold08');
$('#specialPayPanel').hidden=true;$('#pay07Totals').after($('#pay07Issues'));$('#periodMode').parentElement.parentElement.hidden=true;$('#periodSummary').hidden=true;$('#periodTitle').hidden=true;$('#periodDates').hidden=true;
// Keep legacy calendar settings reachable under their existing detail section.
$('#mode').parentElement.hidden=true;$('#rate').parentElement.hidden=true;$('#employeeName').parentElement.hidden=true;
const renderPay0708=renderPay07;renderPay07=function(keep=false){if(state&&employee()&&!employee().archivedAt132&&periodOptions().mode==='daily'&&EmployeeCore.connect(payPeriod(),new Date().toISOString()))persistPay().catch(e=>payStatus(e.message));renderPay0708(keep);if(!state)return;fillEmployeeSettings();try{let q=employeePlan(),c=EmployeeCore.at(employeeHistory(),PeriodCore.period(salaryMonth()).start,legacyConditions());$('#employeePaySummary08').textContent=conditionText(c);let r=livePay();if(r){if(r.options?.mode==='hourly')$('#dayPaySummary').innerHTML=salaryMetrics08(r);$('#pay07Title').textContent=employee().name+' / '+salaryMonth()+'給与'+(payPeriod()?.snapshot?'（確定済み）':payPeriod()?.attendanceRevisionPending?'（再確定が必要）':'（未確定）');if(r.errors.length){$('#pay07Issues').textContent='要確認：\n'+[...r.errors,...r.warnings].join('\n')}}}catch(e){$('#employeePaySummary08').textContent=e.message}};
const renderPeriod07=renderPeriod;renderPeriod=function(){renderPeriod07();renderPay07()};
const start07=$('#startPay07').onclick;$('#startPay07').onclick=async()=>{await start07();render();window.scrollTo(0,0)};
const validate07=validateBackup;validateBackup=function(s){validate07(s);EmployeeCore.validateStore(s.payrollV07,s.employees);return s};
const restore08=$('#restore').onchange;$('#restore').onchange=async ev=>{await restore08(ev);savedChecks08.clear();employeeEditorKey='';fillEmployeeSettings(true);if(employee())renderPeriod()};
if(state){renderPeriod();fillEmployeeSettings(true)}
