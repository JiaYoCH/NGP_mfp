/**
 * 📇 教師陣容與分機表 (modules/dir.js)，對應後端 Directory.gs。
 * 所有人可查看；後台管理員以上可新增、修改、刪除、調整順序。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, formData = A.formData, ask = A.ask;
var st = { d: null };
function C(a, p) { return A.call('dir.' + a, p || {}); }
function canEdit() { return A.isStaff(); }
var KIND = {
  teacher: { tab: 'teachers', list: 'teachers', label: '教師', cols: [['Title', '職稱'], ['Place', '位置'], ['Name', '姓名'], ['Alias', '稱呼']], req: { Title: 1, Place: 1, Name: 1 } },
  ext: { tab: 'ext', list: 'ext', label: '分機', cols: [['Room', '教室'], ['Ext', '分機'], ['Floor', '樓層']], req: { Room: 1, Ext: 1 } }
};
function view(kind) {
  var K = KIND[kind], rows = (st.d && st.d[K.list]) || [], ed = canEdit();
  var h = '<div class="card" style="padding:12px">' + (ed ? '<div class="row" style="justify-content:flex-end;margin-bottom:8px"><button class="btn sm" data-act="dAdd" data-k="' + kind + '">＋ 新增' + K.label + '資料</button></div>' : '');
  if (!rows.length) return h + '<div class="muted" style="padding:14px">目前沒有資料。</div></div>';
  h += '<div style="overflow-x:auto"><table class="tbl"><thead><tr>' + K.cols.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + (ed ? '<th style="width:1%;white-space:nowrap">管理</th>' : '') + '</tr></thead><tbody>';
  rows.forEach(function (r, i) {
    h += '<tr>' + K.cols.map(function (c) { return '<td>' + (esc(r[c[0]]) || '<span class="muted">—</span>') + '</td>'; }).join('');
    if (ed) h += '<td style="white-space:nowrap"><button class="btn ghost sm" data-act="dUp" data-k="' + kind + '" data-id="' + esc(r.ID) + '"' + (i === 0 ? ' disabled' : '') + ' title="上移">↑</button> <button class="btn ghost sm" data-act="dDown" data-k="' + kind + '" data-id="' + esc(r.ID) + '"' + (i === rows.length - 1 ? ' disabled' : '') + ' title="下移">↓</button> <button class="btn ghost sm" data-act="dEdit" data-k="' + kind + '" data-id="' + esc(r.ID) + '">編輯</button> <button class="btn ghost sm" data-act="dDel" data-k="' + kind + '" data-id="' + esc(r.ID) + '">刪除</button></td>';
    h += '</tr>';
  });
  return h + '</tbody></table></div></div>';
}
function form(kind, r) {
  var K = KIND[kind];
  return '<h3>' + (r ? '編輯' : '新增') + K.label + '資料</h3><form data-submit="dSave"><input type="hidden" name="kind" value="' + kind + '"><input type="hidden" name="ID" value="' + esc(r ? r.ID : '') + '">' +
    K.cols.map(function (c) { return A.field(c[1], c[0], r ? r[c[0]] : '', { req: !!K.req[c[0]], max: 30 }); }).join('') +
    '<div class="row" style="justify-content:flex-end"><button type="button" class="btn ghost" data-act="mclose">取消</button><button class="btn">儲存</button></div></form>';
}
function find(kind, id) { return ((st.d && st.d[KIND[kind].list]) || []).filter(function (x) { return x.ID === id; })[0]; }
async function reload() { st.d = await A.api('dir.list'); }
A.registerModule({
  id: 'dir',
  topNav: [{ tab: 'teachers', label: '👩‍🏫 教師陣容' }, { tab: 'ext', label: '📞 分機表' }],
  tabs: function () { return [{ id: 'teachers', label: '👩‍🏫 教師陣容' }, { id: 'ext', label: '📞 分機表' }]; },
  load: async function () { await reload(); },
  render: function (tab) { return view(tab === 'ext' ? 'ext' : 'teacher'); },
  actions: {
    dAdd: function (el) { A.openModal(form(el.dataset.k, null)); },
    dEdit: function (el) { var r = find(el.dataset.k, el.dataset.id); if (r) A.openModal(form(el.dataset.k, r)); },
    dDel: async function (el) { if (!await ask('確定刪除這筆資料嗎？', '刪除')) return; await C('remove', { kind: el.dataset.k, ID: el.dataset.id }); await reload(); A.renderView(); },
    dUp: async function (el) { await C('move', { kind: el.dataset.k, ID: el.dataset.id, dir: 'up' }); await reload(); A.renderView(); },
    dDown: async function (el) { await C('move', { kind: el.dataset.k, ID: el.dataset.id, dir: 'down' }); await reload(); A.renderView(); }
  },
  submits: {
    dSave: async function (f) { var d = formData(f); await C('save', d); A.closeModal(); await reload(); A.renderView(); }
  }
});
})();
