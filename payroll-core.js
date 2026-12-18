(function(root){'use strict';
const clone=v=>JSON.parse(JSON.stringify(v));
function money(v,label='金額'){if(v===''||v===null||typeof v==='boolean'||!Number.isSafeInteger(Number(v))||Number(v)<0||Number(v)>1000000000)throw Error(label+'は0〜10億円の整数で入力してください');return Number(v)}
const MHLW='https://www.mhlw.go.jp/content/001692566.pdf',NTA='https://www.nta.go.jp/publication/pamph/gensen/zeigakuhyo2026/01.htm';
function defaults(month){return {payDate:month+'-20',taxYear:Number(month.slice(0,4)),taxColumn:'kou',dependents:0,secondaryDependents:0,residency:'resident',taxConditions:false,socialConfirmed:false,insured:'unknown',eiYear:2026,business:'general',eiRate:0.005,eiRounding:'withhold',eiStart:'2026-04-01',eiEnd:'2027-03-31',eiSource:MHLW,eiConfirmed:false}}
function items(){return {earnings:[{id:'base',name:'基本給',kind:'salary',source:'attendance',amount:0,recurring:true,eiBase:true},{id:'special',name:'特別給与',kind:'salary',source:'manual',amount:0,recurring:true,eiBase:true},{id:'saturday',name:'土曜出勤手当',kind:'salary',source:'specialAttendance',amount:0,recurring:false,eiBase:true}],deductions:[{id:'tax',name:'所得税',kind:'statutory',calc:'income',amount:0,recurring:true,reason:''},{id:'ei',name:'雇用保険料',kind:'statutory',calc:'employment',amount:0,recurring:true,reason:''}]}}
function create(month,profile,legacy,employeeName='',specialProfile){let x=profile?clone(profile):{...items(),settings:defaults(month)};x.settings={...defaults(month),...x.settings,payDate:month+'-20',taxYear:+month.slice(0,4)};delete x.settings.taxRefund;x.earnings=x.earnings.map(i=>({...i,amount:i.recurring?i.amount:0}));x.deductions=x.deductions.map(i=>({...i,amount:i.recurring&&i.calc==='manual'?i.amount:0,legalConfirmed:false}));if(!profile&&legacy){if(legacy.allowance)x.earnings.push({id:'legacy-pay',name:'旧手当合計',kind:'salary',source:'manual',amount:money(legacy.allowance),recurring:false,eiBase:true});if(legacy.deductions)x.deductions.push({id:'legacy-deduct',name:'旧控除合計（内訳要確認）',kind:'voluntary',calc:'manual',amount:money(legacy.deductions),recurring:false,legalConfirmed:false,reason:''})}return {...x,special:{...(specialProfile||x.special||specialDefaults(employeeName)),countMode:'auto',count:null,countReason:'',countConfirmed:false,legalConfirmed:false},month,snapshot:null,revisions:[]}}
function roundEI(raw,method){if(method==='withhold')return Math.ceil(raw-0.5-1e-8);if(method==='floor')return Math.floor(raw+1e-8);if(method==='round')return Math.round(raw+1e-8);if(method==='ceil')return Math.ceil(raw-1e-8);throw Error('雇用保険の端数処理を確認してください')}
function temporary(gross){return Math.ceil(money(gross)*145/10000/10-1e-8)*10}
function employment(base,s){if(s.insured==='no')return {amount:0,note:'被保険者でない設定'};if(s.insured!=='yes')return {amount:null,note:'雇用保険の加入状況が未確認'};if(!s.eiConfirmed)return {amount:null,note:'雇用保険の年度・事業区分・労働者負担率の確認が必要'};if(!/^\d{4}-\d{2}-\d{2}$/.test(s.payDate||'')||s.payDate<s.eiStart||s.payDate>s.eiEnd)return {amount:null,note:'支払日が雇用保険料率の適用期間外'};if(!Number.isInteger(+s.eiYear)||!['general','agriculture','construction','custom'].includes(s.business)||!Number.isFinite(+s.eiRate)||+s.eiRate<0||+s.eiRate>.1)return {amount:null,note:'雇用保険設定が不正'};if(Math.abs(+s.eiRate-.0145)<1e-10)return {amount:null,note:'暫定1.45%を正式控除には使えません'};if(+s.eiYear===2026&&s.business!=='custom'&&Math.abs(+s.eiRate-(s.business==='general'?.005:.006))>1e-10)return {amount:null,note:'2026年度の事業区分と労働者負担率が不一致'};if(!/^https:\/\//.test(s.eiSource||''))return {amount:null,note:'料率の出典URLが未登録'};return {amount:Math.max(0,roundEI(base*Number(s.eiRate),s.eiRounding)),note:`${s.eiYear}年度 / ${s.business} / 労働者負担${(+s.eiRate*100).toFixed(3)}% / ${s.eiRounding}`,source:s.eiSource}}
function deductionSettings12(settings, profile) {
  const result = {...settings};
  const saved = profile ?? {};
  // Older drafts stored 'unknown' as their initial value. Explicit employee choices win.
  if (profile) {
    if (!result.taxColumn || result.taxColumn === 'unknown') result.taxColumn = 'kou';
    if (!result.residency || result.residency === 'unknown') result.residency = 'resident';
    const year = result.payDate?.slice(0,4);
    if (Object.hasOwn(saved.taxYears ?? {},year)) result.taxYear = saved.taxYears[year];
  }
  for (const key of ['taxColumn','dependents','secondaryDependents','residency',
    'insured','eiYear','business','eiRate','eiRounding','eiStart','eiEnd','eiSource','eiConfirmed',
    'eiMethod11','eiCustomRate11','eiCustomRounding11']) {
    if (Object.hasOwn(saved,key)) result[key] = saved[key];
  }
  result.dependents ??= 0;
  result.eiMethod11 ??= (result.eiConfirmed || result.insured === 'no' ? '' : 'custom');
  result.eiCustomRate11 ??= 1.45;
  result.eiCustomRounding11 ||= 'ceil10';
  return result;
}
const EI_OFFICIAL_START='2027-01-01';
const EI_FY2026_SOURCE='https://jsite.mhlw.go.jp/yamagata-roudoukyoku/koyouhoken-20260316.html';
function isOfficialEI(payDate){return typeof payDate==='string' && /^\d{4}-\d{2}-\d{2}$/.test(payDate) && payDate>=EI_OFFICIAL_START}
function officialEISettings(settings,month) {
  if(!isOfficialEI(settings.payDate))return settings;
  const end=/^\d{4}-(0[1-9]|1[0-2])$/.test(month||'')?month+'-15':'';
  const known=end>='2026-04-01'&&end<='2027-03-31';
  return {...settings, eiMethod11:'official', eiClosingDate:end,
    eiYear:known?2026:null, business:'general', eiRate:known?.005:null,
    eiRounding:'withhold', eiStart:known?'2026-04-01':null, eiEnd:known?'2027-03-31':null,
    eiSource:known?EI_FY2026_SOURCE:null, eiConfirmed:known};
}
function officialEmployment(base,s) {
  if(s.insured==='no')return {amount:0,note:'雇用保険に未加入のため控除なし',method:'official'};
  if(s.insured!=='yes')return {amount:null,note:'雇用保険の加入状況を確認してください',method:'official'};
  if(s.eiRate===null||!s.eiConfirmed)return {amount:null,note:'賃金締切日に適用される年度の公式雇用保険料率が未登録です',method:'official'};
  const statutoryAmount=Math.max(0,roundEI(base*s.eiRate,'withhold'));
  const amount=Math.floor(statutoryAmount/10)*10;
  const employerCoveredAmount=statutoryAmount-amount;
  return {amount,statutoryAmount,employerCoveredAmount,method:'official',source:s.eiSource,
    note:`${s.eiYear}年度・一般の事業（酪農） / 料率 ${s.eiRate*100}% / 締切日 ${s.eiClosingDate} / 法定本人分 ${statutoryAmount}円・給与控除 ${amount}円・差額事業主負担 ${employerCoveredAmount}円`};
}
function employment11(gross,base,s){
  if(s.eiMethod11!=='custom') {
    if(s.insured!=='yes')return {amount:0,note:'雇用保険の加入設定なし'};
    const calculated=employment(base,{...s,eiConfirmed:true});
    return {...calculated,amount:calculated.amount??0};
  }
  const rate=s.eiCustomRate11??0;
  if(!Number.isFinite(rate)||rate<0||rate>100)throw Error('独自料率は0〜100%で入力してください');
  const rounding=s.eiCustomRounding11||'ceil10';
  const raw=gross*rate/100;
  return {amount:rounding==='ceil10'?Math.ceil(raw/10-1e-8)*10:roundEI(raw,rounding),
    method:'custom',note:'カスタム（Excel方式） / 支給総額 × '+rate+'% / '+({ceil10:'10円単位切り上げ',floor:'1円未満切り捨て',round:'1円未満四捨五入',ceil:'1円未満切り上げ'}[rounding])};
}
function validateTable(t){if(!t||!Number.isInteger(t.year)||t.year<2000||t.year>2200||!Array.isArray(t.rows)||!t.rows.length||t.rows.length>2000||typeof t.title!=='string'||!/^https:\/\/(?:www\.)?nta.go.jp\//.test(t.source||''))throw Error('年度・表名・国税庁の出典URL・rowsが必要です');money(t.additionalDependentDeduction,'扶養7人超の控除額');money(t.otsuDependentDeduction,'従たる給与の扶養控除額');let end=0;for(let r of t.rows){money(r.lower,'区間下限');money(r.upper,'区間上限');if(r.lower!==end||r.upper<=r.lower)throw Error('税額表の区間に重複・欠落・逆転があります');if(!Array.isArray(r.kou)||r.kou.length!==8)throw Error('甲欄0〜7人の8税額が必要です');r.kou.forEach(v=>money(v,'甲欄税額'));if(r.otsuRate!==undefined){if(!Number.isFinite(r.otsuRate)||r.otsuRate<0||r.otsuRate>1)throw Error('乙欄の率が不正')}else money(r.otsu,'乙欄税額');end=r.upper}if(t.high!==undefined){
  for(const key of ['kou','otsu']){
    const buckets=t.high?.[key];
    if(!Array.isArray(buckets)||!buckets.length||buckets.length>100||buckets[0].lower!==end)throw Error('高額給与の税額区分が不正です');
    let prev=-1;
    for(const b of buckets){
      money(b.lower,'高額給与の適用下限');
      if(b.lower<=prev||!Number.isInteger(b.ratePer100000)||b.ratePer100000<0||b.ratePer100000>100000)throw Error('高額給与の税額・料率の設定が不正です');
      if(key==='kou'){
        if(!Array.isArray(b.kou)||b.kou.length!==8)throw Error('高額給与の甲欄0〜7人の8税額が必要です');
        b.kou.forEach(v=>money(v,'高額給与の甲欄税額'));
      }else money(b.amount,'高額給与の乙欄税額');
      prev=b.lower;
    }
  }
}return t}
function income(base,s,table,bonus){let why;if(!table||table.year!==+s.taxYear)why='選択年度の税額表が未登録';else if(+s.payDate?.slice(0,4)!==+s.taxYear)why='支払年と税額表の年度が不一致';else if(s.residency!=='resident')why='月額表の対象となる居住者区分が未確認';else if(!s.taxConditions||!s.socialConfirmed)why='甲乙・扶養人数・社会保険料等の確認が必要';else if(!['kou','otsu'].includes(s.taxColumn))why='甲欄・乙欄を選択してください';else if(!Number.isInteger(s.dependents)||s.dependents<0||s.dependents>30)why='扶養親族等の人数が未確認';else if(bonus>0)why='賞与は別の税額計算が必要です。月額表では自動控除しません';if(why)return {amount:null,note:why,source:table?.source,year:s.taxYear};const r=table.rows.find(r=>base>=r.lower&&base<r.upper);
const high=r?null:table.high?.[s.taxColumn]?.findLast(b=>base>=b.lower);
if(!r&&!high)return {amount:null,note:'登録済み税額表の金額範囲外。公式表で確認し手動入力してください',source:table.source,year:s.taxYear};
const extra=high?Math.floor((base-high.lower)*high.ratePer100000/100000):0;
let amount;
if(s.taxColumn==='kou'){
  const raw=(high||r).kou[Math.min(7,s.dependents)]+extra;
  amount=Math.max(0,raw-Math.max(0,s.dependents-7)*table.additionalDependentDeduction);
}else{
  if(!Number.isInteger(s.secondaryDependents)||s.secondaryDependents<0||s.secondaryDependents>30)return {amount:null,note:'従たる給与の控除対象人数を確認してください'};
  const raw=high?high.amount+extra:r.otsuRate===undefined?r.otsu:Math.floor(base*r.otsuRate+1e-8);
  amount=Math.max(0,raw-s.secondaryDependents*table.otsuDependentDeduction);
}
return {amount,note:`${table.title} / ${s.taxColumn==='kou'?'甲':'乙'}欄 / 扶養等${s.taxColumn==='kou'?s.dependents:s.secondaryDependents}人 / ${r?r.lower+'円以上'+r.upper+'円未満':high.lower+'円以上の高額給与計算'}`,year:table.year,source:table.source,row:clone(r||high),tableHash:table.sha256||null}}
function calculate(period,summary,options,table,attendanceRows=[],plan=null){const simple=period.settings.simplePayroll11===true,s=officialEISettings(simple?deductionSettings12(period.settings):period.settings,period.month),taxRefund=money(s.taxRefund??0,'還付金'),errors=[],warnings=[],names=new Set();if(!period.earnings?.length)warnings.push('支給項目がありません');if(!Array.isArray(period.earnings)||!Array.isArray(period.deductions)||period.earnings.length>100||period.deductions.length>100)throw Error('支給・控除は各100項目までです');for(const a of [...period.earnings,...period.deductions]){if(typeof a.id!=='string'||names.has(a.id)||typeof a.name!=='string'||!a.name.trim()||a.name.length>80)throw Error('項目IDの重複または名称が不正です');names.add(a.id)}
if(!/^\d{4}-\d{2}-\d{2}$/.test(s.payDate||'')||new Date(s.payDate+'T00:00:00Z').toISOString().slice(0,10)!==s.payDate)throw Error('実在する給与支払日を入力してください');if(period.earnings.filter(i=>i.source==='specialAttendance').length>1)throw Error('勤怠連動の特別出勤手当は1項目だけにしてください');if(period.earnings.filter(i=>i.source==='attendance').length>1)throw Error('勤怠連動の基本給は1項目だけにしてください');if(!['hourly','daily','fixed'].includes(options.mode))throw Error('給与方式を確認してください');const specialSettings=plan?plan.specialSettings:{...(period.special||specialDefaults()),...(options.mode==='daily'?{hours:8}:{})},special=plan?plan.special:specialAttendance(attendanceRows,period.month,specialSettings),dayPay=plan?plan.dayPay:options.mode==='daily'?dailyBasis(summary.days,special):null,basis=options.mode==='fixed'?money(plan?.base??options.monthlyBase,'月額基本給'):plan?money(plan.base):dayPay?dayPay.base:money(summary.wage);if(!simple&&dayPay&&summary.pending)errors.push('勤怠に要確認の日があるため、日給月給の固定保存は保留です');if(dayPay&&!period.earnings.some(i=>i.source==='attendance'))errors.push('基本給が勤怠連動していません。基本給の計算を「確認済み勤怠から基本給」に切り替えてください');if(dayPay&&special.count>0&&!period.earnings.some(i=>i.source==='specialAttendance'))errors.push('土曜出勤手当が勤怠連動していません。支給項目を勤怠連動に設定してください');if(period.earnings.some(i=>i.source==='specialAttendance'))errors.push(...special.issues.filter(issue=>!simple||!issue.startsWith('勤務区分・契約上')));let earnings=period.earnings.map(i=>{if(!['salary','bonus','nontaxable'].includes(i.kind)||!['attendance','manual','specialAttendance'].includes(i.source))throw Error('支給種別が不正です');return {...i,name:i.source==='specialAttendance'?'土曜出勤手当':i.name,amount:i.source==='attendance'?basis:i.source==='specialAttendance'?special.amount:money(i.amount,i.name)}}),gross=earnings.reduce((a,i)=>a+i.amount,0),eiBase=earnings.filter(i=>i.eiBase!==false).reduce((a,i)=>a+i.amount,0),taxable=earnings.filter(i=>i.kind!=='nontaxable').reduce((a,i)=>a+i.amount,0),bonus=earnings.filter(i=>i.kind==='bonus').reduce((a,i)=>a+i.amount,0),ei=isOfficialEI(s.payDate)?officialEmployment(eiBase,s):simple?employment11(gross,eiBase,s):employment(eiBase,s);if(summary.pending)warnings.push(`勤怠の要確認${summary.pending}日を除外した計算`);
let seenEI=false,seenTax=false,social=0,deductions=period.deductions.map(i=>{if(!['statutory','voluntary'].includes(i.kind)||!['manual','employment','income'].includes(i.calc))throw Error('控除種別が不正です');if(i.calc==='employment'||isOfficialEI(s.payDate)&&(i.overrideFor==='employment'||i.id==='ei')){if(seenEI)throw Error('雇用保険の自動項目が重複');seenEI=true;return {...i,calc:'employment',amount:simple&&i.enabled===false?0:ei.amount,method:ei.method,note:ei.note,source:ei.source}}if(i.calc==='income'){if(seenTax)throw Error('所得税の自動項目が重複');seenTax=true;return {...i,amount:null}}let amount=simple&&i.enabled===false?0:money(simple?(i.amount??0):i.amount,i.name);if(!simple&&i.kind==='voluntary'&&amount>0&&(!i.legalConfirmed||!i.reason?.trim())){errors.push(i.name+'：任意控除の根拠・適法性確認が必要');return {...i,amount:null,note:'任意控除未確認'}}if(!simple&&i.overrideFor&&!i.reason?.trim()){errors.push(i.name+'：手動修正理由が必要');return {...i,amount:null}}if(i.socialInsurance&&i.kind==='statutory'&&i.overrideFor!=='employment')social+=amount;return {...i,amount}});
const employmentRows=deductions.filter(i=>i.calc==='employment'||i.overrideFor==='employment');
const employmentPending=employmentRows.some(i=>i.amount===null);
const actualEI=employmentRows[0]?.method==='custom'?0:employmentRows[0]?.amount??0;
if(employmentRows.length>1)errors.push('雇用保険料が重複しています');
social+=actualEI;let taxBase=Math.max(0,taxable-social),tax=simple&&!['kou','otsu'].includes(s.taxColumn)?{amount:null,note:'甲欄・乙欄を選択するか、所得税を手入力してください'}:employmentPending?{amount:null,note:'社会保険料等に含む雇用保険料が未確認'}:income(taxBase,simple?{...s,taxConditions:true,socialConfirmed:true,dependents:s.dependents??0,secondaryDependents:s.secondaryDependents??0}:s,table,bonus);deductions=deductions.map(i=>i.calc==='income'?{...i,amount:simple&&i.enabled===false?0:tax.amount,note:tax.note,source:tax.source}:i);for(let i of deductions)if(i.amount===null)errors.push(i.name+'：'+(i.note||'要確認'));if(!seenEI&&!period.deductions.some(i=>i.overrideFor==='employment'))warnings.push('雇用保険の控除項目なし');if(!seenTax&&!period.deductions.some(i=>i.overrideFor==='income'))warnings.push('所得税の控除項目なし');let knownDeduction=deductions.reduce((a,i)=>a+(i.amount??0),0),ready=errors.length===0;if(!simple&&knownDeduction>gross)errors.push('控除総額が支給総額を超えています');return {employeeConditions:plan?clone(plan.conditions):null,attendanceFingerprint:attendanceKey(attendanceRows),dayPay,specialSettings:clone(specialSettings),special,earnings,deductions,gross,knownDeduction,deductionTotal:deductions.some(i=>i.amount===null)||(!simple&&knownDeduction>gross)||employmentRows.length>1?null:knownDeduction,net:errors.length?null:gross-knownDeduction+taxRefund,taxRefund,ei,eiBase,tax,taxBase,social,temporaryEI:temporary(gross),errors,warnings,ready:ready&&errors.length===0,summary:clone(summary),options:clone(options),settings:clone(s),tableMeta:table?{year:table.year,title:table.title,source:table.source,sha256:table.sha256||null}:null}}
function template(period){const settings=clone(period.settings);delete settings.taxRefund;return {special:{...clone(period.special||specialDefaults()),countMode:'auto',count:null,countReason:'',countConfirmed:false,legalConfirmed:false},earnings:period.earnings.map(i=>({...clone(i),amount:i.recurring?i.amount:0})),deductions:period.deductions.map(i=>({...clone(i),amount:i.recurring&&i.calc==='manual'?i.amount:0,legalConfirmed:false})),settings}}
function freeze(period,result,at){if(!result.ready)throw Error('要確認の控除を解消するまで計算結果を固定できません');if(period.snapshot)throw Error('保存済み結果は固定されています。新しい計算版を作成してください');period.snapshot={...clone(result),at,revision:(period.revisions?.length||0)+1};return period.snapshot}
function revise(period){if(period.snapshot){period.revisions||=[];period.revisions.push(clone(period.snapshot));period.snapshot=null}return period}
function validateStore(store,employees){if(store===undefined)return;const object=v=>v&&typeof v==='object'&&!Array.isArray(v);if(!object(store)||!object(store.profiles)||!object(store.periods)||!object(store.taxTables))throw Error('給与バックアップの構成が不正です');const ids=new Set(employees.map(e=>e.id));function rows(p){if(!object(p)||!object(p.settings)||!Array.isArray(p.earnings)||!Array.isArray(p.deductions)||p.earnings.length>100||p.deductions.length>100)throw Error('給与項目・設定が不正です');if(p.special!==undefined)validateSpecial(p.special);let used=new Set();for(let [side,list] of [['earnings',p.earnings],['deductions',p.deductions]])for(let i of list){if(!object(i)||typeof i.id!=='string'||used.has(i.id)||typeof i.name!=='string'||!i.name.trim()||i.name.length>80)throw Error('給与項目の名称・IDが不正です');used.add(i.id);money(i.amount);if(side==='earnings'&&(!['salary','bonus','nontaxable'].includes(i.kind)||!['manual','attendance','specialAttendance'].includes(i.source))||side==='deductions'&&(!['statutory','voluntary'].includes(i.kind)||!['manual','employment','income'].includes(i.calc)))throw Error('給与項目の種別が不正です')}}function snapshot(r){if(r?.dayPay?.version==='daily-split-v2'){const d=r.dayPay;if(!Array.isArray(d.segments)||!d.segments.length||d.segments.length>32||d.segments.some(x=>!Number.isFinite(x.regularDays)||!Number.isFinite(x.saturdayDays)||x.regularDays<0||x.saturdayDays<0||!Number.isInteger(x.regularDays*2)||!Number.isInteger(x.saturdayDays*2)||!Number.isFinite(x.rate)||x.rate<0||!Number.isFinite(x.multiplier)||x.multiplier<=0||!Number.isFinite(x.specialHours)||x.specialHours<=0||x.specialHours>24)||d.totalDays!==r.summary.days||d.regularDays+d.saturdayDays!==d.totalDays||d.base!==Math.round(d.segments.reduce((a,x)=>a+x.regularDays*x.rate*8,0))||d.allowance!==Math.round(d.segments.reduce((a,x)=>a+x.saturdayDays*x.rate*x.specialHours*x.multiplier,0)))throw Error('適用日別の日給計算が不一致です')}else if(r?.dayPay){const expected=dailyBasis(r.summary?.days,r.special||{});if(r.options?.mode!=='daily'||Object.entries(expected).some(([k,v])=>r.dayPay[k]!==v))throw Error('保存済みの日給月給の内訳が不一致です')}if(r?.attendanceFingerprint!==undefined&&typeof r.attendanceFingerprint!=='string')throw Error('給与保存時の勤怠識別情報が不正です');if(r?.specialSettings!==undefined)validateSpecial(r.specialSettings);if(!object(r)||!r.ready||!Array.isArray(r.earnings)||!Array.isArray(r.deductions)||!object(r.settings)||!object(r.summary)||!object(r.options)||!Array.isArray(r.errors)||r.errors.length||!Array.isArray(r.warnings)||typeof r.at!=='string'||!Number.isFinite(Date.parse(r.at)))throw Error('保存済み給与の形式が不正です');let gross=r.earnings.reduce((a,i)=>a+money(i.amount),0),deduct=r.deductions.reduce((a,i)=>a+money(i.amount),0);if(gross!==r.gross||deduct!==r.deductionTotal||r.net!==gross-deduct+money(r.taxRefund??0,'還付金')||(!r.settings.simplePayroll11&&r.net<0))throw Error('保存済み給与の合計が不一致です')}
if(store.specialProfiles!==undefined){if(!object(store.specialProfiles))throw Error('従業員別の特別出勤設定が不正です');for(let [id,s] of Object.entries(store.specialProfiles)){if(!ids.has(id))throw Error('特別出勤設定の従業員が存在しません');validateSpecial(s)}}for(let [id,p] of Object.entries(store.profiles)){if(!ids.has(id))throw Error('給与テンプレートの従業員が存在しません');if(p!==null)rows(p)}for(let [key,p] of Object.entries(store.periods)){let split=key.lastIndexOf(':'),month=key.slice(split+1);if(!ids.has(key.slice(0,split))||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||p?.month!==month)throw Error('給与期間と従業員の対応が不正です');rows(p);if(!Array.isArray(p.revisions))throw Error('給与履歴が不正です');if(p.snapshot!==null)snapshot(p.snapshot);p.revisions.forEach(snapshot)}for(let [year,t] of Object.entries(store.taxTables)){validateTable(t);if(String(t.year)!==year)throw Error('税額表の年度が不一致です')}return store}
// Compare the saved, date-keyed attendance, independently of the selected screen.
function attendanceRevisions(state) {
  const periods = state.payrollV07?.periods ?? {};
  const active = new Set(state.employees.filter(person=>!person.archivedAt132).map(person=>person.id));
  const changes = [];
  for (const [key,period] of Object.entries(periods)) {
    if (!period.snapshot || period.legacyFixed132) continue;
    const month = key.slice(-7);
    const id = key.slice(0,-8);
    if (!active.has(id)) continue;
    const {snapshot} = period;
    const rows = root.PeriodCore.rows(state,id,month);
    let changed;
    if (snapshot.attendanceFingerprint) {
      changed = attendanceKey(rows)!==snapshot.attendanceFingerprint;
    } else {
      const summary = root.TimeCore.summary(rows,snapshot.options?.mode,snapshot.options?.rate);
      changed = ['days','minutes','payroll'].some(field=>
        Number.isFinite(snapshot.summary?.[field]) && summary[field]!==snapshot.summary[field]);
    }
    if (!changed) continue;
    const next = {...period,revisions:[...(period.revisions ?? [])],attendanceRevisionPending:true};
    revise(next);
    changes.push({key,previous:period,next});
  }
  return changes;
}
function attendanceKey(rows){return JSON.stringify(rows.map(r=>({date:r.date,times:r.times,am:!!r.am,pm:!!r.pm,reviewed:!!r.reviewed})).sort((a,b)=>String(a.date).localeCompare(String(b.date))))}
function dailyBasis(totalDays,special){if(typeof totalDays!=='number'||!Number.isFinite(totalDays)||totalDays<0||totalDays>31||!Number.isInteger(totalDays*2))throw Error('総出勤日数は0〜31日の0.5日単位で確認してください');const saturdayDays=special.count;if(typeof saturdayDays!=='number'||!Number.isFinite(saturdayDays)||saturdayDays<0||saturdayDays>totalDays||!Number.isInteger(saturdayDays*2))throw Error('土曜出勤扱い日数が総出勤日数を超えています。回数と勤怠を確認してください');const rate=money(special.rate,'時給換算単価'),regularDays=totalDays-saturdayDays,hoursPerDay=8;return {version:'daily-split-v1',totalDays,regularDays,saturdayDays,rate,hoursPerDay,multiplier:special.multiplier,base:Math.round(regularDays*rate*hoursPerDay),allowance:Math.round(saturdayDays*rate*hoursPerDay*special.multiplier)}}
function specialDefaults(name=''){name=String(name).normalize('NFKC').replace(/\s/g,'');return {enabled:name==='サン'||name==='フオン',weekday:name==='サン'?4:name==='フオン'?0:null,rate:1200,hours:8,multiplier:1.25,countMode:'auto',count:null,countReason:'',countConfirmed:false,legalKind:'contract',legalBasis:'',legalConfirmed:false}}
function validateSpecial(s){if(!s||typeof s!=='object'||Array.isArray(s)||typeof s.enabled!=='boolean'||!(s.weekday===null||Number.isInteger(s.weekday)&&s.weekday>=0&&s.weekday<=6))throw Error('特別出勤の曜日・有効設定を確認してください');money(s.rate,'時給換算単価');for(let [k,max] of [['hours',24],['multiplier',10]])if(typeof s[k]!=='number'||!Number.isFinite(s[k])||s[k]<=0||s[k]>max)throw Error('特別出勤の時間・倍率を確認してください');if(!['auto','manual'].includes(s.countMode)||!['contract','statutoryHoliday','overtime','scheduledHoliday','other'].includes(s.legalKind)||typeof s.countReason!=='string'||typeof s.legalBasis!=='string'||s.countReason.length>1000||s.legalBasis.length>1000||typeof s.countConfirmed!=='boolean'||typeof s.legalConfirmed!=='boolean'||!(s.count===null||typeof s.count==='number'&&Number.isFinite(s.count)&&s.count>=0&&s.count<=31&&Number.isInteger(s.count*2)))throw Error('特別出勤の回数・根拠・確認設定が不正です');return s}
function specialAttendance(rows,month,settings,today){const s=validateSpecial(settings||specialDefaults());if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))throw Error('特別出勤の給与対象月が不正です');const [y,m]=month.split('-').map(Number),start=new Date(Date.UTC(y,m-2,16)).toISOString().slice(0,10),end=month+'-15';if(!today){let n=new Date();today=n.getFullYear()+'-'+String(n.getMonth()+1).padStart(2,'0')+'-'+String(n.getDate()).padStart(2,'0')}
let details={enabled:s.enabled,weekday:s.weekday,start,end,rate:s.rate,hoursPerCount:s.hours,multiplier:s.multiplier,count:0,autoCount:0,hours:0,perCount:Math.round(s.rate*s.hours*s.multiplier),amount:0,knownAmount:0,pending:0,records:[],issues:[],manual:s.countMode==='manual',rounding:'期間の計算結果を1円に四捨五入'};if(!s.enabled)return details;if(s.weekday===null){details.issues.push('対象曜日を選択してください');return details}let relevant=rows.filter(r=>typeof r.date==='string'&&r.date>=start&&r.date<=end),duplicates=new Set(relevant.filter((r,i)=>relevant.findIndex(v=>v.date===r.date)!==i).map(r=>r.date)),seen=new Set();for(let r of relevant){if(seen.has(r.date))continue;seen.add(r.date);let date=new Date(r.date+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(+date)||date.toISOString().slice(0,10)!==r.date){details.pending++;details.records.push({date:r.date,count:0,status:'日付不正'});continue}if(date.getUTCDay()!==s.weekday)continue;const times=Array.isArray(r.times)?r.times:[],meaningful=r.reviewed||r.am||r.pm||times.some(Boolean)||r.original?.length||r.importMethod||r.sourceIds?.length;if(!meaningful)continue;let status,units=0;const valid=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t||''),am=valid(times[0])&&valid(times[1]),pm=valid(times[2])&&valid(times[3]);if(duplicates.has(r.date))status='重複日付';else if(r.date>today)status='将来の記録';else if(!r.reviewed)status='未確認';else if(times.length!==4||times.some(t=>t&&!valid(t))||(!!times[0]!==!!times[1])||(!!times[2]!==!!times[3])||(am&&times[1]<=times[0])||(pm&&times[3]<=times[2])||(am&&pm&&times[2]<times[1])||(r.am&&!am)||(r.pm&&!pm))status='打刻不明・矛盾';else{units=(Number(am)+Number(pm))*.5;status=units?'確認済み':'休み確認済み'}if(!['確認済み','休み確認済み'].includes(status))details.pending++;details.autoCount+=units;details.records.push({date:r.date,count:units,status,times:[...times]})}
details.count=details.autoCount;if(s.countMode==='manual'){if(s.count===null||!s.countConfirmed||!s.countReason.trim())details.issues.push('手動回数・変更理由・確認チェックが必要です');else details.count=s.count}details.hours=s.hours*details.count;details.amount=details.knownAmount=Math.round(s.rate*details.hours*s.multiplier);if(details.pending)details.issues.push('対象曜日の要確認'+details.pending+'日があります。未確認・不明な打刻は回数に含めていません');if(details.amount>0&&(!s.legalConfirmed||!s.legalBasis.trim()))details.issues.push('勤務区分・契約上の手当と法令上必要な割増賃金との整合性を確認し、根拠を入力してください');return details}

root.PayrollCore={isOfficialEI,officialEISettings,deductionSettings12,attendanceRevisions,attendanceKey,dailyBasis,specialDefaults,validateSpecial,specialAttendance,money,defaults,items,create,temporary,roundEI,employment,income,validateTable,calculate,template,freeze,revise,validateStore,MHLW,NTA};if(typeof module!=='undefined')module.exports=root.PayrollCore;
})(typeof window!=='undefined'?window:globalThis);
