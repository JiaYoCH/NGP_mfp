/**
 * 📣 公告平台 (modules/notice.js)，對應後端 Notice.gs。
 * 老師以上都能發公告；自己的公告可改可刪；想置頂要申請，由後台管理員核准（置頂有數量上限）。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask;
var st = { d: null, limit: 100 };
var AT = A.attach, fileBox = AT.box, readFiles = AT.read, busy = AT.busy, saveBlob = AT.save, sizeTxt = AT.size;
function C(a, p) { return A.call('notice.' + a, p || {}); }
A.attach.loader('notice', function (id, fid) { return A.api('notice.file', { id: id, fileId: fid }); });
function fmt(s) { return s ? String(s).slice(0, 16).replace(/-/g, '/') : ''; }
function z2(n) { return (n < 10 ? '0' : '') + n; }
function nowInput() { var d = new Date(); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()) + 'T' + z2(d.getHours()) + ':' + z2(d.getMinutes()); }
function toInput(s) { return s ? String(s).slice(0, 16).replace(' ', 'T') : ''; }
function timeFields(start, end) {
  return '<div class="row" style="gap:8px"><div style="flex:1">' + field('上架時間（預設為現在，可改成之後）', 'StartAt', start, { type: 'datetime-local', req: true }) + '</div><div style="flex:1">' + field('下架時間', 'EndAt', end, { type: 'datetime-local', req: true, hint: '到了下架時間，公告就不再顯示給大家（只有公告人與後台管理員看得到）' }) + '</div></div>';
}
function chip(t, c) { return '<span class="chip ' + (c || '') + '">' + esc(t) + '</span>'; }
function card(n) {
  var staff = A.isStaff(), pinned = n.PinState === '已置頂', req = n.PinState === '申請置頂中';
  var h = '<div class="card' + (pinned ? '" style="border-color:#f0c36d;background:#fffaf0' : '') + '"' + (n.unread ? ' data-unread="1" data-nid="' + esc(n.NoticeID) + '"' : '') + '><div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap"><div style="font-weight:800;font-size:calc(18px*var(--fs,1));flex:1;min-width:200px">' + (pinned ? '📌 ' : '') + esc(n.Title) + '</div>' + (n.unread ? '<span class="chip st-預約中 nnew">🆕 未讀</span>' : '') + (n.state === 'upcoming' ? chip('⏳ 尚未上架', 'st-預約') : n.state === 'ended' ? chip('📁 已下架', 'st-逾期') : '') +
    (req && (n.mine || staff) ? chip('🕓 申請置頂中', 'st-預約') : '') + (n.PinState === '置頂被駁回' && n.mine ? chip('置頂被駁回', 'st-逾期') : '') + '</div>' +
    '<div class="meta">公告人：<b>' + esc(n.Author) + '</b> · ' + esc(fmt(n.CreatedAt)) + (n.EditedAt ? ' · 已修改 ' + esc(fmt(n.EditedAt)) : '') + '</div>' +
    (n.StartAt || n.EndAt ? '<div class="meta">🕒 上架 ' + esc(fmt(n.StartAt)) + ' → 下架 ' + esc(fmt(n.EndAt)) + '</div>' : '') +
    '<p style="white-space:pre-wrap;margin:10px 0 0;line-height:1.6">' + esc(n.Body) + '</p>' +
    AT.view('notice', n.NoticeID, n.Files, n.Author);
  var b = '', id = ' data-id="' + esc(n.NoticeID) + '"';
  if (n.canManage) b += '<button class="btn ghost sm" data-act="edit"' + id + '>✏️ 修改</button><button class="btn ghost sm" data-act="remove"' + id + '>🗑 刪除</button>';
  if (pinned) { if (staff) b += '<button class="btn ghost sm" data-act="unpin"' + id + '>取消置頂</button>'; }
  else if (req) { if (staff) b += '<button class="btn sm" data-act="decide"' + id + ' data-d="核准">核准置頂</button><button class="btn ghost sm" data-act="decide"' + id + ' data-d="駁回">駁回</button>'; else if (n.mine) b += '<button class="btn ghost sm" data-act="unpin"' + id + '>撤回申請</button>'; }
  else if (staff) b += '<button class="btn ghost sm" data-act="pin"' + id + '>📌 置頂</button>';
  else if (n.mine) b += '<button class="btn ghost sm" data-act="pinReq"' + id + '>📌 申請置頂</button>';
  if (req && n.PinNote && (staff || n.mine)) h += '<div class="meta" style="margin-top:6px">申請理由：' + esc(n.PinNote) + '</div>';
  return h + (b ? '<div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">' + b + '</div>' : '') + '</div>';
}
// 已讀判斷：某則公告的卡片在畫面上（至少露出一半）連續超過 5 秒，且這個頁面是開著給人看的，才算「讀過」，並通知後台記錄
var WATCH = { io: null, timers: {}, pending: [], flush: 0 }, READ_MS = 5000;
function stopWatch() { if (WATCH.io) { WATCH.io.disconnect(); WATCH.io = null; } Object.keys(WATCH.timers).forEach(function (k) { clearTimeout(WATCH.timers[k]); }); WATCH.timers = {}; }
function markDone(id) {
  var n = find(id); if (n) n.unread = false;
  var el = document.querySelector('.card[data-nid="' + id + '"]'); if (el) { el.removeAttribute('data-unread'); var c = el.querySelector('.nnew'); if (c) c.remove(); }
  WATCH.pending.push(id); clearTimeout(WATCH.flush);
  WATCH.flush = setTimeout(function () { var ids = WATCH.pending.splice(0); if (ids.length) A.api('notice.markRead', { ids: ids }).catch(function () { ids.forEach(function (x) { var m = find(x); if (m) m.unread = true; }); }); }, 800);
}
function watchUnread() {
  stopWatch(); var cards = document.querySelectorAll('.card[data-unread="1"]'); if (!cards.length) return;
  if (!window.IntersectionObserver) { cards.forEach(function (c) { var id = c.dataset.nid; WATCH.timers[id] = setTimeout(function () { if (!document.hidden) markDone(id); }, READ_MS); }); return; }
  WATCH.io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var id = e.target.dataset.nid; if (!id) return;
      if (e.isIntersecting) { if (!WATCH.timers[id]) WATCH.timers[id] = setTimeout(function () { delete WATCH.timers[id]; if (document.hidden) return; markDone(id); if (WATCH.io) WATCH.io.unobserve(e.target); }, READ_MS); }
      else if (WATCH.timers[id]) { clearTimeout(WATCH.timers[id]); delete WATCH.timers[id]; }
    });
  }, { threshold: 0.5 });
  cards.forEach(function (c) { WATCH.io.observe(c); });
}
document.addEventListener('visibilitychange', function () { if (!document.hidden && document.querySelector('.card[data-unread="1"]')) watchUnread(); });
function find(id) { var d = st.d || {}; return [].concat(d.pinned || [], d.items || [], d.requests || [], d.hidden || []).filter(function (n) { return n.NoticeID === id; })[0]; }
function reload() { return A.api('notice.list', { limit: st.limit }).then(function (d) { st.d = d; }); }

A.registerModule({
  id: 'notice',
  tabs: function (user) {
    var t = [{ id: 'list', label: '📋 公告' }, { id: 'new', label: '✍️ 發布公告' }];
    if (user.Role <= 1) t.push({ id: 'review', label: '📌 置頂審核', adm: '主' });
    return t;
  },
  load: async function (tab) { if (tab !== 'new') await reload(); },
  render: function (tab) {
    var d = st.d, staff = A.isStaff();
    if (tab === 'new') {
      return '<form class="card" data-submit="post"><h3 style="margin-top:0">發布公告</h3>' + field('主旨', 'Title', '', { req: true, max: 100 }) +
        field('內容', 'Body', '', { type: 'textarea', req: true }) + timeFields(nowInput(), '') + fileBox(0) +
        '<label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="pin" value="1" id="pinchk"><span>' + (staff ? '發布後直接置頂' : '同時申請置頂（需後台管理員核准）') + '</span></label>' +
        (staff ? '' : '<div id="pinnote" style="display:none">' + field('申請置頂的理由（選填）', 'PinNote', '', { max: 200 }) + '</div>') +
        '<button class="btn">發布</button></form>';
    }
    if (!d) return emptyMsg('載入中…');
    if (tab === 'review') {
      var h = '<div class="muted" style="margin-bottom:10px">目前置頂 ' + d.pinned.length + ' / ' + d.maxPin + ' 則（上限可在「系統管理」調整）</div>';
      return h + (d.requests.length ? d.requests.map(card).join('') : emptyMsg('目前沒有等待審核的置頂申請'));
    }
    var out = '';
    if (d.pinned.length) out += '<div class="sectitle">📌 置頂公告</div>' + d.pinned.map(card).join('');
    out += '<div class="sectitle">最新公告</div>' + (d.items.length ? d.items.map(card).join('') : (d.pinned.length ? '' : emptyMsg('目前沒有公告')));
    if (d.hidden && d.hidden.length) out += '<details style="margin-top:16px"><summary style="cursor:pointer;font-weight:800">📁 未上架／已下架的公告（' + d.hidden.length + '）<span class="muted" style="font-weight:400">　只有公告人與後台管理員看得到</span></summary><div style="margin-top:8px">' + d.hidden.map(card).join('') + '</div></details>';
    if (d.hasMore) out += '<div style="text-align:center;margin:12px 0"><button class="btn ghost" data-act="more">顯示更多（還有 ' + (d.total - d.items.length) + ' 則）</button></div>';
    return out;
  },
  mount: function (tab) {
    if (tab === 'list') watchUnread(); else stopWatch();
    var chk = document.getElementById('pinchk'), box = document.getElementById('pinnote');
    if (chk && box) chk.addEventListener('change', function () { box.style.display = chk.checked ? '' : 'none'; });
  },
  actions: {
    more: async function () { st.limit += 100; await reload(); A.renderView(); },
    edit: function (el) {
      var n = find(el.dataset.id); if (!n) return;
      A.openModal('<h3>修改公告</h3><form data-submit="editSave"><input type="hidden" name="id" value="' + esc(n.NoticeID) + '">' + field('主旨', 'Title', n.Title, { req: true, max: 100 }) + field('內容', 'Body', n.Body, { type: 'textarea', req: true }) + timeFields(toInput(n.StartAt || n.CreatedAt), toInput(n.EndAt)) +
        ((n.Files || []).length ? '<div class="f" style="margin-bottom:14px"><div style="font-size:calc(15px*var(--fs,1));color:var(--muted);font-weight:600;margin-bottom:5px">目前的附件（勾選＝移除）</div>' + n.Files.map(function (x) { return '<label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="rm" value="' + esc(x.id) + '"> 📎 ' + esc(x.name) + '（' + sizeTxt(x.size) + '）</label>'; }).join('') + '</div>' : '') + fileBox((n.Files || []).length) +
        '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>');
    },
    dl: async function (el) { var r = await C('file', { id: el.dataset.id, fileId: el.dataset.fid }); saveBlob(r.name, r.mime, r.data); },
    remove: async function (el) { if (!await ask('確定要刪除這則公告嗎？刪除後無法復原。', '刪除')) return; await C('remove', { id: el.dataset.id }); A.refresh(); },
    pinReq: function (el) {
      A.openModal('<h3>申請置頂</h3><form data-submit="pinSave"><input type="hidden" name="id" value="' + esc(el.dataset.id) + '">' + field('申請理由（選填）', 'note', '', { max: 200, ph: '例如：這週五截止，請大家務必看' }) +
        '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">送出申請</button></div></form>');
    },
    pin: async function (el) { await C('pinSet', { id: el.dataset.id }); A.refresh(); },
    unpin: async function (el) { await C('pinCancel', { id: el.dataset.id }); A.refresh(); },
    decide: async function (el) { await C('pinDecide', { id: el.dataset.id, decision: el.dataset.d }); A.refresh(); }
  },
  submits: {
    post: async function (f) {
      var d = formData(f); delete d.files; d.pin = f.pin && f.pin.checked ? 1 : 0;
      try { d.NewFiles = await readFiles(f); } catch (e) { return A.toast(e.message, 'err'); }
      busy(f, true); try { await C('post', d); } finally { busy(f, false); }
      st.limit = 100; A.go('mod:notice', 'list');
    },
    editSave: async function (f) {
      var d = formData(f); delete d.files; delete d.rm; d.RemoveFiles = Array.prototype.map.call(f.querySelectorAll('input[name=rm]:checked'), function (x) { return x.value; });
      try { d.NewFiles = await readFiles(f); } catch (e) { return A.toast(e.message, 'err'); }
      busy(f, true); try { await C('edit', d); } catch (e) { busy(f, false); return; }
      A.closeModal(); A.refresh();
    },
    pinSave: async function (f) { var d = formData(f); A.closeModal(); await C('pinRequest', d); A.refresh(); }
  }
});
})();
