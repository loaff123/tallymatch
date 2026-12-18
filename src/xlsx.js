// Minimal SpreadsheetML writer shared by the offline page and the batch command.
// Only finite numbers and literal strings are supported. No formulas or links.
(function () {
  'use strict';

  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const pkg = 'http://schemas.openxmlformats.org/package/2006';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const utf8 = new TextEncoder();

  // ZIP method 0 (stored) makes output deterministic and keeps the browser offline.
  const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
    for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zip(files) {
    const parts = Object.entries(files).map(([path, xml]) => ({
      name: utf8.encode(path), data: utf8.encode(xml)
    }));
    const size = parts.reduce((n, part) => n + 30 + 46 + 2 * part.name.length + part.data.length, 22);
    if (parts.length >= 65535 || size >= 0xffffffff) throw new Error('Workbook too large for ZIP32.');
    const result = new Uint8Array(size);
    const view = new DataView(result.buffer);
    let cursor = 0;
    function u16(n) { view.setUint16(cursor, n, true); cursor += 2; }
    function u32(n) { view.setUint32(cursor, n, true); cursor += 4; }
    function append(bytes) { result.set(bytes, cursor); cursor += bytes.length; }
    function metadata(part) {
      u16(20); u16(0x800); u16(0); // ZIP 2.0, UTF-8 paths, stored
      u16(0); u16(33); // DOS time and date: midnight, 1980-01-01
      u32(part.crc); u32(part.data.length); u32(part.data.length);
      u16(part.name.length); u16(0);
    }
    for (const part of parts) {
      part.offset = cursor;
      part.crc = crc32(part.data);
      u32(0x04034b50); metadata(part); append(part.name); append(part.data);
    }
    const directory = cursor;
    for (const part of parts) {
      u32(0x02014b50); u16(20); metadata(part);
      u16(0); u16(0); u16(0); u32(0); u32(part.offset); append(part.name);
    }
    const directorySize = cursor - directory;
    u32(0x06054b50); u16(0); u16(0); u16(parts.length); u16(parts.length);
    u32(directorySize); u32(directory); u16(0);
    return result;
  }

  function text(value) {
    if (typeof value !== 'string') throw new TypeError('Expected text or a finite number.');
    if (value.length > 32767) throw new Error('Excel limits a cell to 32,767 characters.');
    // Escape literal Excel tokens before encoding XML-forbidden characters.
    return value.replace(/_(?=x[\da-fA-F]{4}_)/g, '_x005F_')
      .replace(/[\x00-\x08\x0b-\x0d\x0e-\x1f\ufffe\uffff]/g,
        c => '_x' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '_')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  const styles = '<styleSheet xmlns="' + main + '">' +
    '<fonts count="2"><font><sz val="11"/><color rgb="FF23243E"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF393585"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F3FC"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="7">' + [0, 2, 3, 0, 3, 0, 3].map((fill,i) =>
      '<xf numFmtId="' + (i>=5 ? 4 : i>=3 ? 49 : 0) + '" applyNumberFormat="1" fontId="' + (fill === 2 ? 1 : 0) + '" fillId="' + fill + '" borderId="0" xfId="0"' +
      ' applyFill="1" applyFont="1" applyAlignment="1"><alignment vertical="center" horizontal="' +
      (i >= 5 ? 'right' : i >= 3 ? 'left' : 'center') + '" wrapText="1"/></xf>'
    ).join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  function column(n) {
    let label = '';
    while (n) {
      label = String.fromCharCode(65 + (n - 1) % 26) + label;
      n = Math.floor((n - 1) / 26);
    }
    return label;
  }

  function worksheet({ headers, widths, rows }) {
    if (!headers.length || headers.length > 16384 || widths.length !== headers.length ||
        rows.length >= 1048576 || !headers.every(h => typeof h === 'string')) {
      throw new Error('Invalid worksheet dimensions or headers.');
    }
    const columns = widths.map((width, i) => {
      if (!Number.isFinite(width) || width < 1 || width > 255) throw new Error('Invalid column width.');
      return '<col min="' + (i+1) + '" max="' + (i+1) + '" width="' + width + '" customWidth="1"/>';
    });
    const labels = headers.map((_, i) => column(i+1));
    const range = 'A1:' + labels.at(-1) + (rows.length + 1);
    function row(values, n) {
      if (values.length !== headers.length) throw new Error('Wrong column count in row ' + n + '.');
      const style = n === 1 ? 1 : (n % 2 ? 2 : 0);
      const cells = values.map((value, i) => {
        const currency = n > 1 && Number.isFinite(value) && headers[i].endsWith('(AUD)');
        const cellStyle = currency ? (n%2 ? 6 : 5) : n > 1 && typeof value === 'string' ? (n%2 ? 4 : 3) : style;
        const start = '<c r="' + labels[i] + n + '" s="' + cellStyle + '"';
        if (Number.isFinite(value)) return start + ' t="n"><v>' + value + '</v></c>';
        return start + ' t="inlineStr"><is><t xml:space="preserve">' + text(value) + '</t></is></c>';
      });
      const height = n === 1 ? ' ht="26" customHeight="1"' : '';
      return '<row r="' + n + '"' + height + '>' + cells.join('') + '</row>';
    }
    return '<worksheet xmlns="' + main + '"><dimension ref="' + range + '"/>' +
      '<sheetViews><sheetView workbookViewId="0" showGridLines="0">' +
      '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
      '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="21"/><cols>' + columns.join('') + '</cols><sheetData>' +
      row(headers, 1) + rows.map((values, i) => row(values, i+2)).join('') +
      '</sheetData><autoFilter ref="' + range + '"/></worksheet>';
  }

  function encode(sheets) {
    if (!sheets.length) throw new Error('At least one worksheet is required.');
    const files = {};
    const names = new Set();
    const tabs = [];
    const types = ['<Override PartName="/xl/workbook.xml" ContentType="' + mime + 'sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="' + mime + 'styles+xml"/>'];
    const links = ['<Relationship Id="styles" Type="' + rel + '/styles" Target="styles.xml"/>'];
    sheets.forEach((sheet, i) => {
      const { name } = sheet;
      if (typeof name !== 'string' || !name.trim() || name.length > 31 ||
          /[\x00-\x1f:\\/?*[\]]|^'|'$/.test(name) || names.has(name.toLowerCase())) {
        throw new Error('Invalid or duplicate worksheet name.');
      }
      names.add(name.toLowerCase());
      const id = i + 1;
      const path = 'worksheets/sheet' + id + '.xml';
      tabs.push('<sheet name="' + text(name) + '" sheetId="' + id + '" r:id="rId' + id + '"/>');
      types.push('<Override PartName="/xl/' + path + '" ContentType="' + mime + 'worksheet+xml"/>');
      links.push('<Relationship Id="rId' + id + '" Type="' + rel + '/worksheet" Target="' + path + '"/>');
      files['xl/' + path] = worksheet(sheet);
    });
    files['[Content_Types].xml'] = '<Types xmlns="' + pkg + '/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' + types.join('') + '</Types>';
    const relationships = '<Relationships xmlns="' + pkg + '/relationships">';
    files['_rels/.rels'] = relationships + '<Relationship Id="rId1" Type="' + rel +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    files['xl/workbook.xml'] = '<workbook xmlns="' + main + '" xmlns:r="' + rel +
      '"><bookViews><workbookView/></bookViews><sheets>' + tabs.join('') + '</sheets></workbook>';
    files['xl/_rels/workbook.xml.rels'] = relationships + links.join('') + '</Relationships>';
    files['xl/styles.xml'] = styles;
    return zip(files);
  }

  globalThis.TallyXlsx = { encode };
  if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.TallyXlsx;
})();
