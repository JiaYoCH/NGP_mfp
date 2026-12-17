/**
 * 📄 產生 Word 檔 (docx.js)：把批次建立人員的啟用碼做成可列印、可裁切的 .docx。
 * 不需外部程式庫：手工組 zip（免壓縮）。啟用碼只在使用者自己的瀏覽器裡處理，不會上傳或存放到任何地方。
 */
(function (root) {
'use strict';
var CRC_T = null;
function crc32(b) { if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } } var c2 = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c2 = CRC_T[(c2 ^ b[i]) & 255] ^ (c2 >>> 8); return (c2 ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files, mime) {
  var enc = new TextEncoder(), parts = [], cd = [], off = 0;
  function u16(n) { return [n & 255, (n >> 8) & 255]; } function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  files.forEach(function (f) {
    var nm = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    var lh = [0x50, 0x4b, 3, 4].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0));
    parts.push(new Uint8Array(lh), nm, data);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2].concat(u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off)))); cd.push(nm);
    off += lh.length + nm.length + data.length;
  });
  var cdSize = 0; cd.forEach(function (x) { cdSize += x.length; });
  var end = new Uint8Array([0x50, 0x4b, 5, 6].concat(u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(off), u16(0)));
  return new Blob(parts.concat(cd, [end]), { type: mime });
}
function x(v) { return String(v === undefined || v === null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
var FONT = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="微軟正黑體" w:cs="Arial"/>';
function run(t, o) { o = o || {}; return '<w:r><w:rPr>' + (o.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:eastAsia="微軟正黑體" w:cs="Consolas"/>' : FONT) + (o.b ? '<w:b/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') + '<w:sz w:val="' + (o.sz || 22) + '"/><w:szCs w:val="' + (o.sz || 22) + '"/>' + (o.spacing ? '<w:spacing w:val="' + o.spacing + '"/>' : '') + '</w:rPr><w:t xml:space="preserve">' + x(t) + '</w:t></w:r>'; }
function para(runs, o) { o = o || {}; return '<w:p><w:pPr><w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after || 0) + '" w:line="' + (o.line || 300) + '" w:lineRule="auto"/>' + (o.jc ? '<w:jc w:val="' + o.jc + '"/>' : '') + '</w:pPr>' + runs + '</w:p>'; }
var BR = '<w:tcBorders><w:top w:val="dashed" w:sz="6" w:color="9AA3AE"/><w:left w:val="dashed" w:sz="6" w:color="9AA3AE"/><w:bottom w:val="dashed" w:sz="6" w:color="9AA3AE"/><w:right w:val="dashed" w:sz="6" w:color="9AA3AE"/></w:tcBorders>';
var NOTE = '請點擊登入下方“第一次使用或忘記密碼？用「啟用碼」設定”輸入你要的帳號密碼，並填妥信箱。';
function slip(p, school) {
  return para(run(school || '', { sz: 18, color: '6B7280' }), { after: 60 }) +
    para(run('姓名：', { color: '6B7280' }) + run(p.Name, { b: true, sz: 28 }), { after: 40 }) +
    para(run('班級：', { color: '6B7280' }) + run(p.Class || '（未填）', { b: true, sz: 24 }), { after: 40 }) +
    para(run('啟用碼：', { color: '6B7280' }) + run(p.code, { b: true, mono: true, sz: 34, spacing: 20, color: '0F766E' }), { after: 100, before: 20 }) +
    para(run('7 天內有效，只能使用一次。', { sz: 18, color: '6B7280' }), { after: 60 }) +
    para(run('備註：' + NOTE, { sz: 19 }), { line: 280 });
}
// people: [{ Name, Class, code }]；回傳 Blob（.docx）
function codesDocx(people, school) {
  var cw = 4880, tbl = '<w:tbl><w:tblPr><w:tblW w:w="' + cw * 2 + '" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="140" w:type="dxa"/><w:left w:w="200" w:type="dxa"/><w:bottom w:w="140" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid><w:gridCol w:w="' + cw + '"/><w:gridCol w:w="' + cw + '"/></w:tblGrid>';
  for (var i = 0; i < people.length; i += 2) {
    tbl += '<w:tr><w:trPr><w:cantSplit/></w:trPr>';
    for (var j = 0; j < 2; j++) {
      var p = people[i + j];
      tbl += '<w:tc><w:tcPr><w:tcW w:w="' + cw + '" w:type="dxa"/>' + (p ? BR : '') + '</w:tcPr>' + (p ? slip(p, school) : para('')) + '</w:tc>';
    }
    tbl += '</w:tr>';
  }
  tbl += '</w:tbl>';
  var body = para(run((school || '') + ' 帳號啟用碼', { b: true, sz: 32 }), { after: 60 }) + para(run('共 ' + people.length + ' 人。請沿虛線剪開，交給本人；啟用碼 7 天內有效、只能使用一次，請妥善保管、用完請銷毀。', { sz: 20, color: '6B7280' }), { after: 200 }) + tbl +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:right="900" w:bottom="900" w:left="900" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>';
  var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>';
  var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  return zipStore([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: doc }], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
function downloadCodes(people, school, name) {
  var a = document.createElement('a'); a.href = URL.createObjectURL(codesDocx(people, school)); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ───── 簽到確認表：每人一頁，表尾有教師簽名與主任核章 ─────
// groups: [{ name, rows: [[日期, 時段, 教室, 簽到, 簽退?, 備註]], total: '共 N 次、X 小時' }]；o: { school, title, period, needOut }
var TB = '<w:tcBorders><w:top w:val="single" w:sz="4" w:color="808080"/><w:left w:val="single" w:sz="4" w:color="808080"/><w:bottom w:val="single" w:sz="4" w:color="808080"/><w:right w:val="single" w:sz="4" w:color="808080"/></w:tcBorders>';
function cell(t, w, o) { o = o || {}; return '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + TB + (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : '') + '<w:vAlign w:val="center"/></w:tcPr>' + para(run(t, { sz: o.sz || 20, b: o.b }), { jc: o.jc || 'center', before: 40, after: 40, line: 260 }) + '</w:tc>'; }
function confirmDocx(groups, o) {
  o = o || {}; var cols = o.needOut ? [1400, 700, 1400, 1000, 1000, 900, 3100] : [1500, 800, 1600, 1200, 1000, 3200], heads = o.needOut ? ['日期', '時段', '教室', '簽到', '簽退', '時數', '備註'] : ['日期', '時段', '教室', '簽到', '時數', '備註'];
  var W = cols.reduce(function (a, b) { return a + b; }, 0), body = '';
  groups.forEach(function (g, gi) {
    body += (gi ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '') +
      para(run(o.school || '', { sz: 22, color: '6B7280' }), { after: 40 }) +
      para(run((o.title || '簽到確認表'), { b: true, sz: 34 }), { after: 60 }) +
      para(run('姓名：', { color: '6B7280' }) + run(g.name, { b: true, sz: 26 }) + run('　　期間：' + (o.period || ''), { color: '374151' }), { after: 120 });
    var t = '<w:tbl><w:tblPr><w:tblW w:w="' + W + '" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>' + cols.map(function (c) { return '<w:gridCol w:w="' + c + '"/>'; }).join('') + '</w:tblGrid>';
    t += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + heads.map(function (h, i) { return cell(h, cols[i], { b: true, fill: 'E5F3F0' }); }).join('') + '</w:tr>';
    g.rows.forEach(function (r) { t += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + r.map(function (v, i) { return cell(v, cols[i], { jc: i === r.length - 1 ? 'left' : 'center' }); }).join('') + '</w:tr>'; });
    t += '</w:tbl>';
    body += t + para(run(g.total, { b: true, sz: 22 }), { before: 160, after: 120 }) +
      para(run('以上簽到紀錄經本人核對無誤。', { sz: 20, color: '374151' }), { after: 360 }) +
      para(run('教師簽名：＿＿＿＿＿＿＿＿＿＿　　日期：＿＿＿＿年＿＿月＿＿日', { sz: 22 }), { after: 360 }) +
      para(run('主任核章：＿＿＿＿＿＿＿＿＿＿', { sz: 22 }), {});
  });
  var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>';
  var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>';
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  return zipStore([{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'word/document.xml', data: doc }], 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
}
function downloadConfirm(groups, o, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(confirmDocx(groups, o)); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
root.NGPDocx = { codesDocx: codesDocx, downloadCodes: downloadCodes, confirmDocx: confirmDocx, downloadConfirm: downloadConfirm };
})(typeof window !== 'undefined' ? window : globalThis);
