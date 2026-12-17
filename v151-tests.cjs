'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('./core');
require('./attendance-core');
require('./period-core');
const Payroll = require('./payroll-core');
const Employee = require('./employee-core');
const Extras = require('./payroll-extras');
const table = require('./tax-2026');

const month = '2026-12';
const id = 'example';
const [tax,ei] = Payroll.items().deductions;
const review = (store,period) => Extras.employeeDeductions(store,id,'fixed',period);

test('settings show the same defaults as the first calculation, without creating a profile', () => {
  const store = {extraProfiles09:{[id]:{housingEnabled144:true},different:{deductionItems11:{tax:{...tax,enabled:false}}}}};
  const before = structuredClone(store);
  for (const mode of ['fixed','daily','hourly']) {
    assert.deepEqual(Extras.employeeDeductions(store,id,mode).statutory,Payroll.create(month).deductions.map(
      ({legalConfirmed,...row}) => row));
  }
  assert.deepEqual(store,before);
});

test('a fixed monthly draft with missing deductions is completed once and uses the selected method', () => {
  const template = {...Payroll.items(),deductions:[],settings:{insured:'yes',eiMethod11:''}};
  const store = {profiles:{[id]:template}};
  const period = Payroll.create(month,template);
  const condition = {mode:'fixed',effectiveFrom:'2026-11-16',monthlyBase:213000,rate:0,specialSalary:0,
    special:{...Payroll.specialDefaults(),rate:0,enabled:false}};
  const plan = Employee.plan([],month,[condition],condition);
  assert.deepEqual(review(store,period).statutory,[tax,ei]);
  assert.deepEqual(period.deductions,[]);
  for (let i=0;i<3;i++) Extras.completeFixedDeductions(period,store,id);
  assert.deepEqual(period.deductions,[tax,ei]);
  const run = () => Extras.calculate(period,Extras.defaults(period,{},'fixed',true),plan,[],table,0,true);
  const result = run();
  assert.equal(result.ready,true);
  assert.equal(result.ei.amount,1065);
  assert.equal(result.taxBase,211935);
  assert.equal(result.tax.amount,4770);
  assert.equal(result.net,213000-1065-4770);
  period.settings = Payroll.defaults(month);
  const excel = run();
  assert.equal(excel.ei.method,'custom');
  assert.equal(excel.ei.amount,3090);
  assert.equal(excel.taxBase,213000);
  assert.equal(excel.tax.amount,4840);
  assert.equal(excel.net,213000-3090-4840);
  Object.assign(period.settings,{eiMethod11:'custom',eiCustomRate11:0.7,eiCustomRounding11:'ceil10'});
  assert.equal(run().ei.amount,1500);
  assert.deepEqual(template.deductions,[]);
});

test('employee overrides, explicit removals and old manual items are kept', () => {
  const manual = {...tax,calc:'manual',overrideFor:'income',amount:875};
  const off = {...ei,enabled:false};
  const other = {id:'other',calc:'manual',name:'追加控除',amount:500};
  const saved = {tax:manual,ei:off,other,deleted:null};
  const store = {extraProfiles09:{[id]:{deductionItems11:saved}}};
  assert.deepEqual(review(store),{statutory:[manual,off],other:[other]});
  const period = {deductions:[{...manual,id:'old',amount:900}]};
  Extras.completeFixedDeductions(period,store,id);
  assert.deepEqual(period.deductions,[{...manual,id:'old',amount:900},off]);
  period.deductions[1].enabled = true;
  assert.equal(saved.ei.enabled,false);
  saved.ei = null;
  assert.deepEqual(review(store).statutory,[manual]);
  const old = {deductions:[{id:'old',name:'雇用保険',calc:'manual',amount:700}]};
  Extras.completeFixedDeductions(old,{},id);
  assert.deepEqual(old.deductions.map(row=>row.id),['old','tax']);
});

test('review and completion leave finalized pay and its revisions unchanged', () => {
  const period = {deductions:[],snapshot:{net:1},revisions:[{net:2}]};
  const before = structuredClone(period);
  review({},period);
  Extras.completeFixedDeductions(period,{},id);
  assert.deepEqual(period,before);
});
