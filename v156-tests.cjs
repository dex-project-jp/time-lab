'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('./core');
require('./attendance-core');
const Period = require('./period-core');
const Payroll = require('./payroll-core');
const Employee = require('./employee-core');
const Extras = require('./payroll-extras');
const tax = require('./tax-2027');

function condition(effectiveFrom,mode,amount) {
  const rate = mode==='fixed' ? 0 : amount;
  return {effectiveFrom,mode,rate,monthlyBase:mode==='fixed'?amount:0,specialSalary:0,
    special:{...Payroll.specialDefaults(),rate,enabled:false}};
}
const before = condition('2026-12-16','daily',1200);
const after = condition('2026-12-20','daily',1250);
const rows = [16,17,18,19,20,21].map(day=>({date:'2026-12-'+day,day,
  times:['05:00','09:00','14:00','18:00'],reviewed:true,am:true,pm:true,original:[],sourceIds:[]}));
const plan = history => Employee.currentPlan(rows,'2027-01',history,before,'2027-01-16');

test('all days use the latest rate, even when older entries are unordered',()=>{
  const history = [after,before];
  const original = structuredClone(history);
  const result = plan(history);
  assert.equal(result.base,6*8*1250);
  assert.equal(result.dayPay.segments.length,1);
  assert.equal(result.dayPay.segments[0].start,'2026-12-16');
  assert.equal(result.dayPay.segments[0].end,'2027-01-15');
  assert.equal(result.conditions.length,1);
  assert.equal(Employee.current(history,before).rate,1250);
  assert.equal(plan([]).base,6*8*1200);
  assert.deepEqual(history,original);
});

test('editing a former scheduled rate replaces it and keeps older backup entries',()=>{
  const next = condition(after.effectiveFrom,'hourly',1400);
  const history = Employee.put([before,after],next);
  assert.deepEqual(history,[before,next]);
  assert.equal(plan(history).base,6*8*1400);
  assert.equal(plan(history).mode,'hourly');
  const fixed = condition('2027-02-01','fixed',245000);
  assert.equal(plan([...history,fixed]).base,245000);
  assert.equal(plan([...history,fixed]).mode,'fixed');
  Employee.validateStore({employeeConditions:{test:history}},[{id:'test'}]);
});

test('special attendance and leave use the same new employee rate for the entire period',()=>{
  const next = structuredClone(after);
  Object.assign(next.special,{enabled:true,weekday:4,hours:8,multiplier:1.25});
  const result = plan([before,next]);
  assert.equal(result.dayPay.saturdayDays,1);
  assert.equal(result.special.amount,1250*8*1.25);
  assert.equal(result.base,5*8*1250);
  const period=Payroll.create('2027-01');
  period.settings.insured='no';
  const extras=Extras.defaults(period,{},'daily');
  Object.assign(extras.leave,{enabled:true,days:1});
  const pay=Extras.calculate(period,extras,result,rows,tax,0,true);
  assert.equal(pay.ready,true);
  assert.equal(pay.earnings.find(item=>item.id==='leave').amount,1250*8);
});

test('preview is isolated and a confirmed revision keeps the original payslip',()=>{
  const id='test',month='2027-01',key=id+':'+month;
  const saved=Payroll.create(month);
  saved.settings.insured='no';
  const store={profiles:{},periods:{[key]:saved},taxTables:{},employeeConditions:{[id]:[before]}};
  const state={employees:[{id}],months:{[id+':2026-12']:{rows:Object.fromEntries(rows.map(r=>[r.day,r]))}},payrollV07:store};
  const attendance=Period.rows(state,id,month);
  const compute=period=>Extras.calculate(period,Extras.defaults(period,{},'daily'),plan(store.employeeConditions[id]),attendance,tax,0,true);
  Payroll.freeze(saved,compute(saved),'2027-01-17T00:00:00.000Z');
  const original=structuredClone(saved);
  store.employeeConditions[id].push(after);
  assert.deepEqual(Payroll.attendanceRevisions(state),[]);
  const draft=Payroll.revise(structuredClone(saved));
  const result=compute(draft);
  assert.equal(result.gross,60000);
  assert.deepEqual(saved,original);
  Payroll.freeze(draft,result,'2027-01-18T00:00:00.000Z');
  store.periods[key]=draft;
  assert.equal(draft.snapshot.revision,2);
  assert.equal(draft.snapshot.options.rate,1250);
  assert.deepEqual(draft.revisions,[original.snapshot]);
  assert.equal(draft.revisions[0].gross,57600);
  assert.deepEqual(Payroll.attendanceRevisions(state),[]);
  Payroll.validateStore(store,state.employees);
});
