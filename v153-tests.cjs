'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('./core');require('./attendance-core');require('./period-core');
const Payroll=require('./payroll-core'),Employee=require('./employee-core'),Extras=require('./payroll-extras');
const t26=require('./tax-2026'),t27=require('./tax-2027');
const salary=251256;
const fixed=(mode,month='2027-01',additional={},table=t27)=>{
 const period=Payroll.create(month);
 Object.assign(period.settings,{insured:'yes',eiMethod11:'custom',eiCustomRate11:1.45,eiRounding:'ceil',...additional});
 const condition={mode:'fixed',effectiveFrom:'2026-11-16',monthlyBase:salary,rate:0,specialSalary:0,
  special:{...Payroll.specialDefaults(),rate:0,enabled:false}};
 const plan=Employee.plan([],month,[condition],condition);
 return {period,result:Extras.calculate(period,Extras.defaults(period,{},'fixed',true),plan,[],table,0,true)};
};
test('January official cutoff overrides inherited Excel, deducts rounding-correct 0.5% before 2027 tax',()=>{
 const {period,result:r}=fixed('fixed');
 assert.equal(r.ei.amount,1256);assert.equal(r.ei.method,'official');assert.equal(r.eiBase,salary);
 assert.equal(r.settings.eiClosingDate,'2027-01-15');assert.equal(r.taxBase,250000);assert.equal(r.tax.amount,5940);
 assert.equal(r.net,244060);assert.equal(r.ready,true);assert.equal(period.settings.eiMethod11,'custom');
});
test('December legacy Excel amount and frozen snapshot remain unchanged',()=>{
 const {period,result:r}=fixed('fixed','2026-12',{},t26);
 assert.equal(r.ei.amount,3650);assert.equal(r.ei.method,'custom');assert.equal(r.taxBase,salary);
 Payroll.freeze(period,r,'2026-12-18T00:00:00Z');
 const saved=JSON.stringify(period.snapshot);
 Payroll.officialEISettings(period.settings,'2027-01');
 assert.equal(JSON.stringify(period.snapshot),saved);
});
test('payment date selects official mode, payroll close date selects rate; April without official rate blocks',()=>{
 assert.equal(fixed('fixed','2026-12',{payDate:'2027-01-20',taxYear:2027}).result.ei.amount,1256);
 assert.equal(fixed('fixed','2027-03',{payDate:'2027-04-20',taxYear:2027}).result.ei.amount,1256);
 const {result:r}=fixed('fixed','2027-04');
 assert.equal(r.ei.amount,null);assert.equal(r.tax.amount,null);assert.equal(r.net,null);assert.equal(r.ready,false);
 assert.match(r.ei.note,/料率が未登録/);
});
test('only enrolled: no 0 and unknown pending despite template custom rate',()=>{
 assert.equal(fixed('fixed','2027-01',{insured:'no'}).result.ei.amount,0);
 const {result:r}=fixed('fixed','2027-01',{insured:'unknown'});assert.equal(r.ei.amount,null);assert.equal(r.net,null);assert.match(r.ei.note,/加入状況/);
});
test('financial-data provenance and contiguous table boundaries',()=>{
 assert.equal(Payroll.validateTable(t27).rows.length,229);
 assert.equal(t27.rows.at(-1).upper,740000);
 assert.equal(t27.high.kou.length,9);assert.equal(t27.high.otsu.length,2);
 const bad=structuredClone(t27);bad.high.kou[1].lower=740000;assert.throws(()=>Payroll.validateTable(bad));
});
const T=(w,column='kou',dependents=0,secondaryDependents=0,table=t27)=>Payroll.income(w,{payDate:'2027-01-20',taxYear:2027,
 taxColumn:column,dependents,secondaryDependents,residency:'resident',taxConditions:true,socialConfirmed:true},table,0).amount;
test('2027 official monthly examples at ordinary amounts and non-transferred 2026 table',()=>{
 assert.equal(T(250000),5940);assert.equal(T(250000,'kou',1),4320);assert.equal(T(250000,'otsu'),35200);
 assert.equal(T(110999),0);assert.equal(T(111000),140);assert.equal(T(100000,'otsu'),3063);
 assert.equal(T(250000,'otsu',0,1),33590);assert.equal(T(250000,'kou',0,0,t26),null);
});
test('above-table formulas, exact anchors, dependent adjustments and one-yen floor',()=>{
 assert.equal(T(740000),71000);assert.equal(T(740001),71000);assert.equal(T(740010),71002);
 assert.equal(T(790000),81210);assert.equal(T(1720000,'otsu'),659300);assert.equal(T(1720010,'otsu'),659304);
 assert.equal(T(3500000),1125240);assert.equal(T(3500010),1125244);
 assert.equal(T(3500010,'kou',8),1079980+4-1610);
});
test('employee Settings Review displays the selected current rate and the upcoming cutover separately',()=>{
 const app=require('node:fs').readFileSync(require('node:path').join(__dirname,'employee-ui.js'),'utf8');
 const source=app.split('    const periodSettings = ')[1].split("    group('標準控除',deductions);")[0];
 const worker=new Function('PayrollCore','PayrollExtras','conditions','period','template','month','profile','deductions','yen','store','person',
 '    const periodSettings = '+source+'return deductions;');
 const fake={deductionSettings10:{insured:'yes',eiMethod11:'custom',eiCustomRate11:1.45}};
 const review=month=>Object.fromEntries(worker(Payroll,Extras,[{mode:'fixed'}],null,{settings:Payroll.defaults('2026-12')},month,fake,[],String,{},
  {id:'fake'}));
 assert.equal(review('2026-12')['雇用保険'],'12月分：旧方式');
 assert.equal(review('2026-12')['雇用保険料率'],undefined);
 assert.match(review('2026-12')['2027年1月支給分〜'],/0\.5%/);
 assert.equal(review('2027-01')['雇用保険料率'],'0.5%（本人負担）');
 assert.equal(review('2027-01')['2027年1月支給分〜'],undefined);
 assert.equal(review('2027-04')['雇用保険料'],'公式料率の登録待ち');
});
