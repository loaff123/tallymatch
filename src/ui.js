(() => {
'use strict';
const $ = q => document.querySelector(q);
const dialog = $('#dialog');
const mobile = matchMedia('(max-width: 960px)');
const pageSize = 6;
let zh = location.hash === '#zh';
let data, source, page, selected, query, filter, timer;
const t = (a,b) => zh ? b : a;
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const amount = n => n===null ? '—' : '$' + (n/100).toLocaleString('en-AU',{ minimumFractionDigits:2, maximumFractionDigits:2 });
const status = s => Tally.labels[s][Number(zh)];
const reason = k => Tally.reasons[k][Number(zh)];
const badge = s => `<span class="badge ${s}">${status(s)}</span>`;
const art = {
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 15v2',
  help:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M9 9a3 3 0 1 1 4 2.8q-1 .6-1 2.2M12 17h.01',
  globe:'M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0 M2 12h20 M12 2Q3 12 12 22Q21 12 12 2',
  up:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6', down:'M12 3v13m-5-5 5 5 5-5M4 15v6h16v-6',
  arrow:'M5 12h14m-5-5 5 5-5 5',prev:'m14 6-6 6 6 6',next:'m10 6 6 6-6 6',
  file:'M5 3h9l5 5v13H5z M14 3v5h5 M9 12h6M9 16h5',
  bank:'m3 9 9-6 9 6H3ZM6 12v5M12 12v5M18 12v5M3 20h18',
  reset:'M3 5v6h6M3 11a9 9 0 1 1 2 7',close:'m6 6 12 12M18 6 6 18',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  shop:'m3 10 2-6h14l2 6q-3 5-6 0-3 5-6 0-3 5-6 0M5 13v7h14v-7M10 20v-5h4v5',
  trail:'M3 5h18M7 12h14M11 19h10M3 12h.1M3 19h.1',
  alert:'m12 3 10 18H2L12 3Zm0 7v4m0 3h.01',
  check:'m4 12 5 5L20 6'
};
const icon = (key,n=17) => `<svg width="${n}" height="${n}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${art[key]}"/></svg>`;
const btn = (act,text,symbol,cls='') => `<button type="button" class="${cls}" data-act="${act}">${symbol?icon(symbol):''}${text}</button>`;
const small = (act,label,symbol,off=false) => `<button type="button" class="mini" aria-label="${label}" data-act="${act}" ${off?'disabled':''}>${icon(symbol)}</button>`;
function load(result,files) {
  data=result; source=files;
  selected=0; page=0; query=''; filter='all';
  render();
}
function sample() { load(Tally.reconcile(TallySample.invoices,TallySample.payments),null); }
function render() {
  document.documentElement.lang=zh?'zh-Hans':'en';
  document.title='TallyMatch · '+t('Payment reconciliation','收款对账');
  $('#nav').innerHTML=`<span class="private">${icon('lock',15)}${t('Local processing','本机处理')}</span>`+
    btn('help',t('How it works','使用说明'),'help')+btn('lang',t('中文','EN'),'globe');
  $('#title').innerHTML=`<div>
    <h1>${t('Payment reconciliation','收款对账')}</h1>
    <div class="source">${source ? icon('file')+'<span>'+source.map(escape).join(' + ')+'</span>' + btn('reset',t('Reset sample','恢复示例'),'reset')
    : icon('shop',16)+'Wattle &amp; Ink, Melbourne <small>'+t('Sample data','示例数据')+'</small>'}</div></div>
    <div class="commands">${btn('import',t('Import CSVs','导入 CSV'),'up','outline')}${btn('export',t('Export Excel','导出 Excel'),'down','primary')}</div>`;
  const v=data.totals, ratio=v.billed ? v.applied/v.billed : 0;
  const pct=v.billed ? (ratio*100).toFixed(1)+'%' : '—';
  $('#stats').innerHTML=`<div class="hero">
    <svg class="waves" aria-hidden="true" viewBox="0 0 600 150" preserveAspectRatio="none">
    ${Array.from({length:32},(_,i)=>`<path d="M0 ${170+i*2}Q180 ${200-i*3} 300 ${120+i*1.7} T600 ${20-i*4}"/>`).join('')}</svg>
    <span>${t('Outstanding','待收款')} <small>AUD</small></span>
    <strong>${amount(v.due)}</strong>
    <button type="button" data-filter="open">${v.open} ${t(v.open===1?'open invoice':'open invoices','张未结清发票')} ${icon('arrow',15)}</button>
    </div>
    <div class="coverage">
      <div>${t('Collection progress','收款进度')}<b>${pct}</b></div>
      <progress aria-label="${t('Collection progress','收款进度')}" max="1" value="${ratio}"></progress>
      <div><span>${t('Applied','已核销')} <b>${amount(v.applied)}</b></span><span>${t('Invoiced','发票总额')} <b>${amount(v.billed)}</b></span></div>
    </div><div class="flags">
    <button data-filter="review"><span>${t('Held for review','待核实')}</span><b>${v.held} ${t(v.held===1?'case':'cases','项')} ${icon('next',15)}</b></button>
    <button data-filter="over"><span>${t('Overpayments','多收款')}</span><b>${amount(v.excess)} ${icon('next',15)}</b></button>
    </div>`;
  $('#footer').innerHTML=`<span>${t('Totals exclude cases held for review. All amounts in AUD.','汇总不含待核实项目。所有金额均为澳元。')}</span>${btn('samples',t('Sample files','示例文件'),'down')}`;
  $('#tools').innerHTML=`<div class="row"><h2>${t('Match results','对账结果')}</h2>
    <label class="search">${icon('search',16)}<input type="search" id="query" autocomplete="off" aria-label="${t('Search customers, invoice IDs or payment IDs','搜索客户、发票号或付款编号')}" placeholder="${t('Search','搜索')}" value="${escape(query)}"></label></div>
    <div class="tabs">${['all','paid','partial','unpaid','over','review'].map(k=>`<button type="button" data-filter="${k}" aria-pressed="${filter===k}">${k==='all'?t('All','全部'):status(k)} <small>${k==='all'?data.cases.length:data.cases.filter(g=>g.status===k).length}</small></button>`).join('')}</div>`;
  $('#query').oninput=e=>{query=e.target.value;page=0;draw();};
  draw();
}
function draw() {
  const needle=query.toLowerCase().trim();
  const visible=data.cases.filter(g=>(filter==='all'||filter===g.status||(filter==='open'&&g.due>0)) &&
    (!needle || g.ref.toLowerCase().includes(needle) || g.invoices.some(a=>a.customer.toLowerCase().includes(needle)) || g.payments.some(p=>p.id.toLowerCase().includes(needle))));
  const start=page*pageSize, slice=visible.slice(start,start+pageSize);
  if (!slice.some(g=>g.index===selected)) selected=slice[0]?.index;
  const who=t('Invoice','发票'), billed=t('Invoiced','发票金额'), received=t('Received','实收'), state=t('Status','状态');
  const openOnly=filter==='open'?`<div class="active">${btn('clear',t('Open invoices only','只看未结清'),'close')}</div>`:'';
  $('#matches').innerHTML=slice.length ? openOnly+`<div class="grid head"><span>${who}</span><span>${billed}</span><span>${received}</span><span>${state}</span></div>`+
    slice.map(g=>`<button class="grid entry" type="button" data-index="${g.index}" aria-pressed="${g.index===selected}">
      <span class="customer"><b>${escape(customer(g))}</b><small>${escape(g.ref||'—')}</small></span>
      <span aria-label="${billed}">${amount(g.billed)}</span><span aria-label="${received}">${amount(g.received)}</span><span>${badge(g.status)}</span>${icon('next',15)}</button>`).join('')+
    `<div class="pager">${start+1}–${start+slice.length} ${t('of','/')} ${visible.length} ${t('cases','项')}
      <span>${small('prev',t('Previous page','上一页'),'prev',!page)}${page+1} / ${Math.ceil(visible.length/pageSize)}${small('next',t('Next page','下一页'),'next',start+pageSize>=visible.length)}</span></div>`
    : `<div class="empty">${icon('search',24)}${t('No matching cases','没有匹配的结果')}${btn('clear',t('Clear filters','清除筛选'),'reset','outline')}</div>`;
  $('#side').innerHTML=selected===undefined ? `<div class="empty">${t('Select a case to see the payment trail.','选择一项查看收款明细。')}</div>` : detail();
}
function customer(g) {
  if(!g.invoices.length) return t('Unmatched payment','未匹配付款');
  if(g.invoices.length>1) return t('Multiple invoices','多张发票');
  return g.customer || t('Unnamed customer','未命名客户');
}
function detail() {
  const g=data.cases[selected];
  const line=(p,payment)=>`<div class="line"><span class="mark ${payment?'money':''}">${icon(payment?'bank':'file',16)}</span>
    <span><b>${escape(payment ? p.id || t('Missing ID','缺少编号') : g.invoices.length>1 ? p.customer || '—' : t('Invoice','发票'))}</b>
    <small>${p.date?escape(p.date)+' · ':''}${t('Row ','第 ')+p.row+t('',' 行')}</small></span>
    <strong>${amount(p.amount)}</strong></div>`;
  const explain = g.status==='review'
    ? `<div class="warning">${icon('alert')}<div><b>${g.issues.map(reason).join(' · ')}</b><p>${t('Excluded from totals. Check the source rows before reimporting.','暂不计入汇总。请核实原始行后重新导入。')}</p></div></div>`
    : `<div class="balance"><div>${g.excess?t('Overpayment','多收款'):t('Balance due','待收余额')}<strong>${amount(g.excess||g.due)}</strong></div>
      <p>${amount(g.excess?g.received:g.billed)} − ${amount(g.excess?g.billed:g.received)} = ${amount(g.excess||g.due)}</p></div>`;
  return `<div class="row"><h2>${icon('trail',18)}${t('Payment trail','收款明细')}</h2>${badge(g.status)}</div>
    <div class="identity"><b>${escape(customer(g))}</b><span>${escape(g.ref||'—')}</span></div>
    <div class="timeline">${g.invoices.map(x=>line(x,false)).join('')}${g.payments.map(x=>line(x,true)).join('')}
    ${!g.payments.length?`<p>${t('No payment with this reference.','没有匹配此发票号的付款。')}</p>`:''}</div>
    ${explain}<div class="hint">${icon('lock',14)}${t('Exact invoice ID required','按发票号精确核对')}</div>`;
}
function open(title,body) {
  dialog.innerHTML=`<div class="row"><h2 id="dialogtitle">${title}</h2>${small('close',t('Close','关闭'),'close')}</div>${body}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function download(name,content,type) {
  const a=document.createElement('a');
  const href=URL.createObjectURL(new Blob([content],{type}));
  a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(href),10000);
}
function notify(message) {
  clearTimeout(timer);$('#notice').textContent=message;
  timer=setTimeout(()=>$('#notice').textContent='',4400);
}
function help() {
  open(t('How it works','使用说明'),`<div class="guide">
    <h3>${t('Follow the money','跟踪分笔收款')}</h3>
    <p>${t('Wattle & Ink is a fictional Melbourne print shop. Open INV-1042. Two payments of $750 and $300 leave $230 on a $1,280 invoice.','Wattle & Ink 是虚构的墨尔本印刷店。查看 INV-1042，两笔收款 $750 和 $300 冲抵 $1,280 的发票，还差 $230。')}</p>
    <h3>${t('What gets matched?','如何匹配？')}</h3>
    <p>${t('References must match exactly after trimming spaces. Case and leading zeros matter. Dates are labels only. Different payment IDs count as separate instalments.','发票号去掉首尾空格后必须完全相同。保留大小写和前导零。日期仅作展示。不同付款编号视为不同笔收款。')}</p>
    <h3>${t('Check exceptions','核对异常')}</h3>
    <p>${t('Missing or repeated IDs and unknown references put the entire affected case on hold. Overpayments never offset other invoices. Progress measures the amount applied to eligible invoices.','编号缺失、重复或发票号找不到时，相关项目整体暂不计入汇总。多付款不抵扣其他发票。进度基于可核算发票的已核销金额。')}</p>
    <p>${t('Export includes every case, source rows and original columns, even when filtered. Reloading clears imports.','导出包含所有对账结果、来源行和原始列，不受筛选影响。刷新页面会清空导入数据。')}</p>
    ${btn('samples',t('Get sample files','获取示例文件'),'down','outline')}</div>`);
}
const links=()=>`<div class="actions">${btn('invoices',t('Invoices CSV','发票 CSV'),'down','outline')}${btn('payments',t('Payments CSV','付款 CSV'),'down','outline')}</div>`;
function importFiles() {
  open(t('Import two CSV files','导入两个 CSV 文件'),`<p>${t('UTF-8, up to 5,000 rows and 5 MiB each. Use positive AUD amounts. The date column is optional.','使用 UTF-8，每份最多 5,000 行、5 MiB。金额为正数，币种为澳元。日期列可省略。')}</p>
    <form><label>1. ${t('Invoices','发票')}<code>invoice_id, customer, amount, date</code>
      <input type="file" required accept=".csv,.tsv,.txt"></label>
    <label>2. ${t('Payments','付款')}<code>payment_id, invoice_id, amount, date</code>
      <input type="file" required accept=".csv,.tsv,.txt"></label>
    <p id="error" role="alert"></p><button class="primary">${t('Reconcile files','开始对账')} ${icon('arrow')}</button></form>
    <p>${t('A successful import replaces this session. Your files stay on this device. Download examples below.','成功导入会替换当前数据。文件在本机处理。下方可下载示例。')}</p>${links()}`);
  const form=dialog.querySelector('form');
  form.onsubmit=async e=>{
    e.preventDefault();
    const files=[...form.querySelectorAll('input')].map(input=>input.files[0]);
    form.querySelector('button').disabled=true;
    try {
      const input=await Promise.all(files.map(async f=>{
        if(f.size>5*1024*1024) throw Error(t('Limit each file to 5 MiB.','每个文件不能超过 5 MiB。'));
        return new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
      }));
      if (!dialog.open || !form.isConnected) return;
      load(Tally.reconcile(...input),files.map(f=>f.name));
      dialog.close();notify(t('Files reconciled.','已完成对账。'));
    } catch(e) {
      const file=e.file==='payments'?'付款表':'发票表';
      const detail=e.message.split(': ').at(-1);
      const num=e.message.match(/(?:row|record|Record) (\d+)/)?.[1];
      form.querySelector('#error').textContent=!zh?e.message:!e.file?
        '请确认两个文件均为有效的 UTF-8 文本，且各自不超过 5 MiB。':
        file+(num?'第 '+num+' 行':'')+(/Invalid amount/.test(e.message)?'金额无效，请输入正数，最多两位小数。':
          /column: /.test(e.message)?'缺少列或列名冲突，请核对 '+detail:'格式错误，请检查表头、引号和行列数。');
    } finally {form.querySelector('button').disabled=false;}
  };
}
const commands = {
  close:()=>dialog.close(), help, import:importFiles, reset:sample,
  samples:()=>open(t('Sample files','示例文件'),`<p>${t('Download both fictional files to practise importing them.','下载虚构的发票和付款示例，试试双表导入。')}</p>${links()}`),
  invoices:()=>download('invoices.csv','\uFEFF'+TallySample.invoices,'text/csv;charset=utf-8'),
  payments:()=>download('payments.csv','\uFEFF'+TallySample.payments,'text/csv;charset=utf-8'),
  lang:()=>{zh=!zh;render();},
  export:()=>{
    try {
      download('tallymatch.xlsx',TallyXlsx.encode(Tally.sheets(data,zh)),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      notify(t('Excel report includes all results and both source files.','Excel 报表包含所有对账结果及两份原表。'));
    } catch (e) { notify(e.message); }
  },
  next:()=>{page++;draw();}, prev:()=>{page--;draw();},
  clear:()=>{filter='all';query='';page=0;render();}
};
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b) return;
  if(b.dataset.act) commands[b.dataset.act]();
  if(b.dataset.filter) {
    filter=b.dataset.filter;page=0;query='';render();
    if (mobile.matches) $('#ledger').scrollIntoView({block:'start'});
  }
  if(b.dataset.index!==undefined) {
    selected=Number(b.dataset.index);draw();
    if(mobile.matches) open(t('Case details','核对详情'),detail());
    else document.querySelector('[data-index="'+selected+'"]').focus({preventScroll:true});
  }
});
mobile.addEventListener('change',()=>{ if(dialog.querySelector('.timeline')) dialog.close(); });
sample();
})();
