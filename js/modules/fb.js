/**
 * 🛠️ 異常通報／建議內容 (modules/fb.js)，對應後端 Notice.gs 裡的 fb 模組。
 * 匿名提交（主旨、內容、圖片）；「修改進度」大家都看得到主旨與狀態，只有創建者能改狀態、看內容與圖片。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask;
var st = { d: null, open: {} };
var AT = A.attach, readFiles = AT.read, busy = AT.busy;
function C(a, p) { return A.call('fb.' + a, p || {}); }
A.attach.loader('fb', function (id, fid) { return A.api('fb.file', { id: id, fileId: fid }); });
var COLOR = { '未讀': ['#eef1f1', '#5b6b6b'], '已維修': ['#dff3e4', '#1d7a3a'], '採用': ['#dbe9fb', '#1f5fae'], '保留': ['#fdeccd', '#a35f00'], '無法使用': ['#fbdede', '#b42318'] };
function badge(s) { var c = COLOR[s] || COLOR['未讀']; return '<span style="flex:none;padding:4px 12px;border-radius:8px;font-weight:800;background:' + c[0] + ';color:' + c[1] + ';border:1px solid ' + c[1] + '33;white-space:nowrap">' + esc(s) + '</span>'; }
function form(kind) {
  var bug = kind === '異常通報';
  return '<form class="card" data-submit="send"><h3 style="margin-top:0">' + (bug ? '🐞 異常通報' : '💡 建議內容') + '</h3>' +
    '<div class="note" style="margin-bottom:12px">🔒 <b>匿名填寫</b>：系統不會記錄是誰送出的。' + (bug ? '請寫清楚在哪個畫面、做了什麼、出現什麼狀況，有截圖更好。' : '想要新增、修改或改善的地方都可以寫。') + '</div>' +
    '<input type="hidden" name="Kind" value="' + kind + '">' + field('主旨', 'Title', '', { req: true, max: 80 }) + field('內容', 'Body', '', { type: 'textarea', req: true, max: 2000 }) +
    '<label class="f"><span>圖片（選填：最多 3 張，每張 5 MB 以內）</span><input type="file" name="files" multiple accept=".jpg,.jpeg,.png,.gif"><div class="muted" style="font-size:calc(13px*var(--fs,1));margin-top:4px;font-weight:400">只收圖片（jpg、png、gif）。截圖時請避開別人的個人資料。</div></label>' +
    '<button class="btn">送出</button></form>';
}
function item(r, admin) {
  var h = '<div class="card"><div style="display:flex;gap:10px;align-items:flex-start"><div style="flex:1;min-width:0"><div style="font-weight:800;font-size:calc(17px*var(--fs,1))">' + esc(r.Title) + '</div>' +
    '<div class="meta">' + (r.Kind === '異常通報' ? '🐞 異常通報' : '💡 建議內容') + ' · ' + esc(String(r.Date || '').replace(/-/g, '/')) + '</div></div>' + badge(r.Status) + '</div>';
  if (r.Status === '無法使用' && r.Reply) h += '<div style="margin-top:8px;color:#c0262d;font-weight:700">' + esc(r.Reply) + '</div>';
  else if (r.Reply && admin) h += '<div class="meta" style="margin-top:6px">說明（只有狀態為「無法使用」時才會顯示給大家）：' + esc(r.Reply) + '</div>';
  if (admin) {
    var op = !!st.open[r.FbID];
    h += '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" data-act="toggle" data-id="' + esc(r.FbID) + '">' + (op ? '收起內容與處理' : '查看內容與處理') + '</button></div>';
    if (op) {
      h += '<p style="white-space:pre-wrap;margin:10px 0 0;line-height:1.6">' + esc(r.Body || '') + '</p>' + AT.view('fb', r.FbID, r.Files, '匿名') +
        '<form data-submit="setStatus" style="margin-top:12px;border-top:1px solid #e5eded;padding-top:12px"><input type="hidden" name="id" value="' + esc(r.FbID) + '">' +
        field('處理狀態', 'status', r.Status, { type: 'select', options: st.d.statuses }) + field('說明（選「無法使用」時，會用紅字顯示在主旨底下）', 'reply', r.Reply || '', { max: 200 }) +
        '<div class="row" style="gap:8px"><button class="btn sm">儲存</button><button type="button" class="btn ghost sm" data-act="remove" data-id="' + esc(r.FbID) + '">🗑 刪除</button></div></form>';
    }
  }
  return h + '</div>';
}
function reload() { return A.api('fb.list').then(function (d) { st.d = d; }); }
A.registerModule({
  id: 'fb',
  tabs: function () { return [{ id: 'bug', label: '🐞 異常通報' }, { id: 'idea', label: '💡 建議內容' }, { id: 'prog', label: '📊 修改進度' }]; },
  load: async function (tab) { if (tab === 'prog') await reload(); },
  render: function (tab) {
    if (tab === 'bug') return form('異常通報');
    if (tab === 'idea') return form('建議內容');
    var d = st.d; if (!d) return emptyMsg('載入中…');
    var sum = d.statuses.map(function (s) { return '<span style="margin-right:8px">' + badge(s) + ' ' + (d.counts[s] || 0) + '</span>'; }).join('');
    return '<div class="muted" style="margin:0 2px 10px">大家送出的異常通報與建議，處理進度都在這裡。</div><div style="margin:0 2px 12px;line-height:2.2">' + sum + '</div>' +
      (d.rows.length ? d.rows.map(function (r) { return item(r, d.isAdmin); }).join('') : emptyMsg('目前還沒有任何通報或建議'));
  },
  actions: {
    toggle: function (el) { st.open[el.dataset.id] = !st.open[el.dataset.id]; A.renderView(); },
    remove: async function (el) { if (!await ask('確定要刪除這筆嗎？圖片也會一起刪除，無法復原。', '刪除')) return; await C('remove', { id: el.dataset.id }); await reload(); A.renderView(); }
  },
  submits: {
    send: async function (f) {
      var d = formData(f); delete d.files;
      try { d.NewFiles = await readFiles(f); } catch (e) { return A.toast(e.message, 'err'); }
      busy(f, true); try { await C('submit', d); } finally { busy(f, false); }
      st.d = null; A.go('mod:fb', 'prog');
    },
    setStatus: async function (f) { var d = formData(f); await C('setStatus', { id: d.id, status: d.status, reply: d.reply }); await reload(); A.renderView(); }
  }
});
})();
