const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {reconcile,cents,sheets} = require('../src/core');
const {encode} = require('../src/xlsx');
require('../src/sample');

function compare(invoices,payments='') {
  return reconcile('invoice_id,customer,amount\n'+invoices,'payment_id,invoice_id,amount\n'+payments);
}
const statuses = result => result.cases.map(g=>g.status);

test('the two downloads reproduce the embedded case, to the cent',()=>{
  for (const [key,value] of Object.entries(TallySample)) {
    const csv=fs.readFileSync(path.join(__dirname,'../examples/',key+'.csv'),'utf8');
    assert.equal(csv.replace(/\r\n/g,'\n').trimEnd(),value.trimEnd());
  }
  const result=reconcile(TallySample.invoices,TallySample.payments);
  assert.deepEqual(result.totals,{billed:1092780,applied:928665,due:164115,excess:2000,cleared:15,held:2,open:4});
  assert.equal(result.cases[0].due,23000);
  assert.deepEqual(sheets(result).map(s=>s.rows.length),[17,34,16,18]);
});
test('positive AUD only, reject bad grouping, negative, excessive precision or magnitude',()=>{
  assert.equal(cents('A$1,200.5'),120050);
  assert.equal(cents('AUD 0.01'),1);
  for (const value of ['','1,00','0','-0.1','5.555','1e5','1 2','USD 7','1000000000']) assert.equal(cents(value),null);
  assert.throws(()=>compare('A,Shop,1','X,A,0.001'),/payments: Invalid amount in row 2/);
});
test('multiple receipts use integer cents, never net excess against another invoice',()=>{
  const r=compare('A,One,0.30\nB,Two,5\nC,Three,2\nD,Four,12','P,A,0.1\nQ,A,0.2\nR,B,6\nS,C,1');
  assert.deepEqual(statuses(r),['paid','over','partial','unpaid']);
  assert.equal(r.totals.due,1300);
  assert.equal(r.totals.excess,100);
  assert.equal(r.totals.billed,r.totals.applied+r.totals.due);
});
test('no incoming payments is a valid header-only file',()=>{
  assert.deepEqual(statuses(compare('A,Shop,1')),['unpaid']);
});
test('invoice references retain case and leading zeros, only trim surrounding spaces',()=>{
  const r=compare('a01,Firm,10\n001,Other,10','A, a01 ,10\nB,A01,10\nC,1,10');
  assert.deepEqual(statuses(r),['paid','unpaid','review','review']);
});
test('repeated invoice IDs and repeated payment IDs quarantine whole affected groups',()=>{
  const r=compare('A,Shop,5\nA,Shop,5\nB,Two,3\nB,Two,4\nC,Three,1','P,C,1\nP,C,1');
  assert.deepEqual(r.cases.map(g=>g.issues[0]),['invoiceCopy','invoiceConflict','paymentCopy']);
  assert.equal(r.totals.billed,0);
  assert.equal(r.cases[2].received,null);
});
test('a payment ID reused across invoices holds every affected invoice',()=>{
  const r=compare('A,Shop,3\nB,Two,2','good,A,1\nbad,A,2\nbad,B,2');
  assert.ok(r.cases.every(g=>g.issues.includes('paymentConflict')));
  assert.equal(r.totals.applied,0);
});
test('missing IDs stay separate, never grouped by equal amounts',()=>{
  const r=compare(',Shop,1\nB,Shop,2','PMT,,1\n,B,2');
  assert.deepEqual(r.cases.map(g=>g.issues[0]),['missingRef','missingId','missingRef']);
});
test('BOM, multilingual headers, quoted commas and newlines, untouched source columns',()=>{
  const r=reconcile('\uFEFF发票号,客户,金额,备注\r\n007,"名字,\r\n印刷","1,200.15",=1+1\r\n',
    '流水号\t发票编号\t金额\n123\t007\t1200.15');
  assert.deepEqual(statuses(r),['paid']);
  assert.deepEqual(sheets(r,true)[2].rows[0],[2,'007','名字,\r\n印刷','1,200.15','=1+1']);
});
test('invalid columns, truncated records and malformed CSV stop processing',()=>{
  assert.throws(()=>reconcile('invoice_id,amount\nA,1',''),/customer/);
  assert.throws(()=>reconcile('invoice_id,customer,total,amount\nA,A,1,2',''),/Ambiguous/);
  assert.throws(()=>compare('A,B'),/Record 2/);
  assert.throws(()=>compare('A,"B,1'),/Unclosed/);
  assert.throws(()=>compare('A,B,1\n'.repeat(5001)),/5,000/);
});
test('largest accepted input remains within exact integer range',()=>{
  const r=compare(Array.from({length:5000},(_,i)=>i+',Shop,999999999.99').join('\n'));
  assert.equal(r.totals.billed,499999999995000);
});
test('Excel treats formula-like strings and markup as literal text',()=>{
  const r=compare('007,=1+1,1\n008,<b>shop</b>,9');
  const text=Buffer.from(encode(sheets(r))).toString();
  assert.match(text,/inlineStr.*?=1\+1/);
  assert.match(text,/&lt;b&gt;/);
  assert.doesNotMatch(text,/<f[ >]/);
});
