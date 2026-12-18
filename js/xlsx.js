/* 讀取 Excel（.xlsx）檔，轉成 CSV 文字，讓原本的匯入流程直接使用。
 * 只讀第一個工作表；不需外部程式庫（用瀏覽器內建的 DecompressionStream 解壓縮）。 */
(function (root) {
  'use strict';
  function isXlsx(buf) { var b = new Uint8Array(buf); return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4; }
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function entries(buf) {
    var b = new Uint8Array(buf), i = b.length - 22;
    while (i >= 0 && !(b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6)) i--;
    if (i < 0) throw new Error('不是有效的 Excel 檔');
    var n = u16(b, i + 10), p = u32(b, i + 16), dec = new TextDecoder(), out = {};
    for (var k = 0; k < n; k++) {
      var method = u16(b, p + 10), csize = u32(b, p + 20), nl = u16(b, p + 28), el = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42);
      var name = dec.decode(b.subarray(p + 46, p + 46 + nl)), ds = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28);
      out[name] = { method: method, data: b.subarray(ds, ds + csize) };
      p += 46 + nl + el + cl;
    }
    return out;
  }
  async function text(e) {
    if (!e) return '';
    var data = e.data;
    if (e.method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('這個瀏覽器無法讀取 Excel 檔，請改用較新的 Chrome 或 Safari，或另存成 CSV');
      var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(data); w.close();
      data = new Uint8Array(await new Response(ds.readable).arrayBuffer());
    } else if (e.method !== 0) throw new Error('不支援的 Excel 壓縮格式，請另存成 CSV');
    return new TextDecoder().decode(data);
  }
  function xml(s) { return new DOMParser().parseFromString(s, 'application/xml'); }
  function colIdx(ref) { var m = /^([A-Z]+)/.exec(ref) || ['', 'A'], n = 0; m[1].split('').forEach(function (c) { n = n * 26 + c.charCodeAt(0) - 64; }); return n - 1; }
  function csvCell(v) { v = String(v == null ? '' : v); return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  async function toText(buf) {
    var f = entries(buf), wb = xml(await text(f['xl/workbook.xml'])), rels = xml(await text(f['xl/_rels/workbook.xml.rels']));
    var sh = wb.getElementsByTagName('sheet')[0]; if (!sh) throw new Error('Excel 檔裡沒有工作表');
    var rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'), target = 'worksheets/sheet1.xml', rl = rels.getElementsByTagName('Relationship');
    for (var i = 0; i < rl.length; i++) if (rl[i].getAttribute('Id') === rid) target = rl[i].getAttribute('Target');
    target = target.replace(/^\//, ''); if (target.indexOf('xl/') !== 0) target = 'xl/' + target;
    var ss = [], sx = f['xl/sharedStrings.xml'] ? xml(await text(f['xl/sharedStrings.xml'])) : null;
    if (sx) { var si = sx.getElementsByTagName('si'); for (i = 0; i < si.length; i++) { var ts = si[i].getElementsByTagName('t'), s = ''; for (var j = 0; j < ts.length; j++) { var par = ts[j].parentNode.nodeName; if (par !== 'rPh') s += ts[j].textContent; } ss.push(s); } }
    var sd = xml(await text(f[target])), rows = [], rs = sd.getElementsByTagName('row');
    for (i = 0; i < rs.length; i++) {
      var cs = rs[i].getElementsByTagName('c'), row = [];
      for (j = 0; j < cs.length; j++) {
        var c = cs[j], t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = '';
        if (t === 'inlineStr') { var is = c.getElementsByTagName('t'); for (var q = 0; q < is.length; q++) val += is[q].textContent; }
        else if (v) val = t === 's' ? (ss[+v.textContent] || '') : v.textContent;
        row[c.getAttribute('r') ? colIdx(c.getAttribute('r')) : row.length] = val;
      }
      for (j = 0; j < row.length; j++) if (row[j] === undefined) row[j] = '';
      var rn = +rs[i].getAttribute('r') - 1; if (rn >= 0) while (rows.length < rn) rows.push([]);
      rows.push(row);
    }
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }
  root.NGPXlsx = { isXlsx: isXlsx, toText: toText };
})(window);
