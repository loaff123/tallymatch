// All reconciliation is local. No DOM, filesystem, network or clock is required.
(() => {
  'use strict';
  function detectDelimiter(text) {
    const counts = new Map([[',', 0], [';', 0], ['\t', 0]]);
    let quoted = false;
    for (const ch of text) {
      if (ch === '"') quoted = !quoted; // Escaped quotes toggle twice.
      if (quoted) continue;
      if (ch === '\n' || ch === '\r') break;
      if (counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }

  function parseCSV(text) {
    if (typeof text !== 'string' || /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffd]/.test(text)) {
      throw new Error('Use a UTF-8 CSV or TSV file without binary data.');
    }
    if (text.length > 5 * 1024 * 1024) throw new Error('File too large. Use a file under 5 MiB.');
    text = text.replace(/^\uFEFF/, '').replace(/^(?:[ \t]*(?:\r\n?|\n))+/, '');
    const sep = detectDelimiter(text);
    const rows = [];
    let headers;
    const recordNumber = () => headers ? rows.length + 2 : 1;
    let row = [], value = '', quoted = false, closed = false;
    // A final sentinel terminates the last field, including an empty one.
    for (let i = 0; i <= text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === undefined) throw new Error('Unclosed quote in record ' + recordNumber() + '.');
        if (ch !== '"') value += ch;
        else if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === sep || ch === '\r' || ch === '\n' || ch === undefined) {
        row.push(value);
        if (row.length > 128) throw new Error('Use at most 128 columns.');
        value = '';
        closed = false;
        if (ch === sep) continue;
        if (ch === '\r' && text[i + 1] === '\n') i++;
        if (row.length > 1 || row[0].trim()) {
          if (!headers) {
            headers = row.map(cell => cell.trim());
            if (headers.length < 2 || headers.includes('')) {
              throw new Error('Add a header to every column and use at least two columns.');
            }
          } else {
            if (row.length !== headers.length) {
              throw new Error('Record ' + recordNumber() + ' has ' + row.length +
                ' fields. Expected ' + headers.length + '.');
            }
            if (rows.length >= 5000) throw new Error('Use at most 5,000 data records.');
            rows.push(row);
          }
        }
        row = [];
      } else if (ch === '"' && !closed && !value.trim()) {
        value = '';
        quoted = true;
      } else if (closed || ch === '"') {
        if (ch !== ' ') throw new Error('Unexpected character near a quote in record ' + recordNumber() + '.');
      } else {
        value += ch;
      }
      if (value.length > 32767) throw new Error('A cell exceeds the Excel limit of 32,767 characters.');
    }

    if (!headers) throw new Error('Include a header row.');
    return { headers, rows };
  }

  // Upper bound keeps all sums safe: 5,000 × 99,999,999,999 cents < 2^53.
  function cents(value) {
    const match = /^(?:AUD\s*|A?\$\s*)?(\d{1,9}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d{1,2}))?$/i.exec(value.trim());
    if (!match) return null;
    const amount = Number(match[1].replace(/,/g,'')) * 100 + Number((match[2] || '').padEnd(2,'0'));
    return amount > 0 ? amount : null;
  }

  const fields = {
    invoice_id: ['invoiceid','invoiceno','invoicenumber','invoice','orderid','reference','发票号','发票编号','订单号'],
    payment_id: ['paymentid','paymentno','transactionid','transactionno','receiptid','付款编号','付款号','流水号','交易编号'],
    customer: ['customer','customername','client','name','客户','客户名称'],
    amount: ['amount','amountaud','total','invoiceamount','paymentamount','paid','金额','付款金额','发票金额'],
    date: ['date','invoicedate','paymentdate','日期','付款日期','开票日期']
  };

  function read(input, isPayment) {
    const data = parseCSV(input);
    const headings = data.headers.map(h => h.toLowerCase().replace(/[\s_().-]/g,''));
    const cols = {};
    const keys = ['invoice_id', isPayment ? 'payment_id' : 'customer', 'amount', 'date'];
    for (const key of keys) {
      const hits = headings.map((h,i) => fields[key].includes(h) ? i : -1).filter(i => i >= 0);
      if (hits.length > 1) throw Error('Ambiguous column: ' + key);
      if (!hits.length && key !== 'date') throw Error('Missing column: ' + key);
      cols[key] = hits[0];
    }
    if (!isPayment && !data.rows.length) throw Error('Include at least one invoice.');
    data.entries = data.rows.map((row,i) => {
      const at = key => (row[cols[key]] ?? '').trim();
      const amount = cents(at('amount'));
      if (amount === null) throw Error('Invalid amount in row ' + (i+2) + '. Use positive AUD with up to two decimal places.');
      return {row:i+2, ref:at('invoice_id'), id:at('payment_id'), customer:at('customer'), amount, date:at('date')};
    });
    return data;
  }

  const reasons = {
    missingRef:['Missing invoice reference','缺少发票号'],
    unknown:['No invoice for this reference','找不到该发票号'],
    invoiceCopy:['Repeated invoice ID','发票号重复'],
    invoiceConflict:['Conflicting invoices with the same ID','同一发票号对应不同发票'],
    paymentCopy:['Repeated payment ID','付款编号重复'],
    paymentConflict:['Conflicting entries for one payment ID','同一付款编号对应不同记录'],
    missingId:['Missing payment ID','缺少付款编号']
  };
  const labels = {
    paid:['Paid','已结清'], partial:['Part paid','部分到账'], unpaid:['Unpaid','未付款'],
    over:['Overpaid','多付'], review:['Review','待核实']
  };

  function reconcile(invoiceText, paymentText) {
    const files = [invoiceText,paymentText].map((input,i) => {
      try { return read(input, !!i); }
      catch (e) { e.file = i ? 'payments' : 'invoices'; e.message = e.file + ': ' + e.message; throw e; }
    });
    const [invoices, payments] = files;
    const groups = new Map(), ids = new Map();
    function add(item, key) {
      // Every blank reference stays separate. Never merge on a name or an amount.
      const ref = item.ref || Symbol();
      if (!groups.has(ref)) groups.set(ref,{ref:item.ref,invoices:[],payments:[]});
      groups.get(ref)[key].push(item);
    }
    for (const item of invoices.entries) add(item,'invoices');
    for (const item of payments.entries) {
      add(item,'payments');
      if (!item.id) continue;
      if (!ids.has(item.id)) ids.set(item.id,[]);
      ids.get(item.id).push(item);
    }
    // The same payment ID can affect multiple invoices. Flag *all* affected groups.
    for (const rows of ids.values()) {
      if (rows.length < 2) continue;
      const a = rows[0];
      const conflict = rows.some(b => a.ref !== b.ref || a.amount !== b.amount || a.date !== b.date);
      for (const p of rows) p.issue = conflict ? 'paymentConflict' : 'paymentCopy';
    }
    const totals = {billed:0, applied:0, due:0, excess:0, cleared:0, held:0, open:0};
    const cases = Array.from(groups.values(), (g,index) => {
      const issues = new Set();
      const a = g.invoices[0];
      if (!g.ref) issues.add('missingRef');
      else if (!a) issues.add('unknown');
      if (g.invoices.length > 1) {
        const conflict = g.invoices.some(b => a.customer !== b.customer || a.amount !== b.amount || a.date !== b.date);
        issues.add(conflict ? 'invoiceConflict' : 'invoiceCopy');
      }
      for (const p of g.payments) {
        if (!p.id) issues.add('missingId');
        if (p.issue) issues.add(p.issue);
      }
      const row = {...g,index,issues:[...issues],customer:g.invoices.length === 1 ? a.customer : ''};
      if (issues.size) {
        totals.held++;
        return {...row,status:'review',billed:null,received:null,due:null,excess:null};
      }
      const billed = a.amount;
      const received = g.payments.reduce((sum,p) => sum + p.amount,0);
      const due = Math.max(0,billed-received), excess = Math.max(0,received-billed);
      const status = !received ? 'unpaid' : due ? 'partial' : excess ? 'over' : 'paid';
      totals.billed += billed;
      totals.applied += Math.min(billed,received);
      totals.due += due;
      totals.excess += excess;
      totals.cleared++;
      if (due) totals.open++;
      return {...row,billed,received,due,excess,status};
    });
    return { invoices,payments,cases,totals };
  }

  function sheets(result,zh=false) {
    const loc = pair => pair[zh ? 1 : 0], t = (a,b) => zh ? b : a;
    const money = n => n === null ? '' : n / 100;
    const ref = t('Invoice ID','发票号'), source = t('Source row','来源行');
    const name = t('Customer','客户'), stat = t('Status','状态'), pid = t('Payment ID','付款编号');
    const reason = t('Issue','待核实原因');
    const summary = {
      name:t('Matches','对账结果'), headers:[ref,name,stat,t('Invoiced (AUD)','发票金额 (AUD)'),t('Received (AUD)','到账 (AUD)'),
        t('Due (AUD)','待收 (AUD)'),t('Excess (AUD)','多付 (AUD)'),t('Payment rows','付款行数'),reason],
      widths:[19,31,18,21,21,21,21,18,55],
      rows:result.cases.map(g => [g.ref,g.customer,loc(labels[g.status]),money(g.billed),money(g.received),money(g.due),
        money(g.excess),g.payments.length,g.issues.map(k => loc(reasons[k])).join(', ')])
    };
    const trail = {
      name:t('Evidence','对账明细'),headers:[ref,stat,t('Source','来源'),source,pid,name,t('Date','日期'),t('Listed (AUD)','原列金额 (AUD)'),reason],
      widths:[19,18,18,18,19,31,20,21,55],
      rows:result.cases.flatMap(g => [g.invoices,g.payments].flatMap((rows,i) => rows.map(r => [
        g.ref,loc(labels[g.status]),i?t('Payment','收款'):t('Invoice','发票'),r.row,r.id,r.customer,r.date,money(r.amount),
        g.issues.map(k => loc(reasons[k])).join(', ')
      ])))
    };
    const original = (file,name) => ({name,headers:[source,...file.headers],widths:[18,...file.headers.map(h => Math.max(24,Math.min(54,h.length+6)))],
      rows:file.rows.map((row,i) => [i+2,...row])});
    return [summary,trail,original(result.invoices,t('Invoices','发票原表')),original(result.payments,t('Payments','付款原表'))];
  }

  const api = {cents, reconcile, sheets, reasons, labels};
  if (typeof module === 'object') module.exports = api;
  else globalThis.Tally = api;
})();
