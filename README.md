# TallyMatch

Invoice `INV-1042` is for **A$1,280**. Two payments came in, A$750 and A$300. That leaves **A$230** to collect. I built TallyMatch to show how I got that number and which rows you can check.

[Try the live demo](https://loaff123.github.io/tallymatch/) · [简体中文](#简体中文) · [Invoices CSV](examples/invoices.csv) · [Payments CSV](examples/payments.csv)

![The sample invoice alongside its two payments and remaining balance](examples/preview.png)

## Try three checks

Wattle & Ink is a fictional Melbourne print shop. The sample has 16 invoices and 18 incoming payment rows.

1. Select **Fern & Finch**. The payment trail links each instalment to its row in the payments file.
2. Select **Review**. `PAY-626` appears twice. Another payment points to an unknown invoice, `INV-1099`. Both cases stay out of the totals.
3. Select **Overpaid**. Bay Street Books paid A$20 too much. I keep that credit separate so it cannot hide money owed by another customer.

The 15 eligible invoices total **A$10,927.80**. Of that, **A$9,286.65** has been applied. Four invoices still have a balance, totalling **A$1,641.15**.

**Export Excel** includes all matches, a row-by-row evidence sheet and both source tables, even if you filter the screen. Keep the workbook private if your files contain customer details.

## Use your own files

Open the demo or download the repository and open `index.html` directly. Choose **Import CSVs** and select both files. Matching happens on your device. Reloading clears the session.

| File | Required headers | Optional |
| --- | --- | --- |
| Invoices | `invoice_id,customer,amount` | `date` |
| Payments | `payment_id,invoice_id,amount` | `date` |

- Use UTF-8 CSV, TSV or semicolon-separated text. Each file can contain up to 5,000 records, 128 columns and 5 MiB. An empty payments file still needs headers.
- Use positive AUD amounts with up to two decimal places, at most 999,999,999.99 per row. Quote amounts containing commas in CSV. Calculations use integer cents. Dates are display labels only.
- IDs are case-sensitive after trimming outer spaces. Keep leading zeros. Use a different payment ID for each instalment. A repeated invoice ID, missing ID, conflicting payment ID or unknown reference holds the affected case for review. Correct the source and reimport.
- Row numbers count records, starting with the header as row 1 and skipping blank lines. Additional columns appear in the source sheets. Distinct payment IDs count separately, even for identical amounts.
- This example covers incoming payments with one invoice reference per payment. It does not handle refunds, foreign currencies or splitting a payment across invoices.

## Run without the interface

Node.js 22 or newer. No package installation, build step or server is needed.

```sh
node cli.js examples/invoices.csv examples/payments.csv report.xlsx
node cli.js examples/invoices.csv examples/payments.csv report-zh.xlsx --zh
node --test
```

The command prints a JSON summary with monetary values in cents. It refuses to overwrite an existing file. Both interfaces use the [same matching rules](src/core.js) and [workbook writer](src/xlsx.js).

## 简体中文

[打开中文演示](https://loaff123.github.io/tallymatch/#zh)

发票 `INV-1042` 金额为 **1,280 澳元**。客户分两次付了 750 和 300 澳元，还差 **230 澳元**。我把每一笔付款的来源行放在明细里，方便直接对照原表。

示例来自虚构的墨尔本印刷店 Wattle & Ink，包含 16 张发票和 18 行收款记录。试着点开以下项目。

1. **Fern & Finch** 显示两笔收款如何冲抵同一张发票。
2. **待核实** 中的付款编号 `PAY-626` 重复出现，另有一笔收款找不到发票 `INV-1099`。相关项目暂不参与汇总。
3. **多付** 中的 Bay Street Books 多付了 20 澳元。这笔钱单独列出，不抵扣其他客户的欠款。

可核算的 15 张发票合计 **10,927.80 澳元**，已核销 **9,286.65 澳元**，还有 4 张未结清，待收合计 **1,641.15 澳元**。

### 导入与导出

打开网页，或下载仓库后双击 `index.html`，选择“导入 CSV”。计算在本机完成，刷新时清空。可以直接下载上方两份英文示例，也支持以下中文表头。

| 文件 | 必填列 | 可选列 |
| --- | --- | --- |
| 发票 | 发票号、客户、金额 | 日期 |
| 付款 | 付款编号、发票号、金额 | 日期 |

- 使用 UTF-8 编码，分隔符可用英文逗号、制表符或英文分号。每份最多 5,000 条记录、128 列、5 MiB。没有收款时，付款表仍需保留表头。
- 仅支持正数澳元金额，最多两位小数，单笔不超过 999,999,999.99 澳元，计算时按整数分处理。日期仅作展示。
- 编号只去掉首尾空格，区分大小写，保留前导零。每笔收款使用不同的付款编号。编号缺失、重复、冲突或发票号无法匹配时，相关项目暂不计入汇总。请核实原表后重新导入。
- 来源行按记录编号，表头为第 1 行，跳过空白行。导出的 Excel 包含全部对账结果、逐行明细和两张原表，含额外列，不受页面筛选影响。分享前请检查是否含有客户资料。
- 仅支持单笔收款对应一张发票，暂不处理退款、外币及一笔收款抵多张发票。

无界面批量运行可用上方 Node.js 命令。加 `--zh` 导出中文工作簿，已有文件不会被覆盖。
