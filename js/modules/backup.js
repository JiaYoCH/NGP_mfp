/**
 * 🗄️ 備份與清理 (modules/backup.js)，對應後端 Backup.gs。只有管理者看得到。
 * 年度備份由系統自動做；這裡可以看備份紀錄，並手動「備份並清空」、列印傳閱紀錄、清理公告。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask;
var st = { d: null, circ: null, notice: null };
function C(a, p) { return A.call('backup.' + a, p || {}); }
function fmt(s) { return s ? String(s).slice(0, 16).replace(/-/g, '/') : ''; }
function link(u, t) { return u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(t || '開啟備份檔') + '</a>' : ''; }
function counts(s) { try { var o = JSON.parse(s || '{}'); return Object.keys(o).map(function (k) { return k + ' ' + o[k]; }).join('、'); } catch (e) { return ''; } }
function partsText(g) { return g.parts.map(function (x) { return x.name + ' ' + x.count + ' 筆'; }).join('、'); }
function done(r) {
  A.openModal('<h3>完成</h3><p>' + esc(r.message) + '</p>' + (r.place ? '<p><b>備份檔放在：</b>' + esc(r.place) + '<br><b>檔名：</b>' + esc(r.file) + '</p>' : '') + (r.url ? '<p>' + link(r.url, '👉 開啟備份檔') + '</p>' : '') + '<div class="row" style="justify-content:flex-end"><button class="btn" data-act="mclose">好</button></div>', { mclose: function () { A.closeModal(); A.refresh(); } });
}
function printHtml(items, d) {
  var h = '<!doctype html><meta charset="utf-8"><title>傳閱紀錄</title><style>body{font:14px/1.6 sans-serif;margin:24px;color:#000}h1{font-size:20px}h2{font-size:16px;margin:18px 0 4px;border-bottom:1px solid #999}table{border-collapse:collapse;width:100%;margin:6px 0}td,th{border:1px solid #999;padding:4px 8px;text-align:left;vertical-align:top}.m{color:#444;font-size:12px}.b{white-space:pre-wrap;margin:4px 0}section{page-break-inside:avoid}</style>' +
    '<h1>' + esc(d.school) + '　傳閱紀錄（已結案）</h1><div class="m">列印時間：' + esc(fmt(d.printedAt)) + '　共 ' + items.length + ' 張</div>';
  items.forEach(function (c) {
    h += '<section><h2>' + esc(c.Title) + '</h2><div class="m">發起人：' + esc(c.Initiator) + '　發起：' + esc(fmt(c.CreatedAt)) + '　截止：' + esc(c.Deadline || '無') + '　結案：' + esc(fmt(c.ClosedAt)) + '　單位：' + esc(c.Units) + '</div><div class="b">' + esc(c.Body) + '</div>' +
      '<table><tr><th style="width:18%">閱畢者</th><th style="width:22%">閱畢時間</th><th>意見</th></tr>' + (c.reads.length ? c.reads.map(function (r) { return '<tr><td>' + esc(r.Name) + '</td><td>' + esc(fmt(r.ReadAt)) + '</td><td>' + esc(r.Opinion) + '</td></tr>'; }).join('') : '<tr><td colspan="3">（沒有閱畢紀錄）</td></tr>') + '</table></section>';
  });
  return h;
}

A.registerModule({
  id: 'backup',
  tabs: function () { return [{ id: 'main', label: '🗄️ 備份紀錄', adm: '創' }, { id: 'clean', label: '🧹 備份並清空', adm: '創' }, { id: 'circ', label: '📨 傳閱紀錄', adm: '創' }, { id: 'notice', label: '📣 清理公告', adm: '創' }]; },
  load: async function (tab) {
    if (tab === 'main' || tab === 'clean') st.d = await A.api('backup.status');
    if (tab === 'circ') st.circ = await A.api('backup.circPreview');
  },
  render: function (tab) {
    var d = st.d;
    if (tab === 'main') {
      if (!d) return emptyMsg('載入中…');
      var h = '<div class="card"><h3 style="margin-top:0">自動年度備份</h3><p class="muted" style="margin:0">每年 1/1 系統會自動把「操作紀錄、借閱紀錄（已歸還）、預約」備份成一個試算表檔，存放在你的雲端硬碟，檔名「【備份】系統年度備份 ○○○○ 年度」。主表會多留一年，下一個 1/1 才移除再早一年的資料。未歸還的借閱不會被移除。結束的預約滿 3 個月會先移到「預約暫存」，年度備份時一起放進備份檔。</p>' +
        '<p style="margin:10px 0 0">已完成到：<b>' + (d.annual.lastYear ? d.annual.lastYear + ' 年度' : '尚未執行') + '</b>　預約暫存：<b>' + d.annual.stagedRes + '</b> 筆</p>' +
        '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" data-act="selfTest">🧪 測試備份功能</button><button class="btn ghost sm" data-act="annual">現在執行一次年度備份</button></div></div>';
      h += '<div class="sectitle">備份紀錄</div>' + (d.last.length ? '<div class="card" style="padding:0;overflow:auto"><table class="tbl"><tr><th>時間</th><th>類型</th><th>範圍</th><th>內容</th><th></th></tr>' +
        d.last.map(function (r) { return '<tr><td>' + esc(fmt(r.Time)) + '</td><td>' + esc(r.Kind) + '</td><td>' + esc(r.Scope) + '</td><td>' + esc(counts(r.Counts)) + (r.Note ? '<div class="muted">' + esc(r.Note) + '</div>' : '') + '</td><td>' + link(r.Url) + '</td></tr>'; }).join('') + '</table></div>' : emptyMsg('還沒有備份紀錄'));
      return h;
    }
    if (tab === 'clean') {
      if (!d) return emptyMsg('載入中…');
      return '<div class="muted" style="margin-bottom:10px">按下後，系統會先把資料備份成一個試算表檔，確認筆數一致後才清空。備份失敗時資料不會被動到。清空排班時，簽到紀錄會放進同一個備份檔，一起清空。' + (d.place ? '<br>📁 備份檔放在：<b>' + esc(d.place) + '</b>；之後也可以從「備份紀錄」分頁開啟。' : '') + '</div>' +
        d.groups.map(function (g) {
          return '<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:200px"><b>' + esc(g.name) + '</b><div class="meta">目前 ' + (g.parts && g.parts.length > 1 ? partsText(g) : g.count + ' 筆') + (g.pending ? '　<span style="color:#b45309">⚠ 有 ' + g.pending + ' 筆補打卡待核可</span>' : '') + (g.sensitive ? '　<span style="color:#b91c1c">含學生個資，備份檔請妥善保管</span>' : '') + '</div></div>' +
            '<button class="btn ghost sm" data-act="clear" data-g="' + esc(g.id) + '"' + (g.count ? '' : ' disabled') + '>備份並清空</button></div></div>';
        }).join('');
    }
    if (tab === 'circ') {
      var c = st.circ; if (!c) return emptyMsg('載入中…');
      if (!c.items.length) return emptyMsg('目前沒有已結案的傳閱單');
      var n = c.items.reduce(function (s, x) { return s + x.reads.length; }, 0);
      return '<div class="card"><p style="margin:0">已結案的傳閱單 <b>' + c.items.length + '</b> 張，閱畢紀錄與意見共 <b>' + n + '</b> 筆。</p><p class="muted">請先按「列印／另存 PDF」留存，再按「備份並清空」。進行中與已完成但未結案的傳閱單不會被動到。</p>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" data-act="print">🖨 列印／另存 PDF</button><button class="btn ghost" data-act="circClear">備份並清空</button></div></div>' +
        c.items.map(function (x) { return '<div class="card"><b>' + esc(x.Title) + '</b><div class="meta">' + esc(x.Initiator) + ' · ' + esc(fmt(x.CreatedAt)) + ' · 閱畢 ' + x.reads.length + ' 人</div></div>'; }).join('');
    }
    return '<form class="card" data-submit="noticePrev"><h3 style="margin-top:0">清理舊公告</h3><p class="muted">刪除指定日期以前發布的公告（置頂中的公告不會被刪除）。這個動作不做備份，無法復原。</p>' + field('刪除這個日期以前的公告', 'before', '', { type: 'date', req: true }) + '<button class="btn">先看有幾則</button></form>';
  },
  actions: {
    selfTest: async function () { if (!await ask('系統會在你的雲端硬碟建立一個空白的測試檔，用來確認備份功能可以使用。不會動到任何資料，測試檔之後可以自行刪除。', '開始測試')) return; done(await C('selfTest')); },
    annual: async function () { if (!await ask('現在執行年度備份嗎？已完成的年度不會重複建立。', '執行')) return; done(await C('annualNow')); },
    clear: async function (el) {
      var g = (st.d.groups || []).filter(function (x) { return x.id === el.dataset.g; })[0]; if (!g) return;
      var ignore = false;
      if (g.pending) { if (!await ask('「' + g.name + '」還有 ' + g.pending + ' 筆補打卡尚未核可或退回，清空後就無法審核了。仍要繼續嗎？', '仍要繼續')) return; ignore = true; }
      if (!await ask('確定要備份並清空「' + g.name + '」（' + (g.parts && g.parts.length > 1 ? partsText(g) : g.count + ' 筆') + '）嗎？備份成功後，這些資料會從系統移除' + (/_shifts$/.test(g.id) ? '，還沒到日期的班也會一起清掉' : '') + '。', '備份並清空')) return;
      done(await C('run', { group: g.id, confirm: true, ignorePending: ignore }));
    },
    print: function () {
      var w = window.open('', '_blank'); if (!w) { A.openModal('<h3>無法開啟列印視窗</h3><p>瀏覽器擋住了彈出視窗，請允許本網站的彈出視窗後再試一次。</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="mclose">好</button></div>', { mclose: A.closeModal }); return; }
      w.document.open(); w.document.write(printHtml(st.circ.items, st.circ)); w.document.close(); setTimeout(function () { try { w.focus(); w.print(); } catch (e) {} }, 300);
    },
    circClear: async function () {
      if (!await ask('請確認你已經列印或另存 PDF。系統會再備份成試算表檔，然後清除已結案傳閱單的閱畢紀錄與意見。', '已留存，繼續')) return;
      if (!await ask('最後確認：清除後，已結案傳閱單的閱畢紀錄與意見就只剩備份檔裡有。要繼續嗎？', '備份並清空')) return;
      done(await C('circClear', { confirm: true }));
    }
  },
  submits: {
    noticePrev: async function (f) {
      var d = formData(f), r = await C('noticePreview', { before: d.before });
      if (!r.count) { A.openModal('<h3>沒有符合的公告</h3><p>' + esc(d.before) + ' 以前沒有可清理的公告（置頂的不算）。</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="mclose">好</button></div>', { mclose: A.closeModal }); return; }
      if (!await ask(d.before + ' 以前的公告共 ' + r.count + ' 則（全部公告 ' + r.total + ' 則），例如「' + r.sample.map(function (x) { return x.Title; }).slice(0, 3).join('」「') + '」。刪除後無法復原，確定嗎？', '刪除 ' + r.count + ' 則')) return;
      done(await C('noticeClean', { before: d.before, confirm: true }));
    }
  }
});
})();
