/**
 * 🎒 課後班簽到、☀️ 寒暑假簽到 (modules/duty.js)
 * 對應後端 Duty.gs。兩個功能共用同一份程式：make() 各產生一個模組（asc、vac）。
 */
(function () {
'use strict';
var A = window.App, $ = A.$, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask, toast = A.toast;
var WD = ['日', '一', '二', '三', '四', '五', '六'];

// ── 政府公告的國定假日／休息日（來源：行政院人事行政總處辦公日曆的公開資料，經 GitHub 公開專案整理成 JSON；整年一個檔）──
// 只讀取公開的假日資料，不會送出任何校內資料。抓不到時只標示週六日，並提示。成功抓到的存在這台電腦 7 天，之後不用重抓。
var HOL_SRC = ['https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/{y}.json', 'https://cdn.jsdelivr.net/gh/imsyuan/taiwan-holidays/data/{y}.json', 'https://cdn.jsdelivr.net/gh/jacktdry/TaiwanCalendar/docs/{y}.json'];
var HOL = {}, HOL_PEND = {}; // HOL[年] = { ok:true, off:{日期:說明}, work:{日期:說明} } 或 { ok:false }
function holNorm(d) { d = String(d); return /^\d{8}$/.test(d) ? d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8) : d; }
function holParse(arr, y) {
  var off = {}, work = {}, n = 0;
  if (!Array.isArray(arr)) return null;
  arr.forEach(function (r) {
    if (!r || !r.date) return; var d = holNorm(r.date); if (d.slice(0, 4) !== String(y)) return; n++;
    var wd = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay(), desc = String(r.description || '');
    if (r.isHoliday) off[d] = desc; else if ((wd === 0 || wd === 6) && desc) work[d] = desc; // 週末卻要上班＝補班日
  });
  return n > 300 ? { ok: true, off: off, work: work } : null; // 一整年至少要有 300 多筆，否則視為資料不完整
}
function holLoad(y) {
  if (HOL[y]) return Promise.resolve(HOL[y]);
  if (HOL_PEND[y]) return HOL_PEND[y];
  var key = 'hol' + y;
  try { var c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.ok && Date.now() - c.t < 7 * 864e5) { HOL[y] = c; return Promise.resolve(c); } } catch (e) {}
  var one = function (i) { // 三個來源同時問，誰先給出完整資料就用誰（任一個壞掉也不會拖慢）
    var ctl = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ctl) ctl.abort(); }, 4000);
    return fetch(HOL_SRC[i].replace('{y}', y), ctl ? { signal: ctl.signal } : {}).then(function (r) { clearTimeout(to); return r.ok ? r.json() : null; }).catch(function () { clearTimeout(to); return null; })
      .then(function (j) { return holParse(j, y); });
  };
  var first = function () { return new Promise(function (res) { var left = HOL_SRC.length; HOL_SRC.forEach(function (_, i) { one(i).then(function (p) { if (p) res(p); else if (--left === 0) res(null); }); }); }); };
  HOL_PEND[y] = first().then(function (p) {
    delete HOL_PEND[y];
    if (p) { p.t = Date.now(); HOL[y] = p; try { localStorage.setItem(key, JSON.stringify(p)); } catch (e) {} return p; }
    return { ok: false }; // 這次沒抓到不記住，下次進來再試
  });
  return HOL_PEND[y];
}
function holInfo(ds) { var h = HOL[ds.slice(0, 4)]; if (!h || !h.ok) return null; return h; }
var HOLBASE = holInfo;
// 放假／補班的假別（兩個頁面共用）：順序＝補假、颱風假、彈性放假、彈性補班、補班、其他假別；「放假」是舊資料的名稱
var HT = {
  TYPES: ['補假', '颱風假', '彈性放假', '彈性補班', '補班', '其他假別'],
  isWork: function (t) { return t === '補班' || t === '彈性補班'; },
  bad: function (d) { return d.type === '其他假別' && !String(d.name || '').trim(); },
  page: function (submit, del, rows, today, wdName) {
    var h = '<form class="card" data-submit="' + submit + '"><h3 style="margin-top:0">🗓 新增放假／補班</h3><p class="muted" style="margin-top:0">政府的國定假日（月曆上的紅字）本來就會自動休息。這裡可以另外設定學校自己的日子：<b>補假、颱風假、彈性放假</b>＝休息日；<b>彈性補班、補班</b>＝要上班的日子（例如週六補班，或國定假日仍要上班）；都不是的選<b>其他假別</b>並填寫名稱。設定會蓋過政府的假日資料，<b>行事曆、課後班與寒暑假的排班表、點名接送、快速排班都會跟著用</b>。</p>' +
      '<div class="grid2">' + field('假別', 'type', '補假', { type: 'select', options: HT.TYPES, req: true }) + field('說明（選填）', 'note', '', { placeholder: '例如：校慶補休' }) + '</div>' +
      '<div data-holname style="display:none">' + field('假別名稱', 'name', '', { ph: '例如：停課、校外教學', max: 20 }).replace('</span>', '<em>*</em></span>') + '</div>' +
      '<div class="grid2">' + field('開始日期', 'from', today, { type: 'date', req: true }) + field('結束日期', 'to', today, { type: 'date', req: true }) + '</div>' +
      '<button class="btn" type="submit">新增</button></form>' +
      '<div class="sectitle">已設定的放假／補班（' + rows.length + ' 天）</div>';
    if (!rows.length) return h + emptyMsg('還沒有設定。');
    return h + '<div class="card scroll"><table class="tbl"><tr><th>日期</th><th>假別</th><th>說明</th><th>設定人</th><th></th></tr>' + rows.map(function (r) {
      return '<tr><td>' + esc(r.Date) + '（' + wdName(r.Date) + '）</td><td>' + (HT.isWork(r.Type) ? '<span class="badge ok">' + esc(r.Type) + '（上班）</span>' : '<span class="badge warn">' + esc(r.Type === '其他假別' ? '其他' : r.Type) + '</span>') + '</td><td>' + esc(r.Note || '') + '</td><td>' + esc(r.By || '') + '</td><td><button class="btn ghost sm" data-act="' + del + '" data-d="' + esc(r.Date) + '">取消</button></td></tr>';
    }).join('') + '</table></div>';
  }
};
document.addEventListener('change', function (e) {
  var t = e.target; if (!t || t.name !== 'type' || !t.form || !t.form.querySelector('[data-holname]')) return;
  var box = t.form.querySelector('[data-holname]'), inp = box.querySelector('input'), on = t.value === '其他假別';
  box.style.display = on ? '' : 'none'; inp.required = on; if (!on) inp.value = '';
});


function fmtDate(d) { var p = String(d).split('-'), w = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); return p[0] + '/' + p[1] + '/' + p[2] + '（' + WD[w] + '）'; }
function hm(s) { return s ? String(s).slice(11, 16) : ''; }
function monthOf(d) { return String(d).slice(0, 7); }
function monthRange(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7), last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return { from: m + '-01', to: m + '-' + (last < 10 ? '0' : '') + last }; }
function localToday() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
function csvCell(v) { v = String(v === undefined || v === null ? '' : v); if (/^[=+\-@\t\r]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = "'" + v; /* 以 = + - @ 開頭的文字，用 Excel 開會被當成公式執行，前面補一個 ' 擋掉 */ return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
function download(name, rows) {
  var text = '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
// ── 產生真正的 .xlsx（不需外部程式庫：手工組 zip，免壓縮）──
var CRC_T = null;
function crc32(b) { if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } } var c2 = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c2 = CRC_T[(c2 ^ b[i]) & 255] ^ (c2 >>> 8); return (c2 ^ 0xFFFFFFFF) >>> 0; }
function zipStore(files) {
  var enc = new TextEncoder(), parts = [], cd = [], off = 0;
  function u16(n) { return [n & 255, (n >> 8) & 255]; } function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
  files.forEach(function (f) {
    var nm = enc.encode(f.name), data = enc.encode(f.data), crc = crc32(data);
    var lh = [0x50, 0x4b, 3, 4].concat(u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0));
    parts.push(new Uint8Array(lh), nm, data);
    cd.push(new Uint8Array([0x50, 0x4b, 1, 2].concat(u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nm);
    off += lh.length + nm.length + data.length;
  });
  var cdSize = 0; cd.forEach(function (x) { cdSize += x.length; });
  var end = new Uint8Array([0x50, 0x4b, 5, 6].concat(u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(off), u16(0)));
  return new Blob(parts.concat(cd, [end]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
function xmlEsc(v) { return String(v === undefined || v === null ? '' : v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''); }
function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function sheetXml(rows, o) {
  o = o || {}; var hdr = o.hdr || 0, w0 = o.w0 || 0, w1 = o.w1 === undefined ? rows.length - 1 : o.w1; // hdr＝標題列（粗體）；w0～w1＝算欄寬的列
  var maxLen = []; rows.forEach(function (r, rIdx) { if (rIdx < w0 || rIdx > w1) return; r.forEach(function (v, i) { var l = 0; String(v === undefined || v === null ? '' : v).split('').forEach(function (ch) { l += ch.charCodeAt(0) > 255 ? 2 : 1; }); maxLen[i] = Math.max(maxLen[i] || 8, Math.min(l + 2, 50)); }); });
  var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">' + (hdr === 0 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews><cols>' + maxLen.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
  rows.forEach(function (r, ri) {
    x += '<row r="' + (ri + 1) + '">' + r.map(function (v, ci) {
      var ref = colName(ci) + (ri + 1), st = ri === hdr ? ' s="1"' : '';
      if (typeof v === 'number' && isFinite(v)) return '<c r="' + ref + '"' + st + '><v>' + v + '</v></c>';
      return '<c r="' + ref + '" t="inlineStr"' + st + '><is><t xml:space="preserve">' + xmlEsc(v) + '</t></is></c>';
    }).join('') + '</row>';
  });
  return x + '</sheetData><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
// sheets: [{ name, rows }]
function downloadXlsx(name, sheets) {
  var ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map(function (s, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>';
  var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + xmlEsc(s.name.replace(/[\\\/\?\*\[\]:]/g, '').slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>';
  var wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map(function (s, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE9C8"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  var files = [{ name: '[Content_Types].xml', data: ct }, { name: '_rels/.rels', data: rels }, { name: 'xl/workbook.xml', data: wb }, { name: 'xl/_rels/workbook.xml.rels', data: wbRels }, { name: 'xl/styles.xml', data: styles }];
  sheets.forEach(function (s, i) { files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s.rows, s.opt) }); });
  var a = document.createElement('a'); a.href = URL.createObjectURL(zipStore(files)); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
function chip(text, cls) { return '<span class="chip ' + (cls || '') + '">' + esc(text) + '</span>'; }
function stateChip(v) {
  if (v.State === '已簽到') { // 有簽退功能的：簽到、簽退要分開顯示，老師才看得出自己有沒有簽退
    if (!v.OutFrom) return chip('✅ 已簽到', 'st-在館');
    if (v.OutAt) return chip('✅ 已簽到・已簽退', 'st-在館');
    return v.canMakeupOut ? chip('⚠️ 已簽到・缺簽退', 'st-逾期') : chip('🕓 已簽到・尚未簽退', 'st-預約中');
  }
  if (/補打卡待核可/.test(v.State)) return chip('🕓 補打卡待核可', 'st-預約中');
  if (/被退回/.test(v.State)) return chip('⛔ 補打卡被退回', 'st-逾期');
  if (/^未簽到/.test(v.State)) return chip('⚠️ 未簽到', 'st-逾期');
  return '';
}

function make(K) {
  var st = { ov: null, people: null, sch: null, month: '', onlyMe: false, stu: null, rev: {}, me: '', stuErr: '', stuQ: '', rec: null, rf: null, rp: '', rs: '', adm: null, am: '', chips: [], achips: [], stuAdmQ: '', myFrom: '', myRows: null, room: '', aroom: '', rq: '', imp: null, rollDate: '', roll: null, rollErr: '', rollCls: '', rset: null, rsel: {}, rsRoom: '', rollRoom: null, rx: { from: '', to: '' } };
  var Q = function (a, p) { return A.api(K.id + '.' + a, p); };
  var C = function (a, p) { return A.call(K.id + '.' + a, p); };
  var me = function () { return A.S.user; }, cn = function (k) { var u = A.S.user; return !!(u && u.Can && u.Can.indexOf(k) >= 0); };
  var STAFF = ['records', 'shifts', 'stuadmin'];

  // ───────── 共用元件 ─────────
  var ABS = ['病假', '事假', '喪假']; // 沒來的：不用填接送
  function slotText(v) { return v.Slot + '（' + v.Open + (K.id === 'asc' ? ' 起簽到，' + v.End + ' 前；' + v.OutFrom + '～' + v.OutEnd + ' 簽退' : ' 起簽到，' + v.OutFrom + '～' + v.OutEnd + ' 簽退') + '）'; }
  function whoLine(v) {
    var m = me();
    if (v.SubName && v.original && !v.mine) return '<div class="meta">您已請 <b>' + esc(v.SubName) + '</b> 代課，這天不用到班</div>';
    if (v.SubName && v.mine) return '<div class="meta">代 <b>' + esc(v.Name) + '</b> 的班</div>';
    if (v.SubName) return '<div class="meta">' + esc(v.Name) + ' → 由 <b>' + esc(v.SubName) + '</b> 代課</div>';
    return '';
  }
  function shiftCard(v, today) {
    var b = '';
    if (v.canIn) b += '<button class="btn" data-act="sign" data-id="' + esc(v.ShiftID) + '" data-k="in">✍️ 簽到</button>';
    if (v.canOut) b += '<button class="btn" data-act="sign" data-id="' + esc(v.ShiftID) + '" data-k="out">🏁 簽退</button>';
    if (v.canMakeupIn) b += '<button class="btn ghost" data-act="makeup" data-id="' + esc(v.ShiftID) + '" data-k="in">📝 補打卡</button>';
    if (v.canMakeupOut) b += '<button class="btn ghost" data-act="makeup" data-id="' + esc(v.ShiftID) + '" data-k="out">📝 補簽退</button>';
    if (v.canSub && v.original && !v.SubName) b += '<button class="btn ghost" data-act="subOpen" data-id="' + esc(v.ShiftID) + '">🔁 找人代課</button>';
    if (v.canSub && v.SubName) b += '<button class="btn ghost" data-act="subCancel" data-id="' + esc(v.ShiftID) + '">取消代課</button>';
    var info = '';
    if (v.InAt) info += '<span class="muted">簽到 ' + esc(hm(v.InAt)) + (v.InMode === '補打卡' ? '（補打卡）' : '') + '</span> ';
    if (K.needOut && v.OutAt) info += '<span class="muted">簽退 ' + esc(hm(v.OutAt)) + (v.OutMode === '補打卡' ? '（補簽退）' : '') + '</span>';
    if (v.tooEarly) info += '<span class="muted">還沒到簽到時間（' + esc(v.Open) + ' 起）</span>';
    return '<div class="card" style="padding:14px 18px;margin-bottom:10px"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><b style="font-size:calc(18px*var(--fs,1))">' + esc(fmtDate(v.Date)) + '</b>' + chip(v.Slot) + (v.Room ? chip('🏫 ' + v.Room) : '') + stateChip(v) + '<span style="margin-left:auto">' + info + '</span></div>' +
      whoLine(v) + (b ? '<div class="row" style="margin-top:10px">' + b + '</div>' : '') + '</div>';
  }

  // ───────── 今日簽到 ─────────
  function viewToday() {
    var o = st.ov; if (!o) return emptyMsg('載入中…');
    var wins = K.id === 'asc' ? '課後班 ' + o.windows['1H'].open + ' 起才能簽到；1H 要在 ' + o.windows['1H'].end + ' 前、2H 要在 ' + o.windows['2H'].end + ' 前簽到，超過就要「補打卡」。下班（1H ' + (o.windows['1H'].off || o.windows['1H'].outFrom) + '、2H ' + (o.windows['2H'].off || o.windows['2H'].outFrom) + '）時要記得簽退' + (o.windows['2H'].off && o.windows['2H'].outFrom < o.windows['2H'].off ? '（1H ' + o.windows['1H'].outFrom + '、2H ' + o.windows['2H'].outFrom + ' 起就可以簽退，視為準時）' : '') + '，忘記請用「補簽退」。'
      : '上班日 ' + o.windows['全日'].open + ' 起可以簽到、' + o.windows['全日'].outFrom + ' 以後簽退；超過時間或忘記打卡，請用「補打卡」。';
    var mine = o.mine, t = mine.filter(function (v) { return v.Date === o.today; });
    var need = mine.filter(function (v) { return (v.Date < o.today || v.canMakeupOut) && (v.canMakeupIn || v.canMakeupOut || /被退回/.test(v.State)); });
    var h = '<div class="card"><h3 style="margin-top:0">📅 今天 ' + esc(fmtDate(o.today)) + '　現在 ' + esc(o.now) + '</h3><p class="muted" style="margin:0">' + esc(wins) + '</p></div>';
    h += '<div class="sectitle">今日排班</div>' + (t.length ? t.map(shiftCard).join('') : emptyMsg('今天沒有您的班'));
    if (need.length) h += '<div class="sectitle" style="color:#b9770e">需要補打卡的班（' + need.length + '）</div>' + need.map(shiftCard).join('');
    var rg = myRange(), L = myList(rg);
    h += '<div class="sectitle">我的排班（代課填寫）</div>' +
      '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><button class="btn ghost sm" data-act="myPrev" aria-label="前兩週">‹ 前兩週</button><input type="date" id="myfrom" value="' + esc(rg.from) + '" style="max-width:170px"><span class="muted">～ ' + esc(rg.to) + '</span><button class="btn ghost sm" data-act="myNext" aria-label="後兩週">後兩週 ›</button><button class="btn ghost sm" data-act="myToday">回到今天</button></div>' +
      '<div class="muted" style="margin:-4px 2px 8px">一次顯示 2 週，用上面的按鈕或日期切換。</div>' +
      (L ? (L.length ? L.map(shiftCard).join('') : emptyMsg('這兩週沒有排班')) : emptyMsg('載入中…'));
    return h;
  }
  function addD(ds, n) { var p = String(ds).split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)), z = function (x) { return (x < 10 ? '0' : '') + x; }; return d.getUTCFullYear() + '-' + z(d.getUTCMonth() + 1) + '-' + z(d.getUTCDate()); }
  function myRange() { var f = st.myFrom || (st.ov && st.ov.today) || localToday(); return { from: f, to: addD(f, 13) }; }
  function myList(rg) { // 近 30 天到 60 天後用首頁資料；超出就用 st.myRows（切換日期時才去查）
    if (st.myRows && st.myRows.from === rg.from) return st.myRows.rows;
    var o = st.ov; if (!o || rg.from < addD(o.today, -30) || rg.to > addD(o.today, 60)) return null;
    return o.mine.filter(function (v) { return v.Date >= rg.from && v.Date <= rg.to; });
  }
  async function loadMy() {
    var rg = myRange(); st.myRows = null; if (myList(rg)) return;
    var r = await Q('schedule', { from: rg.from, to: rg.to });
    st.myRows = { from: rg.from, rows: r.rows.filter(function (v) { return v.mine || v.original; }) };
  }

  // ───────── 排班表（唯讀） ─────────
  // 教室：以系統管理設定的清單為順序，另外加上資料裡出現過的
  function roomList(rows, extra) {
    var L = (extra || []).slice(); (rows || []).forEach(function (v) { if (v.Room && L.indexOf(v.Room) < 0) L.push(v.Room); }); return L;
  }
  function roomSel(id, cur, list) { return '<select id="' + id + '" style="max-width:180px"><option value="">全部教室</option>' + list.map(function (r) { return '<option' + (cur === r ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select>'; }
  function schRows() { // 排班表：依教室、「我的班表」篩選。我的班表 = 只留我上班那天、我所在教室的班（同教室的同事一起看得到）
    var rows = (st.sch && st.sch.rows) || [];
    if (st.room) rows = rows.filter(function (v) { return v.Room === st.room; });
    if (st.onlyMe) {
      var keys = {}; rows.forEach(function (v) { if (v.mine || v.original) keys[v.Date + '|' + (v.Room || '')] = 1; });
      rows = rows.filter(function (v) { return keys[v.Date + '|' + (v.Room || '')]; });
    }
    return rows;
  }
  function admRows() { var rows = (st.adm && st.adm.rows) || []; return st.aroom ? rows.filter(function (v) { return v.Room === st.aroom; }) : rows; }
  function viewSched() {
    if (!st.sch) return emptyMsg('載入中…');
    var h = '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><button class="btn ghost sm" data-act="smPrev" aria-label="上個月">‹</button><input type="month" id="schm" value="' + esc(st.month) + '" style="max-width:200px"><button class="btn ghost sm" data-act="smNext" aria-label="下個月">›</button><button class="btn ghost sm" data-act="smToday">回到本月</button>' + roomSel('schroom', st.room, roomList(st.sch.rows, st.sch.rooms)) + '<label class="row" style="gap:6px"><input type="checkbox" id="schmine"' + (st.onlyMe ? ' checked' : '') + '> 我的班表</label></div>';
    return h + calGrid(st.month, schRows(), 'sch');
  }


  // ── 點名板與接送紀錄 ──
  function dAdd(ds, n) { var p = ds.split('-'), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)); return t.getUTCFullYear() + '-' + (t.getUTCMonth() < 9 ? '0' : '') + (t.getUTCMonth() + 1) + '-' + (t.getUTCDate() < 10 ? '0' : '') + t.getUTCDate(); }
  function wdOf(ds) { var p = ds.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
  function isWorkday(ds) { var w = wdOf(ds); return (w >= 1 && w <= 5) || !!(st.ovr && st.ovr.work[ds] !== undefined); } // 週一到五，加上學校設定的補班日
  function mondayOf(ds) { var w = wdOf(ds); return dAdd(ds, w === 0 ? -6 : 1 - w); }
  async function loadRoll() {
    var today = localToday(), staff = cn('roster');
    if (!st.rollDate) st.rollDate = (!staff || isWorkday(today)) ? today : dAdd(mondayOf(today), 7);
    st.rollErr = '';
    try { var P = await Promise.all([Q('rollList', { date: st.rollDate }), holLoad(+st.rollDate.slice(0, 4)).catch(function () {})]); st.roll = P[0]; }
    catch (e) { st.roll = null; st.rollErr = e.message || '目前無法查看點名板'; }
    if (st.roll && st.rollRoom === null) st.rollRoom = st.roll.myRooms.length === 1 ? st.roll.myRooms[0] : ''; // 預設直接選好自己今天上班的教室（主任也一樣，想看全部再改選「全部教室」）；今天排了兩間教室的人則先顯示全部，自己的教室排最前面
  }
  function viewRoll() {
    if (st.rollErr) return '<div class="note">' + esc(st.rollErr) + '</div>';
    if (!st.roll) return emptyMsg('載入中…');
    var d = st.roll, staff = d.isStaff, mon = mondayOf(st.rollDate), bar = '';
    for (var i = 0; i < 7; i++) {
      var ds = dAdd(mon, i); if (i >= 5 && !isWorkday(ds)) continue; var hi = holInfo(ds), off = !!(hi && hi.off[ds] !== undefined), on = ds === st.rollDate, dis = !staff && ds !== d.today;
      bar += '<button class="btn sm' + (on ? '' : ' ghost') + '" data-act="rollDay" data-d="' + ds + '"' + (dis ? ' disabled' : '') + '>週' + WD[(i + 1) % 7] + ' ' + ds.slice(5).replace('-', '/') + (off ? '（放假）' : '') + (ds === d.today ? '・今天' : '') + '</button>';
    }
    if (!staff) { // 老師：只能選「自己有排班」的日期查看；不是今天就是唯讀
      bar = '<button class="btn sm" data-act="rollPick">📅 選擇日期</button><span><b>' + esc(fmtDate(st.rollDate)) + '</b>' + (st.rollDate === d.today ? '（今天）' : '') + '</span>' + (st.rollDate !== d.today ? '<button class="btn sm ghost" data-act="rollDay" data-d="' + d.today + '">回到今天</button>' : '');
    }
    var nav = staff ? '<button class="btn sm" data-act="rollPick">📅 選擇日期</button><button class="btn sm ghost" data-act="rollWeek" data-n="-1">‹ 上週</button><button class="btn sm ghost" data-act="rollWeek" data-n="0">本週</button><button class="btn sm ghost" data-act="rollWeek" data-n="1">下週 ›</button>' : '';
    var ro = d.readOnly ? '<div class="note" style="margin-bottom:10px">這是 ' + esc(fmtDate(st.rollDate)) + ' 您排班教室的學生名單，只能查看；點名要當天才能填。</div>' : '';
    var hi2 = holInfo(st.rollDate), offDay = hi2 && hi2.off[st.rollDate] !== undefined;
    return '<div class="muted" style="margin:0 2px 8px">這是學生個人資料，僅供當班使用，請勿外流。選擇後會自動儲存。</div><div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' + nav + (K.id === 'asc' && isWorkday(st.rollDate) && !d.readOnly ? '<button class="btn sm" data-act="tempOpen">＋ 臨托登記</button>' : '') + '</div><div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' + bar + '</div>' +
      ro + (offDay ? '<div class="note" style="margin-bottom:10px">這天是國定假日／休息日（' + esc(hi2.off[st.rollDate] || '放假') + '），一般不用點名。</div>' : '') +
      (!isWorkday(st.rollDate) ? '<div class="note" style="margin-bottom:10px">這天不是上班日（週一到週五或補班日），點名板不開放填寫。</div>' : '') +
      '<div id="rollsum" style="margin:0 2px 8px"></div><div id="rolltbl"></div>';
  }
  function rollNote(r) { var a = []; if (r.Freq) a.push(chip('常客', 'st-逾期')); if (r.LateCount) a.push('<span class="muted">超時 ' + r.LateCount + ' 次</span>'); if (r.Alert) a.push('<span class="muted">⚠ ' + esc(r.Alert) + '</span>'); return a.join(' '); }
  function renderRoll() {
    var box = $('#rolltbl'), sum = $('#rollsum'); if (!box || !st.roll) return;
    var d = st.roll, rows = d.rows, can = isWorkday(st.rollDate) && !d.readOnly;
    var cls = [], rms = []; rows.forEach(function (r) { if (cls.indexOf(r.Class) < 0) cls.push(r.Class); if (rms.indexOf(r.Room) < 0) rms.push(r.Room); });
    if (st.rollCls && cls.indexOf(st.rollCls) < 0) st.rollCls = ''; if (st.rollRoom && rms.indexOf(st.rollRoom) < 0) st.rollRoom = '';
    var show = rows.filter(function (r) { return (!st.rollCls || r.Class === st.rollCls) && (!st.rollRoom || r.Room === st.rollRoom); });
    var SL = d.status.concat(show.some(function (r) { return r.Status === '其他'; }) ? ['其他'] : []), stTxt = function (L) { var m = { '': 0 }, lt = 0; SL.forEach(function (x) { m[x] = 0; }); L.forEach(function (r) { m[r.Status] = (m[r.Status] || 0) + 1; if (r.Late === '是') lt++; }); return SL.map(function (x) { return x + ' <b>' + m[x] + '</b>'; }).join('・') + '・未點名 <b>' + m[''] + '</b>・超時接送 <b>' + lt + '</b>'; };
    sum.innerHTML = '<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><span>共 <b>' + show.length + '</b> 位：' + stTxt(show) + (function () { var t = show.filter(function (r) { return r.Temp; }); return t.length ? '・臨托 <b>' + t.length + '</b> 位共 <b>' + t.reduce(function (s, r) { return s + (r.Hours || 0); }, 0) + '</b> 小時' : ''; })() + '</span>' +
      (rms.length > 1 ? '<select id="rollroom" style="width:auto;min-height:40px"><option value="">全部教室</option>' + rms.map(function (c) { return '<option value="' + esc(c) + '"' + (c === st.rollRoom ? ' selected' : '') + '>' + esc(c || '（未分教室）') + '</option>'; }).join('') + '</select>' : '') +
      (cls.length > 1 ? '<select id="rollcls" style="width:auto;min-height:40px"><option value="">全部班級</option>' + cls.map(function (c) { return '<option' + (c === st.rollCls ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' : '') + '</div>';
    if (!rows.length) { box.innerHTML = emptyMsg(d.isStaff ? '點名名單還沒有學生，請到「🧒 點名名單」勾選參加的學生' : '點名名單還沒有學生，請洽後台管理員'); return; }
    var opt = function (list, v, ph) { return '<option value="">' + ph + '</option>' + list.map(function (x) { return '<option' + (x === v ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join(''); };
    var cnt = stTxt;
    // 排序：① 已到校但接送人還沒選 → ② 出席狀況還沒填 → ③ 其他（已完成、請假）；每一段裡面照班級清單的順序（server 給的順序）排
    var rank = {}, ri = 0; rows.forEach(function (r) { if (rank[r.Class] === undefined) rank[r.Class] = ri++; });
    var grp = function (r) { if (!r.Status) return 1; if (ABS.indexOf(r.Status) >= 0) return 2; return (!r.PickBy || (r.PickBy === '其他' && !r.PickOther)) ? 0 : 2; };
    // 看得到全部教室的人（主任、被授權的老師）：自己今天排班教室的學生，在每一段裡排最前面
    var myR = (d.isStaff && d.myRooms && d.myRooms.length) ? d.myRooms : [], isMine = function (r) { return myR.length > 0 && myR.indexOf(r.Room) >= 0; };
    var G = [[], [], []]; show.forEach(function (r) { G[grp(r)].push(r); });
    G.forEach(function (L) { L.sort(function (a, b) { return ((isMine(b) ? 1 : 0) - (isMine(a) ? 1 : 0)) || (rank[a.Class] - rank[b.Class]) || (rows.indexOf(a) - rows.indexOf(b)); }); });
    var GT = ['① 未接送：已到校，接送人還沒選', '② 還沒填出席狀況', '③ 已完成（含請假）'];
    // 全部學生合成一張表；裡面依班級（照「班級清單」的順序）分段，每段上面有一條分隔線與班級名稱、人數
    var sepRow = function (i, L) { return '<tr class="rl-sep' + (i < 2 ? ' rl-todo' : '') + '"><td colspan="6"><b>' + GT[i] + '</b><span class="muted">　' + L.length + ' 位</span></td></tr>'; };
    var rowHtml = function (r) {
      var k = esc(r.Key), off = ABS.indexOf(r.Status) >= 0, dis = !can || r._busy ? ' disabled' : '', ddis = dis || off ? ' disabled' : '';
      return '<tr' + (r.Late === '是' ? ' class="rl-late-row"' : '') + '><td data-l="教室">' + (isMine(r) ? '⭐ ' : '') + esc(r.Room || '—') + '</td><td data-l="姓名"><b>' + esc(r.Name) + '</b> <span class="muted">' + esc(r.Class) + '</span></td>' +
        '<td data-l="出席狀況"><select class="rl-st" data-k="' + k + '"' + dis + '>' + opt(r.Status === '其他' ? d.status.concat(['其他']) : d.status, r.Status, '（請選擇）') + '</select></td>' +
        '<td data-l="超時接送"><select class="rl-late" data-k="' + k + '"' + ddis + '>' + ['否', '是'].map(function (x) { return '<option' + (x === r.Late ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></td>' +
        '<td data-l="接送人"><select class="rl-by" data-k="' + k + '"' + ddis + '>' + opt(d.picks, r.PickBy, '（請選擇）') + '</select>' + (r.PickBy === '其他' ? '<input class="rl-oth' + (r.PickOther ? '' : ' need') + '" data-k="' + k + '" value="' + esc(r.PickOther) + '" maxlength="20" placeholder="是誰？（必填）"' + ddis + '>' : '') + '</td>' +
        '<td data-l="註記">' + (r.Temp ? chip('臨托 ' + r.Hours + 'h', 'st-預約中') + ' ' : '') + rollNote(r) + (r.Temp && can ? ' <button class="btn ghost sm" data-act="tempDel" data-k="' + k + '">移除</button>' : '') + '</td></tr>';
    };
    box.innerHTML = '<div class="card scroll" style="margin-bottom:12px"><table class="tbl rolltbl"><tr><th>教室</th><th>姓名</th><th>出席狀況</th><th>超時接送</th><th>接送人</th><th>註記</th></tr>' + G.map(function (L, i) { return L.length ? sepRow(i, L) + L.map(rowHtml).join('') : ''; }).join('') + '</table></div>';
  }
  async function rollSave(key, patch) {
    var row = (st.roll ? st.roll.rows : []).filter(function (r) { return r.Key === key; })[0]; if (!row || row._busy) return;
    var old = JSON.parse(JSON.stringify(row)); row._busy = true;
    if (patch.status !== undefined) row.Status = patch.status; if (patch.late !== undefined) row.Late = patch.late; if (patch.pickBy !== undefined) { row.PickBy = patch.pickBy; if (patch.pickBy !== '其他') row.PickOther = ''; } if (patch.pickOther !== undefined) row.PickOther = patch.pickOther;
    if (ABS.indexOf(row.Status) >= 0) { row.Late = '否'; row.PickBy = ''; row.PickOther = ''; }
    renderRoll();
    try { var r = await C('rollSave', Object.assign({ date: st.rollDate, key: key }, patch)); row.Status = r.Status; row.Late = r.Late; row.PickBy = r.PickBy; row.PickOther = r.PickOther; row.LateCount = r.LateCount; row.Freq = r.Freq; row.By = r.By; delete row._busy; }
    catch (e) { Object.keys(old).forEach(function (k) { row[k] = old[k]; }); delete row._busy; }
    renderRoll();
  }
  // 學校自己設定的放假／補班（被勾選開放「放假／補班」的人在「放假／補班」頁設定）會蓋過政府的國定假日資料
  function holInfo(ds) {
    var o = st.ovr, b = HOLBASE(ds);
    if (o && o.off[ds] !== undefined) { var f = {}; f[ds] = o.off[ds] || '放假'; return { ok: true, off: f, work: {}, school: true }; }
    if (o && o.work[ds] !== undefined) { var w = {}; w[ds] = o.work[ds] || '補班'; return { ok: true, off: {}, work: w, school: true }; }
    return b;
  }
  function canDay(u) { return !!u && !!u.Can && u.Can.indexOf('holidays') >= 0; }
  async function loadDays() {
    try { var r = await Q('dayList'); st.days = r.rows || []; } catch (e) { st.days = st.days || []; }
    st.ovr = { off: {}, work: {} };
    st.days.forEach(function (x) { (HT.isWork(x.Type) ? st.ovr.work : st.ovr.off)[x.Date] = x.Note || x.Type; });
    if (window.App.hol && window.App.hol.setSchool) window.App.hol.setSchool(st.days);
  }
  function wdName(ds) { return WD[new Date(ds + 'T00:00:00Z').getUTCDay()]; }
  function viewDayoff() {
    var rows = st.days || [], today = localToday();
    return HT.page('daySave', 'dayDel', rows, today, wdName);
  }
  function viewRollSet() {
    if (!st.rset) return emptyMsg('載入中…');
    var R = st.rset, rooms = R.rooms || [], by = {}, cls = [], inRoom = {}, rl = rooms.slice();
    R.students.forEach(function (x) { if (!by[x.Class]) { by[x.Class] = []; cls.push(x.Class); } by[x.Class].push(x); if (x.In) { (inRoom[x.Room] = inRoom[x.Room] || []).push(x); if (rl.indexOf(x.Room) < 0) rl.push(x.Room); } });
    var roomSel = rooms.length ? '<select id="rsroom" style="width:auto;min-height:44px">' + rooms.map(function (r) { return '<option' + (r === st.rsRoom ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select>' : '<input id="rsroomtxt" value="' + esc(st.rsRoom) + '" placeholder="輸入教室名稱" maxlength="30" style="width:12em"><span class="muted"> 建議先到「系統管理」設定教室清單</span>';
    var pick = '<div class="card"><h3>' + esc(K.name) + '：分班</h3><p class="muted" style="margin-top:0">做法：① 選教室　② 勾選在這間教室上課的小朋友　③ 按「加入」。每間教室重複一次即可。已經分到教室的小朋友會變灰色，要換教室請先在下方「目前分班」把他移出。週一到週五每天都會自動出現在「🧒 點名接送」，國定假日當天頁面會提醒放假。</p>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><b>教室：</b>' + roomSel + '<button type="button" class="btn sm ghost" data-act="rsAll" data-v="1">全部勾選</button><button type="button" class="btn sm ghost" data-act="rsAll" data-v="0">全部取消</button><span id="rscount" class="muted"></span></div>' +
      (cls.length ? cls.map(function (c) { return '<div style="margin:0 0 12px"><label style="display:flex;gap:8px;align-items:center;font-weight:800"><input type="checkbox" class="rs-all" data-c="' + esc(c) + '" style="width:auto;min-height:0"> ' + esc(c) + '（' + by[c].length + ' 位）</label><div class="row" style="gap:6px 14px;flex-wrap:wrap;margin:6px 0 0 26px">' + by[c].map(function (x) { return '<label style="display:flex;gap:6px;align-items:center' + (x.In ? ';opacity:.5' : '') + '"><input type="checkbox" class="rs-one" data-c="' + esc(c) + '" data-k="' + esc(x.Key) + '"' + (x.In ? ' disabled' : (st.rsel[x.Key] ? ' checked' : '')) + ' style="width:auto;min-height:0"> ' + esc(x.Name) + (x.In ? '<small class="muted">（' + esc(x.Room || '未分教室') + '）</small>' : '') + '</label>'; }).join('') + '</div></div>'; }).join('') : emptyMsg('學生名冊還沒有資料，請先到「🗂 學生名冊」匯入')) +
      '<button class="btn" id="rsaddbtn" data-act="rsAdd">加入教室</button></div>';
    var cur = '<div class="card"><h3>目前分班</h3>' + (rl.length ? rl.map(function (r) {
      var L = inRoom[r] || [];
      return '<div style="margin:0 0 14px"><div class="row" style="gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap"><b>' + esc(r || '未分教室') + '（' + L.length + ' 位）</b>' + (L.length ? '<button type="button" class="btn sm ghost" data-act="rsRemoveRoom" data-r="' + esc(r) + '">全部移出</button>' : '') + '</div>' +
        (L.length ? '<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:6px">' + L.map(function (x) { return '<span class="chip">' + esc(x.Class) + ' ' + esc(x.Name) + ' <button type="button" class="btn link" data-act="rsRemove" data-k="' + esc(x.Key) + '" title="移出" aria-label="移出' + esc(x.Name) + '">✕</button></span>'; }).join('') + '</div>' : '<div class="muted" style="margin-top:4px">還沒有學生</div>') + '</div>';
    }).join('') : '<div class="muted">還沒有分班</div>') + '</div>';
    return pick + cur +
      (me().Role <= 1 ? '<div class="card"><h3>匯出與學期結算</h3><p class="muted" style="margin-top:0">「常客」＝超時接送累積 ' + (st.roll ? st.roll.freqN : 5) + ' 次以上，整學期累積。學期結束後請先匯出，再清除紀錄讓次數歸零。</p><div class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="f" style="margin:0"><span>從</span><input type="date" id="rxf" value="' + esc(st.rx.from) + '"></label><label class="f" style="margin:0"><span>到</span><input type="date" id="rxt" value="' + esc(st.rx.to) + '"></label><button class="btn ghost" data-act="rsExport">⬇ 匯出 Excel</button>' + (K.id === 'asc' ? '<button class="btn ghost" data-act="tempExport">⬇ 匯出臨托學生（Excel）</button>' : '') + '<button class="btn ghost" data-act="rsClear" style="color:var(--rose)">學期結算：清除紀錄</button></div></div>' : '');
  }
  function updRollSet() { var n = Object.keys(st.rsel).filter(function (k) { return st.rsel[k]; }).length, e = $('#rscount'), bt = $('#rsaddbtn'); if (e) e.textContent = '已勾選 ' + n + ' 位'; if (bt) bt.textContent = n ? '加入教室（' + n + ' 位）' : '加入教室'; document.querySelectorAll('.rs-all').forEach(function (a) { var l = document.querySelectorAll('.rs-one:not([disabled])[data-c="' + a.dataset.c + '"]'), c = 0; l.forEach(function (x) { if (x.checked) c++; }); a.checked = l.length > 0 && c === l.length; a.indeterminate = c > 0 && c < l.length; }); }
  function renderRollSet() { A.renderView(); }
  function viewStu() {
    if (st.stuErr) return '<div class="card"><h3 style="margin-top:0">🔒 目前無法查看</h3><p class="muted" style="margin:0">' + esc(st.stuErr) + '</p></div>';
    if (!st.stu) return emptyMsg('載入中…');
    return '<div class="muted" style="margin:0 2px 8px">這是學生個人資料，僅供當班與緊急聯絡使用。電話預設遮住，按「顯示電話」才看得到，每次顯示都會留下紀錄，請勿截圖外流。</div><div class="toolbar"><input id="stuq" type="search" placeholder="搜尋學生、家長、班級" value="' + esc(st.stuQ) + '"></div><div id="stulist"></div>';
  }
  function stamp() { var d = new Date(), z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); }
  var wmTimer = null;
  // 顯示出來的電話超過 2 分鐘、或離開這一頁，就自動遮回去
  function updWm() {
    var has = Object.keys(st.rev).length > 0;
    if (!has) { if (wmTimer) { clearInterval(wmTimer); wmTimer = null; } return; }
    if (!wmTimer) wmTimer = setInterval(function () { var now = Date.now(); Object.keys(st.rev).forEach(function (k) { if (now - st.rev[k].t > 120000) delete st.rev[k]; }); if (!document.getElementById('stulist')) st.rev = {}; else renderStuList(); updWm(); }, 3000);
  }
  function renderStuList() {
    var l = $('#stulist'); if (!l || !st.stu) return; var q = st.stuQ.trim().toLowerCase();
    var rows = st.stu.filter(function (r) { return !q || [r.Class, r.Name, r.Father, r.Mother, r.Alert, r.Note].join(' ').toLowerCase().indexOf(q) >= 0; });
    if (!rows.length) { l.innerHTML = emptyMsg(st.stu.length ? '找不到符合的學生' : '名冊還沒有資料，請後台管理員先匯入'); return; }
    var by = {}, cls = []; rows.forEach(function (r) { if (!by[r.Class]) { by[r.Class] = []; cls.push(r.Class); } by[r.Class].push(r); });
    l.innerHTML = cls.map(function (c) {
      return '<div class="card" style="padding:14px 18px;margin-bottom:10px"><b style="font-size:calc(17px*var(--fs,1))">' + esc(c) + '</b><span class="muted">　' + by[c].length + ' 位</span><div class="scroll"><table class="tbl stutbl" style="margin-top:8px"><colgroup><col style="width:17%"><col style="width:20%"><col style="width:20%"><col style="width:25%"><col style="width:18%"></colgroup><tr><th>學生</th><th>父親</th><th>母親</th><th>其他聯絡方式</th><th>備註</th></tr>' + by[c].map(function (r) {
        var rv = st.rev[r.StuID] ? st.rev[r.StuID].row : null, S0 = rv || r;
        var tel = function (p) { return p ? (rv ? '<a href="tel:' + esc(p.replace(/[^0-9+]/g, '')) + '">' + esc(p) + '</a>' : '<span class="muted">' + esc(p) + '</span>') : ''; };
        var who = function (n, p) { return (n ? '<div><b>' + esc(n) + '</b></div>' : '') + (p ? tel(p) : (n ? '' : '<span class="muted">—</span>')); };
        var alert = r.Alert ? '<div style="margin-top:4px;background:#fff3cd;border:1px solid #f0c36d;border-radius:8px;padding:4px 8px;font-weight:700">⚠️ ' + esc(r.Alert) + '</div>' : '';
        var btn = '<div style="margin-top:6px"><button class="btn ghost sm" data-act="' + (rv ? 'stuHide' : 'stuShow') + '" data-id="' + esc(r.StuID) + '">' + (rv ? '🙈 隱藏電話' : '👁 顯示電話') + '</button></div>';
        var mk = function (h) { return h && rv ? h + '<div class="stumark">🔒 ' + esc(st.me) + '　' + esc(st.rev[r.StuID].at) + ' 查看，請勿外流</div>' : h; };
        return '<tr><td><b>' + esc(r.Name) + '</b>' + alert + btn + '</td><td>' + mk(who(S0.Father, S0.FatherPhone)) + '</td><td>' + mk(who(S0.Mother, S0.MotherPhone)) + '</td><td>' + mk(esc(S0.Other)) + '</td><td>' + esc(r.Note) + '</td></tr>';
      }).join('') + '</table></div></div>';
    }).join('');
  }

  // ───────── 後台：排班管理 ─────────
  function peopleOpts(aide) { return (st.people || []).map(function (p) { return '<option value="' + esc(p.Name) + '">' + esc(p.Class || '') + '</option>'; }).join(''); }
  function viewShifts() {
    var slots = K.slots.length > 1 ? field('時段', 'slot', K.slots[0], { type: 'select', options: K.slots, req: true }) : '<input type="hidden" name="slot" value="' + esc(K.slots[0]) + '">';
    var today = localToday();
    var rooms = roomList(st.adm ? st.adm.rows : [], st.adm ? st.adm.rooms : []);
    var roomF = rooms.length ? '<label class="f"><span>教室<em>*</em></span><select name="room" required><option value="">請選擇</option>' + rooms.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select></label>' : field('教室', 'room', '', { req: true, max: 30, hint: '建議先到「系統管理」設定教室清單，之後就能用選的' });
    var h = '<datalist id="dl-duty">' + peopleOpts(false) + '</datalist><datalist id="dl-aide">' + peopleOpts(true) + '</datalist>' +
      '<div class="sectitle" style="margin-top:0">📅 本月排班日曆</div>' + calView() +
      '<div class="sectitle">新增排班</div>' +
      '<form class="card" data-submit="shiftAdd"><h3 style="margin-top:0">➕ 快速排班</h3><p class="muted" style="margin-top:0">選日期範圍、星期、時段、教室，再加入老師與學助，按一次就排好整段時間。同一個人同一天只會排一次，遇到國定假日（月曆上的紅字）會自動休息、不排班。同一天只排一天，起訖填同一天即可。</p>' +
      '<div class="grid2">' + field('開始日期', 'from', today, { type: 'date', req: true }) + field('結束日期', 'to', today, { type: 'date', req: true }) + '</div>' +
      '<div class="f"><span>星期</span><div class="row" style="gap:12px">' + [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<label class="row" style="gap:4px"><input type="checkbox" name="wd" value="' + d + '"' + (d >= 1 && d <= 5 ? ' checked' : '') + '> ' + WD[d] + '</label>'; }).join('') + '</div></div>' +
      slots +
      roomF +
      '<div class="f"><span>老師<em>*</em>（輸入姓名後按「加入」，可加多位）</span><div class="row"><input id="dpin" list="dl-duty" placeholder="例如：陳" autocomplete="off" style="flex:1"><button type="button" class="btn ghost" data-act="chipAdd" data-g="t">加入</button></div><div id="chips" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">' + chipsHtml('t') + '</div></div>' +
      '<div class="f"><span>學助（選填）</span><div class="row"><input id="dpin2" list="dl-aide" placeholder="例如：陳" autocomplete="off" style="flex:1"><button type="button" class="btn ghost" data-act="chipAdd" data-g="a">加入</button></div><div id="achips" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">' + chipsHtml('a') + '</div></div>' +
      field('備註（選填）', 'note', '', { max: 100 }) + '<button class="btn">排班</button></form>' +
      '<form class="card" data-submit="shiftImport"><h3 style="margin-top:0">📋 貼上排班表</h3><p class="muted" style="margin-top:0">從 Excel 複製貼上，每行一筆：<b>' + (K.id === 'asc' ? '日期　時段　教室　姓名　職稱' : '日期　教室　姓名　職稱') + '</b>。例如 <code>' + (K.id === 'asc' ? '2026/12/14　1H　A教室　湯茱迪　教師' : '2026/12/14　A教室　湯茱迪　教師') + '</code>。職稱填<b>教師</b>或<b>學助</b>（可以不填；有填的話，會和「人員」名單裡的職稱核對，對不上就不匯入，避免把學助排成老師）。姓名若還沒有帳號，會先登記成「姓名(未綁)」，帳號建好再到下方按「綁定帳號」；日期、時段、教室有錯的那一行，會整批不匯入。</p><label class="f"><textarea name="paste" rows="6" placeholder="貼在這裡"></textarea></label><button class="btn">匯入</button></form>' +
      '<div class="card"><h3 style="margin-top:0">🔗 綁定帳號</h3><p class="muted" style="margin-top:0">貼上排班時，還沒有帳號的人會先登記成「姓名(未綁)」，這種班不能簽到、不算薪資。老師的帳號建好後，按這裡就會依<b>帳號姓名（全名完全相同）</b>綁定，綁定前會先預覽。</p><button type="button" class="btn" data-act="bindOpen">🔗 檢查並綁定</button></div>' +
      (me().Role === 0 ? '<form class="card" data-submit="roomRen"><h3 style="margin-top:0">🏫 教室更名</h3><p class="muted" style="margin-top:0">改教室名稱時用這裡：已排的班、點名名單裡的舊名稱會一起改成新名稱，「教室清單」設定也會同步。按下後會先告訴您影響幾筆，確認才會改。</p><div class="grid2"><label class="f"><span>要更名的教室</span><select name="from" required><option value="">請選擇</option>' + rooms.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select></label>' + field('新名稱', 'to', '', { req: true, max: 30 }) + '</div><button class="btn">預覽並更名</button></form>' : '') +
      '<div class="sectitle">已排的班（可勾選刪除）</div>' + admList();
    return h;
  }
  function chipsHtml(g) { var L = g === 'a' ? st.achips : st.chips; return L.length ? L.map(function (c, i) { return '<span class="chip">' + esc(c.Name) + ' <button type="button" class="btn link" style="padding:0 0 0 4px" data-act="chipDel" data-g="' + g + '" data-i="' + i + '">✕</button></span>'; }).join('') : '<span class="muted">還沒有加入</span>'; }
  // ───────── 後台：本月排班日曆 ─────────
  function shiftMonth(m, d) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + d; var dt = new Date(Date.UTC(y, mo, 1)); return dt.getUTCFullYear() + '-' + ('0' + (dt.getUTCMonth() + 1)).slice(-2); }
  function calView() {
    var m = st.am, rows = st.adm ? st.adm.rows : null;
    var head = '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><button class="btn ghost sm" data-act="amPrev" aria-label="上個月">‹</button><input type="month" id="admm" value="' + esc(m) + '" style="max-width:200px"><button class="btn ghost sm" data-act="amNext" aria-label="下個月">›</button><button class="btn ghost sm" data-act="amToday">回到本月</button>' + (rows ? roomSel('admroom', st.aroom, roomList(rows, st.adm.rooms)) : '') + '</div>';
    if (!rows) return head + emptyMsg('載入中…');
    return head + calGrid(m, admRows(), 'adm');
  }
  // 月曆：每天分「老師」「學助」兩排（人數不限，會自動換行）；有排班的那天，學助那排一定保留，沒人就顯示「—」
  var AIDE = '學助';
  function isAide(uid) { return String(uid).indexOf('未綁助:') === 0 || !!(st.pmap && st.pmap[uid]); }
  function calGrid(m, rows, src) {
    var today = localToday(), by = {}, RL = ((src === 'sch' ? st.sch : st.adm) || {}).rooms || []; rows.forEach(function (v) { (by[v.Date] = by[v.Date] || []).push(v); });
    var first = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1)).getUTCDay(), days = +monthRange(m).to.slice(8, 10), cells = '';
    var nm = function (v) {
      var who = v.SubName ? v.SubName + '(代)' : v.Name, mark = v.State === '已簽到' ? (!v.OutFrom ? ' ✅' : v.OutAt ? ' ✅已簽退' : v.canMakeupOut ? ' ⚠️缺簽退' : ' 🕓未簽退') : /^未簽到/.test(v.State || '') ? ' ⚠️' : '', me = v.mine || v.original;
      return '<span class="cal-n' + (me ? ' cal-me' : '') + '">' + esc(who) + mark + '</span>';
    };
    for (var i = 0; i < first; i++) cells += '<div class="cal-c cal-x"></div>';
    for (var d = 1; d <= days; d++) {
      var ds = m + '-' + (d < 10 ? '0' : '') + d, list = by[ds] || [], wd = (first + d - 1) % 7, body = '', hi = holInfo(ds), off = hi ? (hi.off[ds] !== undefined) : (wd === 0 || wd === 6), hname = hi ? (hi.off[ds] || '') : '', wk = hi && hi.work[ds] !== undefined;
      if (list.length) K.slots.forEach(function (sl) {
        var Ls = list.filter(function (v) { return v.Slot === sl; }), rs = []; if (!Ls.length) return;
        Ls.forEach(function (v) { var r = v.Room || ''; if (rs.indexOf(r) < 0) rs.push(r); });
        rs.sort(function (a, b) { var ia = RL.indexOf(a), ib = RL.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || (a < b ? -1 : a > b ? 1 : 0); });
        rs.forEach(function (r) {
          var L = Ls.filter(function (v) { return (v.Room || '') === r; }), t = L.filter(function (v) { return !isAide(v.UserID); }), a = L.filter(function (v) { return isAide(v.UserID); }), lab = [K.slots.length > 1 ? sl : '', r].filter(Boolean).join(' ');
          body += '<div class="cal-s">' + (lab ? '<b class="cal-sl">' + esc(lab) + '</b>' : '') +
            '<div class="cal-r"><i>師</i><div>' + (t.length ? t.map(nm).join('') : '<span class="muted">—</span>') + '</div></div>' +
            '<div class="cal-r cal-a"><i>助</i><div>' + (a.length ? a.map(nm).join('') : '<span class="muted">—</span>') + '</div></div></div>';
        });
      });
      cells += '<div class="cal-c' + (off ? ' cal-off' : '') + (ds === today ? ' cal-today' : '') + (list.length ? ' cal-has" data-act="calDay" data-src="' + src + '" data-d="' + ds : '') + '"><div class="cal-d">' + d + (hname ? ' <span class="cal-hn">' + esc(hname) + '</span>' : '') + (wk ? ' <span class="cal-wk">補班</span>' : '') + '</div>' + body + '</div>';
    }
    var people = {}; rows.forEach(function (v) { people[v.SubName || v.Name] = 1; });
    return '<div class="cal-wrap"><div class="cal">' + WD.map(function (w, i) { return '<div class="cal-h' + (i === 0 || i === 6 ? ' cal-hw' : '') + '">' + w + '</div>'; }).join('') + cells + '</div></div>' +
      '<div class="muted" style="margin:8px 2px 0;font-size:calc(13px*var(--fs,1))">' + (holInfo(m + '-01') ? '<span class="cal-redtxt">紅色</span>是政府公告的國定假日與休息日（資料來源：行政院人事行政總處辦公日曆），「補班」是週末要上班的日子。<br>' : '<span class="cal-redtxt">⚠️ 暫時抓不到政府公告的假日資料，目前只把週六、日標成紅色；國定假日請自行留意。</span><br>') + '這個月共 ' + rows.length + ' 筆班、' + Object.keys(people).length + ' 位人員。「師」是老師，「助」是班級為「' + AIDE + '」的人；點有班的那一天可看詳細。' + (src === 'sch' ? '<b>綠色粗體</b>是您的班。' : '') + '✅ 已簽到，⚠️ 已過時間未簽到，「（代）」是代課。</div>';
  }
  function admList() {
    if (!st.adm) return emptyMsg('載入中…');
    var rows = admRows();
    var head = '<div class="toolbar"><button class="btn ghost" data-act="selAll">☑️ 全選／取消全選</button><button class="btn ghost" data-act="delSel">🗑 刪除勾選的班</button></div>';
    if (!rows.length) return head + emptyMsg('這個月沒有排班');
    return head + '<div class="card scroll"><table class="tbl"><tr><th></th><th>日期</th><th>時段</th><th>教室</th><th>人員</th><th>狀態</th></tr>' + rows.map(function (v) {
      return '<tr><td><input type="checkbox" class="selshift" value="' + esc(v.ShiftID) + '"></td><td>' + esc(fmtDate(v.Date)) + '</td><td>' + esc(v.Slot) + '</td><td>' + esc(v.Room) + '</td><td>' + (v.SubName ? esc(v.SubName) + '(代)<div class="meta">原排班：' + esc(v.Name) + '</div>' : esc(v.Name)) + '</td><td>' + stateChip(v) + '</td></tr>';
    }).join('') + '</table></div>';
  }

  // ───────── 後台：簽到紀錄 ─────────
  function isStaffU() { return me().Role <= 1; }
  function recQ() { return (st.rq || '').trim().toLowerCase(); }
  function recSummary() { var q = recQ(); return st.rec.summary.filter(function (x) { return !q || x.Name.toLowerCase().indexOf(q) >= 0; }); }
  function viewRecords() {
    var f = st.rf, r = st.rec, staff = !!(r && r.isStaff), canRev = !!(r && r.canReview);
    var h = '<div class="rectool"><div class="rt-d"><input type="date" id="rff" value="' + esc(f.from) + '"><input type="date" id="rft" value="' + esc(f.to) + '"></div><div class="rt-b"><button class="btn sm" data-act="recGo">查詢</button><button class="btn ghost sm" data-act="recMonth" data-n="0">本月</button><button class="btn ghost sm" data-act="recMonth" data-n="-1">上個月</button><button class="btn sm" data-act="recXlsx">⬇ 簽到記錄</button>' + (staff ? '<button class="btn ghost sm" data-act="recConfirm">📝 簽到確認表（EXCEL）</button>' : '') + ((r && r.canPayroll) ? '<button class="btn ghost sm" data-act="payroll">💰 計算薪資</button>' : '') + '</div></div>';
    if (!r) return h + emptyMsg('載入中…');
    if (!staff) h += '<div class="muted" style="margin:0 2px 8px">這裡只會顯示您自己的簽到紀錄。</div>';
    var pend = canRev ? r.rows.filter(function (x) { return x.Review === '待核可'; }) : [];
    if (pend.length) h += '<div class="card" style="border-color:#f0c36d"><h3 style="margin-top:0">🕓 待核可的補打卡（' + pend.length + '）</h3>' + pend.map(function (x) {
      return '<div style="padding:8px 0;border-top:1px solid #eee"><b>' + esc(x.SignerName) + '</b>　' + esc(fmtDate(x.Date)) + ' ' + esc(x.Slot) + '<div class="meta">' + (x.InMode === '補打卡' ? '補打卡：' + esc(x.InReason) : '') + (x.OutMode === '補打卡' ? ' 補簽退：' + esc(x.OutReason) : '') + '</div><div class="row" style="margin-top:6px"><button class="btn sm" data-act="review" data-id="' + esc(x.SignID) + '" data-d="核可">核可</button><button class="btn ghost sm" data-act="review" data-id="' + esc(x.SignID) + '" data-d="退回">退回</button></div></div>';
    }).join('') + '</div>';
    if (staff) h += '<div class="toolbar"><input id="rsearch" type="search" placeholder="搜尋人員姓名（只看部分人的時數）" value="' + esc(st.rq) + '"></div>';
    h += '<div class="sectitle">' + (staff ? '統計' : '我的統計') + '（' + esc(r.from) + ' ～ ' + esc(r.to) + '）</div><div id="recsum"></div>';
    h += '<div class="sectitle">明細</div><div class="toolbar"><select id="rfs"><option value="">全部狀態</option>' + ['已簽到', '補打卡', '未簽到', '缺簽退'].map(function (n) { return '<option' + (st.rs === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></div><div id="reclist"></div>';
    if (staff && st.fails) h += failsView();
    return h;
  }
  function renderRecSum() {
    var l = $('#recsum'); if (!l || !st.rec) return; var r = st.rec, L = recSummary();
    l.innerHTML = L.length ? '<div class="card scroll"><table class="tbl"><tr><th>人員</th><th>應簽到</th><th>已簽到</th><th>補打卡</th><th>未簽到</th>' + (K.id === 'vac' ? '<th>晚到</th>' : '') + (K.needOut ? '<th>缺簽退</th>' : '') + '</tr>' + L.map(function (s) {
      if (s.noShift) return '<tr><td><b>' + esc(s.Name) + '</b></td><td colspan="' + (K.id === 'vac' ? 6 : 5) + '" class="meta">期間沒有排班</td></tr>';
      return '<tr><td><b>' + esc(s.Name) + '</b></td><td>' + s.total + '</td><td>' + s.signed + '</td><td>' + s.makeup + '</td><td' + (s.missed ? ' style="color:#c0392b;font-weight:800"' : '') + '>' + s.missed + '</td>' + (K.id === 'vac' ? '<td>' + s.late + '</td>' : '') + (K.needOut ? '<td' + (s.noOut ? ' style="color:#c0392b;font-weight:800"' : '') + '>' + (s.noOut || 0) + '</td>' : '') + '</tr>';
    }).join('') + '</table></div>' : emptyMsg(r.summary.length ? '找不到符合的人員' : '這段期間沒有排班');
  }
  // 課後班：下班前幾分鐘內簽退視為準時（後台還沒更新時不會傳回，就不顯示）
  function offEarly() { var n = K.id === 'asc' && st.rec ? Number(st.rec.offEarly) : 0; return n > 0 ? n : 0; }
  function recFiltered() { var q = recQ(); return st.rec.rows.filter(function (x) { return (!q || x.SignerName.toLowerCase().indexOf(q) >= 0 || x.Name.toLowerCase().indexOf(q) >= 0) && (!st.rs || x.State.indexOf(st.rs) >= 0 || (st.rs === '補打卡' && (x.InMode === '補打卡' || x.OutMode === '補打卡'))); }); }
  function failsView() {
    var L = st.fails || [];
    return '<div class="sectitle">簽到失敗紀錄（只保留 14 天）</div>' + (L.length ? '<div class="card scroll"><table class="tbl"><tr><th>時間</th><th>人員</th><th>項目</th><th>原因</th></tr>' + L.map(function (x) {
      return '<tr><td>' + esc(String(x.At).slice(5, 16)) + '</td><td><b>' + esc(x.Name) + '</b></td><td>' + esc(x.Kind) + '</td><td>' + esc(x.Reason) + '</td></tr>';
    }).join('') + '</table></div>' : emptyMsg('近 14 天沒有簽到失敗的紀錄')) + '<p class="meta">「擋下」模式下，不在學校範圍等原因簽到失敗的嘗試會記在這裡。</p>';
  }
  function renderRecList() {
    renderRecSum();
    var l = $('#reclist'); if (!l || !st.rec) return; var rows = recFiltered();
    l.innerHTML = rows.length ? '<div class="card scroll"><table class="tbl"><tr><th>日期</th><th>時段</th><th>教室</th><th>排班</th><th>實際簽到者</th><th>簽到</th>' + (K.needOut ? '<th>簽退</th>' : '') + '<th>狀態</th></tr>' + rows.map(function (x) {
      return '<tr><td>' + esc(fmtDate(x.Date)) + '</td><td>' + esc(x.Slot) + '</td><td>' + esc(x.Room) + '</td><td>' + esc(x.Name) + '</td><td>' + esc(x.SignerName) + (x.SubName ? '<div class="meta">代課</div>' : '') + '</td><td>' + esc(hm(x.InAt)) + (x.InMode === '補打卡' ? '<div class="meta">補打卡：' + esc(x.InReason) + '</div>' : '') + (x.Late ? '<div class="meta" style="color:#b9770e">晚到</div>' : '') + geoNote(x.GeoIn) + '</td>' + (K.needOut ? '<td>' + esc(hm(x.OutAt)) + (x.OutMode === '補打卡' ? '<div class="meta">補簽退：' + esc(x.OutReason) + '</div>' : '') + geoNote(x.GeoOut) + '</td>' : '') + '<td>' + esc(K.needOut && x.State === '已簽到' && x.OutAt ? '已簽到・已簽退' : x.State) + '</td></tr>';
    }).join('') + '</table></div>' : emptyMsg('沒有符合的紀錄');
  }

  // ───────── 後台：學生名冊 ─────────
  var HMAP = { '班級': 'Class', '學生姓名': 'Name', '姓名': 'Name', '學生': 'Name', '父親姓名': 'Father', '父姓名': 'Father', '父親': 'Father', '父': 'Father', '父親電話': 'FatherPhone', '父電話': 'FatherPhone', '父親手機': 'FatherPhone',
    '母親姓名': 'Mother', '母姓名': 'Mother', '母親': 'Mother', '母': 'Mother', '母親電話': 'MotherPhone', '母電話': 'MotherPhone', '母親手機': 'MotherPhone', '其他聯絡方式': 'Other', '其他聯絡': 'Other', '其他': 'Other',
    '注意事項': 'Alert', '注意事項（過敏、特殊要求等）': 'Alert', '特別注意': 'Alert', '備註': 'Note' };
  function viewStuAdm() {
    var h = '<form class="card" data-submit="stuImport"><h3 style="margin-top:0">📥 匯入學生名冊</h3><p class="muted" style="margin-top:0">請整理成 Excel 後另存為 CSV（第一列是欄位名稱）：<b>班級、學生姓名、父親姓名、父親電話、母親姓名、母親電話、其他聯絡方式、注意事項、備註</b>（欄位順序可以不同，系統依欄位名稱對應）。「課後班」和「寒暑假簽到」共用同一份名冊。</p>' +
      '<div class="row" style="margin-bottom:10px"><button type="button" class="btn ghost sm" data-act="stuTpl">⬇ 下載範本</button><input type="file" id="stufile" accept=".xlsx,.csv,.txt"></div>' +
      '<label class="f"><span>或把內容貼在這裡</span><textarea id="stutext" name="text" rows="5"></textarea></label><div class="muted" id="stuprev" style="margin-bottom:10px"></div>' +
      '<div class="row" style="margin-bottom:10px"><label class="row" style="gap:6px"><input type="radio" name="mode" value="replace" checked> 取代整份名冊</label><label class="row" style="gap:6px"><input type="radio" name="mode" value="append"> 接在現有名冊後面</label></div><button class="btn" id="stuimpbtn" disabled>匯入</button></form>';
    h += '<div class="sectitle">目前名冊（' + (st.stu ? st.stu.length : 0) + ' 位）</div><div class="toolbar"><input id="stuaq" type="search" placeholder="搜尋學生、家長、班級" value="' + esc(st.stuAdmQ) + '"><button class="btn" data-act="stuNew">＋ 新增學生</button></div><div id="stuadmlist"></div>';
    return h;
  }
  function renderStuAdm() {
    var l = $('#stuadmlist'); if (!l || !st.stu) return; var q = st.stuAdmQ.trim().toLowerCase();
    var rows = st.stu.filter(function (r) { return !q || [r.Class, r.Name, r.Father, r.Mother, r.FatherPhone, r.MotherPhone, r.Alert].join(' ').toLowerCase().indexOf(q) >= 0; }).slice(0, 300);
    l.innerHTML = rows.length ? '<div class="card scroll"><table class="tbl"><tr><th>班級</th><th>學生</th><th>父親／母親</th><th>注意事項</th><th></th></tr>' + rows.map(function (r) {
      var pr = function (lab, n, p) { return n || p ? lab + esc(n) + (p ? ' ' + esc(p) : '') : ''; };
      return '<tr><td>' + esc(r.Class) + '</td><td><b>' + esc(r.Name) + '</b></td><td>' + [pr('父：', r.Father, r.FatherPhone), pr('母：', r.Mother, r.MotherPhone)].filter(String).join('<br>') + '</td><td>' + (r.Alert ? '⚠️ ' + esc(r.Alert) : '') + '</td><td><button class="btn ghost sm" data-act="stuEdit" data-id="' + esc(r.StuID) + '">編輯</button> <button class="btn ghost sm" data-act="stuDel" data-id="' + esc(r.StuID) + '">刪除</button></td></tr>';
    }).join('') + '</table></div>' + (st.stu.length > 300 ? '<div class="muted">只顯示前 300 筆，請用搜尋縮小範圍</div>' : '') : emptyMsg('沒有資料');
  }
  // 欄位名稱辨識：先找完全相同的，再用關鍵字猜（例如「父 聯絡方式」「母親電話」「爸爸手機」）
  function colKey(h) {
    var s = String(h).replace(/[\s\u3000]/g, ''); if (HMAP[s]) return HMAP[s];
    var tel = /電話|手機|聯絡|聯繫|行動/.test(s);
    if (/其他/.test(s)) return 'Other';
    if (/父|爸/.test(s)) return tel ? 'FatherPhone' : 'Father';
    if (/母|媽/.test(s)) return tel ? 'MotherPhone' : 'Mother';
    return '';
  }
  function cleanCell(v) { v = String(v == null ? '' : v).trim(); return /^(n\/?a|無|沒有|none|座號|[-—－]+)$/i.test(v) ? '' : v; } // 「N/A」之類代表沒有的，當作空白
  function prepImport(text) {
    var prev = $('#stuprev'), btn = $('#stuimpbtn'); st.imp = null; btn.disabled = true;
    var rows = A.parseCSV(text || ''); if (rows.length < 2) { prev.textContent = text && text.trim() ? '至少要有欄位名稱和一列資料' : ''; return; }
    var map = rows[0].map(colKey);
    if (map.indexOf('Class') < 0 || map.indexOf('Name') < 0) { prev.textContent = '找不到「班級」或「學生姓名」欄位，請確認第一列是欄位名稱'; return; }
    st.imp = rows.slice(1).map(function (r) { var o = {}; map.forEach(function (k, i) { if (k) o[k] = cleanCell(r[i]); }); return o; }).filter(function (o) { return o.Class || o.Name; });
    var n = function (k) { return st.imp.filter(function (o) { return o[k]; }).length; };
    var skip = rows[0].filter(function (h, i) { return !map[i] && String(h).trim(); });
    prev.textContent = '讀到 ' + st.imp.length + ' 位學生（父電話 ' + n('FatherPhone') + ' 筆、母電話 ' + n('MotherPhone') + ' 筆、其他聯絡方式 ' + n('Other') + ' 筆）。' + (skip.length ? '沒有辨識的欄位（不會匯入）：' + skip.join('、') + '。' : '') + '例如：' + st.imp.slice(0, 3).map(function (o) { return o.Class + ' ' + o.Name; }).join('、'); btn.disabled = !st.imp.length;
  }

  // ───────── 載入、動作 ─────────
  async function loadPeople() { if (!st.people) st.people = (await Q('people')).people; st.pmap = {}; st.people.forEach(function (p) { st.pmap[p.UserID] = !!p.Aide; }); }
  async function loadSched() { var r = monthRange(st.month); var P = await Promise.all([Q('schedule', { from: r.from, to: r.to }), loadPeople(), holLoad(+st.month.slice(0, 4))]); st.sch = P[0]; }
  async function loadAdm() { var r = monthRange(st.am); var P = await Promise.all([Q('schedule', { from: r.from, to: r.to }), holLoad(+st.am.slice(0, 4))]); st.adm = P[0]; }
  async function loadRec() { st.rec = await Q('records', { from: st.rf.from, to: st.rf.to }); st.fails = null; if (st.rec.isStaff) { try { st.fails = (await Q('geoFails')).rows; } catch (e) { st.fails = null; } } }
  // ───────── 簽到定位（手機：在學校範圍內才算有效；校內電腦：管理員註冊過就算） ─────────
  function lsGet(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function rnd() { var a = new Uint8Array(16); (window.crypto || window.msCrypto).getRandomValues(a); return Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function browserId() { var b = lsGet('ngp_bid'); if (!b) { b = rnd(); lsSet('ngp_bid', b); } return b; }
  function getPos() {
    return new Promise(function (res, rej) {
      if (!navigator.geolocation) return rej({ code: 0 });
      navigator.geolocation.getCurrentPosition(function (p) { res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); }, function (e) { rej(e || { code: 0 }); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    });
  }
  function failBox(msg) { A.openModal('<h3>簽到失敗</h3><p>' + esc(msg) + '</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="mcancel">知道了</button></div>', { mcancel: function () { A.closeModal(); } }); }
  function geoNote(s) { if (!s) return ''; var bad = /無效|可疑|其他人|不同|第一次/.test(s); return '<div class="meta"' + (bad ? ' style="color:#c0392b"' : '') + '>' + esc(s) + '</div>'; }
  var signing = false;
  async function geoFill(p) { // 向後台要驗證碼；校內電腦帶憑證、其他用手機定位（補打卡也用，只拿來註記校內／校外，不擋）
    var dev = lsGet('ngp_dev');
    var ch = await Q('geoChallenge', dev ? { device: dev } : {});
    if (ch.mode === 'off') return;
    if (dev && ch.deviceOk) { p.device = dev; return; }
    if (dev) lsSet('ngp_dev', ''); // 憑證已被停用或失效，這台不再當校內電腦
    toast('正在確認您在學校…（定位只用來檢查是否在學校，不記錄行蹤）');
    try { var pos = await getPos(); p.geo = { nonce: ch.nonce, lat: pos.lat, lng: pos.lng, acc: pos.acc }; } catch (e) { /* 沒有定位資料：交給後台依模式處理 */ }
  }
  async function geoSign(shiftId, kind) {
    if (signing) return; signing = true;
    try {
      var p = { shiftId: shiftId, kind: kind, bid: browserId() };
      await geoFill(p);
      var d = await A.call(K.id + '.sign', p);
      A.refresh(); return d;
    } catch (e) {
      if (e.code === 'GEO') failBox(e.message.replace(/^簽到失敗：/, ''));
      else if (e.code !== 'AUTH' && e.code !== 'HOLD') toast(e.message, 'err');
      A.refresh();
    } finally { signing = false; }
  }
  // 後台：校內裝置
  function viewDevices() {
    var isThis = !!lsGet('ngp_dev'), h = '<div class="card"><h3 style="margin-top:0">🖥 這台電腦</h3>';
    h += isThis ? '<p>這台電腦<b>已註冊</b>為校內電腦，簽到時顯示「校內電腦簽到」。</p>' : '<p class="muted">這台電腦還沒註冊。請在要註冊的教室電腦上，用管理員帳號登入後在這裡註冊。</p>';
    if (!isThis) h += '<form data-submit="devReg"><div class="grid2">' + field('名稱', 'label', '', { req: true, ph: '例如：蘋果班電腦', max: 30 }) + field('教室（可不填）', 'room', '', { ph: '與排班教室相同，可不填', max: 30 }) + '</div><button class="btn" type="submit">把這台註冊為校內電腦</button></form>';
    h += '</div>';
    h += '<div class="sectitle">已註冊的校內電腦</div><div id="devlist">' + ((st.devs || []).length ? '<div class="card scroll"><table class="tbl"><tr><th>名稱</th><th>教室</th><th>狀態</th><th>最後使用</th><th></th></tr>' + st.devs.map(function (d) {
      return '<tr><td><b>' + esc(d.Label) + '</b></td><td>' + esc(d.Room || '不指定') + '</td><td>' + esc(d.Status) + '</td><td>' + esc(d.LastUsed ? String(d.LastUsed).slice(0, 10) : '—') + '</td><td>' + (d.Status === '啟用' ? '<button class="btn ghost sm" data-act="devRevoke" data-id="' + esc(d.DeviceID) + '">停用</button> ' : '') + (me().Role === 0 ? '<button class="btn ghost sm" data-act="devEditOpen" data-id="' + esc(d.DeviceID) + '">改名</button> <button class="btn ghost sm" data-act="devDel" data-id="' + esc(d.DeviceID) + '">刪除</button>' : '') + '</td></tr>';
    }).join('') + '</table></div>' : emptyMsg('還沒有註冊任何校內電腦')) + '</div>';
    if (me().Role === 0) h += '<div class="card"><h3 style="margin-top:0">📍 學校位置</h3><p class="muted" style="margin-top:0">請<b>人在學校</b>時，用手機或電腦按下面按鈕，把目前位置存成學校位置。範圍大小與「只標記／擋下」模式，請到「系統設定」調整。</p><button class="btn ghost" data-act="setSchoolPos">📍 把我現在的位置設為學校位置</button></div>';
    h += '<p class="meta">定位只在簽到時檢查是否在學校，不記錄行蹤；系統不儲存老師的座標。</p>';
    return h;
  }
  function doSignResult() { return A.refresh(); }

  var MOD = {
    id: K.id,
    autoRefresh: { show: ['today', 'roll', 'sched', 'records'], poll: ['today', 'roll'] }, // 回到畫面時更新；今日簽到、點名接送每 60 秒更新
    tabs: function (user) {
      st.me = user.Name;
      // 順序：老師都能用的在前，後台管理員才有的接在後面
      var t = [{ id: 'today', label: '✍️ 今日簽到' }, { id: 'roll', label: '🧒 點名接送' }, { id: 'sched', label: '📅 排班表' }, { id: 'stu', label: '👨‍🎓 學生連絡資訊' }, { id: 'records', label: '📊 簽到紀錄' }];
      // who：後台管理員本來就能用＝(主)；一般老師是被特別開放的＝(賦)
      var uc = user.Can || [], who = user.Role <= 1 ? '主' : '賦'; if (uc.indexOf('shifts') >= 0) t.push({ id: 'shifts', label: '📝 排班管理', adm: who }); if (uc.indexOf('roster') >= 0) t.push({ id: 'stuadmin', label: '🗂 學生名冊', adm: who }, { id: 'rollset', label: '🧒 點名名單', adm: who });
      return t;
    },
    load: async function (tab) {
      var today = localToday();
      if (!st.month) st.month = monthOf(today); if (!st.am) st.am = monthOf(today);
      if (!st.rf) st.rf = { from: monthRange(monthOf(today)).from, to: monthRange(monthOf(today)).to }; // 預設看整個月
      if (tab === 'sched' || tab === 'shifts' || tab === 'roll' || tab === 'dayoff') await loadDays();
      if (tab === 'today') { st.ov = await Q('overview'); st.myRows = null; await loadMy(); }
      else if (tab === 'sched') await loadSched();
      else if (tab === 'stu') { st.stuErr = ''; try { st.stu = (await Q('students')).students; } catch (e) { st.stu = null; st.stuErr = e.message || '目前無法查看'; } }
      else if (tab === 'shifts') { await Promise.all([loadPeople(), loadAdm()]); }
      else if (tab === 'records') await loadRec();
      else if (tab === 'stuadmin') st.stu = (await Q('students', { full: 1 })).students;
      else if (tab === 'roll') await loadRoll();
      else if (tab === 'dayoff') { /* 資料已在上面載入 */ }
      else if (tab === 'devices') st.devs = (await Q('deviceList')).devices;
      else if (tab === 'rollset') { st.rset = await Q('rollRoster'); st.rsel = {}; if (!st.rsRoom || st.rset.rooms.indexOf(st.rsRoom) < 0) st.rsRoom = st.rset.rooms[0] || ''; if (!st.rx.from) { st.rx.to = today; st.rx.from = monthRange(monthOf(today)).from; } }
    },
    render: function (tab) { return { today: viewToday, sched: viewSched, stu: viewStu, shifts: viewShifts, dayoff: viewDayoff, records: viewRecords, stuadmin: viewStuAdm, roll: viewRoll, rollset: viewRollSet, devices: viewDevices }[tab](); },
    mount: function (tab) { if (tab !== 'stu' && Object.keys(st.rev).length) { st.rev = {}; updWm(); } if (tab === 'stu') { renderStuList(); updWm(); } if (tab === 'records') renderRecList(); if (tab === 'stuadmin') renderStuAdm(); if (tab === 'roll') renderRoll(); if (tab === 'rollset') updRollSet(); },
    onInput: function (e) {
      var id = e.target.id;
      if (id === 'stuq') { st.stuQ = e.target.value; renderStuList(); }
      else if (id === 'stuaq') { st.stuAdmQ = e.target.value; renderStuAdm(); }
      else if (id === 'stutext') prepImport(e.target.value);
      else if (id === 'rsearch') { st.rq = e.target.value; renderRecList(); }
    },
    onChange: async function (e) {
      var id = e.target.id, cl = e.target.classList;
      if (cl.contains('rl-st')) return rollSave(e.target.dataset.k, { status: e.target.value });
      if (cl.contains('rl-late')) return rollSave(e.target.dataset.k, { late: e.target.value });
      if (cl.contains('rl-by')) return rollSave(e.target.dataset.k, { pickBy: e.target.value });
      if (cl.contains('rl-oth')) return rollSave(e.target.dataset.k, { pickOther: e.target.value });
      if (cl.contains('rs-all')) { document.querySelectorAll('.rs-one:not([disabled])[data-c="' + e.target.dataset.c + '"]').forEach(function (x) { x.checked = e.target.checked; st.rsel[x.dataset.k] = e.target.checked; }); return updRollSet(); }
      if (cl.contains('rs-one')) { st.rsel[e.target.dataset.k] = e.target.checked; return updRollSet(); }
      if (id === 'rollcls') { st.rollCls = e.target.value; return renderRoll(); }
      if (id === 'rollroom') { st.rollRoom = e.target.value; return renderRoll(); }
      if (id === 'rsroom') { st.rsRoom = e.target.value; return; }
      if (id === 'rsroomtxt') { st.rsRoom = e.target.value.trim(); return; }
      if (id === 'rxf') { st.rx.from = e.target.value; return; } if (id === 'rxt') { st.rx.to = e.target.value; return; }
      if (id === 'schm') { st.month = e.target.value || st.month; await loadSched(); A.renderView(); }
      else if (id === 'schroom') { st.room = e.target.value; A.renderView(); }
      else if (id === 'admroom') { st.aroom = e.target.value; A.renderView(); }
      else if (id === 'myfrom') { if (e.target.value) { st.myFrom = e.target.value; await loadMy(); A.renderView(); } }
      else if (id === 'schmine') { st.onlyMe = e.target.checked; A.renderView(); }
      else if (id === 'admm') { st.am = e.target.value || st.am; await loadAdm(); A.renderView(); }
      else if (id === 'rfs') { st.rs = e.target.value; renderRecList(); }
      else if (id === 'rff') st.rf.from = e.target.value;
      else if (id === 'rft') st.rf.to = e.target.value;
      else if (id === 'stufile' && e.target.files[0]) { var fr = new FileReader(); fr.onload = function () { var go = function (t) { $('#stutext').value = t; prepImport(t); }; if (window.NGPXlsx && NGPXlsx.isXlsx(fr.result)) NGPXlsx.toText(fr.result).then(go, function (er) { toast(er.message || '讀不了這個 Excel 檔', 'err'); }); else go(A.decodeBuf(fr.result)); }; fr.readAsArrayBuffer(e.target.files[0]); }
    },
    actions: {
      tempOpen: function () {
        var d = st.roll || {}, rooms = d.rooms || [], cls = (A.S.settings && A.S.settings.Classes) || [], room = st.rollRoom || (d.myRooms && d.myRooms[0]) || '';
        A.openModal('<h3>＋ 臨托登記（' + esc(fmtDate(st.rollDate)) + '）</h3><p class="muted" style="margin-top:0">只登記在這一天，名字後面會自動加上「（臨托）」，臨托時間跟著每一位登記，不會進學生名冊，也不影響平常的點名名單。</p><form data-submit="tempSave">' +
          field('教室', 'room', room, { type: 'select', req: true, options: [['', '請選擇教室']].concat(rooms.map(function (x) { return [x, x]; })) }) +
          field('臨托名單（一行一位：班級 姓名 時間）', 'lines', '', { type: 'textarea', req: true, ph: '大象班 王小明 1.5\n企鵝班 李小華 2\n松鼠班 陳小美 0.5', hint: '時間是臨托幾小時，只能填 0.5、1、1.5 或 2；班級、姓名、時間中間用空格隔開。' }) +
          '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">登記</button></div></form>', { mclose: A.closeModal });
      },
      tempDel: async function (el) { if (!(await ask('移除這位臨托？當天的點名紀錄也會一起清掉。'))) return; await C('tempRemove', { date: st.rollDate, keys: [el.dataset.k] }); await A.refresh(); },
      rollDay: async function (el) { st.rollDate = el.dataset.d; if (!cn('roster')) { st.rollRoom = null; st.rollCls = ''; } A.closeModal(); await A.refresh(); },
      rollGo: async function () { var v = (document.getElementById('rollgo') || {}).value; if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) { A.toast('請選擇日期'); return; } st.rollDate = v; A.closeModal(); await A.refresh(); },
      rollPick: function () {
        if (cn('roster')) { // 管理員以上：任何日期都能直接指定
          A.openModal('<h3>📅 選擇要查看的日期</h3><p class="muted" style="margin-top:0">可以選任何一天，查看那天的點名名單。</p><input type="date" id="rollgo" value="' + esc(st.rollDate) + '" style="width:100%;min-height:44px"><div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn ghost" data-act="mclose">取消</button><button type="button" class="btn" data-act="rollGo">查看</button></div>', { mclose: A.closeModal });
          return;
        }
        var d = st.roll || {}, ds = (d.myDates || []).slice(); if (ds.indexOf(d.today) < 0) ds.push(d.today); ds.sort();
        A.openModal('<h3>📅 選擇要查看的上班日期</h3><p class="muted" style="margin-top:0">只列出您有排班（含代課）的日子。只有今天可以點名，其他日子只能查看名單。</p><div class="stack" style="display:flex;flex-direction:column;gap:8px">' +
          ds.map(function (x) { return '<button class="btn' + (x === st.rollDate ? '' : ' ghost') + '" data-act="rollDay" data-d="' + x + '">' + esc(fmtDate(x)) + (x === d.today ? '・今天' : x < d.today ? '・已過' : '') + '</button>'; }).join('') + '</div>' +
          '<div class="row" style="justify-content:flex-end;margin-top:10px"><button type="button" class="btn ghost" data-act="mclose">關閉</button></div>', { mclose: A.closeModal });
      },
      rollWeek: async function (el) { var n = Number(el.dataset.n); st.rollDate = n === 0 ? localToday() : dAdd(mondayOf(st.rollDate), n * 7); if (n === 0 && !isWorkday(st.rollDate)) st.rollDate = dAdd(mondayOf(st.rollDate), 7); await A.refresh(); },
      rsAll: function (el) { var on = el.dataset.v === '1'; st.rsel = {}; if (on) (st.rset.students || []).forEach(function (x) { if (!x.In) st.rsel[x.Key] = true; }); A.renderView(); },
      rsAdd: async function () {
        var keys = Object.keys(st.rsel).filter(function (k) { return st.rsel[k]; });
        if (!st.rsRoom) { toast('請先選擇教室'); return; } if (!keys.length) { toast('請先勾選要加入的學生'); return; }
        await C('rollRoomAdd', { room: st.rsRoom, keys: keys }); st.rsel = {}; st.rset = await Q('rollRoster'); A.renderView();
      },
      rsRemove: async function (el) { await C('rollRoomRemove', { keys: [el.dataset.k] }); st.rset = await Q('rollRoster'); A.renderView(); },
      rsRemoveRoom: async function (el) {
        var room = el.dataset.r, keys = st.rset.students.filter(function (x) { return x.In && x.Room === room; }).map(function (x) { return x.Key; });
        if (!keys.length || !await ask('確定把「' + (room || '未分教室') + '」的 ' + keys.length + ' 位學生全部移出名單嗎？（之後可以重新加入，已填的點名紀錄不會被刪）', '全部移出')) return;
        await C('rollRoomRemove', { keys: keys }); st.rset = await Q('rollRoster'); A.renderView();
      },
      rsExport: async function () {
        if (!st.rx.from || !st.rx.to) { toast('請選擇日期範圍'); return; }
        var r = await C('rollExport', { from: st.rx.from, to: st.rx.to });
        downloadXlsx(K.name + '點名接送紀錄_' + st.rx.from + '_' + st.rx.to + '.xlsx', [{ name: '點名接送紀錄', rows: [['日期', '教室', '班級', '學生姓名', '出席狀況', '是否超時接送', '接送人', '註記', '填寫人']].concat(r.rows.map(function (x) { return [x.Date, x.Room, x.Class, x.Name, x.Status, x.Late, x.PickBy, x.Note, x.By]; })) }]);
        toast('已匯出 ' + r.rows.length + ' 筆');
      },
      tempExport: async function () {
        if (!st.rx.from || !st.rx.to) { toast('請選擇日期範圍'); return; }
        var r = await C('tempExport', { from: st.rx.from, to: st.rx.to });
        if (!r.rows.length) { toast('這段期間沒有臨托紀錄'); return; }
        downloadXlsx(K.name + '臨托學生_' + st.rx.from + '_' + st.rx.to + '.xlsx', [{ name: '臨托學生', rows: [['日期', '教室', '班級', '學生姓名', '臨托時間（小時）', '出席狀況', '是否超時接送', '接送人', '登記人', '登記時間']].concat(r.rows.map(function (x) { return [x.Date, x.Room, x.Class, x.Name, x.Hours, x.Status, x.Late, x.PickBy, x.By, x.At]; }), [['合計', '', '', r.rows.length + ' 位', r.rows.reduce(function (t, x) { return t + (Number(x.Hours) || 0); }, 0), '', '', '', '', '']]) }]);
        toast('已匯出 ' + r.rows.length + ' 位臨托');
      },
      dayDel: async function (el) { await C('dayDelete', { dates: [el.dataset.d] }); await loadDays(); A.renderView(); },
      bindOpen: async function () {
        var r = await C('shiftBind', {});
        if (!r.items.length) { toast('目前沒有「(未綁)」的排班，不需要綁定'); return; }
        var lab = { ok: '✅ 可綁定', many: '⚠️ 有多位同名，無法自動綁定', none: '⏳ 還沒有這個帳號' };
        var rows = r.items.map(function (x) { return '<tr><td>' + (x.Status === 'ok' ? '<input type="checkbox" name="bn" value="' + esc(x.Name) + '" checked>' : '') + '</td><td>' + esc(x.Name) + '</td><td>' + (x.Aide ? '學助' : '教師') + ' <button type="button" class="btn link" style="padding:0 4px" data-act="pendRole" data-n="' + esc(x.Name) + '" data-a="' + (x.Aide ? '' : '1') + '">改為' + (x.Aide ? '教師' : '學助') + '</button></td><td>' + x.Count + ' 筆</td><td>' + lab[x.Status] + (x.Login ? '（帳號 ' + esc(x.Login) + '）' : '') + '</td></tr>'; }).join('');
        A.openModal('<h3 class="wmodal">綁定帳號預覽</h3><p class="muted" style="margin-top:0">共 ' + r.total + ' 筆「(未綁)」排班，現在可綁定 ' + r.canBind + ' 筆。只會綁定打勾的姓名；對不到帳號的會保留，下次再綁。</p><form data-submit="bindGo"><table class="tbl bindtbl"><tr><th></th><th>姓名</th><th>身分</th><th>排班</th><th>結果</th></tr>' + rows + '</table><div class="row" style="justify-content:flex-end;margin-top:12px"><button type="button" class="btn ghost" data-act="mclose">取消</button>' + (r.canBind ? '<button class="btn">確定綁定</button>' : '') + '</div></form>', { mclose: A.closeModal });
      },
      pendRole: async function (el) { await C('shiftPendRole', { name: el.dataset.n, aide: !!el.dataset.a }); await loadAdm(); A.closeModal(); A.renderView(); var b = document.querySelector('[data-act=bindOpen]'); if (b) b.click(); },
      rsClear: async function () {
        A.openModal('<h3>學期結算：清除點名與接送紀錄</h3><p style="margin:0 0 10px">會清除「' + esc(K.name) + '」所有日期的點名與接送紀錄，<b>「常客」次數也會歸零</b>，無法復原。學生名單和學生名冊不受影響。</p><div class="note" style="margin-bottom:12px">請先按「匯出 CSV」把紀錄存起來。</div><form data-submit="rsClearGo">' + field('請輸入「清除」兩個字確認', 'confirm', '', { req: true, max: 4 }) + '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">確定清除</button></div></form>', { mclose: A.closeModal });
      },
      payroll: async function () {
        var f = st.rf, r = await A.api(K.id + '.payroll', { from: f.from, to: f.to }), vac = K.id === 'vac';
        var sheet = function (L, tot, who) {
          var rows = [['班級', who].concat(vac ? ['天數'] : []).concat(['時數', '時薪', '小計'])];
          L.forEach(function (t) { rows.push([t.Room, t.Name].concat(vac ? [t.Days] : []).concat([t.Hours, t.Rate, t.Amount])); });
          rows.push(['合計', ''].concat(vac ? [tot.Days] : []).concat([tot.Hours, '', tot.Amount])); return rows;
        };
        if (!r.teachers.length && !r.aides.length) { toast('這段期間沒有已簽到的班，沒有可計算的薪資'); return; }
        downloadXlsx(K.name + '計算薪資_' + r.from + '_' + r.to + '.xlsx', [{ name: '教師薪資', rows: sheet(r.teachers, r.teacherTotal, '教師姓名') }, { name: '學助薪資', rows: sheet(r.aides, r.aideTotal, '學助姓名') }]);
        toast('已匯出計算薪資' + (r.pending ? '（另有 ' + r.pending + ' 筆補打卡還沒核可，未計入）' : '') + (!r.rates.teacher && !r.rates.aide ? '；時薪還是 0，請到「系統管理」設定時薪' : ''));
      },
      review: async function (el) { await C('review', { signId: el.dataset.id, decision: el.dataset.d }); await loadRec(); A.renderView(); },
      sign: function (el) { return geoSign(el.dataset.id, el.dataset.k); },
      devEditOpen: function (el) {
        var d = (st.devs || []).filter(function (x) { return x.DeviceID === el.dataset.id; })[0]; if (!d) return;
        A.openModal('<h3>修改校內電腦</h3><form data-submit="devEdit"><input type="hidden" name="id" value="' + esc(d.DeviceID) + '"><div class="grid2">' + field('名稱', 'label', d.Label, { req: true, max: 30 }) + field('教室（可不填）', 'room', d.Room || '', { max: 30 }) + '</div><div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mcancel">取消</button><button class="btn" type="submit">儲存</button></div></form>', { mcancel: function () { A.closeModal(); } });
      },
      devDel: async function (el) { var d = (st.devs || []).filter(function (x) { return x.DeviceID === el.dataset.id; })[0]; if (!d) return; if (!(await ask('確定刪除「' + d.Label + '」的登記紀錄？刪除後無法復原，那台電腦要重新註冊才能再當校內電腦。', '刪除'))) return; await C('deviceDelete', { id: el.dataset.id }); A.refresh(); },
      devRevoke: async function (el) { if (!(await ask('停用後，這台電腦要重新註冊才能再當校內電腦簽到。確定停用？', '停用'))) return; await C('deviceRevoke', { id: el.dataset.id }); A.refresh(); },
      setSchoolPos: async function () {
        if (!(await ask('把「現在這個位置」存成學校位置？請確認您現在人在學校。', '設為學校位置'))) return;
        try { var pos = await getPos(); if (pos.acc > 100) { toast('定位不夠精準（誤差較大），請到戶外或窗邊再試一次', 'err'); return; }
          await A.call('saveSettings', { SchoolLat: String(Math.round(pos.lat * 1e6) / 1e6), SchoolLng: String(Math.round(pos.lng * 1e6) / 1e6) }); toast('已設定學校位置'); }
        catch (e) { if (e && e.message) toast(e.message, 'err'); else toast('無法取得定位，請允許定位後再試', 'err'); }
      },
      makeup: function (el) {
        var out = el.dataset.k === 'out';
        A.openModal('<h3>' + (out ? '補簽退' : '補打卡') + '</h3><p class="muted" style="margin-top:0">請寫下原因，送出後由主任核准。</p><form data-submit="makeupSave"><input type="hidden" name="shiftId" value="' + esc(el.dataset.id) + '"><input type="hidden" name="kind" value="' + (out ? 'out' : 'in') + '">' +
          field('原因', 'reason', '', { type: 'textarea', req: true, max: 200, ph: '例如：忘記打卡、手機沒電…' }) + '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">送出</button></div></form>', { mclose: A.closeModal });
      },
      subOpen: async function (el) {
        await loadPeople(); var meId = me().UserID;
        A.openModal('<h3>🔁 找人代課</h3><p class="muted" style="margin-top:0">選好代課的人，系統會通知對方，由對方當天簽到。</p><form data-submit="subSave"><input type="hidden" name="shiftId" value="' + esc(el.dataset.id) + '">' +
          '<label class="f"><span>代課人員<em>*</em></span><select name="subUserId" required><option value="">請選擇</option>' + st.people.filter(function (p) { return p.UserID !== meId; }).map(function (p) { return '<option value="' + esc(p.UserID) + '">' + esc(p.Name) + (p.Class ? '（' + esc(p.Class) + '）' : '') + '</option>'; }).join('') + '</select></label>' +
          '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">確定</button></div></form>', { mclose: A.closeModal });
      },
      subCancel: async function (el) { if (!await ask('確定要取消代課嗎？', '取消代課')) return; await C('setSub', { shiftId: el.dataset.id, subUserId: '' }); A.refresh(); },
      chipAdd: function (el) {
        var g = el.dataset.g === 'a' ? 'a' : 't', inp = $(g === 'a' ? '#dpin2' : '#dpin'), nm = inp.value.trim(); if (!nm) return;
        var hit = (st.people || []).filter(function (p) { return p.Name === nm; });
        if (!hit.length) { toast('找不到「' + nm + '」，請從清單選擇'); return; } if (hit.length > 1) { toast('有 ' + hit.length + ' 位叫「' + nm + '」，請洽管理者確認'); return; }
        var L = g === 'a' ? st.achips : st.chips; if (!L.some(function (c) { return c.UserID === hit[0].UserID; })) L.push(hit[0]);
        inp.value = ''; $(g === 'a' ? '#achips' : '#chips').innerHTML = chipsHtml(g); inp.focus();
      },
      chipDel: function (el) { var g = el.dataset.g === 'a' ? 'a' : 't'; (g === 'a' ? st.achips : st.chips).splice(Number(el.dataset.i), 1); $(g === 'a' ? '#achips' : '#chips').innerHTML = chipsHtml(g); },
      myPrev: async function () { st.myFrom = addD(myRange().from, -14); await loadMy(); A.renderView(); },
      myNext: async function () { st.myFrom = addD(myRange().from, 14); await loadMy(); A.renderView(); },
      myToday: async function () { st.myFrom = ''; await loadMy(); A.renderView(); },
      amPrev: async function () { st.am = shiftMonth(st.am, -1); await loadAdm(); A.renderView(); },
      amNext: async function () { st.am = shiftMonth(st.am, 1); await loadAdm(); A.renderView(); },
      amToday: async function () { st.am = monthOf(localToday()); await loadAdm(); A.renderView(); },
      smPrev: async function () { st.month = shiftMonth(st.month, -1); await loadSched(); A.renderView(); },
      smNext: async function () { st.month = shiftMonth(st.month, 1); await loadSched(); A.renderView(); },
      smToday: async function () { st.month = monthOf(localToday()); await loadSched(); A.renderView(); },
      calDay: function (el) {
        var d = el.dataset.d, list = (el.dataset.src === 'sch' ? schRows() : admRows()).filter(function (v) { return v.Date === d; });
        list = list.slice().sort(function (a, b) { return (a.Room || '') < (b.Room || '') ? -1 : (a.Room || '') > (b.Room || '') ? 1 : (isAide(a.UserID) ? 1 : 0) - (isAide(b.UserID) ? 1 : 0); });
        A.openModal('<h3>' + esc(fmtDate(d)) + '</h3>' + list.map(function (v) {
          return '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid #eee">' + (K.slots.length > 1 ? chip(v.Slot) : '') + (v.Room ? chip('🏫 ' + v.Room) : '') + '<span class="chip">' + (isAide(v.UserID) ? '學助' : '老師') + '</span><b>' + esc(v.SubName ? v.SubName : v.Name) + '</b>' + (v.SubName ? '<span class="muted">（代 ' + esc(v.Name) + '）</span>' : '') + stateChip(v) + '</div>';
        }).join('') + '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-act="mclose">關閉</button></div>');
      },
      selAll: function () {
        var boxes = document.querySelectorAll('.selshift'), all = Array.prototype.every.call(boxes, function (x) { return x.checked; });
        Array.prototype.forEach.call(boxes, function (x) { x.checked = !all; });
        toast(all ? '已取消全選' : '已全選 ' + boxes.length + ' 筆');
      },
      delSel: async function () {
        var ids = Array.prototype.map.call(document.querySelectorAll('.selshift:checked'), function (x) { return x.value; });
        if (!ids.length) { toast('請先勾選要刪除的班'); return; }
        if (!await ask('確定刪除勾選的 ' + ids.length + ' 筆排班嗎？', '刪除')) return;
        try { await C('shiftDelete', { ids: ids }); }
        catch (e) { if (e.code === 'HASSIGN') { if (!await ask(e.message + '\n仍要刪除嗎？', '仍要刪除')) return; await C('shiftDelete', { ids: ids, force: true }); } else return; }
        A.refresh();
      },
      recMonth: async function (el) { var m = monthOf(localToday()), y = +m.slice(0, 4), mo = +m.slice(5, 7) + Number(el.dataset.n); while (mo < 1) { mo += 12; y--; } var mm = y + '-' + (mo < 10 ? '0' : '') + mo, r = monthRange(mm); st.rf = { from: r.from, to: r.to }; await loadRec(); A.renderView(); },
      recGo: async function () { await loadRec(); A.renderView(); },
      recXlsx: function () {
        if (!st.rec) return;
        var head = ['日期', '時段', '教室', '排班人員', '代課人員', '實際簽到者', '簽到時間', '簽到方式', '補打卡原因'].concat(K.needOut ? ['簽退時間', '簽退方式', '補簽退原因'] : []).concat(['狀態']);
        var detail = [head].concat(recFiltered().map(function (x) {
          return [x.Date, x.Slot, x.Room, x.Name, x.SubName, x.SignerName, x.InAt, x.InMode, x.InReason].concat(K.needOut ? [x.OutAt, x.OutMode, x.OutReason] : []).concat([x.State]);
        }));
        var sh = ['人員', '應簽到', '已簽到', '補打卡', '未簽到'].concat(K.id === 'vac' ? ['晚到'] : []).concat(K.needOut ? ['缺簽退'] : []);
        var sum = [sh].concat(recSummary().map(function (s) { return [s.Name, s.total, s.signed, s.makeup, s.missed].concat(K.id === 'vac' ? [s.late] : []).concat(K.needOut ? [s.noOut || 0] : []); }));
        downloadXlsx(K.name.replace(/簽到$/, '') + '簽到記錄_' + st.rec.from + '_' + st.rec.to + '.xlsx', [{ name: '明細', rows: detail }, { name: '統計', rows: sum }]);
      },
      recConfirm: function () {
        if (!st.rec || !window.NGPDocx) return;
        var by = {}, order = [], pend = 0, hrs = /^(\d+(?:\.\d+)?)H$/;
        recFiltered().forEach(function (x) {
          if (!x.InAt) return; if (x.Review === '待核可') { pend++; return; }
          var n = x.SignerName || x.Name; if (!by[n]) { by[n] = []; order.push(n); } by[n].push(x);
        });
        order.sort(function (a, b) { return a.localeCompare(b, 'zh-Hant'); });
        if (!order.length) { toast('這個區間沒有可列入的簽到紀錄'); return; }
        var groups = order.map(function (n) {
          var L = by[n].sort(function (a, b) { return (a.Date + a.Slot).localeCompare(b.Date + b.Slot); }), h = 0, ok = true, fullD = 0, partH = 0, noOut = 0, dh = Number(st.rec.dayHours) || 8;
          var rows = L.map(function (x) {
            var note = [x.SubName ? '代課（替 ' + x.Name + '）' : '', x.InMode === '補打卡' ? '補打卡：' + x.InReason : '', x.Late ? '晚到' : '', x.OutMode === '補打卡' ? '補簽退：' + x.OutReason : ''].filter(Boolean).join('；');
            var m = hrs.exec(x.Slot), hr = '';
            if (K.id === 'vac') { // 寒暑假：滿一天（預設 8 小時）寫「1日」，不足就寫實際小時「xh」，沒簽退就空白
              if (x.InAt && x.OutAt) { var w = (new Date(x.OutAt.replace(' ', 'T')) - new Date(x.InAt.replace(' ', 'T'))) / 3600000; if (w >= dh) { hr = '1日'; fullD++; } else { w = Math.max(0, Math.round(w * 2) / 2); hr = w + 'h'; partH += w; } } else noOut++;
            } else if (m) { h += Number(m[1]); hr = m[1] + 'h'; } else ok = false;
            return [x.Date.replace(/-/g, '/'), x.Slot, x.Room, hm(x.InAt)].concat(K.needOut ? [hm(x.OutAt) || ''] : []).concat([hr, note]);
          });
          return { name: n, rows: rows, total: K.id === 'vac' ? '共 ' + L.length + ' 次：' + (fullD ? fullD + ' 日' : '') + (fullD && partH ? ' ＋ ' : '') + (partH ? partH + 'h' : '') + (!fullD && !partH ? '0' : '') + (noOut ? '（另有 ' + noOut + ' 筆沒簽退，時數未計）' : '') : '共 ' + L.length + ' 次' + (!ok ? '' : '，' + h + ' 小時') };
        });
        var f = st.rec.from.replace(/-/g, '/'), t = st.rec.to.replace(/-/g, '/');
        var heads = K.needOut ? ['日期', '時段', '教室', '簽到', '簽退', '時數', '備註'] : ['日期', '時段', '教室', '簽到', '時數', '備註'], used = {};
        var ruleNote = offEarly() ? [['※ 依規定，下班前 ' + offEarly() + ' 分鐘內簽退視為準時，時數依排班時段計算。'], []] : [];
        var sheets = groups.map(function (g) {
          var nm = String(g.name).replace(/[\\\/\?\*\[\]:]/g, '').slice(0, 28) || '人員', k = nm, c = 1; while (used[k]) k = nm + (++c); used[k] = 1;
          var rows = [[(A.S.settings && A.S.settings.SchoolName) || ''], [K.name.replace(/簽到$/, '') + '簽到確認表'], ['姓名：' + g.name + '　　期間：' + f + ' ～ ' + t], [], heads].concat(g.rows, [[], [g.total], []].concat(ruleNote, [['以上簽到紀錄經本人核對無誤。'], [], ['教師簽名：＿＿＿＿＿＿＿＿＿＿　　日期：＿＿＿＿年＿＿月＿＿日'], [], ['主任核章：＿＿＿＿＿＿＿＿＿＿']]));
          return { name: k, rows: rows, opt: { hdr: 4, w0: 4, w1: 4 + g.rows.length } };
        });
        downloadXlsx(K.name.replace(/簽到$/, '') + '簽到確認表_' + st.rec.from + '_' + st.rec.to + '.xlsx', sheets);
        toast('已下載 ' + order.length + ' 人的確認表' + (pend ? '（另有 ' + pend + ' 筆補打卡待核可，未列入）' : ''));
      },
      stuTpl: function () { downloadXlsx('學生名冊範本.xlsx', [{ name: '學生名冊', rows: [['班級', '學生姓名', '父親姓名', '父親電話', '母親姓名', '母親電話', '其他聯絡方式', '注意事項', '備註'], ['企鵝班', '王小明', '王大明', '0912-345-678', '李美麗', '0933-222-111', '阿嬤 0955-111-222', '花生過敏，不能吃堅果類', '下課由爺爺接'], ['松鼠班', '李小華', '', '', '李美麗', '0933-222-111', '', '', '']] }]); },
      stuNew: function () { stuForm({}); },
      stuEdit: function (el) { stuForm(st.stu.filter(function (r) { return r.StuID === el.dataset.id; })[0] || {}); },
      stuShow: async function (el) { var id = el.dataset.id; el.disabled = true; el.textContent = '⏳ 載入中…'; try { var d = await A.call(K.id + '.studentReveal', { id: id }); st.rev[id] = { row: d.student, t: Date.now(), at: stamp() }; renderStuList(); updWm(); } catch (e) { el.disabled = false; el.textContent = '👁 顯示電話'; } },
      stuHide: function (el) { delete st.rev[el.dataset.id]; renderStuList(); updWm(); },
      stuDel: async function (el) { if (!await ask('確定刪除這位學生的資料嗎？', '刪除')) return; await C('studentDelete', { id: el.dataset.id }); st.stu = (await Q('students', { full: 1 })).students; A.renderView(); }
    },
    submits: {
      tempSave: async function (f) {
        var d = formData(f); if (!String(d.room || '').trim()) { toast('請選擇教室'); return; }
                await C('tempAdd', { date: st.rollDate, room: d.room, lines: d.lines }); A.closeModal(); await A.refresh();
      },
      rsClearGo: async function (f) { var d = formData(f); A.closeModal(); await C('rollClear', { confirm: d.confirm }); },
      devEdit: async function (f) { A.closeModal(); await C('deviceUpdate', { id: f.id.value, label: f.label.value, room: f.room.value }); A.refresh(); },
      devReg: async function (f) { var d = await C('deviceRegister', { label: f.label.value, room: f.room.value }); lsSet('ngp_dev', d.token); A.refresh(); },
      makeupSave: async function (f) { var p = { shiftId: f.shiftId.value, kind: f.kind.value, makeup: true, reason: f.reason.value, bid: browserId() }; A.closeModal(); try { await geoFill(p); } catch (e) { /* 取不到定位也能補打卡，後面會註記「無定位資料」 */ } await C('sign', p); A.refresh(); },
      subSave: async function (f) { var d = formData(f), sel = f.querySelector('select[name=subUserId]'), nm = sel && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : ''; if (!d.subUserId) return; if (!await ask('確定由「' + nm + '」代課嗎？選錯的話，對方就要代這個班。', '確定代課')) return; A.closeModal(); await C('setSub', { shiftId: d.shiftId, subUserId: d.subUserId }); A.refresh(); },
      daySave: async function (f) {
        var d = formData(f); if (d.to < d.from) { toast('結束日期不能早於開始日期'); return; }
        if (HT.bad(d)) { toast('選「其他假別」時，請填寫假別名稱'); return; } await C('daySave', { type: d.type, from: d.from, to: d.to, note: d.note, name: d.name }); await loadDays(); A.renderView();
      },
      shiftAdd: async function (f) {
        var d = formData(f);
        if (!d.room) { toast('請選擇教室'); return; } if (!st.chips.length && !st.achips.length) { toast('請至少加入一位老師或學助'); return; }
        var wd = Array.prototype.map.call(f.querySelectorAll('input[name=wd]:checked'), function (x) { return Number(x.value); });
        if (!wd.length) { toast('請至少勾選一個星期'); return; }
        var skipDates = [], holOk = true; // 紅字（國定假日）自動休息不排班
        for (var yy = +d.from.slice(0, 4); yy <= +d.to.slice(0, 4); yy++) { var hh = await holLoad(yy).catch(function () { return null; }); if (hh && hh.ok) Object.keys(hh.off).forEach(function (k) { if (k >= d.from && k <= d.to) skipDates.push(k); }); else holOk = false; }
        var o = st.ovr || { off: {}, work: {} }, workDates = [];
        Object.keys(o.off).forEach(function (k) { if (k >= d.from && k <= d.to && skipDates.indexOf(k) < 0) skipDates.push(k); });
        Object.keys(o.work).forEach(function (k) { if (k >= d.from && k <= d.to) { workDates.push(k); var i = skipDates.indexOf(k); if (i >= 0) skipDates.splice(i, 1); } });
        if (!holOk) toast('抓不到國定假日資料，這次沒有自動略過國定假日，請再檢查排班表');
        await C('shiftAdd', { skipDates: skipDates, workDates: workDates, from: d.from, to: d.to, slot: d.slot, weekdays: wd, room: d.room, teacherIds: st.chips.map(function (c) { return c.UserID; }), aideIds: st.achips.map(function (c) { return c.UserID; }), note: d.note });
        st.chips = []; st.achips = []; await loadAdm(); A.renderView();
      },
      roomRen: async function (f) {
        var d = formData(f), p = await C('roomRename', { from: d.from, to: d.to });
        var tip = '把教室「' + d.from + '」改成「' + d.to + '」？\n\n將更新：已排的班 ' + p.shifts + ' 筆、點名名單 ' + p.roster + ' 筆' + (p.merge ? '\n（「' + d.to + '」已經在教室清單裡，兩間會合併成一間）' : '') + '\n更名後無法自動還原。';
        if (!await ask(tip, '確定更名')) return;
        var r = await C('roomRename', { from: d.from, to: d.to, apply: true }); toast(r.message); await loadAdm(); A.refresh();
      },
      bindGo: async function (f) {
        var names = Array.prototype.map.call(f.querySelectorAll('input[name=bn]:checked'), function (c) { return c.value; });
        if (!names.length) { toast('請至少勾選一個姓名'); return; }
        var r = await C('shiftBind', { apply: true, names: names }); A.closeModal(); toast(r.message); await loadAdm(); A.renderView();
      },
      shiftImport: async function (f) {
        var rows = String(f.paste.value).split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
          var p = l.split(/[\t,，、 　]+/).filter(Boolean), need = K.id === 'asc' ? 4 : 3, title = '';
          if (p.length > need && /^(教師|老師|學助)$/.test(p[p.length - 1])) { title = p.pop(); if (title === '老師') title = '教師'; }
          if (K.id === 'asc') return { Date: p[0], Slot: (p[1] || '').toUpperCase(), Room: p[2], Name: p.slice(3).join(' '), Title: title };
          return { Date: p[0], Slot: '全日', Room: p[1], Name: p.slice(2).join(' '), Title: title };
        });
        if (!rows.length) { toast('請先貼上排班資料'); return; }
        await C('shiftImport', { rows: rows }); f.paste.value = ''; await loadAdm(); A.renderView();
      },
      stuImport: async function (f) {
        if (!st.imp || !st.imp.length) return; var mode = f.mode.value;
        if (mode === 'replace' && !await ask('這會用新資料取代整份學生名冊（共 ' + st.imp.length + ' 位），舊的名冊會消失。確定嗎？', '取代名冊')) return;
        await C('studentImport', { rows: st.imp, mode: mode }); st.imp = null; st.stu = (await Q('students', { full: 1 })).students; A.renderView();
      },
      stuSave: async function (f) { A.closeModal(); await C('studentSave', formData(f)); st.stu = (await Q('students', { full: 1 })).students; A.renderView(); }
    }
 };
  A.registerModule(MOD);
  // 「校內裝置」放在最上面的選單（最後面）；只有後台管理員以上看得到；跟課後班共用同一份資料與操作
  if (K.id === 'asc') A.registerModule(Object.assign({}, MOD, { id: 'dev', parent: 'asc', topNav: [{ tab: 'devices', label: '🖥 校內裝置', tier: 3 }], topNavIf: function (u) { return !!u && u.Role <= 1; }, tabs: function (user) { st.me = user.Name; return [{ id: 'devices', label: '🖥 校內裝置' }]; }, render: function () { return me().Role <= 1 ? viewDevices() : emptyMsg('只有後台管理員可以管理校內裝置'); } }));
  function stuForm(r) {
    A.openModal('<h3>' + (r.StuID ? '編輯學生' : '新增學生') + '</h3><form data-submit="stuSave"><input type="hidden" name="StuID" value="' + esc(r.StuID || '') + '"><div class="grid2">' + A.classSelect('Class', r.Class || '', true) + field('學生姓名', 'Name', r.Name || '', { req: true, max: 50 }) + '</div><div class="grid2">' +
      field('父親姓名', 'Father', r.Father || '', { max: 50 }) + field('父親電話', 'FatherPhone', r.FatherPhone || '', { max: 30 }) + '</div><div class="grid2">' + field('母親姓名', 'Mother', r.Mother || '', { max: 50 }) + field('母親電話', 'MotherPhone', r.MotherPhone || '', { max: 30 }) + '</div>' +
      field('其他聯絡方式', 'Other', r.Other || '', { max: 300, ph: '例如：阿嬤 0955-111-222' }) + field('⚠️ 注意事項（過敏、特殊要求等）', 'Alert', r.Alert || '', { type: 'textarea', max: 300 }) + field('備註', 'Note', r.Note || '', { max: 300 }) + '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>', { mclose: A.closeModal });
  }
}

make({ id: 'asc', name: '課後班簽到', slots: ['1H', '2H'], needOut: true });
make({ id: 'vac', name: '寒暑假簽到', slots: ['全日'], needOut: true });
// 行事曆也要用國定假日資料，而且要含學校自己設定的放假／補班（所有人都讀得到 hol.list）
var SCH = { off: {}, work: {}, ready: false };
function schoolSet(rows) { SCH.off = {}; SCH.work = {}; (rows || []).forEach(function (x) { (HT.isWork(x.Type) ? SCH.work : SCH.off)[x.Date] = x.Note || x.Type; }); SCH.ready = true; }
function holInfoAll(ds) {
  if (SCH.off[ds] !== undefined) { var f = {}; f[ds] = SCH.off[ds] || '放假'; return { ok: true, off: f, work: {}, school: true }; }
  if (SCH.work[ds] !== undefined) { var w = {}; w[ds] = SCH.work[ds] || '補班'; return { ok: true, off: {}, work: w, school: true }; }
  return holInfo(ds);
}
window.App.holUi = HT;
window.App.hol = { load: function (y) { return Promise.all([holLoad(y), window.App.api('hol.list').then(function (r) { schoolSet(r.rows); }, function () { SCH.ready = true; })]); }, info: holInfoAll, ready: function () { return SCH.ready; }, setSchool: schoolSet };
})();
