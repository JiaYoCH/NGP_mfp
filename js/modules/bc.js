/**
 * 📢 廣播通知 (modules/bc.js)，對應後端 Duty.gs 的 moduleBroadcast_。
 * 只有創建者看得到。發送後，對象登入或回到網頁時會跳出視窗（core.js 的 bcShow），按「我知道了」才算讀過。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, toast = A.toast;
var st = { rows: [], people: [], titles: [], q: '', hq: '', hf: '', ht: '', matched: 0, filtered: false };
function C(a, p) { return A.call('bc.' + a, p || {}); }
function can(u) { return !!(u && u.Role === 0); }
async function reload() { var d = await A.api('bc.list', { q: st.hq, from: st.hf, to: st.ht }); st.rows = d.rows || []; st.people = d.people || []; st.titles = d.titles || []; st.matched = d.matched || 0; st.filtered = !!d.filtered; }
function redrawHist() { var el = document.getElementById('bcHist'); if (el) el.outerHTML = histCard(); else A.renderView(); } // 只重畫紀錄，不動上面正在填的發送表單
function peopleBox() {
  var q = st.q.trim();
  return st.people.map(function (p) {
    var label = p.Name + (p.Title ? '（' + p.Title + '）' : '') + (p.Class ? ' ' + p.Class : '');
    var hide = q && label.indexOf(q) < 0;
    return '<label class="chk bc-p"' + (hide ? ' hidden' : '') + ' style="display:' + (hide ? 'none' : 'inline-flex') + ';gap:4px;margin:3px 10px 3px 0"><input type="checkbox" name="u" value="' + esc(p.UserID) + '"> ' + esc(label) + '</label>';
  }).join('') || '<div class="muted">目前沒有可以通知的帳號</div>';
}
function composeCard() {
  return '<div class="card"><h3>📢 發送廣播</h3>' +
    '<form data-submit="bcSend">' +
    field('標題', 'title', '', { req: true, max: 50, ph: '例如：明天停課通知' }) +
    field('內容', 'body', '', { type: 'textarea', req: true, hint: '最多 1000 字；對方會看到完整內容（可換行）' }) +
    '<div class="f"><span>通知對象<em>*</em></span>' +
    '<label class="chk" style="display:flex;gap:6px;margin:4px 0"><input type="checkbox" name="all" value="1"> 全部已啟用帳號的人（勾選後下面不用再選）</label>' +
    '<div class="muted" style="margin:6px 0 2px">依職稱（同職稱的人都會收到）</div><div>' +
    st.titles.map(function (t) { return '<label class="chk" style="display:inline-flex;gap:4px;margin:3px 10px 3px 0"><input type="checkbox" name="t" value="' + esc(t) + '"> ' + esc(t) + '</label>'; }).join('') + '</div>' +
    '<div class="muted" style="margin:8px 0 2px">指定人員（可多選）</div>' +
    '<input type="search" id="bcSearch" placeholder="輸入姓名、職稱或班級來篩選" value="' + esc(st.q) + '" style="margin-bottom:6px">' +
    '<div id="bcPeople" style="max-height:220px;overflow:auto;border:1px solid var(--line,#ddd);border-radius:8px;padding:6px 10px">' + peopleBox() + '</div></div>' +
    '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" type="submit">📢 發送</button></div></form></div>';
}
function histCard() {
  var h = st.rows.length ? st.rows.map(function (r) {
    var left = r.total - r.read;
    return '<div class="card" style="margin:8px 0"><div class="row" style="justify-content:space-between;gap:8px"><b>' + esc(r.Title) + '</b><button class="btn ghost sm" data-act="bcDel" data-id="' + esc(r.MsgID) + '">刪除</button></div>' +
      '<div class="muted">' + esc(r.At) + '　對象：' + esc(r.Target) + '</div>' +
      '<div style="white-space:pre-wrap;margin:6px 0">' + esc(r.Body) + '</div>' +
      '<div>已讀 <b>' + r.read + '</b> / ' + r.total + ' 人' + (left ? '　<span class="muted">還沒按「我知道了」：' + esc(r.unread.join('、')) + '</span>' : '　✅ 全部都讀了') + '</div></div>';
  }).join('') : emptyMsg(st.filtered ? '沒有符合條件的廣播' : '還沒有發送過廣播');
  var bar = '<form class="row" data-submit="bcFind" style="gap:8px;flex-wrap:wrap;align-items:flex-end;margin:6px 0 10px">' +
    '<input type="search" name="q" placeholder="搜尋標題、內容或對象" value="' + esc(st.hq) + '" style="flex:1 1 180px">' +
    '<label class="muted">從 <input type="date" name="from" value="' + esc(st.hf) + '"></label><label class="muted">到 <input type="date" name="to" value="' + esc(st.ht) + '"></label>' +
    '<button class="btn sm" type="submit">🔍 查詢</button>' + (st.filtered ? '<button class="btn ghost sm" type="button" data-act="bcClear">清除條件</button>' : '') + '</form>';
  var info = st.filtered ? '<div class="muted" style="margin-bottom:6px">符合 ' + st.matched + ' 則' + (st.matched > st.rows.length ? '，只顯示最新 ' + st.rows.length + ' 則，請縮小條件' : '') + '</div>' : (st.matched > st.rows.length ? '<div class="muted" style="margin-bottom:6px">共 ' + st.matched + ' 則，只顯示最近 ' + st.rows.length + ' 則；更早的請用上面的搜尋或日期</div>' : '');
  return '<div class="card" id="bcHist"><h3>已發送的廣播</h3>' + bar + info + h + '</div>';
}
A.registerModule({
  id: 'bc',
  topNav: [{ tab: 'main', label: '📢 廣播', tier: 1 }],
  topNavIf: can,
  tabs: function () { return [{ id: 'main', label: '📢 廣播' }]; },
  autoRefresh: { show: ['main'], poll: [] },
  load: async function () { if (!can(A.S.user)) return; await reload(); },
  render: function () { return can(A.S.user) ? composeCard() + histCard() : emptyMsg('只有創建者可以發送廣播。'); },
  actions: {
    bcClear: async function () { st.hq = ''; st.hf = ''; st.ht = ''; await reload(); redrawHist(); },
    bcDel: async function (el) {
      if (!await A.ask('確定要刪除這則廣播嗎？還沒讀的人就不會再看到。', '刪除')) return;
      await C('remove', { id: el.dataset.id }); toast('已刪除'); await reload(); A.renderView();
    }
  },
  submits: {
    bcFind: async function (f) {
      var fd = new FormData(f); st.hq = String(fd.get('q') || '').trim(); st.hf = String(fd.get('from') || ''); st.ht = String(fd.get('to') || '');
      if (st.hf && st.ht && st.hf > st.ht) { toast('開始日期不能晚於結束日期'); return; }
      await reload(); redrawHist();
    },
    bcSend: async function (f) {
      var fd = new FormData(f), all = fd.get('all') === '1', ids = fd.getAll('u'), ts = fd.getAll('t');
      var title = String(fd.get('title') || '').trim(), body = String(fd.get('body') || '').trim();
      if (!title || !body) { toast('請填寫標題與內容'); return; }
      if (!all && !ids.length && !ts.length) { toast('請選擇要通知的對象'); return; }
      if (!await A.ask('要發送「' + title + '」嗎？發送後對方一開啟網頁就會跳出視窗。', '發送')) return;
      var r = await C('send', { title: title, body: body, toAll: all, userIds: all ? [] : ids, titles: all ? [] : ts });
      toast(r.message || '已發送'); st.q = ''; await reload(); A.renderView();
    }
  }
});
document.addEventListener('input', function (e) {
  if (!e.target || e.target.id !== 'bcSearch') return;
  st.q = e.target.value; var q = st.q.trim();
  document.querySelectorAll('#bcPeople .bc-p').forEach(function (l) { var hide = q && l.textContent.indexOf(q) < 0; l.style.display = hide ? 'none' : 'inline-flex'; });
});
})();
