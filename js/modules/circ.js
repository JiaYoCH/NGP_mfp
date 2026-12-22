/**
 * 📨 教師傳閱板 (modules/circ.js)，對應後端 Circ.gs。
 * 發起傳閱 → 各單位老師閱畢並留意見 → 發起人看進度、催辦、結案。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask, toast = A.toast;
var st = { d: null, units: null, open: {} };
var AT = A.attach;
function C(a, p) { return A.call('circ.' + a, p || {}); }
A.attach.loader('circ', function (id, fid) { return A.api('circ.file', { id: id, fileId: fid }); });
function fmt(s) { return s ? String(s).slice(0, 16).replace(/-/g, '/') : ''; }
function z2(n) { return (n < 10 ? '0' : '') + n; }
function nowInput() { var d = new Date(); return d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()) + 'T' + z2(d.getHours()) + ':' + z2(d.getMinutes()); }
function timeFields(start, end) {
  return '<div class="row" style="gap:8px"><div style="flex:1">' + field('上架時間（預設為現在，可改成之後）', 'StartAt', start, { type: 'datetime-local', req: true }) + '</div><div style="flex:1">' + field('下架時間', 'EndAt', end, { type: 'datetime-local', req: true, hint: '到了下架時間，收件人就看不到這份傳閱，也不再提醒（只有發起人（與創建者）看得到）' }) + '</div></div>';
}
function chip(t, c) { return '<span class="chip ' + (c || '') + '">' + esc(t) + '</span>'; }
function find(id) { return ((st.d && st.d.items) || []).filter(function (x) { return x.CircID === id; })[0]; }
function stChip(it) {
  var h = it.Status === '已完成' ? chip('✅ 已完成', 'st-在館') : it.Status === '已結案' ? chip('🔒 已結案', '') : chip('進行中', 'st-預約');
  if (it.Overdue) h += chip('⚠️ 已逾期', 'st-逾期');
  if (it.state === 'upcoming') h += chip('⏳ 尚未上架', 'st-預約');
  if (it.state === 'ended') h += chip('📁 已下架', '');
  return h;
}
function card(it, open) {
  var pending = it.isRecipient && !it.myRead && it.Status === '進行中';
  if (st.open[it.CircID] !== undefined) open = st.open[it.CircID];
  var h = '<details class="card" data-cid="' + esc(it.CircID) + '"' + (open ? ' open' : '') + ' style="padding:0"><summary style="cursor:pointer;padding:14px 16px;list-style:none"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="font-weight:800;font-size:calc(17px*var(--fs,1));flex:1;min-width:180px">' + (pending ? '🔔 ' : '') + esc(it.Title) + '</span>' + stChip(it) + '</div>' +
    '<div class="meta">發起人：<b>' + esc(it.Initiator) + '</b> · ' + esc(fmt(it.CreatedAt)) + (it.Deadline ? ' · 截止 ' + esc(it.Deadline.replace(/-/g, '/')) : '') + (it.StartAt ? ' · 上架 ' + esc(fmt(it.StartAt)) + '～下架 ' + esc(fmt(it.EndAt)) : '') + ' · 已閱 ' + it.readCount + ' / ' + it.total + '</div></summary><div style="padding:0 16px 16px">';
  if (it.Body) h += '<p style="white-space:pre-wrap;margin:0 0 12px;line-height:1.6">' + esc(it.Body) + '</p>';
  h += AT.view('circ', it.CircID, it.Files, it.Initiator);
  h += '<div class="meta" style="margin-bottom:8px">傳閱單位：' + it.unitStats.map(function (u) { return esc(u.Name) + '（' + u.read + '/' + u.total + '）'; }).join('、') + '</div>';
  if (it.unread.length && (it.isInitiator || it.canManage)) h += '<div class="meta" style="margin-bottom:8px">⏳ 還沒閱畢：' + esc(it.unread.join('、')) + '</div>';
  if (it.reads.length) h += '<div style="border-top:1px solid #eee;margin-top:6px">' + it.reads.map(function (r) {
    return '<div style="padding:8px 0;border-bottom:1px solid #f3f3f3"><b>' + esc(r.Name) + '</b> <span class="meta">閱畢 ' + esc(fmt(r.ReadAt)) + '</span>' + (r.Opinion ? '<div style="white-space:pre-wrap;margin-top:3px">💬 ' + esc(r.Opinion) + '</div>' : '') + '</div>';
  }).join('') + '</div>';
  if (it.isRecipient && it.Status !== '已結案') {
    h += '<form data-submit="readSave" style="margin-top:12px"><input type="hidden" name="id" value="' + esc(it.CircID) + '">' + field(it.myRead ? '我的意見（可修改）' : '我的意見（選填）', 'opinion', it.myOpinion || '', { type: 'textarea', max: 500 }) +
      '<button class="btn">' + (it.myRead ? '更新意見' : '✅ 閱畢') + '</button></form>';
  }
  var b = '';
  if (it.canRemind) b += '<button class="btn ghost sm" data-act="remind" data-id="' + esc(it.CircID) + '"' + (it.remindedToday ? ' disabled' : '') + '>🔔 催辦' + (it.remindedToday ? '（今天已催）' : '') + '</button>';
  if (it.canManage && it.Status !== '已結案') b += '<button class="btn ghost sm" data-act="close" data-id="' + esc(it.CircID) + '">🔒 結案</button>';
  if (it.canManage) b += '<button class="btn ghost sm" data-act="remove" data-id="' + esc(it.CircID) + '">🗑 刪除</button>';
  return h + (b ? '<div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">' + b + '</div>' : '') + '</div></details>';
}
function list(items, empty, openAll) { return items.length ? items.map(function (x) { return card(x, openAll || (x.isRecipient && !x.myRead && x.Status === '進行中')); }).join('') : emptyMsg(empty); }
function unitCard(u) {
  return '<div class="card"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="flex:1;font-size:calc(17px*var(--fs,1))">' + esc(u.Name) + '</b>' + (u.mine ? chip('我的', 'st-預約') : u.isClass ? chip('基本', '') : chip('自訂', 'st-預約')) + '<span class="meta">' + u.members.length + ' 人</span></div>' +
    '<div class="meta" style="margin:6px 0 10px">' + (u.members.length ? esc(u.members.map(function (m) { return m.Name; }).join('、')) : '目前沒有成員') + '</div>' +
    (u.mine ? '<div class="row" style="gap:8px"><button class="btn ghost sm" data-act="myEdit" data-g="' + esc(u.GroupID) + '">編輯群組</button><button class="btn ghost sm" data-act="myDel" data-g="' + esc(u.GroupID) + '">刪除群組</button></div>'
      : (A.S.user.Role <= 1 ? '<div class="row" style="gap:8px"><button class="btn ghost sm" data-act="unitEdit" data-n="' + esc(u.Name) + '">編輯額外成員</button>' + (u.isClass ? '' : '<button class="btn ghost sm" data-act="unitDel" data-n="' + esc(u.Name) + '">刪除單位</button>') + '</div>' : '')) + '</div>';
}
function peopleChecks(people, picked) {
  return '<div class="scroll" style="max-height:260px;border:1px solid #e3e3e3;border-radius:10px;padding:8px 12px;margin-bottom:10px">' + people.map(function (p) {
    return '<label style="display:flex;gap:10px;align-items:center;padding:6px 0"><input type="checkbox" name="mem" value="' + esc(p.UserID) + '"' + (picked.indexOf(p.UserID) >= 0 ? ' checked' : '') + '><span>' + esc(p.Name) + (p.Class ? ' <span class="meta">' + esc(p.Class) + '</span>' : '') + '</span></label>';
  }).join('') + '</div>';
}
function boxes(u) { return Array.prototype.slice.call(document.querySelectorAll('input[name=rcp][data-unit="' + (window.CSS && CSS.escape ? CSS.escape(u) : u) + '"]')); }
function syncAll() { // 單位框與全選框都跟著各人的勾選狀態變化（全部勾＝打勾、部分勾＝半選）
  var all = document.getElementById('unitall'); if (!all) return;
  var xs = Array.prototype.slice.call(document.querySelectorAll('input[name=unit]')), n = 0, uids = {};
  xs.forEach(function (x) {
    var m = boxes(x.value), c = m.filter(function (b) { return b.checked; });
    if (m.length) { x.checked = c.length === m.length; x.indeterminate = c.length > 0 && c.length < m.length; }
    if (x.checked || x.indeterminate) n++;
    var cn = document.getElementById('ucnt-' + x.dataset.i); if (cn) cn.textContent = m.length ? '已選 ' + c.length + ' / ' + m.length + ' 人' : '目前沒有成員';
    c.forEach(function (b) { uids[b.value] = 1; });
  });
  var full = xs.filter(function (x) { return x.checked; }).length;
  all.checked = xs.length > 0 && full === xs.length; all.indeterminate = n > 0 && full < xs.length;
  var c = document.getElementById('unitallcnt'); if (c) c.textContent = '已選 ' + full + ' / ' + xs.length + ' 個單位，共 ' + Object.keys(uids).length + ' 位收件人';
}
function setUid(uid, v) { Array.prototype.forEach.call(document.querySelectorAll('input[name=rcp]'), function (b) { if (b.value === uid) b.checked = v; }); }
function checked(form, name) { return Array.prototype.map.call(form.querySelectorAll('input[name=' + name + ']:checked'), function (x) { return x.value; }); }

A.registerModule({
  id: 'circ',
  tabs: function (user) {
    var t = [{ id: 'todo', label: '📥 待我閱讀' }, { id: 'mine', label: '📤 我發起的' }, { id: 'new', label: '✍️ 發起傳閱' }];
    if (user.Role === 0) t.push({ id: 'all', label: '🗂 全部傳閱', adm: '創' });
    t.push({ id: 'units', label: '🏫 傳閱群組' });
    return t;
  },
  load: async function (tab) {
    if (tab === 'new' || tab === 'units') st.units = await A.api('circ.units');
    if (tab !== 'new' && tab !== 'units') st.d = await A.api('circ.list');
  },
  onChange: function (e) {
    var t = e.target;
    if (t.id === 'unitall') { Array.prototype.forEach.call(document.querySelectorAll('input[name=rcp]'), function (b) { b.checked = t.checked; }); Array.prototype.forEach.call(document.querySelectorAll('input[name=unit]'), function (x) { x.checked = t.checked; x.indeterminate = false; }); syncAll(); }
    else if (t.name === 'unit') { var m = boxes(t.value); m.forEach(function (b) { setUid(b.value, t.checked); }); t.indeterminate = false; syncAll(); }
    else if (t.name === 'rcp') { setUid(t.value, t.checked); syncAll(); }
  },
  mount: function () {
    syncAll();
    Array.prototype.forEach.call(document.querySelectorAll('details[data-cid]'), function (d) { d.addEventListener('toggle', function () { st.open[d.dataset.cid] = d.open; }); });
  },
  render: function (tab) {
    if (tab === 'new') {
      if (!st.units) return emptyMsg('載入中…');
      return '<form class="card" data-submit="create"><h3 style="margin-top:0">發起傳閱</h3>' + field('主旨', 'Title', '', { req: true, max: 100 }) + field('內容（選填）', 'Body', '', { type: 'textarea' }) + timeFields(nowInput(), '') + AT.box(0) + field('截止日（選填）', 'Deadline', '', { type: 'date' }) +
        '<div class="f"><span>傳閱給哪些單位 <em>*</em></span><label style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid #eee;margin-bottom:2px"><input type="checkbox" id="unitall"><b>全選</b> <span class="meta" id="unitallcnt"></span></label>' + st.units.units.map(function (u0, i) {
          var me = (A.S.user || {}).UserID, u = { Name: u0.Name, members: u0.members.filter(function (m) { return m.UserID !== me; }) }; // 發起人自己不算收件人，名單裡不列
          return '<div class="unitrow" data-ur="' + esc(u.Name) + '" style="border-bottom:1px solid #f1f1f1"><div style="display:flex;gap:10px;align-items:center;padding:6px 0"><label style="display:flex;gap:10px;align-items:center;flex:1;min-width:0"><input type="checkbox" name="unit" data-i="' + i + '" value="' + esc(u.Name) + '"><span><b>' + esc(u.Name) + '</b> <span class="meta" id="ucnt-' + i + '">' + u.members.length + ' 人</span></span></label>' +
            '<button type="button" class="btn ghost sm" data-act="unitExpand" data-i="' + i + '" aria-expanded="false" title="展開名單，勾選或取消個別老師" style="min-width:40px;font-size:calc(18px*var(--fs,1));line-height:1">＋</button></div>' +
            '<div id="umem-' + i + '" hidden style="margin:0 0 8px 30px;padding:6px 12px;background:#fafafa;border-radius:10px">' + (u.members.length ? u.members.map(function (m) { return '<label style="display:flex;gap:10px;align-items:center;padding:5px 0"><input type="checkbox" name="rcp" data-unit="' + esc(u.Name) + '" value="' + esc(m.UserID) + '"><span>' + esc(m.Name) + '</span></label>'; }).join('') : '<div class="meta">目前沒有成員</div>') + '</div></div>';
        }).join('') + '<div class="muted" style="margin-top:3px">同一位老師在多個單位，只需要閱畢一次；您自己不算收件人。按單位右邊的「＋」可以展開名單，勾選或取消要傳閱的個別老師。</div></div><button class="btn">發起傳閱</button></form>';
    }
    if (tab === 'units') {
      if (!st.units) return emptyMsg('載入中…');
      var staff = A.S.user.Role <= 1, sh = st.units.units.filter(function (u) { return !u.mine; }), mi = st.units.units.filter(function (u) { return u.mine; });
      return '<div class="toolbar"><button class="btn" data-act="myNew">＋ 新增我的群組</button>' + (staff ? '<button class="btn ghost" data-act="unitNew">＋ 新增共用單位</button>' : '') + '</div>' +
        '<div class="sectitle">我的群組（只有我看得到）</div>' + (mi.length ? mi.map(unitCard).join('') : '<div class="muted" style="margin-bottom:10px">還沒有自己的群組。按上面的「＋ 新增我的群組」，自己命名、自己挑成員，發起傳閱時就能選。</div>') +
        '<div class="sectitle">全校共用的基本群組</div><div class="muted" style="margin-bottom:10px">各班和辦公室的成員依「人員」資料的班級自動帶入，「學助」依職稱自動帶入' + (staff ? '；可再手動加入額外成員。' : '。成員調整請洽後台管理員。') + '</div>' + sh.map(unitCard).join('');
    }
    var d = st.d; if (!d) return emptyMsg('載入中…');
    if (tab === 'mine') return list(d.items.filter(function (x) { return x.isInitiator; }), '您還沒有發起過傳閱');
    if (tab === 'all') return list(d.items, '目前沒有任何傳閱');
    var todo = d.items.filter(function (x) { return x.state !== 'upcoming' && x.state !== 'ended' && x.isRecipient && !x.myRead && x.Status === '進行中'; }), done = d.items.filter(function (x) { return x.state !== 'upcoming' && x.state !== 'ended' && x.isRecipient && (x.myRead || x.Status !== '進行中') && !(!x.myRead && x.Status === '進行中'); });
    return '<div class="sectitle">待我閱讀（' + todo.length + '）</div>' + list(todo, '沒有等您閱讀的傳閱 🎉', true) + (done.length ? '<div class="sectitle">我已閱畢／已結束</div>' + list(done, '', false) : '');
  },
  actions: {
    dl: async function (el) { var r = await C('file', { id: el.dataset.id, fileId: el.dataset.fid }); AT.save(r.name, r.mime, r.data); },
    remind: async function (el) { await C('remind', { id: el.dataset.id }); A.refresh(); },
    close: async function (el) { if (!await ask('結案後，收件人就不能再閱畢或修改意見了。確定結案嗎？', '結案')) return; await C('close', { id: el.dataset.id }); A.refresh(); },
    remove: async function (el) { if (!await ask('確定要刪除這份傳閱嗎？所有閱畢紀錄和意見都會一起刪除，無法復原。', '刪除')) return; await C('remove', { id: el.dataset.id }); A.refresh(); },
    unitExpand: function (el) { var b = document.getElementById('umem-' + el.dataset.i); if (!b) return; var open = b.hidden; b.hidden = !open; el.textContent = open ? '－' : '＋'; el.setAttribute('aria-expanded', open ? 'true' : 'false'); },
    unitNew: function () {
      A.openModal('<h3>新增傳閱單位</h3><form data-submit="unitSave"><input type="hidden" name="create" value="1">' + field('單位名稱', 'Name', '', { req: true, max: 30, ph: '例如：辦公室' }) + '<div class="meta" style="margin-bottom:6px">成員：</div>' + peopleChecks(st.units.people, []) +
        '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">建立</button></div></form>');
    },
    unitEdit: function (el) {
      var u = st.units.units.filter(function (x) { return x.Name === el.dataset.n; })[0]; if (!u) return;
      A.openModal('<h3>編輯「' + esc(u.Name) + '」</h3><form data-submit="unitSave"><input type="hidden" name="Name" value="' + esc(u.Name) + '">' + (u.isClass ? '<div class="meta" style="margin-bottom:6px">本班老師會自動算入；這裡只勾選「額外」要加入的人。</div>' : '<div class="meta" style="margin-bottom:6px">成員：</div>') + peopleChecks(st.units.people, u.ExtraIDs) +
        '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>');
    },
    myNew: function () {
      A.openModal('<h3>新增我的群組</h3><form data-submit="myGroupSave">' + field('群組名稱', 'Name', '', { req: true, max: 30, ph: '例如：讀書會、接送小組' }) + '<div class="meta" style="margin-bottom:6px">成員：</div>' + peopleChecks(st.units.people, []) +
        '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">建立</button></div></form>');
    },
    myEdit: function (el) {
      var u = st.units.units.filter(function (x) { return x.GroupID === el.dataset.g; })[0]; if (!u) return;
      A.openModal('<h3>編輯我的群組</h3><form data-submit="myGroupSave"><input type="hidden" name="GroupID" value="' + esc(u.GroupID) + '">' + field('群組名稱', 'Name', u.Name, { req: true, max: 30 }) + '<div class="meta" style="margin-bottom:6px">成員：</div>' + peopleChecks(st.units.people, u.ExtraIDs) +
        '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>');
    },
    myDel: async function (el) { if (!await ask('確定刪除這個群組嗎？已發出的傳閱不受影響。', '刪除')) return; await C('myGroupDelete', { GroupID: el.dataset.g }); st.units = await A.api('circ.units'); A.renderView(); },
    unitDel: async function (el) { if (!await ask('確定刪除單位「' + el.dataset.n + '」嗎？已發出的傳閱不受影響。', '刪除')) return; await C('unitDelete', { Name: el.dataset.n }); st.units = await A.api('circ.units'); A.renderView(); }
  },
  submits: {
    create: async function (f) {
      var d = formData(f); delete d.files; d.Recipients = []; var seen = {}; checked(f, 'rcp').forEach(function (id) { if (!seen[id]) { seen[id] = 1; d.Recipients.push(id); } });
      d.Units = checked(f, 'unit').concat(Array.prototype.filter.call(f.querySelectorAll('input[name=unit]'), function (x) { return x.indeterminate; }).map(function (x) { return x.value; }));
      if (!d.Recipients.length) { toast('請至少選一位要傳閱的老師（勾單位，或按「＋」勾個別老師）'); return; }
      try { d.NewFiles = await AT.read(f); } catch (e) { return toast(e.message, 'err'); }
      AT.busy(f, true); try { await C('create', d); } catch (e) { AT.busy(f, false); return; }
      A.go('mod:circ', 'mine');
    },
    readSave: async function (f) { var d = formData(f); await C('read', { id: d.id, opinion: d.opinion }); A.refresh(); },
    myGroupSave: async function (f) { var d = formData(f); A.closeModal(); await C('myGroupSave', { GroupID: d.GroupID || '', Name: d.Name, MemberIDs: checked(f, 'mem') }); st.units = await A.api('circ.units'); A.renderView(); },
    unitSave: async function (f) { var d = formData(f); A.closeModal(); await C('unitSave', { Name: d.Name, create: !!d.create, MemberIDs: checked(f, 'mem') }); st.units = await A.api('circ.units'); A.renderView(); }
  }
});
})();
