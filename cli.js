#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {reconcile,sheets} = require('./src/core.js');
const {encode} = require('./src/xlsx.js');
function read(path) {
  if (fs.statSync(path).size > 5*1024*1024) throw Error('Input exceeds 5 MiB.');
  return new TextDecoder('utf-8',{fatal:true}).decode(fs.readFileSync(path));
}
try {
  const [invoices,payments,path,flag] = process.argv.slice(2);
  if (!path || !/\.xlsx$/i.test(path) || (flag && flag !== '--zh') || process.argv.length > 6) {
    throw Error('Usage: node cli.js invoices.csv payments.csv report.xlsx [--zh]');
  }
  const result = reconcile(read(invoices),read(payments));
  fs.writeFileSync(path,encode(sheets(result,flag === '--zh')),{flag:'wx'});
  console.log(JSON.stringify({currency:'AUD',unit:'cents',...result.totals}));
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'Output exists. Choose a new path.' : error.message);
  process.exitCode = 1;
}
