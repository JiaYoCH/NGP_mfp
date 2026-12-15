/**
 * 📣 公告平台 (modules/notice.js)，對應後端 Notice.gs。
 * 老師以上都能發公告；自己的公告可改可刪；想置頂要申請，由後台管理員核准（置頂有數量上限）。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc, field = A.field, emptyMsg = A.emptyMsg, formData = A.formData, ask = A.ask;
var st = { d: null, limit: 100 };
var MAX_FILES = 3, MAX_BYTES = 5 * 1024 * 1024, OK_EXT = /\.(pdf|jpe?g|png|gif|docx|xlsx|pptx|txt|csv)$/i;
function sizeTxt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function fileBox(kept) { // kept = 修改時目前保留的附件數
  return '<label class="f"><span>附件（選填：最多 ' + MAX_FILES + ' 個，每個 5 MB 以內）</span><input type="file" name="files" multiple accept=".pdf,.jpg,.jpeg,.png,.gif,.docx,.xlsx,.pptx,.txt,.csv" data-kept="' + (kept || 0) + '">' +
    '<div class="muted" style="font-size:13px;margin-top:4px;font-weight:400">可上傳：PDF、圖片（jpg、png、gif）、Word（.docx）、Excel（.xlsx）、PowerPoint（.pptx）、txt、csv。檔案存在學校的雲端硬碟，只有登入的老師能下載。</div>' +
    '<details style="margin-top:6px;font-weight:400;font-size:14px;color:var(--text,#333)"><summary style="cursor:pointer;color:var(--brand,#238b82);font-weight:600">檔案打不開或選不到？教你存成可上傳的格式</summary>' +
    '<div style="margin-top:6px;line-height:1.7">' +
    '<b>舊版檔案（.doc、.xls、.ppt）</b>：因為可能夾帶巨集，系統不收，請用原本的軟體開啟後，「檔案 → 另存新檔」，把「存檔類型」改成：<br>' +
    '・Word：選「Word 文件 (*.docx)」<br>・Excel：選「Excel 活頁簿 (*.xlsx)」<br>・PowerPoint：選「PowerPoint 簡報 (*.pptx)」<br>' +
    '<b>想確保格式不跑掉</b>：在 Word、Excel、PowerPoint 選「檔案 → 匯出（或另存新檔）→ PDF」，上傳 PDF 最保險，大家用手機也打得開。<br>' +
    '<b>其他格式（例如 .odt、.zip、.html）</b>：請先轉成 PDF 再上傳；有多個檔案請分開上傳，一則公告最多 3 個。<br>' +
    '<b>檔案太大（超過 5 MB）</b>：圖片可先縮小，或把 PDF 用「另存新檔」重新匯出，通常會變小；還是太大就分成幾個檔案。' +
    '</div></details></label>';
}
function readFiles(f) { // 讀取表單裡選的檔案 → [{name, data(base64)}]，不合規定就丟出錯誤訊息
  var inp = f.querySelector('input[type=file]'), list = inp ? Array.prototype.slice.call(inp.files) : [], kept = inp ? Number(inp.dataset.kept || 0) : 0;
  if (kept + list.length > MAX_FILES) throw new Error('附件最多 ' + MAX_FILES + ' 個' + (kept ? '（原本已有 ' + kept + ' 個）' : ''));
  list.forEach(function (x) { if (!OK_EXT.test(x.name)) throw new Error('「' + x.name + '」的格式不支援'); if (x.size > MAX_BYTES) throw new Error('「' + x.name + '」太大了（每個檔案最多 5 MB）'); if (!x.size) throw new Error('「' + x.name + '」是空檔案'); });
  return Promise.all(list.map(function (x) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { var s = String(r.result), i = s.indexOf(','); ok({ name: x.name, data: s.slice(i + 1) }); }; r.onerror = function () { no(new Error('「' + x.name + '」讀取失敗')); }; r.readAsDataURL(x); }); }));
}
function busy(f, on) { var b = f.querySelector('button.btn:not(.ghost)'); if (b) { b.disabled = !!on; if (on) { b.dataset.t = b.textContent; b.textContent = '處理中…'; } else if (b.dataset.t) b.textContent = b.dataset.t; } }
function saveBlob(name, mime, b64) {
  var bin = atob(b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u], { type: mime || 'application/octet-stream' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
}
function C(a, p) { return A.call('notice.' + a, p || {}); }
function fmt(s) { return s ? String(s).slice(0, 16).replace(/-/g, '/') : ''; }
function chip(t, c) { return '<span class="chip ' + (c || '') + '">' + esc(t) + '</span>'; }
function card(n) {
  var staff = A.isStaff(), pinned = n.PinState === '已置頂', req = n.PinState === '申請置頂中';
  var h = '<div class="card' + (pinned ? '" style="border-color:#f0c36d;background:#fffaf0' : '') + '"><div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap"><div style="font-weight:800;font-size:18px;flex:1;min-width:200px">' + (pinned ? '📌 ' : '') + esc(n.Title) + '</div>' +
    (req && (n.mine || staff) ? chip('🕓 申請置頂中', 'st-預約') : '') + (n.PinState === '置頂被駁回' && n.mine ? chip('置頂被駁回', 'st-逾期') : '') + '</div>' +
    '<div class="meta">公告人：<b>' + esc(n.Author) + '</b> · ' + esc(fmt(n.CreatedAt)) + (n.EditedAt ? ' · 已修改 ' + esc(fmt(n.EditedAt)) : '') + '</div>' +
    '<p style="white-space:pre-wrap;margin:10px 0 0;line-height:1.6">' + esc(n.Body) + '</p>' +
    ((n.Files || []).length ? '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><div class="meta" style="width:100%">附件由 ' + esc(n.Author) + ' 上傳，請確認是可信任的來源再開啟。</div>' + n.Files.map(function (x) { return '<button type="button" class="btn ghost sm" data-act="dl" data-id="' + esc(n.NoticeID) + '" data-fid="' + esc(x.id) + '">📎 ' + esc(x.name) + '（' + sizeTxt(x.size) + '）</button>'; }).join('') + '</div>' : '');
  var b = '', id = ' data-id="' + esc(n.NoticeID) + '"';
  if (n.canManage) b += '<button class="btn ghost sm" data-act="edit"' + id + '>✏️ 修改</button><button class="btn ghost sm" data-act="remove"' + id + '>🗑 刪除</button>';
  if (pinned) { if (staff) b += '<button class="btn ghost sm" data-act="unpin"' + id + '>取消置頂</button>'; }
  else if (req) { if (staff) b += '<button class="btn sm" data-act="decide"' + id + ' data-d="核准">核准置頂</button><button class="btn ghost sm" data-act="decide"' + id + ' data-d="駁回">駁回</button>'; else if (n.mine) b += '<button class="btn ghost sm" data-act="unpin"' + id + '>撤回申請</button>'; }
  else if (staff) b += '<button class="btn ghost sm" data-act="pin"' + id + '>📌 置頂</button>';
  else if (n.mine) b += '<button class="btn ghost sm" data-act="pinReq"' + id + '>📌 申請置頂</button>';
  if (req && n.PinNote && (staff || n.mine)) h += '<div class="meta" style="margin-top:6px">申請理由：' + esc(n.PinNote) + '</div>';
  return h + (b ? '<div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap">' + b + '</div>' : '') + '</div>';
}
function find(id) { var d = st.d || {}; return [].concat(d.pinned || [], d.items || [], d.requests || []).filter(function (n) { return n.NoticeID === id; })[0]; }
function reload() { return A.api('notice.list', { limit: st.limit }).then(function (d) { st.d = d; }); }

A.registerModule({
  id: 'notice',
  tabs: function (user) {
    var t = [{ id: 'list', label: '📋 公告' }, { id: 'new', label: '✍️ 發布公告' }];
    if (user.Role <= 1) t.push({ id: 'review', label: '📌 置頂審核' });
    return t;
  },
  load: async function (tab) { if (tab !== 'new') await reload(); },
  render: function (tab) {
    var d = st.d, staff = A.isStaff();
    if (tab === 'new') {
      return '<form class="card" data-submit="post"><h3 style="margin-top:0">發布公告</h3>' + field('主旨', 'Title', '', { req: true, max: 100 }) +
        field('內容', 'Body', '', { type: 'textarea', req: true }) + fileBox(0) +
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
    if (d.hasMore) out += '<div style="text-align:center;margin:12px 0"><button class="btn ghost" data-act="more">顯示更多（還有 ' + (d.total - d.items.length) + ' 則）</button></div>';
    return out;
  },
  mount: function () {
    var chk = document.getElementById('pinchk'), box = document.getElementById('pinnote');
    if (chk && box) chk.addEventListener('change', function () { box.style.display = chk.checked ? '' : 'none'; });
  },
  actions: {
    more: async function () { st.limit += 100; await reload(); A.renderView(); },
    edit: function (el) {
      var n = find(el.dataset.id); if (!n) return;
      A.openModal('<h3>修改公告</h3><form data-submit="editSave"><input type="hidden" name="id" value="' + esc(n.NoticeID) + '">' + field('主旨', 'Title', n.Title, { req: true, max: 100 }) + field('內容', 'Body', n.Body, { type: 'textarea', req: true }) +
        ((n.Files || []).length ? '<div class="f" style="margin-bottom:14px"><div style="font-size:15px;color:var(--muted);font-weight:600;margin-bottom:5px">目前的附件（勾選＝移除）</div>' + n.Files.map(function (x) { return '<label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" name="rm" value="' + esc(x.id) + '"> 📎 ' + esc(x.name) + '（' + sizeTxt(x.size) + '）</label>'; }).join('') + '</div>' : '') + fileBox((n.Files || []).length) +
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
