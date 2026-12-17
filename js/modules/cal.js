/**
 * 📅 行事曆 (modules/cal.js)，對應後端 Cal.gs。
 * 三種視圖：全體（後台管理員以上可改）、班級（該班老師可改）、個人（自己的排班＋指定給我／我們班的活動＋私人備忘）。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, formData = A.formData, ask = A.ask, emptyMsg = A.emptyMsg;
var toast = A.toast || window.toast;
var WD = ['日', '一', '二', '三', '四', '五', '六'];
var st = { scope: 'all', month: '', cls: '', d: null, shifts: [] };
function C(a, p) { return A.call('cal.' + a, p || {}); }
function z2(n) { return (n < 10 ? '0' : '') + n; }
function today() { var d = new Date(); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()); }
function monthRange(m) { var y = +m.slice(0, 4), mo = +m.slice(5, 7), last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return { from: m + '-01', to: m + '-' + z2(last) }; }
function shiftMonth(m, k) { var dt = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)); return dt.getUTCFullYear() + '-' + z2(dt.getUTCMonth() + 1); }
function hol() { return A.hol || { load: function () { return Promise.resolve(); }, info: function () { return null; } }; }
function calAlive() { return !!document.querySelector('[data-act=cScope]'); }
async function reload() {
  if (!st.month) st.month = today().slice(0, 7);
  var m = st.month, r = monthRange(m);
  st.d = await A.api('cal.list', r); st.shifts = [];
  if (!st.cls) st.cls = st.d.myClass || (st.d.classes[0] || '');
  // 國定假日與「我的排班」不擋畫面：行事曆先顯示，這些資料到了再補上
  var h = hol(), y = +m.slice(0, 4);
  if (!(h.info && h.info(m + '-01'))) h.load(y).catch(function () {}).then(function () { if (st.month === m && calAlive()) A.renderView(); });
  if (st.scope === 'me') ['asc', 'vac'].forEach(function (k) {
    A.api(k + '.schedule', r).then(function (d) { return d.rows || []; }, function () { return []; }).then(function (rows) {
      if (st.month !== m || st.scope !== 'me') return;
      rows.forEach(function (v) { if (v.mine || v.original) st.shifts.push({ shift: true, Date: v.Date, Title: (k === 'asc' ? '課後班 ' : '寒暑假 ') + v.Slot, Scope: '排班' }); });
      if (calAlive()) A.renderView();
    });
  });
}
function myId() { return A.S.user.UserID; }
function visible() {
  var d = st.d, ev = d.events, me = myId();
  if (st.scope === 'all') return ev.filter(function (e) { return e.Scope === '全體'; });
  if (st.scope === 'class') return ev.filter(function (e) { return e.Scope === '班級' && e.Class === st.cls; });
  var out = ev.filter(function (e) { return (e.Scope === '全體' && e.Assignees.indexOf(me) >= 0) || (e.Scope === '班級' && d.myClass && e.Class === d.myClass) || (e.Scope === '班級' && e.Assignees.indexOf(me) >= 0) || (e.Scope === '個人'); });
  return out.concat(st.shifts);
}
function timeOf(e) { return e.shift ? '' : (e.StartTime ? e.StartTime + (e.EndTime ? '–' + e.EndTime : '') : ''); }
function dayEvents(list, ds) { return list.filter(function (e) { return e.Date <= ds && (e.EndDate || e.Date) >= ds; }); }
function chipCls(e) { return e.shift ? 'ev ev-sh' : e.Scope === '個人' ? 'ev ev-me' : e.Scope === '班級' ? 'ev ev-cl' : 'ev'; }
function canAddHere() { return st.scope === 'me' || (st.scope === 'all' ? st.d.isStaff : (st.d.isStaff || (!!st.d.myClass && st.cls === st.d.myClass))); }
function bar() {
  var seg = [['all', '全體'], ['class', '班級'], ['me', '個人']].map(function (x) { return '<button class="btn sm' + (st.scope === x[0] ? '' : ' ghost') + '" data-act="cScope" data-s="' + x[0] + '">' + x[1] + '</button>'; }).join('');
  var sel = st.scope === 'class' && st.d && st.d.isStaff ? '<select id="calCls">' + st.d.classes.map(function (c) { return '<option' + (c === st.cls ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' : (st.scope === 'class' ? '<b>' + esc(st.cls || '（尚未設定班級）') + '</b>' : '');
  return '<div class="row" style="gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px"><span class="row" style="gap:4px">' + seg + '</span>' + sel +
    '<span style="flex:1"></span><button class="btn ghost sm" data-act="cPrev" aria-label="上個月">‹</button><b style="min-width:92px;text-align:center">' + st.month.slice(0, 4) + ' 年 ' + (+st.month.slice(5)) + ' 月</b><button class="btn ghost sm" data-act="cNext" aria-label="下個月">›</button><button class="btn ghost sm" data-act="cToday">今天</button>' +
    (st.d && canAddHere() ? '<button class="btn ghost sm" data-act="cBulk">📋 批次輸入</button><button class="btn sm" data-act="cAdd" data-d="">＋ 新增活動</button>' : '') + '</div>';
}
// 批次輸入：每行「日期時間、事件」。日期 YYYY/MM/DD，時間 HH:MM（可省略＝全天）；分隔可用逗號、頓號或 Tab
function parseBulk(text) {
  var rows = [], errs = [];
  String(text || '').split(/\r?\n/).forEach(function (line, i) {
    if (!line.trim()) return;
    var m = /^\s*(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?(?:\s*[,，、\t]\s*|\s+)(.+?)\s*$/.exec(line);
    if (!m) { errs.push('第 ' + (i + 1) + ' 行格式不對：' + line.trim().slice(0, 30)); return; }
    var mo = +m[2], da = +m[3], dt = new Date(Date.UTC(+m[1], mo - 1, da));
    if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== da) { errs.push('第 ' + (i + 1) + ' 行日期不存在：' + m[1] + '/' + m[2] + '/' + m[3]); return; }
    if (m[4] !== undefined && (+m[4] > 23 || +m[5] > 59)) { errs.push('第 ' + (i + 1) + ' 行時間不正確'); return; }
    rows.push({ Date: m[1] + '-' + z2(mo) + '-' + z2(da), Time: m[4] !== undefined ? z2(+m[4]) + ':' + m[5] : '', Title: m[6] });
  });
  return { rows: rows, errs: errs };
}
function bulkForm() {
  var d = st.d, sc = st.scope === 'me' ? '個人' : st.scope === 'all' ? '全體' : '班級', scopes = [];
  if (d.isStaff) scopes.push('全體'); if (d.isStaff || d.myClass) scopes.push('班級'); scopes.push('個人');
  var cls = st.scope === 'class' ? st.cls : (d.myClass || d.classes[0] || '');
  A.openModal('<h3>批次輸入活動</h3><form data-submit="cBulkSave"><label class="f"><span>範圍<em>*</em></span><select name="Scope" id="cBScope">' + scopes.map(function (s) { return '<option' + (s === sc ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label>' +
    '<label class="f" id="cBCls"' + (sc === '班級' ? '' : ' style="display:none"') + '><span>班級<em>*</em></span><select name="Class">' + (d.isStaff ? d.classes : [d.myClass]).map(function (c) { return '<option' + (c === cls ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
    '<label class="f"><span>活動清單（每行一筆）<em>*</em></span><textarea name="text" rows="9" required placeholder="2027/01/05 09:00、開學日&#10;2027/01/20 14:30、期末家長會&#10;2027/02/10、寒假結束（沒填時間＝全天）"></textarea></label>' +
    '<div class="muted" style="margin-bottom:10px">格式：日期時間、事件。日期寫 YYYY/MM/DD，時間寫 HH:MM（可省略）；日期後面用「、」或逗號隔開。一次最多 200 筆，有任何一行不對就整批都不會新增，並會告訴您是哪一行。完全相同的活動會自動略過。</div>' +
    '<div class="row" style="gap:8px"><button class="btn">新增</button><button type="button" class="btn ghost" data-act="mclose">取消</button></div></form>', { mclose: A.closeModal });
}
function grid() {
  var m = st.month, list = visible(), t = today(), first = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1, 1)).getUTCDay(), days = +monthRange(m).to.slice(8, 10), cells = '', H = hol();
  for (var i = 0; i < first; i++) cells += '<div class="cal-c cal-x"></div>';
  for (var d = 1; d <= days; d++) {
    var ds = m + '-' + z2(d), L = dayEvents(list, ds), wd = (first + d - 1) % 7, hi = H.info(ds), off = hi ? hi.off[ds] !== undefined : (wd === 0 || wd === 6), hn = hi ? (hi.off[ds] || '') : '', wk = hi && hi.work[ds] !== undefined;
    var body = L.slice(0, 3).map(function (e) { return '<div class="' + chipCls(e) + '">' + (timeOf(e) ? '<i>' + esc(timeOf(e).slice(0, 5)) + '</i> ' : '') + esc(e.Title) + '</div>'; }).join('') + (L.length > 3 ? '<div class="muted" style="font-size:calc(12px*var(--fs,1))">還有 ' + (L.length - 3) + ' 項…</div>' : '');
    cells += '<div class="cal-c cal-has' + (off ? ' cal-off' : '') + (ds === t ? ' cal-today' : '') + '" data-act="cDay" data-d="' + ds + '"><div class="cal-d">' + d + (hn ? ' <span class="cal-hn">' + esc(hn) + '</span>' : '') + (wk ? ' <span class="cal-wk">補班</span>' : '') + '</div>' + body + '</div>';
  }
  return '<div class="cal-wrap"><div class="cal">' + WD.map(function (w, i) { return '<div class="cal-h' + (i === 0 || i === 6 ? ' cal-hw' : '') + '">' + w + '</div>'; }).join('') + cells + '</div></div>' +
    '<div class="muted" style="margin:8px 2px 0;font-size:calc(13px*var(--fs,1))">' + (st.scope === 'me' ? '綠色是您的排班，藍色是班級活動，黃色是您的私人備忘。' : '') + '點日期可看詳細內容。</div>';
}
function view() {
  if (!st.d) return emptyMsg('載入中…');
  if (st.scope === 'class' && !st.cls) return bar() + emptyMsg('您還沒有設定班級，請洽管理員');
  return bar() + grid();
}
function dayModal(ds) {
  var list = dayEvents(visible(), ds);
  var h = '<h3>' + esc(ds.replace(/-/g, '/')) + '</h3>';
  h += list.length ? list.map(function (e) {
    if (e.shift) return '<div class="card" style="padding:10px;margin-bottom:8px"><b>' + esc(e.Title) + '</b> <span class="chip" style="background:#e6f4ea;color:#1b7a43">排班</span></div>';
    var who = (e.Assignees || []).map(function (id) { var p = st.d.people.filter(function (x) { return x.UserID === id; })[0]; return p ? p.Name : ''; }).filter(Boolean).join('、');
    return '<div class="card" style="padding:10px;margin-bottom:8px"><div><b>' + esc(e.Title) + '</b> <span class="chip" style="background:#eef3f3">' + esc(e.Scope + (e.Class ? '：' + e.Class : '')) + '</span></div>' +
      '<div class="meta">' + esc((e.Date !== (e.EndDate || e.Date) ? e.Date.replace(/-/g, '/') + '～' + e.EndDate.replace(/-/g, '/') + ' ' : '') + timeOf(e)) + (e.Place ? '　📍' + esc(e.Place) : '') + '</div>' +
      (who ? '<div class="meta">👤 ' + esc(who) + '</div>' : '') + (e.Note ? '<div style="margin-top:4px;white-space:pre-wrap">' + esc(e.Note) + '</div>' : '') +
      (e.canEdit ? '<div class="row" style="justify-content:flex-end;gap:6px;margin-top:6px"><button class="btn ghost sm" data-act="cEdit" data-id="' + esc(e.EventID) + '">編輯</button><button class="btn ghost sm" data-act="cDel" data-id="' + esc(e.EventID) + '">刪除</button></div>' : '') + '</div>';
  }).join('') : '<div class="muted" style="margin-bottom:10px">這天沒有活動。</div>';
  h += '<div class="row" style="justify-content:flex-end;gap:8px">' + (canAddHere() ? '<button class="btn sm" data-act="cAdd" data-d="' + ds + '">＋ 新增活動</button>' : '') + '<button class="btn ghost sm" data-act="mclose">關閉</button></div>';
  A.openModal(h);
}
function form(e, ds) {
  var d = st.d, ed = !!e, sc = ed ? e.Scope : (st.scope === 'me' ? '個人' : st.scope === 'all' ? '全體' : '班級');
  var scopes = [];
  if (d.isStaff) scopes.push('全體'); if (d.isStaff || d.myClass) scopes.push('班級'); scopes.push('個人');
  var cls = ed ? e.Class : (st.scope === 'class' ? st.cls : (d.myClass || d.classes[0] || ''));
  var h = '<h3>' + (ed ? '編輯活動' : '新增活動') + '</h3><form data-submit="cSave"><input type="hidden" name="EventID" value="' + esc(ed ? e.EventID : '') + '">';
  if (!ed) h += '<label class="f"><span>範圍<em>*</em></span><select name="Scope" id="cScopeSel">' + scopes.map(function (s) { return '<option' + (s === sc ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label>' +
    '<label class="f" id="cClsRow"' + (sc === '班級' ? '' : ' style="display:none"') + '><span>班級<em>*</em></span><select name="Class">' + (d.isStaff ? d.classes : [d.myClass]).map(function (c) { return '<option' + (c === cls ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></label>';
  else h += '<div class="meta" style="margin-bottom:8px">範圍：' + esc(e.Scope + (e.Class ? '：' + e.Class : '')) + '</div>';
  h += A.field('標題', 'Title', ed ? e.Title : '', { req: true, max: 50 }) +
    '<div class="row" style="gap:8px"><div style="flex:1">' + A.field('開始日期', 'Date', ed ? e.Date : (ds || today()), { type: 'date', req: true }) + '</div><div style="flex:1">' + A.field('結束日期（連續多天才填）', 'EndDate', ed && e.EndDate !== e.Date ? e.EndDate : '', { type: 'date' }) + '</div></div>' +
    '<div class="row" style="gap:8px"><div style="flex:1">' + A.field('開始時間（選填）', 'StartTime', ed ? e.StartTime : '', { type: 'time' }) + '</div><div style="flex:1">' + A.field('結束時間（選填）', 'EndTime', ed ? e.EndTime : '', { type: 'time' }) + '</div></div>' +
    A.field('地點（選填）', 'Place', ed ? e.Place : '', { max: 30 }) + A.field('備註（選填）', 'Note', ed ? e.Note : '', { type: 'textarea' });
  var showAs = ed ? e.Scope !== '個人' : sc !== '個人';
  h += '<details id="cAsg" style="margin-bottom:10px' + (showAs ? '' : ';display:none') + '"><summary>指定人員（選填，例如值班；被指定的人會在「個人」看到）</summary><div style="max-height:180px;overflow:auto;padding:6px 0">' +
    d.people.map(function (p) { return '<label style="display:inline-block;margin:2px 10px 2px 0"><input type="checkbox" name="asg" value="' + esc(p.UserID) + '"' + (ed && e.Assignees.indexOf(p.UserID) >= 0 ? ' checked' : '') + '> ' + esc(p.Name) + '</label>'; }).join('') + '</div></details>' +
    '<div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>';
  A.openModal(h);
}
function findEv(id) { return st.d.events.filter(function (e) { return e.EventID === id; })[0]; }
A.registerModule({
  id: 'cal',
  tabs: function () { return [{ id: 'main', label: '📅 行事曆' }]; },
  load: async function () { await reload(); },
  prefetch: function () { var r = monthRange(today().slice(0, 7)), ids = (A.S.modules || []).map(function (x) { return x.id; }), l = [['cal.list', r]]; ['asc', 'vac'].forEach(function (k) { if (ids.indexOf(k) >= 0) l.push([k + '.schedule', r]); }); return l; },
  render: function () { return view(); },
  onChange: function (e) {
    if (e.target.id === 'calCls') { st.cls = e.target.value; A.renderView(); }
    if (e.target.id === 'cBScope') { var br = document.getElementById('cBCls'); if (br) br.style.display = e.target.value === '班級' ? '' : 'none'; }
    if (e.target.id === 'cScopeSel') { var v = e.target.value, r = document.getElementById('cClsRow'), a = document.getElementById('cAsg'); if (r) r.style.display = v === '班級' ? '' : 'none'; if (a) a.style.display = v === '個人' ? 'none' : ''; }
  },
  actions: {
    cScope: async function (el) { st.scope = el.dataset.s; await A.refresh(); },
    cPrev: async function () { st.month = shiftMonth(st.month, -1); await A.refresh(); },
    cNext: async function () { st.month = shiftMonth(st.month, 1); await A.refresh(); },
    cToday: async function () { st.month = today().slice(0, 7); await A.refresh(); },
    cDay: function (el) { dayModal(el.dataset.d); },
    cBulk: function () { bulkForm(); },
    cAdd: function (el) { form(null, el.dataset.d); },
    cEdit: function (el) { var e = findEv(el.dataset.id); if (e) form(e); },
    cDel: async function (el) { if (!await ask('確定刪除這個活動嗎？', '刪除')) return; await C('remove', { EventID: el.dataset.id }); await reload(); A.renderView(); }
  },
  submits: {
    cBulkSave: async function (f) {
      var d = formData(f), r = parseBulk(d.text);
      if (r.errs.length) { toast(r.errs.slice(0, 3).join('；') + (r.errs.length > 3 ? '…共 ' + r.errs.length + ' 處' : ''), 'err'); return; }
      if (!r.rows.length) { toast('沒有可新增的活動'); return; }
      var res = await C('import', { Scope: d.Scope, Class: d.Scope === '班級' ? d.Class : '', rows: r.rows });
      A.closeModal(); toast(res.message); await reload(); A.renderView();
    },
    cSave: async function (f) {
      var d = formData(f); d.Assignees = Array.prototype.map.call(f.querySelectorAll('input[name=asg]:checked'), function (x) { return x.value; }); delete d.asg;
      if (d.Scope !== '班級') delete d.Class;
      await C('save', d); A.closeModal(); await reload(); A.renderView();
    }
  }
});
})();
