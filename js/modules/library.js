/**
 * 📚 圖書借閱模組 (modules/library.js)
 * 對應後端 Library.gs。這個檔案是「新增功能」的範本：
 *   1. 用 App.registerModule 註冊（id 要和後端模組代號相同）
 *   2. 後端動作用 'library.動作名稱' 呼叫
 *   3. 畫面用 tabs / render / actions / submits 描述
 */
(function () {
'use strict';
var A = window.App, S = A.S, $ = A.$, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask, toast = A.toast;
var L = function (a, p) { return A.call('library.' + a, p); };      // 會顯示後端回傳的訊息
var Q = function (a, p) { return A.api('library.' + a, p); };       // 靜默呼叫
var st = { books: [], mine: null, sd: null, hist: null, f: { q: '', cat: '', st: '', limit: 60 }, lq: '', lf: '', bq: '', bf: '', rq: '', mq: '', ew: '', et: '', ev: null, pg: { bk: { p: 1, n: 30 }, bm: { p: 1, n: 50 }, mh: { p: 1, n: 20 } } };
var STAFF_TABS = ['desk', 'loans', 'resv', 'renew', 'bookmgr', 'hist', 'import', 'stock'];
var OUT_REASONS = ['報廢', '遺失', '贈送／捐出', '其他下架'];

var STICON = { '在館': '✅ ', '借出中': '📘 ', '逾期': '⏰ ', '預約中': '🔖 ' };
function chip(s) { var k = ['在館', '借出中', '逾期', '預約中'].indexOf(s) >= 0 ? s : 'other'; return '<span class="chip st-' + k + '">' + (STICON[s] || '⛔ ') + esc(s) + '</span>'; }

// ───────── 找書 ─────────
function pausedBanner() { return S.user && S.user.Paused ? '<div class="note warn" style="margin-bottom:12px">⏸ 您目前「暫停借書」：可以查看、歸還已借的書，但不能預約或續借。如有疑問請洽後台管理員。</div>' : ''; }
function viewBooks() {
  var cats = []; st.books.forEach(function (b) { if (b.Category && cats.indexOf(b.Category) < 0) cats.push(b.Category); }); cats.sort();
  var sts = ['在館', '借出中', '逾期', '預約中', '暫停流通'];
  return pausedBanner() + '<div class="toolbar"><input id="q" type="search" placeholder="搜尋書名、作者、出版社、ISBN" value="' + esc(st.f.q) + '">' +
    '<select id="fcat"><option value="">全部分類</option>' + cats.map(function (c) { return '<option' + (st.f.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
    '<select id="fst"><option value="">全部狀態</option>' + sts.map(function (c) { return '<option' + (st.f.st === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select></div>' +
    '<div class="muted" id="bcount" style="margin:0 2px 10px"></div><div id="booklist"></div>';
}
// ───────── 換頁工具 ─────────
function pagerHtml(k, total) {
  var g = st.pg[k], pages = Math.max(1, Math.ceil(total / g.n)); if (g.p > pages) g.p = pages; if (g.p < 1) g.p = 1;
  var b = function (label, p, dis, cur) { return '<button class="btn ' + (cur ? '' : 'ghost ') + 'sm" data-act="pg" data-k="' + k + '" data-p="' + p + '"' + (dis ? ' disabled' : '') + '>' + label + '</button>'; };
  var nums = [], from = Math.max(1, g.p - 2), to = Math.min(pages, g.p + 2); for (var i = from; i <= to; i++) nums.push(b(i, i, false, i === g.p));
  var sizes = [20, 30, 50, 100].map(function (n) { return '<option value="' + n + '"' + (g.n === n ? ' selected' : '') + '>每頁 ' + n + ' 筆</option>'; }).join('');
  return '<div class="pager" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;margin:14px 0">' +
    b('« 第一頁', 1, g.p === 1) + b('‹ 上一頁', g.p - 1, g.p === 1) + (from > 1 ? '<span class="muted">…</span>' : '') + nums.join('') + (to < pages ? '<span class="muted">…</span>' : '') + b('下一頁 ›', g.p + 1, g.p === pages) + b('最後頁 »', pages, g.p === pages) +
    '<span class="muted">第 ' + g.p + ' / ' + pages + ' 頁</span><select class="pgsize" data-k="' + k + '" style="width:auto;min-height:36px">' + sizes + '</select></div>';
}
function pageSlice(k, rows) { var g = st.pg[k]; return rows.slice((g.p - 1) * g.n, g.p * g.n); }
function filterBooks() {
  var q = st.f.q.trim().toLowerCase(), main = ['在館', '借出中', '逾期', '預約中'];
  return st.books.filter(function (b) {
    if (q && [b.Title, b.Author, b.Publisher, b.ISBN, b.BookID, b.Category].join(' ').toLowerCase().indexOf(q) < 0) return false;
    if (st.f.cat && b.Category !== st.f.cat) return false;
    if (st.f.st) { if (st.f.st === '暫停流通') { if (main.indexOf(b.Status) >= 0) return false; } else if (b.Status !== st.f.st) return false; }
    return true;
  });
}
function bookCard(b) {
  var staff = A.isStaff();
  var meta = [b.Category && '<span>' + esc(b.Category) + '</span>', b.Location && '<span>' + esc(b.Location) + '</span>', b.ISBN && '<span>ISBN ' + esc(b.ISBN) + '</span>', staff && '<span>' + esc(b.BookID) + '</span>'].filter(Boolean).join('');
  var info = '';
  if (b.DueDate) info += '<div class="meta">預計歸還：' + esc(b.DueDate) + (b.Status === '逾期' ? '（已逾期）' : '') + (staff && b.Borrower ? ' · 借閱人：' + esc(b.Borrower) : '') + '</div>';
  if (staff && b.HoldFor) info += '<div class="meta">保留給：' + esc(b.HoldFor) + '（到 ' + esc(b.HoldUntil) + '）</div>';
  if (b.QueueCount) info += '<div class="meta">目前 ' + b.QueueCount + ' 人預約</div>';
  if (staff && (b.Condition && b.Condition !== '正常' || b.Note)) info += '<div class="meta">' + (b.Condition !== '正常' ? '<b>' + esc(b.Condition) + '</b> ' : '') + esc(b.Note) + '</div>';
  var act = '';
  if (b.MyRes) act = '<div class="note ok">' + (b.MyRes.Status === '可取書' ? '已為你保留到 ' + esc(b.MyRes.HoldUntil) + '，請到圖書區請管理員辦理借閱' : '你已預約，目前排第 ' + b.MyRes.Pos + ' 位') + '</div><div><button class="btn ghost sm" data-act="cancelRes" data-id="' + esc(b.MyRes.ResID) + '">取消預約</button></div>';
  else if (b.CanReserve) act = '<div><button class="btn sm" data-act="reserve" data-id="' + esc(b.BookID) + '">預約這本書</button></div>';
  else if (b.ReserveWhy) act = '<div class="note">' + esc(b.ReserveWhy) + '</div>';
  return '<div class="card book s-' + esc(b.Status) + '"><div class="top"><div class="grow"><div class="title">' + esc(b.Title) + '</div><div class="meta">' + esc([b.Author, b.Publisher].filter(Boolean).join('　')) + '</div></div>' + chip(b.Status) + '</div>' +
    (meta ? '<div class="meta">' + meta + '</div>' : '') + info + act + '</div>';
}
function renderBookList() {
  var l = $('#booklist'); if (!l) return;
  var r = filterBooks(), shown = pageSlice('bk', r), g = st.pg.bk;
  $('#bcount').textContent = '共 ' + r.length + ' 本' + (r.length ? '，目前顯示第 ' + ((g.p - 1) * g.n + 1) + '～' + ((g.p - 1) * g.n + shown.length) + ' 本' : '');
  l.innerHTML = shown.length ? shown.map(bookCard).join('') + (r.length > g.n ? pagerHtml('bk', r.length) : '') : emptyMsg('找不到符合的書');
}

// ───────── 我的借閱 ─────────
function evBox() {
  if (!st.ev) return emptyMsg('載入中…');
  var names = []; st.ev.forEach(function (e) { if (!e.mine && names.indexOf(e.name) < 0) names.push(e.name); }); names.sort();
  var all = S.user.Role <= 1;
  return '<div class="muted" style="margin:0 2px 8px">' + (all ? '可查看全校老師的借閱與歸還紀錄，只能查看，不能修改。' : '這裡只會顯示您自己的借閱與歸還紀錄。') + '</div><div class="toolbar"><input id="mhq" type="search" placeholder="搜尋老師、書名、日期（例如 2026/12）" value="' + esc(st.mq) + '">' +
    (all ? '<select id="evw"><option value="">全部老師</option><option value="me"' + (st.ew === 'me' ? ' selected' : '') + '>只看我自己</option>' + names.map(function (n) { return '<option value="n:' + esc(n) + '"' + (st.ew === 'n:' + n ? ' selected' : '') + '>' + esc(n) + '</option>'; }).join('') + '</select>' : '') +
    '<select id="evt"><option value="">借閱＋歸還</option><option' + (st.et === '借閱' ? ' selected' : '') + '>借閱</option><option' + (st.et === '歸還' ? ' selected' : '') + '>歸還</option></select></div>' +
    '<div class="muted" id="mhcount" style="margin:0 2px 8px"></div><div id="mhlist"></div>';
}
function evTime(e) { var t = String(e.time); return t.slice(0, 10).replace(/-/g, '/') + (e.hasTime ? ' ' + t.slice(11, 16) : ''); }
function renderMineHist() {
  var l = $('#mhlist'); if (!l || !st.ev) return; var q = st.mq.trim().toLowerCase().replace(/\//g, '-');
  var rows = st.ev.filter(function (e) {
    if (st.ew === 'me' && !e.mine) return false; if (st.ew.slice(0, 2) === 'n:' && e.name !== st.ew.slice(2)) return false; if (st.et && e.type !== st.et) return false;
    return !q || (e.name + ' ' + e.time + ' ' + e.books.map(function (b) { return b.Title + ' ' + b.BookID + ' ' + b.Author; }).join(' ')).toLowerCase().indexOf(q) >= 0;
  });
  var shown = pageSlice('mh', rows), g = st.pg.mh;
  $('#mhcount').textContent = '共 ' + rows.length + ' 筆事件';
  l.innerHTML = shown.length ? shown.map(function (e) {
    var icon = e.type === '借閱' ? '📤' : '📥', n = e.books.length;
    return '<details class="card" style="padding:12px 16px;margin-bottom:8px"><summary style="cursor:pointer;list-style:none;display:flex;gap:8px;flex-wrap:wrap;align-items:baseline"><span class="muted">' + esc(evTime(e)) + '</span><b>' + icon + ' ' + esc(e.name) + (e.mine ? '（我）' : '') + ' ' + e.type + ' ' + n + ' 本書</b><span class="chip st-' + (e.type === '借閱' ? '借出中' : '在館') + '">' + e.type + '</span><span class="muted" style="margin-left:auto">＋ 展開</span></summary>' +
      '<ul style="margin:10px 0 0;padding-left:22px">' + e.books.map(function (b) { return '<li><b>' + esc(b.Title) + '</b> <span class="meta">' + esc([b.BookID, b.Author].filter(Boolean).join(' · ')) + (b.DueDate ? ' · 應還 ' + esc(b.DueDate) : '') + (b.Note ? ' · ' + esc(b.Note) : '') + '</span></li>'; }).join('') + '</ul></details>';
  }).join('') + (rows.length > g.n ? pagerHtml('mh', rows.length) : '') : emptyMsg('找不到符合的紀錄');
}
function viewMine() {
  var m = st.mine; if (!m) return emptyMsg('載入中…');
  var h = pausedBanner() + '<div class="sectitle" style="margin-top:0">借閱中（' + m.loans.length + ' / ' + m.maxLoans + ' 本）</div>';
  h += m.loans.length ? m.loans.map(function (l) {
    var c = l.Overdue ? '<span class="chip st-逾期">已逾期 ' + (-l.DaysLeft) + ' 天</span>' : (l.DaysLeft <= 5 ? '<span class="chip st-預約中">剩 ' + l.DaysLeft + ' 天</span>' : '<span class="chip st-借出中">剩 ' + l.DaysLeft + ' 天</span>');
    return '<div class="card"><div class="loanrow"><div class="grow"><div style="font-weight:700">' + esc(l.Title) + '</div><div class="meta">借出 ' + esc(l.BorrowDate) + ' · 應還 <b>' + esc(l.DueDate) + '</b>' + (l.RenewCount ? ' · 已續借 ' + l.RenewCount + ' 次' : '') + '</div></div>' + c + '</div>' +
      '<div style="margin-top:10px">' + (l.CanRenew ? '<button class="btn ghost sm" data-act="renew" data-id="' + esc(l.LoanID) + '">申請續借</button>' : '<span class="note' + (l.Pending ? ' warn' : '') + '">' + esc(l.RenewWhy) + '</span>') + '</div></div>';
  }).join('') : emptyMsg('目前沒有借閱中的書');
  h += '<div class="sectitle">我的預約（' + m.reservations.length + ' / ' + m.maxRes + '）</div>';
  h += m.reservations.length ? m.reservations.map(function (r) {
    return '<div class="card"><div class="loanrow"><div class="grow"><div style="font-weight:700">' + esc(r.Title) + '</div><div class="meta">' + (r.Status === '可取書' ? '已為你保留到 <b>' + esc(r.HoldUntil) + '</b>，請到圖書區借閱' : '排隊第 ' + r.Pos + ' 位' + (r.OnLoan ? '（書目前借出中，歸還後會寄信通知）' : '')) + '</div></div>' +
      (r.Status === '可取書' ? '<span class="chip st-在館">可取書</span>' : '<span class="chip st-預約中">排隊中</span>') + '</div><div style="margin-top:10px"><button class="btn ghost sm" data-act="cancelRes" data-id="' + esc(r.ResID) + '">取消預約</button></div></div>';
  }).join('') : emptyMsg('沒有預約中的書');
  h += '<div class="sectitle">借閱與歸還紀錄</div>' + evBox();
  return h;
}

// ───────── 後台：借還櫃台（單筆／批次，可用掃碼機）─────────
// 條碼＝圖書編號。掃碼機等於「很快的鍵盤」：掃完會自動按 Enter。
st.slk = ''; st.slq = ''; st.stockLog = null; st.out = { codes: [] }; st.lend = { user: '', codes: [] }; st.ret = { user: '', picked: {} };
function userById(id) { return st.sd.users.filter(function (u) { return u.UserID === id; })[0]; }
function userFromInput(v) {
  v = (v || '').trim(); if (!v) return null;
  var id = (v.match(/#(U\d+)\s*$/) || [])[1]; if (id) return userById(id) || null;
  var hit = st.sd.users.filter(function (u) { return u.Name === v; }); return hit.length === 1 ? hit[0] : null;
}
function bookFromInput(v) {
  v = (v || '').trim(); if (!v) return null;
  var id = (v.match(/#([A-Za-z0-9_-]+)\s*$/) || [])[1] || v, low = id.toLowerCase();
  var hit = st.sd.books.filter(function (b) { return b.BookID.toLowerCase() === low; })[0];
  if (hit) return hit;
  var t = st.sd.books.filter(function (b) { return b.Title === v; }); return t.length === 1 ? t[0] : null;
}
function viewDesk() {
  var sd = st.sd, users = sd.users.filter(function (u) { return u.Active; });
  var holds = sd.reservations.filter(function (r) { return r.Status === '可取書'; });
  var borrowers = {}; sd.loans.forEach(function (l) { borrowers[l.UserID] = (borrowers[l.UserID] || 0) + 1; });
  var h = '<div class="card"><h3>借出（單筆或批次）</h3>' +
    '<label class="f"><span>① 借閱人（輸入姓名後從清單挑選）</span><input id="lendUser" list="dl-users" placeholder="例如：陳" autocomplete="off" value="' + esc(st.lend.user) + '"></label>' +
    '<label class="f"><span>② 書籍：用掃碼機掃條碼，或輸入書名／圖書編號後按 Enter（可連續加入多本）</span><input id="lendScan" list="dl-books" placeholder="🔎 掃描條碼…" autocomplete="off"></label>' +
    '<datalist id="dl-users">' + users.map(function (u) { return '<option value="' + esc(u.Name + (u.Class ? '（' + u.Class + '）' : '') + ' #' + u.UserID) + '">'; }).join('') + '</datalist>' +
    '<datalist id="dl-books">' + sd.books.filter(function (b) { return b.Status === '在館' || b.Status === '預約中'; }).map(function (b) { return '<option value="' + esc(b.Title + ' #' + b.BookID) + '" label="' + esc(b.Status) + '">'; }).join('') + '</datalist>' +
    '<div id="lendList"></div></div>';
  if (holds.length) h += '<div class="card"><h3>預約中的書，等著取（' + holds.length + '）</h3>' + holds.map(function (r) { return '<div class="loanrow" style="padding:8px 0;border-top:1px solid var(--line)"><div class="grow"><b>' + esc(r.Title) + '</b><div class="meta">' + esc(r.Borrower) + (r.Class ? '（' + esc(r.Class) + '）' : '') + ' · 保留到 ' + esc(r.HoldUntil) + '</div></div><button class="btn sm" data-act="lend" data-book="' + esc(r.BookID) + '" data-user="' + esc(r.UserID) + '">辦理借出</button></div>'; }).join('') + '</div>';
  h += '<div class="card"><h3>歸還（以借閱人名義，單筆或批次）</h3>' +
    '<label class="f"><span>① 借閱人（只列出目前有借書的人）</span><input id="retUser" list="dl-borrowers" placeholder="例如：陳" autocomplete="off" value="' + esc(st.ret.user) + '"></label>' +
    '<datalist id="dl-borrowers">' + sd.users.filter(function (u) { return borrowers[u.UserID]; }).map(function (u) { return '<option value="' + esc(u.Name + (u.Class ? '（' + u.Class + '）' : '') + ' #' + u.UserID) + '" label="借 ' + borrowers[u.UserID] + ' 本">'; }).join('') + '</datalist>' +
    '<div id="retArea"></div></div>';
  return h;
}
function renderLend() {
  var l = $('#lendList'); if (!l) return;
  var u = userFromInput(st.lend.user), c = st.lend.codes;
  var have = u ? st.sd.loans.filter(function (x) { return x.UserID === u.UserID; }).length : 0, max = S.settings.MaxLoans || 30;
  var h = '';
  if (u && u.Paused) h += '<div class="note warn">⏸ ' + esc(u.Name) + ' 目前「暫停借書」，只能歸還，不能借出。</div>';
  else if (u) h += '<div class="muted" style="margin-bottom:8px">' + esc(u.Name) + ' 目前借 ' + have + ' 本，這次加入 ' + c.length + ' 本（上限 ' + max + ' 本）</div>';
  h += c.length ? c.map(function (code) {
    var b = bookFromInput(code) || { Title: '（找不到）', Status: '' }, bad = b.Status && b.Status !== '在館' && b.Status !== '預約中';
    return '<div class="loanrow" style="padding:8px 0;border-top:1px solid var(--line)"><div class="grow"><b>' + esc(b.Title) + '</b> <span class="meta">' + esc(code) + '</span>' + (bad ? ' <span class="chip st-逾期">' + esc(b.Status) + '，無法借出</span>' : '') + '</div><button class="btn ghost sm" data-act="lendRm" data-id="' + esc(code) + '">移除</button></div>';
  }).join('') : '<div class="muted" style="padding:6px 0">還沒有加入書籍。掃一本就是單筆借出，掃多本就是批次借出。</div>';
  h += '<div class="row" style="margin-top:10px"><button class="btn" data-act="doLend"' + (c.length && u && !u.Paused ? '' : ' disabled') + '>確認借出' + (c.length ? '（' + c.length + ' 本，' + S.settings.LoanDays + ' 天）' : '') + '</button>' + (c.length ? '<button class="btn ghost" data-act="clearLend">清空</button>' : '') + '</div>';
  l.innerHTML = h;
}
function addLend(v) {
  var b = bookFromInput(v);
  if (!b) { toast('找不到這本書：' + v, 'err'); return false; }
  if (st.lend.codes.indexOf(b.BookID) >= 0) { toast('這本已經加入了', 'err'); return false; }
  st.lend.codes.push(b.BookID); renderLend(); return true;
}
function renderRet() {
  var a = $('#retArea'); if (!a) return;
  var u = userFromInput(st.ret.user);
  if (!u) { a.innerHTML = '<div class="muted">先選借閱人，會列出他借的書。</div>'; return; }
  var loans = st.sd.loans.filter(function (x) { return x.UserID === u.UserID; }).sort(function (x, y) { return x.DueDate < y.DueDate ? -1 : 1; });
  if (!loans.length) { a.innerHTML = emptyMsg(u.Name + ' 目前沒有借書'); return; }
  var n = loans.filter(function (x) { return st.ret.picked[x.BookID]; }).length;
  var h = '<label class="f"><span>② 掃描要還的書（或在下方勾選）</span><input id="retScan" placeholder="🔎 掃描條碼…" autocomplete="off"></label>' +
    '<div class="muted" style="margin-bottom:6px">' + esc(u.Name) + ' 借了 ' + loans.length + ' 本，已勾選 ' + n + ' 本 · <a href="#" data-act="retAll">全選</a> · <a href="#" data-act="retNone">全不選</a></div>';
  h += loans.map(function (x) {
    return '<label class="loanrow" style="padding:8px 0;border-top:1px solid var(--line);cursor:pointer"><input type="checkbox" data-ret="' + esc(x.BookID) + '" style="width:auto;min-height:0;margin-right:8px"' + (st.ret.picked[x.BookID] ? ' checked' : '') + '><div class="grow"><b>' + esc(x.Title) + '</b> <span class="meta">' + esc(x.BookID) + '</span><div class="meta">應還 ' + esc(x.DueDate) + (x.OverdueDays ? ' <b style="color:var(--bad)">逾期 ' + x.OverdueDays + ' 天</b>' : '') + '</div></div></label>';
  }).join('');
  h += '<div class="row" style="margin-top:10px"><button class="btn"' + (n ? '' : ' disabled') + ' data-act="doReturn">確認歸還' + (n ? '（' + n + ' 本）' : '') + '</button></div>';
  a.innerHTML = h;
}
function scanReturn(v) {
  var u = userFromInput(st.ret.user); if (!u) return toast('請先選借閱人', 'err');
  var b = bookFromInput(v); if (!b) return toast('找不到這本書：' + v, 'err');
  var mine = st.sd.loans.filter(function (x) { return x.UserID === u.UserID && x.BookID === b.BookID; })[0];
  if (!mine) {
    var other = st.sd.loans.filter(function (x) { return x.BookID === b.BookID; })[0];
    return toast(other ? '《' + b.Title + '》的借閱人是 ' + other.Borrower + '，不是 ' + u.Name : '《' + b.Title + '》目前不是借出狀態', 'err');
  }
  st.ret.picked[b.BookID] = true; renderRet(); var s = $('#retScan'); if (s) s.focus();
}
function showResults(title, r, extra) {
  var rows = r.results.map(function (x) {
    return '<tr><td>' + (x.ok ? '✅' : '❌') + '</td><td><b>' + esc(x.title || x.code) + '</b><div class="meta">' + esc(x.code) + '</div></td><td>' + esc(x.message) + (x.reserved ? ' 🔖' : '') + (x.hold ? '<div><button class="btn sm" data-act="forceLend" data-code="' + esc(x.code) + '">仍要借出</button></div>' : '') + '</td></tr>';
  }).join('');
  A.openModal('<h3>' + esc(title) + '：' + esc(r.message) + '</h3><div class="scroll"><table class="tbl"><tr><th></th><th>書籍</th><th>結果</th></tr>' + rows + '</table></div>' + (extra || '') + '<div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-act="mclose">完成</button></div>',
    { mclose: A.closeModal, forceLend: async function (el) { var u = userFromInput(st.lend.user); if (!u) return; await L('borrow', { bookId: el.dataset.code, userId: u.UserID, override: true }); el.closest('td').textContent = '已借出'; A.refresh(); } });
}

// ───────── 後台：借閱中 / 預約 / 續借 / 歷史 ─────────
function loanFilter() { return st.sd.loans.filter(function (x) { return (!st.lf || x.OverdueDays > 0) && (!st.lq || [x.Title, x.Borrower, x.Class].join(' ').toLowerCase().indexOf(st.lq.toLowerCase()) >= 0); }).sort(function (a, b) { return a.DueDate < b.DueDate ? -1 : a.DueDate > b.DueDate ? 1 : 0; }); }
function viewLoans() {
  var od = st.sd.loans.filter(function (x) { return x.OverdueDays > 0; }).length;
  return '<div class="toolbar" style="grid-template-columns:2fr 1fr"><input id="lq" type="search" placeholder="搜尋書名、借閱人、班級" value="' + esc(st.lq) + '"><select id="lf"><option value="">全部（' + st.sd.loans.length + '）</option><option value="od"' + (st.lf ? ' selected' : '') + '>只看逾期（' + od + '）</option></select></div><div id="loanlist">' + loanRows(loanFilter()) + '</div>';
}
function loanRows(rows) {
  if (!rows.length) return emptyMsg('沒有符合的借閱');
  return rows.map(function (x) {
    return '<div class="card"><div class="loanrow"><div class="grow"><div style="font-weight:700">' + esc(x.Title) + ' <span class="meta">' + esc(x.BookID) + '</span></div>' +
      '<div class="meta">' + esc(x.Borrower) + (x.Class ? '（' + esc(x.Class) + '）' : '') + (!x.Email ? ' · <span style="color:var(--warn)">未填信箱</span>' : '') + '</div>' +
      '<div class="meta">借出 ' + esc(x.BorrowDate) + (x.RenewCount ? '（續借 ' + x.RenewCount + ' 次）' : '') + ' · 應還 <b>' + esc(x.DueDate) + '</b> · 逾期信：' + (x.ReminderCount ? '已寄 ' + x.ReminderCount + ' 封' : '尚未寄') + '</div></div>' +
      '<div class="row">' + (x.OverdueDays ? '<span class="chip st-逾期">逾期 ' + x.OverdueDays + ' 天</span>' : '') + '<button class="btn sm" data-act="return" data-id="' + esc(x.LoanID) + '">歸還</button></div></div></div>';
  }).join('');
}
function viewResv() {
  var rs = st.sd.reservations; if (!rs.length) return emptyMsg('目前沒有預約');
  return rs.map(function (r) {
    return '<div class="card"><div class="loanrow"><div class="grow"><div style="font-weight:700">' + esc(r.Title) + '</div><div class="meta">' + esc(r.Borrower) + (r.Class ? '（' + esc(r.Class) + '）' : '') + ' · 第 ' + r.Pos + ' 順位 · 預約於 ' + esc(r.CreatedAt) + '</div>' +
      (r.Status === '可取書' ? '<div class="meta">保留到 ' + esc(r.HoldUntil) + '</div>' : '') + '</div><div class="row">' + (r.Status === '可取書' ? '<span class="chip st-在館">可取書</span>' : '<span class="chip st-預約中">排隊中</span>') +
      '<button class="btn ghost sm" data-act="cancelRes" data-id="' + esc(r.ResID) + '">取消</button></div></div></div>';
  }).join('');
}
function viewRenew() {
  var rs = st.sd.renewals; if (!rs.length) return emptyMsg('沒有待審核的續借申請');
  return rs.map(function (r) {
    return '<div class="card"><div class="loanrow"><div class="grow"><b>' + esc(r.Title) + '</b><div class="meta">' + esc(r.Borrower) + ' · 目前應還 ' + esc(r.DueDate) + ' · 申請於 ' + esc(r.RequestedAt) + '</div>' + (r.Blocked ? '<div class="note warn" style="margin-top:8px">' + esc(r.Blocked) + '，無法核准</div>' : '') + '</div>' +
      '<div class="row">' + (st.sd.canAdjustRenew && !r.Blocked ? '<select id="ru' + esc(r.ReqID) + '" title="續借天數（從核准當天起算）">' + [1, 2, 3].map(function (k) { return '<option value="' + k + '">' + (k * st.sd.renewUnitDays) + ' 天' + (k === 1 ? '（預設）' : '') + '</option>'; }).join('') + '</select>' : '') + '<button class="btn sm" data-act="approve" data-id="' + esc(r.ReqID) + '"' + (r.Blocked ? ' disabled' : '') + '>核准</button><button class="btn ghost sm" data-act="reject" data-id="' + esc(r.ReqID) + '">駁回</button></div></div></div>';
  }).join('');
}
function viewHist() {
  if (!st.hist) return emptyMsg('載入中…'); if (!st.hist.length) return emptyMsg('還沒有歸還紀錄');
  return '<div class="muted" style="margin-bottom:8px">最近 300 筆已歸還紀錄</div><div class="card scroll"><table class="tbl"><tr><th>書名</th><th>借閱人</th><th>借出</th><th>應還</th><th>歸還</th></tr>' + st.hist.map(function (x) { return '<tr><td>' + esc(x.Title) + (x.Note ? '<div class="meta">' + esc(x.Note) + '</div>' : '') + '</td><td>' + esc(x.Borrower) + '</td><td>' + esc(x.BorrowDate) + '</td><td>' + esc(x.DueDate) + '</td><td>' + esc(x.ReturnDate) + (x.ReturnDate > x.DueDate ? ' <span class="chip st-逾期">逾期</span>' : '') + '</td></tr>'; }).join('') + '</table></div>';
}

// ───────── 後台：書籍管理 ─────────
function viewBookMgr() {
  return '<div class="row" style="margin-bottom:10px"><input class="grow" id="bq" type="search" placeholder="搜尋書名、作者、出版社、書號、ISBN" value="' + esc(st.bq) + '"><select id="bf" style="width:auto"><option value="">全部狀態</option>' + ['在館', '借出中', '逾期', '預約中', '暫停流通'].map(function (c) { return '<option' + (st.bf === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select><button class="btn" data-act="newBook">＋ 新增書籍</button></div><div class="muted" id="bmcount" style="margin:0 2px 8px"></div><div id="bmlist"></div>';
}
function renderBookMgrList() {
  var l = $('#bmlist'); if (!l) return; var q = st.bq.trim().toLowerCase();
  var rows = st.sd.books.filter(function (b) { return (!q || [b.Title, b.Author, b.Publisher, b.ISBN, b.BookID].join(' ').toLowerCase().indexOf(q) >= 0) && (!st.bf || b.Status === st.bf); });
  var shown = pageSlice('bm', rows), g = st.pg.bm; $('#bmcount').textContent = '共 ' + rows.length + ' 本（全部 ' + st.sd.books.length + ' 本）' + (rows.length ? '，目前顯示第 ' + ((g.p - 1) * g.n + 1) + '～' + ((g.p - 1) * g.n + shown.length) + ' 本' : '');
  l.innerHTML = shown.length ? '<div class="card scroll"><table class="tbl"><tr><th>書名</th><th>分類/位置</th><th>狀態</th><th></th></tr>' + shown.map(function (b) {
    return '<tr><td><b>' + esc(b.Title) + '</b><div class="meta">' + esc(b.BookID) + ' · ' + esc(b.Author) + '</div></td><td>' + esc(b.Category) + '<div class="meta">' + esc(b.Location) + '</div></td><td>' + chip(b.Status) + (b.Condition && b.Condition !== '正常' ? '<div class="meta">' + esc(b.Condition) + '</div>' : '') + '</td><td><button class="btn ghost sm" data-act="editBook" data-id="' + esc(b.BookID) + '">編輯</button></td></tr>';
  }).join('') + '</table></div>' + (rows.length > g.n ? pagerHtml('bm', rows.length) : '') : emptyMsg('找不到書');
}
function bookForm(b) {
  b = b || { Condition: '正常' };
  A.openModal('<h3>編輯書籍 ' + esc(b.BookID) + '</h3><form data-submit="saveBook"><input type="hidden" name="BookID" value="' + esc(b.BookID || '') + '">' +
    field('書名', 'Title', b.Title || '', { req: true, max: 200 }) + '<div class="grid2">' + field('作者', 'Author', b.Author || '') + field('出版社', 'Publisher', b.Publisher || '') + field('ISBN', 'ISBN', b.ISBN || '') + field('分類', 'Category', b.Category || '') + field('存放位置', 'Location', b.Location || '') +
    field('書籍狀態', 'Condition', b.Condition || '正常', { type: 'select', options: ['正常', '維修中', '遺失', '報廢', '下架'] }) + '</div>' + field('備註（只有後台看得到）', 'Note', b.Note || '', { type: 'textarea' }) +
    (b.LoanID ? '<div class="note warn" style="margin-bottom:12px">這本書借出中。若要改成「維修中／報廢／下架」請先辦理歸還；改成「遺失」會自動結案這筆借閱。</div>' : '') +
    '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>', { mclose: A.closeModal });
}

// ───────── 後台：出庫與入出庫紀錄 ─────────
function userOpts(sel, staffOnly) { return st.sd.users.filter(function (u) { return (u.Active || u.Status === '暫停借書') && (!staffOnly || u.Role <= 1); }).map(function (u) { return '<option value="' + esc(u.UserID) + '"' + (u.UserID === sel ? ' selected' : '') + '>' + esc(u.Name) + (u.Role <= 1 ? '（後台）' : '') + '</option>'; }).join(''); }
function viewStock() {
  var lg = st.stockLog || { rows: [], total: 0 }, me = S.user.UserID;
  var h = '<div class="card"><h3>出庫（單筆或批次）</h3><p class="muted" style="margin-top:0">書籍離開館藏時辦理：報廢、遺失、贈送／捐出或其他下架。借出中的書要先歸還（遺失除外）；出庫後老師看不到，預約會取消，編號不會再使用。同一批書若原因不同，請分批辦理。出庫完成後，系統會寄信通知同意人。</p>' +
    '<div class="grid2"><label class="f"><span>出庫方式<em>*</em></span><select id="outReason">' + OUT_REASONS.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select></label>' +
    '<label class="f"><span>經手人<em>*</em></span><select id="outHandler">' + userOpts(me) + '</select></label></div>' +
    '<label class="f"><span>詳細原因<em>*</em>（最多 300 字）</span><textarea id="outDetail" maxlength="300" placeholder="例如：封面與內頁嚴重破損，無法修復"></textarea></label>' +
    '<label class="f"><span>同意人<em>*</em>（必須是後台管理員以上）</span><select id="outApprover"><option value="">請選擇同意人</option>' + userOpts('', true) + '</select></label><div id="outWarn" class="note warn" style="display:none;margin-bottom:12px">請與後台管理員確認後再出庫</div>' +
    '<label class="f"><span>書籍：用掃碼機掃條碼，或輸入書名／圖書編號後按 Enter（可連續加入多本）</span><input id="outScan" list="dl-books-all" placeholder="🔎 掃描條碼…" autocomplete="off"></label>' +
    '<datalist id="dl-books-all">' + st.sd.books.map(function (b) { return '<option value="' + esc(b.Title + ' #' + b.BookID) + '" label="' + esc(b.Status) + '">'; }).join('') + '</datalist><div id="outList"></div></div>';
  h += '<div class="card"><h3>入出庫紀錄（' + lg.total + ' 筆' + (lg.total > lg.rows.length ? '，顯示最近 ' + lg.rows.length : '') + '）</h3><div class="toolbar"><select id="slk"><option value="">入庫＋出庫</option><option' + (st.slk === '入庫' ? ' selected' : '') + '>入庫</option><option' + (st.slk === '出庫' ? ' selected' : '') + '>出庫</option></select><input id="slq" type="search" placeholder="搜尋書名、編號、原因、經手人、同意人（按 Enter）" value="' + esc(st.slq) + '"></div>';
  h += lg.rows.length ? '<div class="scroll"><table class="tbl"><tr><th>時間</th><th></th><th>書籍</th><th>方式</th><th>詳細原因</th><th>經手／同意</th><th>操作帳號</th></tr>' + lg.rows.map(function (r) { return '<tr><td>' + esc(r.Time.slice(0, 16)) + '</td><td>' + (r.Kind === '入庫' ? '📥' : '📤') + esc(r.Kind) + '</td><td><b>' + esc(r.Title) + '</b><div class="meta">' + esc(r.BookID) + '</div></td><td>' + esc(r.Reason) + '</td><td>' + esc(r.Detail || r.Note || '') + '</td><td>' + (r.Handler ? esc(r.Handler) : '') + (r.Approver ? '<div class="meta">同意：' + esc(r.Approver) + '</div>' : '') + '</td><td>' + esc(r.Operator) + '</td></tr>'; }).join('') + '</table></div>' : emptyMsg('還沒有紀錄');
  return h + '</div>';
}
function outCheck() {
  var ap = $('#outApprover'), w = $('#outWarn'), btn = $('#outBtn'); if (!ap) return;
  var u = userById(ap.value), bad = !!ap.value && (!u || u.Role > 1);
  if (w) w.style.display = bad ? '' : 'none';
  st.out.ok = !!u && !bad && !!($('#outDetail') && $('#outDetail').value.trim()) && st.out.codes.length > 0 && !!($('#outHandler') && $('#outHandler').value);
  if (btn) btn.disabled = !st.out.ok;
}
function renderOut() {
  var l = $('#outList'); if (!l) return; var c = st.out.codes;
  l.innerHTML = (c.length ? c.map(function (code) {
    var b = bookFromInput(code) || { Title: '（找不到）' };
    return '<div class="loanrow" style="padding:8px 0;border-top:1px solid var(--line)"><div class="grow"><b>' + esc(b.Title) + '</b> <span class="meta">' + esc(code) + '</span>' + (b.Status === '借出中' || b.Status === '逾期' ? ' <span class="chip st-逾期">借出中</span>' : '') + '</div><button class="btn ghost sm" data-act="outRm" data-id="' + esc(code) + '">移除</button></div>';
  }).join('') : '<div class="muted" style="padding:6px 0">還沒有加入書籍。</div>') + '<div class="row" style="margin-top:10px"><button class="btn danger" id="outBtn" data-act="doOut" disabled>確認出庫' + (c.length ? '（' + c.length + ' 本）' : '') + '</button></div>';
  outCheck();
}
function addOut(v) {
  var b = bookFromInput(v); if (!b) { toast('找不到這本書：' + v, 'err'); return false; }
  if (st.out.codes.indexOf(b.BookID) >= 0) { toast('這本已經加入了', 'err'); return false; }
  st.out.codes.push(b.BookID); renderOut(); return true;
}

// ───────── 管理者：匯入書籍 ─────────
function curYear() { return String(new Date().getFullYear() - 1911); }
function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function kindOpts(sel) { return (st.sd.kinds || []).map(function (k) { return '<option' + (k === sel ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join(''); }
function viewImport() {
  var m = st.inMode || 'single';
  var h = '<div class="card" style="padding:10px"><div class="row" style="gap:8px"><button class="btn' + (m === 'single' ? '' : ' ghost') + '" data-act="inMode" data-m="single">單筆入庫</button><button class="btn' + (m === 'batch' ? '' : ' ghost') + '" data-act="inMode" data-m="batch">批次入庫</button></div></div>';
  if (m === 'single') {
    var locs = {}; st.sd.books.forEach(function (b) { if (b.Location) locs[b.Location] = 1; });
    h += '<div class="card"><h3>單筆入庫</h3><p class="muted" style="margin-top:0">圖書編號 = 學校代碼＋民國年＋入庫方式＋流水號。系統會先補同方式的空白編號，沒有空號才接新編號。</p>' +
      '<form data-submit="stockIn" id="inForm"><div class="grid2">' +
      '<label class="f"><span>入庫日期</span><input type="date" name="StockDate" value="' + today() + '"></label>' +
      '<label class="f"><span>年份（民國）</span><input id="yearIn" name="Year" inputmode="numeric" maxlength="3" value="' + (st.inYear || curYear()) + '"></label>' +
      '<label class="f"><span>入庫方式<em>*</em></span><select id="kindIn" name="Kind">' + kindOpts(st.inKind) + '</select></label>' +
      '<label class="f"><span>今年入庫順序（自動建議，可修改）</span><input id="seqIn" name="Seq" inputmode="numeric" maxlength="5"></label></div>' +
      '<div id="idPrev" class="note" style="margin-bottom:12px">計算編號中…</div>' +
      '<div class="grid2">' + field('ISBN（選填）', 'ISBN', '') + field('出版社（選填）', 'Publisher', '') + '</div>' +
      field('書名', 'Title', '', { req: true, max: 200 }) + field('作者', 'Author', '', { req: true, max: 100 }) +
      '<label class="f"><span>存放位置<em>*</em></span><input name="Location" required list="dl-locs" maxlength="50" placeholder="例如：3f812"><datalist id="dl-locs">' + Object.keys(locs).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist></label>' +
      '<div class="row" style="justify-content:flex-end"><button class="btn" id="inBtn">確認輸入</button></div></form></div>';
  } else {
    h += '<div class="card"><h3>批次入庫</h3><p class="muted" style="margin-top:0">把 Excel 或 Access 匯出的 CSV／文字檔選進來，或直接貼上。第一列要是欄位名稱：圖書編號（選填，有的話沿用）、書名、作者、出版社、ISBN、位置、入庫日期、備註（順序不拘，至少要有「書名」）。ISBN 或圖書編號重複的會自動略過；圖書編號若是之前保留的空白編號，會直接填上這本書。沒有圖書編號的書，會依下方年份與入庫方式補空號，沒有空號再接新編號。</p>' +
      '<div class="grid2"><label class="f"><span>年份（民國）</span><input id="impYear" inputmode="numeric" maxlength="3" value="' + curYear() + '"></label>' +
      '<label class="f"><span>入庫方式</span><select id="impKind">' + kindOpts() + '</select></label>' +
      '<label class="f"><span>預設入庫日期（檔案沒有日期欄時使用）</span><input type="date" id="impDate" value="' + today() + '"></label></div>' +
      '<input type="file" id="impfile" accept=".xlsx,.csv,.txt,.tsv" style="margin-bottom:10px"><textarea id="imptext" placeholder="或把內容貼在這裡"></textarea><div id="impprev" class="muted" style="margin:8px 0"></div><button class="btn" data-act="doImport" id="impbtn" disabled>確認匯入</button></div>';
  }
  return h;
}
var pvCache = {}, pvTok = 0;
function pvGet(k, y, sq) {
  var key = k + '|' + y;
  if (!sq && pvCache[key]) return Promise.resolve(pvCache[key]);
  return Q('stockPreview', { kind: k, year: y, seq: sq }).then(function (r) { if (!sq) pvCache[key] = r; return r; });
}
function pvPrefetch(y, except) {
  (st.sd && st.sd.kinds || []).forEach(function (k) { if (k !== except && !pvCache[k + '|' + y]) pvGet(k, y, '').catch(function () {}); });
}
async function previewIn(useSeq) {
  var box = $('#idPrev'); if (!box || !$('#kindIn')) return;
  var y = $('#yearIn').value.trim(), k = $('#kindIn').value, sq = useSeq ? $('#seqIn').value.trim() : '';
  st.inYear = y; st.inKind = k;
  var tok = ++pvTok;
  if (!(!sq && pvCache[k + '|' + y])) { box.className = 'note'; box.textContent = '計算編號中…'; }
  try {
    var r = await pvGet(k, y, sq);
    if (tok !== pvTok) return;
    if (!useSeq || !sq) $('#seqIn').value = r.suggestSeq || '';
    if (!r.suggestSeq && !sq) { box.className = 'note'; box.textContent = '館內舊書使用舊編號格式，這本書的編號會在儲存後自動產生。'; var b0 = $('#inBtn'); if (b0) b0.disabled = false; pvPrefetch(y, k); return; }
    var msg = { fill: '（補在前面的空號）', 'new': '（新編號）', taken: '（這個順序今年已被使用' + (r.by ? '：' + r.by : '') + '，請換一個）' }[r.mode];
    box.className = 'note' + (r.mode === 'taken' ? ' warn' : ''); box.innerHTML = '這本書的圖書編號會是 <b style="font-size:1.2em">' + esc(r.id) + '</b> ' + esc(msg);
    var b = $('#inBtn'); if (b) b.disabled = r.mode === 'taken';
    pvPrefetch(y, k);
  } catch (e) { if (tok === pvTok) box.textContent = ''; }
}
var HMAP = { '圖書編號': 'BookID', '書號': 'BookID', '書籍編號': 'BookID', 'bookid': 'BookID', '入庫日期': 'StockDate', '入庫時間': 'StockDate', '書名': 'Title', '書籍名稱': 'Title', 'title': 'Title', '作者': 'Author', 'author': 'Author', '出版社': 'Publisher', 'publisher': 'Publisher', 'isbn': 'ISBN', '分類': 'Category', '類別': 'Category', 'category': 'Category', '位置': 'Location', '存放位置': 'Location', 'location': 'Location', '備註': 'Note', 'note': 'Note' };
var impRows = [];
function prepImport(text) {
  impRows = []; var prev = $('#impprev'), btn = $('#impbtn'); if (!prev) return;
  var rows = A.parseCSV(text);
  if (rows.length < 2) { prev.textContent = '沒有讀到資料（需要標題列加至少一筆資料）'; btn.disabled = true; return; }
  var map = rows[0].map(function (h) { return HMAP[h.trim().toLowerCase()] || null; });
  if (map.indexOf('Title') < 0) { prev.textContent = '找不到「書名」欄位，請確認第一列是欄位名稱'; btn.disabled = true; return; }
  impRows = rows.slice(1).map(function (r) { var o = {}; map.forEach(function (k, i) { if (k) o[k] = (r[i] || '').trim(); }); return o; }).filter(function (o) { return o.Title || o.BookID; });
  var nT = impRows.filter(function (o) { return o.Title; }).length, nR = impRows.length - nT;
  prev.textContent = '讀到 ' + nT + ' 本書' + (nR ? '，另有 ' + nR + ' 個沒有書名的編號（會保留編號、不顯示）' : '') + '。例如：' + impRows.filter(function (o) { return o.Title; }).slice(0, 3).map(function (o) { return '《' + o.Title + '》'; }).join('、') + '。請確認文字沒有亂碼後再按匯入。';
  btn.disabled = !impRows.length;
}

// ───────── 借出流程 ─────────
async function doBorrow(bookId, userId, override) {
  try { await L('borrow', { bookId: bookId, userId: userId, override: !!override }); A.refresh(); }
  catch (e) { if (e.code === 'HOLD') { if (await ask(e.message, '仍要借出')) return doBorrow(bookId, userId, true); } }
}

// ───────── 註冊模組 ─────────
A.registerModule({
  id: 'library',
  tabs: function (user) {
    var t = [{ id: 'books', label: '📖 找書' }, { id: 'mine', label: '🧸 我的借閱／歷史' }];
    if (user.Role <= 1) t = t.concat([{ id: 'desk', label: '🔄 借還櫃台', adm: '主' }, { id: 'loans', label: '📚 借出書籍', adm: '主' }, { id: 'resv', label: '🔖 預約列表', adm: '主' }, { id: 'renew', label: '✏️ 續借審核', adm: '主' }, { id: 'bookmgr', label: '🗂️ 書籍管理', adm: '主' }, { id: 'hist', label: '🕘 借閱歷史紀錄', adm: '主' }]);
    if (user.Role <= 1) t = t.concat([{ id: 'import', label: '📥 入庫', adm: '主' }, { id: 'stock', label: '📦 出庫與紀錄', adm: '主' }]);
    return t;
  },
  load: async function (tab) { // 需要的資料同時向後台要，不要一個等一個（每次請求都要等後台啟動，排隊會變很慢）
    var jobs = [], r = {};
    if (A.isStaff() && (STAFF_TABS.indexOf(tab) >= 0 || !st.sd)) { pvCache = {}; jobs.push(Q('staffData').then(function (d) { r.sd = d; })); }
    if (tab === 'books') { if (A.isStaff()) { if (!jobs.length) jobs.push(Q('staffData').then(function (d) { r.sd = d; r.books = d.books; })); else jobs[0] = Q('staffData').then(function (d) { r.sd = d; r.books = d.books; }); } else jobs.push(Q('books').then(function (d) { r.books = d.books; })); } // 管理員的 staffData 已經含全部書籍，一次就夠，不必再要一份
    else if (tab === 'mine') { jobs.push(Q('mine').then(function (d) { r.mine = d; })); jobs.push(Q('events').then(function (d) { r.ev = d.events; })); }
    else if (tab === 'hist') jobs.push(Q('history').then(function (d) { r.hist = d.rows; }));
    else if (tab === 'stock') jobs.push(Q('stockLog', { kind: st.slk, q: st.slq }).then(function (d) { r.stockLog = d; }));
    await Promise.all(jobs);
    Object.keys(r).forEach(function (k) { st[k] = r[k]; });
  },
  render: function (tab) {
    return { books: viewBooks, mine: viewMine, desk: viewDesk, loans: viewLoans, resv: viewResv, renew: viewRenew, bookmgr: viewBookMgr, hist: viewHist, import: viewImport, stock: viewStock }[tab]();
  },
  mount: function (tab) { if (tab === 'books') renderBookList(); if (tab === 'mine') renderMineHist(); if (tab === 'desk') { renderLend(); renderRet(); var sc = $('#lendScan'); if (sc && userFromInput(st.lend.user)) sc.focus(); } if (tab === 'bookmgr') renderBookMgrList(); if (tab === 'stock') renderOut(); if (tab === 'import' && (st.inMode || 'single') === 'single') previewIn(false); },
  badge: function (tab) { return tab === 'renew' && st.sd ? st.sd.renewals.length : 0; },
  actions: {
    moreBooks: function () { st.f.limit += 60; renderBookList(); },
    pg: function (el) { var k = el.dataset.k; st.pg[k].p = Number(el.dataset.p) || 1; ({ bk: renderBookList, bm: renderBookMgrList, mh: renderMineHist })[k](); var t = $({ bk: '#booklist', bm: '#bmlist', mh: '#mhlist' }[k]); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'start' }); },
    reserve: async function (el) { await L('reserve', { bookId: el.dataset.id }); st.books = (await Q('books')).books; renderBookList(); },
    cancelRes: async function (el) { if (!await ask('確定要取消這筆預約嗎？', '取消預約')) return; await L('cancelReservation', { resId: el.dataset.id }); A.refresh(); },
    renew: async function (el) { await L('requestRenewal', { loanId: el.dataset.id }); st.mine = await Q('mine'); A.renderView(); },
    'return': async function (el) { await L('returnBook', { loanId: el.dataset.id }); A.refresh(); },
    lend: function (el) { return doBorrow(el.dataset.book, el.dataset.user); },
    outRm: function (el) { st.out.codes = st.out.codes.filter(function (c) { return c !== el.dataset.id; }); renderOut(); },
    doOut: async function () {
      outCheck(); var reason = $('#outReason').value, n = st.out.codes.length, ap = userById($('#outApprover').value);
      if (!st.out.ok) return toast('請填妥詳細原因、經手人、同意人（同意人須為後台管理員以上），並加入書籍', 'err');
      if (!await ask('確定要將這 ' + n + ' 本書出庫（' + reason + '）嗎？出庫後老師看不到，預約會取消，並會寄信通知同意人 ' + ap.Name + '。', '確認出庫')) return;
      var r = await Q('stockOut', { reason: reason, detail: $('#outDetail').value.trim(), handlerId: $('#outHandler').value, approverId: ap.UserID, bookIds: st.out.codes.slice() });
      st.out.codes = r.results.filter(function (x) { return !x.ok; }).map(function (x) { return x.code; }).filter(function (c) { return bookFromInput(c); });
      showResults('出庫', r); st.sd = await Q('staffData'); st.stockLog = await Q('stockLog', { kind: st.slk, q: st.slq }); A.renderView();
    },
    lendRm: function (el) { st.lend.codes = st.lend.codes.filter(function (c) { return c !== el.dataset.id; }); renderLend(); },
    clearLend: function () { st.lend.codes = []; renderLend(); var s = $('#lendScan'); if (s) s.focus(); },
    doLend: async function () {
      var u = userFromInput(st.lend.user); if (!u) return toast('請從清單中挑選借閱人', 'err');
      var r = await Q('borrowBatch', { userId: u.UserID, bookIds: st.lend.codes.slice() });
      st.lend.codes = r.results.filter(function (x) { return !x.ok; }).map(function (x) { return x.code; }).filter(function (c) { return bookFromInput(c); });
      showResults('借出', r); st.sd = await Q('staffData'); A.renderView();
    },
    retAll: function () { var u = userFromInput(st.ret.user); st.sd.loans.forEach(function (x) { if (u && x.UserID === u.UserID) st.ret.picked[x.BookID] = true; }); renderRet(); },
    retNone: function () { st.ret.picked = {}; renderRet(); },
    doReturn: async function () {
      var u = userFromInput(st.ret.user); if (!u) return;
      var ids = Object.keys(st.ret.picked).filter(function (k) { return st.ret.picked[k]; });
      var r = await Q('returnBatch', { userId: u.UserID, bookIds: ids });
      st.ret.picked = {}; showResults('歸還', r); st.sd = await Q('staffData'); A.renderView();
    },
    approve: async function (el) { var us = $('#ru' + el.dataset.id); await L('decideRenewal', { reqId: el.dataset.id, approve: true, units: us ? Number(us.value) : 1 }); A.refresh(); },
    reject: async function (el) { await L('decideRenewal', { reqId: el.dataset.id, approve: false }); A.refresh(); },
    inMode: function (el) { st.inMode = el.dataset.m; A.renderView(); },
    newBook: function () { st.inMode = 'single'; A.go('mod:library', 'import'); },
    editBook: function (el) { bookForm(st.sd.books.filter(function (b) { return b.BookID === el.dataset.id; })[0]); },
    doImport: async function () {
      pvCache = {};
      var btn = $('#impbtn'); btn.disabled = true; var added = 0, skipped = 0, reserved = 0;
      try {
        for (var i = 0; i < impRows.length; i += 400) { var r = await L('importBooks', { kind: $('#impKind').value, year: $('#impYear').value.trim(), stockDate: $('#impDate').value, rows: impRows.slice(i, i + 400) }); added += r.added; reserved += (r.reserved || 0); skipped += r.skipped; }
        toast('全部完成：匯入 ' + added + ' 本' + (reserved ? '，保留 ' + reserved + ' 個空白編號' : '') + (skipped ? '，略過 ' + skipped + ' 筆' : '')); $('#imptext').value = ''; $('#impprev').textContent = ''; impRows = [];
      } catch (e) { btn.disabled = false; }
    }
  },
  submits: {
    stockIn: async function (f) {
      pvCache = {}; var r = await L('saveBook', formData(f)); st.inYear = f.querySelector('[name=Year]').value; st.inKind = f.querySelector('[name=Kind]').value; st.sd = await Q('staffData');
      toast('已入庫：' + r.BookID + (r.filled ? '（補空號）' : '')); A.renderView();
    },
    saveBook: async function (f) { await L('saveBook', formData(f)); A.closeModal(); A.refresh(); }
  },
  onInput: function (e) {
    var id = e.target.id;
    if (id === 'q') { st.f.q = e.target.value; st.f.limit = 60; st.pg.bk.p = 1; renderBookList(); }
    else if (id === 'outScan' && /#[A-Za-z0-9_-]+\s*$/.test(e.target.value)) { if (addOut(e.target.value)) e.target.value = ''; }
    else if (id === 'lendScan' && /#[A-Za-z0-9_-]+\s*$/.test(e.target.value)) { if (addLend(e.target.value)) e.target.value = ''; }
    else if (id === 'lq') { st.lq = e.target.value; $('#loanlist').innerHTML = loanRows(loanFilter()); }
    else if (id === 'bq') { st.bq = e.target.value; st.pg.bm.p = 1; renderBookMgrList(); }
    else if (id === 'mhq') { st.mq = e.target.value; st.pg.mh.p = 1; renderMineHist(); }
    else if (id === 'outDetail') outCheck();
    else if (id === 'imptext') prepImport(e.target.value);
  },
  onKey: function (e) {
    if (e.key !== 'Enter') return; var id = e.target.id, v = (e.target.value || '').trim();
    if (id === 'lendScan') { e.preventDefault(); if (v && addLend(v)) e.target.value = ''; }
    else if (id === 'retScan') { e.preventDefault(); if (v) { scanReturn(v); var s = $('#retScan'); if (s) { s.value = ''; s.focus(); } } }
    else if (id === 'outScan') { e.preventDefault(); if (v && addOut(v)) e.target.value = ''; }
    else if (id === 'slq') { e.preventDefault(); e.target.blur(); }
    else if (id === 'lendUser' || id === 'retUser') { e.preventDefault(); e.target.blur(); }
  },
  onChange: function (e) {
    var id = e.target.id;
    if (id === 'lendUser') { st.lend.user = e.target.value; renderLend(); if (userFromInput(e.target.value)) { var s = $('#lendScan'); if (s) s.focus(); } }
    else if (id === 'retUser') { st.ret.user = e.target.value; st.ret.picked = {}; renderRet(); var rs = $('#retScan'); if (rs && userFromInput(e.target.value)) rs.focus(); }
    else if (id === 'kindIn' || id === 'yearIn') previewIn(false);
    else if (id === 'seqIn') previewIn(true);
    else if (id === 'outApprover' || id === 'outHandler') outCheck();
    else if (id === 'slk' || id === 'slq') { st.slk = $('#slk').value; st.slq = $('#slq').value; Q('stockLog', { kind: st.slk, q: st.slq }).then(function (r) { st.stockLog = r; A.renderView(); }); }
    else if (e.target.dataset && e.target.dataset.ret) { st.ret.picked[e.target.dataset.ret] = e.target.checked; renderRet(); }
    else
    if (id === 'fcat') { st.f.cat = e.target.value; st.f.limit = 60; st.pg.bk.p = 1; renderBookList(); }
    else if (id === 'fst') { st.f.st = e.target.value; st.f.limit = 60; st.pg.bk.p = 1; renderBookList(); }
    else if (id === 'evw') { st.ew = e.target.value; st.pg.mh.p = 1; renderMineHist(); }
    else if (id === 'evt') { st.et = e.target.value; st.pg.mh.p = 1; renderMineHist(); }
    else if (id === 'bf') { st.bf = e.target.value; st.pg.bm.p = 1; renderBookMgrList(); }
    else if (e.target.classList && e.target.classList.contains('pgsize')) { var kk = e.target.dataset.k; st.pg[kk].n = Number(e.target.value) || 30; st.pg[kk].p = 1; ({ bk: renderBookList, bm: renderBookMgrList, mh: renderMineHist })[kk](); }
    else if (id === 'lf') { st.lf = e.target.value; A.renderView(); }
    else if (id === 'impfile' && e.target.files[0]) { var fr = new FileReader(); fr.onload = function () { var go = function (t) { $('#imptext').value = t; prepImport(t); }; if (window.NGPXlsx && NGPXlsx.isXlsx(fr.result)) NGPXlsx.toText(fr.result).then(go, function (er) { A.toast(er.message || '讀不了這個 Excel 檔', 'err'); }); else go(A.decodeBuf(fr.result)); }; fr.readAsArrayBuffer(e.target.files[0]); }
  }
});
})();
