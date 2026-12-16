/**
 * 附件共用工具 (attach.js)：公告平台、教師傳閱板共用。
 * 選檔 → 檢查格式與大小 → 轉成 base64 送給後端；下載時把後端回傳的內容存成檔案。
 */
(function () {
'use strict';
var A = window.App, esc = A.esc;
var MAX_FILES = 3, MAX_BYTES = 5 * 1024 * 1024, OK_EXT = /\.(pdf|jpe?g|png|gif|docx|xlsx|pptx|txt|csv)$/i;
function sizeTxt(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
function fileBox(kept) { // kept = 修改時目前保留的附件數
  return '<label class="f"><span>附件（選填：最多 ' + MAX_FILES + ' 個，每個 5 MB 以內）</span><input type="file" name="files" multiple accept=".pdf,.jpg,.jpeg,.png,.gif,.docx,.xlsx,.pptx,.txt,.csv" data-kept="' + (kept || 0) + '">' +
    '<div class="muted" style="font-size:calc(13px*var(--fs,1));margin-top:4px;font-weight:400">可上傳：PDF、圖片（jpg、png、gif）、Word（.docx）、Excel（.xlsx）、PowerPoint（.pptx）、txt、csv。檔案存在學校的雲端硬碟，只有登入的老師能下載。</div>' +
    '<details style="margin-top:6px;font-weight:400;font-size:calc(14px*var(--fs,1));color:var(--text,#333)"><summary style="cursor:pointer;color:var(--brand,#238b82);font-weight:600">檔案打不開或選不到？教你存成可上傳的格式</summary>' +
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

// ── 顯示附件：圖片直接顯示在內容裡（點一下放大）；文件類檔案（PDF、Word、Excel…）用下載按鈕 ──
var IMG_EXT = /\.(jpe?g|png|gif)$/i, LOADERS = {}, CACHE = {};
function isImg(x) { return IMG_EXT.test(x.name || ''); }
function viewFiles(kind, id, files, who) {
  files = files || []; if (!files.length) return '';
  var imgs = files.filter(isImg), docs = files.filter(function (x) { return !isImg(x); }), h = '';
  if (imgs.length) h += '<div class="aimgs">' + imgs.map(function (x) {
    var c = CACHE[x.id];
    return '<figure class="aimg-f"><img class="aimg" alt="' + esc(x.name) + '" data-k="' + esc(kind) + '" data-id="' + esc(id) + '" data-fid="' + esc(x.id) + '"' + (c ? ' src="' + c.url + '"' : ' data-lz="1"') + '>' + (c ? '' : '<div class="aimg-wait muted">圖片載入中…</div>') + '</figure>';
  }).join('') + '</div>';
  if (docs.length) h += '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap"><div class="meta" style="width:100%">附件上傳者：' + esc(who) + '</div>' + docs.map(function (x) {
    return '<button type="button" class="btn ghost sm" data-act="dl" data-id="' + esc(id) + '" data-fid="' + esc(x.id) + '">⬇ 下載 ' + esc(x.name) + '（' + sizeTxt(x.size) + '）</button>'; }).join('') + '</div>';
  return h;
}
function blobUrl(r) {
  var bin = atob(r.data), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  var m = /\.png$/i.test(r.name) ? 'image/png' : /\.gif$/i.test(r.name) ? 'image/gif' : 'image/jpeg';
  return URL.createObjectURL(new Blob([u], { type: m }));
}
function loadImg(img) {
  if (!img.dataset.lz) return; img.removeAttribute('data-lz'); var fid = img.dataset.fid, ld = LOADERS[img.dataset.k], wait = img.parentNode && img.parentNode.querySelector('.aimg-wait');
  if (CACHE[fid]) { img.src = CACHE[fid].url; if (wait) wait.remove(); return; }
  if (!ld) return;
  ld(img.dataset.id, fid).then(function (r) { var c = CACHE[fid] = { url: blobUrl(r), name: r.name }; img.src = c.url; if (wait) wait.remove(); })
    .catch(function () { if (wait) wait.textContent = '圖片載入失敗，請重新整理再試'; });
}
var IO = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { IO.unobserve(e.target); loadImg(e.target); } }); }, { rootMargin: '300px' }) : null;
function scan(root) { Array.prototype.forEach.call((root || document).querySelectorAll('img[data-lz]'), function (img) { if (IO) IO.observe(img); else loadImg(img); }); }
new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) if (ms[i].addedNodes.length) { scan(); return; } }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('click', function (e) { // 點圖片放大
  var im = e.target.closest && e.target.closest('img.aimg'); if (!im || !im.src || im.dataset.lz) return;
  var c = CACHE[im.dataset.fid], ov = document.createElement('div'); ov.className = 'aimg-ov';
  ov.innerHTML = '<div class="aimg-bar"><a class="btn sm" href="' + im.src + '" download="' + esc(c ? c.name : 'image') + '">⬇ 下載圖片</a><button type="button" class="btn ghost sm">✕ 關閉</button></div><img src="' + im.src + '" alt="">';
  ov.addEventListener('click', function (ev) { if (ev.target === ov || ev.target.tagName === 'BUTTON') ov.remove(); });
  document.addEventListener('keydown', function esc_(ev) { if (ev.key === 'Escape') { ov.remove(); document.removeEventListener('keydown', esc_); } });
  document.body.appendChild(ov);
});
function setLoader(kind, fn) { LOADERS[kind] = fn; }

A.attach = { box: fileBox, read: readFiles, busy: busy, save: saveBlob, size: sizeTxt, max: MAX_FILES, view: viewFiles, loader: setLoader, isImg: isImg };
})();
